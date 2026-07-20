"""
core/run.py — run the society (or a baseline) on a target and print the result.

  python -m core.run --strategy weighted   --workers 4 --budget 24   # the SOCIETY
  python -m core.run --strategy sequential              --budget 24   # the lone agent
  python -m core.run --strategy best_of_n  --workers 4 --budget 24    # from-scratch baseline

Run society vs sequential at equal --budget and compare the curves (Track-3 gain).
The proposer here is the free ProgrammaticProposer; swap in QwenProposer (llm/client.py)
for the real agent society.
"""
import asyncio
import argparse

from core.database import ProgramDatabase
from core.proposer import ProgrammaticProposer, QwenProposer
from core.runner import Runner
from llm.client import QwenClient


def make_target(name: str):
    if name == "virtualcell":
        from targets.virtualcell.target import VirtualCellTarget
        return VirtualCellTarget()
    raise ValueError(f"unknown target: {name}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--target", default="virtualcell")
    ap.add_argument("--strategy", default="weighted", choices=["weighted", "sequential", "best_of_n"])
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--budget", type=int, default=24)
    ap.add_argument("--islands", type=int, default=3)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--proposer", default="auto", choices=["auto", "qwen", "programmatic"],
                    help="auto = Qwen agents if DASHSCOPE_API_KEY is set, else the free knob-mutator")
    a = ap.parse_args()

    islands = a.islands if a.strategy == "weighted" else 1
    qwen = QwenClient()
    use_qwen = a.proposer == "qwen" or (a.proposer == "auto" and qwen.available())
    proposer = QwenProposer(qwen, seed=a.seed) if use_qwen else ProgrammaticProposer(seed=a.seed)
    db = ProgramDatabase(f".society/{a.target}_{a.strategy}.sqlite", num_islands=islands)
    runner = Runner(db, proposer, make_target(a.target),
                    strategy=a.strategy, workers=a.workers, budget=a.budget,
                    num_islands=islands, seed=a.seed)
    best = asyncio.run(runner.run())
    print("---")
    print(f"brain={'qwen' if use_qwen else 'programmatic'}  strategy={a.strategy}  "
          f"workers={runner.workers}  budget={a.budget}")
    print(f"best_val_pearson={best.score:.6f}")
    print(f"curve={db.curve()}")
    print(f"surfaces={db.surface_deltas()}")


if __name__ == "__main__":
    main()
