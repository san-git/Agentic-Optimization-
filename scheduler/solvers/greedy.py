from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from scheduler.domain.models import Operation, WorkOrder

class GreedySolver:
    """
    POC solver: produce a simple single-resource schedule.

    Key constraint enforced:
      - No operation for a work order starts before its material_ready_time.

    If a work order has shortages (material_ready_time is None), it is marked unschedulable
    and a reason is included in the schedule output.
    """

    def solve(self, payload: Dict[str, Any], plan: Dict[str, Any]) -> Dict[str, Any]:
        now = datetime.utcnow()

        work_orders = _parse_work_orders(payload.get("work_orders") or payload.get("orders") or [])
        operations = _parse_operations(payload.get("operations") or [], work_orders=work_orders)

        # material_ready_times: work_order_id -> datetime | None (None => shortage/unschedulable)
        mrt_raw = plan.get("material_ready_times") or payload.get("material_ready_times") or {}
        material_ready_times: Dict[str, Optional[datetime]] = {
            str(k): _parse_dt(v) for k, v in (mrt_raw.items() if isinstance(mrt_raw, dict) else [])
        }

        # shortages: list[{"part_id":..., "impacts":[{"work_order_id":..., "shortage_qty":...}, ...]}]
        shortages = plan.get("shortages") or payload.get("shortages") or []
        shortage_reasons_by_wo = _build_shortage_reasons(shortages)

        # Sort WOs by priority desc, due_date asc
        work_orders_sorted = sorted(work_orders, key=_wo_sort_key)

        assignments: List[Dict[str, Any]] = []
        unschedulable: List[Dict[str, Any]] = []

        resource_id = "LINE-1"
        resource_time = now
        assignment_seq = 0

        # Group ops by WO
        ops_by_wo: Dict[str, List[Operation]] = {}
        for op in operations:
            ops_by_wo.setdefault(op.work_order_id, []).append(op)
        for wo_id, ops in ops_by_wo.items():
            ops.sort(key=lambda o: (o.sequence, o.operation_id))

        for wo in work_orders_sorted:
            wo_id = wo.work_order_id
            wo_ops = ops_by_wo.get(wo_id, [])
            if not wo_ops:
                continue

            mrt = material_ready_times.get(wo_id, now)
            if mrt is None:
                reason = shortage_reasons_by_wo.get(wo_id) or "Material shortages prevent scheduling."
                unschedulable.append({"work_order_id": wo_id, "reason": reason})
                continue

            # Ensure all operations start no earlier than mrt, and also are sequential and resource-feasible.
            wo_time = mrt
            for op in wo_ops:
                start = max(resource_time, wo_time, mrt)
                end = start + timedelta(minutes=int(op.duration_minutes))

                assignment_seq += 1
                assignments.append(
                    {
                        "assignment_id": f"A-{assignment_seq}",
                        "operation_id": op.operation_id,
                        "work_order_id": wo_id,
                        "resource_id": resource_id,
                        "start": start,
                        "end": end,
                    }
                )
                resource_time = end
                wo_time = end

        schedule = {
            "schedule_id": "schedule-1",
            "created_at": now,
            "resource_id": resource_id,
            "assignments": assignments,
            "unschedulable": unschedulable,
        }

        return {
            "solver": "greedy",
            "objective": plan.get("objective"),
            "schedule": schedule,
        }


def _parse_dt(v: Any) -> Optional[datetime]:
    if v is None:
        return None
    if isinstance(v, datetime):
        return v
    if isinstance(v, str):
        try:
            return datetime.fromisoformat(v)
        except Exception:
            return None
    return None


def _parse_work_orders(raw: Any) -> List[WorkOrder]:
    if raw is None:
        return []
    if not isinstance(raw, list):
        return []
    out: List[WorkOrder] = []
    for i, item in enumerate(raw):
        if isinstance(item, WorkOrder):
            out.append(item)
            continue
        if isinstance(item, dict):
            work_order_id = item.get("work_order_id") or item.get("id") or f"WO-{i+1}"
            quantity = item.get("quantity")
            if quantity is None:
                quantity = item.get("qty")
            normalized: Dict[str, Any] = {
                "work_order_id": work_order_id,
                "product_id": item.get("product_id") or "UNKNOWN_PRODUCT",
                "quantity": quantity if quantity is not None else 1,
                "priority": item.get("priority", 0),
            }
            if "due_date" in item:
                normalized["due_date"] = item.get("due_date")
            if "release_date" in item:
                normalized["release_date"] = item.get("release_date")
            if "attributes" in item and isinstance(item.get("attributes"), dict):
                normalized["attributes"] = item.get("attributes")
            out.append(WorkOrder.model_validate(normalized))
    return out


def _parse_operations(raw: Any, *, work_orders: List[WorkOrder]) -> List[Operation]:
    if isinstance(raw, list) and raw:
        ops: List[Operation] = []
        for i, item in enumerate(raw):
            if isinstance(item, Operation):
                ops.append(item)
                continue
            if isinstance(item, dict):
                # Drop extras; Operation forbids unknown keys.
                normalized: Dict[str, Any] = {
                    "operation_id": item.get("operation_id") or f"OP-{i+1}",
                    "work_order_id": item.get("work_order_id") or item.get("wo_id"),
                    "sequence": item.get("sequence", 0),
                    "duration_minutes": item.get("duration_minutes") or item.get("duration") or 60,
                }
                if "name" in item:
                    normalized["name"] = item.get("name")
                if "required_resource_type" in item:
                    normalized["required_resource_type"] = item.get("required_resource_type")
                if "required_parts" in item and isinstance(item.get("required_parts"), dict):
                    normalized["required_parts"] = item.get("required_parts")
                if "attributes" in item and isinstance(item.get("attributes"), dict):
                    normalized["attributes"] = item.get("attributes")
                if normalized["work_order_id"] is None:
                    continue
                ops.append(Operation.model_validate(normalized))
        return ops

    # If operations not provided, create one synthetic operation per WO.
    ops = []
    for wo in work_orders:
        dur = max(15, int(wo.quantity * 10))
        ops.append(
            Operation(
                operation_id=f"{wo.work_order_id}-OP1",
                work_order_id=wo.work_order_id,
                sequence=10,
                name="SYNTH_OP",
                duration_minutes=dur,
            )
        )
    return ops


def _wo_sort_key(wo: WorkOrder) -> Tuple[int, datetime, str]:
    due = wo.due_date or datetime.max
    return (-int(wo.priority or 0), due, wo.work_order_id)


def _build_shortage_reasons(shortages: Any) -> Dict[str, str]:
    reasons: Dict[str, List[str]] = {}
    if not isinstance(shortages, list):
        return {}

    for part_entry in shortages:
        if not isinstance(part_entry, dict):
            continue
        part_id = str(part_entry.get("part_id") or "")
        impacts = part_entry.get("impacts") or []
        if not isinstance(impacts, list):
            continue
        for imp in impacts:
            if not isinstance(imp, dict):
                continue
            wo_id = imp.get("work_order_id")
            if not wo_id:
                continue
            shortage_qty = imp.get("shortage_qty")
            required_qty = imp.get("required_qty")
            allocated_qty = imp.get("allocated_qty")
            reasons.setdefault(str(wo_id), []).append(
                f"{part_id} short {shortage_qty} (required {required_qty}, allocated {allocated_qty})"
            )

    return {wo_id: "Material shortages: " + "; ".join(items) for wo_id, items in reasons.items()}

