"""Fit the synthetic baseline and export both runtime artifacts."""

import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from baseline import (
    ARTIFACTS, BUNDLE, INDICES, INPUT_SHAPE, LABEL_SOURCE, MODEL_VERSION, fit_weights,
    preprocess, reference_model, synthetic_frames,
)
from bundle import describe, write_json

import numpy as np
import onnx
import tensorflow as tf
from onnx import TensorProto, helper, numpy_helper

from runtimes import lite_interpreter, lite_signature, onnx_session, onnx_signature


def export_onnx(weights, path: Path) -> None:
    kernel, bias = weights
    graph = helper.make_graph(
        [
            helper.make_node("Flatten", ["landmarks"], ["flattened"], axis=1),
            helper.make_node("Gemm", ["flattened", "kernel", "bias"], ["logits"]),
            helper.make_node("Softmax", ["logits"], ["probabilities"], axis=1),
        ],
        "SignBridge ASL practice baseline",
        [helper.make_tensor_value_info("landmarks", TensorProto.FLOAT, [1, *INPUT_SHAPE])],
        [helper.make_tensor_value_info("probabilities", TensorProto.FLOAT, [1, len(bias)])],
        [numpy_helper.from_array(kernel, "kernel"), numpy_helper.from_array(bias, "bias")],
    )
    model = helper.make_model(graph, producer_name="SignBridge", ir_version=9,
                              opset_imports=[helper.make_opsetid("", 13)])
    onnx.checker.check_model(model)
    onnx.save_model(model, path)


def export_litert(model: tf.keras.Model, path: Path) -> None:
    module = tf.Module()
    weights = [tf.constant(weight) for weight in model.get_weights()]

    @tf.function(input_signature=[tf.TensorSpec((1, *INPUT_SHAPE), tf.float32, name="landmarks")])
    def predict(landmarks):
        probabilities, _ = model.stateless_call(weights, [], landmarks, training=False)
        return {"probabilities": probabilities}

    export_litert_function(module, predict, path)


def export_litert_function(module, predict, path: Path) -> None:
    with TemporaryDirectory() as directory:
        tf.saved_model.save(module, directory, signatures={"serving_default": predict})
        converter = tf.lite.TFLiteConverter.from_saved_model(directory)
        path.write_bytes(converter.convert())


def golden_fixtures(model: tf.keras.Model, labels: list[str]) -> dict:
    cases = [
        ("short-with-padding", 0, 3, False),
        ("long-unmirrored", 4, 11, False),
        ("long-mirrored", 9, 11, True),
        ("missing-coordinates", 2, 6, False),
    ]
    fixtures = []
    for name, label, count, mirrored in cases:
        frames = synthetic_frames(label, count, 149, mirrored)
        if name == "missing-coordinates":
            frames[1][0][1][1] = None
            frames[2].pop()
        tensor = preprocess(frames, mirrored)
        probabilities = model(tensor[None, ...], training=False).numpy()[0]
        ranked = np.argsort(-probabilities, kind="stable")[:5]
        fixtures.append({
            "name": name, "mirrored": mirrored, "frames": frames,
            "tensor": tensor.flatten().tolist(), "probabilities": probabilities.tolist(),
            "top_5": [{"label_index": int(index), "label": labels[index], "probability": float(probabilities[index])}
                      for index in ranked],
        })
    return {"model_version": MODEL_VERSION, "source": "synthetic_landmarks", "input_shape": list(INPUT_SHAPE), "cases": fixtures}


def export_bundle(directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    label_path = directory / "labels.json"
    label_path.write_bytes(LABEL_SOURCE.read_bytes())
    labels = json.loads(label_path.read_bytes())
    if len(labels) != 10 or len(set(labels)) != len(labels):
        raise ValueError("Expected ten distinct Wave 0 Pilot labels")
    weights = fit_weights(len(labels))
    model = reference_model(weights)
    weights_path = directory / "reference-weights.npz"
    np.savez(weights_path, kernel=weights[0], bias=weights[1])
    golden_path = directory / "golden_fixtures.json"
    write_json(golden_path, golden_fixtures(model, labels))

    onnx_path, lite_path = directory / "practice.onnx", directory / "practice.tflite"
    export_onnx(weights, onnx_path)
    export_litert(model, lite_path)
    runtimes = [
        ("onnx", onnx_path, onnx_signature(onnx_session(onnx_path))),
        ("litert", lite_path, lite_signature(lite_interpreter(lite_path))),
    ]
    for runtime, artifact_path, signature in runtimes:
        input_tensor, = signature["inputs"]
        output_tensor, = signature["outputs"]
        if input_tensor["shape"] != [1, *INPUT_SHAPE] or output_tensor["shape"] != [1, len(labels)] or any(
            tensor["dtype"] != "float32" for tensor in (input_tensor, output_tensor)
        ):
            raise ValueError("Unexpected runtime tensor signature")
        manifest = {
            "version": MODEL_VERSION, "task": "practice", "kind": "trained", "runtime": runtime,
            "license": "Original SignBridge synthetic baseline",
            "artifact": describe(artifact_path), "label_map": describe(label_path), "golden": describe(golden_path),
            "reference_weights": describe(weights_path),
            "landmark_indices": INDICES, "input_shape": input_tensor["shape"][1:], "output_classes": output_tensor["shape"][1],
            "tensor_signature": signature, "coordinate_axes": "xyz", "frame_sampling": "uniform_endpoints",
            "normalization": "identity", "mirror": "unmirror_x", "padding": "zero_end", "missing_value_fill": 0,
            "confidence_threshold": 0.8, "benchmarked_devices": [],
            "training_data": {"kind": "synthetic", "samples_per_label": 32},
            "deployment_scope": "runtime_parity_only",
        }
        write_json(directory / f"manifest-{runtime}.json", manifest)
    if directory == BUNDLE:
        (ARTIFACTS / "golden_fixtures.json").write_bytes(golden_path.read_bytes())


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, default=BUNDLE)
    args = parser.parse_args()
    export_bundle(args.directory.resolve())
    print(f"Exported {MODEL_VERSION} for ONNX and LiteRT")


if __name__ == "__main__":
    main()
