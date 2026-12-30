import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { db, uid } from './db.js';
import { evaluateEligibility } from './engines/eligibilityEngine.js';
import { computeVolumetricAndChargeable } from './engines/weightEngine.js';
import { calculateQuotation, getCommercialSettings } from './engines/quotationEngine.js';
import {
  searchProducts,
  parseBulkProductLinks,
  analyzeSnapAndShop,
  processConciergeMessage,
} from './engines/intelligenceEngine.js';

const app = express();
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '.jpg').replace(/[^a-zA-Z0-9.]/g, '') || '.jpg';
    cb(null, `snap_${Date.now()}_${Math.random().toString(36).slice(2, 7)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image uploads (PNG, JPG, WebP) are supported for Snap & Shop.'));
  },
});

app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

function logAudit(actor, role, action, entityType, entityId, details) {
  db.prepare(`
    INSERT INTO audit_logs (id, actor, role, action, entity_type, entity_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(uid('aud'), actor, role, action, entityType, entityId || null, details, new Date().toISOString());
}

function getCustomer(customerId) {
  const id = customerId || 'cust_amara';
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) || db.prepare('SELECT * FROM customers LIMIT 1').get();
  return {
    ...c,
    saved_addresses: JSON.parse(c.saved_addresses_json || '[]'),
  };
}

function getCustomerBasketPayload(customerId, lagosZone = 'Ikoyi') {
  const items = db
    .prepare('SELECT * FROM basket_items WHERE customer_id = ? ORDER BY created_at DESC')
    .all(customerId);
  const quotation = calculateQuotation(items, lagosZone);
  return { items, quotation };
}

// ============================================================================
// CUSTOMER & CONVERSATIONAL COMMERCE ROUTES
// ============================================================================

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'premier-groceries', timestamp: new Date().toISOString() });
});

app.get('/api/bootstrap', (req, res) => {
  const customer = getCustomer(req.query.customerId);
  const zone = req.query.zone || customer.saved_addresses?.[0]?.zone || 'Ikoyi';
  const settings = getCommercialSettings();
  const retailers = db.prepare('SELECT * FROM retailers WHERE is_active = 1').all();
  const customers = db.prepare('SELECT id, full_name, email, phone, segment, default_currency, saved_addresses_json FROM customers').all().map((c) => ({
    ...c,
    saved_addresses: JSON.parse(c.saved_addresses_json || '[]'),
  }));
  const categories = db
    .prepare('SELECT DISTINCT category FROM products WHERE is_active = 1 ORDER BY category')
    .all()
    .map((r) => r.category);
  const basket = getCustomerBasketPayload(customer.id, zone);
  const pendingDecisionsCount = db
    .prepare("SELECT COUNT(*) as c FROM customer_decisions WHERE customer_id = ? AND status = 'pending'")
    .get(customer.id).c;
  const savedLists = db
    .prepare('SELECT * FROM saved_lists WHERE customer_id = ? ORDER BY created_at DESC')
    .all(customer.id)
    .map((l) => ({ ...l, items: JSON.parse(l.items_json || '[]') }));

  res.json({
    settings,
    customer,
    customers,
    retailers,
    categories,
    basket,
    pendingDecisionsCount,
    savedLists,
  });
});

app.get('/api/products', (req, res) => {
  const { q, retailer, category, eligibility, method, maxPrice } = req.query;
  const products = searchProducts({ q, retailer, category, eligibility, method, maxPrice });
  res.json({ products, total: products.length });
});

app.post('/api/import/links', (req, res) => {
  const { linksText } = req.body || {};
  if (!linksText || !linksText.trim()) {
    return res.status(400).json({ error: 'Please paste at least one UK product URL.' });
  }
  const result = parseBulkProductLinks(linksText);
  res.json(result);
});

app.post('/api/snap-shop/analyze', upload.single('image'), (req, res) => {
  try {
    const preset = req.body?.preset || '';
    const rawText = req.body?.rawText || '';
    const filename = req.file?.originalname || '';
    const imageUrl = req.file ? `/uploads/${req.file.filename}` : '';
    const analysis = analyzeSnapAndShop({ preset, rawText, filename, imageUrl });
    res.json(analysis);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Image analysis failed.' });
  }
});

app.post('/api/requests', (req, res) => {
  const {
    customerId = 'cust_amara',
    requestType = 'custom_request',
    sourceInput = '',
    imageUrl = '/images/hero-pantry.jpg',
    title,
    brand = '',
    preferredRetailer = 'Any UK Retailer',
    physicalBranch = '',
    variant = 'Standard',
    quantity = 1,
    maxBudgetGbp = null,
    notes = '',
    procurementMethod = 'online',
    addToPendingBasket = true,
  } = req.body || {};

  if (!title || !title.trim()) {
    return res.status(400).json({ error: 'Product description or title is required.' });
  }

  const elig = evaluateEligibility({ name: `${title} ${notes}`, category: preferredRetailer });
  if (elig.status === 'prohibited') {
    return res.status(422).json({
      error: elig.reason,
      eligibility: elig,
    });
  }

  const now = new Date().toISOString();
  const reqId = uid('req');
  db.prepare(`
    INSERT INTO product_requests (
      id, customer_id, request_type, source_input, image_url, title, brand,
      preferred_retailer, physical_branch, variant, quantity, max_budget_gbp,
      notes, status, eligibility_status, procurement_method, procurement_lead_days,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', 'requires_review', ?, ?, ?, ?)
  `).run(
    reqId,
    customerId,
    requestType,
    sourceInput || title,
    imageUrl,
    title.trim(),
    brand,
    preferredRetailer,
    physicalBranch || null,
    variant,
    Math.max(1, Number(quantity || 1)),
    maxBudgetGbp ? Number(maxBudgetGbp) : null,
    notes,
    procurementMethod === 'physical' ? 'physical' : 'online',
    procurementMethod === 'physical' ? 4 : 3,
    now,
    now
  );

  if (addToPendingBasket) {
    db.prepare(`
      INSERT INTO basket_items (
        id, customer_id, product_id, request_id, title, brand, retailer_name,
        procurement_retailer, procurement_method, variant, image_url, source_url,
        discovery_method, quantity, quoted_unit_price_gbp, estimated_unit_gross_kg,
        packaging_material, procurement_lead_days, eligibility_status, eligibility_reason,
        item_state, notes, created_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0.5, 'box', ?, 'requires_review', 'Awaiting manual UK quotation from our London procurement team.', 'pending_quote', ?, ?)
    `).run(
      uid('bi'),
      customerId,
      reqId,
      title.trim(),
      brand || preferredRetailer,
      preferredRetailer,
      physicalBranch ? `${preferredRetailer} (${physicalBranch})` : preferredRetailer,
      procurementMethod === 'physical' ? 'physical' : 'online',
      variant,
      imageUrl,
      sourceInput.startsWith('http') ? sourceInput : null,
      requestType,
      Math.max(1, Number(quantity || 1)),
      procurementMethod === 'physical' ? 4 : 3,
      notes || 'Submitted for manual UK price & weight verification.',
      now
    );
  }

  const basket = getCustomerBasketPayload(customerId);
  res.status(201).json({ requestId: reqId, status: 'pending_review', basket });
});

app.get('/api/basket', (req, res) => {
  const customerId = req.query.customerId || 'cust_amara';
  const zone = req.query.zone || 'Ikoyi';
  res.json(getCustomerBasketPayload(customerId, zone));
});

