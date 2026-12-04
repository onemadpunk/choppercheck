const HEADERS = { 'Access-Control-Allow-Origin': 'https://choppercheck.com',
  'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store', Vary: 'Origin' };
export async function coverageHint(request: Request, report: (region: string, hexes: string[]) => Promise<number>) {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = /^https:\/\/(www\.)?choppercheck\.com$/.test(origin) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
  const headers = { ...HEADERS, ...(allowed ? { 'Access-Control-Allow-Origin': origin } : {}) };
  if (!allowed) return new Response('Origin not allowed', { status: 403, headers });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return new Response('POST only', { status: 405, headers });
  const reader = request.body?.getReader();
  if (!reader) return new Response('Body required', { status: 400, headers });
  let text = '', bytes = 0; const decoder = new TextDecoder();
  try {
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      bytes += value.byteLength;
      if (bytes > 4096) { await reader.cancel(); return new Response('Body too large', { status: 413, headers }); }
      text += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(text + decoder.decode());
    if (!['north-sea', 'norway-central'].includes(body?.region) || !Array.isArray(body?.hexes) || body.hexes.length > 250 ||
      body.hexes.some((hex: unknown) => typeof hex !== 'string' || !/^[0-9a-f]{6}$/.test(hex)))
      return new Response('Invalid comparison', { status: 400, headers });
    return Response.json({ accepted: await report(body.region, body.hexes) }, { headers });
  } catch { return new Response('Comparison unavailable', { status: 400, headers }); }
  finally { reader.releaseLock(); }
}
