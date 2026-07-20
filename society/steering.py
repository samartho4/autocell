"""
society/steering.py — human control over the LIVE search (Cursor/Antigravity-grounded).

Steering writes HINTS into the DB that the sampler/proposer read on their next cycle —
so the scientist steers *without stopping* the run. Kinds:
  comment  — a note attached to a candidate (fed into the responsible expert's next prompt)
  redirect — "stop the optimizer, try a DEG-weighted loss" (a surface nudge)
  pin      — keep a lineage alive / prefer it as a parent
  kill     — stop building on a dead lineage
  convene  — force a meeting on a candidate
This is the "active steering" the frontend audit flagged as under-built.
"""
import time


class Steering:
    def __init__(self, db):
        self.db = db
        self.db.db.execute(
            "CREATE TABLE IF NOT EXISTS hints(seq INTEGER PRIMARY KEY AUTOINCREMENT, "
            "kind TEXT, target_id TEXT, text TEXT, active INTEGER, ts REAL)")
        self.db.db.commit()

    def add(self, kind: str, target_id: str = None, text: str = ""):
        self.db.db.execute("INSERT INTO hints(kind,target_id,text,active,ts) VALUES(?,?,?,1,?)",
                           (kind, target_id, text, time.time()))
        self.db.db.commit()
        self.db.log_event("steer", target_id, {"kind": kind, "text": text})

    def pins(self) -> list:
        return [r["target_id"] for r in self.db.db.execute(
            "SELECT target_id FROM hints WHERE kind='pin' AND active=1").fetchall()]

    def kills(self) -> set:
        return {r["target_id"] for r in self.db.db.execute(
            "SELECT target_id FROM hints WHERE kind='kill' AND active=1").fetchall()}

    def comments_for(self, target_id: str) -> list:
        return [r["text"] for r in self.db.db.execute(
            "SELECT text FROM hints WHERE kind IN ('comment','redirect') AND "
            "(target_id=? OR target_id IS NULL) AND active=1", (target_id,)).fetchall()]
