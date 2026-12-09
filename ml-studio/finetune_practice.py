"""Fine-tune the Pilot checkpoint locally on consented new-signer Parquet clips."""
import argparse
import json
from pathlib import Path

import numpy as np

from bundle import describe, write_json
from pilot_model import LABEL_INDEX, Samples, landmark_tensor, train
from reverse_runtime import BUNDLE


def load_pilot(manifest):
    rows = json.loads(manifest.read_bytes())
    groups, paths = {}, set()
    tensors, targets, splits, hands, motion, signals = [], [], [], [], [], []
    for row in rows:
        split, group, label = row["split"], row["signer_group"], row["label"]
        path = (manifest.parent / row["path"]).resolve()
        if (split not in ("train", "test", "tune") or not group or groups.setdefault(group, split) != split
                or path in paths or label not in LABEL_INDEX):
            raise ValueError("Invalid split, label, duplicate clip or signer overlap")
        paths.add(path)
        tensor, hand, moving, signal = landmark_tensor(path)
        tensors.append(tensor)
        targets.append(LABEL_INDEX[label])
        splits.append(split)
        hands.append(hand)
        motion.append(moving)
        signals.append(signal)
    samples = Samples(*map(np.asarray, (tensors, targets, splits, hands, motion, signals)),
                      unfamiliar=np.zeros(len(rows), dtype=bool))
    for split in ("train", "tune", "test"):
        mask = samples.split == split
        if split != "test":
            mask &= samples.signal
        if set(samples.target[mask]) != set(LABEL_INDEX.values()):
            raise ValueError("Each split requires every Pilot label and negative clips")
    return samples, groups


def main():
    from train_pilot import benchmark

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.output.exists():
        parser.error("Choose a new candidate output directory")
    samples, groups = load_pilot(args.manifest)
    checkpoint = BUNDLE / "reference-weights.npz"
    model = train(samples, checkpoint)
    from types import SimpleNamespace
    rows = json.loads(args.manifest.read_bytes())
    report = benchmark(model, samples, [SimpleNamespace(identity=r["signer_group"]) for r in rows])
    for key in ("dataset_version", "index_sha256", "source_label_aliases"):
        report.pop(key)
    report.update(dataset="consented new-signer Pilot", parent_checkpoint=describe(checkpoint),
                  signer_groups=len(groups), deployment_scope="internal_candidate")
    args.output.mkdir(parents=True, exist_ok=False)
    np.savez(args.output / "reference-weights.npz", **{f"weight_{i}": w for i, w in enumerate(model.get_weights())})
    write_json(args.output / "benchmark.json", report)


if __name__ == "__main__":
    main()
