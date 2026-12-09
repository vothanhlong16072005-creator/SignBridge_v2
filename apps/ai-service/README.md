# AI service

Run with Python 3.11 from the repository root:

```sh
python -m pip install -r apps/ai-service/requirements.txt
python -m uvicorn service:app --app-dir apps/ai-service --no-access-log --port 8001
python -m pytest apps/ai-service/tests
```

Set variables from `.env.example` in the process environment. The model loads at startup from the verified sibling ML bundle. Health is available at `/healthz`. Internal routes are for the API only. The LLM key is optional. Without it Studio returns the original tokens for manual editing.
