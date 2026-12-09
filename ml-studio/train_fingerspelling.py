"""Train a 27-class CTC Fingerspelling model (<blank> + A..Z) and export ONNX."""
from __future__ import annotations

import argparse
import csv
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
import tensorflow as tf

from export_fingerspelling import _letter_pattern
from fingerspelling import (
    SPELLING_ALPHABET,
    SPELLING_BLANK_INDEX,
    SPELLING_CLASSES,
    SPELLING_FRAMES,
    SPELLING_HAND_POINTS,
    compute_cer,
    ctc_greedy_decode,
)
from runtimes import onnx_session


def build_ctc_keras_model() -> tf.keras.Model:
    """Per-frame temporal Conv1D + Dense encoder outputting (batch, 48, 27) logits."""
    inputs = tf.keras.Input(shape=(SPELLING_FRAMES, SPELLING_HAND_POINTS, 3), dtype=tf.float32, name="landmarks")
    x = tf.keras.layers.Reshape((SPELLING_FRAMES, SPELLING_HAND_POINTS * 3))(inputs)
    x = tf.keras.layers.Conv1D(64, 3, padding="same", activation="relu")(x)
    x = tf.keras.layers.Dense(64, activation="relu")(x)
    outputs = tf.keras.layers.Dense(len(SPELLING_CLASSES), name="logits")(x)
    return tf.keras.Model(inputs=inputs, outputs=outputs)


def export_ctc_onnx(model: tf.keras.Model, output_path: Path) -> None:
    """Export Reshape + Conv1D + Dense + Dense CTC Keras model to ONNX opset 17."""
    conv = next(l for l in model.layers if isinstance(l, tf.keras.layers.Conv1D))
    denses = [l for l in model.layers if isinstance(l, tf.keras.layers.Dense)]
    ck, cb = conv.get_weights()
    d1k, d1b = denses[0].get_weights()
    d2k, d2b = denses[1].get_weights()

    initializers = [
        numpy_helper.from_array(np.array([1, SPELLING_FRAMES, SPELLING_HAND_POINTS * 3], dtype=np.int64), "in_shape"),
        numpy_helper.from_array(np.transpose(ck, (2, 1, 0)).astype(np.float32), "conv_w"),
        numpy_helper.from_array(cb.astype(np.float32), "conv_b"),
        numpy_helper.from_array(d1k.astype(np.float32), "d1_w"),
        numpy_helper.from_array(d1b.astype(np.float32), "d1_b"),
        numpy_helper.from_array(d2k.astype(np.float32), "d2_w"),
        numpy_helper.from_array(d2b.astype(np.float32), "d2_b"),
    ]
    nodes = [
        helper.make_node("Reshape", ["landmarks", "in_shape"], ["seq_nlc"]),
        helper.make_node("Transpose", ["seq_nlc"], ["seq_ncl"], perm=[0, 2, 1]),
        helper.make_node("Conv", ["seq_ncl", "conv_w", "conv_b"], ["conv_raw"], kernel_shape=[3], pads=[1, 1]),
        helper.make_node("Relu", ["conv_raw"], ["conv_relu"]),
        helper.make_node("Transpose", ["conv_relu"], ["feat_nlc"], perm=[0, 2, 1]),
        helper.make_node("MatMul", ["feat_nlc", "d1_w"], ["h1_mm"]),
        helper.make_node("Add", ["h1_mm", "d1_b"], ["h1_bias"]),
        helper.make_node("Relu", ["h1_bias"], ["h1_relu"]),
        helper.make_node("MatMul", ["h1_relu", "d2_w"], ["logits_mm"]),
        helper.make_node("Add", ["logits_mm", "d2_b"], ["logits"]),
    ]
    graph = helper.make_graph(
        nodes,
        "SignBridge Fingerspelling CTC Trained",
        [helper.make_tensor_value_info("landmarks", TensorProto.FLOAT, [1, SPELLING_FRAMES, SPELLING_HAND_POINTS, 3])],
        [helper.make_tensor_value_info("logits", TensorProto.FLOAT, [1, SPELLING_FRAMES, len(SPELLING_CLASSES)])],
        initializers,
    )
    onnx_model = helper.make_model(graph, producer_name="SignBridge", ir_version=9, opset_imports=[helper.make_opsetid("", 17)])
    onnx.checker.check_model(onnx_model)
    onnx.save_model(onnx_model, str(output_path))


