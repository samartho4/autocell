# autocell

A society of specialist agents that improve a scored scientific model in parallel — edit, evaluate, keep or revert — while you steer and decide what’s real.

Demo target: a **virtual cell** (gene-perturbation response, held-out Pearson *r*). The claim: a parallel society beats a lone agent, and the run stays legible enough to trust.

## How it works

You read and steer through the web console. The API runs studies; the society engine samples a parent, proposes an edit to `train.py`, grades it with a **frozen** metric, and writes every trial to a SQLite archive. Qwen Cloud writes the diffs, runs the review, and handles live voice (key stays on the server).

![C4 container view — console, API, society engine, archive, model, Qwen Cloud](diagram/c4-containers.png)

One Qwen model per job. Specialists propose; the lead and critic rule in review; embeddings catch repeats; omni-realtime is the voice in the room.

![How the engine maps components to Qwen models](diagram/qwen-models.png)

Trust line: agents may rewrite `train.py`. They cannot touch `prepare.py` (data + metric) or which genes are held out.

## Proof

Equal-budget comparison in `results/step2/`:

| | Society | Solo | Gap |
|---|--------:|-----:|----:|
| Mock (mechanism) | 0.280 | 0.238 | **+0.042** |
| Qwen primary | 0.2354 | 0.2348 | +0.0005 |
| Qwen robust (3 seeds) | 0.2226 | 0.2193 | **+0.0034** |

The mock shows the search shape working when diversity is rewarded. The real Qwen edge is thin on primary and clearer on the robust k-split — reported honestly.

## Quick start

```bash
# key — never commit it
cp .env.example .env          # set DASHSCOPE_API_KEY

# API (serves studies, meetings, live-voice proxy)
pip install -r requirements.txt
uvicorn server.app:app --reload --port 8000

# console
cd web && npm install && npm run dev
# open http://localhost:5173 — mock UI works with VITE_API unset
# for the real archive: VITE_API=http://127.0.0.1:8000
```

Society vs solo (torch-free mock, no dataset):

```bash
python -m bench.run --mock --mode society --budget 24
python -m bench.run --mock --mode sequential --budget 24
```

Deploy the API to Alibaba ECS (key injected at runtime only):

```bash
export ECS_HOST=<public-ip>
bash deploy/deploy.sh
```

## Layout

```
prepare.py      frozen data + metric
train.py        the one editable model file
core/           archive, sampler, proposer, runner
bench/          society-vs-solo measurement harness
society/        meeting, cast, steering
llm/            Qwen client + realtime session
server/         FastAPI
web/            React console
results/step2/  the proof numbers
diagram/        architecture figures
deploy/         Dockerfile + ECS script
```

## Stack

Python · FastAPI · SQLite · React/Vite · PyTorch (`train.py`) · [Qwen Cloud](https://www.alibabacloud.com/en/product/modelstudio) (DashScope, OpenAI-compatible)
