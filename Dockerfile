# Backend image: builds the Nuxt static UI, then a Python image that serves both the
# UI and the API from one origin (so the whole app is one Fargate task).

# ---- Stage 1: build the Nuxt static UI ----
FROM node:20-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json ./
RUN npm install
COPY frontend/ ./
RUN npm run generate    # outputs .output/public

# ---- Stage 2: Python backend (also serves the built UI) ----
FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir --upgrade pip
COPY pyproject.toml ./
COPY vuln_pipeline/ ./vuln_pipeline/
RUN pip install --no-cache-dir .
COPY --from=frontend /app/frontend/.output/public ./frontend_static
ENV FRONTEND_DIR=/app/frontend_static
EXPOSE 8000
CMD ["uvicorn", "vuln_pipeline.api:app", "--host", "0.0.0.0", "--port", "8000"]
