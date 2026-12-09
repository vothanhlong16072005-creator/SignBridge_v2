import { modelManifestSchema, type ModelManifest } from "@signbridge/ml-contract";

export {
  assessFrameLuminance,
  evaluateHandSafeZone,
  type HandSafeZoneAssessment,
  type HandSafeZoneStatus,
  type LuminanceAssessment,
  type LuminanceStatus,
} from "./camera-quality.js";

type Point = readonly [number, number, number] | null;
type Frame = readonly Point[];

export function preprocessLandmarks(frames: readonly Frame[], manifest: ModelManifest, mirrored: boolean): Float32Array {
  const spec = modelManifestSchema.parse(manifest);
  if (frames.length === 0 || frames.some(frame => frame.length !== 543)) throw new Error("Expected nonempty Holistic capture");
  const [sequenceLength, landmarks] = spec.input_shape;
  const output = new Float32Array(sequenceLength * landmarks * 3);
  const samples = Math.min(sequenceLength, frames.length);
  let offset = 0;
  for (let time = 0; time < samples; time += 1) {
    const position = samples === 1 ? 0 : Math.round(time * (frames.length - 1) / (samples - 1));
    const frame = frames[position];
    for (const index of spec.landmark_indices) {
      const point = frame[index];
      for (let axis = 0; axis < 3; axis += 1) {
        const value = point?.[axis];
        if (value === undefined || Number.isNaN(value)) output[offset] = spec.missing_value_fill;
        else {
          if (!Number.isFinite(value)) throw new Error("Invalid landmark coordinate");
          output[offset] = axis === 0 && mirrored ? 1 - value : value;
        }
        offset += 1;
      }
    }
  }
  return output;
}
