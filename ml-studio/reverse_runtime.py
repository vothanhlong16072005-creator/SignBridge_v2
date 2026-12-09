"""CPU retrieval baseline shared by the offline benchmark and the private service."""
from hashlib import sha256
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort

MODEL_VERSION = "asl-practice-popsign-1"
SCHEMA_VERSION = "holistic-543"
BUNDLE = Path(__file__).resolve().parent / "artifacts" / MODEL_VERSION
MANIFEST_SHA256 = "a44e53e27d4c23c8bf9b0dc9ca5b91ed4ee39b6fea713ef71ae049827fb7c7b3"


def verified(path, digest):
    data = path.read_bytes()
    if sha256(data).hexdigest() != digest:
        raise ValueError("Retrieval asset integrity check failed")
    return data


class Ranker:
    def __init__(self, directory=BUNDLE):
        manifest = json.loads(verified(directory / "manifest-onnx.json", MANIFEST_SHA256))
        self.indices = manifest["landmark_indices"]
        self.shape = tuple(manifest["input_shape"])
        self.labels = json.loads(verified(directory / "labels.json", manifest["label_map"]["sha256"]))
        model = verified(directory / "practice.onnx", manifest["artifact"]["sha256"])
        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        self.session = ort.InferenceSession(model, options, providers=["CPUExecutionProvider"])

    def tensor(self, frames):
        result = np.zeros(self.shape, dtype=np.float32)
        count = min(len(frames), self.shape[0])
        for row, index in enumerate(np.floor(np.linspace(0, len(frames) - 1, count) + 0.5).astype(int)):
            frame = frames[index]
            result[row] = [frame[point] for point in self.indices]
        return result

    def rank(self, tensor):
        # Require a visible wrist in at least two sampled frames.
        visible = np.any(tensor[:, [5, 26], :2] != 0, axis=(1, 2))
        if np.count_nonzero(visible) < 2:
            return []
        scores, = self.session.run(["probabilities"], {"landmarks": tensor[None]})
        return [{"label_index": int(i), "score": float(scores[0, i])}
                for i in np.argsort(-scores[0], kind="stable")[:5]]
