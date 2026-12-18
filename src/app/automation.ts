import { runtime, state } from "./appState";
import { sampleAnimationFrame, updatePlaybarScrubber } from "./animation";
import { loadAutomationManifestStage } from "./loadOrchestrator";
import { applyStageEdit } from "./stageEdits";
import { notifyAutomationChange, onAutomationChange, type AutomationChange } from "./changeEvents";
import { clearSelectedPrim, selectPrimByPath } from "./sceneGraphPanel";
import type { PrimAttribute, PrimStackEntry, PropertyStackEntry, SceneGraphPrim, StageSummary, UsedFile } from "../usd/types";
import { selectCamera } from "./cameras";
import { applyUpAxisOptions } from "./menus";
import type { UpAxisChoice } from "./appState";
import type { CameraPose } from "../viewer/Navigation";
import type { ReferenceCaptureOptions, ViewportDebugMaterialInfo } from "../viewer/ThreeViewport";
import type { SplatViewOptions } from "../viewer/GaussianSplatRenderer";

export type AutomationManifest = {
  caseId?: string;
  rootFile?: string;
  files: Array<{
    path: string;
    url?: string;
    absolutePath?: string;
    mimeType?: string;
  }>;
};

export type AutomationState =
  | { state: "idle" | "booting" | "loading" | "ready"; detail: string; caseId: string | null }
  | { state: "error"; detail: string; caseId: string | null };

export type AutomationApi = {
  getState(): AutomationState;
  waitForReady(timeoutMs?: number): Promise<AutomationState>;
  loadManifest(manifestUrl: string, timeoutMs?: number): Promise<AutomationState>;
  configureReferenceCapture(options: ReferenceCaptureOptions): Promise<void>;
  setTime(timeCode: number): Promise<void>;
  selectCamera(path: string | null): Promise<boolean>;
  getCameraState(): ReturnType<typeof state.viewport.getCameraState>;
  setEditorCameraPose(pose: CameraPose): void;
  setUpAxis(choice: UpAxisChoice): void;
  setVariantSelection(
    primPath: string,
    variantSetName: string,
    selection: string
  ): Promise<boolean>;
  setPayloadLoaded(primPath: string, loaded: boolean): Promise<boolean>;
  settle(frameCount?: number): Promise<void>;
  renderForCapture(passes?: number): Promise<void>;
  getViewportDebugMaterialInfo(): ViewportDebugMaterialInfo[];
  getSplatStats(): ReturnType<typeof state.viewport.getSplatStats>;
  setSplatOptions(options: SplatViewOptions): void;
  // Read API for a host page. Every value is plain data that postMessage can copy.
  getStageSummary(): StageSummary | null;
  getSceneGraph(): SceneGraphPrim[];
  getPrimAttributes(primPath: string): PrimAttribute[];
  getUsedFiles(): UsedFile[];
  getPrimStack(primPath: string): PrimStackEntry[];
  getPropertyStack(primPath: string, propertyName: string): PropertyStackEntry[];
  getSelectedPrim(): string | null;
  selectPrim(path: string | null): boolean;
  framePrim(path: string): void;
  setChangeTints(groups: Array<{ paths: string[]; color: number }>): void;
  onChange(listener: (change: AutomationChange) => void): () => void;
};

declare global {
  interface Window {
    __USD_WEBVIEW_AUTOMATION__?: AutomationApi;
  }
}

const searchParams = new URLSearchParams(window.location.search);
export const automationManifestUrl = searchParams.get("automationManifest");
export const automationEnabled =
  searchParams.get("automation") === "1" || !!automationManifestUrl;
export const automationSettleFrames = Math.max(
  1,
  Number(searchParams.get("settleFrames") ?? "6") || 6
);
document.documentElement.classList.toggle("automation-mode", automationEnabled);

let automationState: AutomationState = {
  state: automationEnabled ? "booting" : "idle",
  detail: automationEnabled ? "booting viewer" : "idle",
  caseId: null,
};
const automationListeners = new Set<(state: AutomationState) => void>();

export function setAutomationState(
  state: AutomationState["state"],
  detail: string,
  caseId = automationState.caseId
): void {
  automationState = {
    state,
    detail,
    caseId: caseId ?? null,
  };
  for (const listener of automationListeners) {
    listener(automationState);
  }
  if (automationState.state === "ready") {
    notifyAutomationChange("stage");
  }
}

export function getAutomationState(): AutomationState {
  return automationState;
}

export function waitForAutomationReady(timeoutMs = 30000): Promise<AutomationState> {
  if (automationState.state === "ready") {
    return Promise.resolve(automationState);
  }
  if (automationState.state === "error") {
    return Promise.reject(new Error(automationState.detail));
  }

  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      automationListeners.delete(onStateChange);
      reject(new Error(`Timed out waiting for automation readiness: ${automationState.detail}`));
    }, timeoutMs);

    const onStateChange = (nextState: AutomationState): void => {
      if (nextState.state === "ready") {
        window.clearTimeout(timeout);
        automationListeners.delete(onStateChange);
        resolve(nextState);
      } else if (nextState.state === "error") {
        window.clearTimeout(timeout);
        automationListeners.delete(onStateChange);
        reject(new Error(nextState.detail));
      }
    };

    automationListeners.add(onStateChange);
  });
}

export function waitForUiPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

