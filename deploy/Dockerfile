# autocell backend — deployable on Alibaba Cloud ECS (Qwen Hackathon: proof of deployment)
# Build from repo root:  docker build -f deploy/Dockerfile -t autocell .
FROM python:3.11-slim
WORKDIR /app

# API + Qwen client deps (torch/scanpy NOT required just to serve an imported archive)
RUN pip install --no-cache-dir \
    openai fastapi "uvicorn[standard]" pydantic websockets numpy python-dotenv

# Optional: real train.py evals on the box (large). Leave commented for a lean API image.
# RUN pip install --no-cache-dir torch scanpy anndata pandas mygene tqdm

COPY server/ server/
COPY core/ core/
COPY llm/ llm/
COPY society/ society/
COPY targets/ targets/
COPY train.py prepare.py requirements.txt ./
# never bake secrets — inject DASHSCOPE_API_KEY at `docker run -e` time only
EXPOSE 8000
CMD ["uvicorn", "server.app:app", "--host", "0.0.0.0", "--port", "8000"]
