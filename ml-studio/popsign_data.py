"""Acquire the public, versioned Kaggle ISLR rerun clips required for Pilot."""

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from hashlib import sha256
from io import BytesIO, RawIOBase
from pathlib import Path, PurePosixPath
import re
from struct import unpack_from
from threading import local
from urllib.parse import quote
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile
import zlib

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

DATASET = "sohier/461054610546105"
DATASET_VERSION = 5
SOURCE = "https://www.kaggle.com/datasets/" + DATASET
ENDPOINT = "https://www.kaggle.com/api/v1/datasets/download/" + DATASET
INDEX_SHA256 = "7c42bf3440c91e45626484a0be6d07e905f226625ca4218451626feeac5423c2"
CACHE = Path(__file__).resolve().parent / ".popsign-cache"
LABELS = ("apple", "bird", "book", "cat", "dog", "drink", "eat", "fish", "milk", "water")
SOURCE_LABELS = {("food" if label == "eat" else label): label for label in LABELS}
NEGATIVES = ("airplane", "blow", "close", "duck", "face", "hello", "horse", "hungry", "open",
             "orange", "read", "toothbrush")
UNSEEN_NEGATIVES = ("alligator", "bye", "cry", "empty", "hear", "icecream", "shhh", "thirsty")
STORAGE = local()
MAX_MEMBER = 8 * 1024 * 1024


@dataclass(frozen=True)
class Clip:
    path: str
    identity: str
    label: str
    source_label: str
    split: str

    @property
    def filename(self) -> str:
        return sha256(self.path.encode()).hexdigest() + ".parquet"


def session():
    if not hasattr(STORAGE, "session"):
        session = requests.Session()
        session.headers["User-Agent"] = "kaggle-api-v1.7.4"
        policy = Retry(total=3, status_forcelist=(429, 500, 502, 503, 504), backoff_factor=1)
        session.mount("https://", HTTPAdapter(max_retries=policy))
        STORAGE.session = session
    return STORAGE.session


def store_member(data: bytes, destination: Path) -> None:
    if len(data) > MAX_MEMBER or not data.startswith(b"PAR1") or not data.endswith(b"PAR1"):
        raise ValueError("PopSign member is not a supported Parquet file")
    temporary = destination.with_suffix(".partial")
    temporary.write_bytes(data)
    temporary.replace(destination)


def download_member(name: str, destination: Path) -> None:
    if destination.is_file():
        return
    try:
        with session().get(ENDPOINT + "/" + quote(name, safe=""), params={"datasetVersionNumber": DATASET_VERSION},
                           stream=True, timeout=(12, 30)) as response:
            response.raise_for_status()
            data = response.raw.read(MAX_MEMBER + 1, decode_content=True)
    except (requests.RequestException, OSError):
        raise RuntimeError("PopSign member download failed") from None
    if data.startswith(b"PK\x03\x04") and len(data) <= MAX_MEMBER:
        try:
            with ZipFile(BytesIO(data)) as archive:
                entry, = archive.infolist()
                if PurePosixPath(entry.filename).name != PurePosixPath(name).name or entry.file_size > MAX_MEMBER:
                    raise ValueError("Unexpected member in PopSign download")
                data = archive.read(entry)
        except (BadZipFile, ValueError):
            raise ValueError("Invalid PopSign member archive") from None
    store_member(data, destination)


