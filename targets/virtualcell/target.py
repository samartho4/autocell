"""
targets/virtualcell/target.py — the INBUILT example target: the real virtual cell.

- editable file = the repo's `train.py` (the 4 surfaces)
- frozen scorer = `prepare.py`'s `pearson_diff_corr` on the held-out split
`evaluate` writes a variant `train.py`, runs it as an isolated subprocess against the
cached frozen prep, and parses `val_pearson`. This is exactly the loop the Grok
experiment did — now driven by the grounded `core/` engine instead of Cursor.
"""
import os
import re
import sys
import time
import random
import asyncio
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]        # the autocell repo root
TRAIN = REPO / "train.py"
RUNS = REPO / ".society_runs"


class VirtualCellTarget:
    name = "virtualcell"
    surfaces = ("features", "architecture", "loss", "optimization")

    def base_code(self) -> str:
        return TRAIN.read_text()

    async def _run_once(self, code: str, seed: int, timeout: int) -> float:
        """Train+score one candidate against a prepared gene-split seed."""
        RUNS.mkdir(exist_ok=True)
        # pin SEED so train.py loads the matching frozen cache
        pinned = re.sub(r"^SEED\s*=\s*\d+", f"SEED = {seed}", code, count=1, flags=re.M)
        vid = f"{int(time.time() * 1000)}_{random.randint(1000, 9999)}_{seed}"
        vpath = RUNS / f"variant_{vid}.py"
        vpath.write_text(pinned)
        env = dict(os.environ, PYTHONPATH=str(REPO))
        try:
            proc = await asyncio.create_subprocess_exec(
                sys.executable, str(vpath), cwd=str(REPO), env=env,
                stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
            out, _ = await asyncio.wait_for(proc.communicate(), timeout=timeout)
            text = out.decode(errors="ignore")
        except asyncio.TimeoutError:
            text = "TIMEOUT"
        finally:
            try:
                vpath.unlink()
            except OSError:
                pass
        m = re.search(r"^val_pearson:\s*([-\d.eE+]+)", text, re.M)
        return float(m.group(1)) if m else None

    async def evaluate(self, code: str, timeout: int = 1200) -> dict:
        """Primary = frozen seed-23 val_pearson (the keep/revert grade)."""
        primary = await self._run_once(code, 23, timeout)
        return {"primary": primary}

    async def robust_score(self, code: str, seeds=(23, 7, 11), timeout: int = 1200) -> dict:
        """Mean val_pearson over prepared gene-split seeds (overfitting check)."""
        scores, used = [], []
        for s in seeds:
            if not (REPO / ".cache" / f"prepared_seed{s}.npz").exists():
                continue
            v = await self._run_once(code, s, timeout)
            if v is not None:
                scores.append(v)
                used.append(s)
        return {
            "robust": (sum(scores) / len(scores) if scores else None),
            "per_seed": dict(zip(used, scores)),
            "seeds": used,
        }