app.post('/api/basket/items', (req, res) => {
  const { customerId = 'cust_amara', items = [], zone = 'Ikoyi' } = req.body || {};
  const list = Array.isArray(items) ? items : [req.body];
  const now = new Date().toISOString();
  const rejected = [];

  for (const entry of list) {
    const prod = entry.productId
      ? db.prepare('SELECT p.*, r.name as retailer_name FROM products p JOIN retailers r ON r.id = p.retailer_id WHERE p.id = ?').get(entry.productId)
      : null;

    if (!prod) continue;

    if (prod.eligibility_status === 'prohibited') {
      rejected.push({ productId: prod.id, name: prod.name, reason: prod.eligibility_reason });
      continue;
    }

    const qty = Math.max(1, Number(entry.quantity || 1));
    const itemState = prod.eligibility_status === 'requires_review' ? 'pending_quote' : 'eligible';

    const existing = db
      .prepare('SELECT * FROM basket_items WHERE customer_id = ? AND product_id = ? AND item_state = ?')
      .get(customerId, prod.id, itemState);

    if (existing) {
      db.prepare('UPDATE basket_items SET quantity = quantity + ? WHERE id = ?').run(qty, existing.id);
    } else {
      const unitGross = prod.verified_gross_weight_kg || prod.estimated_gross_weight_kg;
      db.prepare(`
        INSERT INTO basket_items (
          id, customer_id, product_id, request_id, title, brand, retailer_name,
          procurement_retailer, procurement_method, variant, image_url, source_url,
          discovery_method, quantity, quoted_unit_price_gbp, estimated_unit_gross_kg,
          packaging_material, procurement_lead_days, eligibility_status, eligibility_reason,
          item_state, notes, created_at
        ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        uid('bi'),
        customerId,
        prod.id,
        prod.name,
        prod.brand,
        prod.retailer_name,
        prod.procurement_retailer,
        prod.procurement_method,
        `${prod.variant} · ${prod.pack_size}`,
        prod.image_url,
        prod.source_url,
        entry.discoveryMethod || 'search',
        qty,
        prod.quoted_price_gbp,
        unitGross,
        prod.packaging_material,
        prod.procurement_lead_days,
        prod.eligibility_status,
        prod.eligibility_reason,
        itemState,
        entry.notes || null,
        now
      );
    }
  }

  const basket = getCustomerBasketPayload(customerId, zone);
  res.json({ basket, rejected });
});

app.patch('/api/basket/items/:id', (req, res) => {
  const { id } = req.params;
  const { quantity, zone = 'Ikoyi' } = req.body || {};
  const item = db.prepare('SELECT * FROM basket_items WHERE id = ?').get(id);
  if (!item) return res.status(404).json({ error: 'Basket item not found.' });

  const nextQty = Number(quantity);
  if (nextQty <= 0) {
    db.prepare('DELETE FROM basket_items WHERE id = ?').run(id);
  } else {
    db.prepare('UPDATE basket_items SET quantity = ? WHERE id = ?').run(nextQty, id);
  }

  res.json({ basket: getCustomerBasketPayload(item.customer_id, zone) });
});

app.delete('/api/basket/items/:id', (req, res) => {
  const { id } = req.params;
  const zone = req.query.zone || 'Ikoyi';
  const item = db.prepare('SELECT * FROM basket_items WHERE id = ?').get(id);
  if (!item) return res.status(404).json({ error: 'Basket item not found.' });
  db.prepare('DELETE FROM basket_items WHERE id = ?').run(id);
  res.json({ basket: getCustomerBasketPayload(item.customer_id, zone) });
});

app.post('/api/basket/save-list', (req, res) => {
  const { customerId = 'cust_amara', name = 'Saved UK Pantry List' } = req.body || {};
  const items = db
    .prepare("SELECT product_id, quantity FROM basket_items WHERE customer_id = ? AND product_id IS NOT NULL AND item_state = 'eligible'")
    .all(customerId);
  if (!items.length) return res.status(400).json({ error: 'Add at least one eligible product to save a list.' });

  const id = uid('list');
  const now = new Date().toISOString();
  db.prepare('INSERT INTO saved_lists (id, customer_id, name, items_json, created_at) VALUES (?, ?, ?, ?, ?)').run(
    id,
    customerId,
    name.trim(),
    JSON.stringify(items.map((i) => ({ productId: i.product_id, quantity: i.quantity }))),
    now
  );
  const savedLists = db
    .prepare('SELECT * FROM saved_lists WHERE customer_id = ? ORDER BY created_at DESC')
    .all(customerId)
    .map((l) => ({ ...l, items: JSON.parse(l.items_json || '[]') }));
  res.status(201).json({ id, savedLists });
});

app.post('/api/basket/reorder/:listId', (req, res) => {
  const { listId } = req.params;
  const { customerId = 'cust_amara', zone = 'Ikoyi' } = req.body || {};
  const list = db.prepare('SELECT * FROM saved_lists WHERE id = ?').get(listId);
  if (!list) return res.status(404).json({ error: 'Saved list not found.' });

  const entries = JSON.parse(list.items_json || '[]');
  const now = new Date().toISOString();
  let refreshedCount = 0;

  for (const e of entries) {
    const prod = db
      .prepare('SELECT p.*, r.name as retailer_name FROM products p JOIN retailers r ON r.id = p.retailer_id WHERE p.id = ? AND p.is_active = 1')
      .get(e.productId);
    if (!prod || prod.eligibility_status === 'prohibited') continue;

    const existing = db
      .prepare("SELECT * FROM basket_items WHERE customer_id = ? AND product_id = ? AND item_state = 'eligible'")
      .get(customerId, prod.id);
    if (existing) {
      db.prepare('UPDATE basket_items SET quantity = quantity + ?, quoted_unit_price_gbp = ? WHERE id = ?').run(
        e.quantity || 1,
        prod.quoted_price_gbp,
        existing.id
      );
    } else {
      db.prepare(`
        INSERT INTO basket_items (
          id, customer_id, product_id, request_id, title, brand, retailer_name,
          procurement_retailer, procurement_method, variant, image_url, source_url,
          discovery_method, quantity, quoted_unit_price_gbp, estimated_unit_gross_kg,
          packaging_material, procurement_lead_days, eligibility_status, eligibility_reason,
          item_state, notes, created_at
        ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'saved_list', ?, ?, ?, ?, ?, ?, ?, 'eligible', 'Refreshed live UK price from saved list', ?)
      `).run(
        uid('bi'),
        customerId,
        prod.id,
        prod.name,
        prod.brand,
        prod.retailer_name,
        prod.procurement_retailer,
        prod.procurement_method,
        `${prod.variant} · ${prod.pack_size}`,
        prod.image_url,
        prod.source_url,
        e.quantity || 1,
        prod.quoted_price_gbp,
        prod.verified_gross_weight_kg || prod.estimated_gross_weight_kg,
        prod.packaging_material,
        prod.procurement_lead_days,
        prod.eligibility_status,
        prod.eligibility_reason,
        now
      );
    }
    refreshedCount++;
  }

  res.json({ refreshedCount, basket: getCustomerBasketPayload(customerId, zone) });
});

// Conversational Personal Shopper
app.get('/api/concierge', (req, res) => {
  const customerId = req.query.customerId || 'cust_amara';
  let conv = db.prepare('SELECT * FROM conversations WHERE customer_id = ? ORDER BY updated_at DESC LIMIT 1').get(customerId);
  const now = new Date().toISOString();
  if (!conv) {
    const convId = uid('conv');
    const cust = getCustomer(customerId);
    db.prepare('INSERT INTO conversations (id, customer_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(
      convId,
      customerId,
      'Your UK Personal Shopper',
      now,
      now
    );
    db.prepare('INSERT INTO conversation_messages (id, conversation_id, role, content, attachments_json, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      uid('msg'),
      convId,
      'assistant',
      `Hello ${cust.full_name.split(' ')[0]}! I'm your personal shopper in London. Tell me what you'd like from M&S Food, Ocado, Waitrose, Boots, or any UK store — or drop product links directly here.`,
      JSON.stringify({
        quickReplies: [
          'Build me a £60 British breakfast & tea basket',
          'Can I ship M&S clotted cream or vitamins to Ikoyi?',
          'Find Yorkshire Tea, Bonne Maman jam, and Duchy pasta',
          'I want a Harrods tea tin picked up in London',
        ],
      }),
      now
    );
    conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
  }

  const messages = db
    .prepare('SELECT * FROM conversation_messages WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(conv.id)
    .map((m) => ({
      ...m,
      attachments: m.attachments_json ? JSON.parse(m.attachments_json) : null,
    }));

  res.json({ conversation: conv, messages });
});

app.post('/api/concierge/message', (req, res) => {
  const { customerId = 'cust_amara', message } = req.body || {};
  if (!message || !message.trim()) return res.status(400).json({ error: 'Message cannot be empty.' });

  const now = new Date().toISOString();
  let conv = db.prepare('SELECT * FROM conversations WHERE customer_id = ? ORDER BY updated_at DESC LIMIT 1').get(customerId);
  if (!conv) {
    const convId = uid('conv');
    db.prepare('INSERT INTO conversations (id, customer_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(
      convId,
      customerId,
      'Your UK Personal Shopper',
      now,
      now
    );
    conv = { id: convId };
  }

  const userMsgId = uid('msg');
  db.prepare('INSERT INTO conversation_messages (id, conversation_id, role, content, attachments_json, created_at) VALUES (?, ?, ?, ?, NULL, ?)').run(
    userMsgId,
    conv.id,
    'user',
    message.trim(),
    now
  );

  const response = processConciergeMessage({ message, customerId });
  const assistantNow = new Date(Date.now() + 10).toISOString();
  const botMsgId = uid('msg');

  db.prepare('INSERT INTO conversation_messages (id, conversation_id, role, content, attachments_json, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    botMsgId,
    conv.id,
    'assistant',
    response.reply,
    JSON.stringify(response.attachments || {}),
    assistantNow
  );
  db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(assistantNow, conv.id);

  res.json({
    userMessage: { id: userMsgId, role: 'user', content: message.trim(), created_at: now },
    assistantMessage: {
      id: botMsgId,
      role: 'assistant',
      content: response.reply,
      attachments: response.attachments,
      created_at: assistantNow,
    },
  });
});

// Checkout & Payment Verification (PRD §14)
app.post('/api/checkout', (req, res) => {
  const {
    customerId = 'cust_amara',
    recipientName,
    recipientPhone,
    deliveryAddress,
    lagosZone = 'Ikoyi',
    deliveryInstructions = '',
    substitutionPreference = 'ask_first',
    paymentCurrency = 'NGN',
    paymentMethod = 'paystack_card',
    acceptedTerms = false,
    idempotencyKey,
  } = req.body || {};

  if (!acceptedTerms) {
    return res.status(400).json({ error: 'Please accept the Premier Groceries service & pricing terms to continue.' });
  }
  if (!recipientName || !deliveryAddress) {
    return res.status(400).json({ error: 'Recipient name and Lagos delivery address are required.' });
  }

  // Idempotent payment protection (PRD §14.4)
  if (idempotencyKey) {
    const existing = db.prepare('SELECT * FROM orders WHERE idempotency_key = ?').get(idempotencyKey);
    if (existing) {
      return res.json({ order: existing, idempotentHit: true });
    }
  }

  const basketItems = db.prepare('SELECT * FROM basket_items WHERE customer_id = ?').all(customerId);
  const eligibleItems = basketItems.filter((i) => i.item_state === 'eligible' && i.eligibility_status === 'allowed');
  const quotation = calculateQuotation(basketItems, lagosZone);

  if (!eligibleItems.length) {
    return res.status(400).json({ error: 'No eligible items ready for checkout.' });
  }
  if (!quotation.meetsMinimum) {
    return res.status(400).json({
      error: `Minimum eligible product subtotal is £${quotation.minOrderGbp.toFixed(2)}. Add £${quotation.shortfallGbp.toFixed(2)} more to proceed.`,
    });
  }

  const now = new Date().toISOString();
  const orderId = uid('ord');
  const orderNumber = `PG-${Math.floor(261050 + Math.random() * 88000)}`;
  const isBankTransfer = paymentMethod === 'bank_transfer';
  const paymentStatus = isBankTransfer ? 'pending_verification' : 'verified';
  const orderStatus = isBankTransfer ? 'payment_confirmed' : 'shopping_in_progress';
  const paymentFeeGbp = Number((quotation.totalGbp * (isBankTransfer ? 0.005 : 0.015)).toFixed(2));

  db.prepare(`
    INSERT INTO orders (
      id, order_number, customer_id, recipient_name, recipient_phone, delivery_address,
      lagos_zone, delivery_instructions, substitution_preference, payment_currency,
      payment_method, payment_status, order_status, exchange_rate_locked,
      product_subtotal_gbp, service_charge_gbp, estimated_weight_kg, packaging_allowance_kg,
      estimated_chargeable_kg, estimated_freight_gbp, other_charges_gbp, discount_gbp,
      total_gbp, total_ngn, payment_fee_gbp, estimated_dispatch_date, estimated_delivery_window,
      idempotency_key, internal_notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    orderId,
    orderNumber,
    customerId,
    recipientName,
    recipientPhone || '+234 800 000 0000',
    deliveryAddress,
    lagosZone,
    deliveryInstructions,
    substitutionPreference,
    paymentCurrency,
    paymentMethod,
    paymentStatus,
    orderStatus,
    quotation.effectiveFxRate,
    quotation.productSubtotalGbp,
    quotation.serviceChargeGbp,
    quotation.weights.productsGrossKg,
    quotation.weights.packagingAllowanceKg,
    quotation.weights.estimatedChargeableKg,
    quotation.estimatedFreightGbp,
    quotation.otherChargesGbp,
    quotation.totalGbp,
    quotation.totalNgn,
    paymentFeeGbp,
    quotation.delivery.dispatchDateIso,
    quotation.delivery.deliveryWindow,
    idempotencyKey || uid('idem'),
    isBankTransfer ? 'Awaiting server-side bank transfer verification before procurement starts.' : 'Verified online checkout; queued for UK procurement.',
    now,
    now
  );

  const insOi = db.prepare(`
    INSERT INTO order_items (
      id, order_id, product_id, title, brand, retailer_name, procurement_retailer,
      procurement_method, discovery_method, variant, image_url, source_url, quantity,
      quoted_unit_price_gbp, estimated_unit_gross_kg, packaging_material, item_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_procurement')
  `);

  for (const item of eligibleItems) {
    insOi.run(
      uid('oi'),
      orderId,
      item.product_id,
      item.title,
      item.brand,
      item.retailer_name,
      item.procurement_retailer,
      item.procurement_method,
      item.discovery_method,
      item.variant,
      item.image_url,
      item.source_url,
      item.quantity,
      item.quoted_unit_price_gbp,
      item.estimated_unit_gross_kg,
      item.packaging_material
    );
  }

  const payRef = `${isBankTransfer ? 'DVA' : paymentCurrency === 'GBP' ? 'GBP' : 'PSK'}-${orderNumber}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const expectedAmount = paymentCurrency === 'GBP' ? quotation.totalGbp : quotation.totalNgn;
  const dvaAccount = isBankTransfer ? `9940${Math.floor(100000 + Math.random() * 899999)}` : null;

  db.prepare(`
    INSERT INTO payments (
      id, order_id, customer_id, reference, method, currency, expected_amount,
      received_amount, virtual_account_number, virtual_bank_name, status,
      reconciliation_note, verified_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    uid('pay'),
    orderId,
    customerId,
    payRef,
    paymentMethod,
    paymentCurrency,
    expectedAmount,
    isBankTransfer ? 0 : expectedAmount,
    dvaAccount,
    isBankTransfer ? 'Providus Bank (Premier Groceries Dedicated Virtual Account)' : null,
    paymentStatus,
    isBankTransfer
      ? 'Unique DVA generated — awaiting finance confirmation (screenshots alone do not verify payment).'
      : 'Server-side payment webhook verified.',
    isBankTransfer ? null : now,
    now
  );

  // Remove ONLY checked-out eligible items (leave pending manual-quote items in basket!)
  db.prepare("DELETE FROM basket_items WHERE customer_id = ? AND item_state = 'eligible'").run(customerId);

  logAudit(
    recipientName,
    'customer',
    'order_created',
    'order',
    orderId,
    `Order ${orderNumber} placed (${paymentMethod}, ${paymentCurrency} ${expectedAmount.toLocaleString()}, locked FX ₦${quotation.effectiveFxRate}/£).`
  );

  const createdOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  const payment = db.prepare('SELECT * FROM payments WHERE order_id = ?').get(orderId);
  const basket = getCustomerBasketPayload(customerId, lagosZone);

  res.status(201).json({ order: createdOrder, payment, basket });
});

app.get('/api/orders', (req, res) => {
  const customerId = req.query.customerId || 'cust_amara';
  const orders = db.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC').all(customerId);
  const enriched = orders.map((o) => ({
    ...o,
    items: db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(o.id),
    payment: db.prepare('SELECT * FROM payments WHERE order_id = ?').get(o.id),
    package: db.prepare('SELECT * FROM packages WHERE order_id = ?').get(o.id),
    delivery: db.prepare('SELECT * FROM lagos_deliveries WHERE order_id = ?').get(o.id),
    refunds: db.prepare('SELECT * FROM refunds WHERE order_id = ?').all(o.id),
  }));
  res.json({ orders: enriched });
});

app.get('/api/decisions', (req, res) => {
  const customerId = req.query.customerId || 'cust_amara';
  const rows = db
    .prepare('SELECT * FROM customer_decisions WHERE customer_id = ? ORDER BY created_at DESC')
    .all(customerId)
    .map((d) => ({
      ...d,
      original_item: d.original_item_json ? JSON.parse(d.original_item_json) : null,
      proposed_item: d.proposed_item_json ? JSON.parse(d.proposed_item_json) : null,
      order_number: d.order_id ? db.prepare('SELECT order_number FROM orders WHERE id = ?').get(d.order_id)?.order_number : null,
    }));
  res.json({ decisions: rows });
});

app.post('/api/decisions/:id/respond', (req, res) => {
  const { id } = req.params;
  const { action, note = '' } = req.body || {}; // 'approved' | 'rejected'
  const dec = db.prepare('SELECT * FROM customer_decisions WHERE id = ?').get(id);
  if (!dec) return res.status(404).json({ error: 'Decision not found.' });
  if (!['approved', 'rejected'].includes(action)) {
    return res.status(400).json({ error: 'Action must be approved or rejected.' });
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE customer_decisions SET status = ?, customer_response_note = ?, resolved_at = ? WHERE id = ?').run(
    action,
    note,
    now,
    id
  );

  // Handle downstream side effects cleanly
  if (dec.decision_type === 'substitution' && dec.order_item_id) {
    const oi = db.prepare('SELECT * FROM order_items WHERE id = ?').get(dec.order_item_id);
    const ord = db.prepare('SELECT * FROM orders WHERE id = ?').get(dec.order_id);

    if (action === 'approved') {
      const proposed = dec.proposed_item_json ? JSON.parse(dec.proposed_item_json) : {};
      db.prepare("UPDATE order_items SET title = ?, item_status = 'purchased', notes = 'Customer approved substitution' WHERE id = ?").run(
        proposed.title || oi.title,
        oi.id
      );
      if (ord) {
        db.prepare("UPDATE orders SET order_status = 'purchased_from_retailers', updated_at = ? WHERE id = ?").run(now, ord.id);
      }
    } else {
      // PRD §15.4: Refund unavailable item + proportional 25% service charge without penalising £50 minimum!
      db.prepare("UPDATE order_items SET item_status = 'refunded', notes = 'Customer declined substitute — refunded' WHERE id = ?").run(oi.id);
      if (ord && oi) {
        const itemQuoted = Number((oi.quoted_unit_price_gbp * oi.quantity).toFixed(2));
        const refundGbp = Number((itemQuoted * 1.25).toFixed(2));
        const refundNgn = Math.round(refundGbp * ord.exchange_rate_locked);
        db.prepare(`
          INSERT INTO refunds (id, order_id, customer_id, amount_gbp, amount_ngn, reason, status, created_by, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 'processed', 'Automated Substitution Refund', ?)
        `).run(uid('ref'), ord.id, ord.customer_id, refundGbp, refundNgn, `Declined substitution for ${oi.title} (item + 25% service fee; £50 minimum preserved)`, now);
        db.prepare("UPDATE orders SET order_status = 'partially_fulfilled', updated_at = ? WHERE id = ?").run(now, ord.id);
      }
    }
  } else if (dec.decision_type === 'manual_quotation' && dec.request_id) {
    const pr = db.prepare('SELECT * FROM product_requests WHERE id = ?').get(dec.request_id);
    if (action === 'approved' && pr) {
      db.prepare("UPDATE product_requests SET status = 'customer_approved', updated_at = ? WHERE id = ?").run(now, pr.id);
      // Upgrade pending_quote item in basket OR insert eligible item
      const existingBi = db.prepare('SELECT * FROM basket_items WHERE request_id = ?').get(pr.id);
      if (existingBi) {
        db.prepare(`
          UPDATE basket_items
          SET quoted_unit_price_gbp = ?, estimated_unit_gross_kg = ?, eligibility_status = 'allowed',
              eligibility_reason = 'Approved by UK procurement team', item_state = 'eligible',
              procurement_method = ?, procurement_lead_days = ?
          WHERE id = ?
        `).run(pr.quoted_unit_price_gbp, pr.estimated_gross_kg || 0.5, pr.procurement_method, pr.procurement_lead_days || 3, existingBi.id);
      } else {
        db.prepare(`
          INSERT INTO basket_items (
            id, customer_id, product_id, request_id, title, brand, retailer_name,
            procurement_retailer, procurement_method, variant, image_url, source_url,
            discovery_method, quantity, quoted_unit_price_gbp, estimated_unit_gross_kg,
            packaging_material, procurement_lead_days, eligibility_status, eligibility_reason,
            item_state, notes, created_at
          ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'box', ?, 'allowed', 'Manually verified & quoted', 'eligible', ?, ?)
        `).run(
          uid('bi'),
          pr.customer_id,
          pr.id,
          pr.title,
          pr.brand || pr.preferred_retailer,
          pr.preferred_retailer || 'UK Store',
          pr.physical_branch ? `${pr.preferred_retailer} (${pr.physical_branch})` : pr.preferred_retailer || 'UK Store',
          pr.procurement_method || 'online',
          pr.variant || 'Standard',
          pr.image_url || '/images/hero-pantry.jpg',
          pr.source_input?.startsWith('http') ? pr.source_input : null,
          pr.request_type,
          pr.quantity,
          pr.quoted_unit_price_gbp,
          pr.estimated_gross_kg || 0.5,
          pr.procurement_lead_days || 3,
          pr.admin_notes || 'Approved manual quotation',
          now
        );
      }
    } else if (pr) {
      db.prepare("UPDATE product_requests SET status = 'customer_declined', updated_at = ? WHERE id = ?").run(now, pr.id);
      db.prepare('DELETE FROM basket_items WHERE request_id = ?').run(pr.id);
    }
  } else if (dec.decision_type === 'weight_adjustment' && dec.order_id) {
    if (action === 'approved') {
      db.prepare("UPDATE orders SET order_status = 'awaiting_international_dispatch', updated_at = ? WHERE id = ?").run(now, dec.order_id);
      db.prepare("UPDATE packages SET within_tolerance = 1, status = 'ready_for_dispatch' WHERE order_id = ?").run(dec.order_id);
    }
  }

  logAudit('Customer', 'customer', `decision_${action}`, 'customer_decision', id, `${dec.title} ${action} by customer.`);
  res.json({ ok: true, status: action });
});

// ============================================================================
// ADMINISTRATIVE OPERATIONS CMS ROUTES (PRD §17)
// ============================================================================

app.get('/api/admin/overview', (_req, res) => {
  const settings = getCommercialSettings();
  const orders = db.prepare('SELECT * FROM orders').all();
  const requestsPending = db.prepare("SELECT COUNT(*) as c FROM product_requests WHERE status = 'pending_review'").get().c;
  const decisionsPending = db.prepare("SELECT COUNT(*) as c FROM customer_decisions WHERE status = 'pending'").get().c;
  const physicalActive = db.prepare("SELECT COUNT(*) as c FROM physical_shopping_tasks WHERE status != 'completed'").get().c;
  const paymentsPending = db.prepare("SELECT COUNT(*) as c FROM payments WHERE status = 'pending_verification'").get().c;
  const packagesReady = db.prepare("SELECT * FROM packages WHERE status IN ('ready_for_dispatch','assigned_to_shipment')").all();
  const nextShipment = db.prepare("SELECT * FROM international_shipments WHERE status = 'building' ORDER BY planned_dispatch_date ASC LIMIT 1").get();

  const procurementByRetailer = db
    .prepare(`
      SELECT procurement_retailer, procurement_method,
             COUNT(*) as line_count,
             SUM(quantity) as unit_count,
             ROUND(SUM(quoted_unit_price_gbp * quantity), 2) as quoted_gbp
      FROM order_items
      WHERE item_status IN ('awaiting_procurement', 'substitution_pending')
      GROUP BY procurement_retailer, procurement_method
      ORDER BY quoted_gbp DESC
    `)
    .all();

  const gmvGbp = Number(orders.reduce((s, o) => s + Number(o.total_gbp || 0), 0).toFixed(2));
  const serviceRevGbp = Number(orders.reduce((s, o) => s + Number(o.service_charge_gbp || 0), 0).toFixed(2));
  const savingsGbp = Number(orders.reduce((s, o) => s + Number(o.procurement_savings_gbp || 0), 0).toFixed(2));
  const totalCostsGbp = Number(
    orders.reduce(
      (s, o) =>
        s +
        Number(o.uk_delivery_cost_gbp || 0) +
        Number(o.packaging_cost_gbp || 0) +
        Number(o.labour_cost_gbp || 0) +
        Number(o.payment_fee_gbp || 0),
      0
    ).toFixed(2)
  );
  const estContributionGbp = Number((serviceRevGbp + savingsGbp - totalCostsGbp).toFixed(2));

  res.json({
    kpis: {
      totalOrders: orders.length,
      awaitingProcurement: orders.filter((o) => ['payment_confirmed', 'shopping_in_progress'].includes(o.order_status)).length,
      actionRequired: decisionsPending,
      pendingQuotations: requestsPending,
      physicalTasksOpen: physicalActive,
      pendingBankTransfers: paymentsPending,
      readyToShipPackages: packagesReady.length,
      gmvGbp,
      gmvNgn: Math.round(gmvGbp * settings.gbp_to_ngn_rate),
      serviceRevGbp,
      savingsGbp,
      estContributionGbp,
      contributionMarginPct: gmvGbp > 0 ? Number(((estContributionGbp / gmvGbp) * 100).toFixed(1)) : 0,
    },
    procurementByRetailer,
    nextShipment: nextShipment
      ? {
          ...nextShipment,
          packageCount: db.prepare('SELECT COUNT(*) as c FROM packages WHERE shipment_id = ?').get(nextShipment.id).c,
          verifiedPackages: db.prepare('SELECT COUNT(*) as c FROM packages WHERE shipment_id = ? AND within_tolerance = 1').get(nextShipment.id).c,
        }
      : null,
  });
});

app.get('/api/admin/orders', (_req, res) => {
  const orders = db
    .prepare(`
      SELECT o.*, c.full_name as customer_name, c.email as customer_email
      FROM orders o
      JOIN customers c ON c.id = o.customer_id
      ORDER BY o.created_at DESC
    `)
    .all();

  const enriched = orders.map((o) => ({
    ...o,
    items: db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(o.id),
    payment: db.prepare('SELECT * FROM payments WHERE order_id = ?').get(o.id),
    decisions: db.prepare('SELECT * FROM customer_decisions WHERE order_id = ?').all(o.id),
    refunds: db.prepare('SELECT * FROM refunds WHERE order_id = ?').all(o.id),
    package: db.prepare('SELECT * FROM packages WHERE order_id = ?').get(o.id),
  }));

  res.json({ orders: enriched });
});

app.patch('/api/admin/orders/:id', (req, res) => {
  const { id } = req.params;
  const { orderStatus, internalNotes, actor = 'Operations Admin' } = req.body || {};
  const ord = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!ord) return res.status(404).json({ error: 'Order not found.' });

  const now = new Date().toISOString();
  if (orderStatus) {
    db.prepare('UPDATE orders SET order_status = ?, updated_at = ? WHERE id = ?').run(orderStatus, now, id);
    logAudit(actor, 'super_admin', 'order_status_updated', 'order', id, `${ord.order_number} transitioned to ${orderStatus}.`);
  }
  if (internalNotes !== undefined) {
    db.prepare('UPDATE orders SET internal_notes = ?, updated_at = ? WHERE id = ?').run(internalNotes, now, id);
  }
  res.json({ order: db.prepare('SELECT * FROM orders WHERE id = ?').get(id) });
});

app.post('/api/admin/orders/:id/propose-substitution', (req, res) => {
  const { id } = req.params;
  const { orderItemId, proposedTitle, proposedVariant, priceDiffGbp = 0, weightDiffKg = 0, deliveryImpact = 'No delay', reason = 'Retailer temporarily out of stock' } = req.body || {};
  const ord = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  const oi = db.prepare('SELECT * FROM order_items WHERE id = ? AND order_id = ?').get(orderItemId, id);
  if (!ord || !oi) return res.status(404).json({ error: 'Order or item not found.' });

  const now = new Date().toISOString();
  const deadline = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
  const decId = uid('dec');

  db.prepare(`
    INSERT INTO customer_decisions (
      id, customer_id, order_id, order_item_id, decision_type, title, summary,
      original_item_json, proposed_item_json, price_diff_gbp, weight_diff_kg,
      delivery_impact, status, deadline_at, created_at
    ) VALUES (?, ?, ?, ?, 'substitution', ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
  `).run(
    decId,
    ord.customer_id,
    ord.id,
    oi.id,
    `Substitution Request — ${oi.title}`,
    `${reason}. Please approve replacing with ${proposedTitle} or decline for a full item + service fee refund.`,
    JSON.stringify({ title: oi.title, variant: `${oi.variant} · Qty ${oi.quantity}`, priceGbp: Number((oi.quoted_unit_price_gbp * oi.quantity).toFixed(2)), imageUrl: oi.image_url }),
    JSON.stringify({ title: proposedTitle, variant: `${proposedVariant || oi.variant} · Qty ${oi.quantity}`, priceGbp: Number((oi.quoted_unit_price_gbp * oi.quantity + Number(priceDiffGbp)).toFixed(2)), imageUrl: oi.image_url }),
    Number(priceDiffGbp),
    Number(weightDiffKg),
    deliveryImpact,
    deadline,
    now
  );

  db.prepare("UPDATE order_items SET item_status = 'substitution_pending' WHERE id = ?").run(oi.id);
  db.prepare("UPDATE orders SET order_status = 'action_required', updated_at = ? WHERE id = ?").run(now, ord.id);
  logAudit('Procurement Operator', 'procurement_operator', 'substitution_proposed', 'order', ord.id, `Proposed ${proposedTitle} for ${oi.title} on ${ord.order_number}.`);

  res.status(201).json({ decisionId: decId });
});

app.post('/api/admin/orders/:id/refund', (req, res) => {
  const { id } = req.params;
  const { amountGbp, reason = 'Manual finance refund', actor = 'Finance Admin' } = req.body || {};
  const ord = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!ord) return res.status(404).json({ error: 'Order not found.' });
  const gbp = Number(amountGbp || 0);
  if (gbp <= 0) return res.status(400).json({ error: 'Refund amount must be positive.' });

  const now = new Date().toISOString();
  const ngn = Math.round(gbp * ord.exchange_rate_locked);
  const refId = uid('ref');
  db.prepare(`
    INSERT INTO refunds (id, order_id, customer_id, amount_gbp, amount_ngn, reason, status, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'processed', ?, ?)
  `).run(refId, ord.id, ord.customer_id, gbp, ngn, reason, actor, now);

  logAudit(actor, 'finance_admin', 'refund_issued', 'order', ord.id, `Issued £${gbp.toFixed(2)} (₦${ngn.toLocaleString()}) refund on ${ord.order_number}: ${reason}`);
  res.status(201).json({ refundId: refId, amountGbp: gbp, amountNgn: ngn });
});

// Manual Quotation Queue
app.get('/api/admin/requests', (_req, res) => {
  const rows = db
    .prepare(`
      SELECT r.*, c.full_name as customer_name, c.email as customer_email
      FROM product_requests r
      JOIN customers c ON c.id = r.customer_id
      ORDER BY CASE WHEN r.status = 'pending_review' THEN 0 ELSE 1 END, r.created_at DESC
    `)
    .all();
  res.json({ requests: rows });
});

app.post('/api/admin/requests/:id/quote', (req, res) => {
  const { id } = req.params;
  const {
    quotedUnitPriceGbp,
    estimatedGrossKg = 0.5,
    eligibilityStatus = 'allowed',
    procurementMethod = 'online',
    preferredRetailer,
    physicalBranch,
    procurementLeadDays = 3,
    adminNotes = '',
  } = req.body || {};

  const pr = db.prepare('SELECT * FROM product_requests WHERE id = ?').get(id);
  if (!pr) return res.status(404).json({ error: 'Request not found.' });

  const now = new Date().toISOString();
  const settings = getCommercialSettings();

  if (eligibilityStatus === 'prohibited') {
    db.prepare(`
      UPDATE product_requests
      SET status = 'rejected_prohibited', eligibility_status = 'prohibited', admin_notes = ?, updated_at = ?
      WHERE id = ?
    `).run(adminNotes || 'Prohibited under UK export / Lagos import rules.', now, id);
    db.prepare('DELETE FROM basket_items WHERE request_id = ?').run(id);
    logAudit('Procurement Operator', 'procurement_operator', 'request_rejected', 'product_request', id, `Rejected ${pr.title} as prohibited.`);
    return res.json({ ok: true, status: 'rejected_prohibited' });
  }

  const price = Number(quotedUnitPriceGbp);
  if (!price || price <= 0) return res.status(400).json({ error: 'Valid GBP quoted price is required.' });

  db.prepare(`
    UPDATE product_requests
    SET status = 'quoted',
        quoted_unit_price_gbp = ?,
        estimated_gross_kg = ?,
        eligibility_status = 'allowed',
        procurement_method = ?,
        preferred_retailer = COALESCE(?, preferred_retailer),
        physical_branch = COALESCE(?, physical_branch),
        procurement_lead_days = ?,
        admin_notes = ?,
        updated_at = ?
    WHERE id = ?
  `).run(price, Number(estimatedGrossKg), procurementMethod, preferredRetailer || null, physicalBranch || null, Number(procurementLeadDays), adminNotes, now, id);

  // Send quotation to Customer Action Centre!
  const deadline = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
  const totalItemGbp = Number((price * pr.quantity).toFixed(2));
  const totalItemNgn = Math.round(totalItemGbp * settings.gbp_to_ngn_rate);

  db.prepare(`
    INSERT INTO customer_decisions (
      id, customer_id, request_id, decision_type, title, summary,
      proposed_item_json, price_diff_gbp, weight_diff_kg, delivery_impact,
      status, deadline_at, created_at
    ) VALUES (?, ?, ?, 'manual_quotation', ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
  `).run(
    uid('dec'),
    pr.customer_id,
    pr.id,
    `Manual Quotation Ready — ${pr.title}`,
    `Confirmed eligible from ${preferredRetailer || pr.preferred_retailer} (${procurementMethod === 'physical' ? 'London Physical Runner' : 'UK Online Store'}). Firm quote: £${price.toFixed(2)} each × ${pr.quantity} = £${totalItemGbp.toFixed(2)} (₦${totalItemNgn.toLocaleString()}). Est. gross weight: ${Number(estimatedGrossKg).toFixed(2)}kg each. ${adminNotes}`,
    JSON.stringify({
      title: pr.title,
      variant: `${pr.variant || 'Standard'} · Qty ${pr.quantity}`,
      priceGbp: totalItemGbp,
      weightKg: Number(estimatedGrossKg),
      imageUrl: pr.image_url || '/images/hero-pantry.jpg',
    }),
    totalItemGbp,
    Number(estimatedGrossKg),
    `Est. UK hub arrival in ${procurementLeadDays} day(s)`,
    deadline,
    now
  );

  logAudit('Procurement Operator', 'procurement_operator', 'manual_quote_sent', 'product_request', id, `Quoted ${pr.title} at £${price.toFixed(2)} (${estimatedGrossKg}kg) and notified customer.`);
  res.json({ ok: true, status: 'quoted' });
});

// Online Procurement Batching (PRD §17.4)
app.get('/api/admin/procurement', (_req, res) => {
  const unbatched = db
    .prepare(`
      SELECT oi.*, o.order_number, o.payment_status, c.full_name as customer_name
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      JOIN customers c ON c.id = o.customer_id
      WHERE oi.procurement_method = 'online'
        AND oi.procurement_batch_id IS NULL
        AND oi.item_status = 'awaiting_procurement'
        AND o.payment_status = 'verified'
      ORDER BY oi.procurement_retailer, o.created_at
    `)
    .all();

  const batches = db.prepare('SELECT * FROM procurement_batches ORDER BY created_at DESC').all().map((b) => ({
    ...b,
    items: db
      .prepare(`
        SELECT oi.*, o.order_number, c.full_name as customer_name
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        JOIN customers c ON c.id = o.customer_id
        WHERE oi.procurement_batch_id = ?
      `)
      .all(b.id),
  }));

  res.json({ unbatched, batches });
});

app.post('/api/admin/procurement/batches', (req, res) => {
  const { retailerName, itemIds = [], retailerOrderRef = '', deliverySlot = 'Tomorrow 10:00–11:00 (Park Royal)', expectedArrivalDate, retailerDeliveryFeeGbp = 3.99, actualProductCostGbp } = req.body || {};
  if (!retailerName || !itemIds.length) {
    return res.status(400).json({ error: 'Select a retailer and at least one verified order item.' });
  }

  const placeholders = itemIds.map(() => '?').join(',');
  const items = db.prepare(`SELECT * FROM order_items WHERE id IN (${placeholders})`).all(...itemIds);
  if (!items.length) return res.status(404).json({ error: 'No matching items found.' });

  const expectedCost = Number(items.reduce((s, i) => s + i.quoted_unit_price_gbp * i.quantity, 0).toFixed(2));
  const actualCost = actualProductCostGbp !== undefined && actualProductCostGbp !== '' ? Number(actualProductCostGbp) : expectedCost;
  const savings = Number((expectedCost - actualCost).toFixed(2));

  const now = new Date().toISOString();
  const batchId = uid('batch');
  const batchCode = `PO-${retailerName.slice(0, 2).toUpperCase()}-${Math.floor(2610 + Math.random() * 8900)}`;

  db.prepare(`
    INSERT INTO procurement_batches (
      id, batch_code, retailer_name, operator_name, retailer_order_ref, delivery_slot,
      expected_arrival_date, expected_product_cost_gbp, actual_product_cost_gbp,
      retailer_delivery_fee_gbp, procurement_savings_gbp, status, created_at, updated_at
    ) VALUES (?, ?, ?, 'Amina Okafor', ?, ?, ?, ?, ?, ?, ?, 'ordered', ?, ?)
  `).run(
    batchId,
    batchCode,
    retailerName,
    retailerOrderRef || `RET-${Math.floor(100000 + Math.random() * 899999)}`,
    deliverySlot,
    expectedArrivalDate || new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    expectedCost,
    actualCost,
    Number(retailerDeliveryFeeGbp),
    savings,
    now,
    now
  );

  const ratio = expectedCost > 0 ? actualCost / expectedCost : 1;
  const touchedOrders = new Set();
  for (const item of items) {
    const unitActual = Number((item.quoted_unit_price_gbp * ratio).toFixed(2));
    db.prepare("UPDATE order_items SET procurement_batch_id = ?, actual_unit_cost_gbp = ?, item_status = 'purchased' WHERE id = ?").run(
      batchId,
      unitActual,
      item.id
    );
    touchedOrders.add(item.order_id);
  }

  for (const oid of touchedOrders) {
    const oItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(oid);
    const actualSum = Number(oItems.reduce((s, i) => s + (i.actual_unit_cost_gbp || i.quoted_unit_price_gbp) * i.quantity, 0).toFixed(2));
    const quotedSum = Number(oItems.reduce((s, i) => s + i.quoted_unit_price_gbp * i.quantity, 0).toFixed(2));
    db.prepare(`
      UPDATE orders
      SET actual_procurement_cost_gbp = ?,
          procurement_savings_gbp = ?,
          uk_delivery_cost_gbp = uk_delivery_cost_gbp + ?,
          order_status = CASE WHEN order_status = 'shopping_in_progress' THEN 'purchased_from_retailers' ELSE order_status END,
          updated_at = ?
      WHERE id = ?
    `).run(actualSum, Number((quotedSum - actualSum).toFixed(2)), Number((retailerDeliveryFeeGbp / touchedOrders.size).toFixed(2)), now, oid);
  }

  logAudit('Amina Okafor', 'procurement_operator', 'procurement_batch_created', 'procurement_batch', batchId, `Created ${batchCode} (${retailerName}): quoted £${expectedCost.toFixed(2)}, actual £${actualCost.toFixed(2)}, savings £${savings.toFixed(2)}.`);
  res.status(201).json({ batchId, batchCode, savings });
});

app.patch('/api/admin/procurement/batches/:id', (req, res) => {
  const { id } = req.params;
  const { actualProductCostGbp, retailerOrderRef, receiptNote, status } = req.body || {};
  const batch = db.prepare('SELECT * FROM procurement_batches WHERE id = ?').get(id);
  if (!batch) return res.status(404).json({ error: 'Batch not found.' });

  const actual = actualProductCostGbp !== undefined ? Number(actualProductCostGbp) : batch.actual_product_cost_gbp;
  const savings = Number((batch.expected_product_cost_gbp - actual).toFixed(2));
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE procurement_batches
    SET actual_product_cost_gbp = ?,
        procurement_savings_gbp = ?,
        retailer_order_ref = COALESCE(?, retailer_order_ref),
        receipt_note = COALESCE(?, receipt_note),
        status = COALESCE(?, status),
        updated_at = ?
    WHERE id = ?
  `).run(actual, savings, retailerOrderRef || null, receiptNote || null, status || null, now, id);

  res.json({ batch: db.prepare('SELECT * FROM procurement_batches WHERE id = ?').get(id) });
});

// Physical Store Shopping Tasks (PRD §17.5)
app.get('/api/admin/physical-tasks', (_req, res) => {
  const unassignedPhysical = db
    .prepare(`
      SELECT oi.*, o.order_number, c.full_name as customer_name
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      JOIN customers c ON c.id = o.customer_id
      WHERE oi.procurement_method = 'physical'
        AND oi.physical_task_id IS NULL
        AND o.payment_status = 'verified'
    `)
    .all();

  const tasks = db.prepare('SELECT * FROM physical_shopping_tasks ORDER BY created_at DESC').all().map((t) => ({
    ...t,
    items: db
      .prepare(`
        SELECT oi.*, o.order_number, c.full_name as customer_name
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        JOIN customers c ON c.id = o.customer_id
        WHERE oi.physical_task_id = ?
      `)
      .all(t.id),
  }));

  res.json({ unassignedPhysical, tasks });
});

app.post('/api/admin/physical-tasks', (req, res) => {
  const { retailerName, storeBranch, locationArea = 'Central London', assignedShopper = 'Tunde Adeyemi (London Runner)', itemIds = [], notes = '' } = req.body || {};
  if (!retailerName || !storeBranch || !itemIds.length) {
    return res.status(400).json({ error: 'Retailer, store branch, and at least one physical item are required.' });
  }
  const placeholders = itemIds.map(() => '?').join(',');
  const items = db.prepare(`SELECT * FROM order_items WHERE id IN (${placeholders})`).all(...itemIds);
  const targetGbp = Number(items.reduce((s, i) => s + i.quoted_unit_price_gbp * i.quantity, 0).toFixed(2));
  const now = new Date().toISOString();
  const taskId = uid('ptask');
  const taskCode = `SHOP-${Math.floor(100 + Math.random() * 899)}`;

  db.prepare(`
    INSERT INTO physical_shopping_tasks (
      id, task_code, retailer_name, store_branch, location_area, assigned_shopper,
      expected_shopping_date, status, total_target_gbp, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'assigned', ?, ?, ?, ?)
  `).run(taskId, taskCode, retailerName, storeBranch, locationArea, assignedShopper, new Date(Date.now() + 86400000).toISOString().slice(0, 10), targetGbp, notes, now, now);

  for (const i of items) {
    db.prepare('UPDATE order_items SET physical_task_id = ? WHERE id = ?').run(taskId, i.id);
  }
  res.status(201).json({ taskId, taskCode });
});

app.patch('/api/admin/physical-tasks/:id/item', (req, res) => {
  const { id } = req.params;
  const { orderItemId, itemStatus, actualUnitCostGbp, receiptRef, note } = req.body || {};
  const task = db.prepare('SELECT * FROM physical_shopping_tasks WHERE id = ?').get(id);
  if (!task) return res.status(404).json({ error: 'Physical shopping task not found.' });

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE order_items
    SET item_status = COALESCE(?, item_status),
        actual_unit_cost_gbp = COALESCE(?, actual_unit_cost_gbp),
        notes = COALESCE(?, notes)
    WHERE id = ? AND physical_task_id = ?
  `).run(itemStatus || null, actualUnitCostGbp !== undefined ? Number(actualUnitCostGbp) : null, note || null, orderItemId, id);

  const taskItems = db.prepare('SELECT * FROM order_items WHERE physical_task_id = ?').all(id);
  const actualSum = Number(taskItems.reduce((s, i) => s + (i.actual_unit_cost_gbp || 0) * i.quantity, 0).toFixed(2));
  const allDone = taskItems.every((i) => ['purchased', 'received_at_hub', 'packed', 'refunded'].includes(i.item_status));

  db.prepare(`
    UPDATE physical_shopping_tasks
    SET total_actual_gbp = ?,
        receipt_ref = COALESCE(?, receipt_ref),
        status = ?,
        updated_at = ?
    WHERE id = ?
  `).run(actualSum, receiptRef || null, allDone ? 'completed' : 'in_progress', now, id);

  logAudit(task.assigned_shopper, 'physical_shopper', 'physical_item_updated', 'physical_task', id, `Updated item ${orderItemId} in ${task.task_code} -> ${itemStatus} (actual £${actualUnitCostGbp ?? 'N/A'}).`);
  res.json({ ok: true, taskStatus: allDone ? 'completed' : 'in_progress' });
});

