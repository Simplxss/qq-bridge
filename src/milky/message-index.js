import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { safeInteger, messageScene } from './connection.js';

export function normalizeMessageRef(ref) {
  if (!ref || typeof ref !== 'object') throw new TypeError('Message reference required');
  return Object.freeze({
    selfId: safeInteger(ref.selfId, 'selfId'),
    scene: messageScene(ref.scene),
    peerId: safeInteger(ref.peerId, 'peerId'),
    messageSeq: safeInteger(ref.messageSeq, 'messageSeq', 0)
  });
}
const keyOf = r => `${r.selfId}:${r.scene}:${r.peerId}:${r.messageSeq}`;
function scopeOf(scope) {
  if (!scope || typeof scope !== 'object') throw new TypeError('Conversation scope required');
  return { selfId: safeInteger(scope.selfId, 'selfId'), scene: messageScene(scope.scene), peerId: safeInteger(scope.peerId, 'peerId') };
}

// Single owner (bridge process), numeric IDs never reused, even after capacity eviction.
// Persistent format contains references only, never message contents or media URLs.
export class MessageIndex {
  #byId = new Map(); #byKey = new Map(); #nextId = 1; #closed = false; #lockFd = null; #recalled = new Set();
  constructor({ file = null, maxEntries = 10000 } = {}) {
    if (!Number.isSafeInteger(maxEntries) || maxEntries < 1 || maxEntries > 100000) throw new TypeError('Invalid maxEntries');
    this.maxEntries = maxEntries;
    this.file = file == null ? null : path.resolve(file);
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    this.lockFile = `${this.file}.lock`;
    // An existing lock is an error, never silently steal it after a crash.
    this.#lockFd = fs.openSync(this.lockFile, 'wx', 0o600);
    try {
      fs.writeFileSync(this.#lockFd, `${process.pid}\n`);
      if (fs.existsSync(this.file)) this.#load();
      if (this.#byId.size > this.maxEntries) {
        const [byId, byKey] = this.#trim(new Map(this.#byId), new Map(this.#byKey));
        this.#persist(byId, this.#nextId);
        this.#byId = byId; this.#byKey = byKey; this.#recalled = new Set([...this.#recalled].filter(id => byId.has(id)));
      }
    } catch (error) { this.close(); throw error; }
  }
  #assertOpen() { if (this.#closed) throw new Error('MessageIndex is closed'); }
  #load() {
    const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    if (data?.version !== 1 || !Array.isArray(data.entries) || data.entries.length > 100000) throw new Error('Invalid message index format');
    const next = safeInteger(data.nextId, 'nextId');
    let prev = 0;
    for (const entry of data.entries) {
      const id = safeInteger(entry.id, 'id');
      const ref = normalizeMessageRef(entry);
      const key = keyOf(ref);
      if (id <= prev || id >= next || this.#byKey.has(key)) throw new Error('Corrupt message index');
      this.#byId.set(id, ref); this.#byKey.set(key, id); if (entry.recalled === true) this.#recalled.add(id); prev = id;
    }
    this.#nextId = next;
  }
  #trim(byId, byKey) {
    while (byId.size > this.maxEntries) {
      const [id, ref] = byId.entries().next().value;
      byId.delete(id); byKey.delete(keyOf(ref));
    }
    return [byId, byKey];
  }
  #persist(byId, nextId, recalled = this.#recalled) {
    if (!this.file) return;
    const tmp = `${this.file}.${randomUUID()}.tmp`;
    let fd;
    try {
      fd = fs.openSync(tmp, 'wx', 0o600);
      fs.writeFileSync(fd, JSON.stringify({ version: 1, nextId, entries: [...byId].map(([id, ref]) => ({ id, ...ref, ...(recalled.has(id) ? {recalled:true} : {}) })) }));
      fs.fsyncSync(fd); fs.closeSync(fd); fd = undefined;
      fs.renameSync(tmp, this.file);
      // Best effort directory fsync; Windows does not support opening directories this way.
      try { const dir = fs.openSync(path.dirname(this.file), 'r'); try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); } } catch {}
    } finally {
      if (fd !== undefined) try { fs.closeSync(fd); } catch {}
      try { fs.unlinkSync(tmp); } catch {}
    }
  }
  get size() { return this.#byId.size; }
  register(ref) { return this.registerMany([ref])[0]; }
  registerMany(refs) {
    this.#assertOpen();
    if (!Array.isArray(refs) || refs.length > this.maxEntries) throw new TypeError('Invalid message reference batch');
    const normalized = refs.map(normalizeMessageRef);
    const keys = normalized.map(keyOf);
    if (keys.every(key => this.#byKey.has(key))) return keys.map(key => this.#byKey.get(key));
    const byId = new Map(this.#byId), byKey = new Map(this.#byKey);
    let next = this.#nextId;
    const result = normalized.map((ref, i) => {
      const key = keys[i];
      if (byKey.has(key)) return byKey.get(key);
      if (next >= Number.MAX_SAFE_INTEGER) throw new Error('Message ID space exhausted');
      const id = next++; byId.set(id, ref); byKey.set(key, id); return id;
    });
    // Keep all refs in this batch, including older existing refs, otherwise a returned ID
    // could already be evicted by a newly registered reply/current message in the same batch.
    const protectedIds = new Set(result);
    for (const [id, ref] of byId) {
      if (byId.size <= this.maxEntries) break;
      if (protectedIds.has(id)) continue;
      byId.delete(id); byKey.delete(keyOf(ref));
    }
    this.#persist(byId, next);
    this.#byId = byId; this.#byKey = byKey; this.#recalled = new Set([...this.#recalled].filter(id => byId.has(id))); this.#nextId = next;
    return result;
  }
  markRecalled(ref) {
    const id = this.register(ref);
    if (!this.#recalled.has(id)) {
      const recalled = new Set(this.#recalled); recalled.add(id);
      this.#persist(this.#byId, this.#nextId, recalled);
      this.#recalled = recalled;
    }
    return id;
  }
  find(ref) { this.#assertOpen(); return this.#byKey.get(keyOf(normalizeMessageRef(ref))) ?? null; }
  // Always require account + conversation context. A bare numeric ID is not a capability.
  resolve(id, scope) {
    this.#assertOpen();
    const expected = scopeOf(scope);
    id = safeInteger(id, 'messageId');
    if (this.#recalled.has(id)) return null;
    const ref = this.#byId.get(id);
    return ref && ref.selfId === expected.selfId && ref.scene === expected.scene && ref.peerId === expected.peerId ? ref : null;
  }
  close() {
    if (this.#closed) return;
    this.#closed = true;
    if (this.#lockFd !== null) {
      const fd=this.#lockFd;
      try {
        const own=fs.fstatSync(fd);
        try { const current=fs.lstatSync(this.lockFile); if(current.ino===own.ino&&current.dev===own.dev&&fs.readFileSync(this.lockFile,'utf8').trim()===String(process.pid)) fs.unlinkSync(this.lockFile); } catch(e) {if(e.code!=='ENOENT')throw e;}
      } finally { fs.closeSync(fd); this.#lockFd = null; }
    }
  }
}
