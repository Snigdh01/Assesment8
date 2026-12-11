-- Migration 002: AI-Ready Data Model, Embeddings & Retrieval (Assessment 03 AI Extension)
-- Tenant- and role-aware chunk metadata, embedding version, source reference, access scope, retention, and pgvector

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS ai_document_chunks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  source_type VARCHAR(64) NOT NULL,
  source_id VARCHAR(128) NOT NULL,
  source_hash VARCHAR(64) NOT NULL,
  access_roles TEXT[] NOT NULL,
  department_scope VARCHAR(32) NOT NULL DEFAULT 'ALL',
  embedding_version VARCHAR(32) NOT NULL DEFAULT 'v1',
  content TEXT NOT NULL,
  embedding vector(64),
  retention_until TIMESTAMPTZ,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_request_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL,
  actor_id UUID,
  correlation_id VARCHAR(64) NOT NULL,
  prompt_version VARCHAR(32) NOT NULL,
  provider VARCHAR(64) NOT NULL,
  model VARCHAR(64) NOT NULL,
  latency_ms INT NOT NULL,
  tokens_used INT NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_checkpoints (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  run_id VARCHAR(64) UNIQUE NOT NULL,
  org_id UUID NOT NULL,
  actor_id UUID NOT NULL,
  current_state VARCHAR(64) NOT NULL,
  state_payload JSONB NOT NULL,
  requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by UUID,
  idempotency_key VARCHAR(128) UNIQUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_chunks_org_revoked ON ai_document_chunks(org_id, revoked);
