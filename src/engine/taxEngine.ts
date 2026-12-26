import type {
  EsppCalculationResult,
  RsuGrant,
  SalaryProfile,
  TaxBreakdownResult,
  TaxConfig,
} from './types';
import { addMonthsISO } from './vesting';

/**
 * Returns the active USD -> ILS exchange rate.
 */
export function getActiveFxRate(
  overrideEnabled: boolean,
  overrideRate: number,
  liveRate: number | null,
  fallback = 3.65
): number {
  if (overrideEnabled && overrideRate > 0) return overrideRate;
  if (liveRate !== null && liveRate > 0) return liveRate;
  return overrideRate > 0 ? overrideRate : fallback;
}

/**
 * Exact completed months between two YYYY-MM-DD dates.
 */
export function diffMonths(startDateISO: string, endDateISO: string): number {
  const start = new Date(`${startDateISO}T00:00:00`);
  const end = new Date(`${endDateISO}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;

  let months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
  if (end.getDate() < start.getDate()) {
    months -= 1;
  }
  return Math.max(0, months);
}

/**
 * Returns the YYYY-MM-DD date when a grant completes its Section 102 holding period.
 */
export function getUnlockDateISO(depositDateISO: string, holdingMonths = 24): string {
  return addMonthsISO(depositDateISO, holdingMonths);
}

/**
 * Progressive Israeli income tax (Section 121) on an annual taxable income amount (before credit points & surtax).
 */
export function calculateAnnualIncomeTaxGross(annualIncomeILS: number, config: TaxConfig): number {
  if (annualIncomeILS <= 0) return 0;
  let tax = 0;
  let prev = 0;

  for (const bracket of config.bracketsAnnual) {
    const cap = bracket.upTo ?? Infinity;
    if (annualIncomeILS <= prev) break;
    const taxableSlice = Math.min(annualIncomeILS, cap) - prev;
    if (taxableSlice > 0) {
      tax += taxableSlice * bracket.rate;
    }
    prev = cap;
  }
  return tax;
}

/**
 * Net annual income tax after applying resident credit points (never below 0).
 */
export function calculateAnnualIncomeTaxNet(
  annualIncomeILS: number,
  creditPoints: number,
  config: TaxConfig
): number {
  const gross = calculateAnnualIncomeTaxGross(annualIncomeILS, config);
  const credits = Math.max(0, creditPoints) * config.creditPointValueAnnual;
  return Math.max(0, gross - credits);
}

/**
 * Computes annual ordinary base income (ILS), accounting for an optional mid-year raise and annual bonus.
 * Example: base = 30,000, raise to 35,000 starting July (month 7) -> 30,000*6 + 35,000*6 + bonus.
 */
export function getAnnualBaseIncomeILS(salary: SalaryProfile): number {
  const base = Math.max(0, salary.monthlyGrossSalaryILS || 0);
  const bonus = Math.max(0, salary.annualBonusILS || 0);
  const month = salary.raiseEffectiveMonth;
  const raised = salary.raiseNewMonthlyGrossILS;

  if (
    typeof month === 'number' &&
    month >= 1 &&
    month <= 12 &&
    typeof raised === 'number' &&
    raised > 0
  ) {
    const monthsBefore = month - 1;
    const monthsAfter = 13 - month;
    return base * monthsBefore + raised * monthsAfter + bonus;
  }

  return base * 12 + bonus;
}

/**
 * Returns the active monthly gross salary for a given month (1-12), accounting for an optional mid-year raise.
 */
export function getCurrentMonthlySalaryILS(
  salary: SalaryProfile,
  month1to12: number = new Date().getMonth() + 1
): number {
  const base = Math.max(0, salary.monthlyGrossSalaryILS || 0);
  const raiseMonth = salary.raiseEffectiveMonth;
  const raised = salary.raiseNewMonthlyGrossILS;

  if (
    typeof raiseMonth === 'number' &&
    raiseMonth >= 1 &&
    raiseMonth <= 12 &&
    typeof raised === 'number' &&
    raised > 0 &&
    month1to12 >= raiseMonth
  ) {
    return raised;
  }
  return base;
}

/**
 * Incremental income tax caused by adding ordinary equity income on top of annual base income.
 */
export function calculateIncrementalIncomeTax(
  salary: SalaryProfile,
  extraOrdinaryIncomeILS: number,
  config: TaxConfig
): number {
  if (extraOrdinaryIncomeILS <= 0) return 0;
  const baseAnnual = getAnnualBaseIncomeILS(salary);
  const taxBefore = calculateAnnualIncomeTaxNet(baseAnnual, salary.creditPoints, config);
  const taxAfter = calculateAnnualIncomeTaxNet(
    baseAnnual + extraOrdinaryIncomeILS,
    salary.creditPoints,
    config
  );
  return Math.max(0, taxAfter - taxBefore);
}

/**
 * Marginal tax bracket rate (Section 121 + 3% surtax if above threshold) for a given annual salary.
 */
export function getMarginalIncomeRate(annualIncomeILS: number, config: TaxConfig): number {
  let baseRate = config.bracketsAnnual[0]?.rate ?? 0.1;
  for (const b of config.bracketsAnnual) {
    baseRate = b.rate;
    if (b.upTo === null || annualIncomeILS <= b.upTo) break;
  }
  return annualIncomeILS > config.masYesef.thresholdAnnual
    ? baseRate + config.masYesef.baseRate
    : baseRate;
}

/**
 * Employee Bituach Leumi + Health Tax on a single month's gross insurable income.
 */
export function calculateMonthlyBituachLeumi(monthlyIncomeILS: number, config: TaxConfig): number {
  if (monthlyIncomeILS <= 0) return 0;
  const { lowerThresholdMonthly, lowerRate, ceilingMonthly, upperRate } = config.bituachLeumi;
  const capped = Math.min(monthlyIncomeILS, ceilingMonthly);
  const lowerSlice = Math.min(capped, lowerThresholdMonthly);
  const upperSlice = Math.max(0, capped - lowerThresholdMonthly);
  return lowerSlice * lowerRate + upperSlice * upperRate;
}

/**
 * Incremental Bituach Leumi + Health Tax when ordinary equity income is paid in one payroll month.
 * If monthly salary is already >= ceilingMonthly (₪51,910), this returns ₪0.
 */
export function calculateIncrementalBituachLeumi(
  monthlyGrossSalaryILS: number,
  extraOrdinaryIncomeILS: number,
  config: TaxConfig
): number {
  if (extraOrdinaryIncomeILS <= 0) return 0;
  const before = calculateMonthlyBituachLeumi(monthlyGrossSalaryILS, config);
  const after = calculateMonthlyBituachLeumi(
    monthlyGrossSalaryILS + extraOrdinaryIncomeILS,
    config
  );
  return Math.max(0, after - before);
}

/**
 * Section 121B Mas Yesef (Surtax) in 2026:
 * - 3% on ALL annual taxable income exceeding ₪721,560
 * - +2% extra (5% total) on annual CAPITAL income exceeding ₪721,560
 */
export function calculateTotalMasYesef(
  totalOrdinaryAnnualILS: number,
  totalCapitalAnnualILS: number,
  config: TaxConfig
): number {
  const { thresholdAnnual, baseRate, extraCapitalRate } = config.masYesef;
  const totalTaxable = Math.max(0, totalOrdinaryAnnualILS) + Math.max(0, totalCapitalAnnualILS);
  const baseSurtax = Math.max(0, totalTaxable - thresholdAnnual) * baseRate;
  const capitalSurtax = Math.max(0, totalCapitalAnnualILS - thresholdAnnual) * extraCapitalRate;
  return baseSurtax + capitalSurtax;
}

export function calculateIncrementalMasYesef(
  salary: SalaryProfile,
  extraOrdinaryILS: number,
  extraCapitalILS: number,
  config: TaxConfig
): number {
  if (extraOrdinaryILS <= 0 && extraCapitalILS <= 0) return 0;
  const baseOrdinary = getAnnualBaseIncomeILS(salary);
  const baseCapital = Math.max(0, salary.otherAnnualCapitalGainsILS || 0);

  const before = calculateTotalMasYesef(baseOrdinary, baseCapital, config);
  const after = calculateTotalMasYesef(
    baseOrdinary + extraOrdinaryILS,
    baseCapital + extraCapitalILS,
    config
  );
  return Math.max(0, after - before);
}

export interface RsuSaleParams {
  grant: RsuGrant;
  sharesToSell: number;
  salePriceUSD: number;
  fxRate: number;
  saleDateISO: string;
  salary: SalaryProfile;
  config: TaxConfig;
  /** Optional override to simulate holding past 24 months */
  force102Qualified?: boolean;
  /** Only enabled inside the Withdrawal / Sale Simulator */
  withdrawalFeeUSD?: number;
}

/**
 * Full Israeli Section 102 RSU sale tax calculation.
 */
export function calculateRsuSaleTax(params: RsuSaleParams): TaxBreakdownResult {
  const {
    grant,
    sharesToSell,
    salePriceUSD,
    fxRate,
    saleDateISO,
    salary,
    config,
    force102Qualified,
    withdrawalFeeUSD = 0,
  } = params;

  const shares = Math.max(0, sharesToSell);
  const price = Math.max(0, salePriceUSD);
  const grossProceedsUSD = shares * price;
  const grossProceedsILS = grossProceedsUSD * fxRate;

  const depositDate = grant.trusteeDepositDate || grant.grantDate;
  const rawMonthsHeld = diffMonths(depositDate, saleDateISO);
  const holdingTarget = config.section102HoldingMonths;
  const monthsRemainingTo102 = Math.max(0, holdingTarget - rawMonthsHeld);

  const is102Track = grant.track === '102_capital_gains';
  const is102Qualified =
    is102Track && (force102Qualified !== undefined ? force102Qualified : rawMonthsHeld >= holdingTarget);

  let ordinaryIncomeILS = 0;
  let capitalGainILS = 0;
  const capitalLossILS = 0;

  if (is102Qualified) {
    if (grant.companyType === 'public') {
      // Section 102(b)(3): 30-day average before grant is ALWAYS ordinary work income;
      // only appreciation above it qualifies for 25% capital gains.
      // If sale price < 30-day avg, ordinary income is capped at actual sale proceeds.
      const grant30DayBaseILS = shares * Math.max(0, grant.grant30DayAvgUSD) * fxRate;
      ordinaryIncomeILS = Math.min(grossProceedsILS, grant30DayBaseILS);
      capitalGainILS = Math.max(0, grossProceedsILS - grant30DayBaseILS);
    } else {
      // Private company held >= 24 months: entire RSU gain is capital gain (25%)
      ordinaryIncomeILS = 0;
      capitalGainILS = grossProceedsILS;
    }
  } else {
    // Early sale (< 24 months), ordinary income track, or non-102: 100% ordinary work income
    ordinaryIncomeILS = grossProceedsILS;
    capitalGainILS = 0;
  }

  const incomeTaxOnOrdinaryILS = calculateIncrementalIncomeTax(salary, ordinaryIncomeILS, config);
  const bituachLeumiILS = calculateIncrementalBituachLeumi(
    getCurrentMonthlySalaryILS(salary),
    ordinaryIncomeILS,
    config
  );
  const capitalGainsTaxILS = capitalGainILS * config.capitalGainsRate;
  const masYesefILS = calculateIncrementalMasYesef(
    salary,
    ordinaryIncomeILS,
    capitalGainILS,
    config
  );

  const withdrawalFeeILS = Math.max(0, withdrawalFeeUSD) * fxRate;
  const totalTaxILS =
    incomeTaxOnOrdinaryILS + bituachLeumiILS + capitalGainsTaxILS + masYesefILS;
  const effectiveTaxRatePct = grossProceedsILS > 0 ? (totalTaxILS / grossProceedsILS) * 100 : 0;

  const netTakeHomeILS = grossProceedsILS - totalTaxILS - withdrawalFeeILS;
  const netTakeHomeUSD = fxRate > 0 ? netTakeHomeILS / fxRate : 0;

  return {
    grossProceedsUSD,
    grossProceedsILS,
    ordinaryIncomeILS,
    capitalGainILS,
    capitalLossILS,
    incomeTaxOnOrdinaryILS,
    bituachLeumiILS,
    capitalGainsTaxILS,
    masYesefILS,
    withdrawalFeeILS,
    totalTaxILS,
    effectiveTaxRatePct,
    netTakeHomeILS,
    netTakeHomeUSD,
    is102Qualified,
    monthsHeld: rawMonthsHeld,
    monthsRemainingTo102,
  };
}

export interface EsppSimulationParams {
  monthlySalaryILS: number;
  contributionPct: number;
  offeringMonths: number;
  discountRate: number; // e.g. 0.15
  hasLookback: boolean;
  offeringStartFMVUSD: number;
  purchaseDateFMVUSD: number;
  salePriceUSD: number;
  fxAtPurchase: number;
  fxAtSale: number;
  salary: SalaryProfile;
  config: TaxConfig;
  /** Only enabled inside the Withdrawal / Sale Simulator */
  withdrawalFeeUSD?: number;
  /** Extra months held after purchase (used for Annualized ROI) */
  holdMonthsAfterPurchase?: number;
}

/**
 * Full Israeli ESPP calculation using WHOLE SHARES ONLY (floored).
 * Discount benefit is always taxed as ordinary income (marginal + BL + 3% surtax).
 * Post-purchase appreciation is taxed at 25% capital gains (+ Mas Yesef).
 */
export function calculateEsppTax(params: EsppSimulationParams): EsppCalculationResult {
  const {
    monthlySalaryILS,
    contributionPct,
    offeringMonths,
    discountRate,
    hasLookback,
    offeringStartFMVUSD,
    purchaseDateFMVUSD,
    salePriceUSD,
    fxAtPurchase,
    fxAtSale,
    salary,
    config,
    withdrawalFeeUSD = 0,
    holdMonthsAfterPurchase = 0,
  } = params;

  const safeFxPurchase = fxAtPurchase > 0 ? fxAtPurchase : 3.65;
  const safeFxSale = fxAtSale > 0 ? fxAtSale : safeFxPurchase;
  const totalContributionILS =
    Math.max(0, monthlySalaryILS) * (Math.max(0, contributionPct) / 100) * Math.max(0, offeringMonths);

  const basePriceUSD = hasLookback
    ? Math.min(Math.max(0, offeringStartFMVUSD), Math.max(0, purchaseDateFMVUSD))
    : Math.max(0, purchaseDateFMVUSD);

  const purchasePriceUSD = basePriceUSD * (1 - Math.min(0.99, Math.max(0, discountRate)));

  // Whole shares only — leftover cash is refunded
  const contributionUSD = totalContributionILS / safeFxPurchase;
  const sharesPurchased =
    purchasePriceUSD > 0 ? Math.floor(contributionUSD / purchasePriceUSD) : 0;

  const actualCostILS = sharesPurchased * purchasePriceUSD * safeFxPurchase;
  const refundILS = Math.max(0, totalContributionILS - actualCostILS);

  const grossSaleUSD = sharesPurchased * Math.max(0, salePriceUSD);
  const grossSaleILS = grossSaleUSD * safeFxSale;

  // Discount benefit taxed as ordinary work income
  const discountPerShareUSD = Math.max(0, purchaseDateFMVUSD - purchasePriceUSD);
  const discountBenefitILS = sharesPurchased * discountPerShareUSD * safeFxPurchase;

  // Post-purchase gain / loss
  const postPurchaseDiffILS =
    sharesPurchased * (Math.max(0, salePriceUSD) * safeFxSale - Math.max(0, purchaseDateFMVUSD) * safeFxPurchase);
  const capitalGainILS = Math.max(0, postPurchaseDiffILS);
  const capitalLossILS = Math.max(0, -postPurchaseDiffILS);

  const incomeTaxOnDiscountILS = calculateIncrementalIncomeTax(salary, discountBenefitILS, config);
  const bituachLeumiILS = calculateIncrementalBituachLeumi(
    getCurrentMonthlySalaryILS(salary),
    discountBenefitILS,
    config
  );
  const capitalGainsTaxILS = capitalGainILS * config.capitalGainsRate;
  const masYesefILS = calculateIncrementalMasYesef(
    salary,
    discountBenefitILS,
    capitalGainILS,
    config
  );

  const withdrawalFeeILS = Math.max(0, withdrawalFeeUSD) * safeFxSale;
  const totalTaxILS =
    incomeTaxOnDiscountILS + bituachLeumiILS + capitalGainsTaxILS + masYesefILS;

  const totalTaxableBenefit = discountBenefitILS + capitalGainILS;
  const effectiveTaxRatePct =
    totalTaxableBenefit > 0 ? (totalTaxILS / totalTaxableBenefit) * 100 : 0;

  const netProceedsILS = grossSaleILS - totalTaxILS - withdrawalFeeILS;
  const netProfitILS = netProceedsILS - actualCostILS;
  const netProfitUSD = safeFxSale > 0 ? netProfitILS / safeFxSale : 0;

  const roiPct = actualCostILS > 0 ? (netProfitILS / actualCostILS) * 100 : 0;
  const totalYears = Math.max(1 / 12, (offeringMonths + holdMonthsAfterPurchase) / 12);
  const annualizedRoiPct =
    actualCostILS > 0 && netProfitILS > -actualCostILS
      ? (Math.pow(1 + roiPct / 100, 1 / totalYears) - 1) * 100
      : 0;

  return {
    totalContributionILS,
    basePriceUSD,
    purchasePriceUSD,
    sharesPurchased,
    actualCostILS,
    refundILS,
    grossSaleUSD,
    grossSaleILS,
    discountBenefitILS,
    capitalGainILS,
    capitalLossILS,
    incomeTaxOnDiscountILS,
    bituachLeumiILS,
    capitalGainsTaxILS,
    masYesefILS,
    withdrawalFeeILS,
    totalTaxILS,
    effectiveTaxRatePct,
    netProceedsILS,
    netProfitILS,
    netProfitUSD,
    roiPct,
    annualizedRoiPct,
  };
}

export interface EsppFromUnitsParams {
  unitsBought: number; // whole shares
  purchasePriceUSD: number; // actual price paid per share
  purchaseDateFMVUSD: number; // FMV on purchase date
  offeringStartFMVUSD?: number; // optional: if > 0, used as the employee benefit tax base
  salePriceUSD: number;
  fxAtPurchase: number;
  fxAtSale: number;
  salary: SalaryProfile;
  config: TaxConfig;
  withdrawalFeeUSD?: number;
}

/**
 * Israeli ESPP tax calculation from known units bought and purchase price.
 * If offeringStartFMVUSD is provided (> 0), employee benefit (ordinary income) is
 * measured against offeringStartFMVUSD; otherwise against purchaseDateFMVUSD.
 */
export function calculateEsppFromUnits(params: EsppFromUnitsParams): EsppCalculationResult {
  const {
    unitsBought,
    purchasePriceUSD,
    purchaseDateFMVUSD,
    offeringStartFMVUSD = 0,
    salePriceUSD,
    fxAtPurchase,
    fxAtSale,
    salary,
    config,
    withdrawalFeeUSD = 0,
  } = params;

  const safeFxPurchase = fxAtPurchase > 0 ? fxAtPurchase : 3.65;
  const safeFxSale = fxAtSale > 0 ? fxAtSale : safeFxPurchase;
  const sharesPurchased = Math.max(0, Math.floor(unitsBought));
  const paidPrice = Math.max(0, purchasePriceUSD);
  const marketAtPurchase = Math.max(0, purchaseDateFMVUSD);
  const salePrice = Math.max(0, salePriceUSD);

  // If Offering Start FMV is set (> 0), use it as the reference price for the employee benefit
  const benefitBaseFMVUSD = offeringStartFMVUSD > 0 ? offeringStartFMVUSD : marketAtPurchase;

  const actualCostILS = sharesPurchased * paidPrice * safeFxPurchase;
  const grossSaleUSD = sharesPurchased * salePrice;
  const grossSaleILS = grossSaleUSD * safeFxSale;

  const discountBenefitILS =
    sharesPurchased * Math.max(0, benefitBaseFMVUSD - paidPrice) * safeFxPurchase;

  const postPurchaseDiffILS =
    sharesPurchased * (salePrice * safeFxSale - benefitBaseFMVUSD * safeFxPurchase);
  const capitalGainILS = Math.max(0, postPurchaseDiffILS);
  const capitalLossILS = Math.max(0, -postPurchaseDiffILS);

  const incomeTaxOnDiscountILS = calculateIncrementalIncomeTax(salary, discountBenefitILS, config);
  const bituachLeumiILS = calculateIncrementalBituachLeumi(
    getCurrentMonthlySalaryILS(salary),
    discountBenefitILS,
    config
  );
  const capitalGainsTaxILS = capitalGainILS * config.capitalGainsRate;
  const masYesefILS = calculateIncrementalMasYesef(
    salary,
    discountBenefitILS,
    capitalGainILS,
    config
  );

  const withdrawalFeeILS = Math.max(0, withdrawalFeeUSD) * safeFxSale;
  const totalTaxILS =
    incomeTaxOnDiscountILS + bituachLeumiILS + capitalGainsTaxILS + masYesefILS;

  const totalTaxableBenefit = discountBenefitILS + capitalGainILS;
  const effectiveTaxRatePct =
    totalTaxableBenefit > 0 ? (totalTaxILS / totalTaxableBenefit) * 100 : 0;

  const netProceedsILS = grossSaleILS - totalTaxILS - withdrawalFeeILS;
  const netProfitILS = netProceedsILS - actualCostILS;
  const netProfitUSD = safeFxSale > 0 ? netProfitILS / safeFxSale : 0;
  const roiPct = actualCostILS > 0 ? (netProfitILS / actualCostILS) * 100 : 0;

  return {
    totalContributionILS: actualCostILS,
    basePriceUSD: benefitBaseFMVUSD,
    purchasePriceUSD: paidPrice,
    sharesPurchased,
    actualCostILS,
    refundILS: 0,
    grossSaleUSD,
    grossSaleILS,
    discountBenefitILS,
    capitalGainILS,
    capitalLossILS,
    incomeTaxOnDiscountILS,
    bituachLeumiILS,
    capitalGainsTaxILS,
    masYesefILS,
    withdrawalFeeILS,
    totalTaxILS,
    effectiveTaxRatePct,
    netProceedsILS,
    netProfitILS,
    netProfitUSD,
    roiPct,
    annualizedRoiPct: roiPct,
  };
}
