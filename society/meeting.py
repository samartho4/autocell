"""
society/meeting.py — the review ceremony (Track-3 pillar 2: dialogue / negotiation /
conflict-resolution). Virtual Lab's `run_meeting` scientific protocol on Qwen:

    proposer defends  ->  Scientific Critic challenges  ->  Research Lead's verdict

Streamed as newline-JSON turns (DialogLab playback format) so the UI renders it as a
transcript with the candidate's diff/figure/score pinned, ending in an approval panel
(Approve / Override / Send-back). Two triggers:
  • SYSTEM  — `should_convene()` fires on robust-metric divergence or a too-good jump
  • USER    — "Convene review" on any candidate (call `run_meeting` directly)
Text is the default; the LIVE-VOICE variant uses llm/realtime.py + DialogLab avatars.
"""
import time
from typing import Iterator, Optional, Dict, Any

from society.personas import persona_for, CRITIC, LEAD


def _evidence_block(candidate, evidence: Dict[str, Any]) -> str:
    return (f"change: {candidate.diff}\n"
            f"val_pearson (primary): {evidence.get('primary')}\n"
            f"robust (k-split):       {evidence.get('robust')}\n"
            f"baseline:               {evidence.get('baseline')}\n"
            f"surface:                {candidate.surface}")


def _turn(client, agent: str, role: str, tier: str, prompt: str) -> dict:
    if client is not None and client.available():
        text = client.complete([{"role": "user", "content": prompt}], tier=tier, temperature=0.6)
    else:
        text = "(Qwen key not set — this is a stubbed turn; set DASHSCOPE_API_KEY for the real meeting.)"
    return {"agent": agent, "role": role, "text": text.strip(), "ts": time.time()}


def run_meeting(client, candidate, evidence: Dict[str, Any]) -> Iterator[dict]:
    """Yield turns (proposer -> critic -> lead verdict). The last turn's role is 'lead'
    and its text begins with a verdict token: KEEP / REVERT / SEND-BACK."""
    ev = _evidence_block(candidate, evidence)
    proposer = persona_for(candidate.surface)

    yield _turn(client, proposer.title, "proposer", proposer.tier,
                f"You are the {proposer.title} defending a change to a virtual-cell model. "
                f"In 2-3 sentences, argue why this improvement is real and worth keeping.\n\n{ev}")

    yield _turn(client, CRITIC.title, "critic", CRITIC.tier,
                f"You are the Scientific Critic. In 2-3 sentences, rigorously challenge whether this "
                f"gain is REAL: could it be overfitting to only ~30 held-out genes, metric-gaming, or "
                f"within run-to-run noise? Point to the evidence.\n\n{ev}")

    yield _turn(client, LEAD.title, "lead", LEAD.tier,
                f"You are the Research Lead. Weigh the proposer and the critic and give a VERDICT. "
                f"Start your reply with exactly one of: KEEP / REVERT / SEND-BACK — then one sentence "
                f"of reasoning.\n\n{ev}")


def parse_verdict(lead_text: str) -> str:
    t = lead_text.upper()
    for v in ("SEND-BACK", "SENDBACK", "REVERT", "KEEP"):
        if t.lstrip().startswith(v):
            return "sendback" if v.startswith("SEND") else v.lower()
    return "sendback"


def should_convene(candidate, evidence: Dict[str, Any], divergence: float = 0.02,
                   jump: float = 0.15) -> Optional[str]:
    """SYSTEM trigger. Returns a reason string if a meeting should fire, else None."""
    prim = evidence.get("primary")
    if prim is None:
        return None
    rob, base = evidence.get("robust"), evidence.get("baseline")
    if rob is not None and (prim - rob) > divergence:
        return "primary↑ but robust↓ — possible overfitting to the held-out genes"
    if base is not None and (prim - base) > jump:
        return "a suspiciously large jump over baseline — worth a look"
    return None
