# EnterpriseX Architecture, Diagrams & Incident Runbook

## 1. System Architecture
```mermaid
flowchart LR
  Web["Next.js Web UI (:3000)"] --> API["Express Core ERP API (:4000)"]
  API --> PG[("PostgreSQL + pgvector")]
  API --> Redis[("Redis Cache/Jobs")]
  API --> AI["FastAPI AI & Analytics (:8000)"]
```

## 2. Purchase-to-Pay & AI Agentic Sequence
```mermaid
sequenceDiagram
  participant User
  participant API as Express API
  participant AI as FastAPI Agent
  User->>API: POST /ai/agent/run
  API->>AI: Plan bounded replenishment
  AI-->>API: State = AWAITING_APPROVAL
  API-->>User: Human-in-the-loop checkpoint
  User->>API: POST /ai/agent/approve/:runId
  API-->>User: Executed + Audit Logged
```

## 3. Incident Simulation & Recovery Runbook (Assessment 15)
- **Ledger / Payment Failure**: If `/purchase-orders/:id/pay` fails (`simulateFailure: true`), invoke `POST /purchase-orders/:id/compensate` to reverse inventory stock movements, post compensating GL entries, and void the AP invoice.
- **AI Provider Outage**: Set `AI_ENABLED=false` or let timeout fallback engage; core ERP workflows remain 100% operational.
- **Prompt Regression Rollback**: Revert `PROMPT_VERSION` in environment config to previous tagged release (`v1.1.0`) and re-run `python evals/run_eval.py`.
