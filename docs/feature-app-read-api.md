# Read API (application programming interface) for the host app

**Why:** The P4 One desktop app shows this viewer in a cross-origin iframe.
The app cannot read the scene, so it cannot show its own Outliner (prim tree)
or Model summary. The viewer already computes both but does not hand them out.

**Changes:** Phase 1: `src/app/automation.ts`, `stageEdits.ts`,
`sceneGraphPanel.ts`, `layout.ts`. Phase 2: `stageApi.cpp`, `bindings.cpp`,
`usdWebViewBindings.js`, `src/usd/types.ts`, `UsdWebViewRuntime.ts`,
`automation.ts`, plus the regenerated runtime pairs and stamps.

Phase 1 changes no file in `public/` or `native/`: no restamp, no WebAssembly
(WASM) rebuild.

Notation: "read" means the statement was read from code and was not run.
"Proposed" marks a name that does not exist yet. USD = Universal Scene
Description. JS = JavaScript. SDK = software development kit.

## Background

All statements in this section were read, not run.

- The app serves the viewer `dist/` at `p4one-usd://viewer` and loads
  `index.html?automationManifest=...` in an iframe
  (`app/src/app/viewer/filepreview/usd/usd-preview.component.ts` in P4 One).
- The app protocol handler already puts a script into the page `<head>`
  (`withPanelControl` in `app/app/main/usd-webview-panel-control.ts`). That script
  listens for `p4one-usd-panels` messages from the parent. It polls
  `window.__USD_WEBVIEW_AUTOMATION__.getState()` every 250 ms and posts
  `p4one-usd-state` to the parent once, at `ready` or `error`.
  So the app already has a script inside the page origin and a `postMessage` channel.
- `src/app/automation.ts` defines `window.__USD_WEBVIEW_AUTOMATION__` with:
  `getState`, `waitForReady`, `loadManifest`, `configureReferenceCapture`,
  `setTime`, `selectCamera`, `getCameraState`, `setVariantSelection`,
  `setPayloadLoaded`, `settle`, `renderForCapture`,
  `getViewportDebugMaterialInfo`, `getSplatStats`, `setSplatOptions`.
  It has no scene graph, attribute, selection or summary method.
- The native bindings already export `OpenStage`, `GetSceneGraph`,
  `GetPrimAttributes` and `InspectPrimRelationships`
  (`native/usd-webview-bindings/src/bindings.cpp`, implemented in `stageApi.cpp`).
  The wrapper `public/usd-webview-bindings/usdWebViewBindings.js` exposes them as
  `openStage`, `getSceneGraph`, `getPrimAttributes`, `inspectPrimRelationships`.
- `UsdWebViewRuntime` (`src/usd/UsdWebViewRuntime.ts`) calls them for the current
  stage. The page keeps the results in `state` (`src/app/appState.ts`):
  `currentStageSummary`, `allPrims`, `selectedPrimPath`.
- `InspectPrimRelationships` returns relationship targets (material bindings) only.
  No binding returns the prim stack, the property stack or the list of used files.
- The wrapper also sets `window.__USD_WEBVIEW_MODULE__` to the raw Emscripten
  module. Its comment says: "Not part of the supported API surface."
- `applyStageEdit` (`src/app/stageEdits.ts`) refreshes the scene graph after a
  variant or payload change. It does not call `setAutomationState`. So nothing
  outside the page learns that the scene graph changed.

## Requirements

### Phase 1: JavaScript only (this session)

1. Add `getStageSummary()` (proposed) to the automation object. It returns a copy
   of `state.currentStageSummary`, or `null`. It never calls native `OpenStage`,
   because `OpenStage` erases the stage registry entry and opens the stage again.
2. Add `getSceneGraph()` (proposed). It returns a copy of `state.allPrims`.
3. Add `getPrimAttributes(primPath)` (proposed). It calls
   `runtime.getPrimAttributes(primPath)`.
4. Add `getSelectedPrim()` (proposed). It returns `state.selectedPrimPath`.
5. Add `selectPrim(path)` (proposed). It calls `selectPrimByPath(path)` when the
   path is in `state.allPrims` and returns `true`. Otherwise it returns `false`.
