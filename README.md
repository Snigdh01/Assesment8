# EnterpriseX — Integrated Finance, Procurement, Inventory & Sales ERP

EnterpriseX is a modular, production-structured ERP combining all **15 Mandatory Hands-on Assessments** and their **AI & Agentic Engineering Extensions** into a single cohesive repository.

## Architecture Overview
- **`apps/web`** — Next.js App Router, TypeScript, Tailwind CSS glassmorphic Command Center with role-aware modules and AI Copilot.
- **`services/api`** — Node.js + Express + TypeScript core ERP API (Auth/JWT/RBAC, COA, Journals, Vendors, Purchase-to-Pay, Order-to-Cash, Compensation/Rollback, Audit Trail, AI Gateway).
- **`services/ai-analytics`** — Python 3 + FastAPI service (Finance validation/tax/reconciliation, Consolidated KPIs, Tenant/Role-aware RAG pipeline, Bounded Agentic Workflow, MCP tool schemas, Golden Dataset Evaluation).
- **`db/migrations`** — PostgreSQL + `pgvector` schema migrations (`001_erp_core.sql`, `002_ai_vectors.sql`).

## Quick Start (Local)
```bash
# 1. Install Node.js workspace dependencies
npm install

# 2. Run API + Web automated tests
npm test

# 3. Run FastAPI + AI Evaluation tests
cd services/ai-analytics
pip install -r requirements.txt
pytest -v
python evals/run_eval.py

# 4. Start services locally
npm run dev:api    # http://localhost:4000
npm run dev:web    # http://localhost:3000
```

## Docker Compose (Full Stack)
```bash
docker compose up --build
```

## Assessment Coverage Matrix (01–15)
| # | Assessment | Implementation |
|---|---|---|
| 01 | ERP Frontend + AI UX | `apps/web/src/app/page.tsx` |
| 02 | ERP Backend + LLM APIs | `services/api/src/routes/erpRoutes.ts` |
| 03 | ERP Database + Vectors | `db/migrations/001_erp_core.sql`, `002_ai_vectors.sql` |
| 04 | ERP Authorization + AI Security | `services/api/src/middleware/auth.ts`, Injection Guard |
| 05 | Python Finance + AI Data Pipeline | `services/ai-analytics/app/main.py`, `pipeline.py` |
| 06 | FastAPI Reporting + AI Service | `services/ai-analytics/app/main.py` |
| 07 | Cross-Module Workflow + Agentic State | `erpRoutes.ts` (P2P/O2C/Compensate), `agent.py` |
| 08 | ERP Integrations + MCP Tools | `/api/v1/integrations/export`, `/api/v1/mcp/tools` |
| 09 | Docker Infrastructure + AI Runtime | `docker-compose.yml`, non-root `Dockerfile`s |
| 10 | Git Governance + Prompt Versioning | `.github/CODEOWNERS`, `PROMPT_VERSION` |
| 11 | ERP CI/CD + AI Quality Gates | `.github/workflows/ci.yml` |
| 12 | End-to-End Testing + AI Evals | `erp.test.ts`, `test_service.py`, `evals/run_eval.py` |
| 13 | API & Agent Documentation | `docs/openapi.yaml`, `docs/postman_collection.json` |
| 14 | Production Deployment & Observability | `.env.*.example`, `/health`, `/ready`, `/metrics` |
| 15 | Incident Simulation & Resilience | `/compensate`, `simulateFailure`, `docs/ARCHITECTURE_AND_RUNBOOK.md` |
