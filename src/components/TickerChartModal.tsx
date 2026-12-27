import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Loader2, TrendingDown, TrendingUp, X } from 'lucide-react';
import type { Language } from '../engine/types';
import {
  fetchTickerRangeSeries,
  type TickerChartRange,
  type TickerPricePoint,
} from '../services/stockService';
import { formatILS, formatPct, formatUSD } from '../utils/format';

interface TickerChartModalProps {
  open: boolean;
  ticker: string;
  companyName?: string;
  currentPriceUSD: number;
  fxRate: number;
  language: Language;
  stockProxyUrl?: string;
  onClose: () => void;
}

const RANGES: TickerChartRange[] = ['1D', '5D', '1M', '3M', '6M', '1Y', '5Y'];

function formatAxisLabel(ts: number, range: TickerChartRange, lang: Language): string {
  const dt = new Date(ts * 1000);
  const locale = lang === 'he' ? 'he-IL' : 'en-US';
  if (range === '1D') {
    return dt.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  }
  if (range === '5D') {
    return dt.toLocaleDateString(locale, { weekday: 'short', day: 'numeric' });
  }
  if (range === '5Y') {
    return dt.toLocaleDateString(locale, { month: 'short', year: '2-digit' });
  }
  return dt.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
}

function formatTooltipTimestamp(ts: number, range: TickerChartRange, lang: Language): string {
  const dt = new Date(ts * 1000);
  const locale = lang === 'he' ? 'he-IL' : 'en-US';
  if (range === '1D' || range === '5D') {
    return dt.toLocaleString(locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return dt.toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function TickerChartModal({
  open,
  ticker,
  companyName,
  currentPriceUSD,
  fxRate,
  language,
  stockProxyUrl,
  onClose,
}: TickerChartModalProps) {
  const isHe = language === 'he';
  const [range, setRange] = useState<TickerChartRange>('1M');
  const [points, setPoints] = useState<TickerPricePoint[]>([]);
  const [previousCloseUSD, setPreviousCloseUSD] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !ticker) return;

    let cancelled = false;
    setLoading(true);
    setError(false);

    fetchTickerRangeSeries(ticker, range, stockProxyUrl)
      .then((res) => {
        if (cancelled) return;
        setPoints(res.points);
        setPreviousCloseUSD(res.previousCloseUSD);
        setError(res.source !== 'live' || res.points.length === 0);
      })
      .catch(() => {
        if (!cancelled) {
          setPoints([]);
          setError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, ticker, range, stockProxyUrl]);

  const chartData = useMemo(
    () =>
      points.map((p) => ({
        ...p,
        label: formatAxisLabel(p.timestamp, range, language),
      })),
    [points, range, language]
  );

  if (!open) return null;

  const latestPriceUSD =
    points.length > 0 ? points[points.length - 1].priceUSD : currentPriceUSD;
  const baselineUSD =
    range === '1D' && previousCloseUSD !== null
      ? previousCloseUSD
      : points.length > 0
      ? points[0].priceUSD
      : latestPriceUSD;
  const deltaUSD = latestPriceUSD - baselineUSD;
  const deltaPct = baselineUSD > 0 ? (deltaUSD / baselineUSD) * 100 : 0;
  const isPositive = deltaUSD >= 0;
  const strokeColor = isPositive ? '#10B981' : '#F43F5E';
  const gradId = isPositive ? 'tickerChartPosGrad' : 'tickerChartNegGrad';

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-3 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${ticker} ${isHe ? 'גרף מחיר' : 'price chart'}`}
      onClick={onClose}
    >
      <div
        className="mx-auto w-full max-w-[min(100%,42rem)] rounded-md border border-slate-200 bg-white p-4 shadow-xl sm:p-5 dark:border-slate-700 dark:bg-[#0e141b]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-700/80">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {ticker}
              </h3>
              {companyName && (
                <span className="truncate text-xs text-slate-500">
                  <bdi>{companyName}</bdi>
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
              <span className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
                {formatUSD(latestPriceUSD, 2)}
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                {formatILS(latestPriceUSD * fxRate, 2)}
              </span>
              {!loading && !error && points.length >= 2 && (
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
                  {formatUSD(deltaUSD, 2)} ({isPositive ? '+' : ''}
                  {formatPct(deltaPct)})
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isHe ? 'סגור' : 'Close'}
            className="shrink-0 rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Range Switcher (1D min -> 5Y max) */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div
            dir="ltr"
            className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5"
          >
            {RANGES.map((r) => (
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
          <span className="text-[11px] text-slate-500">
            {isHe ? 'טווח: יום אחד עד 5 שנים' : 'Range: 1 day – 5 years'}
          </span>
        </div>

        {/* Chart Body */}
        <div dir="ltr" className="mt-4 h-64 w-full sm:h-72">
          {loading ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
              {isHe ? 'טוען נתוני מחיר...' : 'Loading price history...'}
            </div>
          ) : error ? (
            <div className="flex h-full items-center justify-center rounded-md border border-dashed border-slate-200 px-4 text-center text-xs text-slate-500 dark:border-slate-700">
              {isHe
                ? 'לא ניתן היה לטעון נתוני גרף עבור טיקר זה כרגע.'
                : 'Unable to load chart data for this ticker right now.'}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="tickerChartPosGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="tickerChartNegGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#F43F5E" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148,163,184,0.16)"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#7c8fa1' }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={34}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tickFormatter={(v) => `$${Number(v).toFixed(0)}`}
                  tick={{ fontSize: 11, fill: '#7c8fa1' }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  wrapperStyle={{ zIndex: 60, pointerEvents: 'none' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const p = payload[0].payload as TickerPricePoint;
                    return (
                      <div
                        dir={isHe ? 'rtl' : 'ltr'}
                        className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow-xl dark:border-slate-700 dark:bg-[#0e141b]"
                      >
                        <p className="font-medium text-slate-500">
                          {formatTooltipTimestamp(p.timestamp, range, language)}
                        </p>
                        <p className="mt-1 text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                          {formatUSD(p.priceUSD, 2)}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {formatILS(p.priceUSD * fxRate, 2)}
                        </p>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="priceUSD"
                  stroke={strokeColor}
                  strokeWidth={2}
                  fill={`url(#${gradId})`}
                  dot={false}
                  activeDot={{ r: 4, fill: strokeColor, stroke: '#0e141b', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
