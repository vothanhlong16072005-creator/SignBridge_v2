"""Internal research comparison on a fixed sample of original ASL Citizen test videos."""
import argparse
import ast
from collections import Counter
import csv
from hashlib import sha256
from io import BytesIO, StringIO
import json
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import cv2
import mediapipe as mp
import numpy as np
from remotezip import RemoteZip
import torch

from reverse_runtime import MODEL_VERSION, Ranker

SOURCE = "https://download.microsoft.com/download/b/8/8/b88c0bae-e6c1-43e1-8726-98cf5af36ca4/ASL_Citizen.zip"
REVISION = "17f0148b00ef87a5957ec103da8d10bd8eb1fa23"
CHECKPOINT = "4b52578ed24ed975756c6447c56ba9bb90576eb302518c9b3aef955bfb20eb01"


def load_model(upstream, weights, classes):
    revision = subprocess.check_output(["git", "-C", upstream, "rev-parse", "HEAD"], text=True).strip()
    if revision != REVISION or sha256(weights.read_bytes()).hexdigest() != CHECKPOINT:
        raise ValueError("Unrecognized ST-GCN source or release")
    directory = upstream / "ST-GCN"
    sys.path.insert(0, str(directory.resolve()))
    from architecture.fc import FC
    from architecture.network import Network
    from architecture.st_gcn import STGCN
    # Read the literal topology from the pinned official evaluator without executing its CUDA training setup.
    graph = next(node.value for node in ast.parse((directory / "stgcn_testing.py").read_bytes()).body
                 if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "graph_args"
                                                         for t in node.targets))
    model = Network(STGCN(2, ast.literal_eval(graph), True), FC(256, classes, dropout_ratio=0.05)).double()
    with ZipFile(weights) as archive:
        state = torch.load(BytesIO(archive.read("ASL_citizen_stgcn_weights.pt")), map_location="cpu", weights_only=True)
    model.load_state_dict(state, strict=True)
    return model.eval()


def extract(path):
    video = cv2.VideoCapture(str(path))
    frames = []
    try:
        with mp.solutions.holistic.Holistic(static_image_mode=False, min_detection_confidence=0.5) as holistic:
            while True:
                valid, image = video.read()
                if not valid:
                    break
                detected = holistic.process(cv2.cvtColor(image, cv2.COLOR_BGR2RGB))
                frame = np.zeros((543, 3), dtype=np.float32)
                for start, group in ((0, detected.pose_landmarks), (33, detected.face_landmarks),
                                     (501, detected.left_hand_landmarks), (522, detected.right_hand_landmarks)):
                    if group:
                        frame[start:start + len(group.landmark)] = [(p.x, p.y, p.z) for p in group.landmark]
                frames.append(frame)
    finally:
        video.release()
    if not frames:
        raise ValueError("Empty or unreadable reference clip")
    return np.stack(frames)


def graph_tensor(frames):
    from asl_citizen_dataset_pose import downsample
    # Upstream uses pose, left hand, right hand after its loader swaps hand blocks.
    data = np.concatenate((frames[:, :33, :2], frames[:, 501:, :2]), axis=1).astype(np.float64)
    if len(data) > 128:
        data = downsample(data, 128)
    data = np.pad(data, ((0, 128 - len(data)), (0, 0), (0, 0)))
    shoulders = data[:, [11, 12]]
    scale = np.linalg.norm(shoulders[:, 0] - shoulders[:, 1], axis=1).mean()
    if scale:
        data = (data - shoulders.mean(axis=(0, 1))) / scale
    indices = [0, 2, 5, 11, 12, 13, 14, 33, 37, 38, 41, 42, 45, 46, 49, 50, 53, 54, 58, 59, 62, 63, 66, 67, 70, 71, 74]
    return torch.from_numpy(data[:, indices].transpose(2, 0, 1)).unsqueeze(0)


def rows(raw):
    return list(csv.DictReader(StringIO(raw.decode("utf-8-sig"))))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("upstream", type=Path)
    parser.add_argument("weights", type=Path)
    args = parser.parse_args()
    torch.set_num_threads(2)
    baseline = Ranker()
    hits = {"stgcn": Counter(), "popsign": Counter()}
    signers, counts = set(), Counter()
    weak = 0
    with RemoteZip(SOURCE, support_suffix_range=False, timeout=40) as archive:
        train = archive.read("ASL_Citizen/splits/train.csv")
        test = archive.read("ASL_Citizen/splits/test.csv")
        training, testing = rows(train), rows(test)
        if {r["Participant ID"] for r in training} & {r["Participant ID"] for r in testing}:
            raise ValueError("Official signer partitions overlap")
        labels = sorted({r["Gloss"].strip() for r in training})
        model = load_model(args.upstream, args.weights, len(labels))
        ordered = sorted(testing, key=lambda r: sha256(r["Video file"].encode()).digest())
        with TemporaryDirectory(dir=args.weights.parent) as scratch, torch.inference_mode():
            video = Path(scratch) / "input.mp4"
            for label in baseline.labels:
                selected = [r for r in ordered if re.fullmatch(re.escape(label.upper()) + r"\d*", r["Gloss"].strip())][:3]
                if len(selected) != 3:
                    raise ValueError("Missing official evaluation stratum")
                for row in selected:
                    video.write_bytes(archive.read("ASL_Citizen/videos/" + row["Video file"]))
                    frames = extract(video)
                    video.unlink()
                    scores = model(graph_tensor(frames)).flatten()
                    hits["stgcn"][label] += int(labels.index(row["Gloss"].strip()) in scores.topk(5).indices.tolist())
                    ranked = baseline.rank(baseline.tensor(frames))
                    hits["popsign"][label] += int(any(baseline.labels[p["label_index"]] == label for p in ranked))
                    weak += int(not ranked)
                    counts[label] += 1
                    signers.add(row["Participant ID"])
                print(f"Evaluated {counts.total()} clips", flush=True)
    result = {"source": SOURCE, "split": "official test", "split_sha256": sha256(test).hexdigest(),
              "training_index_sha256": sha256(train).hexdigest(), "signers": len(signers), "clips": counts.total(),
              "selection": "three lowest SHA-256 video filenames per Pilot gloss family, including numbered variants",
              "extractor": "MediaPipe Holistic 0.10.21 CPU", "upstream_revision": REVISION,
              "stgcn_checkpoint_zip_sha256": CHECKPOINT, "stgcn_classes": len(labels),
              "baseline_version": MODEL_VERSION, "baseline_classes": len(baseline.labels),
              "baseline_insufficient_signal": weak, "pilot_webcam_measured": False,
              "metrics": {model: {"hits": values.total(), "recall_at_5": values.total() / counts.total(),
                                  "per_family_hits": dict(values)} for model, values in hits.items()}}
    output = Path(__file__).resolve().parent / "artifacts/reverse-popsign-1/citizen-test.json"
    output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
