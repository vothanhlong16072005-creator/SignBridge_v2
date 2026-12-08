"""Fit, benchmark and export a versioned ASL Pilot checkpoint."""

import argparse
from collections import Counter
from pathlib import Path

from baseline import ARTIFACTS, preprocess, synthetic_frames, tf
from bundle import describe, write_json
from export_model import export_litert_function
from pilot_model import INDICES, INPUT_SHAPE, UNKNOWN, VERSION, load_samples, probabilities, train
from popsign_data import CACHE, DATASET_VERSION, INDEX_SHA256, LABELS, SOURCE, acquire, pick_clips
from runtimes import lite_interpreter, lite_signature, onnx_session, onnx_signature
import numpy as np
import onnx
import tf2onnx

OUTPUT = ARTIFACTS / VERSION
MACRO_F1_TARGET = 0.85
FALSE_ACCEPT_TARGET = 0.05


def evaluate(prob, truth, signal, threshold):
    best = prob.argmax(axis=1)
    predicted = np.where(signal & (prob.max(axis=1) >= threshold), best, UNKNOWN)
    per_label = {}
    for index, label in enumerate(LABELS):
        expected = truth == index
        accepted = predicted == index
        tp = int(np.count_nonzero(expected & accepted))
        count = int(expected.sum())
        fp = int(accepted.sum()) - tp
        fn = count - tp
        per_label[label] = {"support": count, "true_positive": tp, "false_positive": fp, "false_negative": fn,
                            "insufficient_signal": int(np.count_nonzero(expected & ~signal)),
                            "f1": 2 * tp / max(1, 2 * tp + fp + fn)}
    negative = truth == UNKNOWN
    accepted = int(np.count_nonzero(negative & (predicted != UNKNOWN)))
    negatives = int(negative.sum())
    return {"samples": int(len(truth)), "positives": int((truth != UNKNOWN).sum()),
            "negative_trials": negatives, "false_accepts": accepted,
            "false_accept_rate": accepted / negatives if negatives else None,
            "macro_f1": sum(item["f1"] for item in per_label.values()) / len(LABELS), "per_label": per_label}


def benchmark(model, samples, clips):
    tuning = samples.split == "tune"
    scores = probabilities(model, samples.tensor[tuning]).numpy()
    options = []
    for cutoff in np.linspace(0.2, 0.995, 160):
        result = evaluate(scores, samples.target[tuning], samples.signal[tuning], float(cutoff))
        if result["false_accept_rate"] <= FALSE_ACCEPT_TARGET:
            options.append((result["macro_f1"], float(cutoff), result))
    if not options:
        cutoff = 1.0
        tuned = evaluate(scores, samples.target[tuning], samples.signal[tuning], cutoff)
    else:
        _, cutoff, tuned = max(options, key=lambda option: (option[0], option[1]))

    heldout = samples.split == "test"
    scores = probabilities(model, samples.tensor[heldout]).numpy()
    truth, signal = samples.target[heldout], samples.signal[heldout]
    tested = evaluate(scores, truth, signal, cutoff)
    crossed = (samples.unfamiliar[heldout]) & (truth == UNKNOWN)
    unseen = int(np.count_nonzero(crossed & signal & (scores.max(axis=1) >= cutoff)))
    tested["unseen_negative_trials"] = int(crossed.sum())
    tested["unseen_false_accepts"] = unseen
    tested["hand_signal_counts"] = dict(Counter(samples.hand[heldout & samples.signal & (samples.target != UNKNOWN)].tolist()))
    tested["motion_counts"] = {"stationary": int(np.count_nonzero(heldout & samples.signal & ~samples.moving & (samples.target != UNKNOWN))),
                               "moving": int(np.count_nonzero(heldout & samples.signal & samples.moving & (samples.target != UNKNOWN)))}
    criteria = tested["macro_f1"] >= MACRO_F1_TARGET and tested["false_accept_rate"] <= FALSE_ACCEPT_TARGET
    return {"dataset": SOURCE, "dataset_version": DATASET_VERSION, "index_sha256": INDEX_SHA256,
            "source_label_aliases": {"food": "eat"},
            "signers": {split: len({clip.identity for clip, assigned in zip(clips, samples.split, strict=True) if assigned == split})
                        for split in ("train", "tune", "test")},
            "confidence_threshold": cutoff,
            "targets": {"macro_f1": MACRO_F1_TARGET, "false_accept_rate": FALSE_ACCEPT_TARGET},
            "targets_met": criteria, "tuning": tuned, "held_out": tested}


