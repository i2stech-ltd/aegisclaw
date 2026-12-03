"""Per-tool policy ceilings expressed as attenuation caveats."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

_AMOUNT_KEYS = ("amount", "total", "value", "amount_minor")


@dataclass(frozen=True)
class PolicyRule:
    max_amount: int | None = None
    target_domain: str | None = None
    require_quorum: int | None = None

    def caveats(self) -> list[dict[str, Any]]:
        result: list[dict[str, Any]] = []
        if self.max_amount is not None:
            result.append({"k": "max_amount", "v": self.max_amount})
        if self.target_domain:
            result.append({"k": "target_domain", "v": self.target_domain})
        if self.require_quorum is not None:
            result.append({"k": "require_quorum", "v": self.require_quorum})
        return result


class PolicyEngine:
    def __init__(self, rules: dict[str, PolicyRule] | None = None):
        self.rules = rules or {}

    @classmethod
    def load(cls, path: Path | None) -> "PolicyEngine":
        if path is None:
            return cls()
        raw = json.loads(path.read_text(encoding="utf-8"))
        rules: dict[str, PolicyRule] = {}
        for name, value in raw.get("tools", {}).items():
            if not isinstance(value, dict):
                continue
            rules[name] = PolicyRule(
                max_amount=value.get("max_amount"),
                target_domain=value.get("target_domain"),
                require_quorum=value.get("require_quorum"),
            )
        return cls(rules)

    def caveats_for(self, tool: str) -> list[dict[str, Any]]:
        rule = self.rules.get(tool)
        return rule.caveats() if rule else []

    def check_intent(self, intent: dict[str, Any]) -> str | None:
        """Fail early when a static ceiling is already violated at compile."""
        rule = self.rules.get(intent["tool"])
        if rule is None:
            return None
        if rule.max_amount is not None:
            args = intent.get("args")
            amounts = [
                args[key]
                for key in _AMOUNT_KEYS
                if isinstance(args, dict)
                and isinstance(args.get(key), int)
                and not isinstance(args.get(key), bool)
            ]
            if not amounts:
                return "policy_amount_missing"
            if any(amount > rule.max_amount or amount < 0 for amount in amounts):
                return "policy_max_amount_exceeded"
        return None


__all__ = ["PolicyEngine", "PolicyRule"]