6. Add `onChange(listener)` (proposed). It returns a function that removes the
   listener. The page calls the listener with:
   - `"stage"` when `setAutomationState("ready", ...)` runs (inside
     `automation.ts`, so `loadOrchestrator.ts` does not change), and at the end of
     `applyStageEdit`.
   - `"selection"` from every writer of `state.selectedPrimPath`:
     `selectPrimByPath` and `clearSceneGraph` (`sceneGraphPanel.ts`), the
     "prim gone after edit" branch of `applyStageEdit`, and the empty-space click
     in `layout.ts`.
7. Every return value is plain data that `postMessage` can copy: no `Uint8Array`,
   no functions, no class instances.

### Phase 2: native exports (next session, deferred)

8. Add `GetPrimStack(stagePath, primPath)` (proposed): the prim specs from
   strongest to weakest, each with layer identifier, spec path and specifier.
9. Add `GetPropertyStack(stagePath, primPath, propertyName, timeCode)` (proposed):
   the property specs from strongest to weakest, with a `wins` flag on the spec
   that supplies the resolved value.
10. Add `GetUsedFiles(stagePath)` (proposed): the used layers and the asset paths
    that the stage refers to, with resolved paths.
11. Add wrapper methods, types in `src/usd/types.ts`, runtime methods and
    automation methods for 8 to 10. Rebuild and stamp both WASM runtimes.

## Behaviour

The app calls the methods through its injected script. The fork does not know
the app. Shapes below are read from `stageApi.cpp` and `src/usd/types.ts`.

| Method (proposed) | Returns |
| --- | --- |
| `getStageSummary()` | `StageSummary` without `environment.texture.data`, or `null` |
| `getSceneGraph()` | `SceneGraphPrim[]`, flat, in traversal order |
| `getPrimAttributes(primPath)` | `PrimAttribute[]`; empty when no stage or no prim |
| `getSelectedPrim()` | `string` or `null` |
| `selectPrim(path)` | `boolean` |
| `onChange(listener)` | `() => void` (removes the listener) |

`StageSummary` (from `OpenStage`): `rootFile`, `rootLayerIdentifier`, `primCount`,
`layerCount` (size of `GetUsedLayers()`), `meshPrimCount`, `authoredPointCount`,
`authoredFaceCount`, `materialPrimCount`, `materialBindingCount`,
`textureAssetCount`, `payloadPrimCount`, `variantSetCount`, `instancePrimCount`,
`timeCodesPerSecond`, `startTimeCode`, `endTimeCode`, `upAxis`, optional
`environment` and optional `error`. The page later edits `environment` in
`stageEdits.ts`. `environment.texture.data` is a `Uint8Array` of image bytes, so
`getStageSummary` leaves it out.

`SceneGraphPrim` (from `GetSceneGraph`): `path`, `name`, `typeName`, `depth`
(path element count minus 1), `isActive`, `hasChildren`, `hasVariantSets`,
`hasPayloads`, `isPayloadLoaded`. The traversal uses
`UsdPrimIsActive && UsdPrimIsDefined && !UsdPrimIsAbstract`. So inactive prims
are not in the list, and `isActive` is always `true`. Prims with an unloaded
payload stay in the list. `hasChildren` uses the default predicate, so it is
`false` under an unloaded payload. The app builds the tree from `path` and `depth`.

`PrimAttribute` (from `GetPrimAttributes`): `name`, `typeName`, `isAuthored`,
`editable`, optional `value` (a string), `valueIsArray`, `valueElementCount`,
`variantOptions`. Values are strings, cut at 140 characters. Arrays with more than
8 elements come back as a short preview. Each variant set is added at the end as
an entry with `typeName: "variantSet"`. A dome light without
`inputs:texture:rotation` gets a synthetic entry for it. Relationships are not in
the list.

`onChange` does not replay past events. The injected script can subscribe after
the stage is already `ready`. So a subscriber calls `getStageSummary`,
`getSceneGraph` and `getSelectedPrim` once, right after it subscribes.

Performance: the summary and the scene graph are copies of data the page already
holds. Only `getPrimAttributes` calls native code, for one prim.

