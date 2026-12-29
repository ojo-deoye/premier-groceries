import React, { useEffect, useState } from 'react';
import {
  Scale,
  PackageCheck,
  Plane,
  Download,
  Truck,
  CheckCircle2,
  ShieldCheck,
  Save,
  Plus,
} from 'lucide-react';
import { api, formatGbp, formatNgn, formatStatusLabel } from '../../api';
import { UnitEconomicsSimulator } from './UnitEconomicsSimulator';

export const CmsReceiving: React.FC<{ onNotify: (msg: string) => void }> = ({ onNotify }) => {
  const [items, setItems] = useState<any[]>([]);
  const [weights, setWeights] = useState<Record<string, string>>({});

  const load = async () => {
    const res = await api<{ items: any[] }>('/api/admin/receiving');
    setItems(res.items);
  };

  useEffect(() => {
    load();
  }, []);

  const receiveItem = async (it: any) => {
    const w = weights[it.id] ? Number(weights[it.id]) : it.estimated_unit_gross_kg;
    await api('/api/admin/receiving/receive-item', {
      method: 'POST',
      body: JSON.stringify({
        orderItemId: it.id,
        receivedQty: it.quantity,
        verifiedUnitGrossKg: w,
      }),
    });
    onNotify(`Received ${it.title} at Park Royal hub & saved verified gross weight (${w.toFixed(2)}kg) to Product Intelligence DB.`);
    await load();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>Inbound Receiving &amp; Verified Weight Capture</h2>
          <p>Receive online POs and London physical runs at Park Royal hub. Physically measured weights automatically improve future quotations.</p>
        </div>
      </div>

      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Product &amp; Order</th>
              <th>Source Batch / Task</th>
              <th>Est. Gross Wt</th>
              <th>Verified Gross Wt (kg)</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id}>
                <td>
                  <strong>{it.quantity}× {it.title}</strong>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{it.order_number} · {it.customer_name}</div>
                </td>
                <td className="mono" style={{ fontSize: 12.5 }}>
                  {it.batch_code || it.task_code || it.procurement_retailer}
                </td>
                <td className="mono">{it.estimated_unit_gross_kg.toFixed(2)} kg</td>
                <td>
                  <input
                    type="number"
                    step="0.01"
                    className="input mono"
                    style={{ width: 110, padding: '5px 8px' }}
                    value={weights[it.id] ?? (it.verified_unit_gross_kg || it.estimated_unit_gross_kg)}
                    onChange={(e) => setWeights((p) => ({ ...p, [it.id]: e.target.value }))}
                  />
                </td>
                <td>
                  <span className={`pill ${it.item_status === 'received_at_hub' ? 'pill-ok' : 'pill-warn'}`}>
                    {formatStatusLabel(it.item_status)}
                  </span>
                </td>
                <td>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => receiveItem(it)}>
                    <Scale size={13} /> Receive &amp; Save Weight
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const CmsPacking: React.FC<{ onNotify: (msg: string) => void }> = ({ onNotify }) => {
  const [data, setData] = useState<{ readyOrders: any[]; packages: any[] }>({ readyOrders: [], packages: [] });
  const [dims, setDims] = useState<Record<string, { w: string; l: string; wd: string; h: string }>>({});

  const load = async () => {
    const res = await api<{ readyOrders: any[]; packages: any[] }>('/api/admin/packing');
    setData(res);
  };

  useEffect(() => {
    load();
  }, []);

  const packOrder = async (o: any) => {
    const d = dims[o.id] || { w: String(o.estimated_chargeable_kg), l: '42', wd: '32', h: '24' };
    const res = await api<any>('/api/admin/packing/pack-order', {
      method: 'POST',
      body: JSON.stringify({
        orderId: o.id,
        actualWeightKg: Number(d.w),
        lengthCm: Number(d.l),
        widthCm: Number(d.wd),
        heightCm: Number(d.h),
        eligibilityReverified: true,
      }),
    });
    onNotify(
      res.withinTolerance
        ? `Packed ${res.pkgCode} (${res.chargeableWeightKg}kg chargeable) — within tolerance, ready for Lagos air dispatch!`
        : `Packed ${res.pkgCode} (${res.chargeableWeightKg}kg) — variance ${formatGbp(res.freightVarianceGbp)} exceeded tolerance! Held & sent to Customer Action Centre.`
    );
    await load();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>Packing &amp; Chargeable Weight Reconciliation</h2>
          <p>Re-verify physical eligibility, record actual weight &amp; carton dimensions (L×W×H / 5000), and enforce £3.25 absorption thresholds.</p>
        </div>
      </div>

      {data.readyOrders.map((o) => {
        const d = dims[o.id] || { w: String(o.actual_packed_weight_kg || o.estimated_chargeable_kg), l: '42', wd: '32', h: '24' };
        return (
          <div key={o.id} className="surface-card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <div>
                <strong className="mono" style={{ fontSize: 16 }}>{o.order_number}</strong> — {o.customer_name} ({o.lagos_zone})
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                  Customer quoted chargeable weight: <strong className="mono">{o.estimated_chargeable_kg} kg</strong> · {o.items.length} items
                </div>
              </div>
              <span className="pill pill-neutral">{formatStatusLabel(o.order_status)}</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 120px) 1fr', gap: 10, alignItems: 'end' }}>
              <div>
                <label className="field-label">Actual kg</label>
                <input type="number" step="0.1" className="input mono" value={d.w} onChange={(e) => setDims((p) => ({ ...p, [o.id]: { ...d, w: e.target.value } }))} />
              </div>
              <div>
                <label className="field-label">Length cm</label>
                <input type="number" className="input mono" value={d.l} onChange={(e) => setDims((p) => ({ ...p, [o.id]: { ...d, l: e.target.value } }))} />
              </div>
              <div>
                <label className="field-label">Width cm</label>
                <input type="number" className="input mono" value={d.wd} onChange={(e) => setDims((p) => ({ ...p, [o.id]: { ...d, wd: e.target.value } }))} />
              </div>
              <div>
                <label className="field-label">Height cm</label>
                <input type="number" className="input mono" value={d.h} onChange={(e) => setDims((p) => ({ ...p, [o.id]: { ...d, h: e.target.value } }))} />
              </div>
              <div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => packOrder(o)}>
                  <PackageCheck size={14} /> Verify Eligibility &amp; Pack
                </button>
              </div>
            </div>
          </div>
        );
      })}

      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Package</th>
              <th>Order</th>
              <th>Actual / Vol / Chargeable</th>
              <th>Freight Variance</th>
              <th>Tolerance</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data.packages.map((p) => (
              <tr key={p.id}>
                <td className="mono" style={{ fontWeight: 700 }}>{p.package_code}</td>
                <td>{p.order_number} · {p.customer_name}</td>
                <td className="mono">{p.actual_weight_kg} / {p.volumetric_weight_kg} / <strong>{p.chargeable_weight_kg} kg</strong></td>
                <td className="mono">{p.freight_variance_gbp >= 0 ? '+' : ''}{formatGbp(p.freight_variance_gbp)}</td>
                <td>
                  <span className={`pill ${p.within_tolerance ? 'pill-ok' : 'pill-danger'}`}>
                    {p.within_tolerance ? 'Absorbed / OK' : 'Over Limit — Held'}
                  </span>
                </td>
                <td><span className="pill pill-neutral">{formatStatusLabel(p.status)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const CmsShipments: React.FC<{ onNotify: (msg: string) => void }> = ({ onNotify }) => {
  const [data, setData] = useState<{ shipments: any[]; unassignedPackages: any[] }>({ shipments: [], unassignedPackages: [] });

  const load = async () => {
    const res = await api<{ shipments: any[]; unassignedPackages: any[] }>('/api/admin/shipments');
    setData(res);
  };

  useEffect(() => {
    load();
  }, []);

  const updateShipment = async (id: string, payload: any, msg: string) => {
    await api(`/api/admin/shipments/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    onNotify(msg);
    await load();
  };

  const createNewShipment = async () => {
    await api('/api/admin/shipments', {
      method: 'POST',
      body: JSON.stringify({ packageIds: data.unassignedPackages.map((p) => p.id) }),
    });
    onNotify('Created new UK-to-Lagos air shipment batch.');
    await load();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>International UK–Lagos Shipments</h2>
          <p>Consolidate verified customer packages onto Wednesday &amp; Friday flights and export customs manifests.</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={createNewShipment}>
          <Plane size={14} /> New Dispatch Batch {data.unassignedPackages.length ? `(${data.unassignedPackages.length} ready)` : ''}
        </button>
      </div>

      {data.shipments.map((s) => (
        <div key={s.id} className="surface-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <strong className="mono" style={{ fontSize: 18 }}>{s.shipment_ref}</strong>
                <span className={`pill ${s.status === 'arrived_nigeria' ? 'pill-ok' : 'pill-warn'}`}>{formatStatusLabel(s.status)}</span>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                {s.freight_partner} · Planned {s.planned_dispatch_date} · Chargeable <strong className="mono">{s.total_chargeable_weight_kg} kg</strong> · Carrier cost <strong className="mono">{formatGbp(s.actual_freight_cost_gbp)}</strong>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <a className="btn btn-secondary btn-sm" href={`/api/admin/shipments/${s.id}/manifest.csv`} download>
                <Download size={13} /> Customs Manifest CSV
              </a>
              {s.status === 'building' && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => updateShipment(s.id, { status: 'in_transit', customsStatus: 'in_transit' }, `${s.shipment_ref} dispatched to Lagos!`)}
                >
                  Mark Dispatched
                </button>
              )}
              {s.status === 'in_transit' && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => updateShipment(s.id, { status: 'arrived_nigeria', customsStatus: 'cleared' }, `${s.shipment_ref} arrived & cleared in Lagos — last-mile deliveries scheduled!`)}
                >
                  Mark Arrived in Nigeria
                </button>
              )}
            </div>
          </div>

          {data.unassignedPackages.length > 0 && s.status === 'building' && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
              {data.unassignedPackages.map((up) => (
                <button
                  key={up.id}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => updateShipment(s.id, { assignPackageId: up.id }, `Assigned ${up.package_code} to ${s.shipment_ref}.`)}
                >
                  + Add {up.package_code} ({up.chargeable_weight_kg}kg)
                </button>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {s.packages.map((p: any) => (
              <div key={p.id} style={{ background: 'var(--bg-canvas)', padding: '8px 12px', borderRadius: 10, fontSize: 12.5 }}>
                <strong className="mono">{p.package_code}</strong> · {p.order_number} ({p.customer_name}, {p.lagos_zone}) · <span className="mono">{p.chargeable_weight_kg} kg</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

export const CmsDeliveries: React.FC<{ onNotify: (msg: string) => void }> = ({ onNotify }) => {
  const [deliveries, setDeliveries] = useState<any[]>([]);

  const load = async () => {
    const res = await api<{ deliveries: any[] }>('/api/admin/deliveries');
    setDeliveries(res.deliveries);
  };

  useEffect(() => {
    load();
  }, []);

  const updateDel = async (id: string, status: string, proofOfDelivery?: string) => {
    await api(`/api/admin/deliveries/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, proofOfDelivery }),
    });
    onNotify(`Lagos delivery updated to ${formatStatusLabel(status)}.`);
    await load();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>Lagos Last-Mile Deliveries</h2>
          <p>Coordinate local riders across Ikoyi, Victoria Island, Lekki Phase 1, Ikeja GRA &amp; capture Proof of Delivery.</p>
        </div>
      </div>

      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Order &amp; Tracking</th>
              <th>Recipient &amp; Lagos Zone</th>
              <th>Partner</th>
              <th>Status</th>
              <th>Proof of Delivery</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {deliveries.map((d) => (
              <tr key={d.id}>
                <td>
                  <strong className="mono">{d.order_number}</strong>
                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{d.local_tracking_ref}</div>
                </td>
                <td>
                  <strong>{d.recipient_name}</strong> ({d.lagos_zone})
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{d.address}</div>
                </td>
                <td>{d.delivery_partner}</td>
                <td>
                  <span className={`pill ${d.status === 'delivered' ? 'pill-ok' : 'pill-warn'}`}>
                    {formatStatusLabel(d.status)}
                  </span>
                </td>
                <td style={{ fontSize: 12 }}>{d.proof_of_delivery || '—'}</td>
                <td>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {d.status !== 'out_for_delivery' && d.status !== 'delivered' && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => updateDel(d.id, 'out_for_delivery')}>
                        <Truck size={13} /> Dispatch Rider
                      </button>
                    )}
                    {d.status !== 'delivered' && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => updateDel(d.id, 'delivered', `Signed by ${d.recipient_name} · ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} WAT`)}
                      >
                        <CheckCircle2 size={13} /> Capture POD
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const CmsProductsAndRules: React.FC<{ onNotify: (msg: string) => void }> = ({ onNotify }) => {
  const [data, setData] = useState<{ products: any[]; rules: any[] }>({ products: [], rules: [] });
  const [newRule, setNewRule] = useState({ name: '', keywords: '', classification: 'prohibited', reason: '' });

  const load = async () => {
    const res = await api<{ products: any[]; rules: any[] }>('/api/admin/products');
    setData(res);
  };

  useEffect(() => {
    load();
  }, []);

  const addRule = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/api/admin/eligibility-rules', { method: 'POST', body: JSON.stringify(newRule) });
    setNewRule({ name: '', keywords: '', classification: 'prohibited', reason: '' });
    onNotify('Added new eligibility rule.');
    await load();
  };

  const toggleRule = async (r: any) => {
    await api(`/api/admin/eligibility-rules/${r.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !r.is_active }),
    });
    await load();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>Proprietary Product, Weight &amp; Eligibility Database</h2>
          <p>Verified gross weights measured at Park Royal UK hub take precedence over retailer estimates.</p>
        </div>
      </div>

      <div className="surface-card" style={{ padding: 20 }}>
        <h3 style={{ fontSize: 19, marginBottom: 12, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <ShieldCheck size={18} color="#143628" /> Configurable Eligibility Rules
        </h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
          {data.rules.map((r) => (
            <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: 'var(--bg-canvas)', borderRadius: 10, gap: 12 }}>
              <div>
                <strong>{r.name}</strong>{' '}
                <span className={`pill ${r.classification === 'prohibited' ? 'pill-danger' : 'pill-warn'}`}>{formatStatusLabel(r.classification)}</span>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Keywords: {r.keywords}</div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => toggleRule(r)}>
                {r.is_active ? 'Active' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={addRule} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 140px 1.2fr auto', gap: 8, alignItems: 'end' }}>
          <div>
            <label className="field-label">Rule Name</label>
            <input className="input" required placeholder="e.g. Perfumes & High-Alcohol" value={newRule.name} onChange={(e) => setNewRule((p) => ({ ...p, name: e.target.value }))} />
          </div>
          <div>
            <label className="field-label">Keywords (comma-sep)</label>
            <input className="input" required placeholder="perfume,eau de parfum,cologne" value={newRule.keywords} onChange={(e) => setNewRule((p) => ({ ...p, keywords: e.target.value }))} />
          </div>
          <div>
            <label className="field-label">Action</label>
            <select className="select" value={newRule.classification} onChange={(e) => setNewRule((p) => ({ ...p, classification: e.target.value }))}>
              <option value="prohibited">Prohibited</option>
              <option value="requires_review">Requires Review</option>
            </select>
          </div>
          <div>
            <label className="field-label">Customer Reason</label>
            <input className="input" required placeholder="Alcohol-based fragrances require DG clearance." value={newRule.reason} onChange={(e) => setNewRule((p) => ({ ...p, reason: e.target.value }))} />
          </div>
          <button type="submit" className="btn btn-primary btn-sm"><Plus size={14} /> Add</button>
        </form>
      </div>

      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Retailer / Source</th>
              <th>Quoted vs Observed</th>
              <th>Weight &amp; Provenance</th>
              <th>Eligibility</th>
            </tr>
          </thead>
          <tbody>
            {data.products.map((p) => (
              <tr key={p.id}>
                <td>
                  <strong>{p.name}</strong>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{p.brand} · {p.pack_size}</div>
                </td>
                <td style={{ fontSize: 12.5 }}>{p.retailer_name} → {p.procurement_retailer}</td>
                <td className="mono">
                  <strong>{formatGbp(p.quoted_price_gbp)}</strong>{' '}
                  <span style={{ color: 'var(--ink-muted)', fontSize: 11.5 }}>(obs. {formatGbp(p.observed_retailer_price_gbp)})</span>
                </td>
                <td>
                  <span className="mono">{p.effective_gross_kg.toFixed(2)} kg</span>{' '}
                  {p.weight_verified && <span className="pill pill-ok" style={{ fontSize: 10 }}>Hub Verified</span>}
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{p.data_provenance}</div>
                </td>
                <td>
                  <span className={`pill ${p.eligibility_status === 'allowed' ? 'pill-ok' : p.eligibility_status === 'prohibited' ? 'pill-danger' : 'pill-warn'}`}>
                    {formatStatusLabel(p.eligibility_status)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const CmsCustomers: React.FC = () => {
  const [customers, setCustomers] = useState<any[]>([]);
  useEffect(() => {
    api<{ customers: any[] }>('/api/admin/customers').then((r) => setCustomers(r.customers));
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>Customer Directory</h2>
          <p>Lagos households and UK diaspora gifters, lifetime spending, saved Lagos zones, and support notes.</p>
        </div>
      </div>

      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Segment</th>
              <th>Orders</th>
              <th>Total Spend</th>
              <th>Saved Lagos Zones</th>
              <th>Support Notes</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.id}>
                <td>
                  <strong>{c.full_name}</strong>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{c.email} · {c.phone}</div>
                </td>
                <td><span className="pill pill-neutral">{c.segment}</span></td>
                <td className="mono">{c.orderCount}</td>
                <td className="mono">
                  <strong>{formatGbp(c.totalSpentGbp)}</strong>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{formatNgn(c.totalSpentNgn)}</div>
                </td>
                <td style={{ fontSize: 12.5 }}>
                  {c.saved_addresses.map((a: any) => a.zone).join(', ')}
                </td>
                <td style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>{c.support_notes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const CmsFinance: React.FC<{ onNotify: (msg: string) => void }> = ({ onNotify }) => {
  const [data, setData] = useState<{ ledger: any[]; payments: any[]; refunds: any[] }>({ ledger: [], payments: [], refunds: [] });

  const load = async () => {
    const res = await api<{ ledger: any[]; payments: any[]; refunds: any[] }>('/api/admin/finance');
    setData(res);
  };

  useEffect(() => {
    load();
  }, []);

  const verifyPayment = async (pay: any) => {
    await api(`/api/admin/payments/${pay.id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ receivedAmount: pay.expected_amount, note: 'Reconciled against Providus NIP settlement' }),
    });
    onNotify(`Verified ${pay.reference}! Order ${pay.order_number} released into UK procurement.`);
    await load();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>Financial Reconciliation &amp; Order Profitability</h2>
          <p>Verify NGN bank transfers, audit order-level contribution margins in GBP &amp; NGN, and model unit economics.</p>
        </div>
        <a className="btn btn-secondary btn-sm" href="/api/admin/finance/export.csv" download>
          <Download size={14} /> Export Accounting CSV
        </a>
      </div>

      {/* Bank Transfer & Payment Verification */}
      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Payment Ref</th>
              <th>Order &amp; Customer</th>
              <th>Method</th>
              <th>Expected</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {data.payments.map((p) => (
              <tr key={p.id}>
                <td className="mono" style={{ fontWeight: 600 }}>{p.reference}</td>
                <td>{p.order_number} · {p.customer_name}</td>
                <td>{formatStatusLabel(p.method)}{p.virtual_account_number ? ` (${p.virtual_account_number})` : ''}</td>
                <td className="mono">
                  {p.currency === 'GBP' ? formatGbp(p.expected_amount) : formatNgn(p.expected_amount)}
                </td>
                <td>
                  <span className={`pill ${p.status === 'verified' ? 'pill-ok' : 'pill-warn'}`}>
                    {formatStatusLabel(p.status)}
                  </span>
                </td>
                <td>
                  {p.status === 'pending_verification' ? (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => verifyPayment(p)}>
                      <CheckCircle2 size={13} /> Verify Transfer
                    </button>
                  ) : (
                    <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Reconciled</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Contribution Margin Ledger */}
      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Order</th>
              <th>Total Paid</th>
              <th>25% Fee</th>
              <th>Retained Savings</th>
              <th>Freight Surplus</th>
              <th>Costs (Fee+UK+Pack+Lab)</th>
              <th>Contribution</th>
            </tr>
          </thead>
          <tbody>
            {data.ledger.map((o) => (
              <tr key={o.id}>
                <td className="mono" style={{ fontWeight: 700 }}>{o.order_number}</td>
                <td className="mono">{formatGbp(o.total_gbp)}</td>
                <td className="mono">{formatGbp(o.service_charge_gbp)}</td>
                <td className="mono" style={{ color: 'var(--status-ok)' }}>+{formatGbp(o.procurement_savings_gbp || 0)}</td>
                <td className="mono">{o.freightSurplusGbp >= 0 ? '+' : ''}{formatGbp(o.freightSurplusGbp)}</td>
                <td className="mono" style={{ color: 'var(--status-danger)' }}>
                  −{formatGbp((o.payment_fee_gbp || 0) + (o.uk_delivery_cost_gbp || 0) + (o.packaging_cost_gbp || 0) + (o.labour_cost_gbp || 0))}
                </td>
                <td className="mono" style={{ fontWeight: 700, color: o.contributionGbp >= 0 ? 'var(--brand-forest)' : 'var(--status-danger)' }}>
                  {formatGbp(o.contributionGbp)} ({o.marginPct}%)
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <UnitEconomicsSimulator />
    </div>
  );
};

export const CmsSettings: React.FC<{ onSaved: () => Promise<void>; onNotify: (msg: string) => void }> = ({
  onSaved,
  onNotify,
}) => {
  const [settings, setSettings] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const res = await api<{ settings: any; auditLogs: any[] }>('/api/admin/settings');
    setSettings(res.settings);
    setAuditLogs(res.auditLogs);
  };

  useEffect(() => {
    load();
  }, []);

  if (!settings) return null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify(settings) });
      onNotify('Commercial settings saved & audited. Storefront quotations updated immediately.');
      await onSaved();
      await load();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2>Commercial Settings &amp; Audit Log</h2>
          <p>Configure live pricing parameters, FX rate, tolerance absorption thresholds, and UK-to-Lagos dispatch days.</p>
        </div>
      </div>

      <form onSubmit={save} className="surface-card" style={{ padding: 24 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 14 }}>
          <div>
            <label className="field-label">Minimum Order (£)</label>
            <input type="number" className="input mono" value={settings.min_order_gbp} onChange={(e) => setSettings({ ...settings, min_order_gbp: Number(e.target.value) })} />
          </div>
          <div>
            <label className="field-label">Service Charge (decimal, 0.25 = 25%)</label>
            <input type="number" step="0.01" className="input mono" value={settings.service_charge_rate} onChange={(e) => setSettings({ ...settings, service_charge_rate: Number(e.target.value) })} />
          </div>
          <div>
            <label className="field-label">Base Freight (£/kg)</label>
            <input type="number" step="0.25" className="input mono" value={settings.base_freight_per_kg_gbp} onChange={(e) => setSettings({ ...settings, base_freight_per_kg_gbp: Number(e.target.value) })} />
          </div>
          <div>
            <label className="field-label">NGN per GBP Exchange Rate</label>
            <input type="number" step="5" className="input mono" value={settings.gbp_to_ngn_rate} onChange={(e) => setSettings({ ...settings, gbp_to_ngn_rate: Number(e.target.value) })} />
          </div>
          <div>
            <label className="field-label">FX Spread (%)</label>
            <input type="number" step="0.25" className="input mono" value={settings.exchange_spread_pct} onChange={(e) => setSettings({ ...settings, exchange_spread_pct: Number(e.target.value) })} />
          </div>
          <div>
            <label className="field-label">Price Absorption Threshold (£)</label>
            <input type="number" step="0.25" className="input mono" value={settings.price_absorption_limit_gbp} onChange={(e) => setSettings({ ...settings, price_absorption_limit_gbp: Number(e.target.value) })} />
          </div>
          <div>
            <label className="field-label">Weight Absorption Threshold (£)</label>
            <input type="number" step="0.25" className="input mono" value={settings.weight_absorption_limit_gbp} onChange={(e) => setSettings({ ...settings, weight_absorption_limit_gbp: Number(e.target.value) })} />
          </div>
          <div>
            <label className="field-label">Quote Validity (minutes)</label>
            <input type="number" className="input mono" value={settings.quote_validity_minutes} onChange={(e) => setSettings({ ...settings, quote_validity_minutes: Number(e.target.value) })} />
          </div>
        </div>

        <div style={{ marginTop: 18 }}>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={15} /> {saving ? 'Saving...' : 'Save Commercial Settings'}
          </button>
        </div>
      </form>

      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Time</th>
              <th>Actor &amp; Role</th>
              <th>Action</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {auditLogs.map((a) => (
              <tr key={a.id}>
                <td className="mono" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>{a.created_at.slice(0, 16).replace('T', ' ')}</td>
                <td><strong>{a.actor}</strong> <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>({a.role})</span></td>
                <td className="mono" style={{ fontSize: 12 }}>{a.action}</td>
                <td style={{ fontSize: 12.5 }}>{a.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
