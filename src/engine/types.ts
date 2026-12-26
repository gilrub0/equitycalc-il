export type Language = 'en' | 'he';
export type DisplayCurrency = 'ILS' | 'USD';
export type ThemeMode = 'system' | 'light' | 'dark';

export type RsuTrack = '102_capital_gains' | '102_ordinary' | 'non_102';
export type CompanyType = 'public' | 'private';

export type VestingScheduleId =
  | '4yr_1yr_cliff_quarterly'
  | '4yr_1yr_cliff_monthly'
  | '4yr_quarterly'
  | '4yr_monthly'
  | '4yr_annual'
  | '3yr_annual';

export interface TaxBracket {
  upTo: number | null; // null means Infinity
  rate: number; // e.g. 0.10
}

export interface TaxConfig {
  taxYear: number;
  bracketsAnnual: TaxBracket[];
  creditPointValueAnnual: number; // 2026: 2,904 ILS (242/mo)
  bituachLeumi: {
    lowerThresholdMonthly: number; // 2026: 7,703 ILS
    lowerRate: number; // 2026: 0.0427 (1.04% NI + 3.23% Health)
    ceilingMonthly: number; // 2026: 51,910 ILS
    upperRate: number; // 2026: 0.1217 (7.00% NI + 5.17% Health)
  };
  capitalGainsRate: number; // 0.25
  masYesef: {
    thresholdAnnual: number; // 2026: 721,560 ILS
    baseRate: number; // 0.03 on all taxable income above threshold
    extraCapitalRate: number; // 0.02 extra on capital income above threshold
  };
  section102HoldingMonths: number; // 24 months
}

export interface SalaryProfile {
  monthlyGrossSalaryILS: number;
  creditPoints: number; // default 2.25
  // Optional annual bonus and mid-year raise
  annualBonusILS: number;
  raiseEffectiveMonth?: number; // 1-12 (e.g., 7 = July)
  raiseNewMonthlyGrossILS?: number;
  // Advanced optional inputs
  otherAnnualCapitalGainsILS: number;
}

export interface RsuGrant {
  id: string;
  ticker: string;
  companyName: string;
  grantDate: string; // YYYY-MM-DD (used for Section 102 24-mo clock & 30-day avg)
  vestingStartDate?: string; // YYYY-MM-DD (optional — defaults to grantDate for vesting math)
  trusteeDepositDate: string; // YYYY-MM-DD (kept internally, defaults to grantDate)
  companyType: CompanyType; // default 'public'
  track: RsuTrack; // default '102_capital_gains'
  vestingSchedule?: VestingScheduleId; // default '4yr_1yr_cliff_quarterly'
  totalShares: number;
  vestedShares: number; // computed from vestingStartDate/grantDate + vestingSchedule + totalShares
  soldShares?: number; // optional already-sold shares (excluded from sellable value/tax)
  grant30DayAvgUSD: number; // 30-trading-day avg before grant (public companies)
  currentPriceUSD: number;
  nextVestDate?: string;
  notes?: string;
}

export interface EsppLot {
  id: string;
  ticker: string;
  offeringStartDate: string; // YYYY-MM-DD
  purchaseDate: string; // YYYY-MM-DD
  offeringMonths: number; // e.g. 6
  monthlySalarySnapshotILS: number;
  contributionPct: number; // e.g. 10
  discountRate: number; // e.g. 0.15
  hasLookback: boolean;
  offeringStartFMVUSD: number;
  purchaseDateFMVUSD: number;
  currentPriceUSD: number;
  fxAtPurchase: number;
  sharesPurchased: number; // whole shares only
  purchasePriceUSD: number;
  actualCostILS: number;
  refundILS: number;
  benefitTaxPaid?: boolean; // true if ordinary tax on employee benefit was already withheld via salary
  notes?: string;
}

export interface FxState {
  liveRate: number | null;
  lastFetchedISO: string | null;
  fetchStatus: 'idle' | 'loading' | 'ok' | 'error';
  overrideEnabled: boolean;
  overrideRate: number;
}

export interface TaxBreakdownResult {
  grossProceedsUSD: number;
  grossProceedsILS: number;
  ordinaryIncomeILS: number;
  capitalGainILS: number;
  capitalLossILS: number;
  incomeTaxOnOrdinaryILS: number;
  bituachLeumiILS: number;
  capitalGainsTaxILS: number;
  masYesefILS: number;
  withdrawalFeeILS: number;
  totalTaxILS: number;
  effectiveTaxRatePct: number;
  netTakeHomeILS: number;
  netTakeHomeUSD: number;
  is102Qualified: boolean;
  monthsHeld: number;
  monthsRemainingTo102: number;
}

export interface EsppCalculationResult {
  totalContributionILS: number;
  basePriceUSD: number;
  purchasePriceUSD: number;
  sharesPurchased: number; // floored whole shares
  actualCostILS: number;
  refundILS: number;
  grossSaleUSD: number;
  grossSaleILS: number;
  discountBenefitILS: number;
  capitalGainILS: number;
  capitalLossILS: number;
  incomeTaxOnDiscountILS: number;
  bituachLeumiILS: number;
  capitalGainsTaxILS: number;
  masYesefILS: number;
  withdrawalFeeILS: number;
  totalTaxILS: number;
  effectiveTaxRatePct: number;
  netProceedsILS: number;
  netProfitILS: number;
  netProfitUSD: number;
  roiPct: number;
  annualizedRoiPct: number;
}

export interface AppState {
  version: number;
  language: Language;
  currency: DisplayCurrency;
  theme?: ThemeMode;
  defaultWithdrawalFeeUSD: number;
  stockProxyUrl?: string;
  salary: SalaryProfile;
  taxConfig: TaxConfig;
  fx: FxState;
  rsuGrants: RsuGrant[];
  esppLots: EsppLot[];
  lastSavedISO: string | null;
}
