from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List


def compute_basic_kpis(schedule: Dict[str, Any]) -> Dict[str, Any]:
    assignments: List[Dict[str, Any]] = schedule.get("assignments", []) or []
    unschedulable: List[Dict[str, Any]] = schedule.get("unschedulable", []) or []
    assignment_count = len(assignments)

    scheduled_work_orders = sorted({a.get("work_order_id") for a in assignments if a.get("work_order_id")})
    unschedulable_work_orders = sorted({u.get("work_order_id") for u in unschedulable if u.get("work_order_id")})

    # Makespan (minutes) if we have datetime starts/ends
    starts = [a.get("start") for a in assignments if isinstance(a.get("start"), datetime)]
    ends = [a.get("end") for a in assignments if isinstance(a.get("end"), datetime)]
    makespan_minutes = None
    if starts and ends:
        makespan_minutes = int((max(ends) - min(starts)).total_seconds() // 60)

    return {
        "assignment_count": assignment_count,
        "scheduled_work_order_count": len(scheduled_work_orders),
        "unschedulable_work_order_count": len(unschedulable_work_orders),
        "makespan_minutes": makespan_minutes,
    }

