import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Loader2, TrendingDown, TrendingUp } from 'lucide-react';
import {
  calculateIncrementalBituachLeumi,
  calculateIncrementalIncomeTax,
  calculateIncrementalMasYesef,
  calculateRsuSaleTax,
  getCurrentMonthlySalaryILS,
} from '../engine/taxEngine';
import type { AppState } from '../engine/types';
import {
  addMonthsISO,
  calculateVesting,
  DEFAULT_VESTING_SCHEDULE,
  getVestingEvents,
} from '../engine/vesting';
import { fetchDailyHistory } from '../services/stockService';
import { formatDate, formatMoney, formatPct } from '../utils/format';

interface PortfolioValueChartProps {
  state: AppState;
  fxRate: number;
}

type RangeKey = '1M' | '3M' | '6M' | '1Y' | 'ALL';

interface ChartPoint {
  dateISO: string;
  label: string;
  dayFxRate: number;
  totalILS: number;
  netILS: number;
  rsuILS: number;
  esppILS: number;
  totalDisplay: number;
  netDisplay: number;
  rsuDisplay: number;
  esppDisplay: number;
  rsuShares: number;
  esppShares: number;
}

/** Pure UTC day addition for YYYY-MM-DD (avoids local DST skips/duplicates). */
function addDaysISO(dateISO: string, days: number): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function formatShortDate(dateISO: string, lang: 'en' | 'he'): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function formatCompactMoney(val: number, currency: 'ILS' | 'USD'): string {
  const sym = currency === 'USD' ? '$' : '₪';
  if (Math.abs(val) >= 1_000_000) return `${sym}${(val / 1_000_000).toFixed(1)}M`;
  if (Math.abs(val) >= 1_000) return `${sym}${Math.round(val / 1_000)}K`;
  return `${sym}${Math.round(val)}`;
}

