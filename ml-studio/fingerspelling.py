"""27-class CTC fingerspelling preprocessing, decoding, CER metric, and ONNX runner."""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Iterable, Sequence

import numpy as np
import onnxruntime as ort

from bundle import verify_asset

SPELLING_MODEL_VERSION = "asl-fs-en-v1"
SPELLING_SCHEMA_VERSION = "holistic-543"
SPELLING_ALPHABET = list("ABCDEFGHIJKLMNOPQRSTUVWXYZ")
SPELLING_BLANK_INDEX = 0
SPELLING_CLASSES = ["<blank>", *SPELLING_ALPHABET]
RIGHT_HAND_INDICES = list(range(522, 543))
LEFT_HAND_INDICES = list(range(501, 522))
SPELLING_FRAMES = 48
SPELLING_HAND_POINTS = 21
SPELLING_BUNDLE = Path(__file__).resolve().parent / "artifacts" / SPELLING_MODEL_VERSION


def extract_hand_sequence(frames: Sequence[Sequence[Sequence[float]]]) -> tuple[np.ndarray, bool]:
    """Sample/pad holistic-543 frames to (48, 21, 3) normalized right-hand coordinates."""
    tensor = np.zeros((SPELLING_FRAMES, SPELLING_HAND_POINTS, 3), dtype=np.float32)
    if not frames:
        return tensor, False

    raw_frames = np.asarray(frames, dtype=np.float32)
    right = raw_frames[:, RIGHT_HAND_INDICES, :]
    left = raw_frames[:, LEFT_HAND_INDICES, :]
    right_active = np.count_nonzero(np.any(right != 0, axis=(1, 2)))
    left_active = np.count_nonzero(np.any(left != 0, axis=(1, 2)))

    if right_active >= 2:
        selected = right
        mirror_x = False
    elif left_active >= 2:
        selected = left
        mirror_x = True
    else:
        return tensor, False

    indices = np.floor(np.linspace(0, len(selected) - 1, SPELLING_FRAMES) + 0.5).astype(int)
    sampled = selected[indices].copy()
    if mirror_x:
        sampled[:, :, 0] *= -1.0

    # Wrist-center only non-zero frames so empty/blank frames stay exact zeros.
    active_mask = np.any(sampled != 0, axis=(1, 2))
    if np.count_nonzero(active_mask) < 2:
        return np.zeros((SPELLING_FRAMES, SPELLING_HAND_POINTS, 3), dtype=np.float32), False

    for t in np.flatnonzero(active_mask):
        wrist = sampled[t, 0, :].copy()
        sampled[t] = sampled[t] - wrist

    return sampled.astype(np.float32), True


def ctc_greedy_decode(logits_or_indices: np.ndarray, blank_index: int = SPELLING_BLANK_INDEX) -> tuple[str, float]:
    """Collapse consecutive duplicates and strip CTC blank tokens into uppercase A-Z."""
    arr = np.asarray(logits_or_indices)
    if arr.ndim == 3:
        arr = arr[0]
    if arr.ndim == 2:
        # Stable softmax over last dim for frame confidence
        shifted = arr - np.max(arr, axis=-1, keepdims=True)
        exp = np.exp(shifted)
        probs = exp / np.sum(exp, axis=-1, keepdims=True)
        path = np.argmax(probs, axis=-1).tolist()
        max_probs = np.max(probs, axis=-1)
    elif arr.ndim == 1:
        path = arr.astype(int).tolist()
        max_probs = np.ones(len(path), dtype=np.float32)
    else:
        raise ValueError("Expected 1D indices or 2D/3D CTC logits")

    chars: list[str] = []
    char_probs: list[float] = []
    prev = None
    for idx, frame_idx in enumerate(path):
        if frame_idx != blank_index and frame_idx != prev:
            if 1 <= frame_idx <= len(SPELLING_ALPHABET):
                chars.append(SPELLING_ALPHABET[frame_idx - 1])
                char_probs.append(float(max_probs[idx]))
        prev = frame_idx

    if not chars:
        return "", 0.0
    confidence = float(sum(char_probs) / len(char_probs))
    return "".join(chars), max(0.0, min(1.0, confidence))


def normalize_spelling_text(text: str) -> str:
    return "".join(ch for ch in text.upper() if "A" <= ch <= "Z")


def edit_distance(a: str, b: str) -> int:
    """Levenshtein distance between two normalized strings."""
    la, lb = len(a), len(b)
    if la == 0:
        return lb
    if lb == 0:
        return la
    prev = list(range(lb + 1))
    for i, ca in enumerate(a, start=1):
        curr = [i] + [0] * lb
        for j, cb in enumerate(b, start=1):
            cost = 0 if ca == cb else 1
            curr[j] = min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
        prev = curr
    return prev[lb]


def compute_cer(pairs: Iterable[tuple[str, str]]) -> dict[str, float | int]:
    """Compute Character Error Rate = sum(edit_distance) / sum(len(ref)) over uppercase A-Z."""
    total_edits = 0
    total_chars = 0
    samples = 0
    for reference, hypothesis in pairs:
        ref = normalize_spelling_text(reference)
        hyp = normalize_spelling_text(hypothesis)
        if not ref:
            continue
        total_edits += edit_distance(ref, hyp)
        total_chars += len(ref)
        samples += 1
    cer = float(total_edits / total_chars) if total_chars > 0 else 0.0
    return {"samples": samples, "total_edits": total_edits, "total_chars": total_chars, "cer": cer}


class SpellingRunner:
    """Loads verified asl-fs-en-v1 ONNX bundle and decodes holistic-543 hand sequences."""

    def __init__(self, directory: Path = SPELLING_BUNDLE):
        manifest = json.loads((directory / "manifest-onnx.json").read_bytes())
        if manifest.get("version") != SPELLING_MODEL_VERSION or manifest.get("task") != "spelling":
            raise ValueError("Unexpected fingerspelling manifest metadata")
        labels = json.loads((directory / "labels.json").read_bytes())
        verify_asset(manifest["label_map"], (directory / "labels.json").read_bytes())
        if labels != SPELLING_CLASSES:
            raise ValueError("Unexpected fingerspelling label map")
        model_bytes = (directory / manifest["artifact"]["uri"]).read_bytes()
        verify_asset(manifest["artifact"], model_bytes)
        self.manifest = manifest
        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        self.session = ort.InferenceSession(model_bytes, options, providers=["CPUExecutionProvider"])

    def predict(self, frames: Sequence[Sequence[Sequence[float]]]) -> dict[str, object]:
        tensor, has_signal = extract_hand_sequence(frames)
        if not has_signal:
            return {"model_version": SPELLING_MODEL_VERSION, "status": "insufficient_signal", "text": "", "confidence": 0.0}
        (logits,) = self.session.run(["logits"], {"landmarks": tensor[None]})
        text, confidence = ctc_greedy_decode(logits, blank_index=SPELLING_BLANK_INDEX)
        if not text or not math.isfinite(confidence):
            return {"model_version": SPELLING_MODEL_VERSION, "status": "insufficient_signal", "text": "", "confidence": 0.0}
        return {
            "model_version": SPELLING_MODEL_VERSION,
            "status": "matched",
            "text": text,
            "confidence": confidence,
        }
