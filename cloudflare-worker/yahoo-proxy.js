/**
 * Optional free Cloudflare Worker proxy for EquityCalc IL.
 * Deploy in ~60 seconds on https://workers.cloudflare.com (free tier: 100k req/day),
 * then paste the worker URL into EquityCalc IL -> Tax & Salary Settings -> Stock Price Proxy URL.
 *
 * Usage: GET https://your-worker.workers.dev/?path=AAPL%3Frange%3D5d%26interval%3D1d
 */
export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    const url = new URL(request.url);
    const path = url.searchParams.get('path');
    if (!path) {
      return new Response(JSON.stringify({ error: 'Missing path parameter' }), {
        status: 400,
        headers: { ...corsHeaders(), 'content-type': 'application/json' },
      });
    }

    const upstream = `https://query1.finance.yahoo.com/v8/finance/chart/${path}`;
    const res = await fetch(upstream, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Accept: 'application/json',
      },
    });
    const body = await res.text();
    return new Response(body, {
      status: res.status,
      headers: {
        ...corsHeaders(),
        'content-type': res.headers.get('content-type') || 'application/json',
        'cache-control': 'public, max-age=300',
      },
    });
  },
};

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}
