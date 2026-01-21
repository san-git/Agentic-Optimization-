from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from scheduler.agents.base import BaseAgent, _get_payload
from scheduler.domain.models import BOMItem, BillOfMaterials, InventoryLot, SupplyReceipt, WorkOrder
from scheduler.domain.types import SchedulingContext


class MaterialAvailabilityAgent(BaseAgent):
    name = "MaterialAvailabilityAgent"

    def run(self, input: SchedulingContext) -> SchedulingContext:
        ctx = input
        self._step(ctx, "Computing material readiness per work order using BOM + supply timelines.")

        payload = _get_payload(ctx)
        now = datetime.utcnow()

        # ---- Parse inputs (accept a few common shapes for POC ergonomics)
        work_orders = _parse_work_orders(payload.get("work_orders") or payload.get("orders") or [])
        bom = _parse_bom(payload.get("bom") or payload.get("bill_of_materials") or {})
        inventory_lots = _parse_inventory_lots(payload.get("inventory_lots") or payload.get("lots") or [])
        supply_receipts = _parse_supply_receipts(payload.get("supply_receipts") or payload.get("receipts") or [])
        existing_reservations: List[Dict[str, Any]] = list(payload.get("reservations") or [])

        self._step(
            ctx,
            f"Inputs: work_orders={len(work_orders)}, inventory_lots={len(inventory_lots)}, supply_receipts={len(supply_receipts)}.",
        )

        # ---- Build supply events per part and apply any existing reservations to reduce availability
        supply_by_part = _build_supply_events(inventory_lots, supply_receipts, now=now)
        _apply_existing_reservations_to_supply(supply_by_part, existing_reservations)

        # ---- Demand expansion from BOM and allocation by WO priority then due_date
        work_orders_sorted = sorted(work_orders, key=_wo_sort_key)

        reservations_out: List[Dict[str, Any]] = list(existing_reservations)
        material_ready_times: Dict[str, Optional[datetime]] = {}

        shortages_by_part: Dict[str, Dict[str, Any]] = {}

        for wo in work_orders_sorted:
            wo_id = wo.work_order_id
            wo_ready_time: Optional[datetime] = now
            wo_has_shortage = False

            bom_items: List[BOMItem] = bom.items_by_product.get(wo.product_id, [])
            if not bom_items:
                self._step(ctx, f"Work order {wo_id}: no BOM for product_id={wo.product_id}; assuming no material constraints.")
                material_ready_times[wo_id] = wo_ready_time
                continue

            # For each component part, reserve required qty across time-ordered supply events.
            for item in bom_items:
                part_id = item.component_part_id
                required_qty = _required_component_qty(
                    work_order_qty=wo.quantity,
                    quantity_per=item.quantity_per,
                    scrap_factor=item.scrap_factor,
                )
                if required_qty <= 0:
                    continue

                allocated_qty, last_time, new_reservations, shortage_qty = _reserve_part_supply(
                    work_order_id=wo_id,
                    part_id=part_id,
                    qty_required=required_qty,
                    supply_events=supply_by_part.get(part_id, []),
                    now=now,
                )
                reservations_out.extend(new_reservations)

                if last_time is not None:
                    wo_ready_time = max(wo_ready_time or last_time, last_time) if wo_ready_time else last_time

                if shortage_qty > 0:
                    wo_has_shortage = True
                    _record_shortage(
                        shortages_by_part,
                        part_id=part_id,
                        work_order_id=wo_id,
                        required_qty=required_qty,
                        allocated_qty=allocated_qty,
                        shortage_qty=shortage_qty,
                    )

            material_ready_times[wo_id] = None if wo_has_shortage else wo_ready_time

        shortages_list = list(shortages_by_part.values())
        shortages_list.sort(key=lambda r: (r.get("part_id", ""), -float(r.get("total_shortage_qty", 0.0))))

        ctx.setdefault("plan", {})
        ctx["plan"]["materials_ok"] = len(shortages_list) == 0
        ctx["plan"]["material_ready_times"] = material_ready_times
        ctx["plan"]["shortages"] = shortages_list
        ctx["plan"]["reservations"] = reservations_out

        # Also place at top-level for easy API consumption (requested output structure).
        ctx["material_ready_times"] = material_ready_times  # type: ignore[typeddict-item]
        ctx["shortages"] = shortages_list  # type: ignore[typeddict-item]
        ctx["reservations"] = reservations_out  # type: ignore[typeddict-item]

        self._step(
            ctx,
            f"Material allocation completed (reservations={len(reservations_out)}, shortage_parts={len(shortages_list)}).",
        )
        return ctx


