"""
society/engine.py — v1: the parallel society (coordination engine).

The society = a flat parallel pool of workers coordinating through a shared SQLite
ledger (stigmergy), single-writer, async. Each worker:
    sample a parent config from the archive
    -> propose a child (mutate a surface)
    -> run train.py as a subprocess (graded by the FROZEN metric in prepare.py)
    -> commit the result to the ledger.
No agent-to-agent chatter; coordination is only through the shared table. Later
workers build on candidates earlier workers committed.

The PROPOSER is pluggable (same interface):
    ProgrammaticProposer  — cheap, no LLM (phase 1: validate the engine + measure)
    LLMProposer           — the true agent society (phase 2; a stub for now)

MODES, for the honest society-vs-solo measurement (design-point D), at EQUAL evals:
    society     N workers, sample diverse parents from the archive
    sequential  1 worker, always extend the current best (= a lone greedy agent)
    best_of_n   N independent from-scratch runs, take the best (no archive)

prepare.py and .cache/ are FROZEN and shared read-only by every worker; this file
and train.py are the only editable surfaces.
"""
import os
import re
import json
import time
import random
import sqlite3
import asyncio
import sys

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TRAIN_FILE = os.path.join(REPO_ROOT, "train.py")
MOCK_FILE = os.path.join(REPO_ROOT, "bench", "mock_train.py")
RUNS_DIR = os.path.join(REPO_ROOT, ".society_runs")

# --- the search space over train.py's knobs, each tagged by the surface it belongs to ---
KNOBS = {
    "HIDDEN_DIM":     ([16, 32, 64, 128, 256], "architecture"),
    "DROPOUT":        ([0.0, 0.1, 0.15, 0.2, 0.3], "architecture"),
    "BATCH_SIZE":     ([8, 12, 16, 32, 64, 128, 256], "optimization"),
    "LR":             ([1e-4, 2e-4, 4e-4, 1e-3, 3e-3], "optimization"),
    "WEIGHT_DECAY":   ([0.0, 1e-5, 1e-4, 1e-3], "optimization"),
    "PATIENCE":       ([8, 15, 30], "optimization"),
    "L1_WEIGHT":      ([0.0, 0.05, 0.1, 0.3, 1.0], "loss"),
    "COS_WEIGHT":     ([0.5, 1.0, 2.0, 2.5], "loss"),
    "USE_CTRL_STATE": ([0, 1], "features"),          # feed control into the net
    "CTRL_FILM":      ([0, 1], "architecture"),      # FiLM-gate that control path
}


def _num(s):
    s = s.strip()
    try:
        return int(s)
    except ValueError:
        try:
            return float(s)
        except ValueError:
            return s


def base_config(train_file=TRAIN_FILE):
    """Read the current knob values from train.py as the starting config."""
    src = open(train_file).read()
    cfg = {}
    for k in KNOBS:
        m = re.search(rf'^{k}\s*=\s*([^#\n]+)', src, re.M)
        cfg[k] = _num(m.group(1)) if m else KNOBS[k][0][0]
    return cfg


def apply_config(src, cfg):
    """Substitute knob values into a train.py source string (preserving comments)."""
    for k, v in cfg.items():
        val = repr(v) if isinstance(v, str) else v
        src = re.sub(rf'^({k}\s*=\s*)[^#\n]+', rf'\g<1>{val} ', src, flags=re.M)
    return src


