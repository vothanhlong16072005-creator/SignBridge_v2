"""Train an isolated-sign classifier on real Holistic landmarks."""

from dataclasses import dataclass
from hashlib import sha256
from collections import Counter
from pathlib import Path

from baseline import tf
from popsign_data import LABELS, Clip
import numpy as np

VERSION = "asl-practice-popsign-1"
FRAMES = 16
# Holistic wire layout: pose, face, left hand, right hand.
INDICES = (0, 11, 12, 33 + 13, 33 + 14, *range(501, 543))
INPUT_SHAPE = (FRAMES, len(INDICES), 3)
LABEL_INDEX = {label: index for index, label in enumerate((*LABELS, "unknown"))}
UNKNOWN = len(LABELS)
KIND = {"pose": 0, "face": 33, "left_hand": 501, "right_hand": 522}
SEED = 20261208
FINGER_JOINTS = tuple(tuple(range(first, first + 4)) for first in (1, 5, 9, 13, 17))
FEATURES = 152


@dataclass(frozen=True)
class Samples:
    tensor: np.ndarray
    target: np.ndarray
    split: np.ndarray
    hand: np.ndarray
    moving: np.ndarray
    signal: np.ndarray
    unfamiliar: np.ndarray


def landmark_tensor(path: Path) -> tuple[np.ndarray, str, bool, bool]:
    import pyarrow as pa
    import pyarrow.compute as pc
    import pyarrow.parquet as pq

    table = pq.read_table(path, columns=["frame", "type", "landmark_index", "x", "y", "z"])
    frame = table["frame"].to_numpy()
    point = table["landmark_index"].to_numpy() + np.array(list(KIND.values()))[
        pc.index_in(table["type"], value_set=pa.array(list(KIND))).to_numpy()
    ]
    frames = np.unique(frame)
    take = min(FRAMES, len(frames))
    tensor = np.zeros(INPUT_SHAPE, np.float32)
    if take == 0:
        return tensor, "none", False, False
    sampled = frames[np.floor(np.linspace(0, len(frames) - 1, take) + 0.5).astype(int)] if take > 1 else frames[:1]
    row = np.searchsorted(sampled, frame)
    column = np.searchsorted(INDICES, point)
    use = ((row < take) & (sampled[np.minimum(row, take - 1)] == frame) &
           (column < len(INDICES)) & (np.asarray(INDICES)[np.minimum(column, len(INDICES) - 1)] == point))
    coords = np.stack([table[axis].to_numpy()[use] for axis in ("x", "y", "z")], axis=1)
    tensor[row[use], column[use]] = np.where(np.isfinite(coords), coords, 0)

    wrists = tensor[:, [5, 26], :2]
    visible = np.any(wrists != 0, axis=2)
    count = visible.sum(axis=0)
    signal = bool(count.max() > 0)
    if not signal:
        return tensor, "none", False, False
    primary = int(count[1] >= count[0])
    observed = wrists[visible[:, primary], primary]
    moving = float(np.linalg.norm(observed - np.median(observed, axis=0), axis=1).max()) >= 0.045
    return tensor, ("left", "right")[primary], moving, True


def load_samples(directory: Path, clips: list[Clip]) -> Samples:
    from popsign_data import UNSEEN_NEGATIVES

    tensors, hands, moves, signal = zip(*(landmark_tensor(directory / clip.filename) for clip in clips), strict=True)
    splits = reserve_left_signer(clips, hands)
    return Samples(np.asarray(tensors), np.array([LABEL_INDEX[clip.label] for clip in clips]),
                   splits, np.array(hands), np.array(moves), np.array(signal),
                   np.array([clip.source_label in UNSEEN_NEGATIVES for clip in clips]))


def reserve_left_signer(clips: list[Clip], hands) -> np.ndarray:
    coverage = Counter((clip.identity, hand) for clip, hand in zip(clips, hands, strict=True)
                       if clip.split == "train" and clip.label != "unknown")
    eligible = {identity for identity, side in coverage
                if side == "left" and coverage[identity, "left"] > coverage[identity, "right"]}
    if not eligible:
        raise ValueError("No predominantly left-hand signer available for the test set")
    reserved = min(eligible, key=lambda identity: sha256(("pilot-left-heldout/" + identity).encode()).digest())
    negative_counts = Counter()
    split = []
    for clip in clips:
        if clip.identity != reserved:
            split.append(clip.split)
        elif clip.label == "unknown":
            negative_counts[clip.source_label] += 1
            split.append("test" if negative_counts[clip.source_label] <= 4 else "unused")
        else:
            split.append("test")
    return np.asarray(split)


