"""
llm/realtime.py — Qwen Omni Realtime (the LIVE-VOICE meeting; the Track-3 differentiator).

Speech-to-speech over WebSocket (like Gemini Live): the human *talks to* the Scientific
Critic (a DialogLab talking-head avatar), can *interrupt* it (server-side semantic VAD),
and the agent *calls tools* mid-conversation (fetch the diff, re-run the robust metric).
Native S2S + function-calling, so the live meeting is a real conversation, not a demo.

  WebSocket : wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime
  model     : qwen3-omni-flash-realtime   (auth: DASHSCOPE_API_KEY)

The socket is opened client-side (or via a thin server proxy); this module builds the
session config. The tools below let the avatar reach into the live study.
"""
import os

REALTIME_WS = "wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime"
REALTIME_MODEL = "qwen3-omni-flash-realtime"

MEETING_TOOLS = [
    {"type": "function", "function": {
        "name": "get_candidate_diff",
        "description": "Return the code diff + val_pearson + robust score for a candidate.",
        "parameters": {"type": "object", "properties": {"program_id": {"type": "string"}},
                       "required": ["program_id"]}}},
    {"type": "function", "function": {
        "name": "rerun_robust_metric",
        "description": "Re-evaluate a candidate under a different gene-split seed (the overfitting check).",
        "parameters": {"type": "object", "properties": {"program_id": {"type": "string"}},
                       "required": ["program_id"]}}},
    {"type": "function", "function": {
        "name": "set_verdict",
        "description": "Record the meeting verdict for the candidate.",
        "parameters": {"type": "object", "properties": {
            "program_id": {"type": "string"},
            "verdict": {"type": "string", "enum": ["keep", "revert", "sendback"]}},
            "required": ["program_id", "verdict"]}}},
]


def session_config(persona_title: str, persona_expertise: str, voice: str = "Cherry") -> dict:
    """The realtime session config the frontend sends on the WS `session.update`."""
    return {
        "model": REALTIME_MODEL,
        "modalities": ["audio", "text"],
        "voice": voice,
        "instructions": (f"You are the {persona_title} in a live scientific review meeting. "
                         f"{persona_expertise} Be concise and rigorous. Use tools to check the "
                         f"real numbers before you conclude. The scientist can interrupt you."),
        "input_audio_format": "pcm16",
        "output_audio_format": "pcm16",
        "turn_detection": {"type": "server_vad"},   # semantic interruption
        "tools": MEETING_TOOLS,
    }


def available() -> bool:
    return bool(os.getenv("DASHSCOPE_API_KEY"))
