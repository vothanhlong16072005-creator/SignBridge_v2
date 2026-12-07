"""Verify the bytes described by an offline model manifest."""

import argparse
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.request import urlopen

MANIFESTS = ("manifest-onnx.json", "manifest-litert.json")
ASSETS = ("artifact", "label_map", "golden", "reference_weights")
FILENAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*")


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def describe(path: Path) -> dict:
    data = path.read_bytes()
    return {"uri": path.name, "bytes": len(data), "sha256": sha256(data)}


def write_json(path: Path, value) -> None:
    path.write_bytes((json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode())


def verify_asset(metadata: dict, data: bytes) -> None:
    if len(data) != metadata["bytes"] or sha256(data) != metadata["sha256"]:
        raise ValueError("Model bundle asset failed integrity verification")


def asset_filename(metadata: dict) -> str:
    name = metadata["uri"]
    if not FILENAME.fullmatch(name):
        raise ValueError("Invalid model bundle asset name")
    return name


def verify_bundle(directory: Path) -> dict:
    manifests = {}
    for name in MANIFESTS:
        manifest = json.loads((directory / name).read_bytes())
        for key in ASSETS:
            metadata = manifest[key]
            verify_asset(metadata, (directory / asset_filename(metadata)).read_bytes())
        manifests[manifest["runtime"]] = manifest
    if set(manifests) != {"onnx", "litert"}:
        raise ValueError("Expected ONNX and LiteRT manifests")
    return manifests


def download_bundle(base_uri: str, directory: Path, manifest_sha256: tuple[str, str]) -> None:
    parsed = urlparse(base_uri)
    local_http = parsed.scheme == "http" and parsed.hostname in ("127.0.0.1", "localhost", "::1")
    if not parsed.hostname or (parsed.scheme != "https" and not local_http):
        raise ValueError("Use HTTPS or HTTP on localhost")
    base = base_uri.rstrip("/") + "/"
    directory.mkdir(parents=True, exist_ok=True)
    downloaded = {}
    for name, digest in zip(MANIFESTS, manifest_sha256, strict=True):
        with urlopen(urljoin(base, name), timeout=30) as response:
            data = response.read(65_537)
        if len(data) > 65_536 or sha256(data) != digest:
            raise ValueError("Model bundle manifest failed integrity verification")
        downloaded[name] = data
        manifest = json.loads(data)
        for key in ASSETS:
            metadata = manifest[key]
            asset = asset_filename(metadata)
            if asset not in downloaded:
                with urlopen(urljoin(base, asset), timeout=30) as response:
                    downloaded[asset] = response.read(metadata["bytes"] + 1)
            verify_asset(metadata, downloaded[asset])
    for name, data in downloaded.items():
        (directory / name).write_bytes(data)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--uri", help="Base URI of the versioned model directory")
    parser.add_argument("--manifest-sha256", nargs=2, metavar=("ONNX_SHA256", "LITERT_SHA256"))
    args = parser.parse_args()
    if args.uri:
        if not args.manifest_sha256:
            parser.error("--uri requires both manifest digests")
        download_bundle(args.uri, args.directory, tuple(args.manifest_sha256))
    manifests = verify_bundle(args.directory)
    for runtime, manifest in manifests.items():
        print(f"{manifest['version']} {runtime} SHA-256 {manifest['artifact']['sha256']}")


if __name__ == "__main__":
    main()
