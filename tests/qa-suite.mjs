import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.QA_PORT || 8097);
const BASE = `http://127.0.0.1:${PORT}`;

let serverProc = null;

async function waitForHealth(timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Server failed to become healthy within timeout');
}

async function req(urlPath, options = {}) {
  const res = await fetch(`${BASE}${urlPath}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-json (CSV / HTML)
  }
  return { status: res.status, ok: res.ok, json, text };
}

const QA_DB_PATH = path.resolve(process.cwd(), 'data', 'qa-test.db');

test.before(async () => {
  for (const ext of ['', '-shm', '-wal']) {
    if (fs.existsSync(QA_DB_PATH + ext)) fs.unlinkSync(QA_DB_PATH + ext);
  }

  serverProc = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: String(PORT), DB_PATH: QA_DB_PATH },
    stdio: 'pipe',
  });

  await waitForHealth();
});

test.after(() => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill('SIGTERM');
  }
  for (const ext of ['', '-shm', '-wal']) {
    if (fs.existsSync(QA_DB_PATH + ext)) {
      try { fs.unlinkSync(QA_DB_PATH + ext); } catch {}
    }
  }
});

test('1. Storefront Bootstrap, Search & Retailer Filtering', async () => {
  const boot = await req('/api/bootstrap?customerId=cust_amara');
  assert.equal(boot.status, 200);
  assert.equal(boot.json.settings.min_order_gbp, 50);
  assert.equal(boot.json.settings.service_charge_rate, 0.25);
  assert.equal(boot.json.settings.base_freight_per_kg_gbp, 6.5);
  assert.ok(boot.json.retailers.length >= 6);

  const search = await req('/api/products?q=shortbread');
  assert.equal(search.status, 200);
  assert.ok(search.json.products.some((p) => p.name.includes('Shortbread')));

  const physical = await req('/api/products?method=physical');
  assert.equal(physical.status, 200);
  assert.ok(physical.json.products.every((p) => p.procurement_method === 'physical'));
});

test('2. Eligibility Engine Blocks Prohibited Items (Chilled, Aerosols, Power Banks)', async () => {
  const addProhibited = await req('/api/basket/items', {
    method: 'POST',
    body: JSON.stringify({
      customerId: 'cust_chidi',
      items: [
        { productId: 'prod_ms_cream', quantity: 1 },
        { productId: 'prod_boots_aerosol', quantity: 1 },
        { productId: 'prod_jl_powerbank', quantity: 1 },
      ],
    }),
  });
  assert.equal(addProhibited.status, 200);
  assert.equal(addProhibited.json.rejected.length, 3);
  assert.equal(addProhibited.json.basket.quotation.eligibleCount, 0);

  const reqProhibited = await req('/api/requests', {
    method: 'POST',
    body: JSON.stringify({
      customerId: 'cust_chidi',
      title: 'Safety Matches & Lighter Fluid',
      preferredRetailer: 'Tesco',
    }),
  });
  assert.equal(reqProhibited.status, 422);
});

test('3. Bulk Link Importer: Deduplication, Open UK Retailer & Partial Failure Isolation', async () => {
  const links = await req('/api/import/links', {
    method: 'POST',
    body: JSON.stringify({
      linksText: [
        'https://www.ocado.com/products/yorkshire-tea-240-teabags-12409011',
        'https://www.ocado.com/products/yorkshire-tea-240-teabags-12409011',
        'https://www.fortnumandmason.com/piccadilly-tea-250g',
        'https://www.ocado.com/products/m-s-cornish-clotted-cream-511092011',
      ].join('\n'),
    }),
  });
  assert.equal(links.status, 200);
  assert.equal(links.json.duplicatesSkipped.length, 1);
  assert.equal(links.json.resolvedCount, 1);
  assert.equal(links.json.manualReviewCount, 1);
  assert.equal(links.json.prohibitedCount, 1);
});

test('4. Snap & Shop Presets Distinguish Exact, Confirm-Variant & Manual Items', async () => {
  const trolley = await req('/api/snap-shop/analyze', {
    method: 'POST',
    body: JSON.stringify({ preset: 'ocado_trolley' }),
  });
  assert.equal(trolley.status, 200);
  assert.equal(trolley.json.items.length, 4);
  assert.ok(trolley.json.items.some((i) => i.matchStatus === 'exact_match'));
  assert.ok(trolley.json.items.some((i) => i.matchStatus === 'confirm_variant'));

  const list = await req('/api/snap-shop/analyze', {
    method: 'POST',
    body: JSON.stringify({ preset: 'handwritten_list' }),
  });
  assert.equal(list.status, 200);
  assert.ok(list.json.items.some((i) => i.product?.eligibility_status === 'prohibited'));
  assert.ok(list.json.items.some((i) => i.matchStatus === 'unidentified'));
});

test('5. Conversational Commerce Personal Shopper Handles Curated Baskets, Quotes & URLs', async () => {
  const bundle = await req('/api/concierge/message', {
    method: 'POST',
    body: JSON.stringify({ customerId: 'cust_amara', message: 'Build me a £60 British breakfast & tea basket' }),
  });
  assert.equal(bundle.status, 200);
  assert.ok(bundle.json.assistantMessage.attachments.products.length >= 4);

  const calc = await req('/api/concierge/message', {
    method: 'POST',
    body: JSON.stringify({ customerId: 'cust_amara', message: 'How much is £100 with 5.5kg freight in naira?' }),
  });
  assert.equal(calc.status, 200);
  assert.equal(calc.json.assistantMessage.attachments.quote.service, 25);
  assert.equal(calc.json.assistantMessage.attachments.quote.freight, 35.75);
  assert.equal(calc.json.assistantMessage.attachments.quote.totalGbp, 160.75);
});

test('6. £50 Minimum Enforcement, 25% Service Fee, £6.50/kg Freight & Idempotent Checkout', async () => {
  // Add £10 item to fresh customer cust_chidi -> should fail £50 minimum
  await req('/api/basket/items', {
    method: 'POST',
    body: JSON.stringify({
      customerId: 'cust_chidi',
      items: [{ productId: 'prod_ms_shortbread', quantity: 2 }],
    }),
  });

  const underMin = await req('/api/checkout', {
    method: 'POST',
    body: JSON.stringify({
      customerId: 'cust_chidi',
      recipientName: 'Chidi Okonkwo',
      deliveryAddress: '31 Oduduwa Crescent, Ikeja GRA',
      lagosZone: 'Ikeja GRA',
      acceptedTerms: true,
    }),
  });
  assert.equal(underMin.status, 400);
  assert.match(underMin.json.error, /Minimum eligible product subtotal is £50/i);

  // Add enough eligible items to cross £50 + one requires_review item (must stay pending!)
  await req('/api/basket/items', {
    method: 'POST',
    body: JSON.stringify({
      customerId: 'cust_chidi',
      items: [
        { productId: 'prod_jl_hamper', quantity: 1 },
        { productId: 'prod_harrods_tea', quantity: 1 },
        { productId: 'prod_boots_vitamins', quantity: 1 },
      ],
    }),
  });

  const basketRes = await req('/api/basket?customerId=cust_chidi&zone=Ikeja%20GRA');
  const q = basketRes.json.quotation;
  assert.equal(q.meetsMinimum, true);
  assert.equal(q.pendingCount, 1);
  assert.equal(q.serviceChargeGbp, Number((q.productSubtotalGbp * 0.25).toFixed(2)));
  assert.equal(q.estimatedFreightGbp, Number((q.weights.estimatedChargeableKg * 6.5).toFixed(2)));

  // Idempotent checkout test
  const idemKey = 'qa_idem_checkout_001';
  const chk1 = await req('/api/checkout', {
    method: 'POST',
    body: JSON.stringify({
      customerId: 'cust_chidi',
      recipientName: 'Chidi Okonkwo',
      deliveryAddress: '31 Oduduwa Crescent, Ikeja GRA',
      lagosZone: 'Ikeja GRA',
      paymentMethod: 'bank_transfer',
      paymentCurrency: 'NGN',
      acceptedTerms: true,
      idempotencyKey: idemKey,
    }),
  });
  assert.equal(chk1.status, 201);
  assert.equal(chk1.json.payment.status, 'pending_verification');
  assert.ok(chk1.json.payment.virtual_account_number);
  // Pending item must remain in basket after eligible checkout
  assert.equal(chk1.json.basket.quotation.pendingCount, 1);
  assert.equal(chk1.json.basket.quotation.eligibleCount, 0);

  const chkDup = await req('/api/checkout', {
    method: 'POST',
    body: JSON.stringify({
      customerId: 'cust_chidi',
      recipientName: 'Chidi Okonkwo',
      deliveryAddress: '31 Oduduwa Crescent, Ikeja GRA',
      acceptedTerms: true,
      idempotencyKey: idemKey,
    }),
  });
  assert.equal(chkDup.status, 200);
  assert.equal(chkDup.json.idempotentHit, true);
  assert.equal(chkDup.json.order.id, chk1.json.order.id);
});

test('7. Full Operations CMS Lifecycle: Bank Verify → Online PO Savings → Hub Receiving Weight → Volumetric Packing Tolerance → Manifest CSV', async () => {
  // Verify pending bank transfer in Finance
  const fin = await req('/api/admin/finance');
  const pendingPay = fin.json.payments.find((p) => p.status === 'pending_verification');
  assert.ok(pendingPay);

  const verify = await req(`/api/admin/payments/${pendingPay.id}/verify`, {
    method: 'POST',
    body: JSON.stringify({ receivedAmount: pendingPay.expected_amount }),
  });
  assert.equal(verify.status, 200);
  assert.equal(verify.json.status, 'verified');

  // Create consolidated online procurement PO with retained savings
  const proc = await req('/api/admin/procurement');
  assert.ok(proc.json.unbatched.length > 0);
  const targetRetailer = proc.json.unbatched[0].procurement_retailer;
  const groupItems = proc.json.unbatched.filter((i) => i.procurement_retailer === targetRetailer);
  const quotedSum = groupItems.reduce((s, i) => s + i.quoted_unit_price_gbp * i.quantity, 0);

  const batch = await req('/api/admin/procurement/batches', {
    method: 'POST',
    body: JSON.stringify({
      retailerName: targetRetailer,
      itemIds: groupItems.map((i) => i.id),
      actualProductCostGbp: Number((quotedSum - 4.0).toFixed(2)),
    }),
  });
  assert.equal(batch.status, 201);
  assert.equal(batch.json.savings, 4.0);

  // Receive item at UK hub & verify weight propagates to Product DB
  const recvList = await req('/api/admin/receiving');
  const sampleItem = recvList.json.items.find((i) => i.product_id);
  assert.ok(sampleItem);
  const recv = await req('/api/admin/receiving/receive-item', {
    method: 'POST',
    body: JSON.stringify({
      orderItemId: sampleItem.id,
      receivedQty: sampleItem.quantity,
      verifiedUnitGrossKg: 0.77,
    }),
  });
  assert.equal(recv.status, 200);

  // Packing over tolerance (> £3.25) triggers automatic hold + customer decision
  const packData = await req('/api/admin/packing');
  const targetOrder = packData.json.readyOrders[0];
  assert.ok(targetOrder);
  const overPack = await req('/api/admin/packing/pack-order', {
    method: 'POST',
    body: JSON.stringify({
      orderId: targetOrder.id,
      actualWeightKg: targetOrder.estimated_chargeable_kg + 2.5,
      lengthCm: 50,
      widthCm: 40,
      heightCm: 30,
      eligibilityReverified: true,
    }),
  });
  assert.equal(overPack.status, 200);
  assert.equal(overPack.json.withinTolerance, false);

  // Shipment Customs Manifest CSV export & Accounting CSV export
  const ships = await req('/api/admin/shipments');
  const manifest = await req(`/api/admin/shipments/${ships.json.shipments[0].id}/manifest.csv`);
  assert.equal(manifest.status, 200);
  assert.match(manifest.text, /ShipmentRef,PackageCode,OrderNumber/);

  const financeCsv = await req('/api/admin/finance/export.csv');
  assert.equal(financeCsv.status, 200);
  assert.match(financeCsv.text, /OrderNumber,Date,Currency,FXRate/);
});

test('8. Manual Quotation Approval Flow & Substitution Rejection Partial Refund', async () => {
  // Admin quotes pending request -> lands in Customer Action Centre -> Customer approves -> joins eligible basket
  const reqs = await req('/api/admin/requests');
  const pendingReq = reqs.json.requests.find((r) => r.status === 'pending_review');
  assert.ok(pendingReq);

  const quoted = await req(`/api/admin/requests/${pendingReq.id}/quote`, {
    method: 'POST',
    body: JSON.stringify({
      quotedUnitPriceGbp: 21.5,
      estimatedGrossKg: 0.42,
      eligibilityStatus: 'allowed',
      procurementMethod: 'physical',
      adminNotes: 'Verified at Piccadilly.',
    }),
  });
  assert.equal(quoted.status, 200);

  const decs = await req(`/api/decisions?customerId=${pendingReq.customer_id}`);
  const quoteDec = decs.json.decisions.find((d) => d.request_id === pendingReq.id && d.status === 'pending');
  assert.ok(quoteDec);

  const approveQuote = await req(`/api/decisions/${quoteDec.id}/respond`, {
    method: 'POST',
    body: JSON.stringify({ action: 'approved' }),
  });
  assert.equal(approveQuote.status, 200);

  // Decline seeded substitution on cust_amara -> automated item + 25% fee refund
  const amaraDecs = await req('/api/decisions?customerId=cust_amara');
  const subDec = amaraDecs.json.decisions.find((d) => d.decision_type === 'substitution' && d.status === 'pending');
  assert.ok(subDec);

  const declineSub = await req(`/api/decisions/${subDec.id}/respond`, {
    method: 'POST',
    body: JSON.stringify({ action: 'rejected' }),
  });
  assert.equal(declineSub.status, 200);

  const amaraOrders = await req('/api/orders?customerId=cust_amara');
  const subOrder = amaraOrders.json.orders.find((o) => o.id === subDec.order_id);
  assert.ok(subOrder.refunds.length >= 1);
});

test('9. Commercial Settings Validation & Live FX Recalculation', async () => {
  const bad = await req('/api/admin/settings', {
    method: 'PATCH',
    body: JSON.stringify({ gbp_to_ngn_rate: 'not-a-number' }),
  });
  assert.equal(bad.status, 400);
  assert.match(bad.json.error, /Invalid value for gbp_to_ngn_rate/i);

  const neg = await req('/api/admin/settings', {
    method: 'PATCH',
    body: JSON.stringify({ base_freight_per_kg_gbp: -5 }),
  });
  assert.equal(neg.status, 400);

  const ok = await req('/api/admin/settings', {
    method: 'PATCH',
    body: JSON.stringify({ gbp_to_ngn_rate: 2200, exchange_spread_pct: 2 }),
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.settings.gbp_to_ngn_rate, 2200);

  const basket = await req('/api/basket?customerId=cust_amara');
  assert.equal(basket.json.quotation.effectiveFxRate, 2244);
});

