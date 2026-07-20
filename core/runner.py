"""
core/runner.py — the async controller. Runs `sample -> propose -> evaluate -> commit`
concurrently via a semaphore slot pool (the ShinkaEvolve pattern, right-sized).
The MODE is just the sampler strategy:
    weighted   = the SOCIETY (N concurrent, diverse parents)
    sequential = the lone greedy agent (1 worker, most-recent parent)
    best_of_n  = independent from-scratch
So society-vs-solo (Track-3 pillar 3) is one flag on the same code. Single-writer:
the DB commit happens on the controller's event loop.

A `target` is any object with:  base_code() -> str   and   async evaluate(code) -> metrics{"primary": float, ...}
"""
import asyncio
from typing import Optional

from core.program import Program
from core.database import ProgramDatabase
from core.sampler import Sampler


class Runner:
    def __init__(self, db: ProgramDatabase, proposer, target, strategy: str = "weighted",
                 workers: int = 4, budget: int = 24, num_islands: int = 1, seed: int = 0):
        self.db = db
        self.proposer = proposer
        self.target = target
        self.strategy = strategy
        self.workers = 1 if strategy == "sequential" else workers
        self.budget = budget
        self.num_islands = num_islands
        self.sampler = Sampler(db, strategy=strategy, seed=seed)
        self._gen = 0
        self._best = -1e9

    async def run(self) -> Optional[Program]:
        # generation 0 = the seed program, evaluated and committed
        base = self.target.base_code()
        m = await self.target.evaluate(base)
        seed = Program(code=base, surface="base", generation=0, island=0,
                       metrics=m, correct=("primary" in m and m["primary"] is not None))
        self.db.add(seed)
        self._best = seed.score

        sem = asyncio.Semaphore(self.workers)

        async def one(i: int):
            async with sem:                                       # cap concurrency
                island = i % self.num_islands
                parent = self.sampler.sample_parent(island) or seed
                insp = self.sampler.inspirations(parent, island)
                try:
                    new_code, diff, surface, notes = self.proposer.propose(parent, insp)
                except Exception as e:
                    # a single Qwen timeout must not kill the whole society run
                    self.db.log_event("propose_error", parent.id, {"err": str(e)[:200]})
                    return
                m = await self.target.evaluate(new_code)          # the eval (releases the loop)
                self._gen += 1
                correct = ("primary" in m and m["primary"] is not None)
                child = Program(parent_id=parent.id, generation=self._gen, island=island,
                                code=new_code, diff=diff, surface=surface, notes=notes,
                                metrics=m, correct=correct)
                self.db.add(child)                                # single-writer commit
                if correct and m["primary"] > self._best:
                    self._best = m["primary"]

        await asyncio.gather(*[one(i) for i in range(max(0, self.budget - 1))])
        return self.db.best()
