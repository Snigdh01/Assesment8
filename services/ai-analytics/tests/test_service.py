from fastapi.testclient import TestClient
from app.main import app
from evals.run_eval import run_evaluation

client = TestClient(app)


def test_health_and_ready():
    assert client.get("/health").status_code == 200
    assert client.get("/ready").json()["chunks_loaded"] >= 2


def test_finance_journal_validation_and_tax():
    ok = client.post(
        "/api/v1/finance/validate-journal",
        json={"reference_id": "J-1", "lines": [{"account_code": "1000", "debit": 100, "credit": 0}, {"account_code": "4000", "debit": 0, "credit": 100}]},
    )
    assert ok.status_code == 200
    assert ok.json()["balanced"] is True

    tax = client.post("/api/v1/finance/tax-calculate", json={"subtotal": 1000, "region": "EU-DE"})
    assert tax.status_code == 200
    assert tax.json()["tax_amount"] == 190.0


def test_reconciliation():
    res = client.post(
        "/api/v1/finance/reconcile",
        json={
            "ledger_records": [{"ref": "TX-1", "amount": 500}, {"ref": "TX-2", "amount": 300}],
            "bank_records": [{"ref": "TX-1", "amount": 500}],
        },
    )
    assert res.status_code == 200
    assert res.json()["matched_count"] == 1
    assert len(res.json()["discrepancies"]) == 1


def test_rag_tenant_role_and_revoked_isolation():
    # Revoked doc and org-beta doc must never be returned to org-alpha
    res = client.post(
        "/api/v1/ai/query",
        json={"org_id": "org-alpha", "role": "erp_admin", "query": "treasury balance deprecated override"},
    )
    ids = [c["id"] for c in res.json()["citations"]]
    assert "doc-beta-01" not in ids
    assert "doc-revoked-01" not in ids


def test_agent_human_approval_and_escalation():
    escalated = client.post(
        "/api/v1/ai/agent/run",
        json={"run_id": "r1", "org_id": "org-alpha", "role": "sales_user", "goal": "Buy valves"},
    )
    assert escalated.json()["state"] == "ESCALATED"

    paused = client.post(
        "/api/v1/ai/agent/run",
        json={"run_id": "r2", "org_id": "org-alpha", "role": "procurement_officer", "goal": "Buy valves", "qty": 20},
    )
    assert paused.json()["state"] == "AWAITING_APPROVAL"
    assert paused.json()["requires_human_approval"] is True


def test_ai_golden_evaluation_suite():
    summary = run_evaluation()
    assert summary["score"] == 1.0