export async function waitForSettledFrames(frameCount = automationSettleFrames): Promise<void> {
  for (let index = 0; index < frameCount; index += 1) {
    await waitForUiPaint();
  }
}

window.__USD_WEBVIEW_AUTOMATION__ = {
  getState(): AutomationState {
    return automationState;
  },
  waitForReady(timeoutMs?: number): Promise<AutomationState> {
    return waitForAutomationReady(timeoutMs);
  },
  async loadManifest(manifestUrl: string, timeoutMs = 30000): Promise<AutomationState> {
    await loadAutomationManifestStage(manifestUrl);
    return waitForAutomationReady(timeoutMs);
  },
  async configureReferenceCapture(options: ReferenceCaptureOptions): Promise<void> {
    const materialXDebugChanged = options.materialXDebugOutput !== undefined
      ? state.viewport.setMaterialXDebugOutputMode(options.materialXDebugOutput)
      : false;
    if (options.axesVisible !== undefined) {
      state.axesVisible = options.axesVisible;
    }
    if (options.lightGizmosVisible !== undefined) {
      state.lightGizmosVisible = options.lightGizmosVisible;
    }
    if (options.hdriMapVisible !== undefined) {
      state.hdriMapVisible = options.hdriMapVisible;
    }
    const coordinateSpaceChanged = state.viewport.applyReferenceCaptureOptions(options);
    if (materialXDebugChanged || coordinateSpaceChanged) {
      await applyStageEdit(undefined, "updating reference capture...");
      state.viewport.applyReferenceCaptureOptions(options);
    }
    await waitForSettledFrames();
  },
  // The mutation entrypoints below intentionally re-use the exact code paths
  // the UI handlers hit (scrubber input, variant select, payload badge) so
  // automation captures exercise real user behavior.
  async setTime(timeCode: number): Promise<void> {
    state.animCurrent = timeCode;
    updatePlaybarScrubber();
    sampleAnimationFrame(timeCode);
    await waitForSettledFrames();
  },
  async selectCamera(path: string | null): Promise<boolean> {
    const selected = selectCamera(path);
    await waitForSettledFrames();
    return selected;
  },
  getCameraState() {
    return state.viewport.getCameraState();
  },
  setEditorCameraPose(pose: CameraPose) {
    state.viewport?.setEditorCameraPose(pose);
  },
  setUpAxis(choice: UpAxisChoice) {
    state.upAxisChoice = choice;
    applyUpAxisOptions();
  },
  async setVariantSelection(
    primPath: string,
    variantSetName: string,
    selection: string
  ): Promise<boolean> {
    const changed = runtime.setVariantSelection(primPath, variantSetName, selection);
    if (!changed) {
      return false;
    }
    await applyStageEdit(primPath, "loading variant...");
    await waitForSettledFrames();
    return true;
  },
  async setPayloadLoaded(primPath: string, loaded: boolean): Promise<boolean> {
    const changed = runtime.setPayloadLoaded(primPath, loaded);
    await applyStageEdit(
      primPath,
      loaded ? "loading payload..." : "unloading payload..."
    );
    await waitForSettledFrames();
    return changed;
  },
  async settle(frameCount?: number): Promise<void> {
    await waitForSettledFrames(frameCount);
  },
  async renderForCapture(passes?: number): Promise<void> {
    await state.viewport.renderForCapture(passes);
  },
  getViewportDebugMaterialInfo(): ViewportDebugMaterialInfo[] {
    return state.viewport.getDebugMaterialInfo();
  },
  getSplatStats() {
    return state.viewport.getSplatStats();
  },
  setSplatOptions(options) {
    state.viewport.setSplatViewOptions(options);
  },
  // The summary leaves out the environment textures, which hold image bytes.
  getStageSummary(): StageSummary | null {
    const summary = state.currentStageSummary;
    if (!summary) {
      return null;
    }
    const { environment, ...rest } = summary;
    if (!environment) {
      return { ...rest };
    }
    const { texture: _texture, materialXIrradianceTexture: _irradiance, ...environmentFields } = environment;
    return { ...rest, environment: environmentFields as StageSummary["environment"] };
  },
  getSceneGraph(): SceneGraphPrim[] {
    return state.allPrims.map((prim) => ({ ...prim }));
  },
  getPrimAttributes(primPath: string): PrimAttribute[] {
    return runtime.getPrimAttributes(primPath);
  },
  getUsedFiles(): UsedFile[] {
    return runtime.getUsedFiles();
  },
  getPrimStack(primPath: string): PrimStackEntry[] {
    return runtime.getPrimStack(primPath);
  },
  getPropertyStack(primPath: string, propertyName: string): PropertyStackEntry[] {
    return runtime.getPropertyStack(primPath, propertyName);
  },
  getSelectedPrim(): string | null {
    return state.selectedPrimPath;
  },
  selectPrim(path: string | null): boolean {
    if (path === null) {
      clearSelectedPrim();
      return true;
    }
    if (!state.allPrims.some((prim) => prim.path === path)) {
      return false;
    }
    selectPrimByPath(path);
    return true;
  },
  framePrim(path: string): void {
    state.viewport?.framePrim(path);
  },
  setChangeTints(groups: Array<{ paths: string[]; color: number }>): void {
    state.viewport?.setChangeTints(groups);
  },
  onChange: onAutomationChange,
};