## Design decisions

- **The fork exposes methods; the app owns the transport.** The relay
  (`postMessage` request and reply) stays in the script the app already injects.
  The fork stays free of a P4 One protocol and of a target origin.
- **Read from page state, not from native calls.** `getStageSummary` and
  `getSceneGraph` return what the page shows. The app and the viewer panels then
  cannot disagree, and `OpenStage` is never called again.
- **Phase 1 does not touch `public/` or `native/`.** The WASM pair and its stamps
  stay byte-identical to the pinned commit `18e6009`.

## Open questions

1. Does the app need `selectPrim(null)` to clear the selection? Today the page
   clears it inline in `src/app/layout.ts`; there is no exported function.
   Recommendation: accept `null` and clear it the same way as `layout.ts`.
2. Push (`onChange`) or polling (a revision counter in `getState`)?
   Recommendation: `onChange`. The injected script forwards each event, and the
   app does not poll.
3. Transport: `postMessage` relay or Electron `webFrameMain.executeJavaScript`
   from the main process? Recommendation: `postMessage`. The app already uses it,
   and it needs no main-process round trip.
4. Offer the Phase 1 methods upstream as a pull request?
   Recommendation: yes, after the app uses them. They are additive and generic.

## The options

How can scene data reach the app? Seven options.

- **A.** Add read-only methods to `__USD_WEBVIEW_AUTOMATION__` in `src/`. The app
  injected script calls them and relays the result with `postMessage`.
- **B.** The page itself posts scene data to `window.parent` on load, edit and
  selection. The app injects nothing. The fork owns a message protocol.
- **C.** Move the viewer into the app origin (no iframe). The app calls the
  bindings directly.
- **D.** The app opens its own USD stage in a second WASM instance (renderer or
  main process) and reads from it.
- **E.** Add the Phase 2 native exports now and rebuild both WASM runtimes.
- **F.** A native or Python USD tool outside the app (for example, Perforce side).
- **G.** The injected script calls `window.__USD_WEBVIEW_MODULE__.GetSceneGraph`
  directly. No fork change.

| Option | Effort | Rebuild | Risk | Upstream-merge cost | Unlocks |
| --- | --- | --- | --- | --- | --- |
| A | Small: one file in the fork, a relay in the app | JS only (`npm run build`) | Low | Low: additive, one file | Outliner, Model summary, selection |
| B | Medium | JS only | Medium: app-specific protocol, origin checks, full scene graph posted on each edit | Medium to high: upstream is unlikely to take it | Same as A, push by default |
| C | High: viewer bundle, styles, globals and isolation headers inside the Angular renderer | JS, plus app build changes | High: a viewer crash or out-of-memory stops the whole app window | High: the fork becomes a library | Direct calls, no relay |
| D | High | None for the fork; app packages the bindings | High: files loaded twice in memory; variant and payload edits in the iframe do not reach the second stage | None | Independent reads; still no prim stack |
| E | High: C++, two runtimes, tests | Full WASM rebuild, both runtimes | Medium: about 20 MB binaries per runtime in git | High: every upstream change to the bindings needs a rebuild, binaries do not merge | Everything, including Set by and Files |
| F | High: native or Python packaging per operating system (OS) | Native build per OS | High: a second composition engine that can disagree with the viewer | None | Everything, outside the viewer |
| G | Smallest | None | High: unsupported global; stage path is private; `OpenStage` resets the stage, so no summary | None, until upstream renames it | Scene graph and attributes only |

**Recommendation: A now, E in the next session.** A gives the Outliner and Model
summary with one additive file and no binary change. It uses the channel the app
already has. E is the only option that gives Set by and Files inside the viewer.
Reject F: it adds a second USD build per OS and can disagree with what the viewer
shows. Reject G: it depends on a global that the code calls unsupported. Reject C
and D: they cost more than A and add memory or crash risk to the app window.

### Keeping the fork mergeable with upstream

Read with `git` (read-only), not changed:

- `main` equals `upstream/main` (`usd-wg/usd-wg-webview`) at `9aab748`.
- `material-fixes` adds three commits: two material fixes and `18e6009`, which
  holds only the rebuilt WASM pair and stamps.
