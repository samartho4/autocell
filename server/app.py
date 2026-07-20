"""
server/app.py — the API that serves the UI and runs on Alibaba Cloud ECS.

REST for control + Server-Sent-Events for the live tail (the UI never polls the DB —
it renders the event stream, which keeps the engine/face lens honest). Qwen Cloud is
the model brain; SQLite is the archive; the frontend is a thin renderer.

Run:  uvicorn server.app:app --host 0.0.0.0 --port 8000
"""
import json
import uuid
import asyncio
from typing import Optional

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, JSONResponse
from pydantic import BaseModel
import websockets

from core.database import ProgramDatabase
from core.runner import Runner
from core.proposer import ProgrammaticProposer, QwenProposer
from society.steering import Steering
from society.meeting import run_meeting, should_convene
from society.personas import cast_as_data, CRITIC, persona_for
from llm.client import QwenClient
from llm.realtime import session_config, REALTIME_WS
from targets.virtualcell.target import VirtualCellTarget

app = FastAPI(title="autocell — an agent society for autoresearch")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], allow_credentials=True,
    allow_methods=["*"], allow_headers=["*"],
)
QWEN = QwenClient()
STUDIES: dict = {}
BASELINE = 0.214803


def _target(name: str):
    if name == "virtualcell":
        return VirtualCellTarget()
    raise ValueError(name)


class StartStudy(BaseModel):
    target: str = "virtualcell"
    strategy: str = "weighted"          # weighted=society | sequential=solo | best_of_n
    workers: int = 4
    budget: int = 24
    islands: int = 3
    seed: int = 1


@app.get("/")
async def root():
    return {"name": "autocell", "brain": "qwen" if QWEN.available() else "programmatic (set DASHSCOPE_API_KEY)"}


class ImportStudy(BaseModel):
    path: str = ".society/virtualcell_weighted.sqlite"
    islands: int = 3


class _DoneTask:
    """Stand-in for an already-finished runner task (imported archives)."""
    def done(self):
        return True


@app.post("/studies")
async def start_study(cfg: StartStudy):
    sid = uuid.uuid4().hex[:8]
    islands = cfg.islands if cfg.strategy == "weighted" else 1
    db = ProgramDatabase(f".society/{sid}.sqlite", num_islands=islands)
    proposer = QwenProposer(QWEN) if QWEN.available() else ProgrammaticProposer(seed=cfg.seed)
    runner = Runner(db, proposer, _target(cfg.target), strategy=cfg.strategy,
                    workers=cfg.workers, budget=cfg.budget, num_islands=islands, seed=cfg.seed)
    STUDIES[sid] = {"db": db, "runner": runner, "steering": Steering(db), "cfg": cfg.dict()}
    STUDIES[sid]["task"] = asyncio.create_task(runner.run())
    return {"study_id": sid, "brain": "qwen" if QWEN.available() else "programmatic"}


@app.post("/studies/import")
async def import_study(cfg: ImportStudy):
    """Serve an existing archive (e.g. the verified Qwen society run) without re-running."""
    import os
    if not os.path.exists(cfg.path):
        return JSONResponse({"error": f"missing {cfg.path}"}, status_code=404)
    sid = uuid.uuid4().hex[:8]
    db = ProgramDatabase(cfg.path, num_islands=cfg.islands)
    STUDIES[sid] = {
        "db": db, "runner": None, "steering": Steering(db),
        "cfg": {"target": "virtualcell", "strategy": "weighted", "imported": cfg.path},
        "task": _DoneTask(),
    }
    best = db.best()
    return {"study_id": sid, "brain": "qwen" if QWEN.available() else "programmatic",
            "count": db.count(), "best": best.score if best else None}


@app.get("/studies/{sid}")
async def status(sid: str):
    s = STUDIES.get(sid)
    if not s:
        return JSONResponse({"error": "not found"}, status_code=404)
    db, best = s["db"], s["db"].best()
    solo_best = None
    import os
    solo_path = ".society/virtualcell_sequential.sqlite"
    if os.path.exists(solo_path):
        try:
            sdb = ProgramDatabase(solo_path, num_islands=1)
            sb = sdb.best()
            solo_best = sb.score if sb else None
        except Exception:
            solo_best = None
    return {"id": sid, "config": s["cfg"], "count": db.count(),
            "best": best.score if best else None, "baseline": BASELINE,
            "solo_best": solo_best,
            "curve": db.curve(), "surfaces": db.surface_deltas(), "cast": cast_as_data(),
            "done": s["task"].done()}


@app.get("/studies/{sid}/ledger")
async def ledger(sid: str):
    db = STUDIES[sid]["db"]
    rows = db.db.execute("SELECT id,parent_id,surface,diff,primary_score,robust_score,correct,generation,ts "
                         "FROM programs ORDER BY ts").fetchall()
    return [dict(r) for r in rows]