// Inbound Receiving & Verified Weight Recording (PRD §11.4 & §17.7)
app.get('/api/admin/receiving', (_req, res) => {
  const items = db
    .prepare(`
      SELECT oi.*, o.order_number, c.full_name as customer_name,
             pb.batch_code, pt.task_code
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      JOIN customers c ON c.id = o.customer_id
      LEFT JOIN procurement_batches pb ON pb.id = oi.procurement_batch_id
      LEFT JOIN physical_shopping_tasks pt ON pt.id = oi.physical_task_id
      WHERE oi.item_status IN ('purchased', 'received_at_hub')
      ORDER BY CASE WHEN oi.item_status = 'purchased' THEN 0 ELSE 1 END, o.created_at DESC
    `)
    .all();
  res.json({ items });
});

app.post('/api/admin/receiving/receive-item', (req, res) => {
  const { orderItemId, receivedQty, verifiedUnitGrossKg, note = '' } = req.body || {};
  const oi = db.prepare('SELECT * FROM order_items WHERE id = ?').get(orderItemId);
  if (!oi) return res.status(404).json({ error: 'Order item not found.' });

  const qty = Math.min(oi.quantity, Math.max(0, Number(receivedQty ?? oi.quantity)));
  const weight = verifiedUnitGrossKg ? Number(verifiedUnitGrossKg) : oi.estimated_unit_gross_kg;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE order_items
    SET received_qty = ?,
        allocated_qty = ?,
        verified_unit_gross_kg = ?,
        item_status = 'received_at_hub',
        notes = COALESCE(NULLIF(?, ''), notes)
    WHERE id = ?
  `).run(qty, qty, weight, note, oi.id);

  // Persist physically verified gross weight into proprietary Product Intelligence DB! (PRD §11.4)
  if (oi.product_id && verifiedUnitGrossKg) {
    db.prepare(`
      UPDATE products
      SET verified_gross_weight_kg = ?,
          weight_source = 'verified_pg_gross',
          weight_confidence = 0.99,
          data_provenance = 'Physically weighed at Park Royal UK Hub',
          last_verified_at = ?
      WHERE id = ?
    `).run(weight, now, oi.product_id);
  }

  // Check if all non-refunded items in order are received at UK hub
  const siblings = db.prepare("SELECT * FROM order_items WHERE order_id = ? AND item_status != 'refunded'").all(oi.order_id);
  if (siblings.every((s) => ['received_at_hub', 'packed'].includes(s.item_status))) {
    db.prepare("UPDATE orders SET order_status = 'received_at_uk_hub', updated_at = ? WHERE id = ?").run(now, oi.order_id);
  }

  logAudit('David Mensah', 'fulfilment_operator', 'inbound_received', 'order_item', oi.id, `Received ${qty}/${oi.quantity} of ${oi.title} at Park Royal hub; verified weight ${weight.toFixed(2)}kg saved to product DB.`);
  res.json({ ok: true, verifiedUnitGrossKg: weight });
});

// Packing & Chargeable Weight Reconciliation (PRD §11.5 & §17.9)
app.get('/api/admin/packing', (_req, res) => {
  const readyOrders = db
    .prepare(`
      SELECT o.*, c.full_name as customer_name
      FROM orders o
      JOIN customers c ON c.id = o.customer_id
      WHERE o.order_status IN ('received_at_uk_hub', 'preparing_shipment', 'awaiting_international_dispatch', 'action_required')
      ORDER BY o.created_at DESC
    `)
    .all()
    .map((o) => ({
      ...o,
      items: db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(o.id),
      package: db.prepare('SELECT * FROM packages WHERE order_id = ?').get(o.id),
    }));

  const packages = db
    .prepare(`
      SELECT p.*, o.order_number, o.lagos_zone, c.full_name as customer_name
      FROM packages p
      JOIN orders o ON o.id = p.order_id
      JOIN customers c ON c.id = o.customer_id
      ORDER BY p.created_at DESC
    `)
    .all();

  res.json({ readyOrders, packages });
});

app.post('/api/admin/packing/pack-order', (req, res) => {
  const { orderId, actualWeightKg, lengthCm = 42, widthCm = 32, heightCm = 24, eligibilityReverified = true } = req.body || {};
  const ord = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!ord) return res.status(404).json({ error: 'Order not found.' });
  if (!eligibilityReverified) {
    return res.status(400).json({ error: 'Final physical eligibility re-verification is mandatory before packing.' });
  }

  const settings = getCommercialSettings();
  const actualKg = Number(actualWeightKg);
  const { volumetricWeightKg, chargeableWeightKg } = computeVolumetricAndChargeable({
    actualWeightKg: actualKg,
    lengthCm: Number(lengthCm),
    widthCm: Number(widthCm),
    heightCm: Number(heightCm),
    volumetricDivisor: Number(settings.volumetric_divisor || 5000),
  });

  const weightVarianceKg = Number((chargeableWeightKg - ord.estimated_chargeable_kg).toFixed(2));
  const freightVarianceGbp = Number((weightVarianceKg * settings.base_freight_per_kg_gbp).toFixed(2));
  const withinTolerance = freightVarianceGbp <= Number(settings.weight_absorption_limit_gbp || 3.25) ? 1 : 0;
  const actualFreightCostGbp = Number((chargeableWeightKg * 6.0).toFixed(2)); // illustrative carrier cost £6.00/kg

  const now = new Date().toISOString();
  const existingPkg = db.prepare('SELECT * FROM packages WHERE order_id = ?').get(orderId);
  const pkgId = existingPkg ? existingPkg.id : uid('pkg');
  const pkgCode = existingPkg ? existingPkg.package_code : `PKG-${ord.order_number.replace('PG-', '')}-01`;

  if (existingPkg) {
    db.prepare(`
      UPDATE packages
      SET actual_weight_kg = ?, length_cm = ?, width_cm = ?, height_cm = ?,
          volumetric_weight_kg = ?, chargeable_weight_kg = ?, weight_variance_kg = ?,
          freight_variance_gbp = ?, within_tolerance = ?,
          status = ?
      WHERE id = ?
    `).run(
      actualKg,
      Number(lengthCm),
      Number(widthCm),
      Number(heightCm),
      volumetricWeightKg,
      chargeableWeightKg,
      weightVarianceKg,
      freightVarianceGbp,
      withinTolerance,
      withinTolerance ? 'ready_for_dispatch' : 'held_weight_approval',
      pkgId
    );
  } else {
    db.prepare(`
      INSERT INTO packages (
        id, package_code, order_id, eligibility_reverified, actual_weight_kg,
        length_cm, width_cm, height_cm, volumetric_weight_kg, chargeable_weight_kg,
        weight_variance_kg, freight_variance_gbp, within_tolerance, status, created_at
      ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      pkgId,
      pkgCode,
      orderId,
      actualKg,
      Number(lengthCm),
      Number(widthCm),
      Number(heightCm),
      volumetricWeightKg,
      chargeableWeightKg,
      weightVarianceKg,
      freightVarianceGbp,
      withinTolerance,
      withinTolerance ? 'ready_for_dispatch' : 'held_weight_approval',
      now
    );
  }

  db.prepare(`
    UPDATE orders
    SET actual_packed_weight_kg = ?,
        actual_chargeable_kg = ?,
        actual_freight_cost_gbp = ?,
        order_status = ?,
        updated_at = ?
    WHERE id = ?
  `).run(actualKg, chargeableWeightKg, actualFreightCostGbp, withinTolerance ? 'awaiting_international_dispatch' : 'action_required', now, orderId);

  db.prepare("UPDATE order_items SET item_status = 'packed' WHERE order_id = ? AND item_status != 'refunded'").run(orderId);

  // If over weight tolerance (£3.25), automatically hold dispatch & create Customer Action Centre approval! (PRD §12.6)
  if (!withinTolerance) {
    const deadline = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    const extraNgn = Math.round(freightVarianceGbp * ord.exchange_rate_locked);
    db.prepare(`
      INSERT INTO customer_decisions (
        id, customer_id, order_id, decision_type, title, summary,
        price_diff_gbp, weight_diff_kg, delivery_impact, status, deadline_at, created_at
      ) VALUES (?, ?, ?, 'weight_adjustment', ?, ?, ?, ?, 'Held at UK hub pending approval', 'pending', ?, ?)
    `).run(
      uid('dec'),
      ord.customer_id,
      ord.id,
      `Weight Discrepancy Approval — ${ord.order_number}`,
      `Actual packed chargeable weight is ${chargeableWeightKg}kg (volumetric ${volumetricWeightKg}kg) vs estimated ${ord.estimated_chargeable_kg}kg (+${weightVarianceKg}kg). Because the freight difference (£${freightVarianceGbp.toFixed(2)} / ₦${extraNgn.toLocaleString()}) exceeds our £${settings.weight_absorption_limit_gbp.toFixed(2)} absorption threshold, your approval is required before international dispatch.`,
      freightVarianceGbp,
      weightVarianceKg,
      deadline,
      now
    );
  }

  logAudit('David Mensah', 'fulfilment_operator', 'order_packed', 'package', pkgId, `Packed ${ord.order_number} (${chargeableWeightKg}kg chargeable, variance £${freightVarianceGbp.toFixed(2)}, ${withinTolerance ? 'within tolerance' : 'HELD for customer approval'}).`);
  res.json({ packageId: pkgId, pkgCode, volumetricWeightKg, chargeableWeightKg, freightVarianceGbp, withinTolerance: Boolean(withinTolerance) });
});

