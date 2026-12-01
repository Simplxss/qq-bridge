import { EventEmitter } from 'node:events';
import { resolveMilkyConfig, safeInteger } from './connection.js';

// Event-only socket. No action/echo protocol. Errors use transportError (not EventEmitter's special error event).
export class MilkyEventClient extends EventEmitter {
  #socket = null; #timer = null; #deadline = null; #attempt = 0; #running = false; #opened = false;
  constructor(config = {}, { WebSocketImpl = globalThis.WebSocket, env = process.env } = {}) {
    super();
    this.config = resolveMilkyConfig(config, env);
    if (typeof WebSocketImpl !== 'function') throw new TypeError('Native WebSocket unavailable; use Node >=22.13');
    this.WebSocketImpl = WebSocketImpl;
    this.lastEventAt = null;
    this.connectedAt = null;
  }
  get connected() { return this.#opened; }
  start() {
    if (this.#running) return;
    this.#running = true;
    this.#attempt = 0;
    this.#dial();
  }
  stop() {
    this.#running = false;
    clearTimeout(this.#timer); this.#timer = null;
    if (this.#socket) this.#retire(this.#socket, { reason: 'stopped' });
  }
  #retry() {
    if (!this.#running || !this.config.reconnect.enabled) { this.#running = false; return; }
    if (this.#timer) return;
    const { initialDelayMs, maxDelayMs } = this.config.reconnect;
    const cap = Math.min(maxDelayMs, initialDelayMs * 2 ** Math.min(this.#attempt++, 20));
    const delayMs = Math.max(100, Math.round(cap * (0.5 + Math.random() * 0.5)));
    this.#timer = setTimeout(() => { this.#timer = null; this.#dial(); }, delayMs);
    this.emit('reconnecting', { delayMs, attempt: this.#attempt });
  }
  #retire(ws, info) {
    if (this.#socket !== ws) return;
    this.#socket = null; this.#opened = false;
    clearTimeout(this.#deadline); this.#deadline = null;
    try { if (ws.readyState < 2) ws.close(); } catch {}
    this.emit('close', info);
    this.#retry();
  }
  #dial() {
    if (!this.#running || this.#socket) return;
    const url = new URL(this.config.eventUrl);
    // WHATWG WebSocket cannot portably set Authorization headers. Lagrange accepts access_token.
    // Never expose the constructed URL or raw socket error in logs.
    if (this.config.accessToken) url.searchParams.set('access_token', this.config.accessToken);
    let ws;
    try { ws = new this.WebSocketImpl(url.href); }
    catch { this.emit('transportError', new Error('Milky WebSocket construction failed')); this.#retry(); return; }
    this.#socket = ws;
    ws.binaryType = 'arraybuffer';
    this.#deadline = setTimeout(() => {
      this.emit('transportError', new Error('Milky WebSocket connect timeout'));
      this.#retire(ws, { reason: 'connect-timeout' });
    }, this.config.connectTimeoutMs);
    ws.addEventListener('open', () => {
      if (this.#socket !== ws) return;
      clearTimeout(this.#deadline); this.#deadline = null;
      this.#opened = true; this.connectedAt = Date.now(); this.lastEventAt = null;
      this.emit('open');
    });
    ws.addEventListener('close', e => {
      if (this.#socket !== ws) return;
      if (this.connectedAt && this.#opened && Date.now() - this.connectedAt >= 30000) this.#attempt = 0;
      this.#retire(ws, { code: e.code, reason: 'remote-close' });
    });
    ws.addEventListener('error', () => {
      if (this.#socket !== ws) return;
      this.emit('transportError', new Error('Milky WebSocket transport error'));
      this.#retire(ws, { reason: 'transport-error' });
    });
    ws.addEventListener('message', e => {
      if (this.#socket !== ws || !this.#opened) return;
      let event;
      try {
        const size = typeof e.data === 'string' ? Buffer.byteLength(e.data) : e.data?.byteLength;
        if (!Number.isSafeInteger(size) || size > this.config.maxEventBytes) throw new Error();
        const raw = typeof e.data === 'string' ? e.data : new TextDecoder('utf-8', { fatal: true }).decode(e.data);
        event = JSON.parse(raw);
        if (!event || typeof event.event_type !== 'string' || !/^[a-z][a-z0-9_]{0,79}$/.test(event.event_type) || !event.data || typeof event.data !== 'object' || Array.isArray(event.data)) throw new Error();
        event.self_id = safeInteger(event.self_id, 'self_id'); event.time = safeInteger(event.time, 'time', 0);
      } catch { this.emit('protocolError', new Error('Invalid or oversized Milky event')); return; }
      this.lastEventAt = Date.now();
      // Prefix named events so untrusted event_type cannot trigger EventEmitter internals.
      this.emit('event', event);
      this.emit(`milky:${event.event_type}`, event);
    });
  }
  snapshot() { return { connected: this.connected, connectedAt: this.connectedAt, lastEventAt: this.lastEventAt, reconnecting: this.#timer !== null }; }
}

// Bounded replay detection. Call has() before processing and remember() only after
// successful acceptance by the business layer. Do not deduplicate nudges by timestamp:
// two real nudges may have identical payloads within the same second.
export class MilkyEventDeduplicator {
  #seen = new Map();
  constructor({ maxEntries = 20000, ttlMs = 10 * 60 * 1000, now = Date.now } = {}) {
    if (!Number.isSafeInteger(maxEntries) || maxEntries < 1 || !Number.isSafeInteger(ttlMs) || ttlMs < 1) throw new TypeError('Invalid replay cache limits');
    this.maxEntries = maxEntries; this.ttlMs = ttlMs; this.now = now;
  }
  #key(event) {
    if (!['message_receive', 'message_recall'].includes(event?.event_type)) return null;
    const d = event.data;
    if (!d || !['group', 'friend'].includes(d.message_scene)) return null;
    return `${event.event_type}:${safeInteger(event.self_id, 'self_id')}:${d.message_scene}:${safeInteger(d.peer_id, 'peer_id')}:${safeInteger(d.message_seq, 'message_seq', 0)}`;
  }
  has(event) {
    const key = this.#key(event);
    if (!key) return false;
    const expiry = this.#seen.get(key);
    if (expiry == null) return false;
    if (expiry <= this.now()) { this.#seen.delete(key); return false; }
    return true;
  }
  remember(event) {
    const key = this.#key(event);
    if (!key) return;
    const now = this.now();
    this.#seen.delete(key);
    for (const [k, expiry] of this.#seen) {
      if (expiry > now) break;
      this.#seen.delete(k);
    }
    this.#seen.set(key, now + this.ttlMs);
    while (this.#seen.size > this.maxEntries) this.#seen.delete(this.#seen.keys().next().value);
  }
  clear() { this.#seen.clear(); }
}
