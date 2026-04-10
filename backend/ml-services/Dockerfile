FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends curl && \
    rm -rf /var/lib/apt/lists/*

COPY requirements-embedding-service.txt .
RUN pip install --no-cache-dir -r requirements-embedding-service.txt

COPY embedding_service.py .

ENV EMBEDDING_MODEL_DIR=/app/models/bge-m3

EXPOSE 8001

HEALTHCHECK --interval=15s --timeout=10s --start-period=30s --retries=3 \
  CMD curl -sf http://localhost:8001/health || exit 1

CMD ["python", "embedding_service.py"]
