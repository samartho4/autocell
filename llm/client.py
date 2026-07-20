"""
llm/client.py — Qwen Cloud client (OpenAI-compatible). The ONLY Qwen dependency.

Endpoint: https://dashscope-intl.aliyuncs.com/compatible-mode/v1   key: DASHSCOPE_API_KEY
Tiers → roles:
    flash = qwen3.6-flash   (high-volume proposers, triage)
    plus  = qwen3.7-plus    (surface specialists)
    max   = qwen3.7-max     (Scientific Critic, meeting lead, hard structural diffs)
"""
import os
from typing import List, Dict, Optional

try:                                   # auto-load a local .env so the key is set in one place
    from pathlib import Path
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
except Exception:
    pass

QWEN_BASE_URL = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"
# Prefer the fast DashScope aliases (qwen-flash / qwen-plus). The qwen3.6/3.7
# ids also work but can take 15–70s/call from some regions, which stalls the society.
TIERS = {"flash": "qwen-flash", "plus": "qwen-plus", "max": "qwen-plus"}


class QwenClient:
    def __init__(self, api_key: Optional[str] = None, base_url: str = QWEN_BASE_URL,
                 timeout: float = 120.0):
        self.api_key = api_key or os.getenv("DASHSCOPE_API_KEY")
        self.base_url = base_url
        self.timeout = timeout
        self._client = None
        self.calls = 0

    def available(self) -> bool:
        return bool(self.api_key)

    def _ensure(self):
        if self._client is None:
            if not self.api_key:
                raise RuntimeError(
                    "DASHSCOPE_API_KEY not set — create a key at home.qwencloud.com/api-keys "
                    "and `export DASHSCOPE_API_KEY=sk-...`")
            from openai import OpenAI  # OpenAI-compatible SDK
            self._client = OpenAI(api_key=self.api_key, base_url=self.base_url,
                                  timeout=self.timeout)
        return self._client

    def complete(self, messages: List[Dict], tier: str = "plus",
                 temperature: float = 0.8, retries: int = 2, **kw) -> str:
        client = self._ensure()
        model = TIERS.get(tier, tier)
        last = None
        for attempt in range(retries + 1):
            try:
                resp = client.chat.completions.create(
                    model=model, messages=messages, temperature=temperature, **kw)
                self.calls += 1
                return resp.choices[0].message.content or ""
            except Exception as e:                          # timeout / transient API errors
                last = e
                if attempt >= retries:
                    break
        raise RuntimeError(f"Qwen complete failed after {retries+1} tries: {last}")

    def embed(self, texts: List[str], model: str = "text-embedding-v4") -> List[list]:
        client = self._ensure()
        resp = client.embeddings.create(model=model, input=texts)
        return [d.embedding for d in resp.data]