def features(tensor):
    xy = tensor[..., :2]
    nose, left_shoulder, right_shoulder, upper_lip, lower_lip = tf.unstack(xy[..., :5, :], axis=-2)
    lips = (upper_lip + lower_lip) / 2
    origin = tf.where(tf.reduce_any(lips != 0, axis=-1, keepdims=True), lips, nose)
    shoulder_distance = tf.sqrt(tf.reduce_sum(tf.square(left_shoulder - right_shoulder), axis=-1, keepdims=True))
    shoulders_visible = tf.reduce_any(left_shoulder != 0, axis=-1, keepdims=True) & tf.reduce_any(
        right_shoulder != 0, axis=-1, keepdims=True)
    scale = tf.where(shoulders_visible, tf.clip_by_value(shoulder_distance, 0.12, 0.8), 0.32)
    left, right = tensor[..., 5:26, :], tensor[..., 26:47, :]
    left_seen = tf.reduce_any(left[..., 0, :2] != 0, axis=-1)
    right_seen = tf.reduce_any(right[..., 0, :2] != 0, axis=-1)
    use_left = tf.reduce_sum(tf.cast(left_seen, tf.int32), axis=-1) > tf.reduce_sum(tf.cast(right_seen, tf.int32), axis=-1)
    selector = use_left[:, None, None, None]
    flip = tf.where(use_left[:, None, None], tf.constant([-1., 1., 1.]), tf.constant([1., 1., 1.]))

    def hand_features(points):
        wrist = points[..., 0, :]
        visible = tf.reduce_any(wrist[..., :2] != 0, axis=-1, keepdims=True)
        delta = points - wrist[..., None, :]
        palm = tf.sqrt(tf.reduce_sum(tf.square(delta[..., 9, :2]), axis=-1, keepdims=True))
        relative = delta / tf.maximum(palm[..., None, :], 0.02)
        shape = tf.clip_by_value(relative * tf.constant([1., 1., 0.35]), -4., 4.) * flip[..., None, :]
        shape = tf.reshape(shape, [-1, FRAMES, 63])
        position = tf.clip_by_value((wrist[..., :2] - origin) / scale, -4., 4.) * flip[..., :2]
        finger = tf.gather(relative, FINGER_JOINTS, axis=-2)
        bone = finger[..., 1:, :] - finger[..., :-1, :]
        normalized = bone / tf.maximum(tf.sqrt(tf.reduce_sum(tf.square(bone), axis=-1, keepdims=True)), 0.05)
        flexion = tf.reduce_sum(normalized[..., 1:, :] * normalized[..., :-1, :], axis=-1)
        flexion = tf.reshape(flexion, [-1, FRAMES, 10])
        vector = tf.concat([shape, position, flexion, tf.cast(visible, tf.float32)], axis=-1)
        return tf.where(visible, vector, tf.zeros_like(vector))

    primary = hand_features(tf.where(selector, left, right))
    secondary = hand_features(tf.where(selector, right, left))
    return tf.concat([primary, secondary], axis=-1)


def classifier() -> tf.keras.Model:
    clips = tf.keras.Input(shape=(FRAMES, FEATURES))
    values = tf.keras.layers.Conv1D(96, 3, padding="same", activation="relu")(clips)
    context = tf.keras.layers.Conv1D(96, 5, padding="same", activation="relu")(values)
    values = tf.keras.layers.Add()([values, context])
    values = tf.keras.layers.Conv1D(96, 3, padding="same", activation="relu")(values)
    values = tf.keras.layers.Concatenate()([
        tf.keras.layers.GlobalAveragePooling1D()(values),
        tf.keras.layers.GlobalMaxPooling1D()(values),
    ])
    values = tf.keras.layers.Dense(96, activation="relu", kernel_regularizer=tf.keras.regularizers.l2(0.0005))(values)
    values = tf.keras.layers.Dropout(0.25)(values)
    return tf.keras.Model(clips, tf.keras.layers.Dense(UNKNOWN + 1)(values))


