// Milky uses one HTTP origin: POST /api/<action>, WS /event.
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
function integer(value, fallback, min, max, name) {
  const n = value ?? fallback;
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new TypeError(`Invalid ${name}`);
  return n;
}

export function resolveMilkyConfig(config = {}, env = process.env) {
  const raw = config.milky ?? config;
  const url = new URL(env.MILKY_BASE_URL ?? raw.baseUrl ?? 'http://127.0.0.1:3000');
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.search || url.hash || url.pathname !== '/') {
    throw new TypeError('Milky baseUrl must be an HTTP(S) origin without credentials, path, query or fragment');
  }
  if (!LOOPBACK.has(url.hostname)) {
    if (raw.allowRemote !== true) throw new Error('Remote Milky endpoint requires milky.allowRemote=true');
    if (url.protocol !== 'https:' && raw.allowInsecureRemote !== true) {
      throw new Error('Remote Milky endpoint requires HTTPS unless explicitly overridden');
    }
  }
  const token = env.MILKY_ACCESS_TOKEN ?? raw.accessToken ?? '';
  if (typeof token !== 'string' || /[\x00-\x20\x7f-\uffff]/u.test(token)) throw new TypeError('Invalid Milky access token');
  const r = raw.reconnect ?? {};
  const initialDelayMs = integer(r.initialDelayMs, 1000, 100, 60000, 'reconnect.initialDelayMs');
  const maxDelayMs = integer(r.maxDelayMs, 30000, initialDelayMs, 600000, 'reconnect.maxDelayMs');
  const eventUrl = new URL('/event', url);
  eventUrl.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return Object.freeze({
    baseUrl: url.origin, apiUrl: `${url.origin}/api`, eventUrl: eventUrl.href,
    accessToken: token,
    requestTimeoutMs: integer(raw.requestTimeoutMs, 15000, 100, 600000, 'requestTimeoutMs'),
    connectTimeoutMs: integer(raw.connectTimeoutMs, 15000, 100, 600000, 'connectTimeoutMs'),
    maxResponseBytes: integer(raw.maxResponseBytes, 8 * 1024 * 1024, 1024, 64 * 1024 * 1024, 'maxResponseBytes'),
    maxEventBytes: integer(raw.maxEventBytes, 4 * 1024 * 1024, 1024, 64 * 1024 * 1024, 'maxEventBytes'),
    reconnect: Object.freeze({ enabled: r.enabled !== false, initialDelayMs, maxDelayMs })
  });
}

// Fail closed on unsafe JSON integers; converting rounded numbers to strings cannot recover precision.
export function safeInteger(value, name, min = 1) {
  if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value);
  if (!Number.isSafeInteger(value) || value < min) throw new TypeError(`Invalid or unsafe ${name}`);
  return value;
}
export function messageScene(scene) {
  if (scene !== 'group' && scene !== 'friend') throw new TypeError('Invalid message_scene');
  return scene;
}
