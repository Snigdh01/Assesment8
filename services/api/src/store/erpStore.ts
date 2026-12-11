import { v4 as uuid } from 'uuid';

export type Role =
  | 'procurement_officer'
  | 'warehouse_operator'
  | 'sales_user'
  | 'finance_officer'
  | 'department_manager'
  | 'erp_admin';

export interface User {
  id: string;
  orgId: string;
  email: string;
  password: string; // synthetic demo credential hash/plain for dev tests
  fullName: string;
  role: Role;
  branchCode: string;
  departmentCode: string;
  warehouseCode: string;
  approvalLimit: number;
}

export interface Account {
  id: string;
  orgId: string;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  balance: number;
}

export interface JournalLine {
  accountCode: string;
  debit: number;
  credit: number;
}

export interface JournalEntry {
  id: string;
  orgId: string;
  periodCode: string;
  referenceType: string;
  referenceId: string;
  description: string;
  status: 'POSTED' | 'REVERSED';
  lines: JournalLine[];
  idempotencyKey?: string;
  createdAt: string;
}

export interface Vendor {
  id: string;
  orgId: string;
  code: string;
  name: string;
  email: string;
  paymentTermsDays: number;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface InventoryItem {
  id: string;
  orgId: string;
  sku: string;
  name: string;
  warehouseCode: string;
  qtyOnHand: number;
  unitCost: number;
  reorderLevel: number;
}

export interface StockMovement {
  id: string;
  orgId: string;
  itemId: string;
  sku: string;
  movementType: 'RECEIPT' | 'ISSUE' | 'ADJUSTMENT' | 'REVERSAL';
  qtyDelta: number;
  unitCost: number;
  referenceId: string;
  createdAt: string;
}

export interface PurchaseOrder {
  id: string;
  orgId: string;
  poNumber: string;
  vendorId: string;
  vendorName: string;
  sku: string;
  qty: number;
  unitPrice: number;
  totalAmount: number;
  warehouseCode: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'RECEIVED' | 'INVOICED' | 'PAID' | 'COMPENSATED';
  idempotencyKey?: string;
  createdBy: string;
  approvedBy?: string;
  createdAt: string;
}

export interface SalesOrder {
  id: string;
  orgId: string;
  soNumber: string;
  customerName: string;
  sku: string;
  qty: number;
  unitPrice: number;
  totalAmount: number;
  status: 'CONFIRMED' | 'FULFILLED' | 'PAID';
  createdBy: string;
  createdAt: string;
}

export interface Invoice {
  id: string;
  orgId: string;
  invoiceNumber: string;
  invoiceType: 'AP' | 'AR';
  referenceId: string;
  amount: number;
  taxAmount: number;
  status: 'POSTED' | 'PAID' | 'VOID';
  idempotencyKey?: string;
  createdAt: string;
}

export interface Payment {
  id: string;
  orgId: string;
  paymentNumber: string;
  invoiceId: string;
  amount: number;
  method: string;
  idempotencyKey?: string;
  paidAt: string;
}

export interface AuditLog {
  id: string;
  orgId: string;
  actorId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  correlationId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AgentCheckpoint {
  runId: string;
  orgId: string;
  actorId: string;
  goal: string;
  currentState: 'PLANNING' | 'AWAITING_APPROVAL' | 'EXECUTED' | 'FAILED';
  proposedAction: Record<string, unknown>;
  requiresApproval: boolean;
  approvedBy?: string;
  idempotencyKey: string;
  updatedAt: string;
}

class ErpStore {
  users: User[] = [];
  revokedRefreshTokens = new Set<string>();
  accounts: Account[] = [];
  journals: JournalEntry[] = [];
  vendors: Vendor[] = [];
  inventory: InventoryItem[] = [];
  stockLedger: StockMovement[] = [];
  purchaseOrders: PurchaseOrder[] = [];
  salesOrders: SalesOrder[] = [];
  invoices: Invoice[] = [];
  payments: Payment[] = [];
  auditLogs: AuditLog[] = [];
  agentCheckpoints: AgentCheckpoint[] = [];
  idempotencyKeys = new Set<string>();
  openPeriod = '2026-Q4';

