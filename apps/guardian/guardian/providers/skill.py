"""OpenClaw-style local skill adapter.

Skills keep their logic but lose unilateral authority: argv comes from a trusted
manifest, arguments arrive on stdin as JSON, the environment is scrubbed, and
execution is bounded by a timeout. No shell is involved.
"""

from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path
from typing import Any

from .base import ProviderAdapter, ProviderConfig, ProviderError, ToolSpec


class SkillAdapter(ProviderAdapter):
    def __init__(self, config: ProviderConfig):
        self.config = config
        self.id = config.id
        self._manifest = json.loads(Path(config.manifest).read_text(encoding="utf-8"))

    def configured(self) -> bool:
        return bool(self._manifest.get("skills"))

    def _skills(self) -> list[dict[str, Any]]:
        skills = self._manifest.get("skills", [])
        if not isinstance(skills, list):
            raise ProviderError("invalid_skill_manifest")
        return [skill for skill in skills if isinstance(skill, dict)]

    def discover(self) -> list[ToolSpec]:
        specs: list[ToolSpec] = []
        for skill in self._skills():
            name = skill.get("name")
            command = skill.get("command")
            if not isinstance(name, str) or not isinstance(command, list) or not command:
                raise ProviderError("invalid_skill_definition")
            specs.append(
                ToolSpec(
                    name=name,
                    description=str(skill.get("description", f"Local skill {name}")),
                    action_class=str(skill.get("action_class", "external_write")),
                    risk_hint=str(skill.get("risk_hint", "medium")),
                    parameters=skill.get("parameters") or {"type": "object"},
                )
            )
        return specs

    def execute(self, tool: str, args: dict[str, Any], ctx: dict[str, Any]) -> dict[str, Any]:
        skill = next((item for item in self._skills() if item.get("name") == tool), None)
        if skill is None:
            raise ProviderError(f"unknown_skill:{tool}")

        allow_env = skill.get("allow_env", [])
        safe_env = {key: os.environ[key] for key in allow_env if key in os.environ}
        safe_env["PATH"] = os.environ.get("PATH", "")
        try:
            completed = subprocess.run(
                [str(part) for part in skill["command"]],
                input=json.dumps({"args": args, "run_id": ctx.get("run_id")}).encode("utf-8"),
                capture_output=True,
                env=safe_env,
                cwd=skill.get("cwd"),
                timeout=float(skill.get("timeout", 5)),
                shell=False,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise ProviderError(f"skill_failed:{type(exc).__name__}") from exc
        if completed.returncode != 0:
            raise ProviderError(f"skill_exit_{completed.returncode}")
        stdout = completed.stdout.decode("utf-8", errors="replace")
        try:
            parsed = json.loads(stdout)
        except ValueError:
            return {"output": stdout.strip()}
        return parsed if isinstance(parsed, dict) else {"output": parsed}
