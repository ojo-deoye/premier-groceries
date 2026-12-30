import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Send,
  ShoppingCart,
  Store,
  AlertTriangle,
  Plane,
  RefreshCw,
} from 'lucide-react';
import { api, formatGbp, formatNgn, formatStatusLabel, ORDER_STAGE_FLOW } from '../../api';

export const CmsOverview: React.FC<{ onJump: (section: string) => void }> = ({ onJump }) => {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  const load = () => {
    setError('');
    api('/api/admin/overview')
      .then(setData)
      .catch((err: any) => setError(err.message || 'Unable to load operations overview.'));
  };

  useEffect(() => {
    load();
  }, []);

  if (error) {
    return (
      <div className="info-callout red" role="alert">
        <AlertTriangle size={16} />
        <span style={{ flex: 1 }}>{error}</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={load}>Retry</button>
      </div>
    );
  }

  if (!data) return <div className="surface-card" style={{ padding: 32 }}>Loading operations overview...</div>;
  const k = data.kpis;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>Operations Overview</h2>
          <p>Decoupled Customer Orders, Online &amp; Physical Procurement, Park Royal Hub, and Lagos Air Shipments.</p>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Total Orders</span>
          <span className="kpi-val mono">{k.totalOrders}</span>
          <span className="kpi-sub">{k.awaitingProcurement} awaiting procurement</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Quotation Queue</span>
          <span className="kpi-val mono">{k.pendingQuotations}</span>
          <span className="kpi-sub">
            <button type="button" className="btn btn-ghost btn-sm" style={{ padding: 0 }} onClick={() => onJump('requests')}>
              Review pending requests →
            </button>
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Customer Decisions</span>
          <span className="kpi-val mono">{k.actionRequired}</span>
          <span className="kpi-sub">{k.pendingBankTransfers} bank transfers awaiting verification</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Gross Merchandise Value</span>
          <span className="kpi-val mono">{formatGbp(k.gmvGbp)}</span>
          <span className="kpi-sub mono">{formatNgn(k.gmvNgn)}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Est. Contribution Margin</span>
          <span className="kpi-val mono">{formatGbp(k.estContributionGbp)}</span>
          <span className="kpi-sub">
            {k.contributionMarginPct}% · includes {formatGbp(k.savingsGbp)} retained savings
          </span>
        </div>
      </div>

      <div className="two-col">
        <div className="surface-card" style={{ padding: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ fontSize: 20 }}>Procurement Queue (What do we buy today?)</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onJump('procurement')}>
              Open Procurement
            </button>
          </div>
          {data.procurementByRetailer.length === 0 ? (
            <p style={{ color: 'var(--ink-muted)', fontSize: 13.5 }}>All verified paid orders have been batched for purchasing.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {data.procurementByRetailer.map((row: any) => (
                <div
                  key={`${row.procurement_retailer}-${row.procurement_method}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '12px 14px',
                    background: 'var(--bg-canvas)',
                    borderRadius: 12,
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div>
                    <strong>{row.procurement_retailer}</strong>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                      {row.unit_count} units across {row.line_count} lines ·{' '}
                      {row.procurement_method === 'physical' ? 'Physical store runner' : 'Online PO batch'}
                    </div>
                  </div>
                  <div className="mono" style={{ fontWeight: 700, color: 'var(--brand-forest)' }}>
                    {formatGbp(row.quoted_gbp)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="surface-card" style={{ padding: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ fontSize: 20 }}>Next Lagos Air Dispatch</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onJump('shipments')}>
              Manage Shipments
            </button>
          </div>
          {data.nextShipment ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Plane size={22} color="#143628" />
                <div>
                  <strong className="mono" style={{ fontSize: 16 }}>{data.nextShipment.shipment_ref}</strong>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                    Planned dispatch: <strong>{data.nextShipment.planned_dispatch_date}</strong> · {data.nextShipment.freight_partner}
                  </div>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 6 }}>
                <div style={{ background: 'var(--bg-canvas)', padding: 12, borderRadius: 10 }}>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>Chargeable Weight</div>
                  <strong className="mono" style={{ fontSize: 20 }}>{data.nextShipment.total_chargeable_weight_kg} kg</strong>
                </div>
                <div style={{ background: 'var(--bg-canvas)', padding: 12, borderRadius: 10 }}>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>Verified Packages</div>
                  <strong className="mono" style={{ fontSize: 20 }}>
                    {data.nextShipment.verifiedPackages} / {data.nextShipment.packageCount}
                  </strong>
                </div>
              </div>
            </div>
          ) : (
            <p style={{ color: 'var(--ink-muted)' }}>No active shipment batch building right now.</p>
          )}
        </div>
      </div>
    </div>
  );
};

export const CmsOrders: React.FC<{ onNotify: (msg: string) => void }> = ({ onNotify }) => {
  const [orders, setOrders] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [subItem, setSubItem] = useState<any>(null);
  const [subTitle, setSubTitle] = useState('');
  const [subDiff, setSubDiff] = useState('0');
  const [refundAmt, setRefundAmt] = useState('');
  const [refundReason, setRefundReason] = useState('');

  const load = async () => {
    const res = await api<{ orders: any[] }>('/api/admin/orders');
    setOrders(res.orders);
    if (selected) {
      const updated = res.orders.find((o) => o.id === selected.id);
      if (updated) setSelected(updated);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const updateStatus = async (orderId: string, orderStatus: string) => {
    await api(`/api/admin/orders/${orderId}`, {
      method: 'PATCH',
      body: JSON.stringify({ orderStatus }),
    });
    onNotify(`Order status updated to ${formatStatusLabel(orderStatus)}.`);
    await load();
  };

  const sendSubstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !subItem || !subTitle.trim()) return;
    await api(`/api/admin/orders/${selected.id}/propose-substitution`, {
      method: 'POST',
      body: JSON.stringify({
        orderItemId: subItem.id,
        proposedTitle: subTitle,
        priceDiffGbp: Number(subDiff || 0),
      }),
    });
    onNotify(`Substitution sent to ${selected.customer_name}'s Action Centre.`);
    setSubItem(null);
    setSubTitle('');
    await load();
  };

  const issueRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !refundAmt) return;
    await api(`/api/admin/orders/${selected.id}/refund`, {
      method: 'POST',
      body: JSON.stringify({ amountGbp: Number(refundAmt), reason: refundReason || 'Admin partial refund' }),
    });
    onNotify(`Refund of £${Number(refundAmt).toFixed(2)} issued and logged.`);
    setRefundAmt('');
    setRefundReason('');
    await load();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>Customer Order Management</h2>
          <p>Inspect item-level fulfilment, update order stages, propose substitutions, and issue audited refunds.</p>
        </div>
      </div>

      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Order #</th>
              <th>Customer &amp; Zone</th>
              <th>Total</th>
              <th>Payment</th>
              <th>Status</th>
              <th>ETA</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="mono" style={{ fontWeight: 700 }}>{o.order_number}</td>
                <td>
                  <strong>{o.customer_name}</strong>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{o.lagos_zone} · {o.items.length} line(s)</div>
                </td>
                <td className="mono">
                  <strong>{formatGbp(o.total_gbp)}</strong>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{formatNgn(o.total_ngn)}</div>
                </td>
                <td>
                  <span className={`pill ${o.payment_status === 'verified' ? 'pill-ok' : 'pill-warn'}`}>
                    {formatStatusLabel(o.payment_status)}
                  </span>
                </td>
                <td>
                  <select
                    className="select"
                    style={{ padding: '5px 8px', fontSize: 12 }}
                    value={o.order_status}
                    onChange={(e) => updateStatus(o.id, e.target.value)}
                  >
                    {ORDER_STAGE_FLOW.map((st) => (
                      <option key={st.key} value={st.key}>{st.label}</option>
                    ))}
                    <option value="action_required">Action required</option>
                    <option value="partially_fulfilled">Partially fulfilled</option>
                    <option value="delayed">Delayed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </td>
                <td style={{ fontSize: 12.5 }}>{o.estimated_delivery_window}</td>
                <td>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected(o)}>
                    Inspect
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="surface-card" style={{ padding: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 className="mono">Order {selected.order_number} — {selected.customer_name}</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(null)}>Close</button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
            {selected.items.map((it: any) => (
              <div
                key={it.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  padding: '10px 12px',
                  background: 'var(--bg-canvas)',
                  borderRadius: 10,
                }}
              >
                <div>
                  <strong>{it.quantity}× {it.title}</strong>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    {it.procurement_retailer} ({it.procurement_method}) · Quoted {formatGbp(it.quoted_unit_price_gbp)} · Status: <strong>{formatStatusLabel(it.item_status)}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setSubItem(it);
                    setSubTitle(`${it.brand || 'UK'} Alternative for ${it.title}`);
                  }}
                >
                  Propose Substitute
                </button>
              </div>
            ))}
          </div>

          {subItem && (
            <form onSubmit={sendSubstitution} style={{ background: 'var(--bg-amber-tint)', padding: 14, borderRadius: 12, marginBottom: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <div style={{ flex: 2, minWidth: 220 }}>
                <label className="field-label">Proposed Replacement for {subItem.title}</label>
                <input className="input" value={subTitle} onChange={(e) => setSubTitle(e.target.value)} required />
              </div>
              <div style={{ width: 140 }}>
                <label className="field-label">Price Diff (£)</label>
                <input type="number" step="0.25" className="input mono" value={subDiff} onChange={(e) => setSubDiff(e.target.value)} />
              </div>
              <button type="submit" className="btn btn-primary btn-sm">Send to Customer</button>
            </form>
          )}

          <form onSubmit={issueRefund} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ width: 150 }}>
              <label className="field-label">Refund Amount (£)</label>
              <input type="number" step="0.5" className="input mono" placeholder="12.50" value={refundAmt} onChange={(e) => setRefundAmt(e.target.value)} />
            </div>
            <div style={{ flex: 1, minWidth: 220 }}>
              <label className="field-label">Refund Reason</label>
              <input className="input" placeholder="e.g. Unavailable item + 25% service fee refund" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-danger btn-sm">Issue Partial/Full Refund</button>
          </form>
        </div>
      )}
    </div>
  );
};

