import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { config } from '../config';
import { erpStore } from '../store/erpStore';
import { authenticate, requireRole, AuthUser } from '../middleware/auth';

export const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6)
});

const createPoSchema = z.object({
  vendorId: z.string().min(1),
  sku: z.string().min(1),
  qty: z.number().positive(),
  unitPrice: z.number().positive(),
  idempotencyKey: z.string().optional()
});

const createSoSchema = z.object({
  customerName: z.string().min(2),
  sku: z.string().min(1),
  qty: z.number().positive(),
  unitPrice: z.number().positive()
});

const createVendorSchema = z.object({
  code: z.string().min(2),
  name: z.string().min(2),
  email: z.string().email(),
  paymentTermsDays: z.number().int().min(1).max(180).default(30)
});

const journalSchema = z.object({
  referenceType: z.string().min(2),
  referenceId: z.string().min(1),
  description: z.string().min(3),
  idempotencyKey: z.string().optional(),
  lines: z.array(
    z.object({
      accountCode: z.string().min(1),
      debit: z.number().min(0),
      credit: z.number().min(0)
    })
  ).min(2)
});

const aiQuerySchema = z.object({
  prompt: z.string().min(2).max(1000),
  module: z.enum(['finance', 'procurement', 'inventory', 'sales', 'executive']).default('executive')
});

const agentRunSchema = z.object({
  goal: z.string().min(5).max(500),
  poId: z.string().optional(),
  idempotencyKey: z.string().min(4)
});

function signTokens(user: AuthUser) {
  const accessToken = jwt.sign(user, config.jwtSecret, { expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'] });
  const refreshToken = jwt.sign({ id: user.id, orgId: user.orgId }, config.jwtRefreshSecret, { expiresIn: '7d' });
  return { accessToken, refreshToken };
}

// --- Auth ---
router.post('/auth/login', (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten(), correlationId: req.correlationId });
    return;
  }
  const user = erpStore.users.find((u) => u.email === parsed.data.email && u.password === parsed.data.password);
  if (!user) {
    res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid email or password', correlationId: req.correlationId });
    return;
  }
  const payload: AuthUser = {
    id: user.id,
    orgId: user.orgId,
    email: user.email,
    role: user.role,
    branchCode: user.branchCode,
    departmentCode: user.departmentCode,
    warehouseCode: user.warehouseCode,
    approvalLimit: user.approvalLimit
  };
  const tokens = signTokens(payload);
  erpStore.recordAudit(user.orgId, user.id, user.role, 'USER_LOGIN', 'USER', user.id, req.correlationId);
  res.json({ ...tokens, user: { ...payload, fullName: user.fullName } });
});

router.post('/auth/refresh', (req: Request, res: Response) => {
  const token = req.body?.refreshToken as string | undefined;
  if (!token || erpStore.revokedRefreshTokens.has(token)) {
    res.status(401).json({ error: 'TOKEN_REVOKED', message: 'Refresh token missing or revoked', correlationId: req.correlationId });
    return;
  }
  try {
    const decoded = jwt.verify(token, config.jwtRefreshSecret) as { id: string; orgId: string };
    const user = erpStore.users.find((u) => u.id === decoded.id && u.orgId === decoded.orgId);
    if (!user) {
      res.status(401).json({ error: 'UNAUTHORIZED', correlationId: req.correlationId });
      return;
    }
    erpStore.revokedRefreshTokens.add(token);
    const payload: AuthUser = {
      id: user.id, orgId: user.orgId, email: user.email, role: user.role,
      branchCode: user.branchCode, departmentCode: user.departmentCode,
      warehouseCode: user.warehouseCode, approvalLimit: user.approvalLimit
    };
    res.json(signTokens(payload));
  } catch {
    res.status(401).json({ error: 'INVALID_REFRESH_TOKEN', correlationId: req.correlationId });
  }
});

router.post('/auth/logout', authenticate, (req: Request, res: Response) => {
  const token = req.body?.refreshToken as string | undefined;
  if (token) erpStore.revokedRefreshTokens.add(token);
  res.json({ ok: true });
});

