from pathlib import Path
import sys

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import assistant
from service import app


@pytest.fixture
def client():
    with TestClient(app) as client:
        yield client


def test_assistant_deterministic_fallback_and_secret_redaction(client, monkeypatch, caplog):
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    payload = {
        "message": "Ký hiệu WATER là gì?",
        "locale": "vi",
        "context_signs": [
            {
                "id": "11111111-1111-4111-8111-111111111111",
                "gloss": "water",
                "meaning_vi": "nước",
                "instructions_vi": "Chạm ngón trỏ chữ W vào cằm hai lần.",
                "topic": "food",
            }
        ],
    }
    res = client.post("/internal/assistant/chat", json=payload)
    assert res.status_code == 200
    body = res.json()
    assert body["provider"] == "fallback"
    assert "WATER" in body["reply"]
    assert "nước" in body["reply"]


def test_assistant_llm_path_and_timeout_fallback(client, monkeypatch, caplog):
    secret = "sk-secret-do-not-leak-999"
    monkeypatch.setenv("LLM_API_KEY", secret)

    async def fake_llm(data, key, model, url, timeout):
        assert key == secret
        return "WATER (nước) được thực hiện bằng tay chữ W chạm cằm."

    monkeypatch.setattr(assistant, "_call_llm", fake_llm)
    res = client.post(
        "/internal/assistant/chat",
        json={"message": "Dạy tôi chữ water", "locale": "vi", "context_signs": []},
    )
    assert res.status_code == 200
    assert res.json()["provider"] == "llm"
    assert secret not in res.text + caplog.text

    async def broken_llm(*args):
        raise RuntimeError("Upstream timeout with " + secret)

    monkeypatch.setattr(assistant, "_call_llm", broken_llm)
    fallback_res = client.post(
        "/internal/assistant/chat",
        json={"message": "Ask anything", "locale": "en", "context_signs": []},
    )
    assert fallback_res.status_code == 200
    assert fallback_res.json()["provider"] == "fallback"
    assert secret not in fallback_res.text + caplog.text

