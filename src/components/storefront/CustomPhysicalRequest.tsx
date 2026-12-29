import React, { useEffect, useState } from 'react';
import { Store, Send, CheckCircle2, MapPin, ShieldAlert } from 'lucide-react';
import { api } from '../../api';

interface CustomPhysicalRequestProps {
  customerId: string;
  prefillTitle?: string;
  onCreated: () => Promise<void>;
}

export const CustomPhysicalRequest: React.FC<CustomPhysicalRequestProps> = ({
  customerId,
  prefillTitle = '',
  onCreated,
}) => {
  const [title, setTitle] = useState(prefillTitle);
  const [brand, setBrand] = useState('');
  const [preferredRetailer, setPreferredRetailer] = useState('Harrods Food Hall');
  const [physicalBranch, setPhysicalBranch] = useState('Knightsbridge, Brompton Road, London SW1X');
  const [procurementMethod, setProcurementMethod] = useState<'physical' | 'online'>('physical');
  const [variant, setVariant] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [maxBudgetGbp, setMaxBudgetGbp] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successId, setSuccessId] = useState('');

  useEffect(() => {
    if (prefillTitle) setTitle(prefillTitle);
  }, [prefillTitle]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessId('');
    setSubmitting(true);
    try {
      const res = await api<{ requestId: string }>('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          customerId,
          requestType: procurementMethod === 'physical' ? 'physical_store' : 'custom_request',
          title,
          brand,
          preferredRetailer,
          physicalBranch: procurementMethod === 'physical' ? physicalBranch : '',
          variant: variant || 'Standard',
          quantity,
          maxBudgetGbp: maxBudgetGbp ? Number(maxBudgetGbp) : null,
          notes,
          procurementMethod,
          addToPendingBasket: true,
        }),
      });
      setSuccessId(res.requestId);
      setTitle('');
      setBrand('');
      setVariant('');
      setNotes('');
      setMaxBudgetGbp('');
      await onCreated();
    } catch (err: any) {
      setError(err.message || 'Could not submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="two-col">
      <div className="surface-card" style={{ padding: 28 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <Store size={22} color="#143628" />
          <h2 style={{ fontSize: 28, color: 'var(--brand-forest)' }}>
            Physical Store &amp; Custom Request
          </h2>
        </div>
        <p style={{ color: 'var(--ink-secondary)', fontSize: 14, marginBottom: 22 }}>
          Want something only sold in a London physical store (M&amp;S Foodhall, Harrods, Selfridges, Fortnum &amp; Mason, Borough Market) or don&apos;t have a link? Describe it and our UK team will verify availability, weight, and send a firm quote.
        </p>

        {error && (
          <div className="info-callout red" style={{ marginBottom: 16 }}>
            <ShieldAlert size={16} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        {successId && (
          <div className="info-callout green" style={{ marginBottom: 16 }}>
            <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
            <div>
              <strong>Request submitted ({successId})!</strong> Added to your basket&apos;s{' '}
              <em>Pending Verification</em> section and routed to our London Quotation Queue. Once our team prices it, you&apos;ll approve it in your Action Centre.
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className={`btn btn-sm ${procurementMethod === 'physical' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setProcurementMethod('physical')}
            >
              <MapPin size={14} /> London Physical Store Runner
            </button>
            <button
              type="button"
              className={`btn btn-sm ${procurementMethod === 'online' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setProcurementMethod('online')}
            >
              Online Custom Sourcing
            </button>
          </div>

          <div>
            <label className="field-label" htmlFor="req-title">
              Product Name / Description *
            </label>
            <input
              id="req-title"
              className="input"
              required
              placeholder="e.g. Fortnum & Mason Royal Blend Tea 250g Caddy or M&S Bakery All-Butter Flapjacks"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label className="field-label" htmlFor="req-retailer">
                Preferred UK Store
              </label>
              <input
                id="req-retailer"
                className="input"
                value={preferredRetailer}
                onChange={(e) => setPreferredRetailer(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="req-brand">
                Brand (optional)
              </label>
              <input
                id="req-brand"
                className="input"
                placeholder="e.g. Fortnum & Mason"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
              />
            </div>
          </div>

          {procurementMethod === 'physical' && (
            <div>
              <label className="field-label" htmlFor="req-branch">
                Suggested London Store / Branch
              </label>
              <input
                id="req-branch"
                className="input"
                placeholder="e.g. M&S Marble Arch, Harrods Knightsbridge, Selfridges Oxford Street"
                value={physicalBranch}
                onChange={(e) => setPhysicalBranch(e.target.value)}
              />
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.7fr 1fr', gap: 12 }}>
            <div>
              <label className="field-label" htmlFor="req-variant">
                Size / Variant
              </label>
              <input
                id="req-variant"
                className="input"
                placeholder="e.g. 250g Tin"
                value={variant}
                onChange={(e) => setVariant(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="req-qty">
                Quantity
              </label>
              <input
                id="req-qty"
                type="number"
                min={1}
                className="input"
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="req-budget">
                Max Budget (£)
              </label>
              <input
                id="req-budget"
                type="number"
                step="0.5"
                className="input"
                placeholder="e.g. 25.00"
                value={maxBudgetGbp}
                onChange={(e) => setMaxBudgetGbp(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="field-label" htmlFor="req-notes">
              Additional Instructions or Substitution Notes
            </label>
            <textarea
              id="req-notes"
              className="textarea"
              rows={3}
              placeholder="e.g. Prefer the gold refillable tin; please ask before substituting."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={submitting || !title.trim()}>
            <Send size={16} />
            {submitting ? 'Submitting to UK Team...' : 'Submit for Manual Quotation'}
          </button>
        </form>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="surface-card" style={{ padding: 24 }}>
          <h3 style={{ fontSize: 22, marginBottom: 12 }}>How London In-Store Sourcing Works</h3>
          <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 10, color: 'var(--ink-secondary)', fontSize: 14 }}>
            <li>
              <strong>You describe the item</strong> — even if it isn&apos;t listed online anywhere.
            </li>
            <li>
              <strong>Our UK procurement desk verifies</strong> store availability, air-freight eligibility (ambient/non-hazardous), gross weight, and sends a firm GBP/NGN quotation to your Action Centre.
            </li>
            <li>
              <strong>Combined in one Lagos box</strong> — physical store runs are batched across Central London and packed together with your Ocado, Waitrose, and M&amp;S online items.
            </li>
            <li>
              <strong>Zero silent substitutions</strong> — if an item is out of stock on the shelf, our runner sends you a photo and asks for approval before buying an alternative.
            </li>
          </ol>
        </div>

        <div className="surface-card" style={{ padding: 24 }}>
          <h4 style={{ fontSize: 17, marginBottom: 10 }}>Popular London Physical Runs</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              { title: 'Fortnum & Mason Royal Blend Tea 250g Caddy', store: 'Fortnum & Mason', branch: '181 Piccadilly, London W1A', budget: '24' },
              { title: 'Selfridges Selection Belgian Chocolate Truffle Box', store: 'Selfridges Foodhall', branch: '400 Oxford St, London W1A', budget: '18' },
              { title: 'M&S Foodhall Extremely Chocolaty Biscuit Selection Tin', store: 'M&S Food', branch: 'Marble Arch, London W1', budget: '15' },
            ].map((ex) => (
              <button
                key={ex.title}
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ justifyContent: 'flex-start', textAlign: 'left', borderRadius: 12 }}
                onClick={() => {
                  setTitle(ex.title);
                  setPreferredRetailer(ex.store);
                  setPhysicalBranch(ex.branch);
                  setMaxBudgetGbp(ex.budget);
                  setProcurementMethod('physical');
                }}
              >
                {ex.title}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