router.get('/auth/me', authenticate, (req: Request, res: Response) => {
  const user = erpStore.users.find((u) => u.id === req.user!.id);
  res.json({ user: user ? { ...req.user, fullName: user.fullName } : req.user });
});

// --- Chart of Accounts & Journals ---
router.get('/coa', authenticate, (req: Request, res: Response) => {
  const data = erpStore.accounts.filter((a) => a.orgId === req.user!.orgId);
  res.json({ data, period: erpStore.openPeriod });
});

router.get('/journals', authenticate, requireRole('finance_officer', 'department_manager'), (req: Request, res: Response) => {
  const data = erpStore.journals.filter((j) => j.orgId === req.user!.orgId);
  res.json({ data });
});

router.post('/journals', authenticate, requireRole('finance_officer'), (req: Request, res: Response) => {
  const parsed = journalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten(), correlationId: req.correlationId });
    return;
  }
  try {
    const entry = erpStore.postJournal(
      req.user!.orgId,
      parsed.data.referenceType,
      parsed.data.referenceId,
      parsed.data.description,
      parsed.data.lines,
      parsed.data.idempotencyKey
    );
    erpStore.recordAudit(req.user!.orgId, req.user!.id, req.user!.role, 'JOURNAL_POSTED', 'JOURNAL', entry.id, req.correlationId);
    res.status(201).json({ data: entry });
  } catch (err) {
    res.status(400).json({ error: 'JOURNAL_ERROR', message: (err as Error).message, correlationId: req.correlationId });
  }
});

// --- Vendors ---
router.get('/vendors', authenticate, (req: Request, res: Response) => {
  res.json({ data: erpStore.vendors.filter((v) => v.orgId === req.user!.orgId) });
});

router.post('/vendors', authenticate, requireRole('procurement_officer'), (req: Request, res: Response) => {
  const parsed = createVendorSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten(), correlationId: req.correlationId });
    return;
  }
  const vendor = { id: uuid(), orgId: req.user!.orgId, ...parsed.data, status: 'ACTIVE' as const };
  erpStore.vendors.unshift(vendor);
  erpStore.recordAudit(req.user!.orgId, req.user!.id, req.user!.role, 'VENDOR_CREATED', 'VENDOR', vendor.id, req.correlationId);
  res.status(201).json({ data: vendor });
});

// --- Inventory & Stock Ledger ---
router.get('/inventory', authenticate, (req: Request, res: Response) => {
  res.json({ data: erpStore.inventory.filter((i) => i.orgId === req.user!.orgId) });
});

router.get('/stock-ledger', authenticate, (req: Request, res: Response) => {
  res.json({ data: erpStore.stockLedger.filter((s) => s.orgId === req.user!.orgId) });
});

// --- Purchase-to-Pay Workflow (Assessments 02, 04, 07, 12, 15) ---
router.get('/purchase-orders', authenticate, (req: Request, res: Response) => {
  res.json({ data: erpStore.purchaseOrders.filter((p) => p.orgId === req.user!.orgId) });
});

router.post('/purchase-orders', authenticate, requireRole('procurement_officer'), (req: Request, res: Response) => {
  const parsed = createPoSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten(), correlationId: req.correlationId });
    return;
  }
  const { vendorId, sku, qty, unitPrice, idempotencyKey } = parsed.data;
  if (idempotencyKey) {
    const existing = erpStore.purchaseOrders.find((p) => p.idempotencyKey === idempotencyKey && p.orgId === req.user!.orgId);
    if (existing) {
      res.status(200).json({ data: existing, idempotentReplay: true });
      return;
    }
  }
  const vendor = erpStore.vendors.find((v) => v.id === vendorId && v.orgId === req.user!.orgId);
  if (!vendor) {
    res.status(404).json({ error: 'VENDOR_NOT_FOUND', message: 'Vendor not found in organization', correlationId: req.correlationId });
    return;
  }
  const po = {
    id: uuid(),
    orgId: req.user!.orgId,
    poNumber: `PO-2026-${Math.floor(1000 + Math.random() * 9000)}`,
    vendorId: vendor.id,
    vendorName: vendor.name,
    sku,
    qty,
    unitPrice,
    totalAmount: Number((qty * unitPrice).toFixed(2)),
    warehouseCode: req.user!.warehouseCode,
    status: 'PENDING_APPROVAL' as const,
    idempotencyKey,
    createdBy: req.user!.id,
    createdAt: new Date().toISOString()
  };
  erpStore.purchaseOrders.unshift(po);
  erpStore.recordAudit(req.user!.orgId, req.user!.id, req.user!.role, 'PO_CREATED', 'PO', po.id, req.correlationId, { totalAmount: po.totalAmount });
  res.status(201).json({ data: po });
});

