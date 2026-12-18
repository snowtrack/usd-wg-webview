// A fixed axis gizmo in the bottom-right corner of the viewport. It is a plain SVG over the canvas, so it
// is always drawn on top, never scales or moves with the scene, and turns with the camera. It shows the
// stage's own axes (X red, Y green, Z blue), so a Z-up stage reads correctly.

import { type Camera, Matrix4, Vector3 } from "three";

const AXES = [
  { label: "X", color: "#e5484d", direction: new Vector3(1, 0, 0) },
  { label: "Y", color: "#46a758", direction: new Vector3(0, 1, 0) },
  { label: "Z", color: "#3e63dd", direction: new Vector3(0, 0, 1) },
];

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const SIZE = 96;
// Drawn in a 96 unit box and shown at half that, in pixels.
const DISPLAY_SIZE = SIZE / 2;
const CENTER = SIZE / 2;
const ARM = 32;

export interface ProjectedAxis {
  label: string;
  color: string;
  /** Screen offset of the axis tip from the centre, in unit length: x to the right, y down. */
  x: number;
  y: number;
  /** Towards the camera is positive. */
  depth: number;
}

/** The three stage axes as the camera sees them, farthest first. */
export function projectAxes(stageToView: Matrix4, camera: Camera): ProjectedAxis[] {
  const viewToCamera = camera.matrixWorld.clone().invert();
  const projected = AXES.map((axis) => {
    const direction = axis.direction.clone().transformDirection(stageToView).transformDirection(viewToCamera);
    return { label: axis.label, color: axis.color, x: direction.x, y: -direction.y, depth: direction.z };
  });
  return projected.sort((a, b) => a.depth - b.depth);
}

interface AxisParts {
  group: SVGGElement;
  line: SVGLineElement;
  negativeDot: SVGCircleElement;
  tip: SVGCircleElement;
  text: SVGTextElement;
}

function svgElement<T extends SVGElement>(name: string, attributes: Record<string, string>): T {
  const element = document.createElementNS(SVG_NAMESPACE, name) as T;
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

export class AxisGizmo {
  private readonly svg: SVGSVGElement;
  private readonly parts = new Map<string, AxisParts>();

  constructor(host: HTMLElement) {
    this.svg = svgElement<SVGSVGElement>("svg", {
      width: String(DISPLAY_SIZE), height: String(DISPLAY_SIZE), viewBox: `0 0 ${SIZE} ${SIZE}`,
      "aria-hidden": "true", id: "axisGizmo",
    });
    Object.assign(this.svg.style, { position: "absolute", right: "12px", bottom: "12px", pointerEvents: "none", zIndex: "5" });
    this.svg.appendChild(svgElement("circle", { cx: String(CENTER), cy: String(CENTER), r: String(CENTER - 2), fill: "rgba(0,0,0,0.28)" }));
    for (const axis of AXES) {
      const line = svgElement<SVGLineElement>("line", { x1: String(CENTER), y1: String(CENTER), stroke: axis.color, "stroke-width": "4", "stroke-linecap": "round" });
      const negativeDot = svgElement<SVGCircleElement>("circle", { r: "3", fill: axis.color, opacity: "0.45" });
      const tip = svgElement<SVGCircleElement>("circle", { r: "10", fill: axis.color });
      const text = svgElement<SVGTextElement>("text", {
        "text-anchor": "middle", "dominant-baseline": "central", "font-size": "15", "font-weight": "700",
        "font-family": "sans-serif", fill: "#ffffff",
      });
      text.textContent = axis.label;
      const group = svgElement<SVGGElement>("g", {});
      group.append(line, negativeDot, tip, text);
      this.svg.appendChild(group);
      this.parts.set(axis.label, { group, line, negativeDot, tip, text });
    }
    host.appendChild(this.svg);
  }

  setVisible(visible: boolean): void {
    this.svg.style.display = visible ? "" : "none";
  }

  update(stageToView: Matrix4, camera: Camera): void {
    for (const axis of projectAxes(stageToView, camera)) {
      const parts = this.parts.get(axis.label)!;
      const tipX = CENTER + axis.x * ARM;
      const tipY = CENTER + axis.y * ARM;
      parts.line.setAttribute("x2", String(tipX));
      parts.line.setAttribute("y2", String(tipY));
      parts.negativeDot.setAttribute("cx", String(CENTER - axis.x * ARM));
      parts.negativeDot.setAttribute("cy", String(CENTER - axis.y * ARM));
      parts.tip.setAttribute("cx", String(tipX));
      parts.tip.setAttribute("cy", String(tipY));
      parts.text.setAttribute("x", String(tipX));
      parts.text.setAttribute("y", String(tipY));
      // Farthest first, so a nearer axis is drawn over a farther one.
      this.svg.appendChild(parts.group);
    }
  }

  dispose(): void {
    this.svg.remove();
  }
}
