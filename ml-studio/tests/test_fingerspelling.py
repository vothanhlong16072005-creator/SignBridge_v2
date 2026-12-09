import json
import numpy as np

from fingerspelling import (
    SPELLING_BUNDLE,
    SPELLING_MODEL_VERSION,
    SpellingRunner,
    compute_cer,
    ctc_greedy_decode,
    edit_distance,
)


def _expand_frames(sparse_frames):
    frames = []
    for sparse in sparse_frames:
        dense = [[0.0, 0.0, 0.0] for _ in range(543)]
        for idx, pt in sparse:
            dense[idx] = pt
        frames.append(dense)
    return frames


def test_ctc_greedy_decode_preserves_double_letters_with_blank_and_handles_cer():
    # ANNA: A, A, blank, N, N, blank, N, N, blank, A
    seq = np.array([0, 1, 1, 0, 14, 14, 0, 14, 14, 0, 1, 0], dtype=np.int64)
    text, conf = ctc_greedy_decode(seq)
    assert text == "ANNA"
    assert conf == 1.0

    # Without separating blank, adjacent identical indices collapse
    collapsed, _ = ctc_greedy_decode(np.array([1, 14, 14, 1], dtype=np.int64))
    assert collapsed == "ANA"

    assert edit_distance("JAZZ", "JAZ") == 1
    cer = compute_cer([("Mai", "MAI"), ("JAZZ", ""), ("Zoo", "ZOO")])
    assert cer["total_chars"] == 10
    assert cer["total_edits"] == 4
    assert cer["cer"] == 0.4


def test_spelling_onnx_runner_matches_golden_and_weak_signal():
    runner = SpellingRunner(SPELLING_BUNDLE)
    golden = json.loads((SPELLING_BUNDLE / "golden.json").read_bytes())
    assert golden["model_version"] == SPELLING_MODEL_VERSION
    for case in golden["cases"]:
        frames = _expand_frames(case["sparse_right_hand_frames"])
        result = runner.predict(frames)
        assert result["model_version"] == SPELLING_MODEL_VERSION
        assert result["status"] == case["expected_status"]
        assert result["text"] == case["expected_text"]
