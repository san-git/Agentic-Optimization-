from __future__ import annotations

from scheduler.agents.base import BaseAgent, _get_payload
from scheduler.domain.types import SchedulingContext
from scheduler.solvers.greedy import GreedySolver


class SolverAgent(BaseAgent):
    name = "SolverAgent"

    def __init__(self) -> None:
        self._solver = GreedySolver()

    def run(self, input: SchedulingContext) -> SchedulingContext:
        ctx = input
        self._step(ctx, "Invoking solver to generate a schedule candidate.")

        payload = _get_payload(ctx)
        solution = self._solver.solve(payload=payload, plan=ctx.get("plan", {}))
        schedule = (solution or {}).get("schedule") or {"assignments": [], "unschedulable": []}

        # Keep backward-compatible "solution", but also provide explicit schedule key.
        ctx["solution"] = solution
        ctx["schedule"] = schedule  # type: ignore[typeddict-item]

        self._step(
            ctx,
            "Solver produced "
            f"{len(schedule.get('assignments', []) or [])} assignments "
            f"({len(schedule.get('unschedulable', []) or [])} unschedulable work orders).",
        )
        return ctx