export const CmsQuotationQueue: React.FC<{ onNotify: (msg: string) => void }> = ({ onNotify }) => {
  const [requests, setRequests] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<Record<string, { price: string; weight: string; method: string; notes: string }>>({});

  const load = async () => {
    const res = await api<{ requests: any[] }>('/api/admin/requests');
    setRequests(res.requests);
    const d: Record<string, any> = {};
    for (const r of res.requests) {
      d[r.id] = {
        price: r.quoted_unit_price_gbp ? String(r.quoted_unit_price_gbp) : '18.50',
        weight: r.estimated_gross_kg ? String(r.estimated_gross_kg) : '0.45',
        method: r.procurement_method || 'online',
        notes: r.admin_notes || 'Verified available in London.',
      };
    }
    setDrafts(d);
  };

  useEffect(() => {
    load();
  }, []);

  const submitQuote = async (reqRow: any, eligibilityStatus: 'allowed' | 'prohibited') => {
    const d = drafts[reqRow.id];
    await api(`/api/admin/requests/${reqRow.id}/quote`, {
      method: 'POST',
      body: JSON.stringify({
        quotedUnitPriceGbp: Number(d?.price || 0),
        estimatedGrossKg: Number(d?.weight || 0.5),
        procurementMethod: d?.method || 'online',
        eligibilityStatus,
        adminNotes: d?.notes || '',
      }),
    });
    onNotify(
      eligibilityStatus === 'allowed'
        ? `Firm quotation pushed to ${reqRow.customer_name}'s Action Centre!`
        : `Request rejected as prohibited.`
    );
    await load();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>Manual Quotation &amp; Eligibility Queue</h2>
          <p>Price unresolved Snap &amp; Shop uploads, unsupported UK links, physical-store requests, and eligibility flags.</p>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {requests.map((r) => {
          const d = drafts[r.id] || { price: '18.50', weight: '0.45', method: 'online', notes: '' };
          return (
            <div key={r.id} className="surface-card" style={{ padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
                <div>
                  <span className={`pill ${r.status === 'pending_review' ? 'pill-warn' : 'pill-ok'}`} style={{ marginBottom: 6 }}>
                    {formatStatusLabel(r.request_type)} · {formatStatusLabel(r.status)}
                  </span>
                  <h3 style={{ fontSize: 19 }}>{r.title}</h3>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    Customer: <strong>{r.customer_name}</strong> · Qty {r.quantity} · Preferred: {r.preferred_retailer}
                    {r.physical_branch ? ` (${r.physical_branch})` : ''} · Source: {r.source_input}
                  </div>
                </div>
                {r.max_budget_gbp && (
                  <span className="pill pill-neutral mono">Max budget: {formatGbp(r.max_budget_gbp)}</span>
                )}
              </div>

              {r.notes && (
                <div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginBottom: 12 }}>
                  Customer note: &ldquo;{r.notes}&rdquo;
                </div>
              )}

              {r.status === 'pending_review' && (
                <div style={{ display: 'grid', gridTemplateColumns: '130px 130px 160px 1fr auto', gap: 10, alignItems: 'end' }}>
                  <div>
                    <label className="field-label">Firm Price (£)</label>
                    <input
                      type="number"
                      step="0.25"
                      className="input mono"
                      value={d.price}
                      onChange={(e) => setDrafts((p) => ({ ...p, [r.id]: { ...d, price: e.target.value } }))}
                    />
                  </div>
                  <div>
                    <label className="field-label">Gross Wt (kg)</label>
                    <input
                      type="number"
                      step="0.05"
                      className="input mono"
                      value={d.weight}
                      onChange={(e) => setDrafts((p) => ({ ...p, [r.id]: { ...d, weight: e.target.value } }))}
                    />
                  </div>
                  <div>
                    <label className="field-label">Sourcing</label>
                    <select
                      className="select"
                      value={d.method}
                      onChange={(e) => setDrafts((p) => ({ ...p, [r.id]: { ...d, method: e.target.value } }))}
                    >
                      <option value="online">UK Online</option>
                      <option value="physical">London In-Store</option>
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Procurement Note</label>
                    <input
                      className="input"
                      value={d.notes}
                      onChange={(e) => setDrafts((p) => ({ ...p, [r.id]: { ...d, notes: e.target.value } }))}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => submitQuote(r, 'allowed')}>
                      <Send size={13} /> Send Quote
                    </button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => submitQuote(r, 'prohibited')}>
                      Prohibit
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const CmsOnlineProcurement: React.FC<{ onNotify: (msg: string) => void }> = ({ onNotify }) => {
  const [data, setData] = useState<{ unbatched: any[]; batches: any[] }>({ unbatched: [], batches: [] });
  const [actualInputs, setActualInputs] = useState<Record<string, string>>({});

  const load = async () => {
    const res = await api<{ unbatched: any[]; batches: any[] }>('/api/admin/procurement');
    setData(res);
  };

  useEffect(() => {
    load();
  }, []);

  // Group unbatched items by procurement retailer
  const grouped: Record<string, any[]> = {};
  for (const it of data.unbatched) {
    if (!grouped[it.procurement_retailer]) grouped[it.procurement_retailer] = [];
    grouped[it.procurement_retailer].push(it);
  }

  const createBatch = async (retailerName: string, items: any[]) => {
    const expected = items.reduce((s, i) => s + i.quoted_unit_price_gbp * i.quantity, 0);
    const actualVal = actualInputs[retailerName] ? Number(actualInputs[retailerName]) : Number((expected * 0.95).toFixed(2));
    const res = await api<{ batchCode: string; savings: number }>('/api/admin/procurement/batches', {
      method: 'POST',
      body: JSON.stringify({
        retailerName,
        itemIds: items.map((i) => i.id),
        actualProductCostGbp: actualVal,
      }),
    });
    onNotify(`Created ${res.batchCode} (${retailerName}). Retained savings: ${formatGbp(res.savings)}.`);
    await load();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>Consolidated Online Procurement</h2>
          <p>Batch verified paid items across multiple customers into a single Ocado, Waitrose, or Boots PO and track retained savings.</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {Object.keys(grouped).length === 0 ? (
        <div className="info-callout green">
          <CheckCircle2 size={16} />
          <span>All verified online items are already assigned to active retailer purchase orders.</span>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {Object.entries(grouped).map(([retailerName, items]) => {
            const quotedTotal = items.reduce((s, i) => s + i.quoted_unit_price_gbp * i.quantity, 0);
            return (
              <div key={retailerName} className="surface-card" style={{ padding: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
                  <div>
                    <h3 style={{ fontSize: 20 }}>{retailerName} — Ready to Batch</h3>
                    <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                      {items.length} customer order lines · Quoted customer total: <strong className="mono">{formatGbp(quotedTotal)}</strong>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <input
                      type="number"
                      step="0.10"
                      className="input mono"
                      style={{ width: 155 }}
                      placeholder={`Actual (£) e.g. ${(quotedTotal * 0.95).toFixed(2)}`}
                      value={actualInputs[retailerName] || ''}
                      onChange={(e) => setActualInputs((p) => ({ ...p, [retailerName]: e.target.value }))}
                    />
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => createBatch(retailerName, items)}>
                      <ShoppingCart size={14} /> Create Consolidated PO
                    </button>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 8 }}>
                  {items.map((it) => (
                    <div key={it.id} style={{ background: 'var(--bg-canvas)', padding: 10, borderRadius: 10, fontSize: 12.5 }}>
                      <strong>{it.quantity}× {it.title}</strong>
                      <div style={{ color: 'var(--ink-muted)' }}>
                        {it.order_number} ({it.customer_name}) · {formatGbp(it.quoted_unit_price_gbp * it.quantity)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div>
        <h3 style={{ fontSize: 20, marginBottom: 12 }}>Active &amp; Recent Retailer Purchase Orders</h3>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>PO Code</th>
                <th>Retailer &amp; Ref</th>
                <th>Delivery Slot</th>
                <th>Quoted</th>
                <th>Actual Paid</th>
                <th>Retained Savings</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.batches.map((b) => (
                <tr key={b.id}>
                  <td className="mono" style={{ fontWeight: 700 }}>{b.batch_code}</td>
                  <td>
                    <strong>{b.retailer_name}</strong>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{b.retailer_order_ref}</div>
                  </td>
                  <td style={{ fontSize: 12.5 }}>{b.delivery_slot}</td>
                  <td className="mono">{formatGbp(b.expected_product_cost_gbp)}</td>
                  <td className="mono">{formatGbp(b.actual_product_cost_gbp)}</td>
                  <td className="mono" style={{ color: b.procurement_savings_gbp >= 0 ? 'var(--status-ok)' : 'var(--status-danger)', fontWeight: 700 }}>
                    {b.procurement_savings_gbp >= 0 ? '+' : ''}{formatGbp(b.procurement_savings_gbp)}
                  </td>
                  <td><span className="pill pill-ok">{formatStatusLabel(b.status)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const CmsPhysicalShopping: React.FC<{ onNotify: (msg: string) => void }> = ({ onNotify }) => {
  const [data, setData] = useState<{ unassignedPhysical: any[]; tasks: any[] }>({ unassignedPhysical: [], tasks: [] });
  const [priceInputs, setPriceInputs] = useState<Record<string, string>>({});

  const load = async () => {
    const res = await api<{ unassignedPhysical: any[]; tasks: any[] }>('/api/admin/physical-tasks');
    setData(res);
  };

  useEffect(() => {
    load();
  }, []);

  const markItem = async (taskId: string, item: any, itemStatus: string) => {
    const actualPrice = priceInputs[item.id] ? Number(priceInputs[item.id]) : item.quoted_unit_price_gbp;
    await api(`/api/admin/physical-tasks/${taskId}/item`, {
      method: 'PATCH',
      body: JSON.stringify({
        orderItemId: item.id,
        itemStatus,
        actualUnitCostGbp: itemStatus === 'purchased' ? actualPrice : undefined,
        receiptRef: `RCPT-${Date.now().toString().slice(-4)}`,
      }),
    });
    onNotify(`In-store runner marked "${item.title}" as ${formatStatusLabel(itemStatus)}.`);
    await load();
  };

  const createRunnerTask = async () => {
    if (!data.unassignedPhysical.length) return;
    await api('/api/admin/physical-tasks', {
      method: 'POST',
      body: JSON.stringify({
        retailerName: data.unassignedPhysical[0].procurement_retailer,
        storeBranch: 'Central London Run (W1 / SW1X)',
        itemIds: data.unassignedPhysical.map((i) => i.id),
      }),
    });
    onNotify('Assigned physical store items to London runner batch.');
    await load();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>Physical Store Shopping (In-Store Runner Interface)</h2>
          <p>Mobile-ready checklist grouped by London store branch. Feeds into the same Park Royal receiving workflow as online POs.</p>
        </div>
        {data.unassignedPhysical.length > 0 && (
          <button type="button" className="btn btn-primary btn-sm" onClick={createRunnerTask}>
            <Store size={14} /> Batch {data.unassignedPhysical.length} Unassigned Physical Items
          </button>
        )}
      </div>

      {data.tasks.map((t) => (
        <div key={t.id} className="surface-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span className="mono" style={{ fontWeight: 700, fontSize: 16 }}>{t.task_code}</span>
                <span className={`pill ${t.status === 'completed' ? 'pill-ok' : 'pill-physical'}`}>{formatStatusLabel(t.status)}</span>
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 2 }}>
                <strong>{t.retailer_name}</strong> · {t.store_branch} ({t.location_area}) · Shopper: <strong>{t.assigned_shopper}</strong>
              </div>
            </div>
            <div className="mono" style={{ fontSize: 13 }}>
              Target: {formatGbp(t.total_target_gbp)} · Actual: <strong>{formatGbp(t.total_actual_gbp)}</strong>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {t.items.map((it: any) => (
              <div key={it.id} className="match-row" style={{ background: 'var(--bg-canvas)' }}>
                <img src={it.image_url} alt={it.title} />
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <strong>{it.quantity}× {it.title}</strong>
                    <span className={`pill ${it.item_status === 'purchased' || it.item_status === 'received_at_hub' ? 'pill-ok' : 'pill-warn'}`}>
                      {formatStatusLabel(it.item_status)}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    {it.order_number} ({it.customer_name}) · Target price: {formatGbp(it.quoted_unit_price_gbp)} each
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      type="number"
                      step="0.25"
                      className="input mono"
                      style={{ width: 130, padding: '6px 10px' }}
                      placeholder={`£${it.quoted_unit_price_gbp}`}
                      value={priceInputs[it.id] ?? (it.actual_unit_cost_gbp || '')}
                      onChange={(e) => setPriceInputs((p) => ({ ...p, [it.id]: e.target.value }))}
                    />
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => markItem(t.id, it, 'purchased')}>
                      <CheckCircle2 size={13} /> Found &amp; Purchased
                    </button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => markItem(t.id, it, 'substitution_pending')}>
                      <AlertTriangle size={13} /> Out of Stock
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};
