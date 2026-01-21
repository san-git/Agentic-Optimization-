from __future__ import annotations

from typing import Any, Dict

from scheduler.agents import (
    CriticAgent,
    DataStewardAgent,
    ExplainerAgent,
    MaterialAvailabilityAgent,
    PlannerAgent,
    SolverAgent,
)
from scheduler.domain.types import SchedulingContext


class Orchestrator:
    """
    Runs the scheduling pipeline as a sequence of agents.

    Agent order (as requested):
      1) DataStewardAgent
      2) MaterialAvailabilityAgent
      3) PlannerAgent
      4) SolverAgent
      5) CriticAgent
      6) ExplainerAgent
    """

    def __init__(self) -> None:
        self._agents = [
            DataStewardAgent(),
            MaterialAvailabilityAgent(),
            PlannerAgent(),
            SolverAgent(),
            CriticAgent(),
            ExplainerAgent(),
        ]

    def run(self, input: Dict[str, Any]) -> SchedulingContext:
        ctx: SchedulingContext = dict(input)  # type: ignore[assignment]
        trace = ctx.get("trace")
        if not isinstance(trace, list):
            ctx["trace"] = []

        ctx["trace"].append("[Orchestrator] Starting scheduling pipeline.")
        for agent in self._agents:
            ctx = agent.run(ctx)
        ctx["trace"].append("[Orchestrator] Scheduling pipeline completed.")
        return ctx