def reference_model(path: Path) -> tf.keras.Model:
    model = classifier()
    with np.load(path, allow_pickle=False) as checkpoint:
        model.set_weights([checkpoint[f"weight_{index}"] for index in range(len(model.get_weights()))])
    return model


def augment(data: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    result = data.copy()
    xy = result[..., :2]
    valid = np.any(xy != 0, axis=-1, keepdims=True)
    angle = rng.uniform(-0.22, 0.22, (len(data), 1, 1))
    cosine, sine = np.cos(angle), np.sin(angle)
    x, y = np.moveaxis(xy - 0.5, -1, 0)
    rotated = np.stack((x * cosine - y * sine, x * sine + y * cosine), axis=-1)
    stretch = rng.uniform(0.72, 1.28, (len(data), 1, 1, 2))
    move = rng.uniform(-0.085, 0.085, (len(data), 1, 1, 2))
    xy[:] = np.where(valid, rotated * stretch + move + 0.5, 0)
    reverse = rng.random(len(data)) < 0.5
    mirrored = xy[reverse].copy()
    flipped_x = np.where(valid[reverse, ..., 0], 1 - mirrored[..., 0], 0)
    mirrored[..., 0] = flipped_x
    mirrored[..., 5:47, :] = np.concatenate([mirrored[..., 26:47, :], mirrored[..., 5:26, :]], axis=-2)
    xy[reverse] = mirrored
    depth = result[reverse, ..., 2].copy()
    depth[..., 5:47] = np.concatenate([depth[..., 26:47], depth[..., 5:26]], axis=-1)
    result[reverse, ..., 2] = depth
    drop = rng.random((len(data), FRAMES)) < 0.06
    result[drop] = 0
    for clip, extent in zip(result, rng.integers(-2, 3, len(data)), strict=True):
        if extent:
            clip[:] = np.roll(clip, extent, axis=0)
            if extent > 0:
                clip[:extent] = 0
            else:
                clip[extent:] = 0
    return result


def train(samples: Samples, checkpoint: Path | None = None):
    tf.keras.utils.set_random_seed(SEED)
    tf.config.experimental.enable_op_determinism()
    rng = np.random.default_rng(SEED)
    train_mask = (samples.split == "train") & samples.signal
    tune_mask = (samples.split == "tune") & samples.signal
    original = samples.tensor[train_mask]
    train_tensors = np.concatenate([original, *(augment(original, rng) for _ in range(3))])
    labels = np.tile(samples.target[train_mask], 4)
    train_values = features(train_tensors).numpy()
    tune_values = features(samples.tensor[tune_mask]).numpy()
    model = reference_model(checkpoint) if checkpoint else classifier()
    model.compile(optimizer=tf.keras.optimizers.Adam(0.0001 if checkpoint else 0.001),
                  loss=tf.keras.losses.SparseCategoricalCrossentropy(from_logits=True))
    counts = np.bincount(labels, minlength=UNKNOWN + 1)
    class_weight = counts[:UNKNOWN].mean() / counts
    class_weight[UNKNOWN] *= 3.0
    model.fit(train_values, labels, batch_size=64, epochs=90, verbose=0,
              sample_weight=class_weight[labels],
              validation_data=(tune_values, samples.target[tune_mask]),
              callbacks=[
                  tf.keras.callbacks.EarlyStopping(patience=12, restore_best_weights=True),
                  tf.keras.callbacks.ReduceLROnPlateau(patience=4, factor=0.5, min_lr=0.00005),
              ])
    return model


def probabilities(model, tensor, weights=None):
    values = features(tensor)
    if weights is None:
        logits = model(values, training=False)
    else:
        trainable, non_trainable = weights
        logits, _ = model.stateless_call(trainable, non_trainable, values, training=False)
    probabilities = tf.nn.softmax(logits)
    return probabilities[..., :UNKNOWN] + probabilities[..., UNKNOWN:] / UNKNOWN