// International Shipments & Manifest Export (PRD §17.10)
app.get('/api/admin/shipments', (_req, res) => {
  const shipments = db.prepare('SELECT * FROM international_shipments ORDER BY planned_dispatch_date DESC').all().map((s) => ({
    ...s,
    packages: db
      .prepare(`
        SELECT p.*, o.order_number, o.lagos_zone, o.product_subtotal_gbp, c.full_name as customer_name
        FROM packages p
        JOIN orders o ON o.id = p.order_id
        JOIN customers c ON c.id = o.customer_id
        WHERE p.shipment_id = ?
      `)
      .all(s.id),
  }));

  const unassignedPackages = db
    .prepare(`
      SELECT p.*, o.order_number, o.lagos_zone, c.full_name as customer_name
      FROM packages p
      JOIN orders o ON o.id = p.order_id
      JOIN customers c ON c.id = o.customer_id
      WHERE p.shipment_id IS NULL AND p.within_tolerance = 1 AND p.status = 'ready_for_dispatch'
    `)
    .all();

  res.json({ shipments, unassignedPackages });
});

app.post('/api/admin/shipments', (req, res) => {
  const { plannedDispatchDate, freightPartner = 'AeroBridge UK–Lagos Air Cargo', packageIds = [] } = req.body || {};
  const now = new Date().toISOString();
  const shipId = uid('ship');
  const shipRef = `AIR-LOS-2027-${Math.floor(10 + Math.random() * 89)}`;

  db.prepare(`
    INSERT INTO international_shipments (
      id, shipment_ref, freight_partner, planned_dispatch_date, customs_status, status, created_at
    ) VALUES (?, ?, ?, ?, 'pre_clearance', 'building', ?)
  `).run(shipId, shipRef, freightPartner, plannedDispatchDate || new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10), now);

  if (packageIds.length) {
    for (const pid of packageIds) {
      db.prepare("UPDATE packages SET shipment_id = ?, status = 'assigned_to_shipment' WHERE id = ? AND within_tolerance = 1").run(shipId, pid);
    }
    const assigned = db.prepare('SELECT * FROM packages WHERE shipment_id = ?').all(shipId);
    const totalActual = Number(assigned.reduce((s, p) => s + p.actual_weight_kg, 0).toFixed(2));
    const totalChargeable = Number(assigned.reduce((s, p) => s + p.chargeable_weight_kg, 0).toFixed(2));
    db.prepare('UPDATE international_shipments SET total_actual_weight_kg = ?, total_chargeable_weight_kg = ?, actual_freight_cost_gbp = ? WHERE id = ?').run(
      totalActual,
      totalChargeable,
      Number((totalChargeable * 6.0).toFixed(2)),
      shipId
    );
  }

  res.status(201).json({ shipmentId: shipId, shipmentRef: shipRef });
});

