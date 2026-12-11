'use client';

import React, { useEffect, useState } from 'react';
import { z } from 'zod';
import {
  Activity, AlertTriangle, ArrowUpRight, Bot, Boxes, CheckCircle2,
  CreditCard, FileText, Layers, Lock, RefreshCw, Send, ShieldCheck,
  ShoppingCart, Sparkles, TrendingUp, Users, XCircle
} from 'lucide-react';
import { apiFetch } from '@/lib/api';

type ModuleTab = 'overview' | 'procurement' | 'inventory' | 'sales' | 'finance' | 'audit';

const DEMO_ACCOUNTS = [
  { label: 'ERP Admin', email: 'admin@enterprisex.demo' },
  { label: 'Procurement Officer', email: 'procurement@enterprisex.demo' },
  { label: 'Department Manager', email: 'manager@enterprisex.demo' },
  { label: 'Warehouse Operator', email: 'warehouse@enterprisex.demo' },
  { label: 'Finance Officer', email: 'finance@enterprisex.demo' },
  { label: 'Sales User', email: 'sales@enterprisex.demo' }
];

const poFormSchema = z.object({
  vendorId: z.string().min(1),
  sku: z.string().min(2),
  qty: z.number().positive(),
  unitPrice: z.number().positive()
});

export default function EnterpriseXPage() {
  const [token, setToken] = useState<string>('');
  const [user, setUser] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<ModuleTab>('overview');
  const [summary, setSummary] = useState<any>(null);
  const [pos, setPos] = useState<any[]>([]);
  const [sos, setSos] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [loading, setLoading] = useState(false);

  // PO Creation Form
  const [poVendor, setPoVendor] = useState('v-1');
  const [poSku, setPoSku] = useState('SKU-VALV-04');
  const [poQty, setPoQty] = useState('15');
  const [poPrice, setPoPrice] = useState('210');

  // AI Copilot State
  const [aiOpen, setAiOpen] = useState(true);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiMessages, setAiMessages] = useState<Array<{ role: 'user' | 'ai'; text: string; citations?: any[]; feedback?: string }>>([
    { role: 'ai', text: 'EnterpriseX AI Copilot ready. Ask about low stock, open POs, or launch a guarded replenishment agent.' }
  ]);
  const [aiBusy, setAiBusy] = useState(false);
  const [agentRun, setAgentRun] = useState<any>(null);

  const notify = (type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4000);
  };

  async function loginAs(email: string) {
    setLoading(true);
    try {
      const res = await apiFetch('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password: 'Password123!' })
      });
      setToken(res.accessToken);
      setUser(res.user);
      notify('ok', `Signed in as ${res.user.fullName} (${res.user.role})`);
    } catch (e: any) {
      notify('err', e.message);
    } finally {
      setLoading(false);
    }
  }

  async function refreshAll(authToken = token) {
    if (!authToken) return;
    try {
      const [sum, poRes, soRes, invRes, coaRes, vndRes, audRes] = await Promise.all([
        apiFetch('/api/v1/reports/summary', {}, authToken),
        apiFetch('/api/v1/purchase-orders', {}, authToken),
        apiFetch('/api/v1/sales-orders', {}, authToken),
        apiFetch('/api/v1/inventory', {}, authToken),
        apiFetch('/api/v1/coa', {}, authToken),
        apiFetch('/api/v1/vendors', {}, authToken),
        apiFetch('/api/v1/audit-logs', {}, authToken)
      ]);
      setSummary(sum);
      setPos(poRes.data);
      setSos(soRes.data);
      setInventory(invRes.data);
      setAccounts(coaRes.data);
      setVendors(vndRes.data);
      setAuditLogs(audRes.data);
    } catch (e: any) {
      notify('err', e.message);
    }
  }

  useEffect(() => {
    loginAs('admin@enterprisex.demo');
  }, []);

  useEffect(() => {
    if (token) refreshAll(token);
  }, [token]);

  async function handleCreatePo(e: React.FormEvent) {
    e.preventDefault();
    const parsed = poFormSchema.safeParse({
      vendorId: poVendor,
      sku: poSku,
      qty: Number(poQty),
      unitPrice: Number(poPrice)
    });
    if (!parsed.success) {
      notify('err', 'Please enter valid positive quantity and price');
      return;
    }
    try {
      await apiFetch('/api/v1/purchase-orders', { method: 'POST', body: JSON.stringify(parsed.data) }, token);
      notify('ok', 'Purchase Order created');
      refreshAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  }

  async function runPoAction(id: string, action: 'approve' | 'receive' | 'invoice' | 'pay' | 'compensate') {
    try {
      await apiFetch(`/api/v1/purchase-orders/${id}/${action}`, { method: 'POST', body: JSON.stringify({}) }, token);
      notify('ok', `PO ${action.toUpperCase()} completed`);
      refreshAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  }

  async function fulfillSalesOrder(id: string) {
    try {
      await apiFetch(`/api/v1/sales-orders/${id}/fulfill`, { method: 'POST', body: JSON.stringify({}) }, token);
      notify('ok', 'Sales Order fulfilled & GL posted');
      refreshAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  }

  async function askCopilot(e: React.FormEvent) {
    e.preventDefault();
    if (!aiPrompt.trim() || !token) return;
    const q = aiPrompt.trim();
    setAiPrompt('');
    setAiMessages((prev) => [...prev, { role: 'user', text: q }]);
    setAiBusy(true);
    try {
      const res = await apiFetch('/api/v1/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ prompt: q, module: activeTab === 'audit' ? 'executive' : activeTab })
      }, token);
      setAiMessages((prev) => [...prev, { role: 'ai', text: res.answer, citations: res.citations }]);
    } catch (err: any) {
      setAiMessages((prev) => [...prev, { role: 'ai', text: `Blocked / Error: ${err.message}` }]);
    } finally {
      setAiBusy(false);
    }
  }

  async function launchAgent() {
    try {
      const res = await apiFetch('/api/v1/ai/agent/run', {
        method: 'POST',
        body: JSON.stringify({
          goal: 'Replenish low-stock SKU-VALV-04 safely',
          poId: pos[0]?.id || 'po-1001',
          idempotencyKey: `ui-agent-${Date.now()}`
        })
      }, token);
      setAgentRun(res.data);
      notify('ok', 'Agent paused at Human-in-the-Loop checkpoint');
    } catch (err: any) {
      notify('err', err.message);
    }
  }

  async function approveAgent() {
    if (!agentRun) return;
    try {
      const res = await apiFetch(`/api/v1/ai/agent/approve/${agentRun.runId}`, { method: 'POST' }, token);
      setAgentRun(res.data);
      notify('ok', 'Agent action approved & executed');
      refreshAll();
    } catch (err: any) {
      notify('err', err.message);
    }
  }

  const navItems: Array<{ id: ModuleTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Executive Pulse', icon: <Activity className="w-4 h-4" /> },
    { id: 'procurement', label: 'Procurement & P2P', icon: <ShoppingCart className="w-4 h-4" /> },
    { id: 'inventory', label: 'Inventory & Ledger', icon: <Boxes className="w-4 h-4" /> },
    { id: 'sales', label: 'Sales & O2C', icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'finance', label: 'Finance & COA', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'audit', label: 'Audit & Security', icon: <ShieldCheck className="w-4 h-4" /> }
  ];

  return (
    <div className="relative min-h-screen overflow-hidden">
      {/* Animated Aurora Background */}
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div className="absolute -top-40 -left-40 h-96 w-96 rounded-full bg-indigo-600/20 blur-3xl animate-float-slow" />
        <div className="absolute top-1/3 -right-32 h-96 w-96 rounded-full bg-cyan-500/15 blur-3xl animate-float-slow" />
        <div className="absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-emerald-500/10 blur-3xl" />
      </div>

      {/* Toast Notification */}
      {toast && (
        <div className={`fixed top-5 right-5 z-50 flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-2xl border backdrop-blur-xl transition-all ${
          toast.type === 'ok' ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-200' : 'bg-rose-950/80 border-rose-500/40 text-rose-200'
        }`}>
          {toast.type === 'ok' ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <XCircle className="w-4 h-4 text-rose-400" />}
          {toast.msg}
        </div>
      )}

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#060913]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 shadow-lg shadow-indigo-500/30">
              <Layers className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold tracking-tight text-white">EnterpriseX</span>
                <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-300 border border-indigo-500/30">
                  ERP v1.0
                </span>
              </div>
              <p className="text-xs text-slate-400">Integrated Finance • Procurement • Inventory • Sales</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-1.5 border border-white/10">
              <Users className="w-3.5 h-3.5 text-cyan-400" />
              <select
                aria-label="Switch Demo Role"
                className="bg-transparent text-xs font-medium text-slate-200 outline-none cursor-pointer"
                value={user?.email || 'admin@enterprisex.demo'}
                onChange={(e) => loginAs(e.target.value)}
              >
                {DEMO_ACCOUNTS.map((acc) => (
                  <option key={acc.email} value={acc.email} className="bg-slate-900 text-slate-100">
                    {acc.label}
                  </option>
                ))}
              </select>
            </div>
            {user && (
              <div className="hidden md:flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-1.5 border border-emerald-500/20 text-xs text-emerald-300">
                <Lock className="w-3.5 h-3.5" />
                <span>Limit: ${Number(user.approvalLimit).toLocaleString()}</span>
              </div>
            )}
            <button
              onClick={() => setAiOpen(!aiOpen)}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 hover:brightness-110 transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI Copilot
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-12">
        {/* Sidebar */}
        <aside className="lg:col-span-2 space-y-1.5">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                  active
                    ? 'bg-gradient-to-r from-indigo-600/90 to-violet-600/80 text-white shadow-lg shadow-indigo-500/20'
                    : 'text-slate-400 hover:bg-white/5 hover:text-slate-100'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            );
          })}

          <div className="mt-6 glass-panel rounded-2xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              System Healthy
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Tenant: <span className="text-slate-200 font-mono">{user?.orgId || 'org-alpha'}</span><br />
              Warehouse: <span className="text-slate-200 font-mono">{user?.warehouseCode || 'WH-01'}</span>
            </p>
            <button onClick={() => refreshAll()} className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/5 py-1.5 text-xs text-slate-300 hover:bg-white/10 transition">
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Sync Data
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className={`${aiOpen ? 'lg:col-span-7' : 'lg:col-span-10'} space-y-6`}>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              { label: 'Cash Balance', val: `$${(summary?.cashBalance ?? 250000).toLocaleString()}`, accent: 'from-emerald-400 to-teal-400' },
              { label: 'Sales Revenue', val: `$${(summary?.revenue ?? 145000).toLocaleString()}`, accent: 'from-indigo-400 to-cyan-400' },
              { label: 'Inventory Value', val: `$${(summary?.inventoryValue ?? 26280).toLocaleString()}`, accent: 'from-violet-400 to-fuchsia-400' },
              { label: 'Low Stock Alerts', val: `${summary?.lowStockCount ?? 1} SKUs`, accent: 'from-amber-400 to-rose-400' }
            ].map((kpi) => (
              <div key={kpi.label} className="glass-panel glass-panel-hover rounded-2xl p-4">
                <div className="text-xs text-slate-400">{kpi.label}</div>
                <div className={`mt-1.5 bg-gradient-to-r ${kpi.accent} bg-clip-text text-2xl font-bold text-transparent`}>
                  {kpi.val}
                </div>
              </div>
            ))}
          </div>

          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="glass-panel rounded-2xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-semibold text-white flex items-center gap-2">
                    <ArrowUpRight className="w-4 h-4 text-cyan-400" />
                    Cross-Module Purchase-to-Pay & Order-to-Cash Status
                  </h2>
                  <span className="text-xs text-slate-400">{pos.length} POs • {sos.length} SOs</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl bg-white/[0.03] p-4 border border-white/5">
                    <div className="text-xs text-slate-400">Open Purchase Orders</div>
                    <div className="mt-1 text-xl font-bold text-white">{summary?.openPurchaseOrders ?? pos.length}</div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full w-2/3 bg-gradient-to-r from-indigo-500 to-cyan-400 rounded-full" />
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] p-4 border border-white/5">
                    <div className="text-xs text-slate-400">Posted GL Journals</div>
                    <div className="mt-1 text-xl font-bold text-white">{summary?.journalCount ?? 0}</div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full w-4/5 bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full" />
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] p-4 border border-white/5">
                    <div className="text-xs text-slate-400">Audit Events Logged</div>
                    <div className="mt-1 text-xl font-bold text-white">{auditLogs.length}</div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full w-full bg-gradient-to-r from-violet-500 to-pink-400 rounded-full" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'procurement' && (
            <div className="space-y-6">
              <form onSubmit={handleCreatePo} className="glass-panel rounded-2xl p-5 grid grid-cols-1 gap-3 sm:grid-cols-5 items-end">
                <div>
                  <label className="text-xs text-slate-400">Vendor</label>
                  <select value={poVendor} onChange={(e) => setPoVendor(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2 text-xs text-white">
                    {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400">SKU</label>
                  <input value={poSku} onChange={(e) => setPoSku(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2 text-xs text-white" />
                </div>
                <div>
                  <label className="text-xs text-slate-400">Qty</label>
                  <input type="number" value={poQty} onChange={(e) => setPoQty(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2 text-xs text-white" />
                </div>
                <div>
                  <label className="text-xs text-slate-400">Unit Price ($)</label>
                  <input type="number" value={poPrice} onChange={(e) => setPoPrice(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-900/90 border border-white/10 px-3 py-2 text-xs text-white" />
                </div>
                <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition">
                  + Create PO
                </button>
              </form>

              <div className="glass-panel rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/5 text-slate-400 uppercase">
                    <tr>
                      <th className="px-4 py-3">PO #</th>
                      <th className="px-4 py-3">Vendor / SKU</th>
                      <th className="px-4 py-3">Total</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Workflow Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {pos.map((po) => (
                      <tr key={po.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 font-mono text-indigo-300">{po.poNumber}</td>
                        <td className="px-4 py-3">{po.vendorName} <span className="text-slate-400">({po.sku} × {po.qty})</span></td>
                        <td className="px-4 py-3 font-semibold">${po.totalAmount.toLocaleString()}</td>
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold">{po.status}</span>
                        </td>
                        <td className="px-4 py-3 flex flex-wrap gap-1.5">
                          {po.status === 'PENDING_APPROVAL' && (
                            <button onClick={() => runPoAction(po.id, 'approve')} className="rounded bg-emerald-600/80 px-2 py-1 text-[11px] hover:bg-emerald-500">Approve</button>
                          )}
                          {po.status === 'APPROVED' && (
                            <button onClick={() => runPoAction(po.id, 'receive')} className="rounded bg-cyan-600/80 px-2 py-1 text-[11px] hover:bg-cyan-500">Receive GRN</button>
                          )}
                          {po.status === 'RECEIVED' && (
                            <button onClick={() => runPoAction(po.id, 'invoice')} className="rounded bg-violet-600/80 px-2 py-1 text-[11px] hover:bg-violet-500">Post Invoice</button>
                          )}
                          {po.status === 'INVOICED' && (
                            <button onClick={() => runPoAction(po.id, 'pay')} className="rounded bg-indigo-600/80 px-2 py-1 text-[11px] hover:bg-indigo-500">Pay</button>
                          )}
                          {(po.status === 'RECEIVED' || po.status === 'INVOICED') && (
                            <button onClick={() => runPoAction(po.id, 'compensate')} className="rounded bg-rose-600/70 px-2 py-1 text-[11px] hover:bg-rose-500">Rollback</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'inventory' && (
            <div className="glass-panel rounded-2xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/5 text-slate-400 uppercase">
                  <tr>
                    <th className="px-4 py-3">SKU</th>
                    <th className="px-4 py-3">Item Name</th>
                    <th className="px-4 py-3">On Hand</th>
                    <th className="px-4 py-3">Unit Cost</th>
                    <th className="px-4 py-3">Health</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {inventory.map((item) => {
                    const low = item.qtyOnHand <= item.reorderLevel;
                    return (
                      <tr key={item.id}>
                        <td className="px-4 py-3 font-mono text-cyan-300">{item.sku}</td>
                        <td className="px-4 py-3">{item.name}</td>
                        <td className="px-4 py-3 font-semibold">{item.qtyOnHand}</td>
                        <td className="px-4 py-3">${item.unitCost}</td>
                        <td className="px-4 py-3">
                          {low ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300">
                              <AlertTriangle className="w-3 h-3" /> Low Stock
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">Optimal</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'sales' && (
            <div className="glass-panel rounded-2xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/5 text-slate-400 uppercase">
                  <tr>
                    <th className="px-4 py-3">SO #</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">SKU × Qty</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {sos.map((so) => (
                    <tr key={so.id}>
                      <td className="px-4 py-3 font-mono text-indigo-300">{so.soNumber}</td>
                      <td className="px-4 py-3">{so.customerName}</td>
                      <td className="px-4 py-3">{so.sku} × {so.qty}</td>
                      <td className="px-4 py-3 font-semibold">${so.totalAmount.toLocaleString()}</td>
                      <td className="px-4 py-3">
                        {so.status === 'CONFIRMED' ? (
                          <button onClick={() => fulfillSalesOrder(so.id)} className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] hover:bg-emerald-500">
                            Fulfill & Post GL
                          </button>
                        ) : (
                          <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">{so.status}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'finance' && (
            <div className="glass-panel rounded-2xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/5 text-slate-400 uppercase">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Account Name</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {accounts.map((acc) => (
                    <tr key={acc.id}>
                      <td className="px-4 py-3 font-mono text-indigo-300">{acc.code}</td>
                      <td className="px-4 py-3">{acc.name}</td>
                      <td className="px-4 py-3 text-slate-400">{acc.type}</td>
                      <td className="px-4 py-3 font-semibold">${acc.balance.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'audit' && (
            <div className="glass-panel rounded-2xl p-5 space-y-2 max-h-96 overflow-y-auto">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-400" /> Immutable Audit Trail
              </h3>
              {auditLogs.map((log) => (
                <div key={log.id} className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3.5 py-2 text-xs border border-white/5">
                  <div>
                    <span className="font-semibold text-indigo-300">{log.action}</span>
                    <span className="text-slate-400 ml-2">({log.actorRole})</span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">{log.correlationId.slice(0, 12)}</span>
                </div>
              ))}
            </div>
          )}
        </main>

        {/* AI & Agentic Copilot Drawer */}
        {aiOpen && (
          <aside className="lg:col-span-3 glass-panel rounded-2xl p-4 flex flex-col justify-between h-[620px]">
            <div className="space-y-3 overflow-y-auto pr-1">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Bot className="w-4 h-4 text-cyan-400" />
                  EnterpriseX Copilot
                </div>
                <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] text-cyan-300">Grounded</span>
              </div>

              <div className="space-y-2.5">
                {aiMessages.map((m, idx) => (
                  <div key={idx} className={`rounded-xl p-3 text-xs leading-relaxed ${
                    m.role === 'user' ? 'bg-indigo-600/30 border border-indigo-500/30 ml-4' : 'bg-white/5 border border-white/10 mr-2'
                  }`}>
                    <p>{m.text}</p>
                    {m.citations && m.citations.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {m.citations.map((c, i) => (
                          <span key={i} className="rounded bg-black/40 px-1.5 py-0.5 text-[10px] text-cyan-300">
                            src: {c.sourceType || c.source_type || c.id}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Human-in-the-loop Agent Checkpoint */}
              <div className="rounded-xl bg-gradient-to-br from-indigo-950/60 to-slate-900/80 border border-indigo-500/30 p-3 space-y-2">
                <div className="text-[11px] font-semibold text-indigo-300">Stateful Agentic Replenishment</div>
                <button onClick={launchAgent} className="w-full rounded-lg bg-indigo-600 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 transition">
                  Run Bounded Agent
                </button>
                {agentRun && (
                  <div className="text-[11px] text-slate-300 space-y-1.5 pt-1">
                    <div>State: <span className="font-mono text-amber-300">{agentRun.currentState}</span></div>
                    {agentRun.currentState === 'AWAITING_APPROVAL' && (
                      <button onClick={approveAgent} className="w-full rounded-lg bg-emerald-600 py-1 text-xs font-semibold text-white hover:bg-emerald-500">
                        Approve Agent Action
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            <form onSubmit={askCopilot} className="mt-3 flex gap-2 pt-2 border-t border-white/10">
              <input
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Ask ERP Copilot..."
                className="flex-1 rounded-xl bg-slate-900/90 border border-white/10 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
              />
              <button disabled={aiBusy} type="submit" className="rounded-xl bg-cyan-600 px-3 py-2 text-white hover:bg-cyan-500 disabled:opacity-50">
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </aside>
        )}
      </div>
    </div>
  );
}
