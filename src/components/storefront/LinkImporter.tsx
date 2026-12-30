import React, { useState } from 'react';
import { Link2, CheckCircle2, AlertTriangle, Ban, Plus, Send, Sparkles } from 'lucide-react';
import type { CommercialSettings, Currency, Product } from '../../types';
import { api, formatMoney } from '../../api';

interface LinkImporterProps {
  customerId: string;
  settings: CommercialSettings;
  currency: Currency;
  onAddProducts: (items: { product: Product; quantity: number }[], method: string) => Promise<void>;
  onSubmitManualRequest: (payload: any) => Promise<void>;
}

const SAMPLE_URLS = `https://www.ocado.com/products/m-s-all-butter-scottish-shortbread-fingers-510421011
https://www.waitrose.com/ecom/products/waitrose-duchy-organic-wholewheat-penne/422890-59981-59982
https://www.ocado.com/products/yorkshire-tea-240-teabags-12409011
https://www.fortnumandmason.com/piccadilly-salted-caramel-biscuits-200g
https://www.ocado.com/products/m-s-cornish-clotted-cream-511092011
https://www.ocado.com/products/yorkshire-tea-240-teabags-12409011`;

export const LinkImporter: React.FC<LinkImporterProps> = ({
  customerId,
  settings,
  currency,
  onAddProducts,
  onSubmitManualRequest,
}) => {
  const [linksText, setLinksText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<any>(null);
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [submittedManual, setSubmittedManual] = useState<Record<number, boolean>>({});

  const fx = settings.gbp_to_ngn_rate * (1 + settings.exchange_spread_pct / 100);

  const handleAnalyze = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!linksText.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await api('/api/import/links', {
        method: 'POST',
        body: JSON.stringify({ linksText }),
      });
      setReport(res);
      const qMap: Record<number, number> = {};
      for (const r of res.results || []) qMap[r.index] = r.quantity || 1;
      setQuantities(qMap);
      setSubmittedManual({});
    } catch (err: any) {
      setError(err.message || 'Could not extract UK product links. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const resolvedRows = (report?.results || []).filter((r: any) => r.status === 'resolved' && r.product);

  const handleAddAllResolved = async () => {
    await onAddProducts(
      resolvedRows.map((r: any) => ({ product: r.product, quantity: quantities[r.index] || 1 })),
      'link_import'
    );
  };

  const handleQueueManual = async (row: any) => {
    await onSubmitManualRequest({
      customerId,
      requestType: 'unsupported_link',
      sourceInput: row.url,
      title: row.product?.name || row.extractedTitle || 'UK Retailer Link Request',
      preferredRetailer: row.retailerName || 'UK Store',
      quantity: quantities[row.index] || 1,
      notes: row.reason || 'Submitted via Bulk Link Importer for live UK price & weight verification.',
      procurementMethod: 'online',
      addToPendingBasket: true,
    });
    setSubmittedManual((prev) => ({ ...prev, [row.index]: true }));
  };

  return (
    <div className="two-col">
      <div className="surface-card" style={{ padding: 26 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <div>
            <h2 style={{ fontSize: 28, color: 'var(--brand-forest)' }}>Import UK Product Links</h2>
            <p style={{ color: 'var(--ink-secondary)', fontSize: 14, marginTop: 4 }}>
              Paste one or multiple URLs from Ocado, Waitrose, M&amp;S, Boots, John Lewis, or any eligible UK retailer.
            </p>
          </div>
        </div>

        {error && (
          <div className="info-callout red" role="alert" style={{ marginBottom: 14 }}>
            <AlertTriangle size={16} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleAnalyze} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label className="field-label" htmlFor="bulk-urls">
              UK Retailer Product URLs (one per line)
            </label>
            <textarea
              id="bulk-urls"
              className="textarea mono"
              rows={9}
              style={{ fontSize: 12.5, lineHeight: 1.65 }}
              placeholder={'https://www.ocado.com/products/...\nhttps://www.waitrose.com/ecom/products/...\nhttps://www.fortnumandmason.com/...'}
              value={linksText}
              onChange={(e) => setLinksText(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="submit" className="btn btn-primary" disabled={loading || !linksText.trim()}>
              <Link2 size={16} />
              {loading ? 'Extracting UK Pricing & Eligibility...' : 'Extract & Quote Links'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setLinksText(SAMPLE_URLS)}
            >
              <Sparkles size={14} /> Load 6-Link Multi-Retailer Sample
            </button>
          </div>
        </form>

        <div className="info-callout green" style={{ marginTop: 18 }}>
          <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Open UK Retailer Guarantee:</strong> Links are processed independently and duplicates are combined automatically. If a UK retailer isn&apos;t integrated yet, your verified items still proceed while unresolved links enter our London manual quotation queue.
          </div>
        </div>
      </div>

      <div className="surface-card" style={{ padding: 26 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <h3 style={{ fontSize: 22 }}>Extraction Results</h3>
          {resolvedRows.length > 0 && (
            <button type="button" className="btn btn-primary btn-sm" onClick={handleAddAllResolved}>
              <Plus size={14} /> Add All {resolvedRows.length} Eligible to Basket
            </button>
          )}
        </div>

        {!report ? (
          <div style={{ padding: '42px 20px', textAlign: 'center', color: 'var(--ink-muted)' }}>
            Paste UK product links on the left — or load the multi-retailer sample — to see live deduplication, air-freight eligibility checks, and instant GBP/NGN quotations.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="pill pill-ok">{report.resolvedCount} Ready to Add</span>
              <span className="pill pill-warn">{report.manualReviewCount} Manual Quote</span>
              <span className="pill pill-danger">{report.prohibitedCount} Prohibited</span>
              {report.duplicatesSkipped?.length > 0 && (
                <span className="pill pill-neutral">
                  {report.duplicatesSkipped.length} Duplicate Merged
                </span>
              )}
            </div>

            {report.results.map((row: any) => (
              <div key={row.index} className="match-row">
                <img
                  src={row.product?.image_url || '/images/hero-pantry.jpg'}
                  alt={row.product?.name || row.extractedTitle || 'UK product'}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 14.5 }}>
                      {row.product?.name || row.extractedTitle}
                    </strong>
                    {row.status === 'resolved' ? (
                      <span className="pill pill-ok">
                        <CheckCircle2 size={12} /> Verified ({Math.round(row.confidence * 100)}%)
                      </span>
                    ) : row.status === 'prohibited' ? (
                      <span className="pill pill-danger">
                        <Ban size={12} /> Prohibited
                      </span>
                    ) : (
                      <span className="pill pill-warn">
                        <AlertTriangle size={12} /> Manual Quote
                      </span>
                    )}
                  </div>

                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2, wordBreak: 'break-all' }}>
                    {row.retailerName} · {row.url}
                  </div>

                  {row.status === 'resolved' && row.product && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, gap: 10, flexWrap: 'wrap' }}>
                      <div className="mono" style={{ fontSize: 14, fontWeight: 600, color: 'var(--brand-forest)' }}>
                        {formatMoney(row.product.quoted_price_gbp, fx, currency)}{' '}
                        <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 400 }}>
                          · {row.product.effective_gross_kg.toFixed(2)} kg
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div className="qty-stepper">
                          <button
                            type="button"
                            onClick={() =>
                              setQuantities((p) => ({ ...p, [row.index]: Math.max(1, (p[row.index] || 1) - 1) }))
                            }
                          >
                            −
                          </button>
                          <span>{quantities[row.index] || 1}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setQuantities((p) => ({ ...p, [row.index]: (p[row.index] || 1) + 1 }))
                            }
                          >
                            +
                          </button>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() =>
                            onAddProducts([{ product: row.product, quantity: quantities[row.index] || 1 }], 'link_import')
                          }
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  )}

                  {row.status === 'manual_review' && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ fontSize: 12.5, color: 'var(--status-warn)', marginBottom: 8 }}>
                        {row.reason || row.eligibility?.reason}
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={submittedManual[row.index]}
                        onClick={() => handleQueueManual(row)}
                      >
                        <Send size={13} />
                        {submittedManual[row.index]
                          ? 'Queued in Pending Basket & Admin Review'
                          : 'Send to Manual Quotation Queue'}
                      </button>
                    </div>
                  )}

                  {row.status === 'prohibited' && (
                    <div style={{ fontSize: 12.5, color: 'var(--status-danger)', marginTop: 6 }}>
                      {row.eligibility?.reason}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
