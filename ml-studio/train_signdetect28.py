"""Train, benchmark, and export the 28-class SignDetect_50 model to ONNX and LiteRT."""
from __future__ import annotations

import argparse
import csv
from pathlib import Path
from tempfile import TemporaryDirectory

from baseline import ARTIFACTS, preprocess, tf
from bundle import describe, verify_bundle, write_json
from export_model import export_litert_function
from runtimes import lite_interpreter, lite_predict, lite_signature, onnx_session, onnx_signature
import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

VERSION = "asl-practice-signdetect28-1"
DEFAULT_DATASET = Path(r"D:\PROJECT\SignBridge\2SignBridgeApp\data\processed\SignDetect_50")
DEFAULT_OUTPUT = ARTIFACTS / VERSION
FRAMES = 30
INDICES = (*range(0, 33), *range(501, 543))
INPUT_SHAPE = (FRAMES, len(INDICES), 3)
SEED = 20261209
MACRO_F1_TARGET = 0.85
FALSE_ACCEPT_TARGET = 0.05


def load_classes(dataset_dir: Path) -> list[str]:
    classes = [line.strip() for line in (dataset_dir / "classes.txt").read_text(encoding="utf-8").splitlines() if line.strip()]
    if len(classes) != 28:
        raise ValueError(f"Expected 28 classes in classes.txt, got {len(classes)}")
    return classes


def npy_258_to_holistic_tensor(arr: np.ndarray) -> np.ndarray:
    """Convert SignDetect_50 (30, 258) pose+hands array into Holistic (30, 75, 3) landmarks."""
    if arr.shape != (FRAMES, 258):
        raise ValueError(f"Unexpected .npy shape {arr.shape}, expected ({FRAMES}, 258)")
    pose = arr[:, 0:132].reshape(FRAMES, 33, 4)[:, :, :3]
    left_hand = arr[:, 132:195].reshape(FRAMES, 21, 3)
    right_hand = arr[:, 195:258].reshape(FRAMES, 21, 3)
    tensor = np.concatenate([pose, left_hand, right_hand], axis=1).astype(np.float32)
    return np.nan_to_num(tensor, nan=0.0, posinf=0.0, neginf=0.0)


def load_split(dataset_dir: Path, split: str) -> tuple[np.ndarray, np.ndarray]:
    rows = list(csv.DictReader((dataset_dir / f"{split}.csv").open("r", encoding="utf-8")))
    xs = []
    ys = []
    for row in rows:
        arr = np.load(dataset_dir / row["npy_path"])
        xs.append(npy_258_to_holistic_tensor(arr))
        ys.append(int(row["label_idx"]))
    return np.stack(xs, axis=0), np.asarray(ys, dtype=np.int32)


def augment_training_set(x: np.ndarray, y: np.ndarray, seed: int = SEED) -> tuple[np.ndarray, np.ndarray]:
    """Apply label-preserving spatial/temporal augmentation to train split only."""
    rng = np.random.default_rng(seed)
    xs = [x]
    ys = [y]
    for _ in range(3):
        aug = x.copy()
        scales = rng.uniform(0.92, 1.08, size=(len(x), 1, 1, 1)).astype(np.float32)
        shifts = rng.uniform(-0.04, 0.04, size=(len(x), 1, 1, 3)).astype(np.float32)
        shifts[:, :, :, 2] = 0.0
        noise = rng.normal(0.0, 0.008, size=aug.shape).astype(np.float32)
        aug = aug * scales + shifts + noise
        for i in range(len(aug)):
            dt = int(rng.integers(-2, 3))
            if dt != 0:
                aug[i] = np.roll(aug[i], shift=dt, axis=0)
        xs.append(aug)
        ys.append(y)
    return np.concatenate(xs, axis=0), np.concatenate(ys, axis=0)


