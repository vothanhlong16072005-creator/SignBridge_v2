import json
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

from baseline import ARTIFACTS, preprocess
from bundle import verify_bundle
from evaluate_parity import MAX_PROBABILITY_DELTA
from runtimes import lite_interpreter, lite_predict, lite_signature, onnx_session, onnx_signature
from train_fingerspelling import make_smoke_dataset, run_training
from train_signdetect28 import INDICES, INPUT_SHAPE, VERSION


def test_signdetect28_bundle_integrity_benchmark_and_parity():
    directory = ARTIFACTS / VERSION
    manifests = verify_bundle(directory)
    onnx_m, lite_m = manifests["onnx"], manifests["litert"]

    assert onnx_m["version"] == VERSION
    assert onnx_m["output_classes"] == 28
    assert tuple(onnx_m["input_shape"]) == INPUT_SHAPE
    assert onnx_m["landmark_indices"] == list(INDICES)
    assert onnx_m["training_data"]["kind"] == "real"

    report = json.loads((directory / "benchmark.json").read_bytes())
    held_out = report["held_out"]
    assert held_out["positives"] == 175
    assert held_out["negative_trials"] == 100
    assert sum(item["support"] for item in held_out["per_label"].values()) == 175
    assert onnx_m["deployment_scope"] == ("learner_practice" if report["targets_met"] else "runtime_parity_only")

    session = onnx_session(directory / "practice.onnx")
    interpreter = lite_interpreter(directory / "practice.tflite")
    assert onnx_signature(session) == onnx_m["tensor_signature"]
    assert lite_signature(interpreter) == lite_m["tensor_signature"]

    golden = json.loads((directory / "golden_fixtures.json").read_bytes())
    assert golden["model_version"] == VERSION
    assert len(golden["cases"]) == 4

    input_name = session.get_inputs()[0].name
    for case in golden["cases"]:
        tensor = np.asarray(case["tensor"], dtype=np.float32).reshape(INPUT_SHAPE)
        sampled = preprocess(case["frames"], case["mirrored"], INDICES, INPUT_SHAPE)
        assert np.array_equal(tensor, sampled)
        expected = np.asarray(case["probabilities"], dtype=np.float32)
        onnx_out = session.run(None, {input_name: tensor[None]})[0][0]
        lite_out = lite_predict(interpreter, tensor[None])
        assert int(onnx_out.argmax()) == int(expected.argmax())
        assert int(lite_out.argmax()) == int(expected.argmax())
        assert float(np.abs(onnx_out - expected).max()) < MAX_PROBABILITY_DELTA
        assert float(np.abs(lite_out - expected).max()) < MAX_PROBABILITY_DELTA


def test_fingerspelling_ctc_smoke_trainer():
    with TemporaryDirectory() as tmp:
        x, y, lengths, texts = make_smoke_dataset(samples=36)
        result = run_training(x, y, lengths, texts, epochs=700, output_onnx=Path(tmp) / "smoke.onnx")
        assert (Path(tmp) / "smoke.onnx").exists()
        assert result["mean_cer"] < 0.25

