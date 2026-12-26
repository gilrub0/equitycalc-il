import {
  createEmptyState,
  DEFAULT_STOCK_PROXY_URL,
  DEFAULT_TAX_CONFIG_2026,
  FALLBACK_USD_ILS_RATE,
} from '../engine/taxConstants';
import type { AppState } from '../engine/types';

export const STORAGE_KEY = 'equitycalc_il_v2';
const LEGACY_STORAGE_KEY = 'equitycalc_il_v1';
const SAMPLE_IDS = new Set(['rsu-sample-1', 'rsu-sample-2', 'espp-sample-1']);

export function loadAppState(): AppState {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    let isLegacy = false;
    if (!raw) {
      raw = localStorage.getItem(LEGACY_STORAGE_KEY);
      isLegacy = Boolean(raw);
    }
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (!parsed || typeof parsed !== 'object') return createEmptyState();

    const fallback = createEmptyState();
    const rawRsu = Array.isArray(parsed.rsuGrants) ? parsed.rsuGrants : [];
    const rawEspp = Array.isArray(parsed.esppLots) ? parsed.esppLots : [];
    return {
      version: 1,
      language: parsed.language === 'he' ? 'he' : 'en',
      currency: parsed.currency === 'USD' ? 'USD' : 'ILS',
      theme:
        parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
          ? parsed.theme
          : 'system',
      defaultWithdrawalFeeUSD:
        typeof parsed.defaultWithdrawalFeeUSD === 'number' ? parsed.defaultWithdrawalFeeUSD : 25,
      stockProxyUrl:
        typeof parsed.stockProxyUrl === 'string' && parsed.stockProxyUrl.trim().length > 0
          ? parsed.stockProxyUrl.trim()
          : DEFAULT_STOCK_PROXY_URL,
      salary: {
        monthlyGrossSalaryILS:
          typeof parsed.salary?.monthlyGrossSalaryILS === 'number'
            ? parsed.salary.monthlyGrossSalaryILS
            : fallback.salary.monthlyGrossSalaryILS,
        creditPoints:
          typeof parsed.salary?.creditPoints === 'number'
            ? parsed.salary.creditPoints
            : fallback.salary.creditPoints,
        annualBonusILS:
          typeof parsed.salary?.annualBonusILS === 'number' ? parsed.salary.annualBonusILS : 0,
        raiseEffectiveMonth:
          typeof parsed.salary?.raiseEffectiveMonth === 'number'
            ? parsed.salary.raiseEffectiveMonth
            : undefined,
        raiseNewMonthlyGrossILS:
          typeof parsed.salary?.raiseNewMonthlyGrossILS === 'number'
            ? parsed.salary.raiseNewMonthlyGrossILS
            : undefined,
        otherAnnualCapitalGainsILS:
          typeof parsed.salary?.otherAnnualCapitalGainsILS === 'number'
            ? parsed.salary.otherAnnualCapitalGainsILS
            : 0,
      },
      taxConfig: parsed.taxConfig?.bracketsAnnual?.length
        ? parsed.taxConfig
        : structuredClone(DEFAULT_TAX_CONFIG_2026),
      fx: {
        liveRate: typeof parsed.fx?.liveRate === 'number' ? parsed.fx.liveRate : null,
        lastFetchedISO: typeof parsed.fx?.lastFetchedISO === 'string' ? parsed.fx.lastFetchedISO : null,
        fetchStatus: 'idle',
        overrideEnabled: Boolean(parsed.fx?.overrideEnabled),
        overrideRate:
          typeof parsed.fx?.overrideRate === 'number' && parsed.fx.overrideRate > 0
            ? parsed.fx.overrideRate
            : FALLBACK_USD_ILS_RATE,
      },
      rsuGrants: isLegacy ? rawRsu.filter((g) => !SAMPLE_IDS.has(g.id)) : rawRsu,
      esppLots: isLegacy ? rawEspp.filter((l) => !SAMPLE_IDS.has(l.id)) : rawEspp,
      lastSavedISO: typeof parsed.lastSavedISO === 'string' ? parsed.lastSavedISO : null,
    };
  } catch {
    return createEmptyState();
  }
}

export function saveAppState(state: AppState): string {
  const iso = new Date().toISOString();
  const payload: AppState = { ...state, lastSavedISO: iso };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn('Failed to persist state to localStorage:', err);
  }
  return iso;
}

export function getStorageSizeBytes(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? '';
    return new Blob([raw]).size;
  } catch {
    return 0;
  }
}

export function downloadJsonBackup(state: AppState): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `equitycalc-il-backup-${dateStr}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadGrantsCsv(state: AppState): void {
  const header = [
    'Type',
    'Ticker',
    'Grant/Purchase Date',
    'Company Type',
    'Track',
    'Shares',
    'Base/30dAvg USD',
    'Current Price USD',
  ];
  const rsuRows = state.rsuGrants.map((g) => [
    'RSU',
    g.ticker,
    g.grantDate,
    g.companyType,
    g.track,
    String(g.vestedShares),
    String(g.grant30DayAvgUSD),
    String(g.currentPriceUSD),
  ]);
  const esppRows = state.esppLots.map((l) => [
    'ESPP',
    l.ticker,
    l.purchaseDate,
    'public',
    'espp_discount',
    String(l.sharesPurchased),
    String(l.purchasePriceUSD),
    String(l.currentPriceUSD),
  ]);
  const csv = [header, ...rsuRows, ...esppRows].map((row) => row.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `equitycalc-il-portfolio-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
