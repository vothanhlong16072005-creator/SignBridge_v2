FROM python:3.11.11-slim-bookworm
WORKDIR /srv/signbridge
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY apps/ai-service/requirements.txt apps/ai-service/
RUN pip install --no-cache-dir -r apps/ai-service/requirements.txt
COPY apps/ai-service/*.py apps/ai-service/
COPY ml-studio/bundle.py ml-studio/fingerspelling.py ml-studio/reverse_runtime.py ml-studio/
COPY ml-studio/artifacts/asl-practice-popsign-1/ ml-studio/artifacts/asl-practice-popsign-1/
COPY ml-studio/artifacts/asl-fs-en-v1/ ml-studio/artifacts/asl-fs-en-v1/
ENV PYTHONDONTWRITEBYTECODE=1
USER 65534:65534
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s CMD python -c "from urllib.request import urlopen; urlopen('http://localhost:8001/healthz', timeout=2).close()"
CMD ["python", "-m", "uvicorn", "service:app", "--app-dir", "apps/ai-service", "--host", "0.0.0.0", "--port", "8001", "--no-access-log"]