@app.get("/studies/{sid}/events")
async def events(sid: str, since: int = 0):
    s = STUDIES[sid]
    db = s["db"]

    async def gen():
        last = since
        while True:
            evs = db.events_since(last)
            for e in evs:
                last = e["seq"]
                yield f"data: {json.dumps(e)}\n\n"
            if s["task"].done() and not evs:
                yield f"data: {json.dumps({'kind': 'done'})}\n\n"
                return
            await asyncio.sleep(0.4)

    return StreamingResponse(gen(), media_type="text/event-stream")


class Steer(BaseModel):
    kind: str                            # comment | redirect | pin | kill | convene
    target_id: Optional[str] = None
    text: str = ""


@app.post("/studies/{sid}/steer")
async def steer(sid: str, s_: Steer):
    STUDIES[sid]["steering"].add(s_.kind, s_.target_id, s_.text)
    return {"ok": True}


@app.get("/studies/{sid}/meeting/{program_id}")
async def meeting(sid: str, program_id: str):
    """Stream the review meeting (proposer -> critic -> lead verdict) as SSE turns."""
    db = STUDIES[sid]["db"]
    cand = db.get(program_id)
    evidence = {"primary": cand.score, "robust": cand.robust, "baseline": BASELINE}

    async def gen():
        loop = asyncio.get_event_loop()
        # run_meeting is sync (blocking Qwen calls) -> yield turns from a worker thread
        for turn in await loop.run_in_executor(None, lambda: list(run_meeting(QWEN, cand, evidence))):
            yield f"data: {json.dumps(turn)}\n\n"

    return StreamingResponse(gen(), media_type="text/event-stream")


class Verdict(BaseModel):
    program_id: str
    verdict: str                         # keep | revert | sendback


@app.post("/studies/{sid}/verdict")
async def verdict(sid: str, v: Verdict):
    STUDIES[sid]["db"].log_event("verdict", v.program_id, {"verdict": v.verdict})
    return {"ok": True}


@app.get("/realtime/session")
async def realtime(surface: str = "critic"):
    """Config for the LIVE-VOICE meeting.

    The browser connects to our `/realtime/proxy` WebSocket (key stays on the server);
    `config` is what the client sends as `session.update` after the proxy is up.
    """
    from llm.realtime import REALTIME_MODEL
    p = CRITIC if surface == "critic" else persona_for(surface)
    return {
        "ws": REALTIME_WS,
        "proxy": "/realtime/proxy",
        "model": REALTIME_MODEL,
        "available": QWEN.available(),
        "config": session_config(p.title, p.expertise, p.voice),
    }


@app.websocket("/realtime/proxy")
async def realtime_proxy(ws: WebSocket):
    """Browser ↔ DashScope omni-realtime relay. Auth header is injected server-side."""
    await ws.accept()
    if not QWEN.available():
        await ws.send_json({"type": "error", "error": {"message": "DASHSCOPE_API_KEY not set"}})
        await ws.close()
        return
    from llm.realtime import REALTIME_MODEL
    upstream_url = f"{REALTIME_WS}?model={REALTIME_MODEL}"
    try:
        async with websockets.connect(
            upstream_url,
            additional_headers={"Authorization": f"Bearer {QWEN.api_key}"},
            open_timeout=20,
            max_size=8_000_000,
        ) as upstream:
            async def client_to_upstream():
                while True:
                    data = await ws.receive_text()
                    await upstream.send(data)

            async def upstream_to_client():
                async for msg in upstream:
                    await ws.send_text(msg if isinstance(msg, str) else msg.decode("utf-8", "ignore"))

            done, pending = await asyncio.wait(
                [asyncio.create_task(client_to_upstream()),
                 asyncio.create_task(upstream_to_client())],
                return_when=asyncio.FIRST_EXCEPTION,
            )
            for t in pending:
                t.cancel()
    except WebSocketDisconnect:
        return
    except Exception as e:
        try:
            await ws.send_json({"type": "error", "error": {"message": str(e)[:200]}})
        except Exception:
            pass
        try:
            await ws.close()
        except Exception:
            pass


@app.post("/studies/{sid}/robust/{program_id}")
async def robust(sid: str, program_id: str):
    """Re-run the k-split robust metric (seeds 23/7/11) and persist robust_score."""
    db = STUDIES[sid]["db"]
    cand = db.get(program_id)
    if not cand:
        return JSONResponse({"error": "not found"}, status_code=404)
    target = _target(STUDIES[sid]["cfg"].get("target", "virtualcell"))
    result = await target.robust_score(cand.code, seeds=(23, 7, 11))
    if result.get("robust") is not None:
        db.set_robust(program_id, result["robust"], result.get("per_seed"))
        cand = db.get(program_id)
    else:
        db.log_event("robust", program_id, result)
    return {"program_id": program_id, "primary": cand.score if cand else None, **result}