- The P4 One script `app/scripts/get-usd-webview.sh` pins
  `UPSTREAM_COMMIT="18e6009..."` and fetches it with `git fetch --depth 1` from
  `snowtrack/usd-wg-webview`. So the commit must be on `origin` before the pin moves.

Rules:

1. Start a branch `app-read-api` (proposed) from `main`. Put the Phase 1 commit
   there, so it can go upstream alone.
2. Merge `app-read-api` into `material-fixes` (or into a new integration branch,
   `p4one` (proposed)), and pin that merge commit.
3. Keep JavaScript commits apart from WASM binary commits, as `18e6009` does.
   On an upstream update, drop the binary commit and rebuild it.
4. To update from upstream: fast-forward `main`, then rebase or merge the feature
   branches. Never edit `main` directly.

## Build requirements, WASM

Read from `docs/wasm-sdk.md`, `docs/building.md` and `tools/native-build/`. Not run.

What a native rebuild needs:

- Emscripten **6.0.0** from emsdk, at commit `d223ae73...` (`docs/wasm-sdk.md`).
  `sources.json` holds `"emscripten": "6.0.0"`. `sdk-environment.sh` stops when
  `emcc -dumpversion` differs. `build-from-source.sh` stops when `EMSDK_ROOT` is
  not set.
- Host: tested on Linux x86-64 and Windows Subsystem for Linux 2 (WSL2). "Native macOS execution is not yet
  validated for this complete recipe" (`docs/wasm-sdk.md`).
- Node.js 22+, npm, Git, Python 3.10+, CMake 3.27+, Ninja, a host C and C++
  compiler, certificate authority (CA) certificates. `sdk-environment.sh` checks each of these.
- Checkout and SDK paths without whitespace (checked in `sdk-environment.sh`).
- Network access to GitHub, emsdk downloads, npm, and the Emscripten zlib port.
- `BUILD_JOBS` (default 8). Use 2 or 4 on small machines. Linking needs much random-access memory (RAM).
- Both runtimes: `npm run native:source` builds MaterialX, OpenSubdiv, oneTBB and
  OpenUSD 26.08, then the bindings, first for wasm32 and then for wasm64.
- "Several gigabytes of disk" (`docs/wasm-sdk.md`). The first build takes much
  longer than an incremental bindings build.

What `npm run native:source` rewrites in git:

- `public/usd-webview-bindings/usdWebViewBindingsModule.{js,wasm}` and `build.json`.
- The stamps in `public/usd-webview-bindings/usdWebViewBindings.js` and
  `src/usd/generated/buildId.ts`.
- `native/artifacts/wasm64/` (the new wasm64 pair and its hash record).

SDK state goes to the ignored `build/emsdk/` and `build/wasm-sdk/`.
For a bindings-only C++ change, `tools/native-build/build-local-bindings.sh wasm32`
and `wasm64` reuse the built SDKs.

What a rebuild gains over a JS-only build: new C++ exports, so access to the prim
stack, the property stack and the used files. A JS-only build gains nothing
native. It can only call the 31 exports in `bindings.cpp`.

Correction: an earlier statement in this work said "the wasm build needs Podman
and `./build.sh`". That statement describes the separate proof of concept in
`~/Perforce/local/USD/` (`build.sh` calls `podman build` for the gateway and
Hydra worker images). This repository has no Podman or Docker reference
(searched with `grep -ril "podman\|docker"`, no match outside `node_modules`,
`dist`, `build` and `.git`).

## Podman and Docker

Upstream gives a plain Linux host or WSL2 recipe. It has no container recipe.

Local evidence (read, not run in this session):

- `~/Perforce/local/Python/USD_WebView_Build/` holds a `Dockerfile` and `build.sh`
  that run the upstream recipe in Docker on this Apple silicon Mac. The image
  is Ubuntu 24.04 with CMake 3.28, Ninja, Python 3 and Node.js 22.23.5
  (checked against SHA-256 sums). The build user is `builder`, user id 501.
