from __future__ import annotations

from scheduler.agents.base import BaseAgent
from scheduler.domain.types import SchedulingContext


class ExplainerAgent(BaseAgent):
    name = "ExplainerAgent"

    def run(self, input: SchedulingContext) -> SchedulingContext:
        ctx = input
        self._step(ctx, "Producing a concise human-readable explanation of the schedule.")

        kpis = ctx.get("kpis", {}) or {}
        schedule = ctx.get("schedule") or {}
        unschedulable = schedule.get("unschedulable", []) or []
        ctx["explanation"] = (
            "POC schedule generated using a simple heuristic solver. "
            f"Assignments: {kpis.get('assignment_count', 0)}. "
            f"Unschedulable work orders: {kpis.get('unschedulable_work_order_count', 0)}."
        )

        if unschedulable:
            reasons = []
            for u in unschedulable[:3]:
                wo_id = u.get("work_order_id")
                reason = u.get("reason")
                if wo_id and reason:
                    reasons.append(f"{wo_id}: {reason}")
            if reasons:
                ctx["explanation"] += " Examples: " + " | ".join(reasons)

        self._step(ctx, "Explanation added to response.")
        return ctx

