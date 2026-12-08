import json
from shutil import copytree

import numpy as np
import pytest

from baseline import ARTIFACTS, BUNDLE, INDICES, preprocess
from bundle import verify_bundle
from evaluate_parity import MAX_PROBABILITY_DELTA, evaluate
from export_model import export_bundle


def test_committed_model_runtime_parity():
    metrics = evaluate(BUNDLE)
    assert metrics["cases"] == 4
    assert metrics["top_1_agreement"] == 1
    assert max(metrics["max_absolute_probability_delta"].values()) < MAX_PROBABILITY_DELTA


def test_real_checkpoint_runtime_parity_and_report():
    directory = ARTIFACTS / "asl-practice-popsign-1"
    manifests = verify_bundle(directory)
    report = json.loads((directory / "benchmark.json").read_bytes())
    for manifest in manifests.values():
        assert manifest["training_data"]["kind"] == "real"
        assert manifest["confidence_threshold"] == report["confidence_threshold"]
        assert manifest["deployment_scope"] == ("learner_practice" if report["targets_met"] else "runtime_parity_only")
    held_out = report["held_out"]
    assert sum(label["support"] for label in held_out["per_label"].values()) == held_out["positives"]
    assert held_out["false_accept_rate"] == held_out["false_accepts"] / held_out["negative_trials"]
    assert held_out["samples"] == held_out["positives"] + held_out["negative_trials"]
    metrics = evaluate(directory)
    assert metrics["top_1_agreement"] == 1
    assert max(metrics["max_absolute_probability_delta"].values()) < MAX_PROBABILITY_DELTA


def test_golden_is_identical_at_handoff_and_versioned_paths():
    assert (ARTIFACTS / "golden_fixtures.json").read_bytes() == (BUNDLE / "golden_fixtures.json").read_bytes()


def test_bundle_rejects_altered_model_bytes(tmp_path):
    bundle = tmp_path / "tampered"
    copytree(BUNDLE, bundle)
    with (bundle / "practice.onnx").open("ab") as artifact:
        artifact.write(b"tampered")
    with pytest.raises(ValueError, match="failed integrity"):
        verify_bundle(bundle)


def test_python_reference_applies_mirror_missing_and_padding_rules():
    capture = [[[INDICES[0], [0.25, np.nan, -0.5]]]]
    result = preprocess(capture, mirrored=True)
    expected = np.zeros_like(result)
    expected[0, 0, :] = [0.75, 0, -0.5]
    if not np.array_equal(result, expected):
        pytest.fail("Preprocessing diverges for missing axes or padding")
    with pytest.raises(ValueError, match="Invalid landmark"):
        preprocess([[[INDICES[0], [np.inf, 0, 0]]]], False)


def test_export_can_reproduce_parity(tmp_path):
    export_bundle(tmp_path)
    assert evaluate(tmp_path)["top_1_agreement"] == 1
    assert (tmp_path / "practice.onnx").read_bytes() == (BUNDLE / "practice.onnx").read_bytes()
