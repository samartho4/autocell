"""
core/sampler.py — "who to build on." The ONLY real coordination in the engine
(there is no decomposition layer). Parent-selection strategies grounded in
ShinkaEvolve `database/parents.py`:

  weighted   — novelty-bonus weighted sampling over the island's programs  [SOCIETY]
               w_i = sigmoid(λ·(s_i − median)/MAD) · 1/(1 + children_i)
               (scale-robust via MAD; the 1/(1+children) bonus prefers under-exploited parents)
  sequential — the most-recent program (a lone greedy chain)               [solo baseline]
  best_of_n  — always the gen-0 seed (independent from-scratch attempts)   [other baseline]

The three strategies ARE the society / sequential / best_of_n MODES — so the
Track-3 "measurable gain over a single-agent baseline" is a one-flag comparison on
the same engine. `inspirations` returns top-k best + a couple random for the
proposer's prompt (OpenEvolve/ShinkaEvolve both feed parent + inspirations).
"""
import numpy as np
from typing import Optional, List

from core.program import Program


def _sigmoid(x):
    return 1.0 / (1.0 + np.exp(-np.clip(x, -60, 60)))


class Sampler:
    def __init__(self, db, strategy: str = "weighted", lam: float = 10.0, seed: int = 0):
        assert strategy in ("weighted", "sequential", "best_of_n")
        self.db = db
        self.strategy = strategy
        self.lam = lam
        self.rng = np.random.RandomState(seed)

    def sample_parent(self, island: Optional[int] = None) -> Optional[Program]:
        progs = self.db.correct_programs(island)
        if not progs:
            return None

        if self.strategy == "sequential":                       # lone greedy agent
            return max(progs, key=lambda p: (p.generation, p.ts))

        if self.strategy == "best_of_n":                        # from-scratch each time
            gen0 = [p for p in progs if p.generation == 0]
            return gen0[0] if gen0 else min(progs, key=lambda p: (p.generation, p.ts))

        # weighted (society) — the novelty-bonus formula
        scores = np.array([p.score for p in progs], dtype=float)
        alpha0 = float(np.median(scores))
        mad = max(float(np.median(np.abs(scores - alpha0))), 1e-6)
        s = _sigmoid(self.lam * (scores - alpha0) / mad)
        h = np.array([1.0 / (1.0 + p.children_count) for p in progs])
        w = s * h
        w = w / w.sum() if w.sum() > 0 else np.ones(len(progs)) / len(progs)
        return progs[int(self.rng.choice(len(progs), p=w))]

    def inspirations(self, parent: Optional[Program], island: Optional[int] = None, k: int = 3) -> List[Program]:
        pid = parent.id if parent else None
        progs = [p for p in self.db.correct_programs(island) if p.id != pid]
        if not progs:
            return []
        progs.sort(key=lambda p: p.score, reverse=True)
        top, rest = progs[:k], progs[k:]
        extra = list(self.rng.choice(rest, size=min(2, len(rest)), replace=False)) if rest else []
        return top + extra
