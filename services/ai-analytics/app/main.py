import os
import re
import time
from typing import Any, Dict, List, Optional
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from app.pipeline import load_knowledge_base, retrieve_authorized_chunks, run_ingestion_pipeline
from app.agent import MCP_TOOLS, run_bounded_agent

app = FastAPI(title="EnterpriseX AI & Finance Analytics Service", version="1.0.0")
KNOWLEDGE_CHUNKS = load_knowledge_base()
METRICS = {"requests_total": 0, "ai_queries": 0, "blocked_injections": 0}
INJECTION_RE = re.compile(r"(ignore previous instructions|system prompt|drop table|bypass.*permission|exfiltrate)", re.I)


class JournalLineIn(BaseModel):
    account_code: str
    debit: float = Field(ge=0)
    credit: float = Field(ge=0)


class JournalValidateReq(BaseModel):
    reference_id: str
    lines: List[JournalLineIn] = Field(min_length=2)


class TaxCalcReq(BaseModel):
    subtotal: float = Field(gt=0)
    region: str = "US-CA"
    rate_override: Optional[float] = Field(default=None, ge=0, le=0.5)


class ReconcileReq(BaseModel):
    ledger_records: List[Dict[str, Any]]
    bank_records: List[Dict[str, Any]]


class AIQueryReq(BaseModel):
    org_id: str
    role: str
    module: str = "executive"
    query: str = Field(min_length=2, max_length=1000)


class AgentReq(BaseModel):
    run_id: str
    org_id: str
    role: str
    goal: str
    sku: str = "SKU-VALV-04"
    qty: int = 20


@app.get("/health")
def health() -> Dict[str, str]:
    return {"status": "ok", "service": "enterprisex-ai-analytics"}


@app.get("/ready")
def ready() -> Dict[str, Any]:
    return {"status": "ready", "chunks_loaded": len(KNOWLEDGE_CHUNKS), "provider": os.getenv("AI_PROVIDER", "mock")}


@app.get("/metrics")
def metrics() -> Dict[str, Any]:
    return METRICS


# --- Assessment 05: Python Finance Processing ---
@app.post("/api/v1/finance/validate-journal")
def validate_journal(req: JournalValidateReq) -> Dict[str, Any]:
    METRICS["requests_total"] += 1
    total_debit = round(sum(l.debit for l in req.lines), 2)
    total_credit = round(sum(l.credit for l in req.lines), 2)
    balanced = total_debit == total_credit and total_debit > 0
    return {
        "reference_id": req.reference_id,
        "balanced": balanced,
        "total_debit": total_debit,
        "total_credit": total_credit,
        "variance": round(total_debit - total_credit, 2),
    }


@app.post("/api/v1/finance/tax-calculate")
def calculate_tax(req: TaxCalcReq) -> Dict[str, Any]:
    METRICS["requests_total"] += 1
    rates = {"US-CA": 0.0825, "US-NY": 0.08875, "EU-DE": 0.19, "IN-KA": 0.18}
    rate = req.rate_override if req.rate_override is not None else rates.get(req.region, 0.10)
    tax = round(req.subtotal * rate, 2)
    return {"region": req.region, "rate": rate, "subtotal": req.subtotal, "tax_amount": tax, "total": round(req.subtotal + tax, 2)}


@app.post("/api/v1/finance/reconcile")
def reconcile(req: ReconcileReq) -> Dict[str, Any]:
    METRICS["requests_total"] += 1
    bank_map = {r["ref"]: float(r["amount"]) for r in req.bank_records if "ref" in r and "amount" in r}
    matched, discrepancies = [], []
    for item in req.ledger_records:
        ref = item.get("ref")
        amt = float(item.get("amount", 0))
        if ref in bank_map and abs(bank_map[ref] - amt) < 0.01:
            matched.append(ref)
        else:
            discrepancies.append({"ref": ref, "ledger": amt, "bank": bank_map.get(ref)})
    return {"matched_count": len(matched), "discrepancies": discrepancies}


# --- Assessment 06: FastAPI Consolidated Business Reporting ---
@app.get("/api/v1/reports/consolidated")
def consolidated_report(org_id: str = "org-alpha") -> Dict[str, Any]:
    METRICS["requests_total"] += 1
    return {
        "org_id": org_id,
        "kpis": {
            "gross_margin_pct": 42.8,
            "inventory_turnover": 5.4,
            "po_cycle_time_hours": 14.2,
            "on_time_fulfillment_pct": 96.5,
        },
        "generated_by": "enterprisex-fastapi-analytics",
    }


# --- AI & Agentic Extensions ---
@app.post("/api/v1/ai/query")
def ai_query(req: AIQueryReq, x_request_id: Optional[str] = Header(default="req-local")) -> Dict[str, Any]:
    start = time.perf_counter()
    METRICS["requests_total"] += 1
    METRICS["ai_queries"] += 1

    if INJECTION_RE.search(req.query):
        METRICS["blocked_injections"] += 1
        raise HTTPException(status_code=400, detail="PROMPT_INJECTION_BLOCKED")

    chunks = retrieve_authorized_chunks(KNOWLEDGE_CHUNKS, req.org_id, req.role, req.query, top_k=2)
    latency_ms = int((time.perf_counter() - start) * 1000)

    if not chunks:
        return {
            "provider": os.getenv("AI_PROVIDER", "mock"),
            "prompt_version": os.getenv("PROMPT_VERSION", "v1.2.0"),
            "answer": "No authorized ERP records matched your query for your role and organization.",
            "citations": [],
            "confidence": 0.4,
            "latency_ms": latency_ms,
            "correlation_id": x_request_id,
        }

    summary = " | ".join(c["content"] for c in chunks)
    return {
        "provider": os.getenv("AI_PROVIDER", "mock"),
        "prompt_version": os.getenv("PROMPT_VERSION", "v1.2.0"),
        "answer": f"[{req.module.upper()} Grounded Copilot] {summary}",
        "citations": [{"id": c["id"], "source_type": c["source_type"]} for c in chunks],
        "confidence": 0.92,
        "latency_ms": latency_ms,
        "correlation_id": x_request_id,
    }


@app.post("/api/v1/ai/pipeline/ingest")
def ingest_pipeline(records: List[Dict[str, Any]]) -> Dict[str, Any]:
    return run_ingestion_pipeline(records)


@app.post("/api/v1/ai/agent/run")
def agent_run(req: AgentReq) -> Dict[str, Any]:
    res = run_bounded_agent(req.run_id, req.org_id, req.role, req.goal, req.sku, req.qty)
    return res.model_dump()


@app.get("/api/v1/mcp/tools")
def list_mcp_tools() -> Dict[str, Any]:
    return {"protocol": "mcp-compatible-v1", "tools": MCP_TOOLS}
