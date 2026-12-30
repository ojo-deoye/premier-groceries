import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(DATA_DIR, 'premier-groceries.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function uid(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS commercial_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      business_name TEXT NOT NULL DEFAULT 'Premier Groceries',
      uk_fulfilment_postcode TEXT NOT NULL DEFAULT 'NW10 7XP',
      uk_fulfilment_city TEXT NOT NULL DEFAULT 'Park Royal, London',
      min_order_gbp REAL NOT NULL DEFAULT 50.0,
      service_charge_rate REAL NOT NULL DEFAULT 0.25,
      base_freight_per_kg_gbp REAL NOT NULL DEFAULT 6.50,
      freight_includes_customs INTEGER NOT NULL DEFAULT 1,
      freight_includes_lagos_delivery INTEGER NOT NULL DEFAULT 1,
      volumetric_divisor INTEGER NOT NULL DEFAULT 5000,
      weight_rounding_step_kg REAL NOT NULL DEFAULT 0.1,
      outer_carton_allowance_kg REAL NOT NULL DEFAULT 0.35,
      gbp_to_ngn_rate REAL NOT NULL DEFAULT 2050.0,
      exchange_spread_pct REAL NOT NULL DEFAULT 0.0,
      quote_validity_minutes INTEGER NOT NULL DEFAULT 30,
      price_absorption_limit_gbp REAL NOT NULL DEFAULT 3.0,
      weight_absorption_limit_gbp REAL NOT NULL DEFAULT 3.25,
      combined_absorption_limit_gbp REAL NOT NULL DEFAULT 5.0,
      customer_approval_deadline_hours INTEGER NOT NULL DEFAULT 48,
      dispatch_days_json TEXT NOT NULL DEFAULT '["Wednesday","Friday"]',
      transit_and_clearance_days INTEGER NOT NULL DEFAULT 4,
      lagos_zones_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS retailers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      domain TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'featured',
      procurement_channel TEXT NOT NULL DEFAULT 'online',
      procured_via TEXT,
      avg_uk_lead_days INTEGER NOT NULL DEFAULT 2,
      typical_delivery_fee_gbp REAL NOT NULL DEFAULT 3.99,
      accent_color TEXT NOT NULL DEFAULT '#143628',
      tagline TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      retailer_id TEXT NOT NULL REFERENCES retailers(id),
      retailer_product_id TEXT NOT NULL,
      name TEXT NOT NULL,
      brand TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      subcategory TEXT NOT NULL,
      variant TEXT NOT NULL,
      pack_size TEXT NOT NULL,
      gtin TEXT,
      image_url TEXT NOT NULL,
      source_url TEXT NOT NULL,
      procurement_retailer TEXT NOT NULL,
      procurement_method TEXT NOT NULL DEFAULT 'online',
      physical_branch_hint TEXT,
      observed_retailer_price_gbp REAL NOT NULL,
      quoted_price_gbp REAL NOT NULL,
      promo_note TEXT,
      availability_status TEXT NOT NULL DEFAULT 'confirmed_available',
      net_weight_kg REAL NOT NULL,
      estimated_gross_weight_kg REAL NOT NULL,
      verified_gross_weight_kg REAL,
      weight_source TEXT NOT NULL DEFAULT 'retailer_gross',
      weight_confidence REAL NOT NULL DEFAULT 0.88,
      dimensions_cm TEXT NOT NULL DEFAULT '18x12x8',
      packaging_material TEXT NOT NULL DEFAULT 'box',
      storage_requirements TEXT NOT NULL DEFAULT 'ambient',
      ingredients TEXT,
      eligibility_status TEXT NOT NULL DEFAULT 'allowed',
      eligibility_reason TEXT,
      procurement_lead_days INTEGER NOT NULL DEFAULT 2,
      data_provenance TEXT NOT NULL DEFAULT 'Verified UK retailer feed',
      last_verified_at TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS eligibility_rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      match_field TEXT NOT NULL,
      keywords TEXT NOT NULL,
      classification TEXT NOT NULL,
      reason TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT NOT NULL,
      segment TEXT NOT NULL DEFAULT 'Lagos Household',
      default_currency TEXT NOT NULL DEFAULT 'NGN',
      saved_addresses_json TEXT NOT NULL,
      support_notes TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS basket_items (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      product_id TEXT REFERENCES products(id),
      request_id TEXT,
      title TEXT NOT NULL,
      brand TEXT,
      retailer_name TEXT NOT NULL,
      procurement_retailer TEXT NOT NULL,
      procurement_method TEXT NOT NULL DEFAULT 'online',
      variant TEXT,
      image_url TEXT NOT NULL,
      source_url TEXT,
      discovery_method TEXT NOT NULL DEFAULT 'search',
      quantity INTEGER NOT NULL DEFAULT 1,
      quoted_unit_price_gbp REAL NOT NULL DEFAULT 0,
      estimated_unit_gross_kg REAL NOT NULL DEFAULT 0.5,
      packaging_material TEXT NOT NULL DEFAULT 'box',
      procurement_lead_days INTEGER NOT NULL DEFAULT 2,
      eligibility_status TEXT NOT NULL DEFAULT 'allowed',
      eligibility_reason TEXT,
      item_state TEXT NOT NULL DEFAULT 'eligible',
      notes TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_lists (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      name TEXT NOT NULL,
      items_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_requests (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      request_type TEXT NOT NULL,
      source_input TEXT NOT NULL,
      image_url TEXT,
      title TEXT NOT NULL,
      brand TEXT,
      preferred_retailer TEXT,
      physical_branch TEXT,
      variant TEXT,
      quantity INTEGER NOT NULL DEFAULT 1,
      max_budget_gbp REAL,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'pending_review',
      quoted_unit_price_gbp REAL,
      estimated_gross_kg REAL,
      eligibility_status TEXT DEFAULT 'requires_review',
      procurement_method TEXT DEFAULT 'online',
      procurement_lead_days INTEGER DEFAULT 3,
      admin_notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT UNIQUE NOT NULL,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      recipient_name TEXT NOT NULL,
      recipient_phone TEXT NOT NULL,
      delivery_address TEXT NOT NULL,
      lagos_zone TEXT NOT NULL,
      delivery_instructions TEXT,
      substitution_preference TEXT NOT NULL DEFAULT 'ask_first',
      payment_currency TEXT NOT NULL DEFAULT 'NGN',
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'verified',
      order_status TEXT NOT NULL DEFAULT 'payment_confirmed',
      exchange_rate_locked REAL NOT NULL,
      product_subtotal_gbp REAL NOT NULL,
      service_charge_gbp REAL NOT NULL,
      estimated_weight_kg REAL NOT NULL,
      packaging_allowance_kg REAL NOT NULL,
      estimated_chargeable_kg REAL NOT NULL,
      estimated_freight_gbp REAL NOT NULL,
      other_charges_gbp REAL NOT NULL DEFAULT 0,
      discount_gbp REAL NOT NULL DEFAULT 0,
      total_gbp REAL NOT NULL,
      total_ngn REAL NOT NULL,
      actual_procurement_cost_gbp REAL DEFAULT 0,
      procurement_savings_gbp REAL DEFAULT 0,
      uk_delivery_cost_gbp REAL DEFAULT 0,
      packaging_cost_gbp REAL DEFAULT 1.50,
      labour_cost_gbp REAL DEFAULT 4.50,
      payment_fee_gbp REAL DEFAULT 0,
      actual_packed_weight_kg REAL,
      actual_chargeable_kg REAL,
      actual_freight_cost_gbp REAL,
      estimated_dispatch_date TEXT NOT NULL,
      estimated_delivery_window TEXT NOT NULL,
      idempotency_key TEXT UNIQUE,
      internal_notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      product_id TEXT REFERENCES products(id),
      title TEXT NOT NULL,
      brand TEXT,
      retailer_name TEXT NOT NULL,
      procurement_retailer TEXT NOT NULL,
      procurement_method TEXT NOT NULL DEFAULT 'online',
      discovery_method TEXT NOT NULL DEFAULT 'search',
      variant TEXT,
      image_url TEXT NOT NULL,
      source_url TEXT,
      quantity INTEGER NOT NULL,
      quoted_unit_price_gbp REAL NOT NULL,
      actual_unit_cost_gbp REAL,
      estimated_unit_gross_kg REAL NOT NULL,
      verified_unit_gross_kg REAL,
      packaging_material TEXT NOT NULL DEFAULT 'box',
      item_status TEXT NOT NULL DEFAULT 'awaiting_procurement',
      procurement_batch_id TEXT,
      physical_task_id TEXT,
      received_qty INTEGER NOT NULL DEFAULT 0,
      allocated_qty INTEGER NOT NULL DEFAULT 0,
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS customer_decisions (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      order_id TEXT REFERENCES orders(id),
      order_item_id TEXT REFERENCES order_items(id),
      request_id TEXT REFERENCES product_requests(id),
      decision_type TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      original_item_json TEXT,
      proposed_item_json TEXT,
      price_diff_gbp REAL NOT NULL DEFAULT 0,
      weight_diff_kg REAL NOT NULL DEFAULT 0,
      delivery_impact TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      customer_response_note TEXT,
      deadline_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      customer_id TEXT NOT NULL REFERENCES customers(id),
      reference TEXT UNIQUE NOT NULL,
      method TEXT NOT NULL,
      currency TEXT NOT NULL,
      expected_amount REAL NOT NULL,
      received_amount REAL NOT NULL DEFAULT 0,
      virtual_account_number TEXT,
      virtual_bank_name TEXT,
      status TEXT NOT NULL DEFAULT 'verified',
      reconciliation_note TEXT,
      verified_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refunds (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      customer_id TEXT NOT NULL REFERENCES customers(id),
      amount_gbp REAL NOT NULL,
      amount_ngn REAL NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'processed',
      created_by TEXT NOT NULL DEFAULT 'Finance Admin',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS procurement_batches (
      id TEXT PRIMARY KEY,
      batch_code TEXT UNIQUE NOT NULL,
      retailer_name TEXT NOT NULL,
      operator_name TEXT NOT NULL DEFAULT 'Amina Okafor',
      retailer_order_ref TEXT,
      delivery_slot TEXT,
      expected_arrival_date TEXT,
      expected_product_cost_gbp REAL NOT NULL DEFAULT 0,
      actual_product_cost_gbp REAL NOT NULL DEFAULT 0,
      retailer_delivery_fee_gbp REAL NOT NULL DEFAULT 3.99,
      procurement_savings_gbp REAL NOT NULL DEFAULT 0,
      receipt_note TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS physical_shopping_tasks (
      id TEXT PRIMARY KEY,
      task_code TEXT UNIQUE NOT NULL,
      retailer_name TEXT NOT NULL,
      store_branch TEXT NOT NULL,
      location_area TEXT NOT NULL,
      assigned_shopper TEXT NOT NULL DEFAULT 'Tunde Adeyemi (London Runner)',
      expected_shopping_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'assigned',
      total_target_gbp REAL NOT NULL DEFAULT 0,
      total_actual_gbp REAL NOT NULL DEFAULT 0,
      receipt_ref TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS packages (
      id TEXT PRIMARY KEY,
      package_code TEXT UNIQUE NOT NULL,
      order_id TEXT NOT NULL REFERENCES orders(id),
      shipment_id TEXT,
      eligibility_reverified INTEGER NOT NULL DEFAULT 1,
      actual_weight_kg REAL NOT NULL,
      length_cm REAL NOT NULL DEFAULT 40,
      width_cm REAL NOT NULL DEFAULT 30,
      height_cm REAL NOT NULL DEFAULT 25,
      volumetric_weight_kg REAL NOT NULL,
      chargeable_weight_kg REAL NOT NULL,
      weight_variance_kg REAL NOT NULL DEFAULT 0,
      freight_variance_gbp REAL NOT NULL DEFAULT 0,
      within_tolerance INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'ready_for_dispatch',
      packed_by TEXT NOT NULL DEFAULT 'David Mensah',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS international_shipments (
      id TEXT PRIMARY KEY,
      shipment_ref TEXT UNIQUE NOT NULL,
      freight_partner TEXT NOT NULL DEFAULT 'AeroBridge UK-Lagos Air Cargo',
      planned_dispatch_date TEXT NOT NULL,
      actual_dispatch_date TEXT,
      total_actual_weight_kg REAL NOT NULL DEFAULT 0,
      total_chargeable_weight_kg REAL NOT NULL DEFAULT 0,
      actual_freight_cost_gbp REAL NOT NULL DEFAULT 0,
      tracking_ref TEXT,
      customs_status TEXT NOT NULL DEFAULT 'pre_clearance',
      status TEXT NOT NULL DEFAULT 'building',
      estimated_arrival_date TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lagos_deliveries (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      package_id TEXT REFERENCES packages(id),
      lagos_zone TEXT NOT NULL,
      recipient_name TEXT NOT NULL,
      recipient_phone TEXT NOT NULL,
      address TEXT NOT NULL,
      delivery_partner TEXT NOT NULL DEFAULT 'Premier Lagos Fleet',
      local_tracking_ref TEXT NOT NULL,
      delivery_fee_ngn REAL NOT NULL DEFAULT 6500,
      status TEXT NOT NULL DEFAULT 'scheduled',
      attempts INTEGER NOT NULL DEFAULT 0,
      proof_of_delivery TEXT,
      notes TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      title TEXT NOT NULL DEFAULT 'Personal Shopper Concierge',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversation_messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id),
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      attachments_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

export function seedIfEmpty() {
  const settingsCount = db.prepare('SELECT COUNT(*) as c FROM commercial_settings').get().c;
  if (settingsCount > 0) return;

  const now = new Date().toISOString();

  const lagosZones = [
    { name: 'Victoria Island', feeGbp: 0, includedInBase: true, etaDays: 1 },
    { name: 'Ikoyi', feeGbp: 0, includedInBase: true, etaDays: 1 },
    { name: 'Lekki Phase 1', feeGbp: 0, includedInBase: true, etaDays: 1 },
    { name: 'Banana Island', feeGbp: 0, includedInBase: true, etaDays: 1 },
    { name: 'Ikeja GRA', feeGbp: 0, includedInBase: true, etaDays: 1 },
    { name: 'Surulere & Yaba', feeGbp: 2.5, includedInBase: false, etaDays: 2 },
    { name: 'Ajah & Sangotedo', feeGbp: 3.5, includedInBase: false, etaDays: 2 },
  ];

  db.prepare(`
    INSERT INTO commercial_settings (
      id, business_name, uk_fulfilment_postcode, uk_fulfilment_city,
      min_order_gbp, service_charge_rate, base_freight_per_kg_gbp,
      freight_includes_customs, freight_includes_lagos_delivery,
      volumetric_divisor, weight_rounding_step_kg, outer_carton_allowance_kg,
      gbp_to_ngn_rate, exchange_spread_pct, quote_validity_minutes,
      price_absorption_limit_gbp, weight_absorption_limit_gbp, combined_absorption_limit_gbp,
      customer_approval_deadline_hours, dispatch_days_json, transit_and_clearance_days,
      lagos_zones_json, updated_at
    ) VALUES (
      1, 'Premier Groceries', 'NW10 7XP', 'Park Royal, London',
      50.0, 0.25, 6.50,
      1, 1,
      5000, 0.1, 0.35,
      2050.0, 0.0, 30,
      3.0, 3.25, 5.0,
      48, '["Wednesday","Friday"]', 4,
      ?, ?
    )
  `).run(JSON.stringify(lagosZones), now);

  // Retailers
  const retailers = [
    ['ret_ms', 'M&S Food', 'marks-and-spencer', 'marksandspencer.com', 'featured', 'hybrid', 'Ocado / M&S London', 2, 3.99, '#143628', 'British food hall classics, biscuits & pantry luxuries'],
    ['ret_ocado', 'Ocado', 'ocado', 'ocado.com', 'featured', 'online', 'Ocado Direct', 1, 3.99, '#4B286D', 'Full British supermarket range & M&S Food online'],
    ['ret_waitrose', 'Waitrose & Partners', 'waitrose', 'waitrose.com', 'featured', 'online', 'Waitrose Direct', 2, 4.00, '#3D6B35', 'Duchy Organic, fine groceries & Waitrose No.1'],
    ['ret_boots', 'Boots UK', 'boots', 'boots.com', 'extended', 'online', 'Boots Online', 3, 3.95, '#1D428A', 'Family care, baby essentials, oral care & beauty'],
    ['ret_johnlewis', 'John Lewis', 'john-lewis', 'johnlewis.com', 'extended', 'online', 'John Lewis Direct', 3, 4.50, '#222222', 'Pantry hampers, kitchenware & British gifting'],
    ['ret_harrods', 'Harrods Food Hall', 'harrods', 'harrods.com', 'physical', 'physical', 'Harrods Knightsbridge (In-Store)', 3, 0.00, '#8C6D32', 'Knightsbridge heritage teas, tins & exclusive food hall treats'],
    ['ret_selfridges', 'Selfridges Foodhall', 'selfridges', 'selfridges.com', 'physical', 'physical', 'Selfridges Oxford St (In-Store)', 3, 0.00, '#A88A20', 'Curated London foodhall exclusives & artisan snacks'],
  ];

  const insRet = db.prepare(`
    INSERT INTO retailers (id, name, slug, domain, tier, procurement_channel, procured_via, avg_uk_lead_days, typical_delivery_fee_gbp, accent_color, tagline)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const r of retailers) insRet.run(...r);

  // Eligibility Rules
  const rules = [
    ['rule_perishable', 'Fresh, Chilled & Frozen Goods', 'storage', 'chilled,frozen,fresh,refrigerated,clotted cream,raw meat,milk,butter,yoghurt', 'prohibited', 'Temperature-controlled and fresh perishable items cannot travel on ambient air freight.'],
    ['rule_flammable', 'Matches & Flammable Goods', 'name', 'matches,lighter fluid,firelighter,flammable,kerosene,nail polish remover', 'prohibited', 'Flammable materials and safety matches are prohibited by UK air export regulations.'],
    ['rule_aerosol', 'Pressurised Aerosols', 'name', 'aerosol,deodorant spray,compressed gas,hairspray,pressurised', 'prohibited', 'Pressurised aerosol canisters are restricted dangerous goods on air cargo.'],
    ['rule_lithium', 'Power Banks & Standalone Lithium Batteries', 'name', 'power bank,powerbank,lithium battery,loose battery,li-ion', 'prohibited', 'Standalone lithium batteries and power banks are prohibited by our freight carrier.'],
    ['rule_supplements', 'Medicines, Supplements & Large Liquids', 'category', 'medicine,pharmacy,supplement,vitamin,paracetamol,ibuprofen,cbd', 'requires_review', 'Health supplements, OTC medicines, and regulated liquids require NAFDAC/customs eligibility verification before payment.'],
  ];

  const insRule = db.prepare(`
    INSERT INTO eligibility_rules (id, name, match_field, keywords, classification, reason)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const rl of rules) insRule.run(...rl);

  // Curated UK Products Catalog (26 realistic items covering Search, Links, Snap & Shop, Physical Store, and Eligibility screening)
  const products = [
    // M&S Food (procured via Ocado)
    ['prod_ms_shortbread', 'ret_ms', 'MS-SB-200', 'M&S All Butter Scottish Shortbread Fingers', 'M&S Food', 'Rich, crumbly all-butter shortbread baked in Scotland with pure salted butter. Presented in a signature heritage tin.', 'Bakery & Biscuits', 'Shortbread', 'All Butter Tin', '360g', '5012345600011', '/images/prod-shortbread-tea.jpg', 'https://www.ocado.com/products/m-s-all-butter-scottish-shortbread-fingers-510421011', 'Ocado', 'online', null, 4.75, 5.00, 'Multi-buy retail promo £4.75', 'confirmed_available', 0.36, 0.52, 0.51, 'verified_pg_gross', 0.99, '20x14x7', 'tin', 'ambient', 'Wheatflour, Butter (31%), Sugar, Cornflour, Salt', 'allowed', null, 1, 'Physically weighed at Park Royal UK Hub'],
    ['prod_ms_choc_thins', 'ret_ms', 'MS-CT-180', 'M&S Belgian Dark Chocolate Mint Thins', 'M&S Food', 'Delicate dark Belgian chocolate squares infused with crisp English peppermint oil.', 'Confectionery & Coffee', 'Chocolates', 'Dark Mint 70%', '180g', '5012345600028', '/images/prod-treats-coffee.jpg', 'https://www.ocado.com/products/m-s-belgian-dark-chocolate-thins-512890011', 'Ocado', 'online', null, 3.60, 4.00, null, 'confirmed_available', 0.18, 0.27, 0.26, 'verified_pg_gross', 0.98, '15x10x5', 'box', 'ambient', 'Cocoa mass, Sugar, Cocoa butter, Peppermint oil', 'allowed', null, 1, 'Physically weighed at Park Royal UK Hub'],
    ['prod_ms_gold_tea', 'ret_ms', 'MS-GT-160', 'M&S Fairtrade Gold Teabags', 'M&S Food', 'Smooth, full-bodied East African and Assam tea blend crafted for an authentic British morning cup.', 'Tea & Coffee', 'Black Tea', '160 Teabags', '500g', '5012345600035', '/images/prod-shortbread-tea.jpg', 'https://www.ocado.com/products/m-s-fairtrade-gold-teabags-510299011', 'Ocado', 'online', null, 5.25, 5.50, null, 'confirmed_available', 0.50, 0.62, 0.61, 'verified_pg_gross', 0.99, '22x14x9', 'box', 'ambient', '100% Fairtrade Black Tea', 'allowed', null, 1, 'Physically weighed at Park Royal UK Hub'],
    ['prod_ms_percy', 'ret_ms', 'MS-PP-170', 'M&S Percy Pig Fruit Gum Sweets', 'M&S Food', 'Iconic M&S vegetarian fruit juice gums — a firm favourite for Lagos households and children.', 'Confectionery & Coffee', 'Sweets', 'Original 170g', '170g', '5012345600042', '/images/prod-treats-coffee.jpg', 'https://www.ocado.com/products/m-s-percy-pig-sweets-510008011', 'Ocado', 'online', null, 2.00, 2.25, null, 'confirmed_available', 0.17, 0.22, null, 'retailer_gross', 0.92, '18x12x4', 'pouch', 'ambient', 'Glucose syrup, Sugar, Fruit juices from concentrate', 'allowed', null, 1, 'Ocado live catalogue feed'],
    ['prod_ms_salted_caramel', 'ret_ms', 'MS-SC-200', 'M&S Collection Extremely Chocolaty Salted Caramel Biscuits', 'M&S Food', 'All-butter biscuits layered with Cornish sea salt caramel and thick milk chocolate.', 'Bakery & Biscuits', 'Luxury Biscuits', 'Milk Chocolate', '200g', '5012345600059', '/images/prod-treats-coffee.jpg', 'https://www.marksandspencer.com/food/collection-salted-caramel-biscuits', 'M&S Marble Arch (In-Store)', 'physical', 'M&S Foodhall, Marble Arch, London W1', 3.75, 4.25, 'In-store foodhall exclusive', 'physical_only', 0.20, 0.31, null, 'retailer_gross', 0.87, '20x11x6', 'box', 'ambient', 'Milk chocolate, Wheatflour, Salted caramel, Butter', 'allowed', null, 3, 'M&S Physical Foodhall listing'],

    // Ocado
    ['prod_yorkshire_240', 'ret_ocado', 'OC-YT-240', 'Yorkshire Tea Proper Brew Teabags', 'Taylors of Harrogate', 'Rich, brisk everyday British brew blended from Assam and African tea leaves. Large family pack of 240 bags.', 'Tea & Coffee', 'Black Tea', '240 Bags', '750g', '5012345600066', '/images/prod-shortbread-tea.jpg', 'https://www.ocado.com/products/yorkshire-tea-240-teabags-12409011', 'Ocado', 'online', null, 7.00, 7.50, 'Club promo £7.00', 'confirmed_available', 0.75, 0.89, 0.88, 'verified_pg_gross', 0.99, '24x15x11', 'box', 'ambient', 'Black Tea', 'allowed', null, 1, 'Physically weighed at Park Royal UK Hub'],
    ['prod_bonne_maman', 'ret_ocado', 'OC-BM-370', 'Bonne Maman Strawberry Conserve', 'Bonne Maman', 'Traditional French-recipe whole strawberry preserve in signature faceted glass jar. Packed with protective honeycomb sleeve.', 'Pantry & Preserves', 'Jams & Spreads', 'Strawberry 370g', '370g', '5012345600073', '/images/prod-pantry-jars.jpg', 'https://www.ocado.com/products/bonne-maman-strawberry-conserve-10881011', 'Ocado', 'online', null, 3.25, 3.50, null, 'confirmed_available', 0.37, 0.64, 0.63, 'verified_pg_gross', 0.99, '10x8x8', 'glass_jar', 'ambient', 'Strawberries, Sugar, Brown cane sugar, Lemon juice, Fruit pectin', 'allowed', null, 1, 'Physically weighed at Park Royal UK Hub'],
    ['prod_manuka_honey', 'ret_ocado', 'OC-MH-250', 'Rowse Raw Manuka Honey 100+ MGO', 'Rowse', 'Authentic New Zealand monofloral Manuka honey independently tested for 100+ MGO purity.', 'Pantry & Preserves', 'Honey', '100+ MGO 250g', '250g', '5012345600080', '/images/prod-pantry-jars.jpg', 'https://www.ocado.com/products/rowse-manuka-honey-100-mgo-402911011', 'Ocado', 'online', null, 13.50, 14.50, 'Waitrose/Ocado price match', 'confirmed_available', 0.25, 0.48, 0.47, 'verified_pg_gross', 0.97, '10x7x7', 'glass_jar', 'ambient', '100% Pure New Zealand Manuka Honey', 'allowed', null, 1, 'Physically weighed at Park Royal UK Hub'],
    ['prod_scottish_oats', 'ret_ocado', 'OC-SO-1000', 'Mornflake Organic Scottish Jumbo Porridge Oats', 'Mornflake', 'Stone-milled wholegrain Scottish jumbo oats for creamy breakfast porridge and baking.', 'Pasta & Breakfast', 'Oats & Cereals', 'Organic Jumbo 1kg', '1kg', '5012345600097', '/images/prod-pasta-granola.jpg', 'https://www.ocado.com/products/mornflake-organic-jumbo-oats-33812011', 'Ocado', 'online', null, 2.85, 3.10, null, 'confirmed_available', 1.00, 1.08, 1.07, 'verified_pg_gross', 0.98, '24x16x8', 'pouch', 'ambient', '100% Organic Wholegrain Rolled Oats', 'allowed', null, 1, 'Physically weighed at Park Royal UK Hub'],
    ['prod_ecover_laundry', 'ret_ocado', 'OC-EL-1430', 'Ecover Bio Laundry Liquid Lavender & Eucalyptus', 'Ecover', 'Plant-based biodegradable laundry detergent tough on stains and gentle on delicate fabrics. Sealed double-bagged for air transit.', 'Household & Laundry', 'Laundry Care', 'Lavender 1.43L (40 Washes)', '1.43L', '5012345600103', '/images/prod-household-baby.jpg', 'https://www.ocado.com/products/ecover-bio-laundry-liquid-lavender-29841011', 'Ocado', 'online', null, 7.50, 8.25, null, 'confirmed_available', 1.43, 1.62, 1.60, 'verified_pg_gross', 0.96, '28x13x9', 'plastic_bottle', 'ambient', 'Plant-based non-ionic surfactants, Lavender oil', 'allowed', null, 1, 'Physically weighed at Park Royal UK Hub'],
    ['prod_union_coffee', 'ret_ocado', 'OC-UC-200', 'Union Hand-Roasted Revelation Ground Coffee', 'Union Coffee', 'Specialty small-batch London-roasted cafetiere ground coffee with dark chocolate and berry notes.', 'Confectionery & Coffee', 'Coffee', 'Cafetiere Grind 200g', '200g', '5012345600110', '/images/prod-treats-coffee.jpg', 'https://www.ocado.com/products/union-revelation-ground-coffee-51902011', 'Ocado', 'online', null, 5.20, 5.75, null, 'confirmed_available', 0.20, 0.28, null, 'manufacturer_gross', 0.94, '19x9x6', 'pouch', 'ambient', '100% Arabica Coffee', 'allowed', null, 1, 'Manufacturer GS1 specification'],

    // Waitrose & Partners
    ['prod_waitrose_penne', 'ret_waitrose', 'WR-DP-500', 'Waitrose Duchy Organic Wholewheat Penne', 'Waitrose Duchy Organic', 'Bronze-die extruded organic Italian durum wholewheat pasta crafted exclusively for Waitrose Duchy Organic.', 'Pasta & Breakfast', 'Pasta & Grains', 'Wholewheat 500g', '500g', '5012345600127', '/images/prod-pasta-granola.jpg', 'https://www.waitrose.com/ecom/products/waitrose-duchy-organic-wholewheat-penne/422890-59981-59982', 'Waitrose Direct', 'online', null, 1.85, 2.00, null, 'confirmed_available', 0.50, 0.56, 0.55, 'verified_pg_gross', 0.99, '22x12x6', 'pouch', 'ambient', 'Organic Wholewheat Durum Semolina', 'allowed', null, 2, 'Physically weighed at Park Royal UK Hub'],
    ['prod_waitrose_granola', 'ret_waitrose', 'WR-MG-450', 'Waitrose No.1 Crunchy Maple & Pecan Granola', 'Waitrose No.1', 'Golden baked British oat clusters glazed with Canadian maple syrup and toasted whole pecans.', 'Pasta & Breakfast', 'Granola', 'Maple & Pecan 450g', '450g', '5012345600134', '/images/prod-pasta-granola.jpg', 'https://www.waitrose.com/ecom/products/waitrose-no1-maple-pecan-granola/773412-104921-104922', 'Waitrose Direct', 'online', null, 4.10, 4.50, null, 'confirmed_available', 0.45, 0.54, 0.53, 'verified_pg_gross', 0.98, '23x15x7', 'box', 'ambient', 'Wholegrain oats, Pecans (14%), Maple syrup, Honey', 'allowed', null, 2, 'Physically weighed at Park Royal UK Hub'],
    ['prod_waitrose_oliveoil', 'ret_waitrose', 'WR-OO-500', 'Waitrose No.1 Single Estate Cretan Extra Virgin Olive Oil', 'Waitrose No.1', 'Cold-pressed Koroneiki extra virgin olive oil from Crete with peppery herbaceous notes. Shipped in reinforced bottle sleeve.', 'Pantry & Preserves', 'Oils & Vinegars', '500ml Dark Glass', '500ml', '5012345600141', '/images/prod-pantry-jars.jpg', 'https://www.waitrose.com/ecom/products/waitrose-no1-cretan-extra-virgin-olive-oil/502841-71102-71103', 'Waitrose Direct', 'online', null, 9.50, 10.50, null, 'confirmed_available', 0.46, 0.92, 0.90, 'verified_pg_gross', 0.97, '29x7x7', 'glass_bottle', 'ambient', '100% Extra Virgin Olive Oil', 'allowed', null, 2, 'Physically weighed at Park Royal UK Hub'],
    ['prod_waitrose_earlgrey', 'ret_waitrose', 'WR-EG-50', 'Waitrose No.1 Loose Leaf Style Earl Grey Pyramids', 'Waitrose No.1', 'Fragrant Ceylon and Darjeeling tea leaves delicately scented with cold-pressed Calabrian bergamot.', 'Tea & Coffee', 'Specialty Tea', '50 Pyramid Bags', '125g', '5012345600158', '/images/prod-shortbread-tea.jpg', 'https://www.waitrose.com/ecom/products/waitrose-no1-earl-grey-teabags/648210-91801-91802', 'Waitrose Direct', 'online', null, 3.60, 4.00, null, 'confirmed_available', 0.13, 0.24, null, 'retailer_gross', 0.91, '14x10x9', 'box', 'ambient', 'Black tea, Natural bergamot oil, Cornflower petals', 'allowed', null, 2, 'Waitrose product catalogue'],
    ['prod_waitrose_rice', 'ret_waitrose', 'WR-BR-1000', 'Waitrose Essential Aged Basmati Rice', 'Waitrose', 'Long-grain Himalayan foothills aged basmati rice with delicate aroma and fluffy texture.', 'Pasta & Breakfast', 'Pasta & Grains', '1kg Pack', '1kg', '5012345600165', '/images/prod-pasta-granola.jpg', 'https://www.waitrose.com/ecom/products/waitrose-aged-basmati-rice/023110-11291-11292', 'Waitrose Direct', 'online', null, 3.10, 3.40, null, 'confirmed_available', 1.00, 1.06, null, 'retailer_gross', 0.95, '24x15x6', 'pouch', 'ambient', '100% Aged Basmati Rice', 'allowed', null, 2, 'Waitrose product catalogue'],

    // Boots UK (Children's & Family Care)
    ['prod_boots_toothpaste', 'ret_boots', 'BT-KT-75', 'Aquafresh Little Teeth Children\'s Toothpaste (3–5 yrs)', 'Aquafresh', 'Gentle enamel-protecting fluoride toothpaste formulated by dentists for children aged 3 to 5 years.', 'Children & Family', 'Oral Care', 'Mild Mint 75ml (Twin Pack)', '2 x 75ml', '5012345600172', '/images/prod-household-baby.jpg', 'https://www.boots.com/aquafresh-little-teeth-toothpaste-3-5-years-10283910', 'Boots Online', 'online', null, 4.20, 4.75, null, 'confirmed_available', 0.19, 0.26, 0.25, 'verified_pg_gross', 0.98, '16x8x4', 'box', 'ambient', 'Sodium Fluoride 0.11% w/w', 'allowed', null, 3, 'Physically weighed at Park Royal UK Hub'],
    ['prod_boots_baby_oats', 'ret_boots', 'BT-BO-250', 'Ella\'s Kitchen Organic Baby Creamy Oat Porridge', 'Ella\'s Kitchen', 'Smooth organic wholegrain baby oat cereal for 6+ months with no added sugar or salt.', 'Children & Family', 'Baby Food', 'Organic Oats 250g', '250g', '5012345600189', '/images/prod-household-baby.jpg', 'https://www.boots.com/ellas-kitchen-organic-baby-oat-cereal-10294821', 'Boots Online', 'online', null, 3.30, 3.75, null, 'confirmed_available', 0.25, 0.34, null, 'manufacturer_gross', 0.93, '18x12x6', 'box', 'ambient', 'Organic Wholegrain Oat Flour, Thiamin (Vitamin B1)', 'allowed', null, 3, 'Boots UK verified listing'],
    ['prod_boots_aveeno', 'ret_boots', 'BT-AV-300', 'Aveeno Baby Daily Care Moisturising Lotion', 'Aveeno Baby', 'Prebiotic colloidal oatmeal lotion clinically proven to soothe and protect delicate baby skin.', 'Children & Family', 'Baby Skincare', '300ml Pump', '300ml', '5012345600196', '/images/prod-household-baby.jpg', 'https://www.boots.com/aveeno-baby-daily-care-moisturising-lotion-300ml-10265512', 'Boots Online', 'online', null, 6.80, 7.50, 'Advantage Card £6.80', 'confirmed_available', 0.32, 0.41, null, 'retailer_gross', 0.92, '20x7x5', 'plastic_bottle', 'ambient', 'Aqua, Glycerin, Avena Sativa Kernel Flour', 'allowed', null, 3, 'Boots UK verified listing'],

    // John Lewis & Physical Food Halls (longer lead time or physical store)
    ['prod_jl_hamper', 'ret_johnlewis', 'JL-PH-01', 'John Lewis Perfect Pantry British Gift Tote', 'John Lewis', 'Curated British pantry assortment including shortbread, preserve, Earl Grey tea, and chocolate truffles in a reusable linen tote.', 'Gifting & Hampers', 'Hampers', 'Classic Pantry Tote', '1.45kg', '5012345600202', '/images/hero-pantry.jpg', 'https://www.johnlewis.com/john-lewis-perfect-pantry-gift-bag/p11082914', 'John Lewis Direct', 'online', null, 32.00, 35.00, null, 'confirmed_available', 1.45, 1.85, null, 'retailer_gross', 0.90, '32x24x14', 'box', 'ambient', 'Assorted ambient British pantry items', 'allowed', null, 4, 'John Lewis live catalogue'],
    ['prod_harrods_tea', 'ret_harrods', 'HR-HT-125', 'Harrods No.14 English Breakfast Loose Leaf Caddy', 'Harrods', 'Signature Knightsbridge Food Hall heritage tin filled with full-leaf Assam, Ceylon, and Kenyan black teas. Sourced in-store.', 'Tea & Coffee', 'Luxury Tea', 'Heritage Tin 125g', '125g', '5012345600219', '/images/prod-shortbread-tea.jpg', 'https://www.harrods.com/en-gb/shopping/harrods-no-14-english-breakfast-tea-caddy-125g', 'Harrods Knightsbridge (In-Store)', 'physical', 'Harrods Food Halls, Brompton Rd, SW1X', 15.00, 16.50, 'In-store Knightsbridge runner', 'physical_only', 0.13, 0.32, null, 'category_estimate', 0.85, '14x10x10', 'tin', 'ambient', '100% Black Tea Leaves', 'allowed', null, 4, 'Physical shopper verified price'],
    ['prod_selfridges_biscuit', 'ret_selfridges', 'SF-SB-300', 'Selfridges Selection Chocolate Chunk & Sea Salt Biscuit Tin', 'Selfridges Selection', 'Small-batch butter biscuits studded with 54% dark chocolate and Anglesey sea salt. Purchased directly at Oxford Street Foodhall.', 'Bakery & Biscuits', 'Luxury Biscuits', 'Yellow Signature Tin 300g', '300g', '5012345600226', '/images/prod-treats-coffee.jpg', 'https://www.selfridges.com/GB/en/cat/selfridges-selection-chocolate-chunk-biscuits', 'Selfridges Oxford St (In-Store)', 'physical', 'Selfridges Foodhall, 400 Oxford St, W1A', 12.99, 14.00, null, 'physical_only', 0.30, 0.48, null, 'category_estimate', 0.85, '18x12x8', 'tin', 'ambient', 'Wheat flour, Butter, Dark chocolate chunks, Sea salt', 'allowed', null, 4, 'Physical shopper verified price'],

    // Items demonstrating Eligibility Screening (Prohibited & Requires Review!)
    ['prod_ms_cream', 'ret_ms', 'MS-CC-200', 'M&S Cornish Clotted Cream (Chilled)', 'M&S Food', 'Rich West Country clotted cream — requires constant refrigeration at 2°C–5°C.', 'Dairy & Chilled', 'Chilled Cream', '200g Tub', '200g', '5012345600233', '/images/prod-pantry-jars.jpg', 'https://www.ocado.com/products/m-s-cornish-clotted-cream-511092011', 'Ocado', 'online', null, 2.75, 3.00, null, 'confirmed_available', 0.20, 0.25, null, 'retailer_gross', 0.95, '10x10x5', 'plastic_bottle', 'chilled', 'Pasteurised British Cows Milk Cream', 'prohibited', 'Fresh chilled/perishable dairy requires temperature-controlled transport, which is not permitted.', 1, 'Eligibility Engine auto-block'],
    ['prod_boots_vitamins', 'ret_boots', 'BT-VD-90', 'Vitabiotics Wellkid Immune Chewable Vitamins (30 Pack)', 'Vitabiotics', 'Children\'s multivitamin supplement with Vitamin D & Zinc — requires customs/NAFDAC eligibility verification prior to checkout.', 'Health & Supplements', 'Vitamins', '30 Chewable Tablets', '85g', '5012345600240', '/images/prod-household-baby.jpg', 'https://www.boots.com/vitabiotics-wellkid-immune-chewable-10221094', 'Boots Online', 'online', null, 9.25, 9.95, null, 'confirmed_available', 0.09, 0.14, null, 'retailer_gross', 0.90, '12x8x4', 'box', 'ambient', 'Vitamins A, C, D3, Zinc, Iron', 'requires_review', 'Health supplements require quick administrator customs & NAFDAC eligibility confirmation before payment.', 3, 'Eligibility Engine review flag'],
    ['prod_boots_aerosol', 'ret_boots', 'BT-AE-250', 'Sure Cotton Dry Compressed Aerosol Deodorant Spray', 'Sure', 'Pressurised anti-perspirant aerosol canister — restricted on air freight.', 'Personal Care', 'Deodorant', '250ml Aerosol', '250ml', '5012345600257', '/images/prod-household-baby.jpg', 'https://www.boots.com/sure-cotton-dry-aerosol-250ml', 'Boots Online', 'online', null, 3.50, 3.80, null, 'confirmed_available', 0.25, 0.34, null, 'retailer_gross', 0.92, '21x5x5', 'tin', 'ambient', 'Butane, Isobutane, Propane, Aluminium Chlorohydrate', 'prohibited', 'Pressurised aerosol canisters are classified as hazardous goods and cannot travel by air cargo.', 2, 'Eligibility Engine auto-block'],
    ['prod_jl_powerbank', 'ret_johnlewis', 'JL-PB-100', 'Anker 10,000mAh Portable Lithium Power Bank', 'Anker', 'Standalone lithium-ion battery pack — prohibited on consolidated air cargo shipments.', 'Electronics', 'Power', '10,000mAh Black', '240g', '5012345600264', '/images/prod-treats-coffee.jpg', 'https://www.johnlewis.com/anker-10000mah-power-bank/p992817', 'John Lewis Direct', 'online', null, 24.99, 26.50, null, 'confirmed_available', 0.24, 0.32, null, 'manufacturer_gross', 0.95, '14x7x2', 'box', 'ambient', 'Lithium-ion polymer cell', 'prohibited', 'Standalone lithium batteries and power banks are prohibited by international air freight regulations.', 3, 'Eligibility Engine auto-block'],
  ];

  const insProd = db.prepare(`
    INSERT INTO products (
      id, retailer_id, retailer_product_id, name, brand, description, category, subcategory,
      variant, pack_size, gtin, image_url, source_url, procurement_retailer, procurement_method,
      physical_branch_hint, observed_retailer_price_gbp, quoted_price_gbp, promo_note,
      availability_status, net_weight_kg, estimated_gross_weight_kg, verified_gross_weight_kg,
      weight_source, weight_confidence, dimensions_cm, packaging_material, storage_requirements,
      ingredients, eligibility_status, eligibility_reason, procurement_lead_days, data_provenance, last_verified_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const p of products) insProd.run(...p, now);

  // Customers
  const customers = [
    [
      'cust_amara',
      'Amara Nwosu',
      'amara.nwosu@example.ng',
      '+234 803 412 8890',
      'Lagos Household',
      'NGN',
      JSON.stringify([
        { label: 'Home — Ikoyi', address: '14 Bourdillon Road, Flat 3B, Ikoyi, Lagos', zone: 'Ikoyi', recipient: 'Amara Nwosu', phone: '+234 803 412 8890' },
        { label: 'Office — Victoria Island', address: 'Plot 22 Adeola Odeku Street, Victoria Island, Lagos', zone: 'Victoria Island', recipient: 'Amara Nwosu', phone: '+234 803 412 8890' },
      ]),
      'Prefers WhatsApp updates and Bonne Maman jams; monthly Ocado + Waitrose shopper.',
      now,
    ],
    [
      'cust_tolu',
      'Toluwanimi Bankole',
      'tolu.bankole@example.co.uk',
      '+44 7700 900412',
      'Diaspora Gifter',
      'GBP',
      JSON.stringify([
        { label: 'Mum\'s House — Lekki Phase 1', address: '8 Admiralty Way, Lekki Phase 1, Lagos', zone: 'Lekki Phase 1', recipient: 'Mrs. F. Bankole', phone: '+234 809 221 4401' },
      ]),
      'London-based customer sending monthly pantry & baby hampers to family in Lekki.',
      now,
    ],
    [
      'cust_chidi',
      'Chidi Okonkwo',
      'chidi.okonkwo@example.ng',
      '+234 812 908 3311',
      'Lagos Household',
      'NGN',
      JSON.stringify([
        { label: 'Residence — Ikeja GRA', address: '31 Oduduwa Crescent, Ikeja GRA, Lagos', zone: 'Ikeja GRA', recipient: 'Chidi Okonkwo', phone: '+234 812 908 3311' },
      ]),
      'Regular Waitrose Duchy Organic & Ecover household buyer.',
      now,
    ],
  ];

  const insCust = db.prepare(`
    INSERT INTO customers (id, full_name, email, phone, segment, default_currency, saved_addresses_json, support_notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const c of customers) insCust.run(...c);

  // Saved Shopping List for Amara
  db.prepare(`
    INSERT INTO saved_lists (id, customer_id, name, items_json, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    'list_monthly_pantry',
    'cust_amara',
    'Monthly Lagos Family Pantry',
    JSON.stringify([
      { productId: 'prod_ms_shortbread', quantity: 2 },
      { productId: 'prod_yorkshire_240', quantity: 1 },
      { productId: 'prod_bonne_maman', quantity: 2 },
      { productId: 'prod_waitrose_penne', quantity: 3 },
      { productId: 'prod_waitrose_granola', quantity: 2 },
      { productId: 'prod_ecover_laundry', quantity: 1 },
    ]),
    now
  );

  // Seed initial Universal Basket for Amara (demonstrates multi-retailer + £50 threshold progress)
  const initialBasket = [
    ['bi_seed_1', 'cust_amara', 'prod_ms_shortbread', null, 'M&S All Butter Scottish Shortbread Fingers', 'M&S Food', 'M&S Food', 'Ocado', 'online', 'All Butter Tin · 360g', '/images/prod-shortbread-tea.jpg', 'https://www.ocado.com/products/m-s-all-butter-scottish-shortbread-fingers-510421011', 'search', 2, 5.00, 0.51, 'tin', 1, 'allowed', null, 'eligible', null, now],
    ['bi_seed_2', 'cust_amara', 'prod_yorkshire_240', null, 'Yorkshire Tea Proper Brew Teabags', 'Taylors of Harrogate', 'Ocado', 'Ocado', 'online', '240 Bags · 750g', '/images/prod-shortbread-tea.jpg', 'https://www.ocado.com/products/yorkshire-tea-240-teabags-12409011', 'snap_shop', 1, 7.50, 0.88, 'box', 1, 'allowed', null, 'eligible', 'Confirmed from Ocado trolley screenshot', now],
    ['bi_seed_3', 'cust_amara', 'prod_waitrose_oliveoil', null, 'Waitrose No.1 Single Estate Cretan Extra Virgin Olive Oil', 'Waitrose No.1', 'Waitrose & Partners', 'Waitrose Direct', 'online', '500ml Dark Glass', '/images/prod-pantry-jars.jpg', 'https://www.waitrose.com/ecom/products/waitrose-no1-cretan-extra-virgin-olive-oil/502841-71102-71103', 'link_import', 1, 10.50, 0.90, 'glass_bottle', 2, 'allowed', null, 'eligible', 'Imported via Waitrose URL', now],
    ['bi_seed_4', 'cust_amara', 'prod_manuka_honey', null, 'Rowse Raw Manuka Honey 100+ MGO', 'Rowse', 'Ocado', 'Ocado', 'online', '100+ MGO 250g', '/images/prod-pantry-jars.jpg', 'https://www.ocado.com/products/rowse-manuka-honey-100-mgo-402911011', 'concierge', 1, 14.50, 0.47, 'glass_jar', 1, 'allowed', null, 'eligible', 'Recommended by Personal Shopper', now],
    ['bi_seed_5', 'cust_amara', 'prod_harrods_tea', null, 'Harrods No.14 English Breakfast Loose Leaf Caddy', 'Harrods', 'Harrods Food Hall', 'Harrods Knightsbridge (In-Store)', 'physical', 'Heritage Tin 125g', '/images/prod-shortbread-tea.jpg', 'https://www.harrods.com/en-gb/shopping/harrods-no-14-english-breakfast-tea-caddy-125g', 'physical_request', 1, 16.50, 0.32, 'tin', 4, 'allowed', null, 'eligible', 'Knightsbridge in-store runner request', now],
  ];
  const insBi = db.prepare(`
    INSERT INTO basket_items (
      id, customer_id, product_id, request_id, title, brand, retailer_name, procurement_retailer,
      procurement_method, variant, image_url, source_url, discovery_method, quantity,
      quoted_unit_price_gbp, estimated_unit_gross_kg, packaging_material, procurement_lead_days,
      eligibility_status, eligibility_reason, item_state, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const bi of initialBasket) insBi.run(...bi);

  // Seed Historical + Active Orders so both Customer Tracking, Action Centre, and Admin CMS are richly alive immediately!
  const orders = [
    [
      'ord_pg_1041', 'PG-261041', 'cust_amara', 'Amara Nwosu', '+234 803 412 8890',
      '14 Bourdillon Road, Flat 3B, Ikoyi, Lagos', 'Ikoyi', 'Call security at main gate on arrival.',
      'ask_first', 'NGN', 'paystack_card', 'verified', 'action_required',
      2050.0, 96.50, 24.13, 4.85, 0.65, 5.50, 35.75, 0, 0, 156.38, 320579,
      89.20, 7.30, 3.99, 1.50, 4.50, 2.35, null, null, null,
      '2027-01-01', '5 – 7 Jan 2027', 'idem_seed_1041',
      'Waiting on customer approval for Waitrose Granola substitute.', now, now
    ],
    [
      'ord_pg_1042', 'PG-261042', 'cust_tolu', 'Mrs. F. Bankole', '+234 809 221 4401',
      '8 Admiralty Way, Lekki Phase 1, Lagos', 'Lekki Phase 1', 'Deliver before 5pm.',
      'ask_first', 'GBP', 'gbp_card', 'verified', 'awaiting_international_dispatch',
      2050.0, 118.00, 29.50, 5.40, 0.70, 6.10, 39.65, 0, 0, 187.15, 383658,
      111.40, 6.60, 4.00, 1.80, 5.00, 2.80, 6.20, 6.20, 37.20,
      '2027-01-01', '5 – 7 Jan 2027', 'idem_seed_1042',
      'Packed and verified at Park Royal hub. Assigned to Friday Lagos air shipment.', now, now
    ],
    [
      'ord_pg_1043', 'PG-261043', 'cust_chidi', 'Chidi Okonkwo', '+234 812 908 3311',
      '31 Oduduwa Crescent, Ikeja GRA, Lagos', 'Ikeja GRA', 'Leave with household manager if out.',
      'ask_first', 'NGN', 'bank_transfer', 'pending_verification', 'payment_confirmed',
      2050.0, 64.25, 16.06, 3.90, 0.55, 4.45, 28.93, 0, 0, 109.24, 223942,
      0, 0, 0, 1.50, 4.00, 0.75, null, null, null,
      '2027-01-06', '10 – 12 Jan 2027', 'idem_seed_1043',
      'NGN Bank transfer received via Providus DVA — awaiting finance verification.', now, now
    ],
    [
      'ord_pg_1039', 'PG-261039', 'cust_amara', 'Amara Nwosu', '+234 803 412 8890',
      '14 Bourdillon Road, Flat 3B, Ikoyi, Lagos', 'Ikoyi', 'Ring intercom 3B.',
      'ask_first', 'NGN', 'paystack_card', 'verified', 'delivered',
      2040.0, 104.00, 26.00, 5.10, 0.60, 5.70, 37.05, 0, 0, 167.05, 340782,
      98.40, 5.60, 3.99, 1.50, 4.50, 2.50, 5.65, 5.65, 33.90,
      '2026-12-18', '22 – 24 Dec 2026', 'idem_seed_1039',
      'Delivered smoothly to Ikoyi; POD signed.', now, now
    ],
  ];

  const insOrd = db.prepare(`
    INSERT INTO orders (
      id, order_number, customer_id, recipient_name, recipient_phone, delivery_address,
      lagos_zone, delivery_instructions, substitution_preference, payment_currency,
      payment_method, payment_status, order_status, exchange_rate_locked,
      product_subtotal_gbp, service_charge_gbp, estimated_weight_kg, packaging_allowance_kg,
      estimated_chargeable_kg, estimated_freight_gbp, other_charges_gbp, discount_gbp,
      total_gbp, total_ngn, actual_procurement_cost_gbp, procurement_savings_gbp,
      uk_delivery_cost_gbp, packaging_cost_gbp, labour_cost_gbp, payment_fee_gbp,
      actual_packed_weight_kg, actual_chargeable_kg, actual_freight_cost_gbp,
      estimated_dispatch_date, estimated_delivery_window, idempotency_key, internal_notes,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const o of orders) insOrd.run(...o);

  // Procurement batches & physical tasks
  db.prepare(`
    INSERT INTO procurement_batches (id, batch_code, retailer_name, operator_name, retailer_order_ref, delivery_slot, expected_arrival_date, expected_product_cost_gbp, actual_product_cost_gbp, retailer_delivery_fee_gbp, procurement_savings_gbp, receipt_note, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('batch_ocado_01', 'PO-OC-2601', 'Ocado', 'Amina Okafor', 'OC-8829140', 'Thu 09:00–10:00 (Park Royal)', '2026-12-31', 72.50, 67.80, 3.99, 4.70, 'Smart Pass promo saved £4.70 across 3 customer orders', 'ordered', now, now);

  db.prepare(`
    INSERT INTO procurement_batches (id, batch_code, retailer_name, operator_name, retailer_order_ref, delivery_slot, expected_arrival_date, expected_product_cost_gbp, actual_product_cost_gbp, retailer_delivery_fee_gbp, procurement_savings_gbp, receipt_note, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('batch_waitrose_01', 'PO-WR-2601', 'Waitrose Direct', 'Amina Okafor', 'WR-440192', 'Thu 13:00–14:00 (Park Royal)', '2026-12-31', 48.00, 45.40, 4.00, 2.60, 'MyWaitrose discount applied', 'received', now, now);

  db.prepare(`
    INSERT INTO physical_shopping_tasks (id, task_code, retailer_name, store_branch, location_area, assigned_shopper, expected_shopping_date, status, total_target_gbp, total_actual_gbp, receipt_ref, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('ptask_london_01', 'SHOP-W1-014', 'M&S Food & Harrods', 'Marble Arch & Knightsbridge', 'Central London W1 / SW1X', 'Tunde Adeyemi (London Runner)', '2026-12-31', 'in_progress', 37.25, 35.00, 'RCPT-W1-8891', 'Batching M&S Salted Caramel Biscuits + Harrods No.14 Tea Caddy in single Central London trip', now, now);

  // Order Items
  const orderItems = [
    ['oi_1041_1', 'ord_pg_1041', 'prod_ms_shortbread', 'M&S All Butter Scottish Shortbread Fingers', 'M&S Food', 'M&S Food', 'Ocado', 'online', 'search', 'All Butter Tin · 360g', '/images/prod-shortbread-tea.jpg', 'https://www.ocado.com/products/m-s-all-butter-scottish-shortbread-fingers-510421011', 3, 5.00, 4.75, 0.51, 0.51, 'tin', 'received_at_hub', 'batch_ocado_01', null, 3, 3, null],
    ['oi_1041_2', 'ord_pg_1041', 'prod_manuka_honey', 'Rowse Raw Manuka Honey 100+ MGO', 'Rowse', 'Ocado', 'Ocado', 'online', 'snap_shop', '100+ MGO 250g', '/images/prod-pantry-jars.jpg', 'https://www.ocado.com/products/rowse-manuka-honey-100-mgo-402911011', 2, 14.50, 13.50, 0.47, 0.47, 'glass_jar', 'received_at_hub', 'batch_ocado_01', null, 2, 2, null],
    ['oi_1041_3', 'ord_pg_1041', 'prod_waitrose_granola', 'Waitrose No.1 Crunchy Maple & Pecan Granola', 'Waitrose No.1', 'Waitrose & Partners', 'Waitrose Direct', 'online', 'search', 'Maple & Pecan 450g', '/images/prod-pasta-granola.jpg', 'https://www.waitrose.com/ecom/products/waitrose-no1-maple-pecan-granola/773412-104921-104922', 3, 4.50, null, 0.53, null, 'box', 'substitution_pending', 'batch_waitrose_01', null, 0, 0, 'Out of stock for Thursday slot; proposed Duchy Organic Honey & Nut Granola'],
    ['oi_1041_4', 'ord_pg_1041', 'prod_harrods_tea', 'Harrods No.14 English Breakfast Loose Leaf Caddy', 'Harrods', 'Harrods Food Hall', 'Harrods Knightsbridge (In-Store)', 'physical', 'physical_request', 'Heritage Tin 125g', '/images/prod-shortbread-tea.jpg', 'https://www.harrods.com/en-gb/shopping/harrods-no-14-english-breakfast-tea-caddy-125g', 2, 16.50, 15.00, 0.32, null, 'tin', 'purchased', null, 'ptask_london_01', 0, 0, 'Purchased in-store at Knightsbridge Food Hall'],
    ['oi_1041_5', 'ord_pg_1041', 'prod_ms_salted_caramel', 'M&S Collection Extremely Chocolaty Salted Caramel Biscuits', 'M&S Food', 'M&S Food', 'M&S Marble Arch (In-Store)', 'physical', 'concierge', 'Milk Chocolate 200g', '/images/prod-treats-coffee.jpg', 'https://www.marksandspencer.com/food/collection-salted-caramel-biscuits', 1, 4.25, 3.75, 0.31, null, 'box', 'awaiting_procurement', null, 'ptask_london_01', 0, 0, 'Assigned to Marble Arch physical shopper'],
    ['oi_1041_6', 'ord_pg_1041', 'prod_waitrose_penne', 'Waitrose Duchy Organic Wholewheat Penne', 'Waitrose Duchy Organic', 'Waitrose & Partners', 'Waitrose Direct', 'online', 'search', 'Wholewheat 500g', '/images/prod-pasta-granola.jpg', 'https://www.waitrose.com/ecom/products/waitrose-duchy-organic-wholewheat-penne/422890-59981-59982', 1, 1.75, 1.85, 0.55, 0.55, 'pouch', 'received_at_hub', 'batch_waitrose_01', null, 1, 1, null],

    ['oi_1042_1', 'ord_pg_1042', 'prod_jl_hamper', 'John Lewis Perfect Pantry British Gift Tote', 'John Lewis', 'John Lewis', 'John Lewis Direct', 'online', 'link_import', 'Classic Pantry Tote', '/images/hero-pantry.jpg', 'https://www.johnlewis.com/john-lewis-perfect-pantry-gift-bag/p11082914', 2, 35.00, 32.00, 1.85, 1.82, 'box', 'packed', 'batch_waitrose_01', null, 2, 2, null],
    ['oi_1042_2', 'ord_pg_1042', 'prod_waitrose_oliveoil', 'Waitrose No.1 Single Estate Cretan Extra Virgin Olive Oil', 'Waitrose No.1', 'Waitrose & Partners', 'Waitrose Direct', 'online', 'search', '500ml Dark Glass', '/images/prod-pantry-jars.jpg', 'https://www.waitrose.com/ecom/products/waitrose-no1-cretan-extra-virgin-olive-oil/502841-71102-71103', 2, 10.50, 9.50, 0.90, 0.91, 'glass_bottle', 'packed', 'batch_waitrose_01', null, 2, 2, null],
    ['oi_1042_3', 'ord_pg_1042', 'prod_yorkshire_240', 'Yorkshire Tea Proper Brew Teabags', 'Taylors of Harrogate', 'Ocado', 'Ocado', 'online', 'search', '240 Bags · 750g', '/images/prod-shortbread-tea.jpg', 'https://www.ocado.com/products/yorkshire-tea-240-teabags-12409011', 2, 7.50, 7.00, 0.88, 0.88, 'box', 'packed', 'batch_ocado_01', null, 2, 2, null],
    ['oi_1042_4', 'ord_pg_1042', 'prod_boots_aveeno', 'Aveeno Baby Daily Care Moisturising Lotion', 'Aveeno Baby', 'Boots UK', 'Boots Online', 'online', 'concierge', '300ml Pump', '/images/prod-household-baby.jpg', 'https://www.boots.com/aveeno-baby-daily-care-moisturising-lotion-300ml-10265512', 1, 12.00, 11.40, 0.41, 0.41, 'plastic_bottle', 'packed', 'batch_ocado_01', null, 1, 1, null],

    ['oi_1043_1', 'ord_pg_1043', 'prod_ecover_laundry', 'Ecover Bio Laundry Liquid Lavender & Eucalyptus', 'Ecover', 'Ocado', 'Ocado', 'online', 'search', 'Lavender 1.43L', '/images/prod-household-baby.jpg', 'https://www.ocado.com/products/ecover-bio-laundry-liquid-lavender-29841011', 3, 8.25, null, 1.60, null, 'plastic_bottle', 'awaiting_procurement', null, null, 0, 0, null],
    ['oi_1043_2', 'ord_pg_1043', 'prod_waitrose_penne', 'Waitrose Duchy Organic Wholewheat Penne', 'Waitrose Duchy Organic', 'Waitrose & Partners', 'Waitrose Direct', 'online', 'search', 'Wholewheat 500g', '/images/prod-pasta-granola.jpg', 'https://www.waitrose.com/ecom/products/waitrose-duchy-organic-wholewheat-penne/422890-59981-59982', 6, 2.00, null, 0.55, null, 'pouch', 'awaiting_procurement', null, null, 0, 0, null],
    ['oi_1043_3', 'ord_pg_1043', 'prod_bonne_maman', 'Bonne Maman Strawberry Conserve', 'Bonne Maman', 'Ocado', 'Ocado', 'online', 'search', 'Strawberry 370g', '/images/prod-pantry-jars.jpg', 'https://www.ocado.com/products/bonne-maman-strawberry-conserve-10881011', 4, 3.50, null, 0.63, null, 'glass_jar', 'awaiting_procurement', null, null, 0, 0, null],
    ['oi_1043_4', 'ord_pg_1043', 'prod_ms_gold_tea', 'M&S Fairtrade Gold Teabags', 'M&S Food', 'M&S Food', 'Ocado', 'online', 'search', '160 Teabags', '/images/prod-shortbread-tea.jpg', 'https://www.ocado.com/products/m-s-fairtrade-gold-teabags-510299011', 2, 5.50, null, 0.61, null, 'box', 'awaiting_procurement', null, null, 0, 0, null],
    ['oi_1043_5', 'ord_pg_1043', 'prod_ms_percy', 'M&S Percy Pig Fruit Gum Sweets', 'M&S Food', 'M&S Food', 'Ocado', 'online', 'search', 'Original 170g', '/images/prod-treats-coffee.jpg', 'https://www.ocado.com/products/m-s-percy-pig-sweets-510008011', 1, 2.50, null, 0.22, null, 'pouch', 'awaiting_procurement', null, null, 0, 0, null],
  ];

  const insOi = db.prepare(`
    INSERT INTO order_items (
      id, order_id, product_id, title, brand, retailer_name, procurement_retailer,
      procurement_method, discovery_method, variant, image_url, source_url, quantity,
      quoted_unit_price_gbp, actual_unit_cost_gbp, estimated_unit_gross_kg, verified_unit_gross_kg,
      packaging_material, item_status, procurement_batch_id, physical_task_id, received_qty, allocated_qty, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const oi of orderItems) insOi.run(...oi);

  // Customer Decision in Action Centre (for Amara on PG-261041)
  const deadline = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
  db.prepare(`
    INSERT INTO customer_decisions (
      id, customer_id, order_id, order_item_id, request_id, decision_type, title, summary,
      original_item_json, proposed_item_json, price_diff_gbp, weight_diff_kg, delivery_impact,
      status, deadline_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'dec_sub_1041',
    'cust_amara',
    'ord_pg_1041',
    'oi_1041_3',
    null,
    'substitution',
    'Substitution Request — Waitrose Maple & Pecan Granola',
    'Waitrose No.1 Maple & Pecan Granola (450g) is temporarily out of stock for this week\'s Park Royal slot. We found Waitrose Duchy Organic Honey & Pecan Granola (500g) available immediately at £0.30 more per pack (absorbed by Premier Groceries — £0 extra to pay).',
    JSON.stringify({ title: 'Waitrose No.1 Crunchy Maple & Pecan Granola', variant: '450g · Qty 3', priceGbp: 13.50, imageUrl: '/images/prod-pasta-granola.jpg' }),
    JSON.stringify({ title: 'Waitrose Duchy Organic Honey & Pecan Granola', variant: '500g · Qty 3', priceGbp: 13.50, retailPriceGbp: 14.40, absorbedGbp: 0.90, imageUrl: '/images/prod-pasta-granola.jpg' }),
    0.00,
    0.15,
    'No delay — still makes Friday UK-to-Lagos dispatch',
    'pending',
    deadline,
    now
  );

  // Manual Quotation Queue Items (for Admin CMS Requests tab)
  const requests = [
    ['req_seed_01', 'cust_amara', 'unsupported_link', 'https://www.fortnumandmason.com/royal-blend-tea-250g-caddy', '/images/prod-shortbread-tea.jpg', 'Fortnum & Mason Royal Blend Tea 250g Caddy', 'Fortnum & Mason', 'Fortnum & Mason', '181 Piccadilly, London W1A', '250g Loose Leaf Caddy', 1, 25.00, 'Can your London shopper pick this up from Piccadilly if online shipping takes too long?', 'pending_review', null, null, 'requires_review', 'physical', 3, null, now, now],
    ['req_seed_02', 'cust_chidi', 'eligibility_review', 'https://www.boots.com/vitabiotics-wellkid-immune-chewable-10221094', '/images/prod-household-baby.jpg', 'Vitabiotics Wellkid Immune Chewable Vitamins (30 Pack)', 'Vitabiotics', 'Boots UK', null, '30 Chewable Tablets', 2, 22.00, 'Checking if children\'s vitamins clear Lagos customs cleanly.', 'pending_review', 9.95, 0.14, 'requires_review', 'online', 3, 'Verify NAFDAC personal-use allowance (max 2 packs)', now, now],
    ['req_seed_03', 'cust_tolu', 'snap_shop_unresolved', 'Handwritten list item: "Bettys Yorkshire Fat Rascal Scones / Tea Loaf"', '/images/snap-shelf.jpg', 'Bettys Yorkshire Tea Loaf (Ambient)', 'Bettys of Harrogate', 'Bettys Online', null, '500g Loaf', 2, 18.00, 'Uploaded from handwritten family list — confirm shelf life is suitable for air freight.', 'pending_review', null, null, 'requires_review', 'online', 4, null, now, now],
  ];

  const insReq = db.prepare(`
    INSERT INTO product_requests (
      id, customer_id, request_type, source_input, image_url, title, brand, preferred_retailer,
      physical_branch, variant, quantity, max_budget_gbp, notes, status, quoted_unit_price_gbp,
      estimated_gross_kg, eligibility_status, procurement_method, procurement_lead_days, admin_notes,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const r of requests) insReq.run(...r);

  // Payments
  const payments = [
    ['pay_1041', 'ord_pg_1041', 'cust_amara', 'PSK-PG-261041-A1', 'paystack_card', 'NGN', 320579, 320579, null, null, 'verified', 'Paystack webhook verified (charge.success)', now, now],
    ['pay_1042', 'ord_pg_1042', 'cust_tolu', 'GBP-PG-261042-B2', 'gbp_card', 'GBP', 187.15, 187.15, null, null, 'verified', 'UK Stripe/GBP card settlement confirmed', now, now],
    ['pay_1043', 'ord_pg_1043', 'cust_chidi', 'DVA-PG-261043-C3', 'bank_transfer', 'NGN', 223942, 223942, '9940182741', 'Providus Bank (Premier Groceries DVA)', 'pending_verification', 'NIP transfer alert received — awaiting finance sign-off', null, now],
    ['pay_1039', 'ord_pg_1039', 'cust_amara', 'PSK-PG-261039-D4', 'paystack_card', 'NGN', 340782, 340782, null, null, 'verified', 'Settled', now, now],
  ];
  const insPay = db.prepare(`
    INSERT INTO payments (id, order_id, customer_id, reference, method, currency, expected_amount, received_amount, virtual_account_number, virtual_bank_name, status, reconciliation_note, verified_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const p of payments) insPay.run(...p);

  // International Shipments & Packages & Lagos Deliveries
  db.prepare(`
    INSERT INTO international_shipments (id, shipment_ref, freight_partner, planned_dispatch_date, actual_dispatch_date, total_actual_weight_kg, total_chargeable_weight_kg, actual_freight_cost_gbp, tracking_ref, customs_status, status, estimated_arrival_date, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('ship_fri_01', 'AIR-LOS-2027-01', 'AeroBridge UK–Lagos Air Cargo', '2027-01-01', null, 6.20, 6.20, 37.20, 'AB-LHR-LOS-88241', 'manifest_ready', 'building', '2027-01-05', now);

  db.prepare(`
    INSERT INTO international_shipments (id, shipment_ref, freight_partner, planned_dispatch_date, actual_dispatch_date, total_actual_weight_kg, total_chargeable_weight_kg, actual_freight_cost_gbp, tracking_ref, customs_status, status, estimated_arrival_date, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('ship_prev_01', 'AIR-LOS-2026-51', 'AeroBridge UK–Lagos Air Cargo', '2026-12-18', '2026-12-18', 5.65, 5.65, 33.90, 'AB-LHR-LOS-77412', 'cleared', 'arrived_nigeria', '2026-12-22', now);

  db.prepare(`
    INSERT INTO packages (id, package_code, order_id, shipment_id, eligibility_reverified, actual_weight_kg, length_cm, width_cm, height_cm, volumetric_weight_kg, chargeable_weight_kg, weight_variance_kg, freight_variance_gbp, within_tolerance, status, packed_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('pkg_1042', 'PKG-261042-01', 'ord_pg_1042', 'ship_fri_01', 1, 6.20, 42, 32, 22, 5.91, 6.20, 0.10, 0.65, 1, 'assigned_to_shipment', 'David Mensah', now);

  db.prepare(`
    INSERT INTO packages (id, package_code, order_id, shipment_id, eligibility_reverified, actual_weight_kg, length_cm, width_cm, height_cm, volumetric_weight_kg, chargeable_weight_kg, weight_variance_kg, freight_variance_gbp, within_tolerance, status, packed_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('pkg_1039', 'PKG-261039-01', 'ord_pg_1039', 'ship_prev_01', 1, 5.65, 40, 30, 22, 5.28, 5.65, -0.05, -0.33, 1, 'delivered', 'David Mensah', now);

  db.prepare(`
    INSERT INTO lagos_deliveries (id, order_id, package_id, lagos_zone, recipient_name, recipient_phone, address, delivery_partner, local_tracking_ref, delivery_fee_ngn, status, attempts, proof_of_delivery, notes, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('del_1039', 'ord_pg_1039', 'pkg_1039', 'Ikoyi', 'Amara Nwosu', '+234 803 412 8890', '14 Bourdillon Road, Flat 3B, Ikoyi, Lagos', 'Premier Lagos Fleet', 'LOS-261039-IKY', 6500, 'delivered', 1, 'Signed by A. Nwosu · 23 Dec 2026 14:18 WAT', 'Zero glass breakage; customer rated 5/5', now);

  db.prepare(`
    INSERT INTO lagos_deliveries (id, order_id, package_id, lagos_zone, recipient_name, recipient_phone, address, delivery_partner, local_tracking_ref, delivery_fee_ngn, status, attempts, proof_of_delivery, notes, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('del_1042', 'ord_pg_1042', 'pkg_1042', 'Lekki Phase 1', 'Mrs. F. Bankole', '+234 809 221 4401', '8 Admiralty Way, Lekki Phase 1, Lagos', 'Premier Lagos Fleet', 'LOS-261042-LKK', 6500, 'scheduled', 0, null, 'Scheduled upon Friday flight clearance', now);

  // Seed Conversational Commerce thread for Amara
  db.prepare(`
    INSERT INTO conversations (id, customer_id, title, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `).run('conv_amara_main', 'cust_amara', 'Your UK Personal Shopper', now, now);

  db.prepare(`
    INSERT INTO conversation_messages (id, conversation_id, role, content, attachments_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    'msg_welcome_1',
    'conv_amara_main',
    'assistant',
    'Welcome back, Amara! I\'m your UK personal shopper. Tell me what you\'d like from M&S Food, Ocado, Waitrose, Boots, or any London store — paste links, drop a shopping list, ask for a curated £60+ Lagos pantry box, or check if an item is eligible for air freight.',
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

  // Initial Audit Log
  db.prepare(`
    INSERT INTO audit_logs (id, actor, role, action, entity_type, entity_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'aud_init_1',
    'Amina Okafor',
    'procurement_operator',
    'procurement_batch_created',
    'procurement_batch',
    'batch_ocado_01',
    'Consolidated Ocado batch PO-OC-2601 created across 2 customer orders; retained £4.70 Smart Pass procurement saving.',
    now
  );
}

initSchema();
seedIfEmpty();
