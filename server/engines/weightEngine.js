/**
 * Weight Estimation & Reconciliation Engine (PRD §11)
 * Hierarchy:
 * 1. verified_pg_gross (physically measured at Park Royal UK hub)
 * 2. manufacturer_gross
 * 3. retailer_gross
 * 4. net_adjusted
 * 5. category_estimate
 * 6. ai_estimate
 * 7. manual
 */

const PACKAGING_ALLOWANCE = {
  glass_jar: { extraFixedKg: 0.14, pctMultiplier: 0.12, label: 'Glass Jar Protective Honeycomb Wrap' },
  glass_bottle: { extraFixedKg: 0.18, pctMultiplier: 0.14, label: 'Reinforced Bottle Air-Column Sleeve' },
  tin: { extraFixedKg: 0.04, pctMultiplier: 0.04, label: 'Tin Cushioning' },
  box: { extraFixedKg: 0.03, pctMultiplier: 0.03, label: 'Standard Box Padding' },
  pouch: { extraFixedKg: 0.02, pctMultiplier: 0.02, label: 'Light Bag Liner' },
  plastic_bottle: { extraFixedKg: 0.06, pctMultiplier: 0.05, label: 'Leak-Proof Double Seal' },
};

export function getEffectiveUnitGrossKg(product) {
  if (product.verified_gross_weight_kg && product.verified_gross_weight_kg > 0) {
    return {
      grossKg: Number(product.verified_gross_weight_kg),
      source: 'verified_pg_gross',
      confidence: 0.99,
      isVerified: true,
    };
  }
  return {
    grossKg: Number(product.estimated_gross_weight_kg || Math.max(0.25, (product.net_weight_kg || 0.3) * 1.15)),
    source: product.weight_source || 'category_estimate',
    confidence: Number(product.weight_confidence || 0.85),
    isVerified: false,
  };
}

export function estimateShipmentWeights(items, settings) {
  let productsGrossKg = 0;
  let protectiveAllowanceKg = 0;

  for (const item of items) {
    const qty = Number(item.quantity || 1);
    const unitGross = Number(item.estimated_unit_gross_kg || 0.5);
    const lineGross = unitGross * qty;
    productsGrossKg += lineGross;

    const rule = PACKAGING_ALLOWANCE[item.packaging_material] || PACKAGING_ALLOWANCE.box;
    protectiveAllowanceKg += (rule.extraFixedKg + unitGross * rule.pctMultiplier) * qty;
  }

  const outerCartonKg = items.length > 0 ? Number(settings.outer_carton_allowance_kg || 0.35) : 0;
  const totalPackagingAllowanceKg = Number((protectiveAllowanceKg + outerCartonKg).toFixed(2));
  const rawShipmentKg = productsGrossKg + totalPackagingAllowanceKg;

  const step = Number(settings.weight_rounding_step_kg || 0.1);
  const roundedChargeableKg =
    rawShipmentKg > 0 ? Number((Math.ceil(rawShipmentKg / step) * step).toFixed(2)) : 0;

  return {
    productsGrossKg: Number(productsGrossKg.toFixed(2)),
    protectiveAllowanceKg: Number(protectiveAllowanceKg.toFixed(2)),
    outerCartonKg: Number(outerCartonKg.toFixed(2)),
    packagingAllowanceKg: totalPackagingAllowanceKg,
    estimatedChargeableKg: roundedChargeableKg,
  };
}

export function computeVolumetricAndChargeable({ actualWeightKg, lengthCm, widthCm, heightCm, volumetricDivisor = 5000 }) {
  const volumetricWeightKg = Number(((lengthCm * widthCm * heightCm) / volumetricDivisor).toFixed(2));
  const chargeableWeightKg = Number(Math.max(actualWeightKg, volumetricWeightKg).toFixed(2));
  return {
    volumetricWeightKg,
    chargeableWeightKg,
    billedBy: volumetricWeightKg > actualWeightKg ? 'volumetric' : 'actual',
  };
}
