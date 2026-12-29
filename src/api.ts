import type { Currency } from './types';

export async function api<T = any>(path: string, options?: RequestInit): Promise<T> {
  const isFormData = options?.body instanceof FormData;
  const res = await fetch(path, {
    ...options,
    headers: isFormData
      ? options?.headers
      : {
          'Content-Type': 'application/json',
          ...(options?.headers || {}),
        },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function formatGbp(amount: number): string {
  return `£${Number(amount || 0).toLocaleString('en-GB', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatNgn(amount: number): string {
  return `₦${Math.round(Number(amount || 0)).toLocaleString('en-NG')}`;
}

export function formatMoney(amountGbp: number, fxRate: number, currency: Currency): string {
  if (currency === 'GBP') return formatGbp(amountGbp);
  return formatNgn(amountGbp * fxRate);
}

export function formatSecondaryMoney(amountGbp: number, fxRate: number, currency: Currency): string {
  if (currency === 'GBP') return formatNgn(amountGbp * fxRate);
  return formatGbp(amountGbp);
}

export const ORDER_STAGE_FLOW = [
  { key: 'payment_confirmed', label: 'Payment confirmed' },
  { key: 'shopping_in_progress', label: 'Shopping in progress' },
  { key: 'purchased_from_retailers', label: 'Purchased from retailers' },
  { key: 'arriving_at_uk_hub', label: 'Arriving at UK hub' },
  { key: 'received_at_uk_hub', label: 'Received at UK hub' },
  { key: 'preparing_shipment', label: 'Preparing shipment' },
  { key: 'awaiting_international_dispatch', label: 'Awaiting dispatch' },
  { key: 'on_the_way_to_nigeria', label: 'On the way to Nigeria' },
  { key: 'arrived_in_nigeria', label: 'Arrived in Nigeria' },
  { key: 'out_for_delivery', label: 'Out for delivery' },
  { key: 'delivered', label: 'Delivered' },
] as const;

export function formatStatusLabel(status: string): string {
  return (status || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
