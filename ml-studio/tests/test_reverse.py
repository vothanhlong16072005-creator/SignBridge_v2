import json

import numpy as np
import pytest

from bundle import verify_asset
from finetune_practice import load_pilot
from reverse_runtime import BUNDLE, Ranker


def test_retrieval_golden_and_weak_signal():
    model = Ranker()
    directory = BUNDLE.parent / "reverse-popsign-1"
    assets = json.loads((directory / "assets.json").read_bytes())
    golden = (directory / "golden.json").read_bytes()
    verify_asset(assets["golden"], golden)
    fixture = (BUNDLE / "golden_fixtures.json").read_bytes()
    verify_asset(json.loads(golden)["tensor_fixture"], fixture)
    for case, expected in zip(json.loads(fixture)["cases"], json.loads(golden)["cases"], strict=True):
        ranked = model.rank(np.asarray(case["tensor"], dtype=np.float32).reshape(model.shape))
        assert [c["label_index"] for c in ranked] == [c["label_index"] for c in expected["candidates"]]
        assert [c["score"] for c in ranked] == pytest.approx([c["score"] for c in expected["candidates"]], abs=1e-5)
    assert model.rank(np.zeros(model.shape, dtype=np.float32)) == []


def test_new_pilot_rejects_signer_leakage(tmp_path, monkeypatch):
    monkeypatch.setattr("finetune_practice.landmark_tensor", lambda _: (np.zeros(1), "right", True, True))
    path = tmp_path / "manifest.json"
    path.write_text(json.dumps([{"signer_group": "group1", "path": split, "split": split, "label": "dog"}
                                for split in ("train", "test")]))
    with pytest.raises(ValueError, match="overlap"):
        load_pilot(path)
