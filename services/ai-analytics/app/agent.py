from typing import Any, Dict, List, Literal
from pydantic import BaseModel

AgentStateName = Literal["PLANNING", "RETRIEVING", "AWAITING_APPROVAL", "EXECUTED", "ESCALATED"]

MCP_TOOLS: List[Dict[str, Any]] = [
    {
        "name": "get_low_stock_items",
        "description": "Read-only lookup of inventory items below reorder threshold.",
        "mode": "read_only",
        "scopes": ["warehouse_operator", "procurement_officer", "department_manager", "erp_admin"],
        "input_schema": {"type": "object", "properties": {"org_id": {"type": "string"}}, "required": ["org_id"]},
    },
    {
        "name": "propose_purchase_order",
        "description": "Write action: proposes a PO and pauses for human-in-the-loop approval.",
        "mode": "write_requires_approval",
        "scopes": ["procurement_officer", "department_manager", "erp_admin"],
        "input_schema": {
            "type": "object",
            "properties": {
                "org_id": {"type": "string"},
                "sku": {"type": "string"},
                "qty": {"type": "number", "minimum": 1},
            },
            "required": ["org_id", "sku", "qty"],
        },
    },
]


class AgentRunResult(BaseModel):
    run_id: str
    state: AgentStateName
    steps_executed: int
    selected_tool: str
    requires_human_approval: bool
    proposed_payload: Dict[str, Any]
    message: str


def run_bounded_agent(run_id: str, org_id: str, role: str, goal: str, sku: str = "SKU-VALV-04", qty: int = 20) -> AgentRunResult:
    allowed_roles = {"procurement_officer", "department_manager", "erp_admin"}
    if role not in allowed_roles:
        return AgentRunResult(
            run_id=run_id,
            state="ESCALATED",
            steps_executed=1,
            selected_tool="none",
            requires_human_approval=False,
            proposed_payload={},
            message=f"Role '{role}' is not authorized to propose purchase orders; escalated to manager.",
        )

    if qty <= 0 or qty > 10000:
        return AgentRunResult(
            run_id=run_id,
            state="ESCALATED",
            steps_executed=1,
            selected_tool="propose_purchase_order",
            requires_human_approval=False,
            proposed_payload={},
            message="Tool argument validation failed: qty must be between 1 and 10000.",
        )

    return AgentRunResult(
        run_id=run_id,
        state="AWAITING_APPROVAL",
        steps_executed=3,
        selected_tool="propose_purchase_order",
        requires_human_approval=True,
        proposed_payload={"org_id": org_id, "sku": sku, "qty": qty, "goal": goal},
        message="Agent planned replenishment PO and paused at human-in-the-loop approval checkpoint.",
    )
