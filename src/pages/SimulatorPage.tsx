import { useMemo, useState } from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import { LabelWithInfo } from '../components/LabelWithInfo';
import {
  calculateIncrementalBituachLeumi,
  calculateIncrementalIncomeTax,
  calculateIncrementalMasYesef,
  calculateRsuSaleTax,
  diffMonths,
  getCurrentMonthlySalaryILS,
} from '../engine/taxEngine';
import { calculateVesting, DEFAULT_VESTING_SCHEDULE } from '../engine/vesting';
import type { AppState, EsppLot, RsuGrant } from '../engine/types';
import { getTranslations } from '../i18n/translations';
import { formatDate, formatMoney, formatPct, formatSecondaryMoney } from '../utils/format';

interface SimulatorPageProps {
  state: AppState;
  fxRate: number;
}

type SimSource =
  | {
      key: string;
      type: 'rsu';
      ticker: string;
      dateISO: string;
      maxShares: number;
      defaultPrice: number;
      is102Qualified: boolean;
      monthsRemainingTo102: number;
      is102Track: boolean;
      grant: RsuGrant;
    }
  | {
      key: string;
      type: 'espp';
      ticker: string;
      dateISO: string;
      maxShares: number;
      defaultPrice: number;
      is102Qualified: boolean;
      monthsRemainingTo102: number;
      is102Track: boolean;
      lot: EsppLot;
    };

interface SplitTotals {
  grossILS: number;
  ordinaryILS: number;
  capitalGainILS: number;
}

function computeCombinedTax(
  totals: SplitTotals,
  withdrawalFeeUSD: number,
  fxRate: number,
  state: AppState
) {
  const incomeTaxILS = calculateIncrementalIncomeTax(
    state.salary,
    totals.ordinaryILS,
    state.taxConfig
  );
  const blILS = calculateIncrementalBituachLeumi(
    getCurrentMonthlySalaryILS(state.salary),
    totals.ordinaryILS,
    state.taxConfig
  );
  const cgtILS = totals.capitalGainILS * state.taxConfig.capitalGainsRate;
  const masYesefILS = calculateIncrementalMasYesef(
    state.salary,
    totals.ordinaryILS,
    totals.capitalGainILS,
    state.taxConfig
  );
  const feeILS = Math.max(0, withdrawalFeeUSD) * fxRate;
  const totalTaxILS = incomeTaxILS + blILS + cgtILS + masYesefILS;
  const netILS = Math.max(0, totals.grossILS - totalTaxILS - feeILS);
  const effectivePct = totals.grossILS > 0 ? (totalTaxILS / totals.grossILS) * 100 : 0;

  return {
    grossILS: totals.grossILS,
    ordinaryILS: totals.ordinaryILS,
    capitalGainILS: totals.capitalGainILS,
    incomeTaxILS,
    blILS,
    cgtILS,
    masYesefILS,
    feeILS,
    totalTaxILS,
    netILS,
    effectivePct,
  };
}

