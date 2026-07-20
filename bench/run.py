"""
society/run.py — CLI to run the parallel society (or a baseline) and print results.

Examples (run from the repo root):
  python -m society.run --mock --mode society     --workers 6 --budget 24
  python -m society.run --mock --mode sequential              --budget 24
  python -m society.run        --mode society     --workers 4 --budget 24   # real train.py

For the honest measurement, run society vs sequential at the SAME --budget and
compare the best-so-far curves.
"""
import json
import asyncio
import argparse

from bench.engine import run, Ledger


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", default="society", choices=["society", "sequential", "best_of_n"])
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--budget", type=int, default=24, help="total number of evaluations")
    ap.add_argument("--mock", action="store_true", help="use the torch-free mock (engine test)")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--db", default=None)
    a = ap.parse_args()

    ledger = asyncio.run(run(a.mode, a.workers, a.budget, a.mock, a.db, a.seed))
    best = ledger.best()
    print("---")
    print(f"mode:             {a.mode}   workers:{a.workers if a.mode!='sequential' else 1}   budget:{a.budget}")
    print(f"best val_pearson: {round(best[2], 6) if best else None}")
    print(f"baseline:         0.214803")
    print(f"best config:      {json.loads(best[1]) if best else None}")
    print(f"best-so-far curve:{ledger.curve()}")
    print(f"per-surface:      {ledger.surface_deltas()}")


if __name__ == "__main__":
    main()
