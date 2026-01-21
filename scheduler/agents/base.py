from __future__ import annotations

from typing import Any, Dict

from scheduler.domain.types import SchedulingContext


class BaseAgent:
    name: str = "BaseAgent"

    def _ensure_trace(self, ctx: SchedulingContext) -> None:
        if "trace" not in ctx or ctx["trace"] is None:
            ctx["trace"] = []

    def _step(self, ctx: SchedulingContext, message: str) -> None:
        self._ensure_trace(ctx)
        ctx["trace"].append(f"[{self.name}] {message}")

    def run(self, input: SchedulingContext) -> SchedulingContext:
        raise NotImplementedError


def _get_payload(ctx: SchedulingContext) -> Dict[str, Any]:
    payload = ctx.get("payload")
    if payload is None:
        payload = {}
        ctx["payload"] = payload
    return payload

