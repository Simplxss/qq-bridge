import { resolveMilkyConfig, safeInteger, messageScene } from './connection.js';

export class MilkyApiError extends Error {
  constructor(action, { httpStatus, retcode, detail, cause } = {}) {
    // Do not include server payloads or URLs in the default log message; they may contain secrets.
    super(`Milky ${action} failed${httpStatus == null ? '' : ` (HTTP ${httpStatus})`}${retcode == null ? '' : ` [${retcode}]`}`);
    this.name = 'MilkyApiError';
    this.action = action;
    this.httpStatus = httpStatus;
    this.retcode = retcode;
    Object.defineProperty(this, 'detail', { value: detail, enumerable: false });
    if (cause) Object.defineProperty(this, 'cause', { value: cause, enumerable: false });
  }
}
export class MilkyUnsupportedError extends Error {
  constructor(feature) { super(`Lagrange.Milky does not support ${feature}`); this.name = 'MilkyUnsupportedError'; this.code = 'MILKY_UNSUPPORTED'; }
}
async function readJson(response, maxBytes) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Missing response body');
  const chunks = []; let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) throw new Error('Milky response exceeds size limit');
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, total)));
  } finally { try { await reader.cancel(); } catch {} reader.releaseLock(); }
}
const id = (value, name) => safeInteger(value, name);
const seq = value => safeInteger(value, 'message_seq', 0);
function nonempty(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`Invalid ${name}`);
  return value;
}
function segments(value) {
  if (!Array.isArray(value) || !value.length) throw new TypeError('message must be a nonempty Milky segment array');
  return value;
}

export class MilkyClient {
  constructor(config = {}, { fetchImpl = globalThis.fetch, env = process.env } = {}) {
    this.config = resolveMilkyConfig(config, env);
    if (typeof fetchImpl !== 'function') throw new TypeError('fetch unavailable');
    this.fetch = fetchImpl;
  }
  async request(action, params = {}, { signal, timeoutMs = this.config.requestTimeoutMs } = {}) {
    if (typeof action !== 'string' || !/^[a-z][a-z0-9_]{0,79}$/.test(action)) throw new TypeError('Invalid Milky action');
    if (!params || typeof params !== 'object' || Array.isArray(params)) throw new TypeError('params must be an object');
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 600000) throw new TypeError('Invalid timeoutMs');
    const timeout = AbortSignal.timeout(timeoutMs);
    const abort = signal ? AbortSignal.any([signal, timeout]) : timeout;
    let response, body;
    try {
      response = await this.fetch(`${this.config.apiUrl}/${action}`, {
        method: 'POST', redirect: 'error', signal: abort,
        headers: { 'content-type': 'application/json', ...(this.config.accessToken ? { authorization: `Bearer ${this.config.accessToken}` } : {}) },
        body: JSON.stringify(params)
      });
      body = await readJson(response, this.config.maxResponseBytes);
    } catch (cause) { throw new MilkyApiError(action, { httpStatus: response?.status, cause }); }
    if (!response.ok || body?.status !== 'ok' || body.retcode !== 0) {
      throw new MilkyApiError(action, { httpStatus: response.status, retcode: Number.isSafeInteger(body?.retcode) ? body.retcode : undefined, detail: typeof body?.message === 'string' ? body.message : undefined });
    }
    return body.data ?? null;
  }
  getImplInfo() { return this.request('get_impl_info'); }
  async getLoginInfo() { const r = await this.request('get_login_info'); return { ...r, uin: id(r?.uin, 'uin') }; }
  async getGroupList(noCache = false) { return (await this.request('get_group_list', { no_cache: noCache === true })).groups; }
  async getFriendList(noCache = false) { return (await this.request('get_friend_list', { no_cache: noCache === true })).friends; }
  async getGroupMemberList(groupId, noCache = false) { return (await this.request('get_group_member_list', { group_id: id(groupId, 'group_id'), no_cache: noCache === true })).members; }
  async getGroupMemberInfo(groupId, userId, noCache = false) { return (await this.request('get_group_member_info', { group_id: id(groupId, 'group_id'), user_id: id(userId, 'user_id'), no_cache: noCache === true })).member; }
  sendGroupMessage(groupId, message) { return this.request('send_group_message', { group_id: id(groupId, 'group_id'), message: segments(message) }); }
  sendPrivateMessage(userId, message) { return this.request('send_private_message', { user_id: id(userId, 'user_id'), message: segments(message) }); }
  async getMessage(scene, peerId, messageSeq) { return (await this.request('get_message', { message_scene: messageScene(scene), peer_id: id(peerId, 'peer_id'), message_seq: seq(messageSeq) })).message; }
  getHistoryMessages(scene, peerId, { startMessageSeq, limit = 20 } = {}) {
    messageScene(scene);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new TypeError('Invalid history limit');
    if (scene === 'friend' && startMessageSeq == null) throw new MilkyUnsupportedError('friend history without start_message_seq');
    return this.request('get_history_messages', { message_scene: scene, peer_id: id(peerId, 'peer_id'), ...(startMessageSeq == null ? {} : { start_message_seq: seq(startMessageSeq) }), limit });
  }
  async getResourceTempUrl(resourceId) { return (await this.request('get_resource_temp_url', { resource_id: nonempty(resourceId, 'resource_id') })).url; }
  sendGroupNudge(groupId, userId) { return this.request('send_group_nudge', { group_id: id(groupId, 'group_id'), user_id: id(userId, 'user_id') }); }
  sendFriendNudge(userId, isSelf = false) { return this.request('send_friend_nudge', { user_id: id(userId, 'user_id'), is_self: isSelf === true }); }
  recallGroupMessage(groupId, messageSeq) { return this.request('recall_group_message', { group_id: id(groupId, 'group_id'), message_seq: seq(messageSeq) }); }
  recallPrivateMessage(userId, messageSeq) { return this.request('recall_private_message', { user_id: id(userId, 'user_id'), message_seq: seq(messageSeq) }); }
}
