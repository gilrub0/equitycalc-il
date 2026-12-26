import { describe, expect, it } from 'vitest';
import { DEFAULT_TAX_CONFIG_2026 } from './taxConstants';
import {
  calculateAnnualIncomeTaxGross,
  calculateEsppFromUnits,
  calculateEsppTax,
  calculateIncrementalBituachLeumi,
  calculateIncrementalMasYesef,
  calculateRsuSaleTax,
  calculateTotalMasYesef,
  getAnnualBaseIncomeILS,
  getCurrentMonthlySalaryILS,
} from './taxEngine';
import type { RsuGrant, SalaryProfile } from './types';

const baseSalary = (monthly: number, creditPoints = 2.25): SalaryProfile => ({
  monthlyGrossSalaryILS: monthly,
  creditPoints,
  annualBonusILS: 0,
  otherAnnualCapitalGainsILS: 0,
});

const publicGrant = (overrides: Partial<RsuGrant> = {}): RsuGrant => ({
  id: 'g1',
  ticker: 'TEST',
  companyName: 'Test Corp',
  grantDate: '2023-01-01',
  trusteeDepositDate: '2023-01-01',
  companyType: 'public',
  track: '102_capital_gains',
  totalShares: 100,
  vestedShares: 100,
  grant30DayAvgUSD: 100,
  currentPriceUSD: 150,
  ...overrides,
});

describe('2026 Israeli Income Tax Brackets', () => {
  it('computes progressive slices accurately', () => {
    expect(calculateAnnualIncomeTaxGross(84_120, DEFAULT_TAX_CONFIG_2026)).toBeCloseTo(8_412, 2);
    expect(calculateAnnualIncomeTaxGross(120_720, DEFAULT_TAX_CONFIG_2026)).toBeCloseTo(
      8_412 + (120_720 - 84_120) * 0.14,
      2
    );
    expect(calculateAnnualIncomeTaxGross(228_000, DEFAULT_TAX_CONFIG_2026)).toBeCloseTo(
      8_412 + 36_600 * 0.14 + (228_000 - 120_720) * 0.2,
      2
    );
  });
});

describe('2026 Bituach Leumi + Health Tax', () => {
  it('charges 0 incremental BL when salary is already at or above ceiling (₪51,910/mo)', () => {
    expect(calculateIncrementalBituachLeumi(52_000, 100_000, DEFAULT_TAX_CONFIG_2026)).toBe(0);
    expect(calculateIncrementalBituachLeumi(51_910, 50_000, DEFAULT_TAX_CONFIG_2026)).toBe(0);
  });

  it('caps incremental BL at the ceiling when crossing ₪51,910/mo', () => {
    const headroom = 51_910 - 40_000;
    const expected = headroom * 0.1217;
    expect(calculateIncrementalBituachLeumi(40_000, 50_000, DEFAULT_TAX_CONFIG_2026)).toBeCloseTo(
      expected,
      2
    );
  });
});

describe('2026 Mas Yesef (Section 121B Surtax)', () => {
  it('charges 3% on all income above ₪721,560 and +2% extra on capital income above threshold', () => {
    // Only ordinary above threshold
    expect(calculateTotalMasYesef(821_560, 0, DEFAULT_TAX_CONFIG_2026)).toBeCloseTo(3_000, 2);
    // Capital income above threshold gets 3% + 2% = 5%
    expect(calculateTotalMasYesef(0, 821_560, DEFAULT_TAX_CONFIG_2026)).toBeCloseTo(5_000, 2);
    // Mixed: ordinary 700,000 + capital 121,560 -> total 821,560 (100,000 over)
    // capital alone (121,560) is below threshold so only 3% applies
    expect(calculateTotalMasYesef(700_000, 121_560, DEFAULT_TAX_CONFIG_2026)).toBeCloseTo(3_000, 2);
  });

  it('computes incremental Mas Yesef accurately', () => {
    const sal = baseSalary(50_000); // 600,000/yr
    const inc = calculateIncrementalMasYesef(sal, 200_000, 0, DEFAULT_TAX_CONFIG_2026);
    expect(inc).toBeCloseTo((800_000 - 721_560) * 0.03, 2);
  });
});