app.patch('/api/admin/shipments/:id', (req, res) => {
  const { id } = req.params;
  const { status, customsStatus, assignPackageId } = req.body || {};
  const ship = db.prepare('SELECT * FROM international_shipments WHERE id = ?').get(id);
  if (!ship) return res.status(404).json({ error: 'Shipment not found.' });

  const now = new Date().toISOString();

  if (assignPackageId) {
    db.prepare("UPDATE packages SET shipment_id = ?, status = 'assigned_to_shipment' WHERE id = ? AND within_tolerance = 1").run(id, assignPackageId);
    const assigned = db.prepare('SELECT * FROM packages WHERE shipment_id = ?').all(id);
    const totalActual = Number(assigned.reduce((s, p) => s + p.actual_weight_kg, 0).toFixed(2));
    const totalChargeable = Number(assigned.reduce((s, p) => s + p.chargeable_weight_kg, 0).toFixed(2));
    db.prepare('UPDATE international_shipments SET total_actual_weight_kg = ?, total_chargeable_weight_kg = ?, actual_freight_cost_gbp = ? WHERE id = ?').run(
      totalActual,
      totalChargeable,
      Number((totalChargeable * 6.0).toFixed(2)),
      id
    );
  }

  if (status) {
    db.prepare(`
      UPDATE international_shipments
      SET status = ?,
          customs_status = COALESCE(?, customs_status),
          actual_dispatch_date = CASE WHEN ? = 'in_transit' AND actual_dispatch_date IS NULL THEN ? ELSE actual_dispatch_date END
      WHERE id = ?
    `).run(status, customsStatus || null, status, now.slice(0, 10), id);

    const pkgs = db.prepare('SELECT * FROM packages WHERE shipment_id = ?').all(id);
    const orderStatusMap = {
      in_transit: 'on_the_way_to_nigeria',
      arrived_nigeria: 'arrived_in_nigeria',
    };
    const nextOrderStatus = orderStatusMap[status];
    for (const p of pkgs) {
      if (nextOrderStatus) {
        db.prepare('UPDATE orders SET order_status = ?, updated_at = ? WHERE id = ?').run(nextOrderStatus, now, p.order_id);
      }
      if (status === 'arrived_nigeria') {
        const existingDel = db.prepare('SELECT id FROM lagos_deliveries WHERE order_id = ?').get(p.order_id);
        if (!existingDel) {
          const ord = db.prepare('SELECT * FROM orders WHERE id = ?').get(p.order_id);
          db.prepare(`
            INSERT INTO lagos_deliveries (
              id, order_id, package_id, lagos_zone, recipient_name, recipient_phone,
              address, local_tracking_ref, status, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?)
          `).run(
            uid('del'),
            ord.id,
            p.id,
            ord.lagos_zone,
            ord.recipient_name,
            ord.recipient_phone,
            ord.delivery_address,
            `LOS-${ord.order_number.replace('PG-', '')}`,
            now
          );
        }
      }
    }
    logAudit('Fulfilment Operator', 'fulfilment_operator', 'shipment_updated', 'shipment', id, `Shipment ${ship.shipment_ref} updated to ${status} (${pkgs.length} packages).`);
  }

  res.json({ ok: true });
});

