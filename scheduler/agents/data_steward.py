from __future__ import annotations

from scheduler.agents.base import BaseAgent, _get_payload
from scheduler.domain.types import SchedulingContext


class DataStewardAgent(BaseAgent):
    name = "DataStewardAgent"

    def run(self, input: SchedulingContext) -> SchedulingContext:
        ctx = input
        self._step(ctx, "Validating and normalizing incoming request payload.")

        payload = _get_payload(ctx)
        # POC normalization: ensure keys exist
        payload.setdefault("orders", [])
        payload.setdefault("work_orders", payload["orders"])
        payload.setdefault("bom", {})
        payload.setdefault("inventory_lots", [])
        payload.setdefault("supply_receipts", [])
        payload.setdefault("reservations", [])
        payload.setdefault("materials", [])
        payload.setdefault("capacity", {})

        self._step(ctx, f"Payload normalized (orders={len(payload['orders'])}).")
        return ctx