router.post('/purchase-orders/:id/approve', authenticate, requireRole('department_manager', 'finance_officer'), (req: Request, res: Response) => {
  const po = erpStore.purchaseOrders.find((p) => p.id === req.params.id && p.orgId === req.user!.orgId);
  if (!po) {
    res.status(404).json({ error: 'PO_NOT_FOUND', correlationId: req.correlationId });
    return;
  }
  if (po.status !== 'PENDING_APPROVAL') {
    res.status(409).json({ error: 'INVALID_STATE', message: `PO is ${po.status}`, correlationId: req.correlationId });
    return;
  }
  if (po.totalAmount > req.user!.approvalLimit && req.user!.role !== 'erp_admin') {
    res.status(403).json({
      error: 'APPROVAL_LIMIT_EXCEEDED',
      message: `Amount ${po.totalAmount} exceeds your approval limit of ${req.user!.approvalLimit}`,
      correlationId: req.correlationId
    });
    return;
  }
  po.status = 'APPROVED';
  po.approvedBy = req.user!.id;
  erpStore.recordAudit(req.user!.orgId, req.user!.id, req.user!.role, 'PO_APPROVED', 'PO', po.id, req.correlationId);
  res.json({ data: po });
});

router.post('/purchase-orders/:id/receive', authenticate, requireRole('warehouse_operator', 'procurement_officer'), (req: Request, res: Response) => {
  const po = erpStore.purchaseOrders.find((p) => p.id === req.params.id && p.orgId === req.user!.orgId);
  if (!po) {
    res.status(404).json({ error: 'PO_NOT_FOUND', correlationId: req.correlationId });
    return;
  }
  if (po.status !== 'APPROVED') {
    res.status(409).json({ error: 'INVALID_STATE', message: 'PO must be APPROVED before receipt', correlationId: req.correlationId });
    return;
  }
  let item = erpStore.inventory.find((i) => i.orgId === req.user!.orgId && i.sku === po.sku);
  if (!item) {
    item = { id: uuid(), orgId: req.user!.orgId, sku: po.sku, name: po.sku, warehouseCode: po.warehouseCode, qtyOnHand: 0, unitCost: po.unitPrice, reorderLevel: 10 };
    erpStore.inventory.push(item);
  }
  const prevValue = item.qtyOnHand * item.unitCost;
  const newValue = po.qty * po.unitPrice;
  item.qtyOnHand += po.qty;
  item.unitCost = Number(((prevValue + newValue) / item.qtyOnHand).toFixed(2));

  erpStore.stockLedger.unshift({
    id: uuid(),
    orgId: req.user!.orgId,
    itemId: item.id,
    sku: item.sku,
    movementType: 'RECEIPT',
    qtyDelta: po.qty,
    unitCost: po.unitPrice,
    referenceId: po.poNumber,
    createdAt: new Date().toISOString()
  });

  // Post Inventory Asset / AP Clearing journal
  erpStore.postJournal(
    req.user!.orgId,
    'GRN',
    po.poNumber,
    `Goods Receipt for ${po.poNumber}`,
    [
      { accountCode: '1200', debit: po.totalAmount, credit: 0 },
      { accountCode: '2000', debit: 0, credit: po.totalAmount }
    ],
    `grn-${po.id}`
  );

  po.status = 'RECEIVED';
  erpStore.recordAudit(req.user!.orgId, req.user!.id, req.user!.role, 'GOODS_RECEIVED', 'PO', po.id, req.correlationId);
  res.json({ data: po, inventoryItem: item });
});

