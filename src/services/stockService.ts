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

async function fetchYahooChart(
  pathWithQuery: string,
  proxyUrl?: string,
  timeoutMs = 7000
): Promise<unknown | null> {
  const cleanProxy = proxyUrl?.trim().replace(/\/+$/, '');
  if (!cleanProxy) return null;

  const sep = cleanProxy.includes('?') ? '&' : '?';
  const url = `${cleanProxy}${sep}path=${encodeURIComponent(pathWithQuery)}`;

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
export async function lookupTickerQuote(
  ticker: string,
  proxyUrl?: string
): Promise<TickerQuoteResult> {
  const sym = ticker.trim().toUpperCase();
  if (!sym) return { ticker: '', companyName: null, currentPriceUSD: null, source: 'none' };

  const data = (await fetchYahooChart(
    `${encodeURIComponent(sym)}?range=5d&interval=1d`,
    proxyUrl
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
 * Fetches the 30-trading-day average closing price strictly prior to grantDateISO.
 */
export async function fetch30DayAvgBeforeGrant(
  ticker: string,
  grantDateISO: string,
  proxyUrl?: string
): Promise<Avg30Result> {
  const sym = ticker.trim().toUpperCase();
  if (!sym || !grantDateISO) return { avgPriceUSD: null, tradingDaysUsed: 0 };

  const grantTime = new Date(`${grantDateISO}T00:00:00Z`).getTime();
  if (Number.isNaN(grantTime)) return { avgPriceUSD: null, tradingDaysUsed: 0 };

  const period2 = Math.floor(grantTime / 1000);
  const period1 = period2 - 75 * 86400;

  const data = (await fetchYahooChart(
    `${encodeURIComponent(sym)}?period1=${period1}&period2=${period2}&interval=1d`,
    proxyUrl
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
