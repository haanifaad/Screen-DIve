"""Provider and session cost estimator.

Estimates hourly and multi-hour USD cost using benchmarked per-task rates from
`tested_models.json` or explicit per-model rates. Local and built-in commands
always report $0.00.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

_TESTED_PATH = Path(__file__).with_name("tested_models.json")

# Fallback per-command USD estimates for common hosted specs when not in tested_models.json.
DEFAULT_PER_COMMAND_USD: dict[str, float] = {
    "openai:gpt-6-luna": 0.0012,
    "openai:gpt-6.1-terra": 0.0025,
    "openai-realtime:gpt-realtime-2.1-mini": 0.0073,
    "openai-realtime:gpt-realtime-2.1": 0.0443,
    "gemini:gemini-3.1-flash-lite": 0.0023,
    "gemini:gemini-4-neon": 0.0183,
    "gemini-live:gemini-4-live": 0.0210,
    "deepseek:deepseek-flash": 0.0007,
    "openrouter:anthropic/claude-haiku-5.5": 0.0013,
    "trustedrouter:anthropic/claude-haiku-5.5": 0.0013,
    "vercel:google/gemini-4-neon": 0.0306,
}


@dataclass(frozen=True)
class CostEstimate:
    provider_spec: str
    per_command_usd: float
    commands_per_hour: int
    one_hour_usd: float
    five_hours_usd: float
    eight_hours_usd: float
    local: bool = False

    def to_dict(self) -> dict[str, object]:
        return {
            "provider_spec": self.provider_spec,
            "per_command_usd": round(self.per_command_usd, 6),
            "commands_per_hour": self.commands_per_hour,
            "one_hour_usd": round(self.one_hour_usd, 2),
            "five_hours_usd": round(self.five_hours_usd, 2),
            "eight_hours_usd": round(self.eight_hours_usd, 2),
            "local": self.local,
        }


def _load_tested_rates() -> dict[str, float]:
    rates = dict(DEFAULT_PER_COMMAND_USD)
    if not _TESTED_PATH.is_file():
        return rates
    try:
        data = json.loads(_TESTED_PATH.read_text(encoding="utf-8"))
        for row in data.get("models", []):
            p, m, c = row.get("provider"), row.get("model"), row.get("cost_usd_per_task")
            if isinstance(p, str) and isinstance(m, str) and isinstance(c, (int, float)) and c >= 0:
                rates[f"{p}:{m}"] = float(c)
    except Exception:
        pass
    return rates


def estimate_cost(provider_spec: str, *, commands_per_hour: int = 30) -> CostEstimate:
    """Estimate 1h / 5h / 8h USD cost for a provider spec."""
    vendor = provider_spec.split(":", 1)[0].strip().lower()
    if vendor in ("local", "fake", "ollama", "lmstudio", "vllm", "chatgpt", "codex"):
        return CostEstimate(provider_spec, 0.0, commands_per_hour, 0.0, 0.0, 0.0, local=True)
    rates = _load_tested_rates()
    per_cmd = rates.get(provider_spec, 0.0020)
    cph = max(1, int(commands_per_hour))
    one = per_cmd * cph
    return CostEstimate(
        provider_spec=provider_spec,
        per_command_usd=per_cmd,
        commands_per_hour=cph,
        one_hour_usd=one,
        five_hours_usd=one * 5,
        eight_hours_usd=one * 8,
        local=False,
    )
