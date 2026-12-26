import type { VestingScheduleId } from './types';

export interface VestingProfile {
  id: VestingScheduleId;
  totalMonths: number;
  cliffMonths: number;
  frequencyMonths: number; // 1 = monthly, 3 = quarterly, 12 = annual
  labelEn: string;
  labelHe: string;
}

export const VESTING_PROFILES: VestingProfile[] = [
  {
    id: '4yr_1yr_cliff_quarterly',
    totalMonths: 48,
    cliffMonths: 12,
    frequencyMonths: 3,
    labelEn: '4 years · 1-year cliff, then quarterly',
    labelHe: '4 שנים · צוק של שנה, ואז רבעוני',
  },
  {
    id: '4yr_1yr_cliff_monthly',
    totalMonths: 48,
    cliffMonths: 12,
    frequencyMonths: 1,
    labelEn: '4 years · 1-year cliff, then monthly',
    labelHe: '4 שנים · צוק של שנה, ואז חודשי',
  },
  {
    id: '4yr_quarterly',
    totalMonths: 48,
    cliffMonths: 0,
    frequencyMonths: 3,
    labelEn: '4 years · every 3 months from grant (no cliff)',
    labelHe: '4 שנים · כל 3 חודשים מתאריך ההענקה (ללא צוק)',
  },
  {
    id: '4yr_monthly',
    totalMonths: 48,
    cliffMonths: 0,
    frequencyMonths: 1,
    labelEn: '4 years · every month from grant (no cliff)',
    labelHe: '4 שנים · כל חודש מתאריך ההענקה (ללא צוק)',
  },
  {
    id: '4yr_annual',
    totalMonths: 48,
    cliffMonths: 0,
    frequencyMonths: 12,
    labelEn: '4 years · every 12 months from grant (25% / yr)',
    labelHe: '4 שנים · כל 12 חודשים מתאריך ההענקה (25% בשנה)',
  },
  {
    id: '3yr_annual',
    totalMonths: 36,
    cliffMonths: 0,
    frequencyMonths: 12,
    labelEn: '3 years · every 12 months from grant (33.3% / yr)',
    labelHe: '3 שנים · כל 12 חודשים מתאריך ההענקה (33.3% בשנה)',
  },
];

export const DEFAULT_VESTING_SCHEDULE: VestingScheduleId = '4yr_1yr_cliff_quarterly';

export interface VestingSummary {
  vestedShares: number;
  unvestedShares: number;
  nextVestDateISO: string | null;
  isFullyVested: boolean;
}

/**
 * Adds exact calendar months to a YYYY-MM-DD date string without timezone conversion.
 * Clamps month-end days (e.g. Jan 31 + 1 month = Feb 28/29) while staying anchored
 * to the original grant day of month on subsequent periods.
 */
export function addMonthsISO(dateISO: string, months: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateISO);
  if (!match) return dateISO;

  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1; // 0-based
  const day = Number(match[3]);

  const totalMonths = year * 12 + monthIdx + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIdx = ((totalMonths % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonthIdx + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);

  return `${String(targetYear).padStart(4, '0')}-${String(targetMonthIdx + 1).padStart(
    2,
    '0'
  )}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Generates vesting event dates (month offsets from grantDate) and cumulative fraction vested.
 */
export function getVestingEvents(scheduleId: VestingScheduleId): Array<{ monthOffset: number; cumulativeFraction: number }> {
  const profile =
    VESTING_PROFILES.find((p) => p.id === scheduleId) ?? VESTING_PROFILES[0];
  const events: Array<{ monthOffset: number; cumulativeFraction: number }> = [];

  if (profile.cliffMonths > 0) {
    events.push({
      monthOffset: profile.cliffMonths,
      cumulativeFraction: profile.cliffMonths / profile.totalMonths,
    });
    for (
      let m = profile.cliffMonths + profile.frequencyMonths;
      m <= profile.totalMonths;
      m += profile.frequencyMonths
    ) {
      events.push({
        monthOffset: m,
        cumulativeFraction: Math.min(1, m / profile.totalMonths),
      });
    }
  } else {
    for (
      let m = profile.frequencyMonths;
      m <= profile.totalMonths;
      m += profile.frequencyMonths
    ) {
      events.push({
        monthOffset: m,
        cumulativeFraction: Math.min(1, m / profile.totalMonths),
      });
    }
  }

  return events;
}

/**
 * Calculates vested shares, unvested shares, and next vest date automatically
 * from grantDate, totalShares, and vesting schedule profile.
 */
export function calculateVesting(
  grantDateISO: string,
  totalShares: number,
  scheduleId: VestingScheduleId = DEFAULT_VESTING_SCHEDULE,
  asOfDateISO: string = new Date().toISOString().slice(0, 10)
): VestingSummary {
  const total = Math.max(0, Number(totalShares) || 0);
  if (!grantDateISO || total === 0) {
    return { vestedShares: 0, unvestedShares: total, nextVestDateISO: null, isFullyVested: false };
  }

  const events = getVestingEvents(scheduleId);
  let lastFraction = 0;
  let nextVestDateISO: string | null = null;

  for (const ev of events) {
    const evDateISO = addMonthsISO(grantDateISO, ev.monthOffset);
    if (evDateISO <= asOfDateISO) {
      lastFraction = ev.cumulativeFraction;
    } else if (nextVestDateISO === null) {
      nextVestDateISO = evDateISO;
      break;
    }
  }

  const vestedShares = Math.min(total, Math.floor(total * lastFraction + 1e-6));
  const unvestedShares = Math.max(0, total - vestedShares);
  const isFullyVested = lastFraction >= 1 - 1e-6;

  return {
    vestedShares,
    unvestedShares,
    nextVestDateISO: isFullyVested ? null : nextVestDateISO,
    isFullyVested,
  };
}