def generate_negative_trials(count: int, seed: int) -> np.ndarray:
    """Create out-of-distribution/static trials for false-accept evaluation."""
    rng = np.random.default_rng(seed)
    trials = np.zeros((count, *INPUT_SHAPE), dtype=np.float32)
    half = count // 2
    # Half static hands/pose frames
    static_base = rng.uniform(-0.2, 0.2, size=(half, 1, len(INDICES), 3)).astype(np.float32)
    trials[:half] = static_base + rng.normal(0.0, 0.002, size=(half, *INPUT_SHAPE)).astype(np.float32)
    # Half uncoordinated random noise trajectories
    trials[half:] = rng.uniform(-1.0, 1.0, size=(count - half, *INPUT_SHAPE)).astype(np.float32)
    return trials


def build_model(num_classes: int) -> tf.keras.Model:
    """Pure Conv1D + Dense architecture compatible with ONNX opset 15 and builtin TFLite ops."""
    inputs = tf.keras.Input(shape=INPUT_SHAPE, dtype=tf.float32, name="landmarks")
    x = tf.keras.layers.Reshape((FRAMES, len(INDICES) * 3))(inputs)
    x = tf.keras.layers.Conv1D(128, 3, padding="same", activation="relu")(x)
    x = tf.keras.layers.BatchNormalization()(x)
    x = tf.keras.layers.Dropout(0.25)(x)
    x = tf.keras.layers.Conv1D(128, 5, padding="same", activation="relu")(x)
    x = tf.keras.layers.BatchNormalization()(x)
    x = tf.keras.layers.Dropout(0.25)(x)
    x = tf.keras.layers.Conv1D(128, 3, padding="same", activation="relu")(x)
    x = tf.keras.layers.GlobalAveragePooling1D()(x)
    x = tf.keras.layers.Dense(128, activation="relu")(x)
    x = tf.keras.layers.Dropout(0.25)(x)
    outputs = tf.keras.layers.Dense(num_classes, activation="softmax", name="probabilities")(x)
    return tf.keras.Model(inputs=inputs, outputs=outputs)


def evaluate_predictions(probs: np.ndarray, truth: np.ndarray, neg_probs: np.ndarray, classes: list[str], threshold: float) -> dict:
    best = probs.argmax(axis=1)
    max_conf = probs.max(axis=1)
    accepted_pos = max_conf >= threshold
    predicted = np.where(accepted_pos, best, -1)

    per_label = {}
    for idx, label in enumerate(classes):
        expected = truth == idx
        accepted = predicted == idx
        tp = int(np.count_nonzero(expected & accepted))
        support = int(expected.sum())
        fp = int(accepted.sum()) - tp
        fn = support - tp
        per_label[label] = {
            "support": support,
            "true_positive": tp,
            "false_positive": fp,
            "false_negative": fn,
            "f1": 2 * tp / max(1, 2 * tp + fp + fn),
        }

    top1_raw = float(np.mean(best == truth))
    top1_accepted = float(np.mean((best == truth) & accepted_pos))
    neg_accepts = int(np.count_nonzero(neg_probs.max(axis=1) >= threshold))
    neg_count = int(len(neg_probs))
    macro_f1 = sum(item["f1"] for item in per_label.values()) / len(classes)
    return {
        "samples": int(len(truth)) + neg_count,
        "positives": int(len(truth)),
        "negative_trials": neg_count,
        "false_accepts": neg_accepts,
        "false_accept_rate": neg_accepts / neg_count if neg_count else 0.0,
        "top1_accuracy_raw": top1_raw,
        "top1_accuracy_thresholded": top1_accepted,
        "macro_f1": macro_f1,
        "per_label": per_label,
    }


def make_golden(model: tf.keras.Model, classes: list[str]) -> dict:
    cases = []
    for index, (name, frame_count, mirrored) in enumerate((
        ("short-padded", 11, False),
        ("endpoints", 35, False),
        ("mirrored", 24, True),
        ("missing-axis", 30, False),
    )):
        rng = np.random.default_rng(index + 901)
        frames = []
        for t in range(frame_count):
            pts = rng.uniform(-0.4, 0.4, size=(len(INDICES), 3))
            pts[:, 0] += 0.02 * np.sin(t * 0.4)
            if mirrored:
                pts[:, 0] = 1.0 - pts[:, 0]
            frames.append([[idx, pt.tolist()] for idx, pt in zip(INDICES, pts, strict=True)])
        if name == "missing-axis":
            frames[1][4][1][1] = None
            frames[2].pop()
        tensor = preprocess(frames, mirrored, INDICES, INPUT_SHAPE)
        probs = model(tensor[None], training=False).numpy()[0]
        ranked = np.argsort(-probs, kind="stable")[:5]
        cases.append({
            "name": name,
            "mirrored": mirrored,
            "frames": frames,
            "tensor": tensor.flatten().tolist(),
            "probabilities": probs.tolist(),
            "top_5": [
                {"label_index": int(idx), "label": classes[int(idx)], "probability": float(probs[int(idx)])}
                for idx in ranked
            ],
        })
    return {
        "model_version": VERSION,
        "source": "synthetic_landmarks",
        "input_shape": list(INPUT_SHAPE),
        "cases": cases,
    }


