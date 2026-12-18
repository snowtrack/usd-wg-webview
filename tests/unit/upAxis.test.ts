import { describe, expect, it } from "vitest";
import { rotateUpVectorsToYUp } from "../../src/viewer/upAxis";

// Adding 0 turns -0 into +0, which toEqual tells apart.
function rotated(values: number[], axis: "x" | "y" | "z"): number[] {
  return Array.from(rotateUpVectorsToYUp(values, axis)).map((value) => value + 0);
}

describe("rotateUpVectorsToYUp", () => {
  it("turns the +X axis of an X up stage into +Y", () => {
    expect(rotated([1, 0, 0], "x")).toEqual([0, 1, 0]);
  });

  it("keeps the Z axis of an X up stage", () => {
    expect(rotated([0, 0, 2], "x")).toEqual([0, 0, 2]);
  });

  it("turns the +Z axis of a Z up stage into +Y", () => {
    expect(rotated([0, 0, 1], "z")).toEqual([0, 1, 0]);
  });

  it("copies the points of a Y up stage as they are", () => {
    expect(rotated([1, 2, 3], "y")).toEqual([1, 2, 3]);
  });
});
