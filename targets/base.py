"""
targets/base.py — the frozen-harness adapter interface (the generalization seam).

A Target is *what the society optimizes*. It exposes the EDITABLE file (`base_code`)
and the FROZEN scorer (`evaluate`). Everything above this line — the engine, the
proposer, the meeting, the UI — is target-agnostic. VirtualCell is the inbuilt one;
upload / connect-github produce the same interface.
"""
from typing import Protocol, runtime_checkable


@runtime_checkable
class Target(Protocol):
    name: str
    surfaces: tuple          # the legibility tags this target exposes

    def base_code(self) -> str:
        """The editable file's current source (generation-0 seed)."""
        ...

    async def evaluate(self, code: str) -> dict:
        """Apply `code`, run the FROZEN scorer as a subprocess, return metrics.
        Must return {"primary": float|None, ...}. None = crashed/incorrect."""
        ...
