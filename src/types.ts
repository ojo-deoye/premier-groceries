export type Currency = 'NGN' | 'GBP';

export interface LagosZone {
  name: string;
  feeGbp: number;
  includedInBase: boolean;
  etaDays: number;
}

export interface CommercialSettings {
  id: number;
  business_name: string;
  uk_fulfilment_postcode: string;
  uk_fulfilment_city: string;
  min_order_gbp: number;
  service_charge_rate: number;
  base_freight_per_kg_gbp: number;
  freight_includes_customs: number;
  freight_includes_lagos_delivery: number;
  volumetric_divisor: number;
  weight_rounding_step_kg: number;
  outer_carton_allowance_kg: number;
  gbp_to_ngn_rate: number;
  exchange_spread_pct: number;
  quote_validity_minutes: number;
  price_absorption_limit_gbp: number;
  weight_absorption_limit_gbp: number;
  combined_absorption_limit_gbp: number;
  customer_approval_deadline_hours: number;
  dispatch_days: string[];
  transit_and_clearance_days: number;
  lagos_zones: LagosZone[];
  updated_at: string;
}

export interface SavedAddress {
  label: string;
  address: string;
  zone: string;
  recipient: string;
  phone: string;
}

export interface Customer {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  segment: string;
  default_currency: Currency;
  saved_addresses: SavedAddress[];
  support_notes?: string;
}

export interface Retailer {
  id: string;
  name: string;
  slug: string;
  domain: string;
  tier: 'featured' | 'extended' | 'physical';
  procurement_channel: string;
  procured_via: string;
  avg_uk_lead_days: number;
  typical_delivery_fee_gbp: number;
  accent_color: string;
  tagline: string;
}

export interface Product {
  id: string;
  retailer_id: string;
  retailer_name: string;
  retailer_slug: string;
  retailer_accent: string;
  retailer_product_id: string;
  name: string;
  brand: string;
  description: string;
  category: string;
  subcategory: string;
  variant: string;
  pack_size: string;
  gtin?: string;
  image_url: string;
  source_url: string;
  procurement_retailer: string;
  procurement_method: 'online' | 'physical';
  physical_branch_hint?: string | null;
  observed_retailer_price_gbp: number;
  quoted_price_gbp: number;
  promo_note?: string | null;
  availability_status: string;
  net_weight_kg: number;
  estimated_gross_weight_kg: number;
  verified_gross_weight_kg?: number | null;
  effective_gross_kg: number;
  weight_verified: boolean;
  weight_source: string;
  weight_confidence: number;
  dimensions_cm: string;
  packaging_material: string;
  storage_requirements: string;
  eligibility_status: 'allowed' | 'requires_review' | 'prohibited';
  eligibility_reason?: string | null;
  procurement_lead_days: number;
  data_provenance: string;
  last_verified_at: string;
}

export interface BasketItem {
  id: string;
  customer_id: string;
  product_id?: string | null;
  request_id?: string | null;
  title: string;
  brand?: string | null;
  retailer_name: string;
  procurement_retailer: string;
  procurement_method: 'online' | 'physical';
  variant?: string | null;
  image_url: string;
  source_url?: string | null;
  discovery_method: string;
  quantity: number;
  quoted_unit_price_gbp: number;
  estimated_unit_gross_kg: number;
  packaging_material: string;
  procurement_lead_days: number;
  eligibility_status: 'allowed' | 'requires_review' | 'prohibited';
  eligibility_reason?: string | null;
  item_state: 'eligible' | 'pending_quote' | 'prohibited';
  notes?: string | null;
}

export interface Quotation {
  eligibleCount: number;
  pendingCount: number;
  prohibitedCount: number;
  minOrderGbp: number;
  minOrderNgn: number;
  meetsMinimum: boolean;
  shortfallGbp: number;
  shortfallNgn: number;
  progressPct: number;
  productSubtotalGbp: number;
  productSubtotalNgn: number;
  serviceChargeRate: number;
  serviceChargeGbp: number;
  serviceChargeNgn: number;
  freightRatePerKgGbp: number;
  weights: {
    productsGrossKg: number;
    protectiveAllowanceKg: number;
    outerCartonKg: number;
    packagingAllowanceKg: number;
    estimatedChargeableKg: number;
  };
  estimatedFreightGbp: number;
  estimatedFreightNgn: number;
  otherChargesGbp: number;
  otherChargesNgn: number;
  totalGbp: number;
  totalNgn: number;
  effectiveFxRate: number;
  freightIncludesCustoms: boolean;
  freightIncludesLagosDelivery: boolean;
  quoteValidityMinutes: number;
  quoteExpiresAt: string;
  delivery: {
    maxUkLeadDays: number;
    hubReadyDate: string;
    dispatchDateIso: string;
    dispatchLabel: string;
    deliveryWindow: string;
    extendingItems: {
      id: string;
      title: string;
      retailerName: string;
      procurementMethod: string;
      leadDays: number;
    }[];
    zoneFeeGbp: number;
    zoneIncludedInBase: boolean;
  };
  retailerBreakdown: {
    retailerName: string;
    procurementRetailer: string;
    procurementMethod: string;
    itemCount: number;
    subtotalGbp: number;
  }[];
}

export interface BasketPayload {
  items: BasketItem[];
  quotation: Quotation;
}

export interface SavedList {
  id: string;
  customer_id: string;
  name: string;
  items: { productId: string; quantity: number }[];
  created_at: string;
}

export interface BootstrapData {
  settings: CommercialSettings;
  customer: Customer;
  customers: Customer[];
  retailers: Retailer[];
  categories: string[];
  basket: BasketPayload;
  pendingDecisionsCount: number;
  savedLists: SavedList[];
}

export interface ConciergeMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: {
    type?: string;
    products?: Product[];
    bundleTitle?: string;
    quickReplies?: string[];
    quote?: {
      subtotal: number;
      service: number;
      kg: number;
      freight: number;
      totalGbp: number;
      totalNgn: number;
      fx: number;
    };
    eligibility?: {
      status: string;
      reason: string;
      matchedRule?: string | null;
    };
    orders?: any[];
    pendingDecisions?: any[];
    linkSummary?: any;
    showPhysicalRequestCta?: boolean;
    suggestedTitle?: string;
  } | null;
  created_at: string;
}

export interface CustomerDecision {
  id: string;
  customer_id: string;
  order_id?: string | null;
  order_number?: string | null;
  order_item_id?: string | null;
  request_id?: string | null;
  decision_type: 'substitution' | 'manual_quotation' | 'weight_adjustment' | 'price_adjustment';
  title: string;
  summary: string;
  original_item?: any;
  proposed_item?: any;
  price_diff_gbp: number;
  weight_diff_kg: number;
  delivery_impact?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  customer_response_note?: string | null;
  deadline_at: string;
  created_at: string;
}
