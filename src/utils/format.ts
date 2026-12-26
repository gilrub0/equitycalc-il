import type { DisplayCurrency, Language } from '../engine/types';

export function formatILS(amount: number, decimals = 0): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const num = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  }).format(Math.abs(safe));
  return `${sign}₪${num}`;
}

export function formatUSD(amount: number, decimals = 0): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  }).format(safe);
}

export function formatMoney(
  amountILS: number,
  currency: DisplayCurrency,
  fxRate: number,
  decimals = 0
): string {
  if (currency === 'USD') {
    return formatUSD(fxRate > 0 ? amountILS / fxRate : 0, decimals);
  }
  return formatILS(amountILS, decimals);
}

export function formatSecondaryMoney(
  amountILS: number,
  primaryCurrency: DisplayCurrency,
  fxRate: number
): string {
  if (primaryCurrency === 'USD') {
    return formatILS(amountILS, 0);
  }
  return formatUSD(fxRate > 0 ? amountILS / fxRate : 0, 0);
}

export function formatPct(val: number, decimals = 1): string {
  const safe = Number.isFinite(val) ? val : 0;
  return `${safe.toFixed(decimals)}%`;
}

export function formatDate(dateISO: string, lang: Language): string {
  if (!dateISO) return '—';
  const d = new Date(`${dateISO}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateISO;
  return d.toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
