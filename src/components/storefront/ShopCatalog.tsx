import React, { useEffect, useState } from 'react';
import {
  Search,
  Sparkles,
  Link2,
  Camera,
  Store,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Ban,
  ShieldCheck,
  Clock,
  Scale,
} from 'lucide-react';
import type { CommercialSettings, Currency, Product, Retailer } from '../../types';
import { api, formatMoney, formatSecondaryMoney } from '../../api';

interface ShopCatalogProps {
  retailers: Retailer[];
  categories: string[];
  settings: CommercialSettings;
  currency: Currency;
  onAddProduct: (product: Product, discoveryMethod?: string) => Promise<void>;
  onNavigateTab: (tab: 'shop' | 'concierge' | 'links' | 'snap' | 'custom' | 'orders') => void;
  onQuickChat: (prompt: string) => void;
}

export const ShopCatalog: React.FC<ShopCatalogProps> = ({
  retailers,
  categories,
  settings,
  currency,
  onAddProduct,
  onNavigateTab,
  onQuickChat,
}) => {
  const [heroQuery, setHeroQuery] = useState('');
  const [q, setQ] = useState('');
  const [retailer, setRetailer] = useState('all');
  const [category, setCategory] = useState('all');
  const [method, setMethod] = useState('all');
  const [eligibility, setEligibility] = useState('all');
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [addingId, setAddingId] = useState<string | null>(null);

  const fx = settings.gbp_to_ngn_rate * (1 + settings.exchange_spread_pct / 100);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (retailer !== 'all') params.set('retailer', retailer);
    if (category !== 'all') params.set('category', category);
    if (method !== 'all') params.set('method', method);
    if (eligibility !== 'all') params.set('eligibility', eligibility);

    api<{ products: Product[] }>(`/api/products?${params.toString()}`)
      .then((res) => {
        if (active) setProducts(res.products);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [q, retailer, category, method, eligibility]);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setQ(heroQuery);
    document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleAdd = async (p: Product) => {
    setAddingId(p.id);
    try {
      await onAddProduct(p, 'search');
    } finally {
      setAddingId(null);
    }
  };

  return (
    <div>
      {/* Editorial Hero */}
      <section className="hero-editorial">
        <div className="hero-copy">
          <div>
            <div className="hero-eyebrow">Your personal shopper in the United Kingdom</div>
            <h1 className="hero-title">The UK is now your supermarket.</h1>
            <p className="hero-subtitle">
              Shop M&amp;S Food, Ocado, Waitrose, Boots, or London food halls — by searching,
              pasting links, uploading screenshots, or chatting with our UK shopper. Pay in naira.
              Consolidated in London and delivered to Lagos.
            </p>
          </div>

          <form className="hero-search-bar" onSubmit={handleHeroSearch}>
            <Search size={18} color="#787E77" />
            <input
              type="text"
              placeholder="Search M&S shortbread, Yorkshire Tea, Waitrose granola, children's toothpaste..."
              value={heroQuery}
              onChange={(e) => setHeroQuery(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm">
              Find in UK
            </button>
          </form>

          <div className="hero-modes">
            <button
              type="button"
              className="hero-mode-btn"
              onClick={() => onNavigateTab('concierge')}
            >
              <Sparkles size={17} color="#B45A38" />
              <strong>Personal Shopper</strong>
              <span>Chat &amp; build baskets</span>
            </button>
            <button
              type="button"
              className="hero-mode-btn"
              onClick={() => onNavigateTab('links')}
            >
              <Link2 size={17} color="#143628" />
              <strong>Paste UK Links</strong>
              <span>Import 1 or 20 URLs</span>
            </button>
            <button
              type="button"
              className="hero-mode-btn"
              onClick={() => onNavigateTab('snap')}
            >
              <Camera size={17} color="#143628" />
              <strong>Snap &amp; Shop</strong>
              <span>Screenshots &amp; lists</span>
            </button>
            <button
              type="button"
              className="hero-mode-btn"
              onClick={() => onNavigateTab('custom')}
            >
              <Store size={17} color="#B0863B" />
              <strong>In-Store Runner</strong>
              <span>Harrods, M&amp;S, London</span>
            </button>
          </div>
        </div>

        <div className="hero-visual">
          <img
            src="/images/hero-pantry.jpg"
            alt="Curated British pantry hamper prepared for UK-to-Lagos air dispatch"
          />
          <div className="hero-visual-caption">
            <div>
              <strong>UK to Lagos · £{settings.base_freight_per_kg_gbp.toFixed(2)}/kg base freight</strong>
              <div style={{ opacity: 0.82, fontSize: 12 }}>
                £{settings.min_order_gbp} minimum basket · {Math.round(settings.service_charge_rate * 100)}% service fee · Wed &amp; Fri dispatches
              </div>
            </div>
            <button
              type="button"
              className="btn btn-terracotta btn-sm"
              onClick={() => onQuickChat('Build me a £60 British breakfast & tea basket')}
            >
              Curate £60 Box
            </button>
          </div>
        </div>
      </section>

      {/* Shop Your Favourite UK Stores */}
      <section className="retailer-strip">
        <div className="section-header">
          <div>
            <h2>Shop your favourite UK stores</h2>
            <p>
              Combine online retailers and London physical-store exclusives inside one consolidated Lagos delivery.
            </p>
          </div>
          <span className="pill pill-neutral">
            <ShieldCheck size={14} /> Independent UK shopping service — not officially affiliated with listed retailers
          </span>
        </div>

        <div className="retailer-cards">
          <button
            type="button"
            className={`retailer-card ${retailer === 'all' ? 'active' : ''}`}
            onClick={() => setRetailer('all')}
          >
            <div className="retailer-name-row">
              <strong>All UK Stores</strong>
              <span className="pill pill-ok">Universal</span>
            </div>
            <div className="retailer-tagline">
              Browse M&amp;S Food, Ocado, Waitrose, Boots, John Lewis &amp; London Food Halls together.
            </div>
          </button>

          {retailers.map((r) => (
            <button
              key={r.id}
              type="button"
              className={`retailer-card ${retailer === r.slug ? 'active' : ''}`}
              onClick={() => setRetailer(r.slug)}
            >
              <div className="retailer-name-row">
                <strong>{r.name}</strong>
                <span className={`pill ${r.procurement_channel === 'physical' ? 'pill-physical' : 'pill-neutral'}`}>
                  {r.procurement_channel === 'physical' ? 'In-Store' : r.avg_uk_lead_days <= 2 ? `${r.avg_uk_lead_days}d UK` : `${r.avg_uk_lead_days}d UK`}
                </span>
              </div>
              <div className="retailer-tagline">{r.tagline}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Search & Filterable UK Product Catalogue */}
      <section id="catalog-section">
        <div className="section-header">
          <div>
            <h2>Verified UK Pantry &amp; Essentials</h2>
            <p>
              Live GBP &amp; NGN pricing (₦{Math.round(fx).toLocaleString()}/£1) with air-freight weights and eligibility screening.
            </p>
          </div>
          <span className="mono" style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
            {products.length} products shown
          </span>
        </div>

        <div className="filter-bar">
          <div className="search-wrap">
            <Search size={16} className="search-icon" />
            <input
              className="input"
              placeholder="Filter by product, brand, pack size, or retailer..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>

          <select className="select" style={{ width: 'auto' }} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select className="select" style={{ width: 'auto' }} value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="all">Online &amp; Physical</option>
            <option value="online">Online Procurement</option>
            <option value="physical">London Physical Store</option>
          </select>

          <select className="select" style={{ width: 'auto' }} value={eligibility} onChange={(e) => setEligibility(e.target.value)}>
            <option value="all">All Eligibility States</option>
            <option value="allowed">Eligible for Lagos Air</option>
            <option value="requires_review">Requires Review</option>
            <option value="prohibited">Prohibited Examples</option>
          </select>

          {(q || retailer !== 'all' || category !== 'all' || method !== 'all' || eligibility !== 'all') && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setQ('');
                setRetailer('all');
                setCategory('all');
                setMethod('all');
                setEligibility('all');
              }}
            >
              Reset
            </button>
          )}
        </div>

        {loading ? (
          <div className="surface-card" style={{ padding: 48, textAlign: 'center', color: 'var(--ink-muted)' }}>
            Refreshing UK catalogue and live eligibility checks...
          </div>
        ) : products.length === 0 ? (
          <div className="surface-card" style={{ padding: 44, textAlign: 'center' }}>
            <h3 style={{ marginBottom: 8 }}>Didn&apos;t see that exact item?</h3>
            <p style={{ color: 'var(--ink-secondary)', marginBottom: 18 }}>
              Paste a link from any UK store, upload a screenshot with Snap &amp; Shop, or send a custom London runner request.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary" onClick={() => onNavigateTab('links')}>
                Paste UK Product Link
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => onNavigateTab('custom')}>
                Submit Custom Request
              </button>
            </div>
          </div>
        ) : (
          <div className="product-grid">
            {products.map((p) => {
              const isProhibited = p.eligibility_status === 'prohibited';
              const isReview = p.eligibility_status === 'requires_review';

              return (
                <article key={p.id} className={`product-card ${isProhibited ? 'prohibited' : ''}`}>
                  <div className="product-img-wrap">
                    <img src={p.image_url} alt={p.name} loading="lazy" />
                    <div className="product-badges">
                      <span className={`pill ${p.procurement_method === 'physical' ? 'pill-physical' : 'pill-neutral'}`}>
                        {p.procurement_method === 'physical' ? 'London In-Store' : p.retailer_name}
                      </span>

                      {isProhibited ? (
                        <span className="pill pill-danger">
                          <Ban size={12} /> Prohibited
                        </span>
                      ) : isReview ? (
                        <span className="pill pill-warn">
                          <AlertTriangle size={12} /> Needs Review
                        </span>
                      ) : (
                        <span className="pill pill-ok">
                          <CheckCircle2 size={12} /> Eligible
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="product-body">
                    <div className="product-meta">
                      <span>{p.brand} · {p.pack_size}</span>
                      <span>
                        {p.procurement_method === 'physical'
                          ? 'Physical Runner'
                          : `via ${p.procurement_retailer}`}
                      </span>
                    </div>

                    <h3 className="product-title">{p.name}</h3>
                    <p className="product-desc">{p.description}</p>

                    {isProhibited && p.eligibility_reason && (
                      <div className="info-callout red" style={{ padding: '8px 10px', fontSize: 11.5 }}>
                        <Ban size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                        <span>{p.eligibility_reason}</span>
                      </div>
                    )}

                    {isReview && p.eligibility_reason && (
                      <div className="info-callout amber" style={{ padding: '8px 10px', fontSize: 11.5 }}>
                        <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                        <span>{p.eligibility_reason}</span>
                      </div>
                    )}

                    <div className="product-specs">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Scale size={13} />
                        <span className="mono">{p.effective_gross_kg.toFixed(2)} kg</span>
                        {p.weight_verified && <strong style={{ color: 'var(--status-ok)', fontSize: 10.5 }}>VERIFIED</strong>}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Clock size={13} />
                        {p.procurement_lead_days}d to UK hub
                      </span>
                    </div>

                    <div className="product-footer">
                      <div>
                        <div className="price-primary">{formatMoney(p.quoted_price_gbp, fx, currency)}</div>
                        <div className="price-secondary">{formatSecondaryMoney(p.quoted_price_gbp, fx, currency)}</div>
                      </div>

                      {isProhibited ? (
                        <button type="button" className="btn btn-secondary btn-sm" disabled>
                          Not Shippable
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={`btn btn-sm ${isReview ? 'btn-secondary' : 'btn-primary'}`}
                          disabled={addingId === p.id}
                          onClick={() => handleAdd(p)}
                        >
                          <Plus size={15} />
                          {addingId === p.id
                            ? 'Adding...'
                            : isReview
                            ? 'Add for Review'
                            : 'Add to Basket'}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