export function SimulatorPage({ state, fxRate }: SimulatorPageProps) {
  const t = getTranslations(state.language);
  const todayISO = new Date().toISOString().slice(0, 10);
  const sharesWord = state.language === 'he' ? 'מניות' : 'shares';

  const sources: SimSource[] = useMemo(() => {
    const rsuItems: SimSource[] = state.rsuGrants.map((raw) => {
      const v = calculateVesting(
        raw.vestingStartDate || raw.grantDate,
        raw.totalShares,
        raw.vestingSchedule ?? DEFAULT_VESTING_SCHEDULE,
        todayISO
      );
      const sellableShares = Math.max(0, v.vestedShares - (raw.soldShares || 0));
      const g: RsuGrant = { ...raw, vestedShares: sellableShares };
      const monthsHeld = diffMonths(raw.grantDate, todayISO);
      const is102Track = raw.track === '102_capital_gains';
      const remaining = Math.max(0, state.taxConfig.section102HoldingMonths - monthsHeld);
      return {
        key: `rsu:${g.id}`,
        type: 'rsu',
        ticker: g.ticker,
        dateISO: g.grantDate,
        maxShares: sellableShares,
        defaultPrice: g.currentPriceUSD,
        is102Track,
        is102Qualified: is102Track && monthsHeld >= state.taxConfig.section102HoldingMonths,
        monthsRemainingTo102: remaining,
        grant: g,
      };
    });

    const esppItems: SimSource[] = state.esppLots.map((l) => ({
      key: `espp:${l.id}`,
      type: 'espp',
      ticker: l.ticker,
      dateISO: l.purchaseDate,
      maxShares: l.sharesPurchased,
      defaultPrice: l.currentPriceUSD,
      is102Track: false,
      is102Qualified: false,
      monthsRemainingTo102: 0,
      lot: l,
    }));

    return [...rsuItems, ...esppItems];
  }, [state.rsuGrants, state.esppLots, state.taxConfig.section102HoldingMonths, todayISO]);

  // Map of source key -> shares chosen to sell (0 or absent = unselected)
  const [allocations, setAllocations] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const s of sources) {
      if (s.maxShares > 0) initial[s.key] = s.maxShares;
    }
    return initial;
  });

  const uniqueTickers = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sources) {
      const sym = s.ticker.toUpperCase();
      if (!map.has(sym)) {
        map.set(sym, s.defaultPrice);
      }
    }
    return Array.from(map.entries()).map(([ticker, defaultPrice]) => ({ ticker, defaultPrice }));
  }, [sources]);

  const [salePricesByTicker, setSalePricesByTicker] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const s of sources) {
      const sym = s.ticker.toUpperCase();
      if (!(sym in initial)) initial[sym] = s.defaultPrice;
    }
    return initial;
  });

  const getTickerPrice = (ticker: string): number => {
    const sym = ticker.toUpperCase();
    if (sym in salePricesByTicker) return salePricesByTicker[sym];
    return uniqueTickers.find((u) => u.ticker === sym)?.defaultPrice ?? 0;
  };

  const setTickerPrice = (ticker: string, price: number) => {
    const sym = ticker.toUpperCase();
    setSalePricesByTicker((prev) => ({ ...prev, [sym]: Math.max(0, price) }));
  };

  const [withdrawalFeeUSD, setWithdrawalFeeUSD] = useState<number>(state.defaultWithdrawalFeeUSD);
  const [force102, setForce102] = useState<boolean>(false);

  const setAllocation = (key: string, shares: number, maxShares: number) => {
    const clamped = Math.max(0, Math.min(maxShares, Math.round(shares)));
    setAllocations((prev) => ({ ...prev, [key]: clamped }));
  };

  const toggleSource = (s: SimSource) => {
    setAllocations((prev) => {
      const current = prev[s.key] ?? 0;
      return { ...prev, [s.key]: current > 0 ? 0 : s.maxShares };
    });
  };

  const selectAll = () => {
    const next: Record<string, number> = {};
    for (const s of sources) next[s.key] = s.maxShares;
    setAllocations(next);
  };

  const clearAll = () => {
    setAllocations({});
  };

  if (sources.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">{t.simulator.title}</h1>
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          {t.rsu.empty}
        </div>
      </div>
    );
  }

  const sumSplits = (force102Mode?: boolean): { totals: SplitTotals; totalShares: number; hasLockedSelected: boolean } => {
    let grossILS = 0;
    let ordinaryILS = 0;
    let capitalGainILS = 0;
    let totalShares = 0;
    let hasLockedSelected = false;

    for (const s of sources) {
      const qty = Math.max(0, Math.min(s.maxShares, allocations[s.key] ?? 0));
      if (qty <= 0) continue;
      totalShares += qty;
      const tickerSalePriceUSD = getTickerPrice(s.ticker);

      if (s.type === 'rsu') {
        if (s.is102Track && s.monthsRemainingTo102 > 0) {
          hasLockedSelected = true;
        }
        const r = calculateRsuSaleTax({
          grant: s.grant,
          sharesToSell: qty,
          salePriceUSD: tickerSalePriceUSD,
          fxRate,
          saleDateISO: todayISO,
          salary: state.salary,
          config: state.taxConfig,
          force102Qualified: force102Mode,
        });
        grossILS += r.grossProceedsILS;
        ordinaryILS += r.ordinaryIncomeILS;
        capitalGainILS += r.capitalGainILS;
      } else {
        const lot = s.lot;
        const safeFxPurchase = lot.fxAtPurchase > 0 ? lot.fxAtPurchase : fxRate;
        const benefitBaseUSD =
          lot.offeringStartFMVUSD > 0 ? lot.offeringStartFMVUSD : lot.purchaseDateFMVUSD;
        const grossSale = qty * Math.max(0, tickerSalePriceUSD) * fxRate;
        const discountPerShareUSD = Math.max(0, benefitBaseUSD - lot.purchasePriceUSD);
        const discountBenefit = lot.benefitTaxPaid
          ? 0
          : qty * discountPerShareUSD * safeFxPurchase;
        const postDiff = qty * (Math.max(0, tickerSalePriceUSD) * fxRate - benefitBaseUSD * safeFxPurchase);
        grossILS += grossSale;
        ordinaryILS += discountBenefit;
        capitalGainILS += Math.max(0, postDiff);
      }
    }

    return { totals: { grossILS, ordinaryILS, capitalGainILS }, totalShares, hasLockedSelected };
  };

  const activeSplits = sumSplits(force102 ? true : undefined);
  const receipt = computeCombinedTax(activeSplits.totals, withdrawalFeeUSD, fxRate, state);

  const earlyCompare = activeSplits.hasLockedSelected
    ? {
        early: computeCombinedTax(sumSplits(false).totals, withdrawalFeeUSD, fxRate, state),
        wait: computeCombinedTax(sumSplits(true).totals, withdrawalFeeUSD, fxRate, state),
      }
    : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.simulator.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{t.simulator.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        {/* Left: Multi-grant selection + global controls */}
        <div className="space-y-4 lg:col-span-3">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">{t.simulator.selectSource}</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selectAll}
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                >
                  {t.simulator.selectAll}
                </button>
                <button
                  type="button"
                  onClick={clearAll}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                >
                  {t.simulator.clearAll}
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {sources.map((s) => {
                const qty = Math.max(0, Math.min(s.maxShares, allocations[s.key] ?? 0));
                const checked = qty > 0;
                const estGrossILS = qty * Math.max(0, getTickerPrice(s.ticker)) * fxRate;

                return (
                  <div
                    key={s.key}
                    className={`rounded-xl border p-3.5 transition ${
                      checked
                        ? 'border-indigo-300 bg-indigo-50/30'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex cursor-pointer items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={s.maxShares === 0}
                          onChange={() => toggleSource(s)}
                          className="h-4 w-4 rounded accent-indigo-600"
                        />
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            s.type === 'rsu'
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-teal-100 text-teal-700'
                          }`}
                        >
                          {s.type}
                        </span>
                        <span className="font-semibold text-slate-900">{s.ticker}</span>
                        <span className="text-xs text-slate-500">
                          {formatDate(s.dateISO, state.language)}
                        </span>
                        {s.type === 'rsu' && s.is102Track && (
                          s.is102Qualified ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              {t.overview.eligible}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                              <Clock className="h-3 w-3" />
                              {t.overview.lockedPrefix} ({s.monthsRemainingTo102} {t.overview.monthsLeft})
                            </span>
                          )
                        )}
                      </label>

                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        {s.maxShares} {sharesWord}
                      </span>
                    </div>

                    {/* Per-grant share slider & numeric input */}
                    {s.maxShares > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        <input
                          type="range"
                          min={0}
                          max={s.maxShares}
                          step={1}
                          value={qty}
                          onChange={(e) => setAllocation(s.key, Number(e.target.value), s.maxShares)}
                          className="min-w-[140px] flex-1"
                        />
                        <div className="flex shrink-0 items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={s.maxShares}
                            step={1}
                            value={qty}
                            onChange={(e) =>
                              setAllocation(s.key, Number(e.target.value), s.maxShares)
                            }
                            className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-sm font-semibold tabular-nums focus:border-indigo-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setAllocation(s.key, s.maxShares, s.maxShares)}
                            className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200"
                          >
                            {t.simulator.maxBtn}
                          </button>
                        </div>
                        <span
                          className={`w-24 shrink-0 text-end text-xs font-semibold tabular-nums ${
                            checked ? 'text-slate-700' : 'text-slate-400'
                          }`}
                        >
                          {formatMoney(estGrossILS, state.currency, fxRate)}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Per-ticker Price, Global Fee & 102 Toggle */}
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:grid-cols-2">
            {uniqueTickers.map(({ ticker }) => (
              <label key={ticker} className="block text-sm">
                <LabelWithInfo
                  label={
                    uniqueTickers.length > 1
                      ? `${t.simulator.salePrice} — ${ticker}`
                      : t.simulator.salePrice
                  }
                  tooltip={
                    state.language === 'he'
                      ? `מחיר המכירה המשוער למניה אחת של ${ticker} בדולר (למשל המחיר הנוכחי או מחיר יעד עתידי).`
                      : `Hypothetical sale price per share for ${ticker} in USD (e.g., current price or a future target).`
                  }
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={getTickerPrice(ticker)}
                  onChange={(e) => setTickerPrice(ticker, Number(e.target.value))}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
                />
              </label>
            ))}

            <label className="block text-sm">
              <LabelWithInfo
                label={t.simulator.withdrawalFee}
                tooltip={
                  state.language === 'he'
                    ? 'עמלת העברה בנקאית / משיכה חד-פעמית מהברוקר בדולר. מופחתת פעם אחת מהסכום המשולב בסימולטור בלבד.'
                    : 'One-time broker wire/withdrawal fee in USD. Deducted once from the combined proceeds exclusively in this simulator.'
                }
              />
              <input
                type="number"
                min={0}
                step={1}
                value={withdrawalFeeUSD}
                onChange={(e) => setWithdrawalFeeUSD(Math.max(0, Number(e.target.value)))}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
              />
              <span className="mt-1 block text-xs text-slate-500">{t.simulator.feeNote}</span>
            </label>

            {activeSplits.hasLockedSelected && (
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-3 sm:col-span-2">
                <span className="text-sm font-medium text-slate-700">{t.simulator.force102}</span>
                <input
                  type="checkbox"
                  checked={force102}
                  onChange={(e) => setForce102(e.target.checked)}
                  className="h-4 w-4 rounded accent-indigo-600"
                />
              </label>
            )}
          </div>
        </div>

        {/* Right: Combined Receipt */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-2">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">{t.simulator.breakdown}</h2>
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 tabular-nums">
                {activeSplits.totalShares} {sharesWord}
              </span>
            </div>

            {activeSplits.totalShares === 0 ? (
              <div className="mt-8 rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                {t.simulator.noSelected}
              </div>
            ) : (
              <div className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">{t.simulator.grossProceeds}</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatMoney(receipt.grossILS, state.currency, fxRate)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">{t.simulator.ordinaryTax}</span>
                  <span className="tabular-nums text-amber-700">
                    -{formatMoney(receipt.incomeTaxILS, state.currency, fxRate)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">{t.simulator.bituachLeumi}</span>
                  <span className="tabular-nums text-slate-700">
                    -{formatMoney(receipt.blILS, state.currency, fxRate)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">{t.simulator.cgt}</span>
                  <span className="tabular-nums text-indigo-700">
                    -{formatMoney(receipt.cgtILS, state.currency, fxRate)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">{t.simulator.masYesef}</span>
                  <span className="tabular-nums text-red-600">
                    -{formatMoney(receipt.masYesefILS, state.currency, fxRate)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-2">
                  <span className="text-slate-600">{t.simulator.fee}</span>
                  <span className="tabular-nums text-slate-700">
                    -{formatMoney(receipt.feeILS, state.currency, fxRate, 2)}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="mt-6 rounded-xl bg-emerald-50 p-4">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-xs font-semibold text-emerald-800">{t.simulator.netReceived}</p>
                <p className="mt-1 text-3xl font-bold text-emerald-700 tabular-nums">
                  {activeSplits.totalShares > 0
                    ? formatMoney(receipt.netILS, state.currency, fxRate)
                    : formatMoney(0, state.currency, fxRate)}
                </p>
                {activeSplits.totalShares > 0 && (
                  <p className="text-xs text-emerald-700/80 tabular-nums">
                    {formatSecondaryMoney(receipt.netILS, state.currency, fxRate)}
                  </p>
                )}
              </div>
              <div className="text-end">
                <p className="text-xs text-emerald-800">{t.simulator.effectiveRate}</p>
                <p className="text-xl font-bold text-emerald-700 tabular-nums">
                  {formatPct(activeSplits.totalShares > 0 ? receipt.effectivePct : 0)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Early vs Wait comparison across combined selected grants */}
      {earlyCompare && (
        <div className="rounded-2xl border border-indigo-200/80 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">{t.simulator.compareTitle}</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
              <p className="text-xs font-medium text-amber-800">{t.simulator.earlyLabel}</p>
              <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                {formatMoney(earlyCompare.early.netILS, state.currency, fxRate)}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
              <p className="text-xs font-medium text-emerald-800">{t.simulator.waitLabel}</p>
              <p className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
                {formatMoney(earlyCompare.wait.netILS, state.currency, fxRate)}
              </p>
            </div>
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
              <p className="text-xs font-medium text-indigo-800">{t.simulator.savedLabel}</p>
              <p className="mt-1 text-xl font-bold text-indigo-700 tabular-nums">
                +
                {formatMoney(
                  Math.max(0, earlyCompare.wait.netILS - earlyCompare.early.netILS),
                  state.currency,
                  fxRate
                )}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