export function PortfolioValueChart({ state, fxRate }: PortfolioValueChartProps) {
  const isHe = state.language === 'he';
  const todayISO = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [range, setRange] = useState<RangeKey>('ALL');
  const [historyMap, setHistoryMap] = useState<Record<string, Record<string, number>>>({});
  const [fxHistoryMap, setFxHistoryMap] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(false);

  // Determine unique tickers and earliest relevant event date (first vest or ESPP purchase)
  const { tickers, fallbackPrices, startDateISO, hasSoldShares, hasEspp } = useMemo(() => {
    const tickerSet = new Set<string>();
    const fallbacks: Record<string, number> = {};
    let earliest = todayISO;
    let foundEvent = false;
    let soldAny = false;

    for (const g of state.rsuGrants) {
      const sym = g.ticker.trim().toUpperCase();
      if (!sym) continue;
      if ((g.soldShares ?? 0) > 0) soldAny = true;
      tickerSet.add(sym);
      if (!(sym in fallbacks) && g.currentPriceUSD > 0) {
        fallbacks[sym] = g.currentPriceUSD;
      }
      const schedule = g.vestingSchedule ?? DEFAULT_VESTING_SCHEDULE;
      const events = getVestingEvents(schedule);
      if (events.length > 0) {
        const firstVestDate = addMonthsISO(
          g.vestingStartDate || g.grantDate,
          events[0].monthOffset
        );
        if (firstVestDate <= todayISO && (!foundEvent || firstVestDate < earliest)) {
          earliest = firstVestDate;
          foundEvent = true;
        }
      }
    }

    for (const l of state.esppLots) {
      const sym = l.ticker.trim().toUpperCase();
      if (!sym) continue;
      tickerSet.add(sym);
      if (!(sym in fallbacks) && l.currentPriceUSD > 0) {
        fallbacks[sym] = l.currentPriceUSD;
      }
      if (l.purchaseDate && l.purchaseDate <= todayISO && (!foundEvent || l.purchaseDate < earliest)) {
        earliest = l.purchaseDate;
        foundEvent = true;
      }
    }

    return {
      tickers: Array.from(tickerSet),
      fallbackPrices: fallbacks,
      startDateISO: foundEvent ? earliest : null,
      hasSoldShares: soldAny,
      hasEspp: state.esppLots.length > 0,
    };
  }, [state.rsuGrants, state.esppLots, todayISO]);

  // Fetch daily closing prices for each unique ticker plus historical USD/ILS (ILS=X)
  useEffect(() => {
    if (!startDateISO || tickers.length === 0) return;

    let cancelled = false;
    setLoading(true);
    setFetchError(false);

    Promise.all([
      ...tickers.map((t) => fetchDailyHistory(t, startDateISO, todayISO)),
      fetchDailyHistory('ILS=X', startDateISO, todayISO),
    ])
      .then((results) => {
        if (cancelled) return;
        const fxResult = results[results.length - 1];
        const tickerResults = results.slice(0, -1);
        const nextMap: Record<string, Record<string, number>> = {};
        let anyLive = false;
        for (const r of tickerResults) {
          nextMap[r.ticker] = r.closesByDate;
          if (r.source === 'live') anyLive = true;
        }
        setHistoryMap(nextMap);
        setFxHistoryMap(fxResult.closesByDate);
        setFetchError(!anyLive);
      })
      .catch(() => {
        if (!cancelled) setFetchError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tickers, startDateISO, todayISO]);

  // Build daily portfolio value series from startDateISO through todayISO
  const fullSeries: ChartPoint[] = useMemo(() => {
    if (!startDateISO || tickers.length === 0) return [];

    // Pre-seed each ticker's last known price from the earliest available close <= startDateISO
    const lastPrice: Record<string, number> = {};
    for (const sym of tickers) {
      const closes = historyMap[sym] ?? {};
      const sortedDates = Object.keys(closes).sort();
      let seed = fallbackPrices[sym] ?? 0;
      for (const d of sortedDates) {
        if (d <= startDateISO) {
          seed = closes[d];
        } else {
          if (seed === 0) seed = closes[d];
          break;
        }
      }
      lastPrice[sym] = seed;
    }

    // Pre-seed last known USD/ILS rate from earliest close <= startDateISO
    const fxSortedDates = Object.keys(fxHistoryMap).sort();
    let lastFxRate = fxRate;
    let foundFxSeed = false;
    for (const d of fxSortedDates) {
      const rate = fxHistoryMap[d];
      if (!(typeof rate === 'number' && rate > 1 && rate < 10)) continue;
      if (d <= startDateISO) {
        lastFxRate = rate;
        foundFxSeed = true;
      } else {
        if (!foundFxSeed) lastFxRate = rate;
        break;
      }
    }

    const monthlySalaryForBL = getCurrentMonthlySalaryILS(state.salary);
    const points: ChartPoint[] = [];
    let cursor = startDateISO;
    let safety = 0;
    const maxDays = 3650; // 10-year safety cap

    while (cursor <= todayISO && safety < maxDays) {
      const isToday = cursor === todayISO;
      // Advance carried-forward prices for each ticker
      for (const sym of tickers) {
        const c = historyMap[sym]?.[cursor];
        if (typeof c === 'number' && c > 0) {
          lastPrice[sym] = c;
        }
      }
      // Advance carried-forward historical USD/ILS rate
      const fxClose = fxHistoryMap[cursor];
      if (typeof fxClose === 'number' && fxClose > 1 && fxClose < 10) {
        lastFxRate = fxClose;
      }
      // Use the active FX rate on today so the latest point matches Overview KPIs exactly
      const dayFxRate = isToday ? fxRate : lastFxRate;

      let rsuGrossILS = 0;
      let esppGrossILS = 0;
      let totalOrdinaryILS = 0;
      let totalCapitalGainILS = 0;
      let rsuShares = 0;
      let esppShares = 0;

      for (const g of state.rsuGrants) {
        const sym = g.ticker.trim().toUpperCase();
        const price =
          isToday && g.currentPriceUSD > 0
            ? g.currentPriceUSD
            : (lastPrice[sym] ?? g.currentPriceUSD ?? 0);
        const schedule = g.vestingSchedule ?? DEFAULT_VESTING_SCHEDULE;
        const v = calculateVesting(g.vestingStartDate || g.grantDate, g.totalShares, schedule, cursor);
        const heldShares = Math.max(0, v.vestedShares - (g.soldShares || 0));
        if (heldShares > 0) {
          rsuShares += heldShares;
          const r = calculateRsuSaleTax({
            grant: { ...g, vestedShares: heldShares },
            sharesToSell: heldShares,
            salePriceUSD: price,
            fxRate: dayFxRate,
            saleDateISO: cursor,
            salary: state.salary,
            config: state.taxConfig,
          });
          rsuGrossILS += r.grossProceedsILS;
          totalOrdinaryILS += r.ordinaryIncomeILS;
          totalCapitalGainILS += r.capitalGainILS;
        }
      }

      for (const l of state.esppLots) {
        if (!l.purchaseDate || l.purchaseDate > cursor) continue;
        const sym = l.ticker.trim().toUpperCase();
        const price =
          isToday && l.currentPriceUSD > 0
            ? l.currentPriceUSD
            : (lastPrice[sym] ?? l.currentPriceUSD ?? 0);
        if (l.sharesPurchased > 0) {
          esppShares += l.sharesPurchased;
          const safeFxPurchase =
            l.fxAtPurchase > 0 ? l.fxAtPurchase : fxHistoryMap[l.purchaseDate] ?? dayFxRate;
          const benefitBaseUSD =
            l.offeringStartFMVUSD > 0 ? l.offeringStartFMVUSD : l.purchaseDateFMVUSD;
          const grossSale = l.sharesPurchased * Math.max(0, price) * dayFxRate;
          const discountBenefit = l.benefitTaxPaid
            ? 0
            : l.sharesPurchased * Math.max(0, benefitBaseUSD - l.purchasePriceUSD) * safeFxPurchase;
          const postDiff =
            l.sharesPurchased * (Math.max(0, price) * dayFxRate - benefitBaseUSD * safeFxPurchase);
          esppGrossILS += grossSale;
          totalOrdinaryILS += discountBenefit;
          totalCapitalGainILS += Math.max(0, postDiff);
        }
      }

      const rawTotalILS = rsuGrossILS + esppGrossILS;
      const rsuILS = Math.round(rsuGrossILS);
      const esppILS = Math.round(esppGrossILS);
      const totalILS = Math.round(rawTotalILS);

      let netILS = 0;
      if (rawTotalILS > 0) {
        const incTax = calculateIncrementalIncomeTax(state.salary, totalOrdinaryILS, state.taxConfig);
        const blTax = calculateIncrementalBituachLeumi(
          monthlySalaryForBL,
          totalOrdinaryILS,
          state.taxConfig
        );
        const cgtTax = totalCapitalGainILS * state.taxConfig.capitalGainsRate;
        const masYesef = calculateIncrementalMasYesef(
          state.salary,
          totalOrdinaryILS,
          totalCapitalGainILS,
          state.taxConfig
        );
        netILS = Math.round(Math.max(0, rawTotalILS - (incTax + blTax + cgtTax + masYesef)));
      }

      // Trim leading days before any unsold shares are held
      if (points.length > 0 || totalILS > 0 || isToday) {
        const safeDayFx = dayFxRate > 0 ? dayFxRate : 1;
        const toDisplay = (ils: number) =>
          state.currency === 'USD' ? Math.round(ils / safeDayFx) : Math.round(ils);
        points.push({
          dateISO: cursor,
          label: formatShortDate(cursor, state.language),
          dayFxRate,
          totalILS,
          netILS,
          rsuILS,
          esppILS,
          totalDisplay: toDisplay(rawTotalILS),
          netDisplay: toDisplay(netILS),
          rsuDisplay: toDisplay(rsuGrossILS),
          esppDisplay: toDisplay(esppGrossILS),
          rsuShares,
          esppShares,
        });
      }

      cursor = addDaysISO(cursor, 1);
      safety++;
    }

    return points;
  }, [startDateISO, todayISO, tickers, historyMap, fxHistoryMap, fallbackPrices, state.rsuGrants, state.esppLots, state.salary, state.taxConfig, fxRate, state.currency, state.language]);

  const visibleSeries = useMemo(() => {
    if (range === 'ALL' || fullSeries.length === 0) return fullSeries;
    const daysMap: Record<Exclude<RangeKey, 'ALL'>, number> = {
      '1M': 30,
      '3M': 90,
      '6M': 180,
      '1Y': 365,
    };
    const cutoff = addDaysISO(todayISO, -daysMap[range]);
    const filtered = fullSeries.filter((p) => p.dateISO >= cutoff);
    return filtered.length >= 2 ? filtered : fullSeries;
  }, [fullSeries, range, todayISO]);

  if (!startDateISO || tickers.length === 0) {
    return null;
  }

  const formatActive = (val: number) =>
    state.currency === 'USD'
      ? formatMoney(val * fxRate, 'USD', fxRate)
      : formatMoney(val, 'ILS', fxRate);

  const firstPoint = visibleSeries[0];
  const lastPoint = visibleSeries[visibleSeries.length - 1];
  const deltaDisplay =
    firstPoint && lastPoint ? lastPoint.totalDisplay - firstPoint.totalDisplay : 0;
  const deltaPct =
    firstPoint && firstPoint.totalDisplay > 0 ? (deltaDisplay / firstPoint.totalDisplay) * 100 : 0;
  const isPositive = deltaDisplay >= 0;

  const ranges: RangeKey[] = ['1M', '3M', '6M', '1Y', 'ALL'];

  return (
    <div className="rounded-md border border-slate-200/80 bg-white p-5 shadow-xs">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-semibold text-slate-900">
              {isHe ? 'שווי תיק יומי לאורך זמן' : 'Daily Portfolio Value'}
            </h2>
            {!loading && visibleSeries.length >= 2 && (
              <span
                className={`inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-xs font-semibold tabular-nums ${
                  isPositive
                    ? 'bg-emerald-50 text-emerald-700 dark:text-emerald-400'
                    : 'bg-red-50 text-red-700 dark:text-red-400'
                }`}
              >
                {isPositive ? (
                  <TrendingUp className="h-3 w-3" />
                ) : (
                  <TrendingDown className="h-3 w-3" />
                )}
                {isPositive ? '+' : ''}
                {formatActive(deltaDisplay)} (
                {isPositive ? '+' : ''}
                {formatPct(deltaPct)})
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {state.currency === 'ILS'
              ? isHe
                ? 'מחושב יומית לפי תאריכי הבשלה, רכישות ESPP, מחירי סגירה ושער דולר/שקל היסטוריים'
                : 'Daily series based on vesting dates, ESPP purchases, and historical closing prices & USD/ILS rates'
              : isHe
              ? 'מחושב יומית בדולר לפי תאריכי הבשלה, רכישות ESPP ומחירי סגירה היסטוריים'
              : 'Daily series in USD based on vesting dates, ESPP purchases, and historical closing prices'}
            {hasSoldShares
              ? isHe
                ? ' (לא כולל מניות שנמכרו, לפי FIFO)'
                : ' (sold shares excluded, FIFO)'
              : ''}
          </p>
        </div>

        {/* Range Switcher */}
        <div
          dir="ltr"
          className="inline-flex self-start rounded-md border border-slate-200 bg-slate-100 p-0.5 sm:self-auto"
        >
          {ranges.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`rounded-sm px-2.5 py-1 text-xs font-semibold transition ${
                range === r
                  ? 'bg-white text-emerald-600 shadow-xs dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {fetchError && (
        <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          {isHe
            ? 'לא ניתן היה למשוך נתוני עבר מהפרוקסי — מוצג חישוב לפי המחיר הנוכחי.'
            : 'Historical prices were unavailable — showing curve using current saved prices.'}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-slate-400" />
          {isHe ? 'שווי ברוטו' : 'Total Gross'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-emerald-500" />
          {isHe ? 'שווי נטו משוער' : 'Est. Net'}
        </span>
        {hasEspp && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-2 border-dashed border-cyan-500" />
            ESPP
          </span>
        )}
      </div>

      <div dir="ltr" className="mt-2 h-72 w-full">
        {loading ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
            {isHe ? 'טוען היסטוריית מחירים...' : 'Loading daily price history...'}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              key={state.currency}
              data={visibleSeries}
              margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="portfolioTotalGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#94A3B8" stopOpacity={0.18} />
                  <stop offset="95%" stopColor="#94A3B8" stopOpacity={0.01} />
                </linearGradient>
                <linearGradient id="portfolioNetGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="portfolioEsppGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.18} />
                  <stop offset="95%" stopColor="#06B6D4" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#7c8fa1' }}
                axisLine={false}
                tickLine={false}
                minTickGap={36}
              />
              <YAxis
                tickFormatter={(v) => formatCompactMoney(Number(v), state.currency)}
                tick={{ fontSize: 11, fill: '#7c8fa1' }}
                axisLine={false}
                tickLine={false}
                width={68}
              />
              <Tooltip
                wrapperStyle={{ zIndex: 50, pointerEvents: 'none' }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const p = payload[0].payload as ChartPoint;
                  return (
                    <div
                      dir={isHe ? 'rtl' : 'ltr'}
                      className="min-w-[205px] rounded-md border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-xl dark:border-slate-700 dark:bg-[#0e141b]"
                    >
                      <p className="border-b border-slate-100 pb-1.5 font-semibold text-slate-900 dark:border-slate-700 dark:text-slate-100">
                        {formatDate(p.dateISO, state.language)}
                      </p>
                      <div className="mt-1.5 space-y-1">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-500">
                            {isHe ? 'סה"כ ברוטו' : 'Total Gross'}
                          </span>
                          <span className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                            {formatActive(p.totalDisplay)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-500">
                            {isHe ? 'נטו משוער' : 'Est. Net'}
                          </span>
                          <span className="font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                            {formatActive(p.netDisplay)}
                          </span>
                        </div>
                        <div className="my-1 border-t border-slate-100 dark:border-slate-700/70" />
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-500">RSU ({p.rsuShares})</span>
                          <span className="font-medium text-slate-700 tabular-nums dark:text-slate-300">
                            {formatActive(p.rsuDisplay)}
                          </span>
                        </div>
                        {hasEspp && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-500">ESPP ({p.esppShares})</span>
                            <span className="font-medium text-teal-600 tabular-nums dark:text-cyan-400">
                              {formatActive(p.esppDisplay)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="totalDisplay"
                stroke="#94A3B8"
                strokeWidth={1.75}
                fill="url(#portfolioTotalGrad)"
                dot={false}
                activeDot={{ r: 3.5, fill: '#94A3B8', stroke: '#0e141b', strokeWidth: 1.5 }}
              />
              <Area
                type="monotone"
                dataKey="netDisplay"
                stroke="#10B981"
                strokeWidth={2}
                fill="url(#portfolioNetGrad)"
                dot={false}
                activeDot={{ r: 4, fill: '#10B981', stroke: '#0e141b', strokeWidth: 2 }}
              />
              {hasEspp && (
                <Area
                  type="monotone"
                  dataKey="esppDisplay"
                  stroke="#06B6D4"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  fill="url(#portfolioEsppGrad)"
                  dot={false}
                  activeDot={{ r: 3, fill: '#06B6D4', stroke: '#0e141b', strokeWidth: 1.5 }}
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
