import { Matrix4, PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";
import { projectAxes } from "../../src/viewer/AxisGizmo";

function cameraLookingDownNegativeZ(): PerspectiveCamera {
  const camera = new PerspectiveCamera();
  camera.updateMatrixWorld(true);
  return camera;
}

function byLabel(axes: ReturnType<typeof projectAxes>, label: string) {
  return axes.find((axis) => axis.label === label)!;
}

describe("projectAxes", () => {
  it("shows X to the right, Y up and Z towards the camera for a camera looking down negative Z", () => {
    const axes = projectAxes(new Matrix4(), cameraLookingDownNegativeZ());

    expect(byLabel(axes, "X")).toMatchObject({ x: 1, depth: 0 });
    expect(byLabel(axes, "Y").y).toBeCloseTo(-1);
    expect(byLabel(axes, "Z").depth).toBeCloseTo(1);
  });

  it("lists the farthest axis first so a nearer axis is drawn over it", () => {
    const axes = projectAxes(new Matrix4(), cameraLookingDownNegativeZ());

    expect(axes[axes.length - 1].label).toBe("Z");
  });

  it("turns the stage axes with the stage when the stage is Z-up", () => {
    const zUpStageToView = new Matrix4().makeRotationX(-Math.PI / 2);
    const axes = projectAxes(zUpStageToView, cameraLookingDownNegativeZ());

    expect(byLabel(axes, "Z").y).toBeCloseTo(-1);
  });

  it("turns the axes when the camera turns around the stage", () => {
    const camera = cameraLookingDownNegativeZ();
    camera.position.set(5, 0, 0);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const axes = projectAxes(new Matrix4(), camera);

    expect(byLabel(axes, "X").depth).toBeCloseTo(1);
    expect(byLabel(axes, "Z").x).toBeCloseTo(-1);
  });
});
