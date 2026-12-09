"""Measure top-five recall on fixed held-out PopSign clips or private webcam Parquets."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from zipfile import ZipFile

import numpy as np

from bundle import describe, write_json
from pilot_model import landmark_tensor
from popsign_data import CACHE, LABELS, RemoteZip, SOURCE, DATASET_VERSION, pick_clips
from reverse_runtime import BUNDLE, MODEL_VERSION, Ranker

OUTPUT = BUNDLE.parent / "reverse-popsign-1"


def heldout(cache):
    cache.mkdir(parents=True, exist_ok=True)
    clips = [c for c in pick_clips(cache) if c.split == "test" and c.label in LABELS]
    missing = [c for c in clips if not (cache / c.filename).is_file()]
    if missing:
        with RemoteZip() as remote, ZipFile(remote) as archive, ThreadPoolExecutor(8) as pool:
            entries = [(archive.getinfo(c.path), cache / c.filename) for c in missing]
            list(pool.map(lambda pair: remote.extract_member(*pair), entries))
    return [(c.identity, c.label, cache / c.filename) for c in clips]


def measure(model, cases):
    totals, hits = Counter(), Counter()
    signers = set()
    weak = 0
    for signer, label, path in cases:
        if label not in model.labels or not signer:
            raise ValueError("Invalid evaluation label or signer group")
        tensor, *_ = landmark_tensor(path)
        candidates = model.rank(tensor)
        weak += int(not candidates)
        hits[label] += int(any(model.labels[c["label_index"]] == label for c in candidates))
        totals[label] += 1
        signers.add(signer)
    if not totals:
        raise ValueError("The evaluation set is empty")
    return {"clips": totals.total(), "signers": len(signers), "hits": hits.total(),
            "recall_at_5": hits.total() / totals.total(), "insufficient_signal": weak,
            "per_label": {k: {"hits": hits[k], "clips": v} for k, v in sorted(totals.items())}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=CACHE)
    parser.add_argument("--webcam", type=Path, help="Private JSON list of {signer_group,label,path}")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    output = args.output or OUTPUT / ("webcam.json" if args.webcam else "benchmark.json")
    model = Ranker()
    if args.webcam:
        cases = [(r["signer_group"], r["label"], args.webcam.parent / r["path"])
                 for r in json.loads(args.webcam.read_bytes())]
        source = "consented held-out Pilot webcam"
    else:
        cases = heldout(args.cache)
        source = f"{SOURCE} v{DATASET_VERSION}, both Public test signers, all in-vocabulary clips"
    report = {"model_version": MODEL_VERSION, "source": source, "beta_webcam_target": 0.75,
              "webcam_measured": bool(args.webcam), **measure(model, cases)}
    output.parent.mkdir(parents=True, exist_ok=True)
    write_json(output, report)
    if not args.webcam:
        fixture = BUNDLE / "golden_fixtures.json"
        cases = json.loads(fixture.read_bytes())["cases"]
        golden = [{"name": c["name"], "candidates": model.rank(np.asarray(c["tensor"], dtype=np.float32)
                                                                .reshape(model.shape))} for c in cases]
        write_json(output.parent / "golden.json", {"tensor_fixture": describe(fixture), "cases": golden})
        write_json(output.parent / "assets.json", {"model_version": MODEL_VERSION,
                   "artifact": describe(BUNDLE / "practice.onnx"), "labels": describe(BUNDLE / "labels.json"),
                   "golden": describe(output.parent / "golden.json")})
    print(f"recall@5 {report['hits']}/{report['clips']} = {report['recall_at_5']:.4f}")


if __name__ == "__main__":
    main()
