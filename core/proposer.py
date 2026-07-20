"""
core/proposer.py — the diff operator (the "brain"). Pluggable, same interface:
  ProgrammaticProposer — mutate the editable file's config knobs (free, testable)
  QwenProposer         — ask Qwen for a real SEARCH/REPLACE diff (the agent society)

`propose(parent, inspirations) -> (new_code, diff, surface, notes)`.
`surface` tags which region changed (attribution, not control). Kept self-contained
so `core/` has no dependency on `society/`.
"""
import re
import random
from typing import List, Tuple

from core.program import Program

# ---- config knobs in the editable file, tagged by surface (used by ProgrammaticProposer) ----
KNOBS = {
    "HIDDEN_DIM":     ([16, 32, 64, 128, 256], "architecture"),
    "DROPOUT":        ([0.0, 0.1, 0.15, 0.2, 0.3], "architecture"),
    "BATCH_SIZE":     ([8, 12, 16, 32, 64, 128, 256], "optimization"),
    "LR":             ([1e-4, 2e-4, 4e-4, 1e-3, 3e-3], "optimization"),
    "WEIGHT_DECAY":   ([0.0, 1e-5, 1e-4, 1e-3], "optimization"),
    "PATIENCE":       ([8, 15, 30], "optimization"),
    "L1_WEIGHT":      ([0.0, 0.05, 0.1, 0.3, 1.0], "loss"),
    "COS_WEIGHT":     ([0.5, 1.0, 2.0, 2.5], "loss"),
    "USE_CTRL_STATE": ([0, 1], "features"),
    "CTRL_FILM":      ([0, 1], "architecture"),
}


def _set_knob(code: str, name: str, val) -> Tuple[str, str]:
    pat = re.compile(rf'^({name}\s*=\s*)([^#\n]+)', re.M)
    m = pat.search(code)
    old = m.group(2).strip() if m else "?"
    new_code = pat.sub(rf'\g<1>{val} ', code, count=1) if m else code
    return new_code, f"{name}: {old} -> {val}"


class ProgrammaticProposer:
    """Free knob-mutator (validates the engine + measures cheaply; no LLM)."""
    def __init__(self, seed: int = 0):
        self.rng = random.Random(seed)

    def propose(self, parent: Program, inspirations: List[Program]) -> Tuple[str, str, str, str]:
        code = parent.code
        # combined features+architecture unlock (feed control + FiLM) — rewards parallel search
        if self.rng.random() < 0.22:
            new_code, d1 = _set_knob(code, "USE_CTRL_STATE", 1)
            new_code, d2 = _set_knob(new_code, "CTRL_FILM", 1)
            if self.rng.random() < 0.5:
                new_code, d3 = _set_knob(new_code, "HIDDEN_DIM", self.rng.choice([32, 64, 128]))
                return new_code, f"{d1} | {d2} | {d3}", "mixed", "ctrl+film"
            return new_code, f"{d1} | {d2}", "mixed", "ctrl+film"
        k = self.rng.choice(list(KNOBS))
        vals, surface = KNOBS[k]
        new_code, diff = _set_knob(code, k, self.rng.choice(vals))
        if self.rng.random() < 0.45:
            k2 = self.rng.choice(list(KNOBS))
            new_code, d2 = _set_knob(new_code, k2, self.rng.choice(KNOBS[k2][0]))
            diff += " | " + d2
            surface = surface if KNOBS[k2][1] == surface else "mixed"
        return new_code, diff, surface, diff


# ---------------- SEARCH/REPLACE diff (AlphaEvolve/OpenEvolve format) ----------------
_SR = re.compile(r"<{5,}\s*SEARCH\s*\n(.*?)\n={5,}\s*\n(.*?)\n>{5,}\s*REPLACE", re.S)

_SURFACE_HINTS = {
    "features": ("pert_emb", "ctrl_expr", "mean_ctrl", "concat", "cat(", "input", "feature"),
    "architecture": ("nn.", "Linear", "Sequential", "hidden", "GELU", "ReLU", "Dropout",
                     "LayerNorm", "delta_net", "forward", "VirtualCell", "residual"),
    "loss": ("loss_fn", "L1_WEIGHT", "COS_WEIGHT", "cosine", "l1_loss", "F.mse", "objective"),
    "optimization": ("LR", "BATCH_SIZE", "AdamW", "scheduler", "PATIENCE", "WEIGHT_DECAY",
                     "optimizer", "epoch", "ReduceLROnPlateau"),
}