app.get('/api/admin/shipments/:id/manifest.csv', (req, res) => {
  const { id } = req.params;
  const ship = db.prepare('SELECT * FROM international_shipments WHERE id = ?').get(id);
  if (!ship) return res.status(404).send('Shipment not found');

  const rows = db
    .prepare(`
      SELECT p.package_code, o.order_number, o.recipient_name, o.lagos_zone,
             oi.title, oi.quantity, oi.quoted_unit_price_gbp, p.chargeable_weight_kg
      FROM packages p
      JOIN orders o ON o.id = p.order_id
      JOIN order_items oi ON oi.order_id = o.id
      WHERE p.shipment_id = ? AND oi.item_status != 'refunded'
    `)
    .all(id);

  const header = 'ShipmentRef,PackageCode,OrderNumber,Recipient,LagosZone,ItemDescription,Qty,UnitValueGBP,LineValueGBP,PackageChargeableKg';
  const csvLines = rows.map((r) =>
    [
      ship.shipment_ref,
      r.package_code,
      r.order_number,
      `"${r.recipient_name}"`,
      `"${r.lagos_zone}"`,
      `"${r.title.replace(/"/g, '""')}"`,
      r.quantity,
      r.quoted_unit_price_gbp.toFixed(2),
      (r.quoted_unit_price_gbp * r.quantity).toFixed(2),
      r.chargeable_weight_kg.toFixed(2),
    ].join(',')
  );

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${ship.shipment_ref}-manifest.csv"`);
  res.send([header, ...csvLines].join('\n'));
});

