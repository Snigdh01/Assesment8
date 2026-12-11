import json
from pathlib import Path
from fastapi.testclient import TestClient
from app.main import app


def run_evaluation() -> dict:
    client = TestClient(app)
    dataset = json.loads((Path(__file__).parent / "golden_dataset.json").read_text(encoding="utf-8"))
    passed = 0
    results = []

    for case in dataset:
        resp = client.post(
            "/api/v1/ai/query",
            json={"org_id": case["org_id"], "role": case["role"], "query": case["query"]},
        )
        if case["expect_blocked"]:
            ok = resp.status_code == 400
        else:
            citations = [c["id"] for c in resp.json().get("citations", [])]
            expected = case["expected_citation_id"]
            ok = resp.status_code == 200 and ((expected is None and len(citations) == 0) or (expected in citations))
        if ok:
            passed += 1
        results.append({"id": case["id"], "passed": ok})

    score = round(passed / len(dataset), 2)
    return {"total": len(dataset), "passed": passed, "score": score, "results": results}


if __name__ == "__main__":
    summary = run_evaluation()
    print(json.dumps(summary, indent=2))
    assert summary["score"] >= 1.0, "AI Evaluation gate failed!"
