"""
society/mock_train.py — a TORCH-FREE stand-in for train.py, only for testing the
society engine (parallel pool, ledger, archive sampling, society-vs-solo measurement)
without the real dataset or torch. It exposes the same knob constants (so the
proposer can substitute them) and prints the same `val_pearson:` / `baseline_pearson:`
lines. The score is a synthetic bowl + plateau + noise that mimics the real problem's
shape (a strong baseline, a shallow optimum). NOT used for real runs.

The USE_CTRL_STATE × CTRL_FILM interaction is intentional: a lone greedy agent that
flips one surface at a time often stalls on the shallow knob bowl, while a parallel
society that keeps diverse parents can assemble the combined features+architecture
edit and unlock the higher plateau — the honest society-vs-solo gap.
"""
import math
import hashlib

# same knobs as train.py (the society substitutes these)
HIDDEN_DIM = 32
DROPOUT = 0.15
BATCH_SIZE = 12
LR = 4e-4
WEIGHT_DECAY = 1e-4
PATIENCE = 30
L1_WEIGHT = 0.05
COS_WEIGHT = 2.5
USE_CTRL_STATE = 0        # [FEATURES] feed control expression into the net
CTRL_FILM = 0             # [ARCHITECTURE] FiLM-gate the control path

BASELINE = 0.214803


def _score():
    # shallow signal peaking near LR~4e-4, BATCH~16, HIDDEN~48 — a realistic plateau
    lr_term = max(0.0, 1.0 - (math.log10(LR) + 3.4) ** 2)
    batch_term = 1.0 / (1.0 + abs(BATCH_SIZE - 16) / 16.0)
    hidden_term = 1.0 / (1.0 + abs(HIDDEN_DIM - 48) / 48.0)
    loss_term = 1.0 / (1.0 + abs(COS_WEIGHT - 2.0))
    signal = 0.035 * lr_term * batch_term * hidden_term * loss_term

    # synergistic features+architecture unlock (rewards parallel diverse search)
    if USE_CTRL_STATE == 1 and CTRL_FILM == 1:
        combo = 0.048 * (1.0 / (1.0 + abs(HIDDEN_DIM - 64) / 64.0))
    elif USE_CTRL_STATE == 1 or CTRL_FILM == 1:
        combo = -0.012   # half-built path is worse — need both surfaces
    else:
        combo = 0.0

    key = (f"{HIDDEN_DIM}{DROPOUT}{BATCH_SIZE}{LR}{WEIGHT_DECAY}{PATIENCE}"
           f"{L1_WEIGHT}{COS_WEIGHT}{USE_CTRL_STATE}{CTRL_FILM}")
    noise = ((int(hashlib.md5(key.encode()).hexdigest(), 16) % 1000) / 1000 - 0.5) * 0.008
    return BASELINE + max(0.0, signal) + combo + noise


if __name__ == "__main__":
    print("---")
    print(f"val_pearson:       {_score():.6f}")
    print(f"baseline_pearson:  {BASELINE:.6f}")
    print("seed:              mock")
