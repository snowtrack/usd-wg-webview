import type { ViewUpAxis } from "./ThreeViewport";

/** Turns points or normals of a stage whose up axis is X or Z so that its up axis is Y. Y up is copied as it is. */
export function rotateUpVectorsToYUp(values: ArrayLike<number>, axis: ViewUpAxis): Float32Array {
  const transformed = new Float32Array(values.length);
  for (let index = 0; index + 2 < values.length; index += 3) {
    const x = values[index];
    const y = values[index + 1];
    const z = values[index + 2];
    if (axis === "z") {
      transformed[index] = x;
      transformed[index + 1] = z;
      transformed[index + 2] = -y;
    } else if (axis === "x") {
      transformed[index] = -y;
      transformed[index + 1] = x;
      transformed[index + 2] = z;
    } else {
      transformed[index] = x;
      transformed[index + 1] = y;
      transformed[index + 2] = z;
    }
  }
  return transformed;
}
