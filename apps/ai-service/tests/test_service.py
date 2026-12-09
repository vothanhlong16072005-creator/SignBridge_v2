import asyncio
import json
from pathlib import Path
import sys

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import compose
from service import app, MODEL_VERSION, SCHEMA_VERSION
from fingerspelling import SPELLING_BUNDLE, SPELLING_MODEL_VERSION
from reverse_runtime import BUNDLE


@pytest.fixture
def client():
    with TestClient(app) as client:
        yield client


def test_real_reverse_and_no_input_in_errors(client, caplog):
    assert client.get("/healthz").status_code == 200
    case = json.loads((BUNDLE / "golden_fixtures.json").read_bytes())["cases"][0]
    frames = []
    for sparse in case["frames"]:
        dense = [[0, 0, 0]] * 543
        for index, point in sparse:
            dense[index] = point
        frames.append(dense)
    body = {"schema_version": SCHEMA_VERSION, "model_version": MODEL_VERSION, "landmarks": frames}
    ranked = client.post("/internal/reverse-search", json=body).json()
    assert ranked["status"] == "matched"
    assert [c["label_index"] for c in ranked["candidates"]] == [c["label_index"] for c in case["top_5"]]
    weak = client.post("/internal/reverse-search", json={**body, "landmarks": frames[:1]})
    assert weak.json()["status"] == "insufficient_signal"
    for invalid in ([[[0.123456789, 1]]], frames[:1] * 301, None):
        error = client.post("/internal/reverse-search", json={**body, "landmarks": invalid})
        assert error.status_code == 422
        assert "0.123456789" not in error.text + caplog.text


def test_compose(client, monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "test-only")
    tokens = ["FS:Mai", "NOT", "GO", "TOMORROW", "?"]
    for locale, sentence in (("vi", "Mai không đi ngày mai sao?"), ("en", "Is Mai not going tomorrow?")):
        async def generate(data, *args):
            assert data.tokens == tokens and data.locale == locale
            return sentence
        monkeypatch.setattr(compose, "generate", generate)
        result = client.post("/internal/studio/compose", json={"tokens": tokens, "locale": locale}).json()
        assert (result["status"], result["sentence"], result["tokens"]) == ("ok", sentence, tokens)
    assert not compose.preserves_markers(compose.Composition(tokens=tokens), "Mai is going tomorrow?")
    assert not compose.preserves_markers(compose.Composition(tokens=tokens), "Không đi ngày mai sao?")
    assert not compose.preserves_markers(compose.Composition(tokens=tokens), "Is Mai not going?")


def test_provider_dropping_subject_returns_original_tokens(client, monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "test-only")
    async def changed_subject(*args):
        return "They are not going tomorrow."
    monkeypatch.setattr(compose, "generate", changed_subject)
    tokens = ["I", "NOT", "GO", "TOMORROW"]
    reply = client.post("/internal/studio/compose", json={"tokens": tokens, "locale": "en"}).json()
    assert (reply["tokens"], reply["status"], reply["sentence"]) == (tokens, "fallback", None)


def test_timeout_missing_key_and_invalid_input(client, monkeypatch):
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    url = "/internal/studio/compose"
    body = {"tokens": ["WAIT"]}
    assert client.post(url, json=body).json()["fallback_reason"] == "provider_unconfigured"
    monkeypatch.setenv("LLM_API_KEY", "test-only")
    monkeypatch.setenv("LLM_TIMEOUT_SECONDS", "0.02")
    async def slow(*args):
        await asyncio.sleep(10)
    monkeypatch.setattr(compose, "generate", slow)
    result = client.post(url, json=body).json()
    assert (result["fallback_reason"], result["tokens"], result["sentence"]) == ("timeout", ["WAIT"], None)
    assert client.post(url, json={"tokens": []}).status_code == 422


def test_fingerspelling_endpoint_and_privacy(client, caplog):
    golden = json.loads((SPELLING_BUNDLE / "golden.json").read_bytes())
    case = golden["cases"][1]  # double-letter-anna
    frames = []
    for sparse in case["sparse_right_hand_frames"]:
        dense = [[0.0, 0.0, 0.0] for _ in range(543)]
        for idx, pt in sparse:
            dense[idx] = pt
        frames.append(dense)
    body = {"schema_version": SCHEMA_VERSION, "model_version": SPELLING_MODEL_VERSION, "landmarks": frames}
    matched = client.post("/internal/fingerspelling", json=body)
    assert matched.status_code == 200
    assert matched.json()["status"] == "matched"
    assert matched.json()["text"] == "ANNA"

    weak = client.post("/internal/fingerspelling", json={**body, "landmarks": [[[0, 0, 0]] * 543, [[0, 0, 0]] * 543]})
    assert weak.status_code == 200
    assert weak.json()["status"] == "insufficient_signal"

    bad = client.post("/internal/fingerspelling", json={**body, "landmarks": [[[0.987654321, 0]]]})
    assert bad.status_code == 422
    assert "0.987654321" not in bad.text + caplog.text
