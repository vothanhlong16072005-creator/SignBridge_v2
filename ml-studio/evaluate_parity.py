"""Measure Keras, ONNX Runtime and LiteRT parity on the golden suite."""

import argparse
import json
from pathlib import Path

from baseline import BUNDLE, preprocess, reference_model, tf
from bundle import asset_filename, verify_bundle
import numpy as np
from runtimes import lite_interpreter, lite_predict, lite_signature, onnx_session, onnx_signature

MAX_PROBABILITY_DELTA = 0.01


def evaluate(directory: Path) -> dict:
    manifests = verify_bundle(directory)
    onnx, lite = manifests["onnx"], manifests["litert"]
    for key in ("version", "input_shape", "landmark_indices", "label_map", "golden", "reference_weights"):
        if onnx[key] != lite[key]:
            raise ValueError("Runtime manifests describe different model inputs")
    checkpoint = directory / asset_filename(onnx["reference_weights"])
    if onnx["training_data"]["kind"] == "real":
        from pilot_model import probabilities, reference_model as pilot_reference

        model = pilot_reference(checkpoint)

        def reference(batch):
            return probabilities(model, tf.constant(batch)).numpy()[0]
    else:
        with np.load(checkpoint, allow_pickle=False) as weights:
            model = reference_model((weights["kernel"], weights["bias"]))

        def reference(batch):
            return model(batch, training=False).numpy()[0]
    session = onnx_session(directory / asset_filename(onnx["artifact"]))
    interpreter = lite_interpreter(directory / asset_filename(lite["artifact"]))
    if onnx_signature(session) != onnx["tensor_signature"] or lite_signature(interpreter) != lite["tensor_signature"]:
        raise ValueError("Runtime signature does not match the manifest")

    labels = json.loads((directory / asset_filename(onnx["label_map"])).read_bytes())
    fixture = json.loads((directory / asset_filename(onnx["golden"])).read_bytes())
    shape = tuple(onnx["input_shape"])
    if (fixture["model_version"] != onnx["version"] or tuple(fixture["input_shape"]) != shape or
        fixture["source"] != "synthetic_landmarks" or not fixture["cases"]):
        raise ValueError("Invalid golden fixture metadata")
    maximum = {"tensor": 0.0, "preprocessed": 0.0}
    top_1_matches = 0
    input_name = session.get_inputs()[0].name
    for case in fixture["cases"]:
        tensor = np.asarray(case["tensor"], dtype=np.float32).reshape(shape)
        sampled = preprocess(case["frames"], case["mirrored"], onnx["landmark_indices"], shape)
        if not np.array_equal(tensor, sampled):
            raise ValueError("Preprocessed capture diverges from the golden tensor")
        expected = np.asarray(case["probabilities"], dtype=np.float32)
        for stage, values in (("tensor", tensor), ("preprocessed", sampled)):
            batch = values[None, ...]
            expected_runtime = reference(batch)
            if not np.allclose(expected_runtime, expected, atol=1e-6, rtol=0):
                raise ValueError("Keras probabilities diverge from the golden fixture")
            ranking = np.argsort(-expected_runtime, kind="stable")[:5]
            if len(case["top_5"]) != 5 or any(
                item["label_index"] != index or item["label"] != labels[index] or
                not np.isclose(item["probability"], expected_runtime[index], atol=1e-6, rtol=0)
                for item, index in zip(case["top_5"], ranking, strict=True)
            ):
                raise ValueError("Golden top-five results diverge from the Keras reference")
            actual = [session.run(None, {input_name: batch})[0][0], lite_predict(interpreter, batch)]
            for runtime, output in zip(("ONNX", "LiteRT"), actual, strict=True):
                if not np.isfinite(output).all() or output.shape != expected_runtime.shape:
                    raise ValueError(f"Invalid {runtime} probabilities")
                maximum[stage] = max(maximum[stage], float(np.abs(output - expected_runtime).max()))
            if any(int(output.argmax()) != int(expected_runtime.argmax()) for output in actual):
                raise ValueError("Runtime top-1 differs from the Keras reference")
            if stage == "tensor":
                top_1_matches += 1
    if max(maximum.values()) >= MAX_PROBABILITY_DELTA:
        raise ValueError("Absolute probability delta exceeds the parity limit")
    count = len(fixture["cases"])
    return {"cases": count, "top_1_agreement": top_1_matches / count, "max_absolute_probability_delta": maximum}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    real = BUNDLE.with_name("asl-practice-popsign-1")
    parser.add_argument("--directory", type=Path, default=real if real.is_dir() else BUNDLE)
    args = parser.parse_args()
    print(json.dumps(evaluate(args.directory), indent=2))


if __name__ == "__main__":
    main()
