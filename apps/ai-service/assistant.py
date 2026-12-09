"""Private ASL assistant endpoint with optional backend-managed LLM and deterministic RAG fallback."""
from __future__ import annotations

import json
import os
from typing import Literal

import httpx
from pydantic import BaseModel, Field, StringConstraints


class ContextSign(BaseModel):
    id: str
    gloss: str
    meaning_vi: str
    instructions_vi: str = ""
    topic: str = "general"


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=600)
    locale: Literal["vi", "en"] = "vi"
    context_signs: list[ContextSign] = Field(default_factory=list, max_length=8)


def _deterministic_fallback(data: AssistantChatRequest) -> dict[str, str]:
    if data.context_signs:
        lines = []
        for item in data.context_signs[:5]:
            if data.locale == "en":
                tip = f" ({item.instructions_vi})" if item.instructions_vi else ""
                lines.append(f"- {item.gloss.upper()}: {item.meaning_vi}{tip}")
            else:
                tip = f" — Hướng dẫn: {item.instructions_vi}" if item.instructions_vi else ""
                lines.append(f"- {item.gloss.upper()} ({item.meaning_vi}){tip}")
        if data.locale == "en":
            reply = (
                "Grounded ASL dictionary reference:\n"
                + "\n".join(lines)
                + "\nOpen the linked sign card to watch the reference video at 0.5x speed."
            )
        else:
            reply = (
                "Gợi ý từ từ điển ASL SignBridge:\n"
                + "\n".join(lines)
                + "\nBạn có thể bấm trực tiếp thẻ ký hiệu bên dưới để xem video mẫu tốc độ 0.5x."
            )
        return {"reply": reply, "provider": "fallback"}

    if data.locale == "en":
        return {
            "reply": (
                "I could not find an exact gloss match in the published catalog. "
                "Try asking with an ASL gloss or Vietnamese meaning (e.g. 'water', 'hello', 'thank you', 'school')."
            ),
            "provider": "fallback",
        }
    return {
        "reply": (
            "Mình chưa tìm thấy từ trùng khớp trực tiếp trong danh mục hiện có. "
            "Hãy thử hỏi theo nghĩa tiếng Việt hoặc gloss tiếng Anh (ví dụ: 'nước', 'xin chào', 'cảm ơn', 'trường học')."
        ),
        "provider": "fallback",
    }


async def _call_llm(data: AssistantChatRequest, key: str, model: str, url: str, timeout: float) -> str:
    system_prompt = (
        "You are SignBridge ASL Tutor. Answer concisely in "
        + ("Vietnamese" if data.locale == "vi" else "English")
        + ". Ground vocabulary facts strictly in the provided context_signs JSON. "
        "Do not invent signs not in context_signs."
    )
    user_payload = json.dumps(
        {
            "question": data.message,
            "context_signs": [item.model_dump() for item in data.context_signs],
        },
        ensure_ascii=False,
    )
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.post(
            url,
            headers={"Authorization": "Bearer " + key},
            json={
                "model": model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_payload},
                ],
            },
        )
        response.raise_for_status()
        content = response.json()["choices"][0]["message"]["content"]
        if not isinstance(content, str) or not content.strip():
            raise ValueError("Empty assistant completion")
        return content.strip()


async def answer_chat(data: AssistantChatRequest) -> dict[str, str]:
    key = os.getenv("LLM_API_KEY", "").strip()
    if key:
        model = os.getenv("LLM_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini"
        url = os.getenv("LLM_API_URL", "https://api.openai.com/v1/chat/completions").strip()
        try:
            timeout = float(os.getenv("LLM_TIMEOUT_SECONDS", "8"))
        except ValueError:
            timeout = 8.0
        try:
            reply = await _call_llm(data, key, model, url, min(max(timeout, 1.0), 15.0))
            return {"reply": reply, "provider": "llm"}
        except Exception:
            # Never log provider secrets or learner prompt text.
            pass
    return _deterministic_fallback(data)