  constructor() {
    this.seed();
  }

  seed(): void {
    this.users = [
      { id: 'u-admin', orgId: 'org-alpha', email: 'admin@enterprisex.demo', password: 'Password123!', fullName: 'Aria Vance', role: 'erp_admin', branchCode: 'HQ', departmentCode: 'IT', warehouseCode: 'WH-01', approvalLimit: 1000000 },
      { id: 'u-proc', orgId: 'org-alpha', email: 'procurement@enterprisex.demo', password: 'Password123!', fullName: 'Marcus Chen', role: 'procurement_officer', branchCode: 'HQ', departmentCode: 'PROC', warehouseCode: 'WH-01', approvalLimit: 5000 },
      { id: 'u-wh', orgId: 'org-alpha', email: 'warehouse@enterprisex.demo', password: 'Password123!', fullName: 'Elena Rostova', role: 'warehouse_operator', branchCode: 'HQ', departmentCode: 'LOG', warehouseCode: 'WH-01', approvalLimit: 0 },
      { id: 'u-sales', orgId: 'org-alpha', email: 'sales@enterprisex.demo', password: 'Password123!', fullName: 'Liam OConnor', role: 'sales_user', branchCode: 'HQ', departmentCode: 'SLS', warehouseCode: 'WH-01', approvalLimit: 2500 },
      { id: 'u-fin', orgId: 'org-alpha', email: 'finance@enterprisex.demo', password: 'Password123!', fullName: 'Priya Nair', role: 'finance_officer', branchCode: 'HQ', departmentCode: 'FIN', warehouseCode: 'WH-01', approvalLimit: 50000 },
      { id: 'u-mgr', orgId: 'org-alpha', email: 'manager@enterprisex.demo', password: 'Password123!', fullName: 'David Kim', role: 'department_manager', branchCode: 'HQ', departmentCode: 'OPS', warehouseCode: 'WH-01', approvalLimit: 25000 },
      { id: 'u-beta', orgId: 'org-beta', email: 'beta@enterprisex.demo', password: 'Password123!', fullName: 'Beta Admin', role: 'erp_admin', branchCode: 'WEST', departmentCode: 'OPS', warehouseCode: 'WH-99', approvalLimit: 100000 }
    ];

    this.accounts = [
      { id: 'a-1000', orgId: 'org-alpha', code: '1000', name: 'Cash & Bank', type: 'ASSET', balance: 250000 },
      { id: 'a-1200', orgId: 'org-alpha', code: '1200', name: 'Inventory Asset', type: 'ASSET', balance: 84000 },
      { id: 'a-1300', orgId: 'org-alpha', code: '1300', name: 'Accounts Receivable', type: 'ASSET', balance: 32000 },
      { id: 'a-2000', orgId: 'org-alpha', code: '2000', name: 'Accounts Payable', type: 'LIABILITY', balance: 18500 },
      { id: 'a-4000', orgId: 'org-alpha', code: '4000', name: 'Sales Revenue', type: 'REVENUE', balance: 145000 },
      { id: 'a-5000', orgId: 'org-alpha', code: '5000', name: 'Cost of Goods Sold', type: 'EXPENSE', balance: 62000 },
      { id: 'a-b1', orgId: 'org-beta', code: '1000', name: 'Beta Cash', type: 'ASSET', balance: 99000 }
    ];

    this.vendors = [
      { id: 'v-1', orgId: 'org-alpha', code: 'VND-001', name: 'Apex Industrial Supply', email: 'orders@apex.example.com', paymentTermsDays: 30, status: 'ACTIVE' },
      { id: 'v-2', orgId: 'org-alpha', code: 'VND-002', name: 'Nova Silicon Components', email: 'billing@novasilicon.example.com', paymentTermsDays: 45, status: 'ACTIVE' },
      { id: 'v-b1', orgId: 'org-beta', code: 'VND-900', name: 'Beta Private Vendor', email: 'beta@vendor.example.com', paymentTermsDays: 15, status: 'ACTIVE' }
    ];

    this.inventory = [
      { id: 'i-1', orgId: 'org-alpha', sku: 'SKU-CTRL-01', name: 'PLC Industrial Controller', warehouseCode: 'WH-01', qtyOnHand: 45, unitCost: 320, reorderLevel: 15 },
      { id: 'i-2', orgId: 'org-alpha', sku: 'SKU-SENS-09', name: 'Thermal Array Sensor', warehouseCode: 'WH-01', qtyOnHand: 120, unitCost: 85, reorderLevel: 30 },
      { id: 'i-3', orgId: 'org-alpha', sku: 'SKU-VALV-04', name: 'Servo Flow Valve', warehouseCode: 'WH-01', qtyOnHand: 8, unitCost: 210, reorderLevel: 12 }
    ];

    this.purchaseOrders = [
      {
        id: 'po-1001',
        orgId: 'org-alpha',
        poNumber: 'PO-2026-1001',
        vendorId: 'v-1',
        vendorName: 'Apex Industrial Supply',
        sku: 'SKU-VALV-04',
        qty: 20,
        unitPrice: 210,
        totalAmount: 4200,
        warehouseCode: 'WH-01',
        status: 'PENDING_APPROVAL',
        createdBy: 'u-proc',
        createdAt: new Date().toISOString()
      }
    ];

    this.salesOrders = [
      {
        id: 'so-2001',
        orgId: 'org-alpha',
        soNumber: 'SO-2026-2001',
        customerName: 'Meridian Robotics Inc.',
        sku: 'SKU-CTRL-01',
        qty: 5,
        unitPrice: 540,
        totalAmount: 2700,
        status: 'CONFIRMED',
        createdBy: 'u-sales',
        createdAt: new Date().toISOString()
      }
    ];
  }

