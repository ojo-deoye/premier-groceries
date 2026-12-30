import React, { useState } from 'react';
import { Camera, Upload, CheckCircle2, AlertTriangle, Ban, Plus, Send, Info } from 'lucide-react';
import type { CommercialSettings, Currency, Product } from '../../types';
import { api, formatGbp, formatMoney } from '../../api';

interface SnapAndShopProps {
  customerId: string;
  settings: CommercialSettings;
  currency: Currency;
  onAddProducts: (items: { product: Product; quantity: number }[], method: string) => Promise<void>;
  onSubmitManualRequest: (payload: any) => Promise<void>;
}

export const SnapAndShop: React.FC<SnapAndShopProps> = ({
  customerId,
  settings,
  currency,
  onAddProducts,
  onSubmitManualRequest,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [rawText, setRawText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [analysis, setAnalysis] = useState<any>(null);
  const [confirmedIdx, setConfirmedIdx] = useState<Record<number, boolean>>({});
  const [queuedManual, setQueuedManual] = useState<Record<number, boolean>>({});

  const fx = settings.gbp_to_ngn_rate * (1 + settings.exchange_spread_pct / 100);

  const runAnalysis = async (preset = '') => {
    setLoading(true);
    setError('');
    try {
      const form = new FormData();
      if (file && !preset) form.append('image', file);
      if (preset) form.append('preset', preset);
      if (rawText.trim() && !preset) form.append('rawText', rawText);

      const res = await api('/api/snap-shop/analyze', {
        method: 'POST',
        body: form,
      });
      setAnalysis(res);
      // Pre-select ONLY exact eligible matches — never silently confirm uncertain/alternative matches! (PRD §7.5)
      const initConf: Record<number, boolean> = {};
      (res.items || []).forEach((it: any, idx: number) => {
        if (it.matchStatus === 'exact_match' && it.product?.eligibility_status === 'allowed') {
          initConf[idx] = true;
        }
      });
      setConfirmedIdx(initConf);
      setQueuedManual({});
    } catch (err: any) {
      setError(err.message || 'Image analysis failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const selectedReady = (analysis?.items || [])
    .map((it: any, idx: number) => ({ it, idx }))
    .filter(
      ({ it, idx }: any) =>
        confirmedIdx[idx] && it.product && it.product.eligibility_status !== 'prohibited'
    );

  const handleAddConfirmed = async () => {
    await onAddProducts(
      selectedReady.map(({ it }: any) => ({ product: it.product, quantity: it.quantity || 1 })),
      'snap_shop'
    );
  };

  const handleQueueUnresolved = async (item: any, idx: number) => {
    await onSubmitManualRequest({
      customerId,
      requestType: 'snap_shop_unresolved',
      sourceInput: item.detectedLabel,
      imageUrl: analysis?.imageUrl || '/images/snap-shelf.jpg',
      title: item.suggestedTitle || item.detectedLabel,
      preferredRetailer: 'UK Retailer / Physical Store',
      quantity: item.quantity || 1,
      notes: item.note || 'Uploaded via Snap & Shop for manual London procurement verification.',
      procurementMethod: 'physical',
      addToPendingBasket: true,
    });
    setQueuedManual((prev) => ({ ...prev, [idx]: true }));
  };

  return (
    <div className="two-col">
      <div className="surface-card" style={{ padding: 26 }}>
        <h2 style={{ fontSize: 28, color: 'var(--brand-forest)' }}>Snap &amp; Shop</h2>
        <p style={{ color: 'var(--ink-secondary)', fontSize: 14, marginTop: 4, marginBottom: 18 }}>
          Upload screenshots of your Ocado or Waitrose trolley, photos taken inside UK supermarkets, or handwritten shopping lists.
        </p>

        {error && (
          <div className="info-callout red" role="alert" style={{ marginBottom: 14 }}>
            <AlertTriangle size={16} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <div className="dropzone">
          <Camera size={32} color="#143628" style={{ margin: '0 auto 10px' }} />
          <strong style={{ display: 'block', fontSize: 15 }}>
            {file ? `Selected: ${file.name}` : 'Drop a product screenshot, basket capture, or shelf photo'}
          </strong>
          <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', margin: '6px 0 14px' }}>
            Supports PNG, JPG, WebP up to 8MB. Prices shown in screenshots are always re-verified live.
          </p>
          <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
            <Upload size={14} /> Choose Image File
            <input
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </label>
        </div>

        <div style={{ marginTop: 16 }}>
          <label className="field-label" htmlFor="snap-notes">
            Optional: Paste shopping list text or notes alongside your image
          </label>
          <textarea
            id="snap-notes"
            className="textarea"
            rows={3}
            placeholder="e.g. 2x M&S shortbread, 1x Yorkshire Tea 240 bags, Bonne Maman jam, Harrods biscuit tin..."
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
          />
        </div>

        <div style={{ marginTop: 14 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={loading || (!file && !rawText.trim())}
            onClick={() => runAnalysis('')}
          >
            <Camera size={16} />
            {loading ? 'Identifying UK Products...' : 'Identify Products & Build Quote'}
          </button>
        </div>

        <div style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid var(--border-subtle)' }}>
          <div className="field-label">Or test Snap &amp; Shop with a real UK example:</div>
          <div className="preset-grid">
            <button type="button" className="preset-btn" onClick={() => runAnalysis('ocado_trolley')}>
              <strong style={{ fontSize: 13 }}>Ocado Trolley Screenshot</strong>
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                4 items · £25.50 basket with 1 brand confirmation
              </span>
            </button>
            <button type="button" className="preset-btn" onClick={() => runAnalysis('london_shelf')}>
              <strong style={{ fontSize: 13 }}>London Shelf Photo</strong>
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                Aisle photo with exact, alternative &amp; manual item
              </span>
            </button>
            <button type="button" className="preset-btn" onClick={() => runAnalysis('handwritten_list')}>
              <strong style={{ fontSize: 13 }}>Handwritten Family List</strong>
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                Tests eligibility block (clotted cream) + Harrods runner
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Right Column: Identification & Confirmation */}
      <div className="surface-card" style={{ padding: 26 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
          <h3 style={{ fontSize: 22 }}>Identified Products</h3>
          {selectedReady.length > 0 && (
            <button type="button" className="btn btn-primary btn-sm" onClick={handleAddConfirmed}>
              <Plus size={14} /> Add {selectedReady.length} Confirmed to Basket
            </button>
          )}
        </div>

        {!analysis ? (
          <div style={{ padding: '44px 20px', textAlign: 'center', color: 'var(--ink-muted)' }}>
            Upload a screenshot or select one of the 3 British shopping samples on the left to watch Snap &amp; Shop match products, verify live UK prices, and separate exact matches from items needing your confirmation.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <img
                src={analysis.imageUrl}
                alt={analysis.sourceType}
                style={{ width: 92, height: 70, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--border-subtle)' }}
              />
              <div>
                <strong style={{ fontSize: 14 }}>{analysis.sourceType}</strong>
                <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 3 }}>
                  {analysis.items.length} products detected · Confirm every match below before adding
                </div>
              </div>
            </div>

            <div className="info-callout amber" style={{ fontSize: 12.5 }}>
              <Info size={15} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{analysis.priceNotice}</span>
            </div>

            {analysis.items.map((item: any, idx: number) => {
              const prod: Product | null = item.product;
              const isProhibited = prod?.eligibility_status === 'prohibited';

              return (
                <div key={idx} className="match-row">
                  {prod && !isProhibited ? (
                    <input
                      type="checkbox"
                      checked={Boolean(confirmedIdx[idx])}
                      onChange={(e) => setConfirmedIdx((p) => ({ ...p, [idx]: e.target.checked }))}
                      style={{ marginTop: 6, width: 17, height: 17, accentColor: '#143628' }}
                    />
                  ) : (
                    <div style={{ width: 17 }} />
                  )}

                  <img
                    src={prod?.image_url || analysis.imageUrl}
                    alt={prod?.name || item.detectedLabel}
                  />

                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 14.5 }}>
                        {prod ? prod.name : item.suggestedTitle || item.detectedLabel}
                      </strong>
                      {isProhibited ? (
                        <span className="pill pill-danger">
                          <Ban size={12} /> Prohibited
                        </span>
                      ) : item.matchStatus === 'exact_match' ? (
                        <span className="pill pill-ok">
                          <CheckCircle2 size={12} /> Exact match
                        </span>
                      ) : item.matchStatus === 'confirm_variant' ? (
                        <span className="pill pill-warn">
                          <AlertTriangle size={12} /> Confirm brand/size
                        </span>
                      ) : item.matchStatus === 'similar_alternative' ? (
                        <span className="pill pill-warn">Similar alternative</span>
                      ) : (
                        <span className="pill pill-neutral">Manual review</span>
                      )}
                    </div>

                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 3 }}>
                      Detected: {item.detectedLabel}
                      {item.screenshotPriceGbp ? ` · Screenshot showed ${formatGbp(item.screenshotPriceGbp)} (indicative)` : ''}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 4 }}>
                      {item.note}
                    </div>

                    {prod && !isProhibited && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                        <span className="mono" style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--brand-forest)' }}>
                          Live quote: {formatMoney(prod.quoted_price_gbp, fx, currency)} × {item.quantity}{' '}
                          <span style={{ color: 'var(--ink-muted)', fontWeight: 400 }}>
                            ({(prod.effective_gross_kg * item.quantity).toFixed(2)} kg)
                          </span>
                        </span>
                      </div>
                    )}

                    {!prod && (
                      <div style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={queuedManual[idx]}
                          onClick={() => handleQueueUnresolved(item, idx)}
                        >
                          <Send size={13} />
                          {queuedManual[idx]
                            ? 'Submitted for Manual Quote'
                            : 'Submit to UK Team for Firm Quote'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