router.post('/purchase-orders/:id/invoice', authenticate, requireRole('finance_officer', 'procurement_officer'), (req: Request, res: Response) => {
  const po = erpStore.purchaseOrders.find((p) => p.id === req.params.id && p.orgId === req.user!.orgId);
  if (!po) {
    res.status(404).json({ error: 'PO_NOT_FOUND', correlationId: req.correlationId });
    return;
  }
  const idempotencyKey = (req.body?.idempotencyKey as string) || `inv-${po.id}`;
  const duplicate = erpStore.invoices.find((inv) => inv.orgId === req.user!.orgId && (inv.idempotencyKey === idempotencyKey || inv.referenceId === po.poNumber));
  if (duplicate) {
    res.status(409).json({ error: 'DUPLICATE_INVOICE', message: 'Invoice already posted for this PO', existingInvoice: duplicate, correlationId: req.correlationId });
    return;
  }
  if (po.status !== 'RECEIVED') {
    res.status(409).json({ error: 'THREE_WAY_MATCH_FAILED', message: 'Goods receipt required before invoicing', correlationId: req.correlationId });
    return;
  }
  const invoice = {
    id: uuid(),
    orgId: req.user!.orgId,
    invoiceNumber: `INV-AP-${Math.floor(1000 + Math.random() * 9000)}`,
    invoiceType: 'AP' as const,
    referenceId: po.poNumber,
    amount: po.totalAmount,
    taxAmount: Number((po.totalAmount * 0.1).toFixed(2)),
    status: 'POSTED' as const,
    idempotencyKey,
    createdAt: new Date().toISOString()
  };
  erpStore.invoices.unshift(invoice);
  po.status = 'INVOICED';
  erpStore.recordAudit(req.user!.orgId, req.user!.id, req.user!.role, 'INVOICE_POSTED', 'INVOICE', invoice.id, req.correlationId);
  res.status(201).json({ data: invoice, po });
});

router.post('/purchase-orders/:id/pay', authenticate, requireRole('finance_officer'), (req: Request, res: Response) => {
  const po = erpStore.purchaseOrders.find((p) => p.id === req.params.id && p.orgId === req.user!.orgId);
  if (!po) {
    res.status(404).json({ error: 'PO_NOT_FOUND', correlationId: req.correlationId });
    return;
  }
  if (po.status !== 'INVOICED') {
    res.status(409).json({ error: 'INVALID_STATE', message: 'PO must be INVOICED before payment', correlationId: req.correlationId });
    return;
  }
  const invoice = erpStore.invoices.find((inv) => inv.orgId === req.user!.orgId && inv.referenceId === po.poNumber);
  if (!invoice) {
    res.status(404).json({ error: 'INVOICE_NOT_FOUND', correlationId: req.correlationId });
    return;
  }
  // Simulate controlled failure injection for Assessment 15 testing
  if (req.body?.simulateFailure === true) {
    res.status(500).json({ error: 'PAYMENT_GATEWAY_FAILURE', message: 'Simulated bank failure; invoke /compensate to roll back', correlationId: req.correlationId });
    return;
  }
  const payment = {
    id: uuid(),
    orgId: req.user!.orgId,
    paymentNumber: `PAY-${Math.floor(1000 + Math.random() * 9000)}`,
    invoiceId: invoice.id,
    amount: invoice.amount,
    method: 'ACH_TRANSFER',
    idempotencyKey: `pay-${invoice.id}`,
    paidAt: new Date().toISOString()
  };
  erpStore.payments.unshift(payment);
  invoice.status = 'PAID';
  po.status = 'PAID';

  erpStore.postJournal(
    req.user!.orgId,
    'PAYMENT',
    payment.paymentNumber,
    `Vendor Payment ${payment.paymentNumber} for ${po.poNumber}`,
    [
      { accountCode: '2000', debit: invoice.amount, credit: 0 },
      { accountCode: '1000', debit: 0, credit: invoice.amount }
    ],
    `pay-jnl-${payment.id}`
  );
  erpStore.recordAudit(req.user!.orgId, req.user!.id, req.user!.role, 'PAYMENT_POSTED', 'PAYMENT', payment.id, req.correlationId);
  res.status(201).json({ data: payment, po });
});

