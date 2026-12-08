"""A reproducible Keras nearest-centroid baseline for runtime parity."""

import math
import os
from pathlib import Path

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
os.environ.setdefault("TF_ENABLE_ONEDNN_OPTS", "0")

import numpy as np
import tensorflow as tf

MODEL_VERSION = "asl-practice-baseline-1"
INDICES = (468, 472, 476, 522, 526, 530)
INPUT_SHAPE = (6, len(INDICES), 3)
ARTIFACTS = Path(__file__).resolve().parent / "artifacts"
BUNDLE = ARTIFACTS / MODEL_VERSION
LABEL_SOURCE = ARTIFACTS.parents[1] / "packages/ml-contract/fixtures/pilot-labels.json"


def preprocess(frames, mirrored: bool, indices=INDICES, input_shape=INPUT_SHAPE) -> np.ndarray:
    """Match landmark-core's uniform sampling, unmirror, fill and padding."""
    if not frames:
        raise ValueError("Expected a nonempty capture")
    tensor = np.zeros(input_shape, dtype=np.float32)
    samples = min(len(frames), input_shape[0])
    for time in range(samples):
        position = math.floor(time * (len(frames) - 1) / (samples - 1) + 0.5) if samples > 1 else 0
        points = dict(frames[position])
        for feature, index in enumerate(indices):
            coordinates = points.get(index)
            if coordinates is None:
                continue
            for axis, value in enumerate(coordinates):
                if value is None or math.isnan(value):
                    continue
                if not math.isfinite(value):
                    raise ValueError("Invalid landmark coordinate")
                tensor[time, feature, axis] = 1 - value if axis == 0 and mirrored else value
    return tensor


def synthetic_frames(label_index: int, frame_count: int, seed: int, mirrored: bool = False):
    rng = np.random.default_rng(seed)
    prototype = np.random.default_rng(317 + label_index).normal(0, 0.17, (len(INDICES), 3))
    prototype[:, :2] += 0.5
    motion = rng.uniform(-0.09, 0.09, prototype.shape)
    frames = []
    for time in np.linspace(-1, 1, frame_count):
        frame = prototype + time * motion + rng.normal(0, 0.012, prototype.shape)
        if mirrored:
            frame[:, 0] = 1 - frame[:, 0]
        frames.append([[index, point.tolist()] for index, point in zip(INDICES, frame, strict=True)])
    return frames


def fit_weights(class_count: int) -> tuple[np.ndarray, np.ndarray]:
    training = [
        [preprocess(synthetic_frames(label, 6 + seed % 4, seed), False).flatten() for seed in range(32)]
        for label in range(class_count)
    ]
    centroids = np.asarray(training, dtype=np.float64).mean(axis=1)
    # Squared distance to each fitted centroid reduces to one affine layer.
    temperature = 0.16
    kernel = (2 * centroids.T / temperature).astype(np.float32)
    bias = (-np.square(centroids).sum(axis=1) / temperature).astype(np.float32)
    return kernel, bias


def reference_model(weights: tuple[np.ndarray, np.ndarray]) -> tf.keras.Model:
    kernel, bias = weights
    model = tf.keras.Sequential([
        tf.keras.Input(shape=INPUT_SHAPE, dtype=tf.float32, name="landmarks"),
        tf.keras.layers.Flatten(),
        tf.keras.layers.Dense(len(bias), activation="softmax", name="probabilities"),
    ], name="practice_baseline")
    model.set_weights([kernel, bias])
    return model
