from __future__ import annotations

from scheduler.agents.base import BaseAgent
from scheduler.domain.types import SchedulingContext
from scheduler.kpis.basic import compute_basic_kpis


class CriticAgent(BaseAgent):
    name = "CriticAgent"

    def run(self, input: SchedulingContext) -> SchedulingContext:
        ctx = input
        self._step(ctx, "Evaluating candidate schedule quality and feasibility (POC checks).")

        schedule = ctx.get("schedule") or (ctx.get("solution", {}) or {}).get("schedule") or {}
        kpis = compute_basic_kpis(schedule)
        ctx["kpis"] = kpis
        ctx["schedule"] = schedule  # type: ignore[typeddict-item]

        self._step(
            ctx,
            "KPI summary computed "
            f"(assignments={kpis.get('assignment_count', 0)}, "
            f"unschedulable_wos={kpis.get('unschedulable_work_order_count', 0)}).",
        )
        return ctx