def _parse_work_orders(raw: Any) -> List[WorkOrder]:
    if raw is None:
        return []
    if isinstance(raw, list):
        out: List[WorkOrder] = []
        for i, item in enumerate(raw):
            if isinstance(item, WorkOrder):
                out.append(item)
                continue
            if isinstance(item, dict):
                # Accept old "orders" shape by mapping best-effort fields, and drop extras
                # because WorkOrder forbids unknown keys.
                work_order_id = item.get("work_order_id") or item.get("id") or f"WO-{i+1}"
                quantity = item.get("quantity")
                if quantity is None:
                    quantity = item.get("qty")

                normalized: Dict[str, Any] = {
                    "work_order_id": work_order_id,
                    "product_id": item.get("product_id") or "UNKNOWN_PRODUCT",
                    "quantity": quantity,
                }
                if "due_date" in item:
                    normalized["due_date"] = item.get("due_date")
                if "release_date" in item:
                    normalized["release_date"] = item.get("release_date")
                if "priority" in item:
                    normalized["priority"] = item.get("priority")
                if "attributes" in item and isinstance(item.get("attributes"), dict):
                    normalized["attributes"] = item.get("attributes")

                out.append(WorkOrder.model_validate(normalized))
                continue
            raise TypeError(f"Unsupported work order entry at index {i}: {type(item)}")
        return out
    raise TypeError(f"Unsupported work_orders type: {type(raw)}")


def _parse_bom(raw: Any) -> BillOfMaterials:
    if raw is None:
        return BillOfMaterials()
    if isinstance(raw, BillOfMaterials):
        return raw
    if isinstance(raw, dict):
        # Accept either {items_by_product: {...}} or direct mapping {product_id: [BOMItem|dict]}
        if "items_by_product" in raw:
            return BillOfMaterials.model_validate(raw)
        items_by_product: Dict[str, List[BOMItem]] = {}
        for product_id, items in raw.items():
            if not isinstance(items, list):
                continue
            parsed_items: List[BOMItem] = []
            for item in items:
                parsed_items.append(item if isinstance(item, BOMItem) else BOMItem.model_validate(item))
            items_by_product[str(product_id)] = parsed_items
        return BillOfMaterials(items_by_product=items_by_product)
    raise TypeError(f"Unsupported bom type: {type(raw)}")


def _parse_inventory_lots(raw: Any) -> List[InventoryLot]:
    if raw is None:
        return []
    if isinstance(raw, list):
        out: List[InventoryLot] = []
        for i, item in enumerate(raw):
            out.append(item if isinstance(item, InventoryLot) else InventoryLot.model_validate(item))
        return out
    raise TypeError(f"Unsupported inventory_lots type: {type(raw)}")


def _parse_supply_receipts(raw: Any) -> List[SupplyReceipt]:
    if raw is None:
        return []
    if isinstance(raw, list):
        out: List[SupplyReceipt] = []
        for i, item in enumerate(raw):
            out.append(item if isinstance(item, SupplyReceipt) else SupplyReceipt.model_validate(item))
        return out
    raise TypeError(f"Unsupported supply_receipts type: {type(raw)}")


def _wo_sort_key(wo: WorkOrder) -> Tuple[int, datetime, str]:
    # priority desc, due_date asc (None last), tie-break by id for stability
    due = _to_utc_naive(wo.due_date) or datetime.max
    return (-int(wo.priority or 0), due, wo.work_order_id)


def _required_component_qty(work_order_qty: float, quantity_per: float, scrap_factor: float) -> float:
    base = float(work_order_qty) * float(quantity_per)
    return base * (1.0 + float(scrap_factor or 0.0))