describe('Section 102 RSU Calculations', () => {
  it('splits public company qualified sale into 30-day avg ordinary + 25% capital gain', () => {
    const result = calculateRsuSaleTax({
      grant: publicGrant({ grant30DayAvgUSD: 100 }),
      sharesToSell: 10,
      salePriceUSD: 150,
      fxRate: 4,
      saleDateISO: '2026-06-01', // > 24 months
      salary: baseSalary(35_000),
      config: DEFAULT_TAX_CONFIG_2026,
    });

    expect(result.is102Qualified).toBe(true);
    expect(result.grossProceedsILS).toBe(6_000);
    expect(result.ordinaryIncomeILS).toBe(4_000); // 10 * 100 * 4
    expect(result.capitalGainILS).toBe(2_000); // 10 * 50 * 4
    expect(result.capitalGainsTaxILS).toBe(500); // 25% of 2,000
    expect(result.withdrawalFeeILS).toBe(0);
  });

  it('caps ordinary income at actual sale price when underwater (sale < 30-day avg)', () => {
    const result = calculateRsuSaleTax({
      grant: publicGrant({ grant30DayAvgUSD: 150 }),
      sharesToSell: 10,
      salePriceUSD: 100,
      fxRate: 4,
      saleDateISO: '2026-06-01',
      salary: baseSalary(35_000),
      config: DEFAULT_TAX_CONFIG_2026,
    });

    expect(result.is102Qualified).toBe(true);
    expect(result.ordinaryIncomeILS).toBe(4_000);
    expect(result.capitalGainILS).toBe(0);
    expect(result.capitalGainsTaxILS).toBe(0);
  });

  it('taxes entire proceeds as ordinary income if sold before 24 months', () => {
    const result = calculateRsuSaleTax({
      grant: publicGrant({ trusteeDepositDate: '2025-06-01', grantDate: '2025-06-01' }),
      sharesToSell: 10,
      salePriceUSD: 150,
      fxRate: 4,
      saleDateISO: '2026-06-01', // 12 months
      salary: baseSalary(35_000),
      config: DEFAULT_TAX_CONFIG_2026,
    });

    expect(result.is102Qualified).toBe(false);
    expect(result.monthsRemainingTo102).toBe(12);
    expect(result.ordinaryIncomeILS).toBe(6_000);
    expect(result.capitalGainILS).toBe(0);
  });

  it('treats 100% of private company qualified RSU as capital gain (25%)', () => {
    const result = calculateRsuSaleTax({
      grant: publicGrant({ companyType: 'private' }),
      sharesToSell: 10,
      salePriceUSD: 150,
      fxRate: 4,
      saleDateISO: '2026-06-01',
      salary: baseSalary(35_000),
      config: DEFAULT_TAX_CONFIG_2026,
    });

    expect(result.is102Qualified).toBe(true);
    expect(result.ordinaryIncomeILS).toBe(0);
    expect(result.capitalGainILS).toBe(6_000);
    expect(result.capitalGainsTaxILS).toBe(1_500);
  });

  it('subtracts $25 withdrawal fee only when passed explicitly', () => {
    const base = calculateRsuSaleTax({
      grant: publicGrant(),
      sharesToSell: 10,
      salePriceUSD: 150,
      fxRate: 3.65,
      saleDateISO: '2026-06-01',
      salary: baseSalary(35_000),
      config: DEFAULT_TAX_CONFIG_2026,
    });
    const withFee = calculateRsuSaleTax({
      grant: publicGrant(),
      sharesToSell: 10,
      salePriceUSD: 150,
      fxRate: 3.65,
      saleDateISO: '2026-06-01',
      salary: baseSalary(35_000),
      config: DEFAULT_TAX_CONFIG_2026,
      withdrawalFeeUSD: 25,
    });

    expect(base.netTakeHomeILS - withFee.netTakeHomeILS).toBeCloseTo(25 * 3.65, 2);
  });
});

