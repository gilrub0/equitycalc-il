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
  totalILS: number;
  rsuILS: number;
  esppILS: number;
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

function formatCompactMoney(amountILS: number, currency: 'ILS' | 'USD', fxRate: number): string {
  const val = currency === 'USD' ? (fxRate > 0 ? amountILS / fxRate : 0) : amountILS;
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

  // Fetch daily closing prices for each unique ticker
  useEffect(() => {
    if (!startDateISO || tickers.length === 0) return;

    let cancelled = false;
    setLoading(true);
    setFetchError(false);

    Promise.all(
      tickers.map((t) => fetchDailyHistory(t, startDateISO, todayISO, state.stockProxyUrl))
    )
      .then((results) => {
        if (cancelled) return;
        const nextMap: Record<string, Record<string, number>> = {};
        let anyLive = false;
        for (const r of results) {
          nextMap[r.ticker] = r.closesByDate;
          if (r.source === 'live') anyLive = true;
        }
        setHistoryMap(nextMap);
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
  }, [tickers, startDateISO, todayISO, state.stockProxyUrl]);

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

      let rsuUSD = 0;
      let esppUSD = 0;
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
          rsuUSD += heldShares * price;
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
          esppUSD += l.sharesPurchased * price;
        }
      }

      const rsuILS = Math.round(rsuUSD * fxRate);
      const esppILS = Math.round(esppUSD * fxRate);
      const totalILS = rsuILS + esppILS;

      // Trim leading days before any unsold shares are held
      if (points.length > 0 || totalILS > 0 || isToday) {
        points.push({
          dateISO: cursor,
          label: formatShortDate(cursor, state.language),
          totalILS,
          rsuILS,
          esppILS,
          rsuShares,
          esppShares,
        });
      }

      cursor = addDaysISO(cursor, 1);
      safety++;
    }

    return points;
  }, [startDateISO, todayISO, tickers, historyMap, fallbackPrices, state.rsuGrants, state.esppLots, fxRate, state.language]);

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

  const firstPoint = visibleSeries[0];
  const lastPoint = visibleSeries[visibleSeries.length - 1];
  const deltaILS = firstPoint && lastPoint ? lastPoint.totalILS - firstPoint.totalILS : 0;
  const deltaPct =
    firstPoint && firstPoint.totalILS > 0 ? (deltaILS / firstPoint.totalILS) * 100 : 0;
  const isPositive = deltaILS >= 0;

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
                {formatMoney(deltaILS, state.currency, fxRate)} (
                {isPositive ? '+' : ''}
                {formatPct(deltaPct)})
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {isHe
              ? 'מחושב יומית לפי תאריכי הבשלה, רכישות ESPP ומחיר סגירה היסטורי'
              : 'Daily series based on vesting dates, ESPP purchases, and historical closing prices'}
            {hasSoldShares
              ? isHe
                ? ' (לא כולל מניות שנמכרו, לפי FIFO)'
                : ' (sold shares excluded, FIFO)'
              : ''}
          </p>
        </div>

        {/* Range Switcher */}
        <div className="inline-flex self-start rounded-md border border-slate-200 bg-slate-100 p-0.5 sm:self-auto">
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

      <div className="mt-4 h-72 w-full">
        {loading ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
            {isHe ? 'טוען היסטוריית מחירים...' : 'Loading daily price history...'}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={visibleSeries}
              margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="portfolioTotalGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0.01} />
                </linearGradient>
                <linearGradient id="portfolioEsppGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.2} />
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
                tickFormatter={(v) => formatCompactMoney(Number(v), state.currency, fxRate)}
                tick={{ fontSize: 11, fill: '#7c8fa1' }}
                axisLine={false}
                tickLine={false}
                width={62}
              />
              <Tooltip
                wrapperStyle={{ zIndex: 50, pointerEvents: 'none' }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const p = payload[0].payload as ChartPoint;
                  return (
                    <div className="min-w-[190px] rounded-md border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-xl dark:border-slate-700 dark:bg-[#0e141b]">
                      <p className="border-b border-slate-100 pb-1.5 font-semibold text-slate-900 dark:border-slate-700 dark:text-slate-100">
                        {formatDate(p.dateISO, state.language)}
                      </p>
                      <div className="mt-1.5 space-y-1">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-500">
                            {isHe ? 'סה"כ שווי' : 'Total Value'}
                          </span>
                          <span className="font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                            {formatMoney(p.totalILS, state.currency, fxRate)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-slate-500">RSU ({p.rsuShares})</span>
                          <span className="font-medium text-slate-900 tabular-nums dark:text-slate-100">
                            {formatMoney(p.rsuILS, state.currency, fxRate)}
                          </span>
                        </div>
                        {hasEspp && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-500">ESPP ({p.esppShares})</span>
                            <span className="font-medium text-teal-600 tabular-nums dark:text-cyan-400">
                              {formatMoney(p.esppILS, state.currency, fxRate)}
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
                dataKey="totalILS"
                stroke="#10B981"
                strokeWidth={2}
                fill="url(#portfolioTotalGrad)"
                dot={false}
                activeDot={{ r: 4, fill: '#10B981', stroke: '#0e141b', strokeWidth: 2 }}
              />
              {hasEspp && (
                <Area
                  type="monotone"
                  dataKey="esppILS"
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