- The SDK clone `~/Perforce/local/USD/usd_wg/usd-wg-webview-sdk/build-logs/`
  shows `aarch64` runs that end with "Verified deployment".
  `full-20261204-104141.log` fetched OpenUSD, compiled about 2,756 C++ objects
  and took about 19 minutes at `BUILD_JOBS=6`.
  The Docker build volume holds about 3.75 GB.
- `full-20261207-110058.log` ends with "Verified deployment:
  wasm32-c6548df80b9a, wasm64-da7624805561e83b". The fork
  `public/usd-webview-bindings/build.json` is identical to the SDK clone copy.
  So the shipped runtime pair came from that container.
- Upstream validates only x86-64. One local arm64 Docker run passed
  `verify-dist`. No browser test log (`test:dist`) was found for it.

What a container build needs:

- Base image `ubuntu:24.04`. Packages: `build-essential git python3 cmake
  ninja-build ca-certificates curl xz-utils`. Node.js 22+ from nodejs.org.
- A non-root user. Its user id matches the host user, so files written into the
  bind mount keep a known owner. `git config --global --add safe.directory`.
- A bind mount of the checkout on a path without whitespace. The local runner
  mounts the clone at its own host path, so CMake paths match on both sides.
- Named volumes for `build/` (emsdk, SDK, CMake caches, Emscripten cache) and
  `node_modules/` (Linux packages stay out of the host tree).
- `-e BUILD_JOBS=<n>`. Give the virtual machine (VM) enough RAM: the local Docker
  VM has about 7.7 GB and uses `BUILD_JOBS=6`. Lower the jobs when the linker is
  killed.
- Artifacts come back through the bind mount: `public/usd-webview-bindings/`,
  `native/artifacts/wasm64/`, `src/usd/generated/buildId.ts`, and `dist/` after
  `npm run build`.

Containerfile sketch: use the local `Dockerfile` unchanged. It uses only
`FROM`, `RUN`, `ARG`, `USER` and `WORKDIR`, so `podman build -f Dockerfile` and
`docker build` read it the same way. The emsdk install stays a run step into the
`build/` volume, as in `docs/wasm-sdk.md`. (Podman with this file: not run.)

Podman and Docker differences for this job (not run):

| Topic | Docker Desktop | Podman |
| --- | --- | --- |
| Daemon | Root daemon in a VM | Rootless, no daemon |
| VM on macOS | Docker Desktop VM | `podman machine` VM |
| VM memory | Docker Desktop settings | `podman machine set --memory <MiB>` (machine stopped) |
| File owner in bind mount | Image user id (501) as written | Rootless maps ids; use `--userns=keep-id` to write as the host user |
| New named volume owner | root; the local runner runs `chown 501:1000` once | Owned by the mapped user; the `chown` step may not be needed |
| `--init` | Supported | Supported |

Architecture on Apple silicon:

- An arm64 container runs natively. Upstream has not validated it. Emscripten
  prints "arm64-linux binaries are not available for all releases" (in the log).
- An amd64 container matches the tested host, but runs under emulation. Expect
  it to be much slower. Not measured.

Do not treat a container build as proven until `npm run test:dist -- smoke`,
`-- 32` and `-- 64` pass on its output.

## Implementation sketch

- Phase 1: add the six methods in `src/app/automation.ts`; fire `onChange` from
  the places named in requirement 6. Commit on
  `app-read-api` (proposed), merge, push, then move the app pin and replace the
  46 MB `app/extra/usd-webview/` copy in the depot (app-side, not in this spec).
- Phase 2: C++ in `stageApi.cpp` and `bindings.cpp`, wrapper, types, runtime,
  automation; rebuild both runtimes; binaries in their own commit.

## Testing

- Unit: `npm run test:unit` (Vitest), plus a test for the summary copy without
  texture bytes.
- Browser: extend `tests/cameras/run.mjs`, which already calls automation
  methods on a fixture, and run `npm run test:dist -- 32` and `-- 64`.
- Artifacts: `npm run test:artifacts`; Phase 1 must leave it unchanged.

## Local only

- Docker runner: `~/Perforce/local/Python/USD_WebView_Build/`.
- SDK clone and build logs: `~/Perforce/local/USD/usd_wg/usd-wg-webview-sdk/`.