describe('Israeli ESPP Calculations (Whole Shares Only)', () => {
  it('floors shares to whole integers, tracks refund, and applies lookback', () => {
    const result = calculateEsppTax({
      monthlySalaryILS: 35_000,
      contributionPct: 10,
      offeringMonths: 6, // 21,000 ILS total contribution
      discountRate: 0.15,
      hasLookback: true,
      offeringStartFMVUSD: 100,
      purchaseDateFMVUSD: 120,
      salePriceUSD: 140,
      fxAtPurchase: 4,
      fxAtSale: 4,
      salary: baseSalary(35_000),
      config: DEFAULT_TAX_CONFIG_2026,
    });

    // Purchase price = 100 * 0.85 = 85 USD
    // Contribution USD = 21,000 / 4 = 5,250 USD -> floor(5250 / 85) = 61 whole shares
    expect(result.purchasePriceUSD).toBeCloseTo(85, 2);
    expect(result.sharesPurchased).toBe(61);
    expect(result.actualCostILS).toBeCloseTo(61 * 85 * 4, 2);
    expect(result.refundILS).toBeCloseTo(21_000 - 61 * 85 * 4, 2);
    // Discount benefit = 61 * (120 - 85) * 4
    expect(result.discountBenefitILS).toBeCloseTo(61 * 35 * 4, 2);
    // Post-purchase gain = 61 * (140 - 120) * 4
    expect(result.capitalGainILS).toBeCloseTo(61 * 20 * 4, 2);
    expect(result.capitalGainsTaxILS).toBeCloseTo(result.capitalGainILS * 0.25, 2);
  });

  it('records capital loss and 0 CGT when stock drops below purchase FMV', () => {
    const result = calculateEsppTax({
      monthlySalaryILS: 30_000,
      contributionPct: 10,
      offeringMonths: 6,
      discountRate: 0.15,
      hasLookback: false,
      offeringStartFMVUSD: 100,
      purchaseDateFMVUSD: 120,
      salePriceUSD: 100,
      fxAtPurchase: 4,
      fxAtSale: 4,
      salary: baseSalary(30_000),
      config: DEFAULT_TAX_CONFIG_2026,
    });

    expect(result.capitalGainILS).toBe(0);
    expect(result.capitalLossILS).toBeGreaterThan(0);
    expect(result.capitalGainsTaxILS).toBe(0);
  });
});

describe('calculateEsppFromUnits (Direct Units & Offering Start FMV)', () => {
  it('uses offeringStartFMV as employee benefit base when set (> 0)', () => {
    const res = calculateEsppFromUnits({
      unitsBought: 10,
      purchasePriceUSD: 85,
      purchaseDateFMVUSD: 150,
      offeringStartFMVUSD: 100,
      salePriceUSD: 160,
      fxAtPurchase: 4,
      fxAtSale: 4,
      salary: baseSalary(35_000),
      config: DEFAULT_TAX_CONFIG_2026,
    });
    expect(res.basePriceUSD).toBe(100);
    expect(res.discountBenefitILS).toBe(10 * (100 - 85) * 4);
    expect(res.capitalGainILS).toBe(10 * (160 - 100) * 4);
  });

  it('falls back to purchaseDateFMV when offeringStartFMV is 0/empty', () => {
    const res = calculateEsppFromUnits({
      unitsBought: 10,
      purchasePriceUSD: 85,
      purchaseDateFMVUSD: 150,
      offeringStartFMVUSD: 0,
      salePriceUSD: 160,
      fxAtPurchase: 4,
      fxAtSale: 4,
      salary: baseSalary(35_000),
      config: DEFAULT_TAX_CONFIG_2026,
    });
    expect(res.basePriceUSD).toBe(150);
    expect(res.discountBenefitILS).toBe(10 * (150 - 85) * 4);
    expect(res.capitalGainILS).toBe(10 * (160 - 150) * 4);
  });
});

describe('Salary Raise & Annual Bonus Helpers', () => {
  it('computes annual base income with mid-year raise and bonus', () => {
    const sal: SalaryProfile = {
      monthlyGrossSalaryILS: 30_000,
      creditPoints: 2.25,
      annualBonusILS: 40_000,
      raiseEffectiveMonth: 7, // Jan-Jun (6 mo) at 30k, Jul-Dec (6 mo) at 35k
      raiseNewMonthlyGrossILS: 35_000,
      otherAnnualCapitalGainsILS: 0,
    };
    expect(getAnnualBaseIncomeILS(sal)).toBe(30_000 * 6 + 35_000 * 6 + 40_000);
    expect(getCurrentMonthlySalaryILS(sal, 6)).toBe(30_000);
    expect(getCurrentMonthlySalaryILS(sal, 7)).toBe(35_000);
  });

  it('uses base salary * 12 + bonus when no raise is configured', () => {
    const sal: SalaryProfile = {
      monthlyGrossSalaryILS: 30_000,
      creditPoints: 2.25,
      annualBonusILS: 20_000,
      otherAnnualCapitalGainsILS: 0,
    };
    expect(getAnnualBaseIncomeILS(sal)).toBe(380_000);
    expect(getCurrentMonthlySalaryILS(sal, 12)).toBe(30_000);
  });
});
