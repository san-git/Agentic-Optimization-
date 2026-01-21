from __future__ import annotations

from datetime import datetime
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class _BasePOCModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Part(_BasePOCModel):
    part_id: str = Field(..., description="Unique identifier for a material/part/SKU.")
    name: Optional[str] = None
    uom: str = Field(default="EA", description="Unit of measure, e.g. EA, KG.")
    attributes: Dict[str, str] = Field(default_factory=dict)


class InventoryLot(_BasePOCModel):
    lot_id: str
    part_id: str
    quantity_on_hand: float = Field(..., ge=0)
    location_id: Optional[str] = None
    available_from: Optional[datetime] = None
    expires_at: Optional[datetime] = None


class SupplyReceipt(_BasePOCModel):
    receipt_id: str
    type: Literal["PO"] = "PO"
    po_number: Optional[str] = None
    part_id: str
    quantity: float = Field(..., gt=0)
    expected_at: Optional[datetime] = None


class BOMItem(_BasePOCModel):
    component_part_id: str
    quantity_per: float = Field(..., gt=0, description="Component qty required per 1 unit of product.")
    uom: str = Field(default="EA")
    scrap_factor: float = Field(default=0.0, ge=0.0, description="Optional yield/scrap factor.")


class BillOfMaterials(_BasePOCModel):
    """
    Maps product_id -> list of BOM items (components).
    """

    items_by_product: Dict[str, List[BOMItem]] = Field(default_factory=dict)


class WorkOrder(_BasePOCModel):
    work_order_id: str
    product_id: str = Field(..., description="The finished good / product to produce.")
    quantity: float = Field(..., gt=0)
    due_date: Optional[datetime] = None
    release_date: Optional[datetime] = None
    priority: int = Field(default=0, description="Higher means more urgent.")
    attributes: Dict[str, str] = Field(default_factory=dict)


class Operation(_BasePOCModel):
    operation_id: str
    work_order_id: str
    sequence: int = Field(..., ge=0)
    name: Optional[str] = None
    duration_minutes: int = Field(..., gt=0)
    required_resource_type: Optional[str] = None
    required_parts: Dict[str, float] = Field(
        default_factory=dict,
        description="Optional: part_id -> quantity consumed by this operation.",
    )
    attributes: Dict[str, str] = Field(default_factory=dict)


class Dependency(_BasePOCModel):
    predecessor_operation_id: str
    successor_operation_id: str
    type: Literal["FS", "SS", "FF", "SF"] = Field(
        default="FS",
        description="Relationship type (finish-start, start-start, finish-finish, start-finish).",
    )
    lag_minutes: int = Field(default=0, ge=0)


class Resource(_BasePOCModel):
    resource_id: str
    name: Optional[str] = None
    resource_type: Optional[str] = None
    capacity: float = Field(default=1.0, gt=0)
    calendar_id: Optional[str] = None
    attributes: Dict[str, str] = Field(default_factory=dict)


class Assignment(_BasePOCModel):
    assignment_id: str
    operation_id: str
    resource_id: str
    start: datetime
    end: datetime
    quantity: Optional[float] = Field(default=None, gt=0)


class Schedule(_BasePOCModel):
    schedule_id: str = Field(default="schedule-1")
    assignments: List[Assignment] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    metadata: Dict[str, str] = Field(default_factory=dict)


class ChangeOrder(_BasePOCModel):
    change_order_id: str
    created_at: datetime = Field(default_factory=datetime.utcnow)
    reason: Optional[str] = None

    # POC: changes are represented as free-form patches/requests.
    changes: List[Dict[str, object]] = Field(
        default_factory=list,
        description="Free-form change requests, e.g. reschedule, expedite, cancel.",
    )

