from __future__ import annotations

from scheduler.agents.base import BaseAgent, _get_payload
from scheduler.domain.types import SchedulingContext


class PlannerAgent(BaseAgent):
    name = "PlannerAgent"

    def run(self, input: SchedulingContext) -> SchedulingContext:
        ctx = input
        self._step(ctx, "Creating an initial planning intent (scope, constraints, objective).")

        payload = _get_payload(ctx)
        orders = payload.get("orders", [])

        ctx.setdefault("plan", {})
        ctx["plan"].update(
            {
                "objective": "meet_due_dates_then_minimize_changeovers",
                "constraints": ["capacity", "precedence", "materials"],
                "order_count": len(orders),
            }
        )

        self._step(ctx, f"Planning intent created for {len(orders)} orders.")
        return ctx

