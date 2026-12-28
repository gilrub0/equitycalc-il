/**
 * Stock ticker lookup service (browser-safe via the baked-in Cloudflare Worker proxy).
 * Returns official company name, live price, and 30-trading-day average before grant date.
 */

export interface TickerQuoteResult {
  ticker: string;
  companyName: string | null;
  currentPriceUSD: number | null;
  source: 'live' | 'none';
}

export interface Avg30Result {
  avgPriceUSD: number | null;
  tradingDaysUsed: number;
}

const STOCK_PROXY_URL = 'https://equitycalc-proxy.gilrub0.workers.dev';

async function fetchYahooChart(
  pathWithQuery: string,
  timeoutMs = 7000
): Promise<unknown | null> {
  const url = `${STOCK_PROXY_URL}?path=${encodeURIComponent(pathWithQuery)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = await res.json();
    if (json && typeof json === 'object' && 'chart' in json) {
      return json;
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
  return null;
}

/**
 * Fetches company name and current stock price for a ticker via the proxy.
 */
export async function lookupTickerQuote(ticker: string): Promise<TickerQuoteResult> {
  const sym = ticker.trim().toUpperCase();
  if (!sym) return { ticker: '', companyName: null, currentPriceUSD: null, source: 'none' };

  const data = (await fetchYahooChart(
    `${encodeURIComponent(sym)}?range=5d&interval=1d`
  )) as {
    chart?: {
      result?: Array<{
        meta?: {
          longName?: string;
          shortName?: string;
          regularMarketPrice?: number;
        };
      }>;
    };
  } | null;

  const meta = data?.chart?.result?.[0]?.meta;
  if (meta) {
    const price =
      typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
        ? Number(meta.regularMarketPrice.toFixed(2))
        : null;
    const name = meta.longName || meta.shortName || null;
    return {
      ticker: sym,
      companyName: name,
      currentPriceUSD: price,
      source: 'live',
    };
  }

  return {
    ticker: sym,
    companyName: null,
    currentPriceUSD: null,
    source: 'none',
  };
}

/**
 * Fetches live USD -> ILS exchange rate via the same Yahoo Finance proxy using symbol ILS=X.
 * Falls back gracefully to null if offline or unreachable.
 */
export async function fetchLiveUsdIlsRate(): Promise<number | null> {
  const data = (await fetchYahooChart('ILS=X?range=5d&interval=1d')) as {
    chart?: {
      result?: Array<{
        meta?: {
          regularMarketPrice?: number;
        };
      }>;
    };
  } | null;

  const rate = data?.chart?.result?.[0]?.meta?.regularMarketPrice;
  if (typeof rate === 'number' && Number.isFinite(rate) && rate > 1 && rate < 10) {
    return Number(rate.toFixed(4));
  }
  return null;
}

/**
 * Fetches the 30-trading-day average closing price strictly prior to grantDateISO.
 */
export async function fetch30DayAvgBeforeGrant(
  ticker: string,
  grantDateISO: string
): Promise<Avg30Result> {
  const sym = ticker.trim().toUpperCase();
  if (!sym || !grantDateISO) return { avgPriceUSD: null, tradingDaysUsed: 0 };

  const grantTime = new Date(`${grantDateISO}T00:00:00Z`).getTime();
  if (Number.isNaN(grantTime)) return { avgPriceUSD: null, tradingDaysUsed: 0 };

  const period2 = Math.floor(grantTime / 1000);
  const period1 = period2 - 75 * 86400;

  const data = (await fetchYahooChart(
    `${encodeURIComponent(sym)}?period1=${period1}&period2=${period2}&interval=1d`
  )) as {
    chart?: {
      result?: Array<{
        timestamp?: number[];
        indicators?: {
          quote?: Array<{ close?: Array<number | null> }>;
        };
      }>;
    };
  } | null;

  const result = data?.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const closes = result?.indicators?.quote?.[0]?.close ?? [];

  const validCloses: number[] = [];
  for (let i = 0; i < closes.length; i++) {
    const c = closes[i];
    const ts = timestamps[i];
    if (typeof c === 'number' && Number.isFinite(c) && c > 0 && ts < period2) {
      validCloses.push(c);
    }
  }

  if (validCloses.length === 0) {
    return { avgPriceUSD: null, tradingDaysUsed: 0 };
  }

  const last30 = validCloses.slice(-30);
  const avg = last30.reduce((sum, v) => sum + v, 0) / last30.length;
  return {
    avgPriceUSD: Number(avg.toFixed(2)),
    tradingDaysUsed: last30.length,
  };
}

export interface DailyHistoryResult {
  ticker: string;
  /** Map of YYYY-MM-DD (UTC trading date) -> closing price in USD */
  closesByDate: Record<string, number>;
  source: 'live' | 'none';
}

const historyCache = new Map<string, DailyHistoryResult>();

/**
 * Fetches daily closing prices for a ticker between startDateISO and endDateISO (inclusive).
 * Results are cached in memory per session so switching tabs/currencies is instant.
 */
export async function fetchDailyHistory(
  ticker: string,
  startDateISO: string,
  endDateISO: string
): Promise<DailyHistoryResult> {
  const sym = ticker.trim().toUpperCase();
  if (!sym || !startDateISO || !endDateISO) {
    return { ticker: sym, closesByDate: {}, source: 'none' };
  }

  const cacheKey = `${sym}|${startDateISO}|${endDateISO}`;
  const cached = historyCache.get(cacheKey);
  if (cached) return cached;

  const startMs = new Date(`${startDateISO}T00:00:00Z`).getTime();
  const endMs = new Date(`${endDateISO}T23:59:59Z`).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return { ticker: sym, closesByDate: {}, source: 'none' };
  }

  // Fetch a few extra days prior so we can carry forward a price on day 1 if it's a weekend/holiday
  const period1 = Math.floor(startMs / 1000) - 10 * 86400;
  const period2 = Math.floor(endMs / 1000) + 86400;

  const data = (await fetchYahooChart(
    `${encodeURIComponent(sym)}?period1=${period1}&period2=${period2}&interval=1d`,
    10000
  )) as {
    chart?: {
      result?: Array<{
        timestamp?: number[];
        indicators?: {
          quote?: Array<{ close?: Array<number | null> }>;
        };
      }>;
    };
  } | null;

  const result = data?.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const closes = result?.indicators?.quote?.[0]?.close ?? [];

  const closesByDate: Record<string, number> = {};
  for (let i = 0; i < closes.length; i++) {
    const c = closes[i];
    const ts = timestamps[i];
    if (typeof c === 'number' && Number.isFinite(c) && c > 0 && typeof ts === 'number') {
      const dateISO = new Date(ts * 1000).toISOString().slice(0, 10);
      closesByDate[dateISO] = Number(c.toFixed(4));
    }
  }

  const out: DailyHistoryResult = {
    ticker: sym,
    closesByDate,
    source: Object.keys(closesByDate).length > 0 ? 'live' : 'none',
  };
  if (out.source === 'live') {
    historyCache.set(cacheKey, out);
  }
  return out;
}

export type TickerChartRange = '1D' | '5D' | '1M' | '3M' | '6M' | '1Y' | '5Y';

export interface TickerPricePoint {
  timestamp: number; // Unix seconds
  priceUSD: number;
}

export interface TickerRangeSeriesResult {
  ticker: string;
  range: TickerChartRange;
  points: TickerPricePoint[];
  previousCloseUSD: number | null;
  source: 'live' | 'none';
}

const rangeConfig: Record<TickerChartRange, { range: string; interval: string }> = {
  '1D': { range: '1d', interval: '5m' },
  '5D': { range: '5d', interval: '30m' },
  '1M': { range: '1mo', interval: '1d' },
  '3M': { range: '3mo', interval: '1d' },
  '6M': { range: '6mo', interval: '1d' },
  '1Y': { range: '1y', interval: '1d' },
  '5Y': { range: '5y', interval: '1wk' },
};

const rangeCache = new Map<string, TickerRangeSeriesResult>();

/**
 * Fetches price series for a ticker over a preset range (1D minimum up to 5Y maximum).
 * Cached in memory per session so switching between ranges is instant.
 */
export async function fetchTickerRangeSeries(
  ticker: string,
  rangeKey: TickerChartRange
): Promise<TickerRangeSeriesResult> {
  const sym = ticker.trim().toUpperCase();
  if (!sym) {
    return { ticker: '', range: rangeKey, points: [], previousCloseUSD: null, source: 'none' };
  }

  const cacheKey = `${sym}|${rangeKey}`;
  const cached = rangeCache.get(cacheKey);
  if (cached) return cached;

  const { range, interval } = rangeConfig[rangeKey];
  const data = (await fetchYahooChart(
    `${encodeURIComponent(sym)}?range=${range}&interval=${interval}`,
    10000
  )) as {
    chart?: {
      result?: Array<{
        meta?: {
          chartPreviousClose?: number;
          previousClose?: number;
        };
        timestamp?: number[];
        indicators?: {
          quote?: Array<{ close?: Array<number | null> }>;
        };
      }>;
    };
  } | null;

  const result = data?.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const closes = result?.indicators?.quote?.[0]?.close ?? [];
  const prevCloseRaw = result?.meta?.chartPreviousClose ?? result?.meta?.previousClose;
  const previousCloseUSD =
    typeof prevCloseRaw === 'number' && Number.isFinite(prevCloseRaw) && prevCloseRaw > 0
      ? Number(prevCloseRaw.toFixed(4))
      : null;

  const points: TickerPricePoint[] = [];
  for (let i = 0; i < closes.length; i++) {
    const c = closes[i];
    const ts = timestamps[i];
    if (typeof c === 'number' && Number.isFinite(c) && c > 0 && typeof ts === 'number') {
      points.push({ timestamp: ts, priceUSD: Number(c.toFixed(2)) });
    }
  }

  const out: TickerRangeSeriesResult = {
    ticker: sym,
    range: rangeKey,
    points,
    previousCloseUSD,
    source: points.length > 0 ? 'live' : 'none',
  };

  if (out.source === 'live') {
    rangeCache.set(cacheKey, out);
  }
  return out;
}
