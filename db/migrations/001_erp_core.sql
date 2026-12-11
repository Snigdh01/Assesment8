-- Migration 001: EnterpriseX Core ERP Schema (Assessment 03 & 04)
-- Supports multi-tenant org/branch/dept/warehouse hierarchy, RBAC, COA, PO, GRN, Stock, SO, Invoices, Payments, Journals, Approvals, Audit

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code VARCHAR(32) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name VARCHAR(255) NOT NULL,
  role VARCHAR(64) NOT NULL CHECK (role IN (
    'procurement_officer','warehouse_operator','sales_user','finance_officer','department_manager','erp_admin'
  )),
  branch_code VARCHAR(32) NOT NULL DEFAULT 'HQ',
  department_code VARCHAR(32) NOT NULL DEFAULT 'OPS',
  warehouse_code VARCHAR(32) NOT NULL DEFAULT 'WH-01',
  approval_limit NUMERIC(14,2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chart_of_accounts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  code VARCHAR(32) NOT NULL,
  name VARCHAR(255) NOT NULL,
  account_type VARCHAR(32) NOT NULL CHECK (account_type IN ('ASSET','LIABILITY','EQUITY','REVENUE','EXPENSE')),
  balance NUMERIC(16,2) NOT NULL DEFAULT 0,
  UNIQUE(org_id, code)
);

CREATE TABLE IF NOT EXISTS financial_periods (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  period_code VARCHAR(16) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED')),
  UNIQUE(org_id, period_code)
);

CREATE TABLE IF NOT EXISTS journal_entries (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  period_id UUID NOT NULL REFERENCES financial_periods(id),
  reference_type VARCHAR(64) NOT NULL,
  reference_id VARCHAR(64) NOT NULL,
  description TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'POSTED' CHECK (status IN ('DRAFT','POSTED','REVERSED')),
  idempotency_key VARCHAR(128) UNIQUE,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS journal_lines (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  journal_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_code VARCHAR(32) NOT NULL,
  debit NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);

CREATE TABLE IF NOT EXISTS vendors (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  code VARCHAR(32) NOT NULL,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  tax_id VARCHAR(64),
  payment_terms_days INT NOT NULL DEFAULT 30,
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
  UNIQUE(org_id, code)
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  sku VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  warehouse_code VARCHAR(32) NOT NULL DEFAULT 'WH-01',
  qty_on_hand NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (qty_on_hand >= 0),
  unit_cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  reorder_level NUMERIC(14,2) NOT NULL DEFAULT 10,
  UNIQUE(org_id, sku, warehouse_code)
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  po_number VARCHAR(64) UNIQUE NOT NULL,
  vendor_id UUID NOT NULL REFERENCES vendors(id),
  warehouse_code VARCHAR(32) NOT NULL DEFAULT 'WH-01',
  total_amount NUMERIC(14,2) NOT NULL CHECK (total_amount > 0),
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (status IN (
    'DRAFT','PENDING_APPROVAL','APPROVED','RECEIVED','INVOICED','PAID','CANCELLED','COMPENSATED'
  )),
  idempotency_key VARCHAR(128) UNIQUE,
  created_by UUID REFERENCES users(id),
  approved_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS goods_receipts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  grn_number VARCHAR(64) UNIQUE NOT NULL,
  po_id UUID NOT NULL REFERENCES purchase_orders(id),
  warehouse_code VARCHAR(32) NOT NULL,
  received_by UUID REFERENCES users(id),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_ledger (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  item_id UUID NOT NULL REFERENCES inventory_items(id),
  movement_type VARCHAR(16) NOT NULL CHECK (movement_type IN ('RECEIPT','ISSUE','ADJUSTMENT','REVERSAL')),
  qty_delta NUMERIC(14,2) NOT NULL,
  unit_cost NUMERIC(14,2) NOT NULL,
  reference_id VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sales_orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  so_number VARCHAR(64) UNIQUE NOT NULL,
  customer_name VARCHAR(255) NOT NULL,
  total_amount NUMERIC(14,2) NOT NULL CHECK (total_amount > 0),
  status VARCHAR(32) NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('DRAFT','CONFIRMED','FULFILLED','INVOICED','PAID','CANCELLED')),
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  invoice_number VARCHAR(64) NOT NULL,
  invoice_type VARCHAR(16) NOT NULL CHECK (invoice_type IN ('AP','AR')),
  reference_id VARCHAR(64) NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'POSTED' CHECK (status IN ('DRAFT','MATCHED','POSTED','PAID','VOID')),
  idempotency_key VARCHAR(128) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(org_id, invoice_number)
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  payment_number VARCHAR(64) UNIQUE NOT NULL,
  invoice_id UUID NOT NULL REFERENCES invoices(id),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  method VARCHAR(32) NOT NULL DEFAULT 'BANK_TRANSFER',
  idempotency_key VARCHAR(128) UNIQUE,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  actor_id UUID REFERENCES users(id),
  actor_role VARCHAR(64) NOT NULL,
  action VARCHAR(128) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  correlation_id VARCHAR(64) NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_org_created ON audit_logs(org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_po_org_status ON purchase_orders(org_id, status);
CREATE INDEX IF NOT EXISTS idx_stock_item_created ON stock_ledger(item_id, created_at DESC);