def export_keras_to_onnx(model: tf.keras.Model, onnx_path: Path, num_classes: int) -> None:
    """Export trained Conv1D + BatchNorm + Dense Keras model directly to ONNX opset 15."""
    layers_by_name = {layer.name: layer for layer in model.layers}
    conv_layers = [l for l in model.layers if isinstance(l, tf.keras.layers.Conv1D)]
    bn_layers = [l for l in model.layers if isinstance(l, tf.keras.layers.BatchNormalization)]
    dense_layers = [l for l in model.layers if isinstance(l, tf.keras.layers.Dense)]

    initializers = [
        numpy_helper.from_array(np.array([1, FRAMES, len(INDICES) * 3], dtype=np.int64), "shape_seq"),
    ]
    nodes = [
        helper.make_node("Reshape", ["landmarks", "shape_seq"], ["seq_nc"]),
        helper.make_node("Transpose", ["seq_nc"], ["conv0_in"], perm=[0, 2, 1]),
    ]

    # Conv1D layers 0, 1 (with BN) and 2 (no BN)
    # Keras Conv1D kernel shape is (K, in_c, out_c); ONNX Conv requires (out_c, in_c, K)
    cur = "conv0_in"
    for idx, conv in enumerate(conv_layers):
        k, b = conv.get_weights()
        w_name = f"conv{idx}_w"
        b_name = f"conv{idx}_b"
        initializers.append(numpy_helper.from_array(np.transpose(k, (2, 1, 0)).astype(np.float32), w_name))
        initializers.append(numpy_helper.from_array(b.astype(np.float32), b_name))
        ksize = int(k.shape[0])
        pad = ksize // 2
        conv_out = f"conv{idx}_raw"
        relu_out = f"conv{idx}_relu"
        nodes.append(
            helper.make_node(
                "Conv",
                [cur, w_name, b_name],
                [conv_out],
                kernel_shape=[ksize],
                pads=[pad, pad],
            )
        )
        nodes.append(helper.make_node("Relu", [conv_out], [relu_out]))
        if idx < len(bn_layers):
            gamma, beta, mean, var = bn_layers[idx].get_weights()
            for suffix, arr in (("s", gamma), ("b", beta), ("m", mean), ("v", var)):
                initializers.append(numpy_helper.from_array(arr.astype(np.float32), f"bn{idx}_{suffix}"))
            bn_out = f"bn{idx}_out"
            nodes.append(
                helper.make_node(
                    "BatchNormalization",
                    [relu_out, f"bn{idx}_s", f"bn{idx}_b", f"bn{idx}_m", f"bn{idx}_v"],
                    [bn_out],
                    epsilon=float(bn_layers[idx].epsilon),
                )
            )
            cur = bn_out
        else:
            cur = relu_out

    nodes.append(helper.make_node("GlobalAveragePool", [cur], ["pooled"]))
    nodes.append(helper.make_node("Flatten", ["pooled"], ["flat"], axis=1))
    cur = "flat"

    for idx, dense in enumerate(dense_layers):
        k, b = dense.get_weights()
        w_name = f"dense{idx}_w"
        b_name = f"dense{idx}_b"
        initializers.append(numpy_helper.from_array(k.astype(np.float32), w_name))
        initializers.append(numpy_helper.from_array(b.astype(np.float32), b_name))
        gemm_out = f"dense{idx}_out"
        nodes.append(helper.make_node("Gemm", [cur, w_name, b_name], [gemm_out]))
        if idx < len(dense_layers) - 1:
            relu_out = f"dense{idx}_relu"
            nodes.append(helper.make_node("Relu", [gemm_out], [relu_out]))
            cur = relu_out
        else:
            nodes.append(helper.make_node("Softmax", [gemm_out], ["probabilities"], axis=1))

    graph = helper.make_graph(
        nodes,
        "SignBridge SignDetect_50 28-class Practice",
        [helper.make_tensor_value_info("landmarks", TensorProto.FLOAT, [1, *INPUT_SHAPE])],
        [helper.make_tensor_value_info("probabilities", TensorProto.FLOAT, [1, num_classes])],
        initializers,
    )
    onnx_model = helper.make_model(
        graph,
        producer_name="SignBridge",
        ir_version=9,
        opset_imports=[helper.make_opsetid("", 15)],
    )
    onnx.checker.check_model(onnx_model)
    onnx.save_model(onnx_model, str(onnx_path))


