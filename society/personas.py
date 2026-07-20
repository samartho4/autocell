"""
society/personas.py — the cast as DATA (grounded in DialogLab avatarTemplates).

The society's "task division / role assignment" (Track-3 pillar 1) lives here as a
legible, authorable cast — not an engine control layer. Each expert biases proposals
toward its surface (soft) and speaks in the meeting; `proactive` is DialogLab's
`proactiveThreshold` = its share of the proposal budget / eagerness to speak.
"""
from dataclasses import dataclass, asdict
from typing import List


@dataclass
class Persona:
    surface: str
    title: str
    expertise: str
    interaction: str = "supportive"    # supportive | skeptical | critical  (DialogLab)
    proactive: float = 0.6             # proposal-budget share / eagerness (DialogLab proactiveThreshold)
    tier: str = "plus"                 # Qwen tier
    voice: str = "Cherry"              # for the live-voice meeting


DEFAULT_CAST: List[Persona] = [
    Persona("features", "Features Engineer",
            "what the model sees — the gene embedding and feeding control/context in",
            "supportive", 0.6, "plus", "Ethan"),
    Persona("architecture", "Architecture Engineer",
            "the network shape and inductive biases of the delta model",
            "supportive", 0.6, "plus", "Cherry"),
    Persona("loss", "Loss-function Specialist",
            "the training objective (DEG-weighted / ranking-aligned)",
            "supportive", 0.6, "plus", "Serena"),
    Persona("optimization", "Optimization Engineer",
            "optimizer, schedule, batching, early-stopping",
            "supportive", 0.7, "flash", "Ethan"),
]

CRITIC = Persona("critic", "Scientific Critic",
                 "checks whether a gain is real — overfitting to ~30 held-out genes, gaming, or noise",
                 "critical", 0.5, "max", "Serena")

LEAD = Persona("lead", "Research Lead",
               "synthesizes the proposer and critic into a verdict",
               "supportive", 0.5, "max", "Cherry")


def persona_for(surface: str) -> Persona:
    for p in DEFAULT_CAST:
        if p.surface == surface:
            return p
    return DEFAULT_CAST[0]


def cast_as_data() -> list:
    """The authorable cast for the UI / setup (add / rename / retune)."""
    return [asdict(p) for p in DEFAULT_CAST + [CRITIC]]