def make_smoke_dataset(samples: int = 36, seed: int = 20261209) -> tuple[np.ndarray, np.ndarray, np.ndarray, list[str]]:
    """Build deterministic wrist-relative 3-letter words for CTC pipeline smoke verification."""
    rng = np.random.default_rng(seed)
    words = ["CAT", "DOG", "SUN", "HI"]
    xs = []
    targets = []
    target_lengths = []
    texts = []
    max_len = 3
    for i in range(samples):
        word = words[i % len(words)]
        seq = np.zeros((SPELLING_FRAMES, SPELLING_HAND_POINTS, 3), dtype=np.float32)
        slots = ((3, 11), (17, 25), (31, 39))
        for ch, (s, e) in zip(word, slots[: len(word)], strict=True):
            idx = SPELLING_CLASSES.index(ch)
            pat = np.zeros((SPELLING_HAND_POINTS, 3), dtype=np.float32)
            # Clean distinct wrist-relative finger cue without shifting blank baseline
            if idx <= 20:
                pat[idx, 1] = 1.0
            else:
                pat[idx - 20, 0] = 1.0
            seq[s:e] = pat + rng.normal(0.0, 0.01, size=(e - s, SPELLING_HAND_POINTS, 3)).astype(np.float32)
        xs.append(seq)
        t = [SPELLING_CLASSES.index(c) for c in word] + [0] * (max_len - len(word))
        targets.append(t)
        target_lengths.append(len(word))
        texts.append(word)
    return np.stack(xs), np.asarray(targets, dtype=np.int32), np.asarray(target_lengths, dtype=np.int32), texts


def load_real_dataset(dataset_dir: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray, list[str]]:
    """Load real CTC dataset from index.csv (columns: npy_path, text) with (48, 21, 3) .npy clips."""
    rows = list(csv.DictReader((dataset_dir / "index.csv").open("r", encoding="utf-8")))
    if not rows:
        raise ValueError("Empty fingerspelling dataset index.csv")
    xs = []
    raw_targets = []
    texts = []
    for row in rows:
        arr = np.load(dataset_dir / row["npy_path"]).astype(np.float32)
        if arr.shape != (SPELLING_FRAMES, SPELLING_HAND_POINTS, 3):
            raise ValueError(f"Expected ({SPELLING_FRAMES}, {SPELLING_HAND_POINTS}, 3), got {arr.shape}")
        text = "".join(ch for ch in row["text"].upper() if ch in SPELLING_ALPHABET)
        if not text:
            raise ValueError(f"Invalid empty label in {row['npy_path']}")
        xs.append(arr)
        raw_targets.append([SPELLING_CLASSES.index(ch) for ch in text])
        texts.append(text)
    max_len = max(len(t) for t in raw_targets)
    targets = np.zeros((len(raw_targets), max_len), dtype=np.int32)
    lengths = np.asarray([len(t) for t in raw_targets], dtype=np.int32)
    for i, t in enumerate(raw_targets):
        targets[i, : len(t)] = t
    return np.stack(xs), targets, lengths, texts


def run_training(x: np.ndarray, targets: np.ndarray, lengths: np.ndarray, texts: list[str], epochs: int, output_onnx: Path) -> dict:
    tf.keras.utils.set_random_seed(20261209)
    model = build_ctc_keras_model()
    optimizer = tf.keras.optimizers.Adam(learning_rate=2e-2)
    x_tensor = tf.convert_to_tensor(x, dtype=tf.float32)
    y_tensor = tf.convert_to_tensor(targets, dtype=tf.int32)
    l_tensor = tf.convert_to_tensor(lengths, dtype=tf.int32)
    input_lengths = tf.fill([len(x)], SPELLING_FRAMES)

    @tf.function
    def train_step():
        with tf.GradientTape() as tape:
            logits = model(x_tensor, training=True)
            loss = tf.reduce_mean(
                tf.nn.ctc_loss(
                    labels=y_tensor,
                    logits=logits,
                    label_length=l_tensor,
                    logit_length=input_lengths,
                    logits_time_major=False,
                    blank_index=SPELLING_BLANK_INDEX,
                )
            )
        grads = tape.gradient(loss, model.trainable_variables)
        optimizer.apply_gradients(zip(grads, model.trainable_variables, strict=True))
        return loss

    for _ in range(epochs):
        train_step()

    output_onnx.parent.mkdir(parents=True, exist_ok=True)
    export_ctc_onnx(model, output_onnx)
    session = onnx_session(output_onnx)
    input_name = session.get_inputs()[0].name
    pairs: list[tuple[str, str]] = []
    for i in range(len(x)):
        logits = session.run(None, {input_name: x[i : i + 1]})[0][0]
        pred, _ = ctc_greedy_decode(logits)
        pairs.append((texts[i], pred))
    cer_report = compute_cer(pairs)
    return {"samples": int(len(x)), "epochs": epochs, "mean_cer": float(cer_report["cer"]), "onnx_path": str(output_onnx)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--smoke", action="store_true", help="Run deterministic synthetic CTC smoke training.")
    parser.add_argument("--dataset", type=Path, default=None, help="Directory with index.csv and (48,21,3) .npy clips.")
    parser.add_argument("--epochs", type=int, default=700)
    parser.add_argument("--output", type=Path, default=None)
    args = parser.parse_args()

    if not args.smoke and args.dataset is None:
        parser.error("Specify --smoke or --dataset <dir>")

    with TemporaryDirectory() as tmp:
        out_path = args.output or (Path(tmp) / "fingerspelling-ctc.onnx")
        if args.smoke:
            x, y, lengths, texts = make_smoke_dataset()
        else:
            x, y, lengths, texts = load_real_dataset(args.dataset)
        metrics = run_training(x, y, lengths, texts, args.epochs, out_path)
        print(f"Fingerspelling CTC training complete: samples={metrics['samples']}, mean_cer={metrics['mean_cer']:.4f}")


if __name__ == "__main__":
    main()