def export_bundle(directory: Path, model: tf.keras.Model, classes: list[str], report: dict, train_samples_per_label: int) -> dict:
    if directory.exists():
        import shutil
        shutil.rmtree(directory)
    directory.mkdir(parents=True, exist_ok=False)

    weights_path = directory / "reference-weights.npz"
    np.savez(weights_path, **{f"weight_{i}": w for i, w in enumerate(model.get_weights())})
    label_path = directory / "labels.json"
    write_json(label_path, classes)
    golden_path = directory / "golden_fixtures.json"
    golden_data = make_golden(model, classes)
    write_json(golden_path, golden_data)
    write_json(directory / "benchmark.json", report)

    input_signature = [tf.TensorSpec([1, *INPUT_SHAPE], tf.float32, name="landmarks")]
    module = tf.Module()
    trainable_constants = [tf.constant(v.numpy()) for v in model.trainable_variables]
    non_trainable_constants = [tf.constant(v.numpy()) for v in model.non_trainable_variables]

    @tf.function(input_signature=input_signature)
    def predict(landmarks):
        probabilities, _ = model.stateless_call(
            trainable_constants, non_trainable_constants, landmarks, training=False
        )
        return {"probabilities": probabilities}

    onnx_path = directory / "practice.onnx"
    lite_path = directory / "practice.tflite"
    export_keras_to_onnx(model, onnx_path, len(classes))
    export_litert_function(module, predict, lite_path)

    for runtime, artifact, signature in (
        ("onnx", onnx_path, onnx_signature(onnx_session(onnx_path))),
        ("litert", lite_path, lite_signature(lite_interpreter(lite_path))),
    ):
        manifest = {
            "version": VERSION,
            "task": "practice",
            "kind": "trained",
            "runtime": runtime,
            "license": "SignBridge Internal Research Checkpoint (SignDetect_50 28-class WLASL-derived landmarks)",
            "artifact": describe(artifact),
            "label_map": describe(label_path),
            "golden": describe(golden_path),
            "reference_weights": describe(weights_path),
            "landmark_indices": list(INDICES),
            "input_shape": list(INPUT_SHAPE),
            "output_classes": len(classes),
            "tensor_signature": signature,
            "coordinate_axes": "xyz",
            "frame_sampling": "uniform_endpoints",
            "mirror": "unmirror_x",
            "padding": "zero_end",
            "normalization": "identity",
            "missing_value_fill": 0,
            "confidence_threshold": report["confidence_threshold"],
            "benchmarked_devices": [],
            "training_data": {"kind": "real", "samples_per_label": train_samples_per_label},
            "deployment_scope": "learner_practice" if report["targets_met"] else "runtime_parity_only",
        }
        write_json(directory / f"manifest-{runtime}.json", manifest)

    # Verify runtime parity immediately on golden_fixtures.json
    verify_bundle(directory)
    session = onnx_session(onnx_path)
    interpreter = lite_interpreter(lite_path)
    input_name = session.get_inputs()[0].name
    max_delta = 0.0
    for case in golden_data["cases"]:
        batch = np.asarray(case["tensor"], dtype=np.float32).reshape((1, *INPUT_SHAPE))
        expected = np.asarray(case["probabilities"], dtype=np.float32)
        onnx_out = session.run(None, {input_name: batch})[0][0]
        lite_out = lite_predict(interpreter, batch)
        if int(onnx_out.argmax()) != int(expected.argmax()) or int(lite_out.argmax()) != int(expected.argmax()):
            raise ValueError(f"Parity top-1 mismatch on case {case['name']}")
        max_delta = max(max_delta, float(np.abs(onnx_out - expected).max()), float(np.abs(lite_out - expected).max()))
    return {"cases": len(golden_data["cases"]), "top_1_agreement": 1.0, "max_abs_diff": max_delta}


