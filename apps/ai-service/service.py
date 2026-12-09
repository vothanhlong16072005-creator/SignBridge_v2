"""Private SignBridge inference endpoints."""
from contextlib import asynccontextmanager
import json
import math
from pathlib import Path
import sys

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from assistant import AssistantChatRequest, answer_chat
from compose import Composition, compose

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ml-studio"))
from fingerspelling import SPELLING_MODEL_VERSION, SPELLING_SCHEMA_VERSION, SpellingRunner
from reverse_runtime import MODEL_VERSION, SCHEMA_VERSION, Ranker

MAX_BYTES = 16 * 1024 * 1024


@asynccontextmanager
async def lifespan(app):
    app.state.ranker = Ranker()
    app.state.spelling = SpellingRunner()
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.exception_handler(RequestValidationError)
async def invalid_input(request, exc):
    return JSONResponse({"detail": "Invalid composition input"}, status_code=422)


@app.get("/healthz")
def health():
    return {"status": "ok"}


def valid_frames(frames):
    return isinstance(frames, list) and len(frames) <= 300 and all(
        isinstance(frame, list) and len(frame) == 543 and all(
            isinstance(point, list) and len(point) == 3 and all(
                type(v) in (int, float) and -3.4e38 <= v <= 3.4e38 and math.isfinite(v)
                for v in point) for point in frame) for frame in frames)


async def _read_holistic_frames(request: Request, expected_model: str, expected_schema: str):
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > MAX_BYTES:
            raw.clear()
            raise HTTPException(413, "Payload too large")
        raw.extend(chunk)
    try:
        payload = json.loads(raw)
    except (ValueError, RecursionError):
        raise HTTPException(422, "Invalid landmark shape") from None
    finally:
        raw.clear()
    if not isinstance(payload, dict):
        raise HTTPException(422, "Invalid landmark shape")
    if payload.get("model_version") != expected_model or payload.get("schema_version") != expected_schema:
        raise HTTPException(422, "Unsupported inference version")
    frames = payload.pop("landmarks", None)
    if not valid_frames(frames):
        if isinstance(frames, list):
            frames.clear()
        raise HTTPException(422, "Invalid landmark shape")
    return frames


@app.post("/internal/reverse-search")
async def reverse(request: Request):
    frames = []
    tensor = None
    try:
        frames = await _read_holistic_frames(request, MODEL_VERSION, SCHEMA_VERSION)
        model = request.app.state.ranker
        tensor = model.tensor(frames)
        candidates = model.rank(tensor)
        return {"model_version": MODEL_VERSION, "status": "matched" if candidates else "insufficient_signal",
                "candidates": candidates}
    finally:
        if tensor is not None:
            tensor.fill(0)
        if isinstance(frames, list):
            frames.clear()


@app.post("/internal/fingerspelling")
async def fingerspelling(request: Request):
    frames = []
    try:
        frames = await _read_holistic_frames(request, SPELLING_MODEL_VERSION, SPELLING_SCHEMA_VERSION)
        return request.app.state.spelling.predict(frames)
    finally:
        if isinstance(frames, list):
            frames.clear()


@app.post("/internal/studio/compose")
async def studio(data: Composition):
    return await compose(data)


@app.post("/internal/assistant/chat")
async def assistant_chat(data: AssistantChatRequest):
    return await answer_chat(data)