def apply_search_replace(code: str, text: str):
    applied = []
    for search, replace in _SR.findall(text):
        s, r = search.strip("\n"), replace.strip("\n")
        if s and s in code:
            code = code.replace(s, r, 1)
            applied.append((s, r))
    return code, applied


def detect_surface(diff_text: str) -> str:
    t = diff_text.lower()
    hits = {s: sum(t.count(h.lower()) for h in hints) for s, hints in _SURFACE_HINTS.items()}
    nonzero = [s for s, c in hits.items() if c > 0]
    if not nonzero:
        return "mixed"
    if len(nonzero) == 1:
        return nonzero[0]
    top = max(hits, key=hits.get)                    # a clearly-dominant surface, else mixed
    return top if hits[top] >= 2 * (sum(hits.values()) - hits[top]) else "mixed"


_PERSONA = {
    "features": "You improve WHAT the model sees — the gene embedding, and (the key open move) feeding the control/context state into the network (set USE_CTRL_STATE=1 and wire ctrl_expr into the forward).",
    "architecture": "You improve the network shape and inductive biases of the delta-predicting model. Prefer combining with features: when USE_CTRL_STATE=1, add a CTRL_FILM gate so control modulates the hidden state.",
    "loss": "You improve the training objective (e.g. DEG-weighted or ranking-aligned losses), never the frozen metric.",
    "optimization": "You improve the optimizer, LR schedule, batching, and early-stopping.",
    "mixed": "You may edit features AND architecture together — the winning move is feeding control state in (USE_CTRL_STATE) and FiLM-gating it (CTRL_FILM) in one coherent change.",
}


class QwenProposer:
    """The real agent-society brain: a Qwen SEARCH/REPLACE diff on the editable file."""
    def __init__(self, client, surfaces=("features", "architecture", "loss", "optimization", "mixed"),
                 tier: str = "flash", seed: int = 0):
        self.client = client
        self.surfaces = surfaces
        self.tier = tier
        self.rng = random.Random(seed)

    def propose(self, parent: Program, inspirations: List[Program]) -> Tuple[str, str, str, str]:
        surface = self.rng.choice(self.surfaces)                 # soft surface bias per proposal
        persona = _PERSONA.get(surface, "")
        insp = "\n".join(f"- {p.notes} (val_pearson {p.score:.4f})" for p in inspirations[:4]) or "(none yet)"
        scope = ("features and/or architecture together" if surface == "mixed"
                 else f"only the {surface} surface")
        system = (
            f"You are the {surface} specialist in a research society improving a virtual-cell "
            f"model in train.py. {persona} Goal: raise val_pearson (the FROZEN metric in "
            f"prepare.py — you may NOT edit prepare.py). Respond with ONE surgical edit as a "
            f"SEARCH/REPLACE block, exactly:\n"
            f"<<<<<<< SEARCH\n<exact lines copied from train.py>\n=======\n<replacement lines>\n"
            f">>>>>>> REPLACE\nThe SEARCH text must match train.py exactly. Change {scope}.")
        # send the editable file; keep under a sane size for the API
        code = parent.code if len(parent.code) < 12000 else parent.code[:12000]
        user = (f"train.py (parent, val_pearson {parent.score:.4f}):\n```python\n{code}\n```\n"
                f"Recent wins from other agents:\n{insp}\n\nPropose ONE {surface} improvement.")
        out = self.client.complete(
            [{"role": "system", "content": system}, {"role": "user", "content": user}],
            tier=self.tier, temperature=0.9)
        new_code, applied = apply_search_replace(parent.code, out)
        if not applied:
            return parent.code, "(no valid SEARCH/REPLACE)", surface, "no-op"
        diff = " | ".join(f"{s.splitlines()[0][:50]} -> {r.splitlines()[0][:50]}" for s, r in applied)
        return new_code, diff, detect_surface(diff) if applied else surface, (out.strip().splitlines()[0][:80])
