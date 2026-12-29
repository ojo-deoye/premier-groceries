import { db } from '../db.js';
import { estimateShipmentWeights } from './weightEngine.js';

export function getCommercialSettings() {
  const row = db.prepare('SELECT * FROM commercial_settings WHERE id = 1').get();
  return {
    ...row,
    dispatch_days: JSON.parse(row.dispatch_days_json || '["Wednesday","Friday"]'),
    lagos_zones: JSON.parse(row.lagos_zones_json || '[]'),
  };
}

const DAY_INDEX = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

function formatShortDate(date) {
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDayDate(date) {
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function calculateDeliverySchedule(eligibleItems, settings, lagosZoneName = 'Ikoyi') {
  const now = new Date();
  const maxLeadDays = eligibleItems.reduce(
    (max, item) => Math.max(max, Number(item.procurement_lead_days || 2)),
    1
  );

  // Earliest date all products arrive & are packed at Park Royal UK Hub (+1 day receiving/packing buffer)
  const readyAtHub = new Date(now);
  readyAtHub.setDate(readyAtHub.getDate() + maxLeadDays + 1);

  const dispatchDayNums = (settings.dispatch_days || ['Wednesday', 'Friday']).map((d) => DAY_INDEX[d] ?? 5);
  const dispatchDate = new Date(readyAtHub);
  for (let i = 0; i < 8; i++) {
    if (dispatchDayNums.includes(dispatchDate.getDay())) break;
    dispatchDate.setDate(dispatchDate.getDate() + 1);
  }

  const zones = settings.lagos_zones || [];
  const zoneObj = zones.find((z) => z.name === lagosZoneName) || zones[0] || { etaDays: 1, feeGbp: 0, includedInBase: true };

  const minDelivery = new Date(dispatchDate);
  minDelivery.setDate(minDelivery.getDate() + Number(settings.transit_and_clearance_days || 4));

  const maxDelivery = new Date(minDelivery);
  maxDelivery.setDate(maxDelivery.getDate() + Number(zoneObj.etaDays || 1) + 1);

  // Identify items extending the delivery window (lead days > 2 while faster items exist)
  const extendingItems = eligibleItems
    .filter((i) => Number(i.procurement_lead_days || 2) >= 3)
    .map((i) => ({
      id: i.id,
      title: i.title,
      retailerName: i.retailer_name,
      procurementMethod: i.procurement_method,
      leadDays: Number(i.procurement_lead_days),
    }));

  return {
    maxUkLeadDays: maxLeadDays,
    hubReadyDate: readyAtHub.toISOString().slice(0, 10),
    dispatchDateIso: dispatchDate.toISOString().slice(0, 10),
    dispatchLabel: formatDayDate(dispatchDate),
    deliveryWindow: `${formatShortDate(minDelivery)} – ${formatShortDate(maxDelivery)}`,
    extendingItems,
    zoneFeeGbp: zoneObj.includedInBase ? 0 : Number(zoneObj.feeGbp || 0),
    zoneIncludedInBase: Boolean(zoneObj.includedInBase),
  };
}

export function calculateQuotation(basketItems, lagosZoneName = 'Ikoyi') {
  const settings = getCommercialSettings();

  const eligibleItems = basketItems.filter(
    (i) => i.item_state === 'eligible' && i.eligibility_status === 'allowed'
  );
  const pendingItems = basketItems.filter(
    (i) => i.item_state === 'pending_quote' || i.eligibility_status === 'requires_review'
  );
  const prohibitedItems = basketItems.filter(
    (i) => i.item_state === 'prohibited' || i.eligibility_status === 'prohibited'
  );

  const productSubtotalGbp = Number(
    eligibleItems.reduce((sum, i) => sum + Number(i.quoted_unit_price_gbp) * Number(i.quantity), 0).toFixed(2)
  );

  const minOrderGbp = Number(settings.min_order_gbp || 50);
  const meetsMinimum = productSubtotalGbp >= minOrderGbp;
  const shortfallGbp = meetsMinimum ? 0 : Number((minOrderGbp - productSubtotalGbp).toFixed(2));

  const serviceChargeRate = Number(settings.service_charge_rate || 0.25);
  const serviceChargeGbp = Number((productSubtotalGbp * serviceChargeRate).toFixed(2));

  const weights = estimateShipmentWeights(eligibleItems, settings);
  const freightRateGbp = Number(settings.base_freight_per_kg_gbp || 6.5);
  const estimatedFreightGbp = Number((weights.estimatedChargeableKg * freightRateGbp).toFixed(2));

  const delivery = calculateDeliverySchedule(eligibleItems, settings, lagosZoneName);
  const otherChargesGbp = delivery.zoneFeeGbp;

  const totalGbp = Number((productSubtotalGbp + serviceChargeGbp + estimatedFreightGbp + otherChargesGbp).toFixed(2));

  const baseFx = Number(settings.gbp_to_ngn_rate || 2050);
  const spreadPct = Number(settings.exchange_spread_pct || 0);
  const effectiveFxRate = Number((baseFx * (1 + spreadPct / 100)).toFixed(2));

  const toNgn = (gbp) => Math.round(gbp * effectiveFxRate);

  const quoteExpiresAt = new Date(
    Date.now() + Number(settings.quote_validity_minutes || 30) * 60 * 1000
  ).toISOString();

  const retailerBreakdown = {};
  for (const item of eligibleItems) {
    const key = item.retailer_name;
    if (!retailerBreakdown[key]) {
      retailerBreakdown[key] = {
        retailerName: key,
        procurementRetailer: item.procurement_retailer,
        procurementMethod: item.procurement_method,
        itemCount: 0,
        subtotalGbp: 0,
      };
    }
    retailerBreakdown[key].itemCount += Number(item.quantity);
    retailerBreakdown[key].subtotalGbp = Number(
      (retailerBreakdown[key].subtotalGbp + Number(item.quoted_unit_price_gbp) * Number(item.quantity)).toFixed(2)
    );
  }

  return {
    eligibleCount: eligibleItems.reduce((s, i) => s + Number(i.quantity), 0),
    pendingCount: pendingItems.length,
    prohibitedCount: prohibitedItems.length,
    minOrderGbp,
    minOrderNgn: toNgn(minOrderGbp),
    meetsMinimum,
    shortfallGbp,
    shortfallNgn: toNgn(shortfallGbp),
    progressPct: Math.min(100, Math.round((productSubtotalGbp / minOrderGbp) * 100)),
    productSubtotalGbp,
    productSubtotalNgn: toNgn(productSubtotalGbp),
    serviceChargeRate,
    serviceChargeGbp,
    serviceChargeNgn: toNgn(serviceChargeGbp),
    freightRatePerKgGbp: freightRateGbp,
    weights,
    estimatedFreightGbp,
    estimatedFreightNgn: toNgn(estimatedFreightGbp),
    otherChargesGbp,
    otherChargesNgn: toNgn(otherChargesGbp),
    totalGbp,
    totalNgn: toNgn(totalGbp),
    effectiveFxRate,
    freightIncludesCustoms: Boolean(settings.freight_includes_customs),
    freightIncludesLagosDelivery: Boolean(settings.freight_includes_lagos_delivery),
    quoteValidityMinutes: Number(settings.quote_validity_minutes || 30),
    quoteExpiresAt,
    delivery,
    retailerBreakdown: Object.values(retailerBreakdown),
  };
}
