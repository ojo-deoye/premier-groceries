import React, { useEffect, useState } from 'react';
import {
  Search,
  Sparkles,
  Link2,
  Camera,
  Store,
  Package,
  ShoppingBag,
  SlidersHorizontal,
  Plane,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';
import type { BootstrapData, Currency, Product } from './types';
import { api, formatMoney } from './api';
import { ShopCatalog } from './components/storefront/ShopCatalog';
import { ConciergeChat } from './components/storefront/ConciergeChat';
import { LinkImporter } from './components/storefront/LinkImporter';
import { SnapAndShop } from './components/storefront/SnapAndShop';
import { CustomPhysicalRequest } from './components/storefront/CustomPhysicalRequest';
import { BasketCheckoutDrawer } from './components/storefront/BasketCheckoutDrawer';
import { OrdersActionCentre } from './components/storefront/OrdersActionCentre';
import { AdminCmsShell } from './components/cms/AdminCmsShell';

type StoreTab = 'shop' | 'concierge' | 'links' | 'snap' | 'custom' | 'orders';

export default function App() {
  const [workspace, setWorkspace] = useState<'storefront' | 'cms'>('storefront');
  const [tab, setTab] = useState<StoreTab>('shop');
  const [customerId, setCustomerId] = useState('cust_amara');
  const [currency, setCurrency] = useState<Currency>('NGN');
  const [selectedZone, setSelectedZone] = useState('Ikoyi');
  const [data, setData] = useState<BootstrapData | null>(null);
  const [basketOpen, setBasketOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [conciergePrompt, setConciergePrompt] = useState<string | null>(null);
  const [customPrefill, setCustomPrefill] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4200);
  };

  const loadBootstrap = async (cId = customerId, zone = selectedZone) => {
    const res = await api<BootstrapData>(
      `/api/bootstrap?customerId=${encodeURIComponent(cId)}&zone=${encodeURIComponent(zone)}`
    );
    setData(res);
  };

  useEffect(() => {
    loadBootstrap(customerId, selectedZone);
  }, [customerId, selectedZone]);

  const handleSwitchCustomer = (nextId: string) => {
    setCustomerId(nextId);
    const matched = data?.customers.find((c) => c.id === nextId);
    if (matched) {
      setCurrency(matched.default_currency || 'NGN');
      if (matched.saved_addresses?.[0]?.zone) setSelectedZone(matched.saved_addresses[0].zone);
    }
  };

  const handleAddSingleProduct = async (product: Product, discoveryMethod = 'search') => {
    const res = await api<{ basket: any; rejected: any[] }>('/api/basket/items', {
      method: 'POST',
      body: JSON.stringify({
        customerId,
        zone: selectedZone,
        items: [{ productId: product.id, quantity: 1, discoveryMethod }],
      }),
    });
    if (data) setData({ ...data, basket: res.basket });
    if (res.rejected?.length) {
      notify(`Blocked: ${res.rejected[0].reason}`);
    } else if (product.eligibility_status === 'requires_review') {
      notify(`Added "${product.name}" to Pending Eligibility Review in your basket.`);
    } else {
      notify(`Added "${product.name}" to your universal basket.`);
    }
  };

  const handleAddManyProducts = async (
    entries: { product: Product; quantity: number }[],
    discoveryMethod = 'concierge'
  ) => {
    if (!entries.length) return;
    const res = await api<{ basket: any }>('/api/basket/items', {
      method: 'POST',
      body: JSON.stringify({
        customerId,
        zone: selectedZone,
        items: entries.map((e) => ({
          productId: e.product.id,
          quantity: e.quantity,
          discoveryMethod,
        })),
      }),
    });
    if (data) setData({ ...data, basket: res.basket });
    notify(`Added ${entries.length} product${entries.length === 1 ? '' : 's'} to your universal basket.`);
  };

  const handleUpdateQty = async (itemId: string, qty: number) => {
    const res = await api<{ basket: any }>(`/api/basket/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity: qty, zone: selectedZone }),
    });
    if (data) setData({ ...data, basket: res.basket });
  };

  const handleRemoveItem = async (itemId: string) => {
    const res = await api<{ basket: any }>(
      `/api/basket/items/${itemId}?zone=${encodeURIComponent(selectedZone)}`,
      { method: 'DELETE' }
    );
    if (data) setData({ ...data, basket: res.basket });
    notify('Item removed from basket.');
  };

  const handleSaveList = async (name: string) => {
    const res = await api<{ savedLists: any[] }>('/api/basket/save-list', {
      method: 'POST',
      body: JSON.stringify({ customerId, name }),
    });
    if (data) setData({ ...data, savedLists: res.savedLists });
    notify(`Saved "${name}" for one-click repeat shopping.`);
  };

  const handleReorderList = async (listId: string) => {
    const res = await api<{ refreshedCount: number; basket: any }>(`/api/basket/reorder/${listId}`, {
      method: 'POST',
      body: JSON.stringify({ customerId, zone: selectedZone }),
    });
    if (data) setData({ ...data, basket: res.basket });
    notify(`Loaded ${res.refreshedCount} items with refreshed live UK prices & eligibility.`);
  };

  const handleSubmitManualRequest = async (payload: any) => {
    await api('/api/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await loadBootstrap();
    notify('Submitted to London Manual Quotation Queue & saved in Pending Basket.');
  };

  if (!data) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--brand-forest)' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="brand-wordmark" style={{ fontSize: 32 }}>premier groceries<em>.</em></div>
          <p style={{ marginTop: 8, color: 'var(--ink-muted)' }}>Connecting to UK procurement desk...</p>
        </div>
      </div>
    );
  }

  const q = data.basket.quotation;
  const fx = q.effectiveFxRate;

  return (
    <div>
      {/* Top Commercial Facts & Demo Switcher Strip */}
      <div className="top-strip">
        <div className="top-strip-facts">
          <span>
            <Plane size={13} /> UK to Lagos · £{data.settings.base_freight_per_kg_gbp.toFixed(2)}/kg base freight
          </span>
          <span>
            £{data.settings.min_order_gbp} minimum · {Math.round(data.settings.service_charge_rate * 100)}% service fee · FX ₦{Math.round(fx).toLocaleString()}/£1
          </span>
          <span>
            <ShieldCheck size={13} /> {data.settings.dispatch_days.join(' & ')} dispatches from London
          </span>
        </div>

        <div className="top-strip-controls">
          <label htmlFor="persona-select" style={{ opacity: 0.78, fontSize: 11.5 }}>
            Shopper Profile:
          </label>
          <select
            id="persona-select"
            className="strip-select"
            value={customerId}
            onChange={(e) => handleSwitchCustomer(e.target.value)}
          >
            {data.customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name} ({c.segment})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Sticky Header */}
      <header className="site-header">
        <div className="header-inner">
          <button
            type="button"
            className="brand-mark"
            onClick={() => {
              setWorkspace('storefront');
              setTab('shop');
            }}
          >
            <span className="brand-wordmark">
              premier groceries<em>.</em>
            </span>
            <span className="brand-sub">London Personal Shopper → Lagos</span>
          </button>

          {workspace === 'storefront' && (
            <nav className="header-nav" aria-label="Shopping modes">
              <button type="button" className={`nav-tab ${tab === 'shop' ? 'active' : ''}`} onClick={() => setTab('shop')}>
                <Search size={15} /> Discover
              </button>
              <button type="button" className={`nav-tab ${tab === 'concierge' ? 'active' : ''}`} onClick={() => setTab('concierge')}>
                <Sparkles size={15} /> Personal Shopper
              </button>
              <button type="button" className={`nav-tab ${tab === 'links' ? 'active' : ''}`} onClick={() => setTab('links')}>
                <Link2 size={15} /> Import Links
              </button>
              <button type="button" className={`nav-tab ${tab === 'snap' ? 'active' : ''}`} onClick={() => setTab('snap')}>
                <Camera size={15} /> Snap &amp; Shop
              </button>
              <button type="button" className={`nav-tab ${tab === 'custom' ? 'active' : ''}`} onClick={() => setTab('custom')}>
                <Store size={15} /> In-Store Request
              </button>
              <button type="button" className={`nav-tab ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
                <Package size={15} /> Orders &amp; Actions
                {data.pendingDecisionsCount > 0 && (
                  <span className="count-badge">{data.pendingDecisionsCount}</span>
                )}
              </button>
            </nav>
          )}

          <div className="header-actions">
            {workspace === 'storefront' && (
              <div className="currency-toggle" role="group" aria-label="Display currency">
                <button type="button" className={currency === 'NGN' ? 'active' : ''} onClick={() => setCurrency('NGN')}>
                  NGN ₦
                </button>
                <button type="button" className={currency === 'GBP' ? 'active' : ''} onClick={() => setCurrency('GBP')}>
                  GBP £
                </button>
              </div>
            )}

            <button
              type="button"
              className={`workspace-switch ${workspace === 'cms' ? 'cms-active' : ''}`}
              onClick={() => {
                const next = workspace === 'storefront' ? 'cms' : 'storefront';
                setWorkspace(next);
                if (next === 'storefront') loadBootstrap();
              }}
            >
              <SlidersHorizontal size={15} />
              {workspace === 'cms' ? 'Back to Storefront' : 'Operations CMS'}
            </button>

            {workspace === 'storefront' && (
              <button type="button" className="basket-trigger" onClick={() => setBasketOpen(true)}>
                <ShoppingBag size={16} />
                <span className="mono">{formatMoney(q.productSubtotalGbp, fx, currency)}</span>
                <span className="count-badge">{q.eligibleCount + q.pendingCount}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      {workspace === 'cms' ? (
        <AdminCmsShell onSettingsUpdated={() => loadBootstrap()} onNotify={notify} />
      ) : (
        <main className="page-container">
          {tab === 'shop' && (
            <ShopCatalog
              retailers={data.retailers}
              categories={data.categories}
              settings={data.settings}
              currency={currency}
              onAddProduct={handleAddSingleProduct}
              onNavigateTab={setTab}
              onQuickChat={(prompt) => {
                setConciergePrompt(prompt);
                setTab('concierge');
              }}
            />
          )}

          {tab === 'concierge' && (
            <ConciergeChat
              customerId={customerId}
              customerName={data.customer.full_name}
              settings={data.settings}
              currency={currency}
              basket={data.basket}
              initialPrompt={conciergePrompt}
              onConsumeInitialPrompt={() => setConciergePrompt(null)}
              onAddProducts={(prods, method) =>
                handleAddManyProducts(
                  prods.map((p) => ({ product: p, quantity: 1 })),
                  method
                )
              }
              onOpenBasket={() => setBasketOpen(true)}
              onNavigateCustom={(prefill) => {
                if (prefill) setCustomPrefill(prefill);
                setTab('custom');
              }}
            />
          )}

          {tab === 'links' && (
            <LinkImporter
              customerId={customerId}
              settings={data.settings}
              currency={currency}
              onAddProducts={handleAddManyProducts}
              onSubmitManualRequest={handleSubmitManualRequest}
            />
          )}

          {tab === 'snap' && (
            <SnapAndShop
              customerId={customerId}
              settings={data.settings}
              currency={currency}
              onAddProducts={handleAddManyProducts}
              onSubmitManualRequest={handleSubmitManualRequest}
            />
          )}

          {tab === 'custom' && (
            <CustomPhysicalRequest
              customerId={customerId}
              prefillTitle={customPrefill}
              onCreated={async () => {
                await loadBootstrap();
                notify('Custom / physical-store request added to Pending Basket & London Quotation Queue.');
              }}
            />
          )}

          {tab === 'orders' && (
            <OrdersActionCentre
              customerId={customerId}
              settings={data.settings}
              currency={currency}
              onDecisionResolved={async () => {
                await loadBootstrap();
                notify('Decision recorded and synced with our UK operations hub.');
              }}
            />
          )}

          <footer className="disclaimer-footer">
            <div>
              <strong>Premier Groceries</strong> is an independent UK cross-border shopping &amp; consolidation service delivering to Lagos, Nigeria. We are not officially affiliated with Marks &amp; Spencer, Ocado, Waitrose, Boots, John Lewis, Harrods, or Selfridges.
            </div>
            <div className="mono">
              Purchase-on-demand · UK Hub ({data.settings.uk_fulfilment_city}) · Air Freight £{data.settings.base_freight_per_kg_gbp.toFixed(2)}/kg
            </div>
          </footer>
        </main>
      )}

      {/* Universal Multi-Retailer Basket & Checkout Drawer */}
      <BasketCheckoutDrawer
        open={basketOpen}
        onClose={() => setBasketOpen(false)}
        customer={data.customer}
        settings={data.settings}
        currency={currency}
        setCurrency={setCurrency}
        basket={data.basket}
        savedLists={data.savedLists}
        selectedZone={selectedZone}
        setSelectedZone={setSelectedZone}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onSaveList={handleSaveList}
        onReorderList={handleReorderList}
        onOrderCompleted={async (orderNum) => {
          await loadBootstrap();
          setTab('orders');
          notify(`Order ${orderNum} placed! Track progress in Orders & Actions.`);
        }}
      />

      {toast && (
        <div className="toast-banner" role="status">
          <CheckCircle2 size={16} color="#8CE2B5" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
