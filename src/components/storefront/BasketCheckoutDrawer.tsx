import React, { useState } from 'react';
import {
  X,
  Trash2,
  Bookmark,
  Clock,
  ShieldCheck,
  AlertTriangle,
  CreditCard,
  Building2,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import type { BasketPayload, CommercialSettings, Currency, Customer, SavedList } from '../../types';
import { api, formatGbp, formatMoney, formatNgn, formatSecondaryMoney } from '../../api';

interface BasketCheckoutDrawerProps {
  open: boolean;
  onClose: () => void;
  customer: Customer;
  settings: CommercialSettings;
  currency: Currency;
  setCurrency: (c: Currency) => void;
  basket: BasketPayload;
  savedLists: SavedList[];
  selectedZone: string;
  setSelectedZone: (z: string) => void;
  onUpdateQty: (itemId: string, qty: number) => Promise<void>;
  onRemoveItem: (itemId: string) => Promise<void>;
  onSaveList: (name: string) => Promise<void>;
  onReorderList: (listId: string) => Promise<void>;
  onOrderCompleted: (orderNumber: string) => Promise<void>;
}

export const BasketCheckoutDrawer: React.FC<BasketCheckoutDrawerProps> = ({
  open,
  onClose,
  customer,
  settings,
  currency,
  setCurrency,
  basket,
  savedLists,
  selectedZone,
  setSelectedZone,
  onUpdateQty,
  onRemoveItem,
  onSaveList,
  onReorderList,
  onOrderCompleted,
}) => {
  const [step, setStep] = useState<'basket' | 'checkout' | 'confirmed'>('basket');
  const [listName, setListName] = useState('');
  const [showSaveForm, setShowSaveForm] = useState(false);

  const defaultAddr = customer.saved_addresses?.[0];
  const [recipientName, setRecipientName] = useState(defaultAddr?.recipient || customer.full_name);
  const [recipientPhone, setRecipientPhone] = useState(defaultAddr?.phone || customer.phone);
  const [deliveryAddress, setDeliveryAddress] = useState(
    defaultAddr?.address || '14 Bourdillon Road, Ikoyi, Lagos'
  );
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [substitutionPreference, setSubstitutionPreference] = useState('ask_first');
  const [paymentMethod, setPaymentMethod] = useState<'paystack_card' | 'bank_transfer' | 'gbp_card'>('paystack_card');
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [confirmation, setConfirmation] = useState<{ order: any; payment: any } | null>(null);

  if (!open) return null;

  const q = basket.quotation;
  const fx = q.effectiveFxRate;
  const eligibleItems = basket.items.filter((i) => i.item_state === 'eligible');
  const pendingItems = basket.items.filter((i) => i.item_state === 'pending_quote');

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError('');
    setSubmitting(true);
    try {
      const res = await api<{ order: any; payment: any }>('/api/checkout', {
        method: 'POST',
        body: JSON.stringify({
          customerId: customer.id,
          recipientName,
          recipientPhone,
          deliveryAddress,
          lagosZone: selectedZone,
          deliveryInstructions,
          substitutionPreference,
          paymentCurrency: paymentMethod === 'gbp_card' ? 'GBP' : currency,
          paymentMethod,
          acceptedTerms,
          idempotencyKey: `chk_${customer.id}_${Date.now()}`,
        }),
      });
      setConfirmation(res);
      setStep('confirmed');
      await onOrderCompleted(res.order.order_number);
    } catch (err: any) {
      setCheckoutError(err.message || 'Checkout failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="basket-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <h3 style={{ fontSize: 22 }}>
              {step === 'basket'
                ? 'Universal Multi-Retailer Basket'
                : step === 'checkout'
                ? 'Premier Checkout'
                : 'Order Placed'}
            </h3>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              Quote valid for {q.quoteValidityMinutes} mins · FX ₦{Math.round(fx).toLocaleString()}/£1
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close basket">
            <X size={20} />
          </button>
        </div>

        <div className="drawer-body">
          {step === 'basket' && (
            <>
              {/* £50 Minimum Order Enforcement */}
              <div className="min-progress-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                  <strong>£{q.minOrderGbp.toFixed(0)} Minimum Product Subtotal</strong>
                  <span className="mono" style={{ fontWeight: 600 }}>
                    {formatGbp(q.productSubtotalGbp)} / {formatGbp(q.minOrderGbp)}
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className={`progress-fill ${q.meetsMinimum ? '' : 'short'}`}
                    style={{ width: `${q.progressPct}%` }}
                  />
                </div>
                <div style={{ fontSize: 12, color: q.meetsMinimum ? 'var(--status-ok)' : 'var(--brand-terracotta)', marginTop: 6 }}>
                  {q.meetsMinimum
                    ? 'Minimum order reached! Ready to pay in NGN or GBP.'
                    : `Add ${formatGbp(q.shortfallGbp)} (${formatNgn(q.shortfallNgn)}) more in eligible products. Pending quotes, service fees & freight do not count toward the £50 minimum.`}
                </div>
              </div>

              {/* Delivery Schedule & Longer-Lead Item Notice (PRD §13.3) */}
              {eligibleItems.length > 0 && (
                <div className="info-callout green" style={{ fontSize: 12.5 }}>
                  <Clock size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ flex: 1 }}>
                    <strong>Estimated Lagos Delivery: {q.delivery.deliveryWindow}</strong>
                    <div>
                      Scheduled for <strong>{q.delivery.dispatchLabel}</strong> UK air dispatch to{' '}
                      <select
                        value={selectedZone}
                        onChange={(e) => setSelectedZone(e.target.value)}
                        style={{
                          border: 'none',
                          background: 'rgba(20,54,40,0.08)',
                          borderRadius: 6,
                          padding: '2px 6px',
                          fontWeight: 600,
                          color: 'var(--brand-forest)',
                        }}
                      >
                        {settings.lagos_zones.map((z) => (
                          <option key={z.name} value={z.name}>
                            {z.name} {z.includedInBase ? '(Included)' : `(+£${z.feeGbp})`}
                          </option>
                        ))}
                      </select>
                    </div>
                    {q.delivery.extendingItems.length > 0 && (
                      <div style={{ marginTop: 6, color: '#7D510D' }}>
                        <strong>Extends delivery window:</strong>{' '}
                        {q.delivery.extendingItems.map((ex) => (
                          <span key={ex.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginRight: 8 }}>
                            {ex.title} ({ex.leadDays}d UK)
                            <button
                              type="button"
                              style={{
                                border: 'none',
                                background: 'none',
                                textDecoration: 'underline',
                                color: 'var(--brand-terracotta)',
                                fontSize: 11.5,
                                padding: 0,
                              }}
                              onClick={() => onRemoveItem(ex.id)}
                            >
                              Remove to ship sooner
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Eligible Items */}
              {eligibleItems.length === 0 ? (
                <div className="surface-card" style={{ padding: 28, textAlign: 'center', color: 'var(--ink-muted)' }}>
                  Your universal basket is empty. Search UK stores, paste product links, upload a screenshot, or chat with your personal shopper.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {eligibleItems.map((item) => (
                    <div key={item.id} className="basket-item-row">
                      <img src={item.image_url} alt={item.title} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                          <strong style={{ fontSize: 13.5, lineHeight: 1.3 }}>{item.title}</strong>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: 4 }}
                            onClick={() => onRemoveItem(item.id)}
                            aria-label="Remove item"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                          {item.retailer_name} ·{' '}
                          {item.procurement_method === 'physical' ? 'London Runner' : 'Online'} ·{' '}
                          via {item.discovery_method.replace('_', ' ')} ·{' '}
                          <span className="mono">{(item.estimated_unit_gross_kg * item.quantity).toFixed(2)} kg</span>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                          <div className="qty-stepper">
                            <button type="button" onClick={() => onUpdateQty(item.id, item.quantity - 1)}>
                              −
                            </button>
                            <span>{item.quantity}</span>
                            <button type="button" onClick={() => onUpdateQty(item.id, item.quantity + 1)}>
                              +
                            </button>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div className="mono" style={{ fontWeight: 700, fontSize: 14, color: 'var(--brand-forest)' }}>
                              {formatMoney(item.quoted_unit_price_gbp * item.quantity, fx, currency)}
                            </div>
                            <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                              {formatSecondaryMoney(item.quoted_unit_price_gbp * item.quantity, fx, currency)}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Pending Verification Section (PRD §10.2) */}
              {pendingItems.length > 0 && (
                <div>
                  <div className="field-label" style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--status-warn)' }}>
                    <AlertTriangle size={14} /> Pending Verification / Manual Quotation ({pendingItems.length})
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 8 }}>
                    You can check out with your eligible items now — pending items stay saved here until quoted in your Action Centre.
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {pendingItems.map((item) => (
                      <div key={item.id} className="basket-item-row" style={{ borderColor: '#ECD7A8', background: 'var(--bg-amber-tint)' }}>
                        <img src={item.image_url} alt={item.title} />
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <strong style={{ fontSize: 13 }}>{item.title}</strong>
                            <button type="button" className="btn btn-ghost btn-sm" style={{ padding: 3 }} onClick={() => onRemoveItem(item.id)}>
                              <Trash2 size={13} />
                            </button>
                          </div>
                          <div style={{ fontSize: 11.5, color: '#7D510D', marginTop: 2 }}>
                            {item.eligibility_reason || 'Awaiting manual UK price & weight verification.'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Saved Shopping Lists (PRD §10.3) */}
              <div className="surface-card" style={{ padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <strong style={{ fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Bookmark size={14} /> Saved Monthly Lists
                  </strong>
                  {eligibleItems.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setShowSaveForm((s) => !s)}
                    >
                      Save Current Basket
                    </button>
                  )}
                </div>

                {showSaveForm && (
                  <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                    <input
                      className="input"
                      placeholder="e.g. Monthly Lagos Pantry"
                      value={listName}
                      onChange={(e) => setListName(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={async () => {
                        if (!listName.trim()) return;
                        await onSaveList(listName);
                        setListName('');
                        setShowSaveForm(false);
                      }}
                    >
                      Save
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {savedLists.map((sl) => (
                    <div
                      key={sl.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 12.5,
                        padding: '6px 8px',
                        background: 'var(--bg-canvas)',
                        borderRadius: 8,
                      }}
                    >
                      <span>
                        <strong>{sl.name}</strong> ({sl.items.length} products)
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ padding: '4px 10px', fontSize: 11.5 }}
                        onClick={() => onReorderList(sl.id)}
                      >
                        <RefreshCw size={12} /> Refresh &amp; Load
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {step === 'checkout' && (
            <form id="checkout-form" onSubmit={handleCheckout} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {checkoutError && (
                <div className="info-callout red">
                  <AlertTriangle size={16} /> <span>{checkoutError}</span>
                </div>
              )}

              <div className="surface-card" style={{ padding: 16 }}>
                <div className="field-label">Saved Lagos Addresses</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                  {customer.saved_addresses.map((addr) => (
                    <button
                      key={addr.label}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setRecipientName(addr.recipient);
                        setRecipientPhone(addr.phone);
                        setDeliveryAddress(addr.address);
                        setSelectedZone(addr.zone);
                      }}
                    >
                      {addr.label}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label className="field-label">Recipient Name *</label>
                    <input className="input" required value={recipientName} onChange={(e) => setRecipientName(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">Recipient Phone *</label>
                    <input className="input" required value={recipientPhone} onChange={(e) => setRecipientPhone(e.target.value)} />
                  </div>
                </div>

                <div style={{ marginTop: 10 }}>
                  <label className="field-label">Lagos Delivery Address *</label>
                  <input className="input" required value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10 }}>
                  <div>
                    <label className="field-label">Lagos Delivery Zone</label>
                    <select className="select" value={selectedZone} onChange={(e) => setSelectedZone(e.target.value)}>
                      {settings.lagos_zones.map((z) => (
                        <option key={z.name} value={z.name}>
                          {z.name} {z.includedInBase ? '(Included)' : `(+£${z.feeGbp})`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Substitution Preference</label>
                    <select className="select" value={substitutionPreference} onChange={(e) => setSubstitutionPreference(e.target.value)}>
                      <option value="ask_first">Always ask my approval first (Recommended)</option>
                      <option value="refund_unavailable">Refund unavailable items automatically</option>
                    </select>
                  </div>
                </div>

                <div style={{ marginTop: 10 }}>
                  <label className="field-label">Gate / Delivery Instructions</label>
                  <input
                    className="input"
                    placeholder="e.g. Call security at main gate, deliver before 5pm"
                    value={deliveryInstructions}
                    onChange={(e) => setDeliveryInstructions(e.target.value)}
                  />
                </div>
              </div>

              <div className="surface-card" style={{ padding: 16 }}>
                <div className="field-label">Payment Method &amp; Currency</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label
                    style={{
                      display: 'flex',
                      gap: 10,
                      alignItems: 'center',
                      padding: 12,
                      borderRadius: 10,
                      border: `1.5px solid ${paymentMethod === 'paystack_card' ? 'var(--brand-forest)' : 'var(--border-subtle)'}`,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="radio"
                      checked={paymentMethod === 'paystack_card'}
                      onChange={() => {
                        setPaymentMethod('paystack_card');
                        setCurrency('NGN');
                      }}
                    />
                    <CreditCard size={18} color="#143628" />
                    <div style={{ flex: 1 }}>
                      <strong>Paystack NGN Card / Apple Pay</strong>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        Instant webhook verification · Pay {formatNgn(q.totalNgn)}
                      </div>
                    </div>
                  </label>

                  <label
                    style={{
                      display: 'flex',
                      gap: 10,
                      alignItems: 'center',
                      padding: 12,
                      borderRadius: 10,
                      border: `1.5px solid ${paymentMethod === 'bank_transfer' ? 'var(--brand-forest)' : 'var(--border-subtle)'}`,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="radio"
                      checked={paymentMethod === 'bank_transfer'}
                      onChange={() => {
                        setPaymentMethod('bank_transfer');
                        setCurrency('NGN');
                      }}
                    />
                    <Building2 size={18} color="#143628" />
                    <div style={{ flex: 1 }}>
                      <strong>NGN Bank Transfer (Dedicated Virtual Account)</strong>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        Generates unique Providus DVA · Enters procurement once finance verifies settlement
                      </div>
                    </div>
                  </label>

                  <label
                    style={{
                      display: 'flex',
                      gap: 10,
                      alignItems: 'center',
                      padding: 12,
                      borderRadius: 10,
                      border: `1.5px solid ${paymentMethod === 'gbp_card' ? 'var(--brand-forest)' : 'var(--border-subtle)'}`,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="radio"
                      checked={paymentMethod === 'gbp_card'}
                      onChange={() => {
                        setPaymentMethod('gbp_card');
                        setCurrency('GBP');
                      }}
                    />
                    <CreditCard size={18} color="#B0863B" />
                    <div style={{ flex: 1 }}>
                      <strong>UK / Diaspora GBP Card</strong>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        Direct sterling checkout · Pay {formatGbp(q.totalGbp)}
                      </div>
                    </div>
                  </label>
                </div>

                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 14, fontSize: 12, color: 'var(--ink-secondary)' }}>
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    style={{ marginTop: 3 }}
                  />
                  <span>
                    I accept Premier Groceries&apos; terms: quoted product prices are agreed purchase quotations (minor retailer price increases up to £{settings.price_absorption_limit_gbp} &amp; minor freight weight variances up to £{settings.weight_absorption_limit_gbp} are absorbed by Premier Groceries; material increases require my approval; retailer discounts are retained by Premier Groceries).
                  </span>
                </label>
              </div>
            </form>
          )}

          {step === 'confirmed' && confirmation && (
            <div className="surface-card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--status-ok)' }}>
                <CheckCircle2 size={28} />
                <div>
                  <h3 style={{ fontSize: 24 }}>Order {confirmation.order.order_number}</h3>
                  <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                    Est. Lagos delivery: {confirmation.order.estimated_delivery_window}
                  </div>
                </div>
              </div>

              {confirmation.payment.method === 'bank_transfer' ? (
                <div className="info-callout amber">
                  <Building2 size={18} style={{ flexShrink: 0 }} />
                  <div>
                    <strong>Dedicated Virtual Account Generated</strong>
                    <div style={{ marginTop: 6 }}>
                      Bank: <strong>{confirmation.payment.virtual_bank_name}</strong>
                      <br />
                      Account Number: <strong className="mono">{confirmation.payment.virtual_account_number}</strong>
                      <br />
                      Amount: <strong className="mono">{formatNgn(confirmation.payment.expected_amount)}</strong>
                      <br />
                      Reference: <strong className="mono">{confirmation.payment.reference}</strong>
                    </div>
                    <div style={{ marginTop: 6, fontSize: 12 }}>
                      Your order enters UK procurement automatically once server-side settlement or Finance Admin verifies this transfer. (You can reconcile it right now in Operations CMS → Finance!)
                    </div>
                  </div>
                </div>
              ) : (
                <div className="info-callout green">
                  <ShieldCheck size={18} style={{ flexShrink: 0 }} />
                  <div>
                    <strong>Payment Verified ({confirmation.payment.reference})</strong>
                    <div>
                      FX rate locked at ₦{confirmation.order.exchange_rate_locked.toLocaleString()}/£1. Your items are now live in our London procurement queue.
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setStep('basket');
                  onClose();
                }}
              >
                Track My Order
              </button>
            </div>
          )}
        </div>

        {/* Footer Quotation Summary & CTA */}
        {step !== 'confirmed' && (
          <div className="drawer-footer">
            <div className="quote-summary-table" style={{ marginBottom: 14 }}>
              <div className="quote-line">
                <span>Product Subtotal ({q.eligibleCount} eligible)</span>
                <span className="mono">{formatMoney(q.productSubtotalGbp, fx, currency)}</span>
              </div>
              <div className="quote-line">
                <span>Service Charge ({Math.round(q.serviceChargeRate * 100)}%)</span>
                <span className="mono">{formatMoney(q.serviceChargeGbp, fx, currency)}</span>
              </div>
              <div className="quote-line">
                <span>
                  Air Freight ({q.weights.productsGrossKg}kg + {q.weights.packagingAllowanceKg}kg pack ={' '}
                  <strong>{q.weights.estimatedChargeableKg}kg</strong> × £{q.freightRatePerKgGbp.toFixed(2)}/kg)
                </span>
                <span className="mono">{formatMoney(q.estimatedFreightGbp, fx, currency)}</span>
              </div>
              {q.otherChargesGbp > 0 && (
                <div className="quote-line">
                  <span>Lagos Zone Delivery ({selectedZone})</span>
                  <span className="mono">{formatMoney(q.otherChargesGbp, fx, currency)}</span>
                </div>
              )}
              <div className="quote-line" style={{ fontSize: 11.5, color: 'var(--status-ok)' }}>
                <span>Customs clearance &amp; {q.delivery.zoneIncludedInBase ? `${selectedZone} delivery` : 'UK consolidation'}</span>
                <span>Included</span>
              </div>
              <div className="quote-line total">
                <span>Total Quotation</span>
                <div style={{ textAlign: 'right' }}>
                  <div className="mono">{formatMoney(q.totalGbp, fx, currency)}</div>
                  <div className="mono" style={{ fontSize: 11.5, fontWeight: 400, color: 'var(--ink-muted)' }}>
                    {formatSecondaryMoney(q.totalGbp, fx, currency)}
                  </div>
                </div>
              </div>
            </div>

            {step === 'basket' ? (
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%' }}
                disabled={!q.meetsMinimum}
                onClick={() => setStep('checkout')}
              >
                {q.meetsMinimum
                  ? `Proceed to Checkout · ${formatMoney(q.totalGbp, fx, currency)}`
                  : `Add ${formatGbp(q.shortfallGbp)} more to unlock checkout`}
              </button>
            ) : (
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setStep('basket')}>
                  Back
                </button>
                <button
                  type="submit"
                  form="checkout-form"
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  disabled={submitting}
                >
                  {submitting
                    ? 'Verifying Payment...'
                    : paymentMethod === 'bank_transfer'
                    ? `Generate DVA · ${formatNgn(q.totalNgn)}`
                    : `Pay ${paymentMethod === 'gbp_card' ? formatGbp(q.totalGbp) : formatNgn(q.totalNgn)}`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
