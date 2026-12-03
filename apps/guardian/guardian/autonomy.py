"""Earned autonomy — statistical, conservative, revocable.

An agent does NOT get auto-approval because a config flag says so. It earns it
from observed outcomes with a Wilson score lower bound, and the bound must stay
above the threshold. One bad outcome moves the bound; enough of them revoke the
privilege automatically.
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from intent_schema import RISK_LEVELS

_ORDER = {level: index for index, level in enumerate(RISK_LEVELS)}


@dataclass(frozen=True)
class AutonomyConfig:
    min_samples: int = 20
    wilson_z: float = 1.96
    min_lower_bound: float = 0.95
    max_auto_risk: str = "medium"

    @classmethod
    def load(cls, path: Path | None) -> "AutonomyConfig":
        if path is None:
            return cls()
        raw = json.loads(path.read_text(encoding="utf-8"))
        return cls(
            min_samples=int(raw.get("min_samples", 20)),
            wilson_z=float(raw.get("wilson_z", 1.96)),
            min_lower_bound=float(raw.get("min_lower_bound", 0.95)),
            max_auto_risk=str(raw.get("max_auto_risk", "medium")),
        )


def wilson_lower_bound(wins: int, total: int, z: float = 1.96) -> float:
    if total <= 0:
        return 0.0
    proportion = wins / total
    denominator = 1 + (z * z) / total
    centre = proportion + (z * z) / (2 * total)
    margin = z * math.sqrt(
        proportion * (1 - proportion) / total + (z * z) / (4 * total * total)
    )
    return max(0.0, (centre - margin) / denominator)


class AutonomyEngine:
    def __init__(self, store: Any, config: AutonomyConfig):
        self.store = store
        self.config = config

    def _statistics(self, agent_id: str, tool: str) -> tuple[int, int, float, int]:
        # A Guardian-issued reset starts a new earning window without deleting
        # the historical outcomes. Both the read-only status and the live
        # auto-allow decision use the same window.
        reset_at = self.store.last_autonomy_reset(agent_id, tool)
        wins, total = self.store.outcome_stats(agent_id, tool, since=reset_at)
        bound = wilson_lower_bound(wins, total, self.config.wilson_z)
        return wins, total, bound, reset_at

    def status(self, agent_id: str, tool: str) -> dict[str, Any]:
        wins, total, bound, reset_at = self._statistics(agent_id, tool)
        return {
            "agent_id": agent_id,
            "tool": tool,
            "wins": wins,
            "samples": total,
            "wilson_lower_bound": round(bound, 6),
            "min_samples": self.config.min_samples,
            "threshold": self.config.min_lower_bound,
            "earned": self._earned(wins, total, bound),
            "reset_at": reset_at,
        }

    def _earned(self, wins: int, total: int, bound: float) -> bool:
        return (
            total >= self.config.min_samples
            and bound >= self.config.min_lower_bound
            and wins > 0
        )

    def auto_allowed(self, risk: str, agent_id: str, tool: str) -> bool:
        if risk not in _ORDER or _ORDER[risk] > _ORDER[self.config.max_auto_risk]:
            return False
        wins, total, bound, _ = self._statistics(agent_id, tool)
        return self._earned(wins, total, bound)


__all__ = ["AutonomyConfig", "AutonomyEngine", "wilson_lower_bound"]