def _build_supply_events(
    inventory_lots: List[InventoryLot],
    supply_receipts: List[SupplyReceipt],
    *,
    now: datetime,
) -> Dict[str, List[Dict[str, Any]]]:
    """
    Returns: part_id -> list of supply events (sorted by available_at asc).

    Each event has:
      - part_id
      - available_at
      - supply_type: "inventory_lot" | "supply_receipt"
      - supply_id
      - remaining_qty
    """
    by_part: Dict[str, List[Dict[str, Any]]] = {}

    for lot in inventory_lots:
        available_at = _to_utc_naive(lot.available_from) or now
        by_part.setdefault(lot.part_id, []).append(
            {
                "part_id": lot.part_id,
                "available_at": available_at,
                "supply_type": "inventory_lot",
                "supply_id": lot.lot_id,
                "remaining_qty": float(lot.quantity_on_hand),
            }
        )

    for r in supply_receipts:
        available_at = _to_utc_naive(r.expected_at) or now
        by_part.setdefault(r.part_id, []).append(
            {
                "part_id": r.part_id,
                "available_at": available_at,
                "supply_type": "supply_receipt",
                "supply_id": r.receipt_id,
                "remaining_qty": float(r.quantity),
            }
        )

    for part_id, events in by_part.items():
        events.sort(key=lambda e: (e["available_at"], e["supply_type"], e["supply_id"]))
    return by_part


def _to_utc_naive(dt: Optional[datetime]) -> Optional[datetime]:
    """
    Normalize a datetime to naive UTC for consistent ordering/comparison.
    """
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt
    return dt.astimezone(timezone.utc).replace(tzinfo=None)


def _apply_existing_reservations_to_supply(
    supply_by_part: Dict[str, List[Dict[str, Any]]],
    reservations: List[Dict[str, Any]],
) -> None:
    """
    Best-effort: if reservations reference (part_id, supply_type, supply_id), reduce remaining_qty.
    """
    if not reservations:
        return

    # Build an index: (part_id, supply_type, supply_id) -> event dict
    idx: Dict[Tuple[str, str, str], Dict[str, Any]] = {}
    for part_id, events in supply_by_part.items():
        for e in events:
            idx[(part_id, str(e["supply_type"]), str(e["supply_id"]))] = e

    for r in reservations:
        try:
            part_id = str(r.get("part_id"))
            supply_type = str(r.get("supply_type"))
            supply_id = str(r.get("supply_id"))
            qty = float(r.get("qty"))
        except Exception:
            continue

        event = idx.get((part_id, supply_type, supply_id))
        if not event:
            continue
        event["remaining_qty"] = max(0.0, float(event.get("remaining_qty", 0.0)) - max(0.0, qty))


def _reserve_part_supply(
    *,
    work_order_id: str,
    part_id: str,
    qty_required: float,
    supply_events: List[Dict[str, Any]],
    now: datetime,
) -> Tuple[float, Optional[datetime], List[Dict[str, Any]], float]:
    """
    Allocate required qty from time-ordered supply events.

    Returns:
      - allocated_qty
      - last_allocation_time (max available_at used) or None if nothing allocated
      - new_reservations (ledger rows)
      - shortage_qty
    """
    remaining_need = float(qty_required)
    allocated = 0.0
    last_time: Optional[datetime] = None
    reservations: List[Dict[str, Any]] = []

    for e in supply_events:
        if remaining_need <= 0:
            break

        available_at: datetime = e.get("available_at") or now
        remaining_qty = float(e.get("remaining_qty", 0.0) or 0.0)
        if remaining_qty <= 0:
            continue

        take = min(remaining_need, remaining_qty)
        if take <= 0:
            continue

        # Reserve it.
        e["remaining_qty"] = remaining_qty - take
        remaining_need -= take
        allocated += take
        last_time = available_at if last_time is None else max(last_time, available_at)

        reservations.append(
            {
                "reservation_id": f"RES-{work_order_id}-{part_id}-{e['supply_type']}-{e['supply_id']}-{len(reservations)+1}",
                "work_order_id": work_order_id,
                "part_id": part_id,
                "qty": take,
                "available_at": available_at,
                "supply_type": e["supply_type"],
                "supply_id": e["supply_id"],
            }
        )

    shortage = max(0.0, remaining_need)
    return allocated, last_time, reservations, shortage


def _record_shortage(
    shortages_by_part: Dict[str, Dict[str, Any]],
    *,
    part_id: str,
    work_order_id: str,
    required_qty: float,
    allocated_qty: float,
    shortage_qty: float,
) -> None:
    entry = shortages_by_part.get(part_id)
    if entry is None:
        entry = {
            "part_id": part_id,
            "total_shortage_qty": 0.0,
            "impacts": [],
        }
        shortages_by_part[part_id] = entry

    entry["total_shortage_qty"] = float(entry.get("total_shortage_qty", 0.0)) + float(shortage_qty)
    entry["impacts"].append(
        {
            "work_order_id": work_order_id,
            "required_qty": float(required_qty),
            "allocated_qty": float(allocated_qty),
            "shortage_qty": float(shortage_qty),
        }
    )