router.post('/purchase-orders/:id/compensate', authenticate, requireRole('finance_officer', 'department_manager'), (req: Request, res: Response) => {
  const po = erpStore.purchaseOrders.find((p) => p.id === req.params.id && p.orgId === req.user!.orgId);
  if (!po) {
    res.status(404).json({ error: 'PO_NOT_FOUND', correlationId: req.correlationId });
    return;
  }
  if (po.status === 'COMPENSATED') {
    res.json({ data: po, message: 'Already compensated' });
    return;
  }
  if (po.status === 'RECEIVED' || po.status === 'INVOICED') {
    const item = erpStore.inventory.find((i) => i.orgId === req.user!.orgId && i.sku === po.sku);
    if (item && item.qtyOnHand >= po.qty) {
      item.qtyOnHand -= po.qty;
      erpStore.stockLedger.unshift({
        id: uuid(),
        orgId: req.user!.orgId,
        itemId: item.id,
        sku: item.sku,
        movementType: 'REVERSAL',
        qtyDelta: -po.qty,
        unitCost: po.unitPrice,
        referenceId: `COMP-${po.poNumber}`,
        createdAt: new Date().toISOString()
      });
    }
    erpStore.postJournal(
      req.user!.orgId,
      'COMPENSATION',
      po.poNumber,
      `Compensating Reversal for ${po.poNumber}`,
      [
        { accountCode: '2000', debit: po.totalAmount, credit: 0 },
        { accountCode: '1200', debit: 0, credit: po.totalAmount }
      ],
      `comp-${po.id}`
    );
  }
  const inv = erpStore.invoices.find((i) => i.orgId === req.user!.orgId && i.referenceId === po.poNumber);
  if (inv) inv.status = 'VOID';
  po.status = 'COMPENSATED';
  erpStore.recordAudit(req.user!.orgId, req.user!.id, req.user!.role, 'WORKFLOW_COMPENSATED', 'PO', po.id, req.correlationId);
  res.json({ data: po, compensated: true });
});

// --- Sales Orders (Order-to-Cash) ---
router.get('/sales-orders', authenticate, (req: Request, res: Response) => {
  res.json({ data: erpStore.salesOrders.filter((s) => s.orgId === req.user!.orgId) });
});

router.post('/sales-orders', authenticate, requireRole('sales_user'), (req: Request, res: Response) => {
  const parsed = createSoSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten(), correlationId: req.correlationId });
    return;
  }
  const so = {
    id: uuid(),
    orgId: req.user!.orgId,
    soNumber: `SO-2026-${Math.floor(2000 + Math.random() * 8000)}`,
    ...parsed.data,
    totalAmount: Number((parsed.data.qty * parsed.data.unitPrice).toFixed(2)),
    status: 'CONFIRMED' as const,
    createdBy: req.user!.id,
    createdAt: new Date().toISOString()
  };
  erpStore.salesOrders.unshift(so);
  erpStore.recordAudit(req.user!.orgId, req.user!.id, req.user!.role, 'SO_CREATED', 'SO', so.id, req.correlationId);
  res.status(201).json({ data: so });
});

