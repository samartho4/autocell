"""
core/program.py — the unit of the archive.

A Program is one candidate in the evolutionary database. Diversity/legibility
metadata lives here:
`surface` is a TAG for the society/attribution layer — NOT an engine control knob.
"""
from __future__ import annotations

import json
import time
import uuid
from dataclasses import dataclass, field, asdict
from typing import Optional


SURFACES = ("base", "features", "architecture", "loss", "optimization", "mixed")


@dataclass
class Program:
    # identity + lineage
    id: str = field(default_factory=lambda: uuid.uuid4().hex[:12])
    parent_id: Optional[str] = None
    generation: int = 0
    island: int = 0

    # the candidate itself
    code: str = ""                 # full editable-file source
    diff: str = ""                 # the SEARCH/REPLACE that produced it (legibility)
    surface: str = "base"          # tag: which region the diff touched (attribution)
    notes: str = ""                # one-line "changes_description" (LLM-written)

    # results
    metrics: dict = field(default_factory=dict)   # {"primary": float, "robust": float, ...}
    correct: bool = True           # ran without crashing / produced a score
    figure_ref: Optional[str] = None
    embedding: Optional[list] = None

    # bookkeeping
    children_count: int = 0        # for the novelty bonus 1/(1+children)
    ts: float = field(default_factory=time.time)

    @property
    def score(self) -> float:
        """The primary frozen-metric score (the gate). -inf if unscored/crashed."""
        v = self.metrics.get("primary")
        return float(v) if isinstance(v, (int, float)) else -1e9

    @property
    def robust(self) -> Optional[float]:
        v = self.metrics.get("robust")
        return float(v) if isinstance(v, (int, float)) else None

    def to_row(self) -> dict:
        return {
            "id": self.id, "parent_id": self.parent_id, "generation": self.generation,
            "island": self.island, "code": self.code, "diff": self.diff,
            "surface": self.surface, "notes": self.notes,
            "primary_score": self.score if self.metrics else None,
            "robust_score": self.robust,
            "metrics": json.dumps(self.metrics), "correct": int(self.correct),
            "figure_ref": self.figure_ref,
            "embedding": json.dumps(self.embedding) if self.embedding else None,
            "children_count": self.children_count, "ts": self.ts,
        }

    @classmethod
    def from_row(cls, row: dict) -> "Program":
        metrics = json.loads(row["metrics"]) if row.get("metrics") else {}
        # hydrate from columns when metrics JSON is sparse (older rows / post-set_robust)
        if "primary" not in metrics and row.get("primary_score") is not None:
            metrics["primary"] = row["primary_score"]
        if "robust" not in metrics and row.get("robust_score") is not None:
            metrics["robust"] = row["robust_score"]
        return cls(
            id=row["id"], parent_id=row["parent_id"], generation=row["generation"],
            island=row["island"], code=row["code"] or "", diff=row["diff"] or "",
            surface=row["surface"] or "base", notes=row["notes"] or "",
            metrics=metrics,
            correct=bool(row["correct"]), figure_ref=row["figure_ref"],
            embedding=json.loads(row["embedding"]) if row["embedding"] else None,
            children_count=row["children_count"] or 0, ts=row["ts"],
        )
