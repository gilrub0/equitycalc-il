import type { AppState, SalaryProfile, TaxConfig } from './types';

export const DEFAULT_TAX_CONFIG_2026: TaxConfig = {
  taxYear: 2026,
  // Official 2026 widened annual brackets (Section 121) — excl. 3% Mas Yesef surtax
  bracketsAnnual: [
    { upTo: 84_120, rate: 0.10 },
    { upTo: 120_720, rate: 0.14 },
    { upTo: 228_000, rate: 0.20 },
    { upTo: 301_200, rate: 0.31 },
    { upTo: 560_280, rate: 0.35 },
    { upTo: null, rate: 0.47 },
  ],
  creditPointValueAnnual: 2_904, // 242 ILS/month
  bituachLeumi: {
    lowerThresholdMonthly: 7_703,
    lowerRate: 0.0427, // 1.04% NI + 3.23% Health
    ceilingMonthly: 51_910,
    upperRate: 0.1217, // 7.00% NI + 5.17% Health
  },
  capitalGainsRate: 0.25,
  masYesef: {
    thresholdAnnual: 721_560,
    baseRate: 0.03,
    extraCapitalRate: 0.02, // additional 2% (5% total) on capital income > threshold
  },
  section102HoldingMonths: 24,
};

export const DEFAULT_SALARY_PROFILE: SalaryProfile = {
  monthlyGrossSalaryILS: 35_000,
  creditPoints: 2.25,
  annualBonusILS: 0,
  otherAnnualCapitalGainsILS: 0,
};

export const FALLBACK_USD_ILS_RATE = 3.65;
export const DEFAULT_WITHDRAWAL_FEE_USD = 25;

export function createEmptyState(): AppState {
  return {
    version: 1,
    language: 'en',
    currency: 'ILS',
    theme: 'system',
    defaultWithdrawalFeeUSD: DEFAULT_WITHDRAWAL_FEE_USD,
    salary: { ...DEFAULT_SALARY_PROFILE },
    taxConfig: structuredClone(DEFAULT_TAX_CONFIG_2026),
    fx: {
      liveRate: null,
      lastFetchedISO: null,
      fetchStatus: 'idle',
      overrideEnabled: false,
      overrideRate: FALLBACK_USD_ILS_RATE,
    },
    rsuGrants: [],
    esppLots: [],
    lastSavedISO: null,
  };
}

export function createSampleState(): AppState {
  const today = new Date();
  const monthsAgo = (m: number) => {
    const d = new Date(today.getFullYear(), today.getMonth() - m, 15);
    return d.toISOString().slice(0, 10);
  };
  const monthsAhead = (m: number) => {
    const d = new Date(today.getFullYear(), today.getMonth() + m, 15);
    return d.toISOString().slice(0, 10);
  };

  return {
    version: 1,
    language: 'en',
    currency: 'ILS',
    theme: 'system',
    defaultWithdrawalFeeUSD: DEFAULT_WITHDRAWAL_FEE_USD,
    salary: { ...DEFAULT_SALARY_PROFILE },
    taxConfig: structuredClone(DEFAULT_TAX_CONFIG_2026),
    fx: {
      liveRate: null,
      lastFetchedISO: null,
      fetchStatus: 'idle',
      overrideEnabled: false,
      overrideRate: FALLBACK_USD_ILS_RATE,
    },
    rsuGrants: [
      {
        id: 'rsu-sample-meta',
        ticker: 'META',
        companyName: 'Meta Platforms, Inc.',
        grantDate: monthsAgo(64),
        trusteeDepositDate: monthsAgo(64),
        companyType: 'public',
        track: '102_capital_gains',
        totalShares: 120,
        vestedShares: 120,
        grant30DayAvgUSD: 280.0,
        currentPriceUSD: 590.0,
        notes: 'Earlier META grant (fully vested, 102 eligible)',
      },
      {
        id: 'rsu-sample-0',
        ticker: 'MSFT',
        companyName: 'Microsoft Corp.',
        grantDate: monthsAgo(40),
        trusteeDepositDate: monthsAgo(40),
        companyType: 'public',
        track: '102_capital_gains',
        totalShares: 240,
        vestedShares: 195,
        grant30DayAvgUSD: 332.0,
        currentPriceUSD: 430.5,
        nextVestDate: monthsAhead(2),
        notes: 'Earlier company grant (102 eligible)',
      },
      {
        id: 'rsu-sample-1',
        ticker: 'GOOGL',
        companyName: 'Alphabet Inc.',
        grantDate: monthsAgo(30),
        trusteeDepositDate: monthsAgo(30),
        companyType: 'public',
        track: '102_capital_gains',
        totalShares: 400,
        vestedShares: 250,
        grant30DayAvgUSD: 142.5,
        currentPriceUSD: 196.4,
        nextVestDate: monthsAhead(2),
        notes: 'Initial hire grant (102 eligible)',
      },
      {
        id: 'rsu-sample-2',
        ticker: 'GOOGL',
        companyName: 'Alphabet Inc.',
        grantDate: monthsAgo(16),
        trusteeDepositDate: monthsAgo(16),
        companyType: 'public',
        track: '102_capital_gains',
        totalShares: 300,
        vestedShares: 100,
        grant30DayAvgUSD: 168.0,
        currentPriceUSD: 196.4,
        nextVestDate: monthsAhead(1),
        notes: 'Annual refresh — 8 months left to 102 unlock',
      },
    ],
    esppLots: [
      {
        id: 'espp-sample-0',
        ticker: 'MSFT',
        offeringStartDate: monthsAgo(38),
        purchaseDate: monthsAgo(32),
        offeringMonths: 6,
        monthlySalarySnapshotILS: 32_000,
        contributionPct: 10,
        discountRate: 0.15,
        hasLookback: false,
        offeringStartFMVUSD: 0,
        purchaseDateFMVUSD: 372.0,
        currentPriceUSD: 430.5,
        fxAtPurchase: 0,
        sharesPurchased: 16,
        purchasePriceUSD: 316.2,
        actualCostILS: 18_466.08,
        refundILS: 0,
        benefitTaxPaid: true,
        notes: 'Earlier MSFT offering period (benefit tax deducted)',
      },
      {
        id: 'espp-sample-1',
        ticker: 'GOOGL',
        offeringStartDate: monthsAgo(8),
        purchaseDate: monthsAgo(2),
        offeringMonths: 6,
        monthlySalarySnapshotILS: 35_000,
        contributionPct: 10,
        discountRate: 0.15,
        hasLookback: true,
        offeringStartFMVUSD: 165.0,
        purchaseDateFMVUSD: 184.0,
        currentPriceUSD: 196.4,
        fxAtPurchase: 0,
        sharesPurchased: 41,
        purchasePriceUSD: 140.25,
        actualCostILS: 20_988.41,
        refundILS: 11.59,
        notes: 'H2 offering period (lookback applied)',
      },
    ],
    lastSavedISO: null,
  };
}
