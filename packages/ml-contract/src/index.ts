import { z } from "zod";

const asset = z.object({
  uri: z.string().min(1),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  bytes: z.int().positive(),
});
const tensorDescriptor = z.object({
  name: z.string().min(1),
  shape: z.array(z.int().positive()).min(1),
  dtype: z.string().min(1),
});
export const labelMapSchema = z.array(z.string().min(1)).min(1)
  .refine(labels => new Set(labels).size === labels.length, "Duplicate label");
export const modelManifestSchema = z.object({
  version: z.string().min(1),
  task: z.enum(["practice", "reverse", "spelling"]),
  kind: z.enum(["fixture", "trained"]),
  runtime: z.enum(["synthetic", "onnx", "litert"]),
  license: z.string().min(1),
  artifact: asset,
  label_map: asset,
  golden: asset,
  reference_weights: asset.optional(),
  landmark_indices: z.array(z.int().min(0).max(542)).min(1),
  input_shape: z.tuple([z.int().positive(), z.int().positive(), z.literal(3)]),
  output_classes: z.int().positive(),
  tensor_signature: z.object({
    inputs: z.array(tensorDescriptor).min(1),
    outputs: z.array(tensorDescriptor).min(1),
  }).optional(),
  coordinate_axes: z.literal("xyz"),
  frame_sampling: z.literal("uniform_endpoints"),
  normalization: z.literal("identity"),
  mirror: z.literal("unmirror_x"),
  padding: z.literal("zero_end"),
  missing_value_fill: z.literal(0),
  confidence_threshold: z.number().min(0).max(1),
  benchmarked_devices: z.array(z.string()),
  training_data: z.object({
    kind: z.enum(["synthetic", "real"]),
    samples_per_label: z.int().positive().optional(),
  }).optional(),
  deployment_scope: z.enum(["runtime_parity_only", "learner_practice"]).optional(),
  alphabet: z.array(z.string().min(1)).min(1).optional(),
  decoder: z.enum(["ctc_greedy", "argmax"]).optional(),
  blank_token_index: z.int().nonnegative().optional(),
}).refine(value => value.landmark_indices.length === value.input_shape[1] &&
  new Set(value.landmark_indices).size === value.landmark_indices.length &&
  (value.kind === "fixture" ? value.runtime === "synthetic" && value.benchmarked_devices.length === 0 : value.runtime !== "synthetic"),
  "Manifest shape, unique landmark indices and runtime must agree");
export type ModelManifest = z.infer<typeof modelManifestSchema>;
