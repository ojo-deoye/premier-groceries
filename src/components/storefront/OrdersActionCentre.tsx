import React, { useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  XCircle,
  Package,
  Clock,
  ArrowRight,
  Plane,
  Truck,
} from 'lucide-react';
import type { CommercialSettings, Currency, CustomerDecision } from '../../types';
import { api, formatGbp, formatMoney, formatNgn, formatStatusLabel, ORDER_STAGE_FLOW } from '../../api';

interface OrdersActionCentreProps {
  customerId: string;
  settings: CommercialSettings;
  currency: Currency;
  onDecisionResolved: () => Promise<void>;
}

export const OrdersActionCentre: React.FC<OrdersActionCentreProps> = ({
  customerId,
  settings,
  currency,
  onDecisionResolved,
}) => {
  const [orders, setOrders] = useState<any[]>([]);
  const [decisions, setDecisions] = useState<CustomerDecision[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actingId, setActingId] = useState<string | null>(null);

  const fx = settings.gbp_to_ngn_rate * (1 + settings.exchange_spread_pct / 100);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [ordRes, decRes] = await Promise.all([
        api<{ orders: any[] }>(`/api/orders?customerId=${customerId}`),
        api<{ decisions: CustomerDecision[] }>(`/api/decisions?customerId=${customerId}`),
      ]);
      setOrders(ordRes.orders);
      setDecisions(decRes.decisions);
    } catch (err: any) {
      setError(err.message || 'Unable to load orders and Action Centre.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [customerId]);

  const handleDecision = async (id: string, action: 'approved' | 'rejected') => {
    setActingId(id);
    try {
      await api(`/api/decisions/${id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await loadData();
      await onDecisionResolved();
    } finally {
      setActingId(null);
    }
  };

  const pendingDecisions = decisions.filter((d) => d.status === 'pending');

  if (error) {
    return (
      <div className="info-callout red" role="alert">
        <XCircle size={18} style={{ flexShrink: 0 }} />
        <span style={{ flex: 1 }}>{error}</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={loadData}>Retry</button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="surface-card" style={{ padding: 48, textAlign: 'center', color: 'var(--ink-muted)' }}>
        Loading your orders and Action Centre...
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      {/* Customer Action Centre (PRD §15.3) */}
      <section>
        <div className="section-header">
          <div>
            <h2 style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <BellRing size={24} color="#B45A38" /> Customer Action Centre
            </h2>
            <p>
              Approve substitutions, completed manual quotations, or material freight adjustments here — we never substitute or charge extra without your consent.
            </p>
          </div>
          <span className={`pill ${pendingDecisions.length ? 'pill-warn' : 'pill-ok'}`}>
            {pendingDecisions.length} pending decision{pendingDecisions.length === 1 ? '' : 's'}
          </span>
        </div>

        {pendingDecisions.length === 0 ? (
          <div className="info-callout green">
            <CheckCircle2 size={18} />
            <span>You&apos;re all caught up — no substitutions, manual quotes, or adjustments currently need your approval.</span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {pendingDecisions.map((d) => (
              <div
                key={d.id}
                className="surface-card"
                style={{ padding: 22, borderColor: '#E5C687', background: '#FFFDFA' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
                  <div>
                    <span className="pill pill-warn" style={{ marginBottom: 6 }}>
                      {formatStatusLabel(d.decision_type)} {d.order_number ? `· ${d.order_number}` : ''}
                    </span>
                    <h3 style={{ fontSize: 20 }}>{d.title}</h3>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    <Clock size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    48h approval window
                  </div>
                </div>

                <p style={{ fontSize: 14, color: 'var(--ink-secondary)', marginBottom: 14 }}>{d.summary}</p>

                {(d.original_item || d.proposed_item) && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: d.original_item ? '1fr auto 1fr' : '1fr',
                      gap: 12,
                      alignItems: 'center',
                      background: 'var(--bg-canvas)',
                      padding: 14,
                      borderRadius: 12,
                      marginBottom: 14,
                    }}
                  >
                    {d.original_item && (
                      <div>
                        <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'var(--ink-muted)', fontWeight: 700 }}>
                          Original Item
                        </div>
                        <strong style={{ fontSize: 14 }}>{d.original_item.title}</strong>
                        <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                          {d.original_item.variant} · {formatGbp(d.original_item.priceGbp)}
                        </div>
                      </div>
                    )}
                    {d.original_item && <ArrowRight size={18} color="#787E77" />}
                    {d.proposed_item && (
                      <div>
                        <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'var(--status-ok)', fontWeight: 700 }}>
                          Proposed / Quoted Item
                        </div>
                        <strong style={{ fontSize: 14 }}>{d.proposed_item.title}</strong>
                        <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                          {d.proposed_item.variant} · {formatGbp(d.proposed_item.priceGbp)}
                          {d.proposed_item.absorbedGbp > 0 && (
                            <span style={{ color: 'var(--status-ok)', fontWeight: 600 }}>
                              {' '}
                              (£{d.proposed_item.absorbedGbp.toFixed(2)} absorbed by Premier Groceries)
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', gap: 14, fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                    <span>
                      Price difference:{' '}
                      <strong className="mono">
                        {d.price_diff_gbp === 0
                          ? '£0.00 (No extra charge)'
                          : `${formatGbp(d.price_diff_gbp)} (${formatNgn(d.price_diff_gbp * fx)})`}
                      </strong>
                    </span>
                    {d.delivery_impact && <span>Delivery: <strong>{d.delivery_impact}</strong></span>}
                  </div>

                  <div style={{ display: 'flex', gap: 10 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={actingId === d.id}
                      onClick={() => handleDecision(d.id, 'approved')}
                    >
                      <CheckCircle2 size={15} />
                      {d.decision_type === 'manual_quotation' ? 'Approve & Add to Basket' : 'Approve'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={actingId === d.id}
                      onClick={() => handleDecision(d.id, 'rejected')}
                    >
                      <XCircle size={15} />
                      {d.decision_type === 'substitution' ? 'Decline & Refund Item' : 'Decline'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Order Tracking (PRD §16) */}
      <section>
        <div className="section-header">
          <div>
            <h2>Order Tracking &amp; History</h2>
            <p>End-to-end visibility from London retailer procurement to Park Royal hub consolidation and Lagos delivery.</p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {orders.map((ord) => {
            const currentIdx = ORDER_STAGE_FLOW.findIndex((s) => s.key === ord.order_status);
            const activeStageIdx = currentIdx >= 0 ? currentIdx : 2;

            return (
              <div key={ord.id} className="surface-card" style={{ padding: 24 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <h3 className="mono" style={{ fontSize: 21 }}>{ord.order_number}</h3>
                      <span
                        className={`pill ${
                          ord.order_status === 'delivered'
                            ? 'pill-ok'
                            : ord.order_status === 'action_required'
                            ? 'pill-warn'
                            : 'pill-neutral'
                        }`}
                      >
                        {formatStatusLabel(ord.order_status)}
                      </span>
                      <span className={`pill ${ord.payment_status === 'verified' ? 'pill-ok' : 'pill-warn'}`}>
                        Payment: {formatStatusLabel(ord.payment_status)}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 4 }}>
                      Delivering to <strong>{ord.recipient_name}</strong> · {ord.delivery_address} ({ord.lagos_zone}) · ETA{' '}
                      <strong>{ord.estimated_delivery_window}</strong>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div className="mono" style={{ fontSize: 18, fontWeight: 700, color: 'var(--brand-forest)' }}>
                      {ord.payment_currency === 'GBP' ? formatGbp(ord.total_gbp) : formatNgn(ord.total_ngn)}
                    </div>
                    <div className="mono" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                      Locked FX ₦{ord.exchange_rate_locked.toLocaleString()}/£ · {ord.estimated_chargeable_kg} kg est.
                    </div>
                  </div>
                </div>

                {/* 11-Stage Milestone Bar */}
                <div className="tracker-steps" style={{ marginTop: 14 }}>
                  {ORDER_STAGE_FLOW.map((st, idx) => (
                    <div
                      key={st.key}
                      className={`tracker-step ${
                        idx < activeStageIdx ? 'done' : idx === activeStageIdx ? 'current' : ''
                      }`}
                    >
                      <div className="tracker-bar" />
                      <span>{st.label}</span>
                    </div>
                  ))}
                </div>

                {/* Package & Lagos Delivery Info */}
                {(ord.package || ord.delivery) && (
                  <div
                    style={{
                      display: 'flex',
                      gap: 18,
                      flexWrap: 'wrap',
                      marginTop: 10,
                      padding: '10px 14px',
                      background: 'var(--bg-canvas)',
                      borderRadius: 10,
                      fontSize: 12.5,
                    }}
                  >
                    {ord.package && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Plane size={14} color="#143628" />
                        Package <strong className="mono">{ord.package.package_code}</strong> · Actual{' '}
                        <strong className="mono">{ord.package.chargeable_weight_kg} kg</strong>
                      </span>
                    )}
                    {ord.delivery && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Truck size={14} color="#143628" />
                        Lagos Dispatch: <strong>{ord.delivery.delivery_partner}</strong> ({ord.delivery.local_tracking_ref})
                        {ord.delivery.proof_of_delivery && ` · POD: ${ord.delivery.proof_of_delivery}`}
                      </span>
                    )}
                  </div>
                )}

                {/* Per-Item Statuses */}
                <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
                  {ord.items.map((it: any) => (
                    <div
                      key={it.id}
                      style={{
                        display: 'flex',
                        gap: 10,
                        padding: 10,
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 10,
                        alignItems: 'center',
                      }}
                    >
                      <img
                        src={it.image_url}
                        alt={it.title}
                        style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover' }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {it.quantity}× {it.title}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                          {it.retailer_name} · {formatMoney(it.quoted_unit_price_gbp * it.quantity, fx, currency)}
                        </div>
                        <span
                          className={`pill ${
                            it.item_status === 'received_at_hub' || it.item_status === 'packed'
                              ? 'pill-ok'
                              : it.item_status === 'substitution_pending'
                              ? 'pill-warn'
                              : it.item_status === 'refunded'
                              ? 'pill-danger'
                              : 'pill-neutral'
                          }`}
                          style={{ marginTop: 4, fontSize: 10.5, padding: '2px 8px' }}
                        >
                          <Package size={10} /> {formatStatusLabel(it.item_status)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {ord.refunds?.length > 0 && (
                  <div className="info-callout green" style={{ marginTop: 12, fontSize: 12.5 }}>
                    <CheckCircle2 size={15} />
                    <span>
                      Refund recorded: {ord.refunds.map((r: any) => `${formatGbp(r.amount_gbp)} (${formatNgn(r.amount_ngn)}) — ${r.reason}`).join('; ')}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