## Extra

Diagrams. Cyan border: new or edited by hand in phase 1. Dashed green: regenerated.
Dashed grey lines: not built yet, or assumed. Drawn from the files named in this spec.
None of them was rendered in an app.

### Changes (file tree)

```mermaid
%%{init: {"theme":"base","flowchart":{"curve":"basis","nodeSpacing":40,"rankSpacing":70,"htmlLabels":true,"wrappingWidth":400,"padding":16},"themeVariables":{"primaryColor":"#2b2e3a","primaryTextColor":"#ffffff","primaryBorderColor":"#3d4150","lineColor":"#2ec4f5","clusterBkg":"#252730","clusterBorder":"#3d4150","titleColor":"#9a9aa8","edgeLabelBackground":"#252730"}}}%%
graph LR
    classDef default fill:#2b2e3a,stroke:#3d4150,stroke-width:1.5px,color:#ffffff
    classDef changed fill:#263a4d,stroke:#2ec4f5,stroke-width:3px,color:#ffffff
    classDef regenerated fill:#2b2e3a,stroke:#6abf4b,stroke-width:2px,stroke-dasharray:5 3,color:#ffffff

    ROOT("usd-wg-webview/") --> APP("src/app/<br/><span title='Phase 1. Six new methods on the automation object.'><font color='#ffffff'>~ automation.ts</font></span><br/><span title='Phase 1. Fire the stage change event at the end of an edit.'><font color='#ffffff'>~ stageEdits.ts</font></span><br/><span title='Phase 1. Fire the selection event from every writer.'><font color='#ffffff'>~ sceneGraphPanel.ts</font></span><br/><span title='Phase 1. Fire the selection event on an empty-space click.'><font color='#ffffff'>~ layout.ts</font></span>"):::changed
    ROOT --> USD("src/usd/<br/><span title='Phase 2. Types for stacks and used files.'><font color='#ffffff'>~ types.ts</font></span><br/><span title='Phase 2. Runtime methods for the new exports.'><font color='#ffffff'>~ UsdWebViewRuntime.ts</font></span>"):::changed
    ROOT --> NAT("native/usd-webview-bindings/src/<br/><span title='Phase 2. GetPrimStack, GetPropertyStack, GetUsedFiles.'><font color='#ffffff'>~ stageApi.cpp</font></span><br/><span title='Phase 2. Register the three functions.'><font color='#ffffff'>~ bindings.cpp</font></span>"):::changed
    ROOT --> PUB("public/usd-webview-bindings/<br/><span title='Phase 2. Wrapper methods.'><font color='#ffffff'>~ usdWebViewBindings.js</font></span><br/><span title='Phase 2. Both runtimes rebuilt.'><font color='#4aa3e0'>↻ wasm32 and wasm64 runtimes</font></span>"):::regenerated
    linkStyle default stroke:#2ec4f5,stroke-width:2px
```

Phase 1 touches only `src/app/`. Phase 2 (next session) touches the other three boxes.

### Code structure

```mermaid
%%{init: {"theme":"base","flowchart":{"curve":"basis","nodeSpacing":40,"rankSpacing":70,"htmlLabels":true,"wrappingWidth":400,"padding":16},"themeVariables":{"primaryColor":"#2b2e3a","primaryTextColor":"#ffffff","primaryBorderColor":"#3d4150","lineColor":"#2ec4f5","clusterBkg":"#252730","clusterBorder":"#3d4150","titleColor":"#9a9aa8","edgeLabelBackground":"#252730"}}}%%
graph LR
    classDef default fill:#2b2e3a,stroke:#3d4150,stroke-width:1.5px,color:#ffffff
    classDef changed fill:#263a4d,stroke:#2ec4f5,stroke-width:3px,color:#ffffff

    UI("P4 One app<br/>Outliner, Model summary<br/>(Angular renderer)") -->|"postMessage request"| INJ("injected script<br/>usd-webview-panel-control.ts")
    INJ -->|"postMessage reply"| UI
    INJ -->|"call"| AUT("__USD_WEBVIEW_AUTOMATION__<br/>automation.ts<br/>six new methods"):::changed
    AUT -->|"copy"| ST("page state<br/>currentStageSummary, allPrims,<br/>selectedPrimPath")
    AUT -->|"getPrimAttributes"| RT("UsdWebViewRuntime")
    RT --> BND("usdWebViewBindings.js")
    BND --> WASM("OpenUSD in WebAssembly<br/>GetSceneGraph, GetPrimAttributes")
    WASM -.->|"phase 2: prim stack,<br/>property stack, used files"| BND
    linkStyle default stroke:#2ec4f5,stroke-width:2px
    linkStyle 7 stroke:#8a8d99,stroke-width:2px
```

