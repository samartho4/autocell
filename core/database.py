"""
core/database.py — the shared program archive. SQLite, single-writer. Islands
give diversity (sub-populations); the best program is always recoverable. Every
mutation emits an EVENT — the SSE spine the UI tails.

Right-sized for our small target: islands + weighted parent-sampling is enough
diversity; a full MAP-Elites feature grid is an optional later add.
"""
import json
import time
import sqlite3
from pathlib import Path
from typing import Optional, List

from core.program import Program


class ProgramDatabase:
    def __init__(self, db_path, num_islands: int = 3):
        self.path = str(db_path)
        Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(self.path)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA journal_mode=WAL")
        self.num_islands = num_islands
        self._init_schema()

    def _init_schema(self):
        self.db.executescript(
            """
            CREATE TABLE IF NOT EXISTS programs(
              id TEXT PRIMARY KEY, parent_id TEXT, generation INTEGER, island INTEGER,
              code TEXT, diff TEXT, surface TEXT, notes TEXT,
              primary_score REAL, robust_score REAL, metrics TEXT, correct INTEGER,
              figure_ref TEXT, embedding TEXT, children_count INTEGER, ts REAL);
            CREATE TABLE IF NOT EXISTS events(
              seq INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, program_id TEXT,
              payload TEXT, ts REAL);
            CREATE INDEX IF NOT EXISTS idx_prog_island ON programs(island);
            CREATE INDEX IF NOT EXISTS idx_prog_score  ON programs(primary_score);
            """
        )
        self.db.commit()

    # ---------- writes (single-writer: the controller commits) ----------
    def add(self, p: Program) -> Program:
        r = p.to_row()
        cols, ph = ",".join(r.keys()), ",".join("?" * len(r))
        self.db.execute(f"INSERT OR REPLACE INTO programs({cols}) VALUES({ph})", list(r.values()))
        if p.parent_id:  # novelty-bonus bookkeeping
            self.db.execute("UPDATE programs SET children_count=children_count+1 WHERE id=?", (p.parent_id,))
        self.db.commit()
        self.log_event("scored" if p.correct else "crashed", p.id,
                       {"surface": p.surface, "score": p.score, "gen": p.generation,
                        "island": p.island, "parent_id": p.parent_id})
        return p

    def log_event(self, kind: str, program_id: Optional[str], payload: Optional[dict] = None):
        self.db.execute("INSERT INTO events(kind,program_id,payload,ts) VALUES(?,?,?,?)",
                        (kind, program_id, json.dumps(payload or {}), time.time()))
        self.db.commit()

    def set_robust(self, pid: str, robust: float, per_seed: Optional[dict] = None) -> Optional[Program]:
        """Persist a k-split robust score onto the program (review + live-voice tools)."""
        p = self.get(pid)
        if not p:
            return None
        metrics = dict(p.metrics or {})
        metrics["robust"] = float(robust)
        if per_seed:
            metrics["robust_per_seed"] = per_seed
        self.db.execute(
            "UPDATE programs SET robust_score=?, metrics=? WHERE id=?",
            (float(robust), json.dumps(metrics), pid),
        )
        self.db.commit()
        self.log_event("robust", pid, {"robust": float(robust), "per_seed": per_seed or {}})
        return self.get(pid)

    # ---------- reads ----------
    def get(self, pid: str) -> Optional[Program]:
        row = self.db.execute("SELECT * FROM programs WHERE id=?", (pid,)).fetchone()
        return Program.from_row(dict(row)) if row else None

    def correct_programs(self, island: Optional[int] = None) -> List[Program]:
        if island is None:
            rows = self.db.execute("SELECT * FROM programs WHERE correct=1").fetchall()
        else:
            rows = self.db.execute("SELECT * FROM programs WHERE correct=1 AND island=?", (island,)).fetchall()
        return [Program.from_row(dict(r)) for r in rows]

    def best(self, island: Optional[int] = None) -> Optional[Program]:
        q, args = "SELECT * FROM programs WHERE correct=1", ()
        if island is not None:
            q += " AND island=?"; args = (island,)
        q += " ORDER BY primary_score DESC LIMIT 1"
        row = self.db.execute(q, args).fetchone()
        return Program.from_row(dict(row)) if row else None

    def count(self) -> int:
        return self.db.execute("SELECT COUNT(*) FROM programs").fetchone()[0]

    def curve(self) -> list:
        """best-so-far vs order — the eval-curve for society-vs-solo."""
        best, out = -1e9, []
        for (s,) in self.db.execute("SELECT primary_score FROM programs WHERE correct=1 ORDER BY ts"):
            if s is not None:
                best = max(best, s)
            out.append(round(best, 4))
        return out

    def surface_deltas(self) -> dict:
        """per-surface attribution (the legibility read-model)."""
        rows = self.db.execute(
            "SELECT surface, COUNT(*), MAX(primary_score) FROM programs "
            "WHERE correct=1 GROUP BY surface").fetchall()
        return {r[0]: {"n": r[1], "best": round(r[2], 4) if r[2] is not None else None} for r in rows}

    def events_since(self, seq: int = 0) -> list:
        rows = self.db.execute("SELECT * FROM events WHERE seq>? ORDER BY seq", (seq,)).fetchall()
        return [dict(r) for r in rows]