class RemoteZip(RawIOBase):
    """Read the public archive directory and selected member ranges over HTTPS."""

    def __init__(self):
        try:
            with session().get(ENDPOINT, params={"datasetVersionNumber": DATASET_VERSION},
                               allow_redirects=False, stream=True, timeout=(12, 30)) as response:
                self.uri = response.headers["Location"]
            if not self.uri.startswith("https://"):
                raise ValueError("Expected an HTTPS archive")
            with session().get(self.uri, headers={"Range": "bytes=0-0"}, stream=True, timeout=(12, 30)) as response:
                match = re.fullmatch(r"bytes 0-0/(\d+)", response.headers.get("Content-Range", ""))
                if response.status_code != 206 or not match:
                    raise ValueError("Archive service did not provide an exact range")
                self.length = int(match[1])
        except (requests.RequestException, KeyError):
            raise RuntimeError("PopSign public archive is unavailable") from None
        self.position = 0

    def tell(self):
        return self.position

    def seekable(self):
        return True

    def seek(self, offset, whence=0):
        position = (0, self.position, self.length)[whence] + offset
        if position < 0:
            raise OSError("Invalid PopSign archive position")
        self.position = position
        return position

    def read(self, size=-1):
        count = min(self.length - self.position, size if size >= 0 else self.length)
        if count <= 0:
            return b""
        data = self.read_range(self.position, count)
        self.position += count
        return data

    def read_range(self, start, length):
        end = min(start + length, self.length) - 1
        try:
            with session().get(self.uri, headers={"Range": f"bytes={start}-{end}"},
                               stream=True, timeout=(12, 40)) as response:
                if (response.status_code != 206 or
                        response.headers.get("Content-Range") != f"bytes {start}-{end}/{self.length}"):
                    raise ValueError("Archive service returned a different range")
                data = response.raw.read(end - start + 1)
        except (requests.RequestException, OSError):
            raise RuntimeError("PopSign archive range download failed") from None
        if len(data) != end - start + 1:
            raise ValueError("Archive range was truncated")
        return data

    def extract_member(self, entry, destination: Path):
        if destination.is_file():
            return
        if not 0 < entry.file_size <= MAX_MEMBER or entry.compress_size > MAX_MEMBER or entry.flag_bits & 1:
            raise ValueError("PopSign archive member exceeds expected bounds")
        raw = self.read_range(entry.header_offset, entry.compress_size + 30 + 2 * 65535)
        if raw[:4] != b"PK\x03\x04":
            raise ValueError("PopSign archive member header is invalid")
        filename_size, extra_size = unpack_from("<HH", raw, 26)
        offset = 30 + filename_size + extra_size
        payload = raw[offset:offset + entry.compress_size]
        if entry.compress_type == ZIP_DEFLATED:
            decompressor = zlib.decompressobj(-zlib.MAX_WBITS)
            data = decompressor.decompress(payload, entry.file_size + 1)
            if not decompressor.eof:
                raise ValueError("PopSign archive member is not a complete stream")
        elif entry.compress_type == ZIP_STORED:
            data = payload
        else:
            raise ValueError("Unexpected PopSign archive compression")
        if len(data) != entry.file_size or zlib.crc32(data) != entry.CRC:
            raise ValueError("PopSign archive member failed integrity verification")
        store_member(data, destination)


def pick_clips(directory: Path) -> list[Clip]:
    import pyarrow.parquet as pq

    index = directory / "labels.parqet"
    download_member(index.name, index)
    if sha256(index.read_bytes()).hexdigest() != INDEX_SHA256:
        raise ValueError("PopSign index digest differs from the pinned release")
    rows = pq.read_table(index, columns=["path", "sign", "Usage"]).to_pylist()
    identities = defaultdict(set)
    for row in rows:
        parts = PurePosixPath(row["path"]).parts
        if (len(parts) != 3 or not re.fullmatch(r"[a-zA-Z0-9_]+", parts[0])
                or not parts[1].isdigit() or not re.fullmatch(r"[0-9]+\.parquet", parts[2])):
            raise ValueError("PopSign index path format changed")
        identities[row["Usage"]].add(parts[1])
    if len(identities["Private"]) != 6 or len(identities["Public"]) != 4 or identities["Public"] & identities["Private"]:
        raise ValueError("PopSign signer partition changed")
    public = sorted(identities["Public"], key=lambda value: sha256(("pilot-v1/" + value).encode()).digest())
    splits = {identity: "train" for identity in identities["Private"]}
    splits.update({identity: "tune" for identity in public[:2]})
    splits.update({identity: "test" for identity in public[2:]})
    by_signer_label = defaultdict(list)
    for row in rows:
        path, label = row["path"], row["sign"]
        identity = PurePosixPath(path).parts[1]
        split = splits[identity]
        if label in SOURCE_LABELS or label in NEGATIVES or (label in UNSEEN_NEGATIVES and split != "train"):
            by_signer_label[identity, label].append(Clip(path, identity, SOURCE_LABELS.get(label, "unknown"), label, split))
    clips = []
    for (_, label), group in sorted(by_signer_label.items()):
        ranked = sorted(group, key=lambda clip: clip.filename)
        limit = 20 if ranked[0].split == "train" else 4
        clips.extend(ranked if label in SOURCE_LABELS else ranked[:limit])
    if len({clip.path for clip in clips}) != len(clips):
        raise ValueError("Duplicate PopSign clip")
    for split in ("train", "tune", "test"):
        if set(clip.label for clip in clips if clip.split == split) != set(LABELS) | {"unknown"}:
            raise ValueError("Missing Pilot label or negative clips")
    return clips


def acquire(directory: Path, workers: int = 24) -> list[Clip]:
    directory.mkdir(parents=True, exist_ok=True)
    clips = pick_clips(directory)
    missing = [clip for clip in clips if not (directory / clip.filename).is_file()]
    if not missing:
        return clips
    with RemoteZip() as remote, ZipFile(remote) as archive, ThreadPoolExecutor(max_workers=workers) as executor:
        entries = [(archive.getinfo(clip.path), directory / clip.filename) for clip in missing]
        pending = executor.map(lambda item: remote.extract_member(*item), entries)
        for index, _ in enumerate(pending, 1):
            if index % 200 == 0:
                print(f"Cached {len(clips) - len(missing) + index}/{len(clips)} landmark files", flush=True)
    return clips


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=CACHE)
    args = parser.parse_args()
    records = acquire(args.cache)
    print(dict(Counter(clip.split for clip in records)))
