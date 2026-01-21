from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, TypedDict


class SchedulingContext(TypedDict, total=False):
    """
    Shared mutable context passed between agents.
    This keeps the POC lightweight and unopinionated.
    """

    request_id: str
    payload: Dict[str, Any]
    plan: Dict[str, Any]
    solution: Dict[str, Any]
    kpis: Dict[str, Any]
    explanation: str
    trace: List[str]


@dataclass
class AgentResult:
    """
    Convenience wrapper some agents may choose to return.
    Orchestrator ultimately returns the context dict.
    """

    context: SchedulingContext
    trace: List[str] = field(default_factory=list)

