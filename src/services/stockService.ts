/**
 * Stock ticker lookup service (browser-safe, zero CORS errors).
 *
 * Yahoo Finance lacks CORS headers for static sites (like GitHub Pages), and free
 * public CORS proxies (corsproxy.io, allorigins.win) routinely return 403/500.
 * - Company name auto-fills instantaneously from the built-in KNOWN_COMPANIES dictionary.
 * - Live current price & 30-day average before grant date fetch cleanly when an optional
 *   personal CORS proxy URL (e.g. the free 18-line Cloudflare Worker in
 *   cloudflare-worker/yahoo-proxy.js) is configured in Settings.
 */

export const KNOWN_COMPANIES: Record<string, string> = {
  AAPL: 'Apple Inc.',
  ABNB: 'Airbnb, Inc.',
  ADBE: 'Adobe Inc.',
  AMD: 'Advanced Micro Devices',
  AMZN: 'Amazon.com, Inc.',
  ANET: 'Arista Networks',
  ASML: 'ASML Holding',
  AVGO: 'Broadcom Inc.',
  CFLT: 'Confluent, Inc.',
  CHKP: 'Check Point Software',
  COIN: 'Coinbase Global, Inc.',
  CRM: 'Salesforce, Inc.',
  CRWD: 'CrowdStrike Holdings',
  CSCO: 'Cisco Systems, Inc.',
  CYBR: 'CyberArk Software',
  DDOG: 'Datadog, Inc.',
  DOCU: 'DocuSign, Inc.',
  DUOL: 'Duolingo, Inc.',
  ESTC: 'Elastic N.V.',
  FIVN: 'Five9, Inc.',
  FTNT: 'Fortinet, Inc.',
  GLBE: 'Global-e Online',
  GOOG: 'Alphabet Inc.',
  GOOGL: 'Alphabet Inc.',
  GTLB: 'GitLab Inc.',
  HUBS: 'HubSpot, Inc.',
  IBM: 'IBM Corporation',
  INTC: 'Intel Corporation',
  INTU: 'Intuit Inc.',
  IOT: 'Samsara Inc.',
  KVYO: 'Klaviyo, Inc.',
  LYFT: 'Lyft, Inc.',
  MDB: 'MongoDB, Inc.',
  META: 'Meta Platforms, Inc.',
  MNDY: 'monday.com Ltd.',
  MSFT: 'Microsoft Corporation',
  MU: 'Micron Technology',
  NET: 'Cloudflare, Inc.',
  NFLX: 'Netflix, Inc.',
  NOW: 'ServiceNow, Inc.',
  NTAP: 'NetApp, Inc.',
  NVDA: 'NVIDIA Corporation',
  OKTA: 'Okta, Inc.',
  ORCL: 'Oracle Corporation',
  PANW: 'Palo Alto Networks',
  PLTR: 'Palantir Technologies',
  PYPL: 'PayPal Holdings, Inc.',
  QCOM: 'Qualcomm Incorporated',
  RBLX: 'Roblox Corporation',
  RIVN: 'Rivian Automotive',
  S: 'SentinelOne, Inc.',
  SAP: 'SAP SE',
  SHOP: 'Shopify Inc.',
  SNAP: 'Snap Inc.',
  SNOW: 'Snowflake Inc.',
  TEAM: 'Atlassian Corporation',
  TSLA: 'Tesla, Inc.',
  TSM: 'TSMC',
  TTD: 'The Trade Desk',
  TWLO: 'Twilio Inc.',
  UBER: 'Uber Technologies',
  VEEV: 'Veeva Systems Inc.',
  WDAY: 'Workday, Inc.',
  WIX: 'Wix.com Ltd.',
  ZS: 'Zscaler, Inc.',
};

export interface TickerQuoteResult {
  ticker: string;
  companyName: string | null;
  currentPriceUSD: number | null;
  source: 'live' | 'directory' | 'none';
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
  if (!cleanProxy) {
    // Skip network calls when no CORS proxy is configured to avoid 403/500/CORS errors.
    return null;
  }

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

export function getKnownCompanyName(ticker: string): string | null {
  const sym = ticker.trim().toUpperCase();
  return KNOWN_COMPANIES[sym] ?? null;
}

/**
 * Fetches company name and current stock price for a ticker.
 * Instant built-in directory match works offline with zero CORS errors.
 */
export async function lookupTickerQuote(
  ticker: string,
  proxyUrl?: string
): Promise<TickerQuoteResult> {
  const sym = ticker.trim().toUpperCase();
  if (!sym) return { ticker: '', companyName: null, currentPriceUSD: null, source: 'none' };

  const knownName = getKnownCompanyName(sym);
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
    const name = meta.longName || meta.shortName || knownName || null;
    return {
      ticker: sym,
      companyName: name,
      currentPriceUSD: price,
      source: 'live',
    };
  }

  return {
    ticker: sym,
    companyName: knownName,
    currentPriceUSD: null,
    source: knownName ? 'directory' : 'none',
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
