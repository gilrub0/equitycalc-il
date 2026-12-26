/**
 * Fetches live USD -> ILS exchange rate from public CORS-friendly endpoints.
 * Falls back gracefully to null if offline or unreachable.
 */
export async function fetchLiveUsdIlsRate(timeoutMs = 5000): Promise<number | null> {
  const endpoints: Array<{ url: string; parse: (data: unknown) => number | null }> = [
    {
      url: 'https://open.er-api.com/v6/latest/USD',
      parse: (data) => {
        const d = data as { rates?: { ILS?: number } };
        const rate = d?.rates?.ILS;
        return typeof rate === 'number' && rate > 1 && rate < 10 ? rate : null;
      },
    },
    {
      url: 'https://api.frankfurter.app/latest?from=USD&to=ILS',
      parse: (data) => {
        const d = data as { rates?: { ILS?: number } };
        const rate = d?.rates?.ILS;
        return typeof rate === 'number' && rate > 1 && rate < 10 ? rate : null;
      },
    },
  ];

  for (const ep of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(ep.url, { signal: controller.signal });
      if (!res.ok) continue;
      const json = await res.json();
      const parsed = ep.parse(json);
      if (parsed !== null) return Number(parsed.toFixed(4));
    } catch {
      // try next fallback endpoint
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