def golden(model):
    cases = []
    for index, (name, frame_count, mirrored) in enumerate((
        ("short-padded", 9, False), ("endpoints", 19, False), ("mirrored", 21, True), ("missing-axis", 16, False),
    )):
        samples = synthetic_frames(index, frame_count, seed=17, mirrored=False)
        rng = np.random.default_rng(index + 173)
        frames = []
        for values in samples:
            points = rng.uniform([0.22, 0.22, -0.10], [0.76, 0.74, 0.10], (len(INDICES), 3))
            points[:, :2] += values[0][1][1] * 0.04
            if mirrored:
                points[:, 0] = 1 - points[:, 0]
            frames.append([[key, point.tolist()] for key, point in zip(INDICES, points, strict=True)])
        if name == "missing-axis":
            frames[1][4][1][1] = None
            frames[2].pop()
        tensor = preprocess(frames, mirrored, INDICES, INPUT_SHAPE)
        score = probabilities(model, tensor[None]).numpy()[0]
        ranked = np.argsort(-score, kind="stable")[:5]
        cases.append({"name": name, "mirrored": mirrored, "frames": frames, "tensor": tensor.flatten().tolist(),
                      "probabilities": score.tolist(), "top_5": [
                          {"label_index": int(idx), "label": LABELS[idx], "probability": float(score[idx])} for idx in ranked
                      ]})
    return {"model_version": VERSION, "source": "synthetic_landmarks", "input_shape": INPUT_SHAPE, "cases": cases}


def export(directory: Path, model, report, samples):
    directory.mkdir(parents=True, exist_ok=False)
    path = directory / "reference-weights.npz"
    np.savez(path, **{f"weight_{index}": weight for index, weight in enumerate(model.get_weights())})
    label_path = directory / "labels.json"
    write_json(label_path, LABELS)
    golden_path = directory / "golden_fixtures.json"
    write_json(golden_path, golden(model))
    write_json(directory / "benchmark.json", report)

    input_signature = [tf.TensorSpec([1, *INPUT_SHAPE], tf.float32, name="landmarks")]
    weights = tuple([variable.numpy() for variable in group]
                    for group in (model.trainable_variables, model.non_trainable_variables))
    module = tf.Module()

    @tf.function(input_signature=input_signature)
    def predict(landmarks):
        constants = tuple([tf.constant(value) for value in group] for group in weights)
        return {"probabilities": probabilities(model, landmarks, constants)}

    onnx_path = directory / "practice.onnx"
    lite_path = directory / "practice.tflite"
    onnx_model, _ = tf2onnx.convert.from_function(predict, input_signature, opset=15, output_path=str(onnx_path))
    onnx.checker.check_model(onnx_model)
    export_litert_function(module, predict, lite_path)
    training = samples.target[samples.signal & (samples.split == "train")]
    minimum = min(int(np.count_nonzero(training == index)) for index in range(UNKNOWN))
    for runtime, artifact, signature in (
        ("onnx", onnx_path, onnx_signature(onnx_session(onnx_path))),
        ("litert", lite_path, lite_signature(lite_interpreter(lite_path))),
    ):
        inputs, outputs = signature["inputs"], signature["outputs"]
        if (len(inputs) != 1 or len(outputs) != 1 or inputs[0]["shape"] != [1, *INPUT_SHAPE]
                or outputs[0]["shape"] != [1, UNKNOWN] or inputs[0]["dtype"] != "float32"
                or outputs[0]["dtype"] != "float32"):
            raise ValueError("Unexpected Pilot runtime tensor signature")
        manifest = {
            "version": VERSION, "task": "practice", "kind": "trained", "runtime": runtime,
            "license": "CC0-1.0 (Google/Kaggle ISLR rerun release); derived from PopSign ASL v1.0 (CC BY 4.0)",
            "artifact": describe(artifact), "label_map": describe(label_path), "golden": describe(golden_path),
            "reference_weights": describe(path), "landmark_indices": INDICES,
            "input_shape": INPUT_SHAPE, "output_classes": UNKNOWN, "tensor_signature": signature,
            "coordinate_axes": "xyz", "frame_sampling": "uniform_endpoints", "mirror": "unmirror_x",
            "padding": "zero_end", "normalization": "identity", "missing_value_fill": 0,
            "confidence_threshold": report["confidence_threshold"], "benchmarked_devices": [],
            "training_data": {"kind": "real", "samples_per_label": minimum},
            "deployment_scope": "learner_practice" if report["targets_met"] else "runtime_parity_only",
        }
        write_json(directory / f"manifest-{runtime}.json", manifest)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=CACHE)
    parser.add_argument("--directory", type=Path, default=OUTPUT)
    parser.add_argument("--cached-only", action="store_true")
    args = parser.parse_args()
    clips = pick_clips(args.cache) if args.cached_only else acquire(args.cache)
    samples = load_samples(args.cache, clips)
    print(f"Loaded {len(clips)} real landmark clips.", flush=True)
    model = train(samples)
    report = benchmark(model, samples, clips)
    held_out = report["held_out"]
    print(f"Macro-F1 {held_out['macro_f1']:.4f}; false accept "
          f"{held_out['false_accepts']}/{held_out['negative_trials']}.", flush=True)
    export(args.directory, model, report, samples)


if __name__ == "__main__":
    main()
