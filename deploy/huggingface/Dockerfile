# Hugging Face Docker Space: dashboard + local OWL-ViT model (no API key).
FROM node:22-slim AS web
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
RUN useradd -m -u 1000 user
WORKDIR /srv
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
COPY requirements.txt requirements-local.txt ./
RUN pip install --no-cache-dir -r requirements-local.txt
COPY app/ ./app/
COPY scripts/setup_local_model.py ./scripts/
RUN python scripts/setup_local_model.py
COPY --from=web /src/app/static ./app/static
RUN mkdir -p /srv/data && chown user /srv/data
USER user
ENV VISION_PROVIDER=local DB_PATH=/srv/data/memory.db HF_HUB_OFFLINE=1
EXPOSE 7860
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "7860"]