Only `getPrimAttributes` reaches native code. The summary and the scene graph are copies of page state.

### Processes

```mermaid
%%{init: {"theme":"base","flowchart":{"curve":"basis","nodeSpacing":40,"rankSpacing":70,"htmlLabels":true,"wrappingWidth":400,"padding":16},"themeVariables":{"primaryColor":"#2b2e3a","primaryTextColor":"#ffffff","primaryBorderColor":"#3d4150","lineColor":"#2ec4f5","clusterBkg":"#252730","clusterBorder":"#3d4150","titleColor":"#9a9aa8","edgeLabelBackground":"#252730"}}}%%
graph LR
    classDef default fill:#2b2e3a,stroke:#3d4150,stroke-width:1.5px,color:#ffffff

    subgraph MAIN["Electron main process"]
        PH("p4one-usd:// protocol handler<br/>serves dist/ and the manifest")
    end
    subgraph REND["Electron renderer, app origin"]
        APPUI("Angular app")
    end
    subgraph FRAME["iframe, origin p4one-usd://viewer"]
        PAGE("viewer page<br/>automation object, state")
        WASM2("OpenUSD wasm<br/>same process as the page")
    end
    DISK("workspace files<br/>read through the manifest")
    PH -->|"index.html with injected script"| PAGE
    PH -->|"staged files"| PAGE
    DISK --> PH
    APPUI <-->|"postMessage<br/>(cross-origin, copies plain data)"| PAGE
    PAGE --> WASM2
    linkStyle default stroke:#2ec4f5,stroke-width:2px
```

The app window cannot read the iframe. `postMessage` is the only door, so every return value must be plain data.

### Storage and exchanges

```mermaid
%%{init: {"theme":"base","themeVariables":{"actorBkg":"#2b2e3a","actorBorder":"#3d4150","actorTextColor":"#ffffff","signalColor":"#2ec4f5","signalTextColor":"#ffffff","noteBkgColor":"#2b2e3a","noteTextColor":"#ffffff","lineColor":"#2ec4f5"}}}%%
sequenceDiagram
    participant App as P4 One app
    participant Inj as injected script
    participant Aut as automation object
    participant St as page state
    App->>Inj: subscribe
    Inj->>Aut: onChange(listener)
    Inj->>Aut: getStageSummary(), getSceneGraph(), getSelectedPrim()
    Aut->>St: copy
    St-->>Inj: summary, prims, selection
    Inj-->>App: postMessage with the three results
    Note over Inj,Aut: onChange does not replay past events, so the first read happens right after subscribing.
    App->>Inj: select prim (a click in the Outliner)
    Inj->>Aut: selectPrim(path)
    Aut-->>Inj: true
    Aut->>Inj: onChange("selection")
    Inj-->>App: postMessage selection
    App->>Inj: attributes of a prim
    Inj->>Aut: getPrimAttributes(path)
    Aut->>Aut: native GetPrimAttributes, one prim
    Aut-->>Inj: PrimAttribute list
    Inj-->>App: postMessage attributes
    Note over Aut,St: A variant or payload edit ends in applyStageEdit, which fires onChange("stage"). The app then reads again.
```

Nothing is stored on disk. Every call except `getPrimAttributes` reads memory the page already holds. The change events are design only: today the page sends no signal after an edit or a selection change.

## Later

- Expose `InspectPrimRelationships` (material bindings) through the automation object.
- Attribute values at a given time code, and full values for long arrays.
- Offer Phase 2 exports upstream.
