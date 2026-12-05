"""Check the synthetic Wave 0 projection independently of TypeScript."""
import hashlib
import json
import math
from pathlib import Path

FIXTURES = Path(__file__).resolve().parents[1] / "packages" / "ml-contract" / "fixtures"


def read_asset(asset):
    data = (FIXTURES / asset["uri"]).read_bytes()
    assert len(data) == asset["bytes"]
    assert hashlib.sha256(data).hexdigest() == asset["sha256"]
    return json.loads(data)


def main():
    manifest = json.loads((FIXTURES / "pilot-manifest.json").read_bytes())
    golden = read_asset(manifest["golden"])
    labels = read_asset(manifest["label_map"])
    projection = read_asset(manifest["artifact"])
    assert len(labels) == manifest["output_classes"]
    tensor = []
    for frame in golden["frames"]:
        points = dict(frame)
        for index in manifest["landmark_indices"]:
            point = points.get(index)
            if point is None:
                tensor.extend([0, 0, 0])
            else:
                x, y, z = point
                tensor.extend([1 - x if golden["mirrored"] else x, y, z])
    assert tensor == golden["tensor"]
    scores = [math.exp(tensor[index]) for index in projection["offsets"]]
    total = sum(scores)
    assert len(scores) == len(golden["probabilities"])
    for score, probability in zip(scores, golden["probabilities"], strict=True):
        assert math.isclose(score / total, probability, abs_tol=1e-12)
    print("Synthetic fixture matches Python reference")


if __name__ == "__main__":
    main()