  postJournal(
    orgId: string,
    referenceType: string,
    referenceId: string,
    description: string,
    lines: JournalLine[],
    idempotencyKey?: string
  ): JournalEntry {
    if (idempotencyKey && this.idempotencyKeys.has(`jnl:${idempotencyKey}`)) {
      const existing = this.journals.find((j) => j.idempotencyKey === idempotencyKey && j.orgId === orgId);
      if (existing) return existing;
    }

    const totalDebit = lines.reduce((sum, l) => sum + l.debit, 0);
    const totalCredit = lines.reduce((sum, l) => sum + l.credit, 0);
    if (Math.abs(totalDebit - totalCredit) > 0.001 || totalDebit <= 0) {
      throw new Error('JOURNAL_IMBALANCE: Total debits must equal total credits and be positive');
    }

    for (const line of lines) {
      const acc = this.accounts.find((a) => a.orgId === orgId && a.code === line.accountCode);
      if (!acc) throw new Error(`INVALID_ACCOUNT: Account ${line.accountCode} not found`);
      if (acc.type === 'ASSET' || acc.type === 'EXPENSE') {
        acc.balance += line.debit - line.credit;
      } else {
        acc.balance += line.credit - line.debit;
      }
    }

    const entry: JournalEntry = {
      id: uuid(),
      orgId,
      periodCode: this.openPeriod,
      referenceType,
      referenceId,
      description,
      status: 'POSTED',
      lines,
      idempotencyKey,
      createdAt: new Date().toISOString()
    };

    if (idempotencyKey) this.idempotencyKeys.add(`jnl:${idempotencyKey}`);
    this.journals.unshift(entry);
    return entry;
  }

  recordAudit(
    orgId: string,
    actorId: string,
    actorRole: string,
    action: string,
    entityType: string,
    entityId: string,
    correlationId: string,
    details: Record<string, unknown> = {}
  ): void {
    this.auditLogs.unshift({
      id: uuid(),
      orgId,
      actorId,
      actorRole,
      action,
      entityType,
      entityId,
      correlationId,
      details,
      createdAt: new Date().toISOString()
    });
  }
}

export const erpStore = new ErpStore();