# ---------------- the shared ledger ----------------
class Ledger:
    def __init__(self, path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        self.db = sqlite3.connect(path)
        self.db.execute("""CREATE TABLE IF NOT EXISTS experiments(
            id INTEGER PRIMARY KEY AUTOINCREMENT, parent_id INTEGER, mode TEXT,
            surface TEXT, config TEXT, val_pearson REAL, baseline REAL,
            status TEXT, ts REAL)""")
        self.db.commit()

    def add(self, parent_id, mode, surface, config, val, baseline, status):
        cur = self.db.execute(
            "INSERT INTO experiments(parent_id,mode,surface,config,val_pearson,baseline,status,ts)"
            " VALUES(?,?,?,?,?,?,?,?)",
            (parent_id, mode, surface, json.dumps(config), val, baseline, status, time.time()))
        self.db.commit()
        return cur.lastrowid

    def keeps(self):
        return self.db.execute(
            "SELECT id,config,val_pearson FROM experiments WHERE status='keep'").fetchall()

    def best(self):
        return self.db.execute(
            "SELECT id,config,val_pearson FROM experiments ORDER BY val_pearson DESC LIMIT 1"
        ).fetchone()

    def sample_parent(self, mode):
        rows = self.keeps()
        if not rows:
            return None
        if mode == "sequential":
            return max(rows, key=lambda r: r[2])                 # greedy: always the best
        if random.random() < 0.55:                               # society: exploit best...
            return max(rows, key=lambda r: r[2])
        return random.choice(rows)                               # ...often explore a diverse keep

    def surface_deltas(self):
        """Per-surface: how many kept, best val — the attribution view."""
        rows = self.db.execute(
            "SELECT surface, COUNT(*), MAX(val_pearson) FROM experiments"
            " WHERE status='keep' GROUP BY surface").fetchall()
        return {r[0]: {"kept": r[1], "best": round(r[2], 4)} for r in rows}

    def curve(self):
        best, out = -1e9, []
        for (v,) in self.db.execute("SELECT val_pearson FROM experiments ORDER BY id"):
            best = max(best, v)
            out.append(round(best, 4))
        return out


# ---------------- proposers (pluggable) ----------------
class ProgrammaticProposer:
    """Mutate 1-2 knobs of a parent config; tag the surface(s) touched. No LLM."""
    def propose(self, parent_cfg, mode):
        if parent_cfg is None or mode == "best_of_n":            # from scratch
            return {k: random.choice(v[0]) for k, v in KNOBS.items()}, "mixed"
        cfg = dict(parent_cfg)
        # society: sometimes propose the combined features+architecture unlock in one step
        if mode == "society" and random.random() < 0.25:
            cfg["USE_CTRL_STATE"] = 1
            cfg["CTRL_FILM"] = 1
            if random.random() < 0.5:
                cfg["HIDDEN_DIM"] = random.choice([32, 64, 128])
            return cfg, "mixed"
        k = random.choice(list(KNOBS))
        cfg[k] = random.choice(KNOBS[k][0])
        surface = KNOBS[k][1]
        # society mutates a second (often cross-surface) knob more often — diversity compounds
        second_p = 0.55 if mode == "society" else 0.3
        if random.random() < second_p:
            k2 = random.choice(list(KNOBS))
            cfg[k2] = random.choice(KNOBS[k2][0])
            surface = surface if KNOBS[k2][1] == surface else "mixed"
        return cfg, surface


class LLMProposer:
    """Phase 2: ask an LLM for a real SEARCH/REPLACE diff on train.py. Stub for now."""
    def propose(self, parent_cfg, mode):
        raise NotImplementedError(
            "LLMProposer is the phase-2 real agent society — wire an LLM API here "
            "(propose a diff on train.py; apply it; same run/commit path).")


# ---------------- the runner (one experiment = a real train.py variant, subprocess) ----------------
async def run_variant(cfg, mock=False, timeout=1200):
    os.makedirs(RUNS_DIR, exist_ok=True)
    src = apply_config(open(MOCK_FILE if mock else TRAIN_FILE).read(), cfg)
    vid = f"{int(time.time() * 1000)}_{random.randint(1000, 9999)}"
    vpath = os.path.join(RUNS_DIR, f"variant_{vid}.py")
    open(vpath, "w").write(src)
    env = dict(os.environ, PYTHONPATH=REPO_ROOT)
    try:
        proc = await asyncio.create_subprocess_exec(
            sys.executable, vpath, cwd=REPO_ROOT, env=env,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        out, _ = await asyncio.wait_for(proc.communicate(), timeout=timeout)
        text = out.decode(errors="ignore")
    except asyncio.TimeoutError:
        text = "TIMEOUT"
    finally:
        try:
            os.remove(vpath)
        except OSError:
            pass
    return _parse(text, "val_pearson"), _parse(text, "baseline_pearson")


def _parse(text, key):
    m = re.search(rf'^{key}:\s*([-\d.eE+]+)', text, re.M)
    return float(m.group(1)) if m else None


# ---------------- the controller (async pool + single-writer) ----------------
async def run(mode="society", workers=4, budget=24, mock=False, db_path=None, seed=0):
    random.seed(seed)
    db_path = db_path or os.path.join(REPO_ROOT, ".society", f"ledger_{mode}.sqlite")
    if os.path.exists(db_path):
        os.remove(db_path)
    ledger = Ledger(db_path)
    proposer = ProgrammaticProposer()
    if mode == "sequential":
        workers = 1

    # generation 0 = the current train.py, as the archive seed
    v, b = await run_variant(base_config(), mock)
    ledger.add(None, mode, "base", base_config(), v if v is not None else -1.0, b, "keep")
    state = {"best": v if v is not None else -1.0}

    sem = asyncio.Semaphore(workers)

    async def one():
        async with sem:                                          # limit concurrency to `workers`
            parent = None if mode == "best_of_n" else ledger.sample_parent(mode)
            pcfg = json.loads(parent[1]) if parent else None
            child, surface = proposer.propose(pcfg, mode)
            v, b = await run_variant(child, mock)                # the eval (releases the loop)
            if v is None:
                ledger.add(parent[0] if parent else None, mode, surface, child, -1.0, b, "crash")
                return
            keep = (mode == "best_of_n") or (v > state["best"])
            if v > state["best"]:
                state["best"] = v
            ledger.add(parent[0] if parent else None, mode, surface, child,
                       v, b, "keep" if keep else "discard")      # single-writer commit

    await asyncio.gather(*[one() for _ in range(max(0, budget - 1))])
    return ledger