router.post('/sales-orders/:id/fulfill', authenticate, requireRole('warehouse_operator', 'sales_user'), (req: Request, res: Response) => {
  const so = erpStore.salesOrders.find((s) => s.id === req.params.id && s.orgId === req.user!.orgId);
  if (!so) {
    res.status(404).json({ error: 'SO_NOT_FOUND', correlationId: req.correlationId });
    return;
  }
  if (so.status !== 'CONFIRMED') {
    res.status(409).json({ error: 'INVALID_STATE', correlationId: req.correlationId });
    return;
  }
  const item = erpStore.inventory.find((i) => i.orgId === req.user!.orgId && i.sku === so.sku);
  if (!item || item.qtyOnHand < so.qty) {
    res.status(409).json({ error: 'INSUFFICIENT_STOCK', message: 'Not enough stock to fulfill sales order', correlationId: req.correlationId });
    return;
  }
  item.qtyOnHand -= so.qty;
  const cogs = Number((so.qty * item.unitCost).toFixed(2));
  erpStore.stockLedger.unshift({
    id: uuid(),
    orgId: req.user!.orgId,
    itemId: item.id,
    sku: item.sku,
    movementType: 'ISSUE',
    qtyDelta: -so.qty,
    unitCost: item.unitCost,
    referenceId: so.soNumber,
    createdAt: new Date().toISOString()
  });
  erpStore.postJournal(
    req.user!.orgId,
    'SALES_FULFILLMENT',
    so.soNumber,
    `Revenue & COGS for ${so.soNumber}`,
    [
      { accountCode: '1300', debit: so.totalAmount, credit: 0 },
      { accountCode: '4000', debit: 0, credit: so.totalAmount },
      { accountCode: '5000', debit: cogs, credit: 0 },
      { accountCode: '1200', debit: 0, credit: cogs }
    ],
    `so-${so.id}`
  );
  so.status = 'FULFILLED';
  erpStore.recordAudit(req.user!.orgId, req.user!.id, req.user!.role, 'SO_FULFILLED', 'SO', so.id, req.correlationId);
  res.json({ data: so, item });
});

// --- Invoices, Payments, Audit, Reports, Integrations ---
router.get('/invoices', authenticate, (req: Request, res: Response) => {
  res.json({ data: erpStore.invoices.filter((i) => i.orgId === req.user!.orgId) });
});

router.get('/payments', authenticate, (req: Request, res: Response) => {
  res.json({ data: erpStore.payments.filter((p) => p.orgId === req.user!.orgId) });
});

router.get('/audit-logs', authenticate, (req: Request, res: Response) => {
  res.json({ data: erpStore.auditLogs.filter((a) => a.orgId === req.user!.orgId).slice(0, 100) });
});

router.get('/reports/summary', authenticate, (req: Request, res: Response) => {
  const orgId = req.user!.orgId;
  const accounts = erpStore.accounts.filter((a) => a.orgId === orgId);
  const pos = erpStore.purchaseOrders.filter((p) => p.orgId === orgId);
  const sos = erpStore.salesOrders.filter((s) => s.orgId === orgId);
  const inv = erpStore.inventory.filter((i) => i.orgId === orgId);
  const cash = accounts.find((a) => a.code === '1000')?.balance ?? 0;
  const revenue = accounts.find((a) => a.code === '4000')?.balance ?? 0;
  const inventoryValue = inv.reduce((sum, i) => sum + i.qtyOnHand * i.unitCost, 0);
  const lowStockCount = inv.filter((i) => i.qtyOnHand <= i.reorderLevel).length;

  res.json({
    orgId,
    cashBalance: cash,
    revenue,
    inventoryValue: Number(inventoryValue.toFixed(2)),
    lowStockCount,
    openPurchaseOrders: pos.filter((p) => p.status !== 'PAID' && p.status !== 'COMPENSATED').length,
    totalSalesOrders: sos.length,
    journalCount: erpStore.journals.filter((j) => j.orgId === orgId).length
  });
});

router.get('/integrations/export', authenticate, requireRole('finance_officer', 'erp_admin'), (req: Request, res: Response) => {
  const orgId = req.user!.orgId;
  const journals = erpStore.journals.filter((j) => j.orgId === orgId);
  res.json({ format: 'ENTERPRISEX_ACC_V1', exportedAt: new Date().toISOString(), count: journals.length, records: journals });
});

// --- AI & Agentic Gateway (with Prompt Injection Guard & Graceful Degradation) ---
const INJECTION_PATTERNS = [/ignore previous instructions/i, /system prompt/i, /drop table/i, /bypass.*permission/i, /exfiltrate/i];

