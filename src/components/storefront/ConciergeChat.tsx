import React, { useEffect, useRef, useState } from 'react';
import { Send, Sparkles, Plus, ShoppingBag, ShieldAlert, CheckCircle2, Store, ArrowRight } from 'lucide-react';
import type { BasketPayload, CommercialSettings, ConciergeMessage, Currency, Product } from '../../types';
import { api, formatGbp, formatMoney, formatNgn } from '../../api';

interface ConciergeChatProps {
  customerId: string;
  customerName: string;
  settings: CommercialSettings;
  currency: Currency;
  basket: BasketPayload;
  initialPrompt?: string | null;
  onConsumeInitialPrompt: () => void;
  onAddProducts: (products: Product[], discoveryMethod?: string) => Promise<void>;
  onOpenBasket: () => void;
  onNavigateCustom: (prefillTitle?: string) => void;
}

export const ConciergeChat: React.FC<ConciergeChatProps> = ({
  customerId,
  customerName,
  settings,
  currency,
  basket,
  initialPrompt,
  onConsumeInitialPrompt,
  onAddProducts,
  onOpenBasket,
  onNavigateCustom,
}) => {
  const [messages, setMessages] = useState<ConciergeMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const fx = settings.gbp_to_ngn_rate * (1 + settings.exchange_spread_pct / 100);

  useEffect(() => {
    setError('');
    api<{ messages: ConciergeMessage[] }>(`/api/concierge?customerId=${customerId}`)
      .then((res) => setMessages(res.messages))
      .catch((err: any) => setError(err.message || 'Could not load Personal Shopper conversation.'));
  }, [customerId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError('');
    setInput('');
    try {
      const res = await api<{ userMessage: ConciergeMessage; assistantMessage: ConciergeMessage }>(
        '/api/concierge/message',
        {
          method: 'POST',
          body: JSON.stringify({ customerId, message: trimmed }),
        }
      );
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
    } catch (err: any) {
      setError(err.message || 'Unable to send message to Personal Shopper.');
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (initialPrompt) {
      sendMessage(initialPrompt);
      onConsumeInitialPrompt();
    }
  }, [initialPrompt]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  return (
    <div className="concierge-layout">
      {/* Main Conversational Commerce Thread */}
      <div className="chat-panel">
        <div className="chat-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={18} color="#E6B87A" />
              <h3>UK Personal Shopper Concierge</h3>
            </div>
            <p>
              Chat naturally to discover UK groceries, drop retailer URLs, check Lagos air-freight eligibility, or assemble a £50+ basket.
            </p>
          </div>
          <span className="pill" style={{ background: 'rgba(255,255,255,0.14)', color: '#fff' }}>
            Live UK Desk · {customerName.split(' ')[0]}
          </span>
        </div>

        <div className="chat-messages">
          {error && (
            <div className="info-callout red" role="alert">
              <ShieldAlert size={16} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}
          {messages.map((m) => (
            <div key={m.id} className={`chat-bubble ${m.role}`}>
              <div style={{ whiteSpace: 'pre-wrap' }}>
                {m.content.split(/(\*\*.*?\*\*)/g).map((part, idx) =>
                  part.startsWith('**') && part.endsWith('**') ? (
                    <strong key={idx}>{part.slice(2, -2)}</strong>
                  ) : (
                    <React.Fragment key={idx}>{part}</React.Fragment>
                  )
                )}
              </div>

              {/* Quote Breakdown Card */}
              {m.attachments?.quote && (
                <div
                  className="surface-card"
                  style={{ marginTop: 12, padding: 14, borderRadius: 12, background: 'var(--bg-canvas)' }}
                >
                  <div className="quote-summary-table">
                    <div className="quote-line">
                      <span>Product Subtotal</span>
                      <span className="mono">{formatGbp(m.attachments.quote.subtotal)}</span>
                    </div>
                    <div className="quote-line">
                      <span>Service Charge (25%)</span>
                      <span className="mono">{formatGbp(m.attachments.quote.service)}</span>
                    </div>
                    <div className="quote-line">
                      <span>Air Freight ({m.attachments.quote.kg} kg × £6.50/kg)</span>
                      <span className="mono">{formatGbp(m.attachments.quote.freight)}</span>
                    </div>
                    <div className="quote-line total">
                      <span>Estimated Total</span>
                      <span className="mono">
                        {formatNgn(m.attachments.quote.totalNgn)} ({formatGbp(m.attachments.quote.totalGbp)})
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Eligibility Callout */}
              {m.attachments?.eligibility && (
                <div
                  className={`info-callout ${
                    m.attachments.eligibility.status === 'prohibited'
                      ? 'red'
                      : m.attachments.eligibility.status === 'requires_review'
                      ? 'amber'
                      : 'green'
                  }`}
                  style={{ marginTop: 12 }}
                >
                  {m.attachments.eligibility.status === 'prohibited' ? (
                    <ShieldAlert size={16} style={{ flexShrink: 0 }} />
                  ) : (
                    <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                  )}
                  <div>
                    <strong>{m.attachments.eligibility.matchedRule || 'Air Freight Eligibility Check'}</strong>
                    <div>{m.attachments.eligibility.reason}</div>
                  </div>
                </div>
              )}

              {/* Shoppable Product Cards or Curated Bundle */}
              {m.attachments?.products && m.attachments.products.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  {m.attachments.bundleTitle && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 8,
                        gap: 10,
                        flexWrap: 'wrap',
                      }}
                    >
                      <strong style={{ fontSize: 13.5, color: 'var(--brand-forest)' }}>
                        {m.attachments.bundleTitle}
                      </strong>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          onAddProducts(
                            m.attachments!.products!.filter((p) => p.eligibility_status !== 'prohibited'),
                            'concierge'
                          )
                        }
                      >
                        <Plus size={14} /> Add All {m.attachments.products.length} Items to Basket
                      </button>
                    </div>
                  )}

                  <div className="chat-products-strip">
                    {m.attachments.products.map((p) => (
                      <div key={p.id} className="chat-product-mini">
                        <img src={p.image_url} alt={p.name} />
                        <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                          {p.retailer_name} · {p.effective_gross_kg.toFixed(2)} kg
                        </div>
                        <strong style={{ fontSize: 13, lineHeight: 1.3 }}>{p.name}</strong>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            marginTop: 'auto',
                            paddingTop: 6,
                          }}
                        >
                          <span className="mono" style={{ fontWeight: 700, color: 'var(--brand-forest)' }}>
                            {formatMoney(p.quoted_price_gbp, fx, currency)}
                          </span>
                          {p.eligibility_status === 'prohibited' ? (
                            <span className="pill pill-danger">Prohibited</span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              style={{ padding: '4px 10px', fontSize: 11.5 }}
                              onClick={() => onAddProducts([p], 'concierge')}
                            >
                              + Add
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Custom / Physical Request CTA */}
              {(m.attachments?.showPhysicalRequestCta || m.attachments?.type === 'custom_fallback') && (
                <div style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onNavigateCustom(m.attachments?.suggestedTitle)}
                  >
                    <Store size={14} /> Submit as Custom / London In-Store Request <ArrowRight size={14} />
                  </button>
                </div>
              )}

              {/* Quick Replies */}
              {m.attachments?.quickReplies && m.attachments.quickReplies.length > 0 && (
                <div className="quick-replies">
                  {m.attachments.quickReplies.map((qr) => (
                    <button
                      key={qr}
                      type="button"
                      className="quick-reply-chip"
                      onClick={() => sendMessage(qr)}
                    >
                      {qr}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <form className="chat-composer" onSubmit={handleSubmit}>
          <input
            className="input"
            placeholder="Ask your UK shopper anything, request items, or paste a UK store link..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
          />
          <button type="submit" className="btn btn-primary" disabled={sending || !input.trim()}>
            <Send size={16} />
            {sending ? 'Thinking...' : 'Send'}
          </button>
        </form>
      </div>

      {/* Right Context Rail: Live Universal Basket & Conversational Tips */}
      <aside style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="surface-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ fontSize: 20 }}>Live Universal Basket</h3>
            <span className="pill pill-ok mono">{basket.quotation.eligibleCount} items</span>
          </div>

          <div className="min-progress-box" style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
              <strong>£{basket.quotation.minOrderGbp} Minimum Order</strong>
              <span className="mono">
                {formatGbp(basket.quotation.productSubtotalGbp)} / {formatGbp(basket.quotation.minOrderGbp)}
              </span>
            </div>
            <div className="progress-track">
              <div
                className={`progress-fill ${basket.quotation.meetsMinimum ? '' : 'short'}`}
                style={{ width: `${basket.quotation.progressPct}%` }}
              />
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 6 }}>
              {basket.quotation.meetsMinimum
                ? 'Ready for Lagos checkout — all eligible retailers consolidated.'
                : `Add ${formatMoney(basket.quotation.shortfallGbp, fx, currency)} more in eligible goods to unlock checkout.`}
            </div>
          </div>

          <div className="quote-summary-table" style={{ marginBottom: 16 }}>
            <div className="quote-line">
              <span>Products</span>
              <span className="mono">{formatMoney(basket.quotation.productSubtotalGbp, fx, currency)}</span>
            </div>
            <div className="quote-line">
              <span>25% Service Fee</span>
              <span className="mono">{formatMoney(basket.quotation.serviceChargeGbp, fx, currency)}</span>
            </div>
            <div className="quote-line">
              <span>Air Freight ({basket.quotation.weights.estimatedChargeableKg} kg)</span>
              <span className="mono">{formatMoney(basket.quotation.estimatedFreightGbp, fx, currency)}</span>
            </div>
            <div className="quote-line total">
              <span>Est. Total</span>
              <span className="mono">{formatMoney(basket.quotation.totalGbp, fx, currency)}</span>
            </div>
          </div>

          <button type="button" className="btn btn-primary" style={{ width: '100%' }} onClick={onOpenBasket}>
            <ShoppingBag size={16} /> Review Basket &amp; Checkout
          </button>
        </div>

        <div className="surface-card" style={{ padding: 20 }}>
          <h4 style={{ fontSize: 17, marginBottom: 10 }}>Try asking your shopper</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              'Build me a £60 British breakfast & tea basket',
              'Build a £55 family & baby care basket from Boots & Ocado',
              'How much is £100 with 5.5kg freight in naira?',
              'Can I ship M&S clotted cream or an Anker power bank?',
              'Where is my current Lagos order and substitution?',
            ].map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ justifyContent: 'flex-start', textAlign: 'left', borderRadius: 12 }}
                onClick={() => sendMessage(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
};