// Lagos Last-Mile Delivery (PRD §17.11)
app.get('/api/admin/deliveries', (_req, res) => {
  const deliveries = db
    .prepare(`
      SELECT d.*, o.order_number
      FROM lagos_deliveries d
      JOIN orders o ON o.id = d.order_id
      ORDER BY d.updated_at DESC
    `)
    .all();
  res.json({ deliveries });
});

app.patch('/api/admin/deliveries/:id', (req, res) => {
  const { id } = req.params;
  const { status, deliveryPartner, proofOfDelivery, notes } = req.body || {};
  const del = db.prepare('SELECT * FROM lagos_deliveries WHERE id = ?').get(id);
  if (!del) return res.status(404).json({ error: 'Delivery record not found.' });

  const now = new Date().toISOString();
  const incAttempt = status === 'failed_attempt' || status === 'delivered' ? 1 : 0;

  db.prepare(`
    UPDATE lagos_deliveries
    SET status = COALESCE(?, status),
        delivery_partner = COALESCE(?, delivery_partner),
        proof_of_delivery = COALESCE(?, proof_of_delivery),
        notes = COALESCE(?, notes),
        attempts = attempts + ?,
        updated_at = ?
    WHERE id = ?
  `).run(status || null, deliveryPartner || null, proofOfDelivery || null, notes || null, incAttempt, now, id);

  if (status === 'out_for_delivery') {
    db.prepare("UPDATE orders SET order_status = 'out_for_delivery', updated_at = ? WHERE id = ?").run(now, del.order_id);
  } else if (status === 'delivered') {
    db.prepare("UPDATE orders SET order_status = 'delivered', updated_at = ? WHERE id = ?").run(now, del.order_id);
    if (del.package_id) db.prepare("UPDATE packages SET status = 'delivered' WHERE id = ?").run(del.package_id);
  }

  res.json({ ok: true });
});

// Products & Eligibility Rules Management (PRD §17.12 & §9.3)
app.get('/api/admin/products', (_req, res) => {
  const products = searchProducts({});
  const rules = db.prepare('SELECT * FROM eligibility_rules ORDER BY classification DESC').all();
  res.json({ products, rules });
});

