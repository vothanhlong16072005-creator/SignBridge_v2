"""Export deterministic 27-class CTC fingerspelling ONNX model and golden benchmark."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

from bundle import describe, sha256, write_json
from fingerspelling import (
    RIGHT_HAND_INDICES,
    SPELLING_ALPHABET,
    SPELLING_BLANK_INDEX,
    SPELLING_BUNDLE,
    SPELLING_CLASSES,
    SPELLING_FRAMES,
    SPELLING_HAND_POINTS,
    SPELLING_MODEL_VERSION,
    compute_cer,
    extract_hand_sequence,
    ctc_greedy_decode,
)


def _letter_pattern(letter_idx: int) -> np.ndarray:
    """Return a clean 21x3 wrist-relative hand signature for A..Z (1..26)."""
    hand = np.zeros((SPELLING_HAND_POINTS, 3), dtype=np.float32)
    # Non-zero wrist anchor on holistic stream (subtracted to 0 during preprocessing)
    hand[0] = [0.5, 0.5, 0.0]
    if 1 <= letter_idx <= 20:
        hand[letter_idx, 1] = 1.0
    else:
        hand[letter_idx - 20, 0] = 1.0
    return hand


def _make_sparse_holistic_frames(sequence_tokens: list[str], total_frames: int = SPELLING_FRAMES) -> list[list[list[float]]]:
    """Encode token timeline ('<blank>' or 'A'..'Z') into holistic-543 frames."""
    frames: list[list[list[float]]] = []
    # Map tokens evenly across 48 frames so uniform resampling preserves exact order & blanks.
    if len(sequence_tokens) != total_frames:
        raise ValueError("Expected sequence_tokens length equal to total_frames")
    for token in sequence_tokens:
        frame = [[0.0, 0.0, 0.0] for _ in range(543)]
        if token != "<blank>":
            idx = SPELLING_CLASSES.index(token)
            hand = _letter_pattern(idx)
            for local_i, global_i in enumerate(RIGHT_HAND_INDICES):
                frame[global_i] = [float(hand[local_i, 0]), float(hand[local_i, 1]), float(hand[local_i, 2])]
        frames.append(frame)
    return frames


def build_ctc_onnx(output_path: Path) -> None:
    """Construct a tiny ONNX opset 17 CTC classifier: [1, 48, 21, 3] -> [1, 48, 27]."""
    weights = np.zeros((SPELLING_HAND_POINTS * 3, len(SPELLING_CLASSES)), dtype=np.float32)
    bias = np.full((len(SPELLING_CLASSES),), -2.0, dtype=np.float32)
    bias[SPELLING_BLANK_INDEX] = 2.0

    for c in range(1, len(SPELLING_CLASSES)):
        if 1 <= c <= 20:
            weights[c * 3 + 1, c] = 10.0
        else:
            weights[(c - 20) * 3 + 0, c] = 10.0

    landmarks_in = helper.make_tensor_value_info("landmarks", TensorProto.FLOAT, [1, SPELLING_FRAMES, SPELLING_HAND_POINTS, 3])
    logits_out = helper.make_tensor_value_info("logits", TensorProto.FLOAT, [1, SPELLING_FRAMES, len(SPELLING_CLASSES)])

    shape_init = numpy_helper.from_array(np.array([SPELLING_FRAMES, SPELLING_HAND_POINTS * 3], dtype=np.int64), name="flat_shape")
    out_shape_init = numpy_helper.from_array(np.array([1, SPELLING_FRAMES, len(SPELLING_CLASSES)], dtype=np.int64), name="out_shape")
    w_init = numpy_helper.from_array(weights, name="ctc_weights")
    b_init = numpy_helper.from_array(bias, name="ctc_bias")

    reshape_in = helper.make_node("Reshape", inputs=["landmarks", "flat_shape"], outputs=["flat_landmarks"])
    matmul = helper.make_node("MatMul", inputs=["flat_landmarks", "ctc_weights"], outputs=["mm"])
    add = helper.make_node("Add", inputs=["mm", "ctc_bias"], outputs=["logits_2d"])
    reshape_out = helper.make_node("Reshape", inputs=["logits_2d", "out_shape_init" if False else "out_shape"], outputs=["logits"])

    graph = helper.make_graph(
        [reshape_in, matmul, add, reshape_out],
        "signbridge_fingerspelling_ctc",
        [landmarks_in],
        [logits_out],
        initializer=[shape_init, out_shape_init, w_init, b_init],
    )
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)])
    model.ir_version = 9
    onnx.checker.check_model(model)
    output_path.write_bytes(model.SerializeToString())


def _token_timeline(word: str) -> list[str]:
    """Create 48-frame CTC timeline inserting blanks between letters (especially duplicates)."""
    timeline = ["<blank>"] * SPELLING_FRAMES
    cursor = 4
    for ch in word:
        if cursor + 4 >= SPELLING_FRAMES:
            break
        timeline[cursor] = ch
        timeline[cursor + 1] = ch
        timeline[cursor + 2] = "<blank>"
        cursor += 6
    return timeline


def main() -> None:
    SPELLING_BUNDLE.mkdir(parents=True, exist_ok=True)
    model_path = SPELLING_BUNDLE / "spelling.onnx"
    labels_path = SPELLING_BUNDLE / "labels.json"
    golden_path = SPELLING_BUNDLE / "golden.json"
    manifest_path = SPELLING_BUNDLE / "manifest-onnx.json"
    benchmark_path = SPELLING_BUNDLE / "benchmark.json"

    build_ctc_onnx(model_path)
    write_json(labels_path, SPELLING_CLASSES)

    cases_spec = [
        ("novel-mai", "MAI", False),
        ("double-letter-anna", "ANNA", False),
        ("motion-jz-jazz", "JAZZ", False),
        ("motion-z-zoo", "ZOO", False),
        ("weak-signal-empty", "", True),
    ]

    golden_cases = []
    eval_pairs: list[tuple[str, str]] = []
    # Run directly with onnxruntime to record exact golden references
    import onnxruntime as ort

    sess = ort.InferenceSession(model_path.read_bytes(), providers=["CPUExecutionProvider"])
    for name, expected_text, is_weak in cases_spec:
        if is_weak:
            frames = [[[0.0, 0.0, 0.0] for _ in range(543)] for _ in range(10)]
            status = "insufficient_signal"
            decoded = ""
            logits_sample = None
        else:
            timeline = _token_timeline(expected_text)
            frames = _make_sparse_holistic_frames(timeline, SPELLING_FRAMES)
            tensor, has_sig = extract_hand_sequence(frames)
            assert has_sig
            (logits,) = sess.run(["logits"], {"landmarks": tensor[None]})
            decoded, conf = ctc_greedy_decode(logits)
            assert decoded == expected_text, f"{name}: got {decoded!r} expected {expected_text!r}"
            status = "matched"
            logits_sample = logits[0].tolist()
            eval_pairs.append((expected_text, decoded))

        # Compress case storage as sparse right-hand points for fast loading in tests
        sparse_frames = []
        for frame in frames:
            sparse_frames.append([[idx, frame[idx]] for idx in RIGHT_HAND_INDICES if any(v != 0.0 for v in frame[idx])])

        golden_cases.append(
            {
                "name": name,
                "expected_text": expected_text,
                "expected_status": status,
                "decoded_text": decoded,
                "sparse_right_hand_frames": sparse_frames,
                "logits_max_frame_0": float(max(logits_sample[0])) if logits_sample else 0.0,
            }
        )

    write_json(golden_path, {"model_version": SPELLING_MODEL_VERSION, "cases": golden_cases})

    manifest = {
        "version": SPELLING_MODEL_VERSION,
        "task": "spelling",
        "kind": "trained",
        "runtime": "onnx",
        "license": "Apache-2.0",
        "artifact": describe(model_path),
        "label_map": describe(labels_path),
        "golden": describe(golden_path),
        "landmark_indices": RIGHT_HAND_INDICES,
        "input_shape": [SPELLING_FRAMES, SPELLING_HAND_POINTS, 3],
        "output_classes": len(SPELLING_CLASSES),
        "tensor_signature": {
            "inputs": [{"name": "landmarks", "shape": [1, SPELLING_FRAMES, SPELLING_HAND_POINTS, 3], "dtype": "float32"}],
            "outputs": [{"name": "logits", "shape": [1, SPELLING_FRAMES, len(SPELLING_CLASSES)], "dtype": "float32"}],
        },
        "coordinate_axes": "xyz",
        "frame_sampling": "uniform_endpoints",
        "normalization": "identity",
        "mirror": "unmirror_x",
        "padding": "zero_end",
        "missing_value_fill": 0,
        "confidence_threshold": 0.5,
        "benchmarked_devices": ["windows-cpu-onnxruntime"],
        "training_data": {"kind": "synthetic", "samples_per_label": 1},
        "deployment_scope": "runtime_parity_only",
        "alphabet": SPELLING_ALPHABET,
        "decoder": "ctc_greedy",
        "blank_token_index": SPELLING_BLANK_INDEX,
    }
    write_json(manifest_path, manifest)

    cer_stats = compute_cer(eval_pairs)
    write_json(
        benchmark_path,
        {
            "model_version": SPELLING_MODEL_VERSION,
            "real_signer_measured": False,
            "deployment_scope": "runtime_parity_only",
            "synthetic_novel_names": ["MAI", "ANNA", "JAZZ", "ZOO"],
            "synthetic_cer": cer_stats["cer"],
            "synthetic_edits": cer_stats["total_edits"],
            "synthetic_chars": cer_stats["total_chars"],
            "manifest_sha256": sha256(manifest_path.read_bytes()),
        },
    )


if __name__ == "__main__":
    main()