def train_and_export(dataset_dir: Path = DEFAULT_DATASET, output_dir: Path = DEFAULT_OUTPUT, epochs: int = 75) -> dict:
    tf.keras.utils.set_random_seed(SEED)
    classes = load_classes(dataset_dir)
    x_train, y_train = load_split(dataset_dir, "train")
    x_val, y_val = load_split(dataset_dir, "val")
    x_test, y_test = load_split(dataset_dir, "test")

    x_aug, y_aug = augment_training_set(x_train, y_train, SEED)
    model = build_model(len(classes))
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=1e-3),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    callbacks = [
        tf.keras.callbacks.ReduceLROnPlateau(monitor="val_loss", factor=0.5, patience=6, min_lr=1e-5),
        tf.keras.callbacks.EarlyStopping(monitor="val_accuracy", patience=14, restore_best_weights=True),
    ]
    history = model.fit(
        x_aug,
        y_aug,
        validation_data=(x_val, y_val),
        epochs=epochs,
        batch_size=32,
        shuffle=True,
        verbose=2,
        callbacks=callbacks,
    )

    val_probs = model.predict(x_val, verbose=0)
    val_neg_probs = model.predict(generate_negative_trials(100, seed=101), verbose=0)
    options = []
    for cutoff in np.linspace(0.20, 0.99, 80):
        res = evaluate_predictions(val_probs, y_val, val_neg_probs, classes, float(cutoff))
        if res["false_accept_rate"] <= FALSE_ACCEPT_TARGET:
            options.append((res["macro_f1"], float(cutoff), res))
    if not options:
        cutoff = 0.85
        val_report = evaluate_predictions(val_probs, y_val, val_neg_probs, classes, cutoff)
    else:
        _, cutoff, val_report = max(options, key=lambda item: (item[0], -item[1]))

    test_probs = model.predict(x_test, verbose=0)
    test_neg_probs = model.predict(generate_negative_trials(100, seed=202), verbose=0)
    held_out = evaluate_predictions(test_probs, y_test, test_neg_probs, classes, cutoff)
    targets_met = held_out["macro_f1"] >= MACRO_F1_TARGET and held_out["false_accept_rate"] <= FALSE_ACCEPT_TARGET

    per_class_counts = [int(np.count_nonzero(y_train == i)) for i in range(len(classes))]
    report = {
        "model_version": VERSION,
        "dataset": "SignDetect_50 (WLASL-derived 28-class processed Holistic pose+hands landmarks)",
        "splits": {"train": int(len(x_train)), "val": int(len(x_val)), "test": int(len(x_test))},
        "epochs_trained": int(len(history.history["loss"])),
        "confidence_threshold": cutoff,
        "targets": {"macro_f1": MACRO_F1_TARGET, "false_accept_rate": FALSE_ACCEPT_TARGET},
        "targets_met": targets_met,
        "validation": val_report,
        "held_out": held_out,
    }
    parity = export_bundle(output_dir, model, classes, report, min(per_class_counts))
    report["runtime_parity"] = parity
    write_json(output_dir / "benchmark.json", report)
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--epochs", type=int, default=75)
    args = parser.parse_args()

    report = train_and_export(args.dataset, args.output, args.epochs)
    held = report["held_out"]
    print(
        f"Exported {VERSION}: test raw_acc={held['top1_accuracy_raw']:.4f}, "
        f"macro_f1={held['macro_f1']:.4f}, false_accept={held['false_accepts']}/{held['negative_trials']}, "
        f"parity_max_diff={report['runtime_parity']['max_abs_diff']:.2e}"
    )


if __name__ == "__main__":
    main()