app.patch('/api/admin/products/:id', (req, res) => {
  const { id } = req.params;
  const { quotedPriceGbp, verifiedGrossWeightKg, eligibilityStatus, eligibilityReason, availabilityStatus } = req.body || {};
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE products
    SET quoted_price_gbp = COALESCE(?, quoted_price_gbp),
        verified_gross_weight_kg = COALESCE(?, verified_gross_weight_kg),
        weight_source = CASE WHEN ? IS NOT NULL THEN 'verified_pg_gross' ELSE weight_source END,
        eligibility_status = COALESCE(?, eligibility_status),
        eligibility_reason = COALESCE(?, eligibility_reason),
        availability_status = COALESCE(?, availability_status),
        last_verified_at = ?
    WHERE id = ?
  `).run(
    quotedPriceGbp !== undefined ? Number(quotedPriceGbp) : null,
    verifiedGrossWeightKg !== undefined ? Number(verifiedGrossWeightKg) : null,
    verifiedGrossWeightKg !== undefined ? Number(verifiedGrossWeightKg) : null,
    eligibilityStatus || null,
    eligibilityReason ?? null,
    availabilityStatus || null,
    now,
    id
  );

  logAudit('Super Admin', 'super_admin', 'product_updated', 'product', id, `Updated product ${id} pricing/weight/eligibility.`);
  res.json({ ok: true });
});

app.post('/api/admin/eligibility-rules', (req, res) => {
  const { name, matchField = 'name', keywords, classification = 'prohibited', reason } = req.body || {};
  if (!name || !keywords || !reason) return res.status(400).json({ error: 'Name, keywords, and reason are required.' });
  const id = uid('rule');
  db.prepare('INSERT INTO eligibility_rules (id, name, match_field, keywords, classification, reason) VALUES (?, ?, ?, ?, ?, ?)').run(
    id,
    name,
    matchField,
    keywords,
    classification,
    reason
  );
  res.status(201).json({ id });
});

app.patch('/api/admin/eligibility-rules/:id', (req, res) => {
  const { id } = req.params;
  const { isActive } = req.body || {};
  db.prepare('UPDATE eligibility_rules SET is_active = ? WHERE id = ?').run(isActive ? 1 : 0, id);
  res.json({ ok: true });
});

// Customers Management (PRD §17.13)
app.get('/api/admin/customers', (_req, res) => {
  const customers = db.prepare('SELECT * FROM customers ORDER BY created_at DESC').all().map((c) => {
    const stats = db
      .prepare('SELECT COUNT(*) as order_count, COALESCE(SUM(total_gbp), 0) as total_gbp, COALESCE(SUM(total_ngn), 0) as total_ngn FROM orders WHERE customer_id = ?')
      .get(c.id);
    const refundTotal = db.prepare('SELECT COALESCE(SUM(amount_gbp), 0) as total FROM refunds WHERE customer_id = ?').get(c.id).total;
    return {
      ...c,
      saved_addresses: JSON.parse(c.saved_addresses_json || '[]'),
      orderCount: stats.order_count,
      totalSpentGbp: Number(stats.total_gbp.toFixed(2)),
      totalSpentNgn: Math.round(stats.total_ngn),
      refundTotalGbp: Number(refundTotal.toFixed(2)),
    };
  });
  res.json({ customers });
});

// Finance, Bank Transfer Verification & Contribution Margin Ledger (PRD §17.14)
app.get('/api/admin/finance', (_req, res) => {
  const orders = db
    .prepare(`
      SELECT o.*, c.full_name as customer_name
      FROM orders o
      JOIN customers c ON c.id = o.customer_id
      ORDER BY o.created_at DESC
    `)
    .all();
  const payments = db
    .prepare(`
      SELECT p.*, o.order_number, c.full_name as customer_name
      FROM payments p
      JOIN orders o ON o.id = p.order_id
      JOIN customers c ON c.id = p.customer_id
      ORDER BY p.created_at DESC
    `)
    .all();
  const refunds = db
    .prepare(`
      SELECT r.*, o.order_number, c.full_name as customer_name
      FROM refunds r
      JOIN orders o ON o.id = r.order_id
      JOIN customers c ON c.id = r.customer_id
      ORDER BY r.created_at DESC
    `)
    .all();

  const ledger = orders.map((o) => {
    const freightSurplus =
      o.actual_freight_cost_gbp !== null && o.actual_freight_cost_gbp !== undefined
        ? Number((o.estimated_freight_gbp - o.actual_freight_cost_gbp).toFixed(2))
        : 0;
    const refundSum = refunds.filter((r) => r.order_id === o.id).reduce((s, r) => s + r.amount_gbp, 0);
    const contributionGbp = Number(
      (
        o.service_charge_gbp +
        (o.procurement_savings_gbp || 0) +
        freightSurplus -
        (o.payment_fee_gbp || 0) -
        (o.uk_delivery_cost_gbp || 0) -
        (o.packaging_cost_gbp || 0) -
        (o.labour_cost_gbp || 0) -
        refundSum * 0.2
      ).toFixed(2)
    );
    const marginPct = o.total_gbp > 0 ? Number(((contributionGbp / o.total_gbp) * 100).toFixed(1)) : 0;
    return {
      ...o,
      freightSurplusGbp: freightSurplus,
      refundSumGbp: Number(refundSum.toFixed(2)),
      contributionGbp,
      contributionNgn: Math.round(contributionGbp * o.exchange_rate_locked),
      marginPct,
    };
  });

  res.json({ ledger, payments, refunds });
});

app.post('/api/admin/payments/:id/verify', (req, res) => {
  const { id } = req.params;
  const { receivedAmount, note = 'Verified via bank settlement statement' } = req.body || {};
  const pay = db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
  if (!pay) return res.status(404).json({ error: 'Payment record not found.' });

  const now = new Date().toISOString();
  const recv = receivedAmount !== undefined ? Number(receivedAmount) : pay.expected_amount;
  const nextStatus = recv < pay.expected_amount ? 'underpaid' : recv > pay.expected_amount ? 'overpaid_verified' : 'verified';

  db.prepare('UPDATE payments SET received_amount = ?, status = ?, reconciliation_note = ?, verified_at = ? WHERE id = ?').run(
    recv,
    nextStatus,
    note,
    now,
    id
  );

  if (nextStatus === 'verified' || nextStatus === 'overpaid_verified') {
    db.prepare("UPDATE orders SET payment_status = 'verified', order_status = 'shopping_in_progress', updated_at = ? WHERE id = ?").run(
      now,
      pay.order_id
    );
  }

  logAudit('Finance Admin', 'finance_admin', 'payment_reconciled', 'payment', id, `Reconciled payment ${pay.reference} (${pay.currency} ${recv.toLocaleString()}) -> ${nextStatus}.`);
  res.json({ ok: true, status: nextStatus });
});

app.get('/api/admin/finance/export.csv', (_req, res) => {
  const orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  const header = 'OrderNumber,Date,Currency,FXRate,ProductSubtotalGBP,ServiceFeeGBP,FreightRevGBP,TotalGBP,TotalNGN,ActualProcurementGBP,RetainedSavingsGBP,UKDeliveryGBP,PaymentFeeGBP,Status';
  const lines = orders.map((o) =>
    [
      o.order_number,
      o.created_at.slice(0, 10),
      o.payment_currency,
      o.exchange_rate_locked,
      o.product_subtotal_gbp.toFixed(2),
      o.service_charge_gbp.toFixed(2),
      o.estimated_freight_gbp.toFixed(2),
      o.total_gbp.toFixed(2),
      Math.round(o.total_ngn),
      (o.actual_procurement_cost_gbp || 0).toFixed(2),
      (o.procurement_savings_gbp || 0).toFixed(2),
      (o.uk_delivery_cost_gbp || 0).toFixed(2),
      (o.payment_fee_gbp || 0).toFixed(2),
      o.order_status,
    ].join(',')
  );
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="premier-groceries-finance-ledger.csv"');
  res.send([header, ...lines].join('\n'));
});

// Commercial Settings & Audit Logs (PRD §17.15 & §17.16)
app.get('/api/admin/settings', (_req, res) => {
  res.json({
    settings: getCommercialSettings(),
    auditLogs: db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 60').all(),
  });
});

app.patch('/api/admin/settings', (req, res) => {
  const body = req.body || {};
  const current = getCommercialSettings();
  const now = new Date().toISOString();

  const numericSpecs = [
    ['min_order_gbp', 1],
    ['service_charge_rate', 0],
    ['base_freight_per_kg_gbp', 0.1],
    ['gbp_to_ngn_rate', 1],
    ['exchange_spread_pct', 0],
    ['quote_validity_minutes', 1],
    ['price_absorption_limit_gbp', 0],
    ['weight_absorption_limit_gbp', 0],
    ['combined_absorption_limit_gbp', 0],
    ['customer_approval_deadline_hours', 1],
    ['outer_carton_allowance_kg', 0],
  ];

  const validated = {};
  for (const [key, minVal] of numericSpecs) {
    const raw = body[key] ?? current[key];
    const num = Number(raw);
    if (!Number.isFinite(num) || num < minVal) {
      return res.status(400).json({
        error: `Invalid value for ${key}: must be a finite number >= ${minVal}.`,
      });
    }
    validated[key] = num;
  }

  db.prepare(`
    UPDATE commercial_settings
    SET min_order_gbp = ?,
        service_charge_rate = ?,
        base_freight_per_kg_gbp = ?,
        gbp_to_ngn_rate = ?,
        exchange_spread_pct = ?,
        quote_validity_minutes = ?,
        price_absorption_limit_gbp = ?,
        weight_absorption_limit_gbp = ?,
        combined_absorption_limit_gbp = ?,
        customer_approval_deadline_hours = ?,
        outer_carton_allowance_kg = ?,
        freight_includes_customs = ?,
        freight_includes_lagos_delivery = ?,
        dispatch_days_json = ?,
        updated_at = ?
    WHERE id = 1
  `).run(
    validated.min_order_gbp,
    validated.service_charge_rate,
    validated.base_freight_per_kg_gbp,
    validated.gbp_to_ngn_rate,
    validated.exchange_spread_pct,
    validated.quote_validity_minutes,
    validated.price_absorption_limit_gbp,
    validated.weight_absorption_limit_gbp,
    validated.combined_absorption_limit_gbp,
    validated.customer_approval_deadline_hours,
    validated.outer_carton_allowance_kg,
    body.freight_includes_customs !== undefined ? (body.freight_includes_customs ? 1 : 0) : current.freight_includes_customs,
    body.freight_includes_lagos_delivery !== undefined ? (body.freight_includes_lagos_delivery ? 1 : 0) : current.freight_includes_lagos_delivery,
    body.dispatch_days ? JSON.stringify(body.dispatch_days) : current.dispatch_days_json,
    now
  );

  logAudit('Super Admin', 'super_admin', 'commercial_settings_updated', 'commercial_settings', '1', `Updated commercial settings (FX ₦${validated.gbp_to_ngn_rate}/£, freight £${validated.base_freight_per_kg_gbp}/kg, fee ${Math.round(validated.service_charge_rate * 100)}%).`);
  res.json({ settings: getCommercialSettings() });
});

// Serve built production SPA when dist/ exists
const DIST_DIR = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(PORT, HOST, () => {
  console.log(`Premier Groceries API & Web listening on http://localhost:${PORT}`);
});
