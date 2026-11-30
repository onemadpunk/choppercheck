/**
 * Live UK & North Sea lightning strike stream via Blitzortung community network WebSocket.
 * Decodes real-time LZW-compressed stroke frames and filters strictly to UK / North Sea bounds.
 * Connects ONLY when the user turns on the Live Strikes layer on the map.
 */

export interface LiveLightningStrike {
  id: string;
  lat: number;
  lon: number;
  timeMs: number;
}

const UK_NS_BOUNDS = { minLat: 48, maxLat: 66, minLon: -12, maxLon: 12 };
const BLITZORTUNG_HOSTS = [
  'wss://ws1.blitzortung.org/',
  'wss://ws7.blitzortung.org/',
  'wss://ws8.blitzortung.org/',
];
const MAX_AGE_MS = 30 * 60_000;
const MAX_STRIKES = 400;

/** Standard Blitzortung WebSocket LZW frame decoder. */
export function decodeBlitzortungFrame(input: string): string {
  if (!input) return '';
  const dict: Record<number, string> = {};
  const chars = input.split('');
  let currChar = chars[0];
  let oldPhrase = currChar;
  const out = [currChar];
  let code = 256;
  for (let i = 1; i < chars.length; i++) {
    const currCode = chars[i].charCodeAt(0);
    const phrase = currCode < 256 ? chars[i] : dict[currCode] ? dict[currCode] : oldPhrase + currChar;
    out.push(phrase);
    currChar = phrase.charAt(0);
    dict[code] = oldPhrase + currChar;
    code++;
    oldPhrase = phrase;
  }
  return out.join('');
}

export function parseBlitzortungStrike(rawMessage: string): LiveLightningStrike | null {
  try {
    const decoded = rawMessage.trim().startsWith('{') && rawMessage.trim().endsWith('}')
      ? rawMessage
      : decodeBlitzortungFrame(rawMessage);
    const obj = JSON.parse(decoded);
    const lat = Number(obj?.lat);
    const lon = Number(obj?.lon);
    const rawTime = Number(obj?.time);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(rawTime)) return null;
    if (
      lat < UK_NS_BOUNDS.minLat ||
      lat > UK_NS_BOUNDS.maxLat ||
      lon < UK_NS_BOUNDS.minLon ||
      lon > UK_NS_BOUNDS.maxLon
    ) {
      return null;
    }
    // Blitzortung sends nanoseconds; normalize safely to epoch ms
    const timeMs = rawTime > 1e15 ? Math.round(rawTime / 1e6) : rawTime > 1e12 ? rawTime : Date.now();
    return {
      id: `${timeMs}-${lat.toFixed(4)}-${lon.toFixed(4)}`,
      lat: Number(lat.toFixed(5)),
      lon: Number(lon.toFixed(5)),
      timeMs,
    };
  } catch {
    return null;
  }
}

export function subscribeLiveNorthSeaLightning(
  onUpdate: (strikes: LiveLightningStrike[], status: 'connecting' | 'live' | 'offline') => void
): () => void {
  if (typeof WebSocket !== 'function') {
    onUpdate([], 'offline');
    return () => {};
  }
  let stopped = false;
  let hostIdx = 0;
  let ws: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let pruneTimer: ReturnType<typeof setInterval> | undefined;
  let strikes: LiveLightningStrike[] = [];

  const pruneAndEmit = (status: 'connecting' | 'live' | 'offline') => {
    const cutoff = Date.now() - MAX_AGE_MS;
    strikes = strikes.filter((s) => s.timeMs >= cutoff).slice(-MAX_STRIKES);
    if (!stopped) onUpdate([...strikes], status);
  };

  const connect = () => {
    if (stopped) return;
    const host = BLITZORTUNG_HOSTS[hostIdx % BLITZORTUNG_HOSTS.length];
    onUpdate([...strikes], 'connecting');
    try {
      ws = new WebSocket(host);
      ws.addEventListener('open', () => {
        if (stopped) {
          try { ws?.close(); } catch { /* ignore */ }
          return;
        }
        try {
          ws?.send(JSON.stringify({ a: 111 }));
          pruneAndEmit('live');
        } catch {
          // ignore
        }
      });
      ws.addEventListener('message', (event: MessageEvent) => {
        if (stopped) return;
        const text = typeof event.data === 'string' ? event.data : '';
        const strike = parseBlitzortungStrike(text);
        if (!strike) return;
        strikes.push(strike);
        pruneAndEmit('live');
      });
      const scheduleReconnect = () => {
        if (stopped) return;
        hostIdx++;
        onUpdate([...strikes], 'offline');
        reconnectTimer = setTimeout(connect, 5_000);
      };
      ws.addEventListener('error', () => {
        try { ws?.close(); } catch { /* ignore */ }
      });
      ws.addEventListener('close', scheduleReconnect);
    } catch {
      hostIdx++;
      onUpdate([...strikes], 'offline');
      reconnectTimer = setTimeout(connect, 6_000);
    }
  };

  pruneTimer = setInterval(() => {
    if (strikes.length > 0 && !stopped) {
      pruneAndEmit(ws && ws.readyState === WebSocket.OPEN ? 'live' : 'offline');
    }
  }, 60_000);

  connect();

  return () => {
    stopped = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (pruneTimer) clearInterval(pruneTimer);
    try {
      ws?.close();
    } catch {
      // ignore
    }
  };
}
