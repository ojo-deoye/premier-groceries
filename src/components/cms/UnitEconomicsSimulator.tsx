import React, { useState } from 'react';
import { RotateCcw, Calculator } from 'lucide-react';
import { formatGbp, formatNgn } from '../../api';

const DEFAULTS = {
  subtotal: 100,
  serviceRatePct: 25,
  estWeightKg: 5.5,
  savingsPct: 3,
  customerFreightRate: 6.5,
  actualFreightRate: 6.5,
  actualWeightKg: 5.5,
  paymentFeePct: 1.5,
  ukDelivery: 2.0,
  packaging: 1.5,
  labour: 5.0,
  unrecoveredClearance: 0.0,
  fxRate: 2000,
};

export const UnitEconomicsSimulator: React.FC = () => {
  const [v, setV] = useState(DEFAULTS);

  const setNum = (key: keyof typeof DEFAULTS, raw: string) => {
    setV((prev) => ({ ...prev, [key]: Number(raw) || 0 }));
  };

  const serviceFee = (v.subtotal * v.serviceRatePct) / 100;
  const estFreight = v.estWeightKg * v.customerFreightRate;
  const customerPaysGbp = v.subtotal + serviceFee + estFreight;
  const customerPaysNgn = customerPaysGbp * v.fxRate;

  const retailerSavings = (v.subtotal * v.savingsPct) / 100;
  const actualFreightCost = v.actualWeightKg * v.actualFreightRate;
  const freightSurplus = estFreight - actualFreightCost;
  const paymentProcessing = (customerPaysGbp * v.paymentFeePct) / 100;

  const contributionGbp =
    serviceFee +
    retailerSavings +
    freightSurplus -
    paymentProcessing -
    v.ukDelivery -
    v.packaging -
    v.labour -
    v.unrecoveredClearance;

  const contributionMarginPct = customerPaysGbp > 0 ? (contributionGbp / customerPaysGbp) * 100 : 0;

  return (
    <div className="surface-card" style={{ padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ fontSize: 22, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Calculator size={20} color="#143628" /> Premier Groceries Unit Economics Simulator
          </h3>
          <p style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 2 }}>
            Model service revenue, retained retailer savings, freight variance, physical shopping labour, and order contribution margin.
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setV(DEFAULTS)}>
          <RotateCcw size={14} /> Reset Assumptions
        </button>
      </div>

      <div className="two-col">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label className="field-label">Product Subtotal (£)</label>
            <input type="number" className="input mono" value={v.subtotal} onChange={(e) => setNum('subtotal', e.target.value)} />
          </div>
          <div>
            <label className="field-label">Service Charge (%)</label>
            <input type="number" className="input mono" value={v.serviceRatePct} onChange={(e) => setNum('serviceRatePct', e.target.value)} />
          </div>
          <div>
            <label className="field-label">Est. Chargeable Weight (kg)</label>
            <input type="number" step="0.1" className="input mono" value={v.estWeightKg} onChange={(e) => setNum('estWeightKg', e.target.value)} />
          </div>
          <div>
            <label className="field-label">Retailer Savings (%)</label>
            <input type="number" step="0.5" className="input mono" value={v.savingsPct} onChange={(e) => setNum('savingsPct', e.target.value)} />
          </div>
          <div>
            <label className="field-label">Customer Freight (£/kg)</label>
            <input type="number" step="0.25" className="input mono" value={v.customerFreightRate} onChange={(e) => setNum('customerFreightRate', e.target.value)} />
          </div>
          <div>
            <label className="field-label">Actual Carrier Rate (£/kg)</label>
            <input type="number" step="0.25" className="input mono" value={v.actualFreightRate} onChange={(e) => setNum('actualFreightRate', e.target.value)} />
          </div>
          <div>
            <label className="field-label">Actual Shipment Weight (kg)</label>
            <input type="number" step="0.1" className="input mono" value={v.actualWeightKg} onChange={(e) => setNum('actualWeightKg', e.target.value)} />
          </div>
          <div>
            <label className="field-label">Payment Processing (%)</label>
            <input type="number" step="0.1" className="input mono" value={v.paymentFeePct} onChange={(e) => setNum('paymentFeePct', e.target.value)} />
          </div>
          <div>
            <label className="field-label">UK Retailer Delivery (£)</label>
            <input type="number" step="0.5" className="input mono" value={v.ukDelivery} onChange={(e) => setNum('ukDelivery', e.target.value)} />
          </div>
          <div>
            <label className="field-label">Packaging (£)</label>
            <input type="number" step="0.25" className="input mono" value={v.packaging} onChange={(e) => setNum('packaging', e.target.value)} />
          </div>
          <div>
            <label className="field-label">Shopping &amp; Handling Labour (£)</label>
            <input type="number" step="0.5" className="input mono" value={v.labour} onChange={(e) => setNum('labour', e.target.value)} />
          </div>
          <div>
            <label className="field-label">NGN per GBP Rate</label>
            <input type="number" step="10" className="input mono" value={v.fxRate} onChange={(e) => setNum('fxRate', e.target.value)} />
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ background: 'var(--brand-forest)', color: '#fff', padding: 20, borderRadius: 16 }}>
            <div style={{ fontSize: 12, opacity: 0.78, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Customer Pays
            </div>
            <div className="mono" style={{ fontSize: 30, fontWeight: 700, marginTop: 4 }}>
              {formatGbp(customerPaysGbp)}
            </div>
            <div className="mono" style={{ fontSize: 15, opacity: 0.88 }}>
              {formatNgn(customerPaysNgn)} at ₦{v.fxRate.toLocaleString()}/£1
            </div>
            <div style={{ display: 'flex', gap: 16, marginTop: 12, fontSize: 12.5, opacity: 0.85, flexWrap: 'wrap' }}>
              <span>Products: {formatGbp(v.subtotal)}</span>
              <span>Service: {formatGbp(serviceFee)}</span>
              <span>Freight: {formatGbp(estFreight)}</span>
            </div>
          </div>

          <div style={{ background: 'var(--bg-canvas)', padding: 18, borderRadius: 16, border: '1px solid var(--border-subtle)' }}>
            <strong style={{ fontSize: 14, display: 'block', marginBottom: 10 }}>Premier Groceries Economics</strong>
            <div className="quote-summary-table">
              <div className="quote-line">
                <span>Service fee revenue</span>
                <span className="mono" style={{ color: 'var(--status-ok)' }}>+{formatGbp(serviceFee)}</span>
              </div>
              <div className="quote-line">
                <span>Retailer price savings (retained)</span>
                <span className="mono" style={{ color: 'var(--status-ok)' }}>+{formatGbp(retailerSavings)}</span>
              </div>
              <div className="quote-line">
                <span>Freight surplus / shortfall</span>
                <span className="mono" style={{ color: freightSurplus >= 0 ? 'var(--status-ok)' : 'var(--status-danger)' }}>
                  {freightSurplus >= 0 ? '+' : '−'}{formatGbp(Math.abs(freightSurplus))}
                </span>
              </div>
              <div className="quote-line">
                <span>Payment processing ({v.paymentFeePct}%)</span>
                <span className="mono" style={{ color: 'var(--status-danger)' }}>−{formatGbp(paymentProcessing)}</span>
              </div>
              <div className="quote-line">
                <span>UK delivery + packaging + labour</span>
                <span className="mono" style={{ color: 'var(--status-danger)' }}>
                  −{formatGbp(v.ukDelivery + v.packaging + v.labour + v.unrecoveredClearance)}
                </span>
              </div>
              <div className="quote-line total">
                <span>Contribution per order</span>
                <span className="mono" style={{ color: contributionGbp >= 0 ? 'var(--brand-forest)' : 'var(--status-danger)' }}>
                  {formatGbp(contributionGbp)} ({contributionMarginPct.toFixed(1)}%)
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
