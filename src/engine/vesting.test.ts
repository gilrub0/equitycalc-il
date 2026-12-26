import { describe, expect, it } from 'vitest';
import { addMonthsISO, calculateVesting } from './vesting';

describe('RSU Vesting Schedule Calculator', () => {
  it('applies 1-year cliff before vesting any shares (4yr_1yr_cliff_quarterly)', () => {
    const before = calculateVesting('2025-06-01', 400, '4yr_1yr_cliff_quarterly', '2026-05-31');
    expect(before.vestedShares).toBe(0);
    expect(before.unvestedShares).toBe(400);
    expect(before.nextVestDateISO).toBe('2026-06-01');

    const atCliff = calculateVesting('2025-06-01', 400, '4yr_1yr_cliff_quarterly', '2026-06-01');
    expect(atCliff.vestedShares).toBe(100);
    expect(atCliff.unvestedShares).toBe(300);
    expect(atCliff.nextVestDateISO).toBe('2026-09-01');
  });

  it('vests quarterly from the exact grant date (not calendar quarters)', () => {
    const res = calculateVesting('2025-02-15', 160, '4yr_quarterly', '2025-08-14');
    // Only 2025-05-15 has vested so far (10 shares); 2025-08-15 is tomorrow
    expect(res.vestedShares).toBe(10);
    expect(res.nextVestDateISO).toBe('2025-08-15');
  });

  it('vests monthly from the exact grant day and clamps month-end dates cleanly', () => {
    expect(addMonthsISO('2025-01-31', 1)).toBe('2025-02-28');
    expect(addMonthsISO('2024-01-31', 1)).toBe('2024-02-29'); // leap year
    expect(addMonthsISO('2025-01-31', 2)).toBe('2025-03-31');

    const res = calculateVesting('2025-01-31', 48, '4yr_monthly', '2025-03-01');
    // Feb 28 vested (1 share); next vest is Mar 31 (still anchored to day 31)
    expect(res.vestedShares).toBe(1);
    expect(res.nextVestDateISO).toBe('2025-03-31');
  });

  it('vests quarterly after cliff accurately', () => {
    const res = calculateVesting('2024-01-01', 400, '4yr_1yr_cliff_quarterly', '2025-07-01');
    // 1 year cliff (100) + 2 quarters (25 + 25) = 150
    expect(res.vestedShares).toBe(150);
    expect(res.unvestedShares).toBe(250);
    expect(res.isFullyVested).toBe(false);
  });

  it('handles full vesting cleanly', () => {
    const res = calculateVesting('2020-01-01', 400, '4yr_annual', '2026-01-01');
    expect(res.vestedShares).toBe(400);
    expect(res.unvestedShares).toBe(0);
    expect(res.isFullyVested).toBe(true);
    expect(res.nextVestDateISO).toBeNull();
  });

  it('supports 3-year annual schedule', () => {
    const res = calculateVesting('2024-01-01', 300, '3yr_annual', '2026-02-01');
    expect(res.vestedShares).toBe(200);
    expect(res.nextVestDateISO).toBe('2027-01-01');
  });
});