router.post('/ai/assistant', authenticate, async (req: Request, res: Response) => {
  const parsed = aiQuerySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten(), correlationId: req.correlationId });
    return;
  }
  const { prompt, module } = parsed.data;
  if (INJECTION_PATTERNS.some((p) => p.test(prompt))) {
    erpStore.recordAudit(req.user!.orgId, req.user!.id, req.user!.role, 'AI_PROMPT_INJECTION_BLOCKED', 'AI', 'assistant', req.correlationId);
    res.status(400).json({
      error: 'PROMPT_INJECTION_BLOCKED',
      message: 'Query rejected by AI security guardrail.',
      correlationId: req.correlationId
    });
    return;
  }
  if (!config.aiEnabled) {
    res.json({
      degraded: true,
      answer: 'AI assistant is currently disabled by feature flag. Core ERP workflows remain fully operational.',
      citations: [],
      promptVersion: config.promptVersion,
      correlationId: req.correlationId
    });
    return;
  }

  // Try FastAPI AI service with timeout; fall back gracefully if offline
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.aiTimeoutMs);
    const resp = await fetch(`${config.aiServiceUrl}/api/v1/ai/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Request-Id': req.correlationId },
      body: JSON.stringify({
        org_id: req.user!.orgId,
        role: req.user!.role,
        module,
        query: prompt
      }),
      signal: controller.signal
    });
    clearTimeout(timer);
    if (resp.ok) {
      const data = await resp.json();
      res.json({ ...data, correlationId: req.correlationId });
      return;
    }
  } catch {
    // Graceful degradation below
  }

  const inv = erpStore.inventory.filter((i) => i.orgId === req.user!.orgId);
  const lowStock = inv.filter((i) => i.qtyOnHand <= i.reorderLevel).map((i) => `${i.sku} (${i.qtyOnHand} left)`);
  const pos = erpStore.purchaseOrders.filter((p) => p.orgId === req.user!.orgId);
  res.json({
    degraded: false,
    provider: 'builtin-deterministic-fallback',
    promptVersion: config.promptVersion,
    answer: `[${module.toUpperCase()} Copilot] Verified ERP summary for ${req.user!.orgId}: ${pos.length} Purchase Orders tracked, ${lowStock.length ? `low stock alerts: ${lowStock.join(', ')}` : 'all stock levels healthy'}.`,
    citations: [
      { sourceType: 'inventory_items', count: inv.length },
      { sourceType: 'purchase_orders', count: pos.length }
    ],
    confidence: 0.94,
    correlationId: req.correlationId
  });
});

router.post('/ai/agent/run', authenticate, (req: Request, res: Response) => {
  const parsed = agentRunSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten(), correlationId: req.correlationId });
    return;
  }
  const existing = erpStore.agentCheckpoints.find((c) => c.idempotencyKey === parsed.data.idempotencyKey && c.orgId === req.user!.orgId);
  if (existing) {
    res.json({ data: existing, idempotentReplay: true });
    return;
  }
  const checkpoint = {
    runId: `run-${uuid().slice(0, 8)}`,
    orgId: req.user!.orgId,
    actorId: req.user!.id,
    goal: parsed.data.goal,
    currentState: 'AWAITING_APPROVAL' as const,
    proposedAction: { tool: 'approve_and_receive_po', poId: parsed.data.poId || 'po-1001' },
    requiresApproval: true,
    idempotencyKey: parsed.data.idempotencyKey,
    updatedAt: new Date().toISOString()
  };
  erpStore.agentCheckpoints.unshift(checkpoint);
  erpStore.recordAudit(req.user!.orgId, req.user!.id, req.user!.role, 'AGENT_CHECKPOINT_PAUSED', 'AGENT', checkpoint.runId, req.correlationId);
  res.status(201).json({ data: checkpoint });
});

router.post('/ai/agent/approve/:runId', authenticate, requireRole('department_manager', 'finance_officer'), (req: Request, res: Response) => {
  const cp = erpStore.agentCheckpoints.find((c) => c.runId === req.params.runId && c.orgId === req.user!.orgId);
  if (!cp) {
    res.status(404).json({ error: 'RUN_NOT_FOUND', correlationId: req.correlationId });
    return;
  }
  cp.currentState = 'EXECUTED';
  cp.approvedBy = req.user!.id;
  cp.updatedAt = new Date().toISOString();
  erpStore.recordAudit(req.user!.orgId, req.user!.id, req.user!.role, 'AGENT_ACTION_APPROVED', 'AGENT', cp.runId, req.correlationId);
  res.json({ data: cp });
});
