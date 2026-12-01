import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { MilkyClient, MilkyEventClient, MilkyEventDeduplicator, MessageIndex, normalizeMessage, normalizeEvent,
  toMilkySegments, registerSentMessage, safeInteger } from './index.js';

// The existing bridge state is account-bound. Never silently reuse legacy IDs or another account's sessions.
export function bindMilkyState(dir, selfId) {
  const marker = path.join(dir, 'milky-account.json');
  if (fs.existsSync(marker)) {
    const data = JSON.parse(fs.readFileSync(marker, 'utf8'));
    if (data.version !== 1 || data.selfId !== selfId) throw new Error('Milky state belongs to another account or an unknown version');
    // A missing index with existing history can alias old IDs; fail closed.
    if (!fs.existsSync(path.join(dir, 'milky-message-index.json'))) throw new Error('Milky message index missing; restore the state backup or start with a fresh state directory');
    return;
  }
  const allowed = new Set(['bridge.lock', 'bridge.log', 'qq-activity.log', '.gitkeep', 'mode.json']);
  const legacy = fs.readdirSync(dir).filter(name => !allowed.has(name));
  if (legacy.length) throw new Error('Existing unbound state: stop the bridge, back up and move state/ before first Milky startup');
  // Initialize the watermark before committing the account marker. Existing state is never overwritten.
  fs.writeFileSync(path.join(dir, 'milky-message-index.json'), JSON.stringify({version:1,nextId:4294967296,entries:[]}), {flag:'wx',mode:0o600});
  fs.writeFileSync(marker, JSON.stringify({version:1,selfId}), {flag:'wx',mode:0o600});
}

export class MilkyBridgeBackend extends EventEmitter {
  constructor(cfg, { stateDir, log = () => {} } = {}) {
    super();
    this.api = new MilkyClient(cfg);
    this.events = new MilkyEventClient(cfg);
    this.stateDir = stateDir; this.log = log;
    this.dedup=new MilkyEventDeduplicator();
    this.selfId = null; this.index = null; this.ready = false; this.generation = 0;
    this.accountOnline = null; this.apiReachable = null; this.lastError = null; this.closed = false;
    this.pendingEvents=[]; this.pendingBytes=0; this.verifying=false; this.identityRejected=false;
    this.expectedSelfId = cfg.milky?.expectedSelfId == null ? null : safeInteger(cfg.milky.expectedSelfId, 'expectedSelfId');
    this.events.on('open', () => { void this.onOpen(); });
    this.events.on('close', info => { this.ready = false; this.verifying=false; this.pendingEvents=[]; this.pendingBytes=0; this.generation++; this.accountOnline = null; this.emit('close', info); });
    this.events.on('transportError', error => { this.lastError = error.message; this.emit('backendError', error); });
    this.events.on('protocolError', error => { this.emit('backendError', error); });
    this.events.on('event', event => this.onEvent(event));
  }
  async init() {
    const login = await this.api.getLoginInfo();
    if (this.expectedSelfId !== null && login.uin !== this.expectedSelfId) throw new Error('Unexpected Milky account');
    this.selfId = login.uin;
    bindMilkyState(this.stateDir, this.selfId);
    this.index = new MessageIndex({file:path.join(this.stateDir,'milky-message-index.json')});
    this.apiReachable = true;
    this.login = {...login,user_id:login.uin};
    return this.login;
  }
  start() { if (!this.index || this.closed || this.identityRejected) throw new Error('Milky backend not initialized'); this.events.start(); }
  close() { if(this.closed) return; this.closed = true; clearTimeout(this.retryTimer); this.ready = false; this.events.stop(); this.index?.close(); }
  async verifyIdentity() {
    if (this.identityRejected || this.closed) throw new Error('Milky backend identity rejected or closed');
    const login = await this.api.getLoginInfo();
    if (login.uin !== this.selfId) {
      this.identityRejected = true; this.ready = false; this.accountOnline = null; this.apiReachable=false; this.lastError='Milky account changed'; this.events.stop();
      throw new Error('Milky account changed: restart only with matching account state');
    }
    this.login = {...login,user_id:login.uin};
    return this.login;
  }
  async onOpen() {
    const gen = ++this.generation;
    this.ready = false; this.verifying=true; this.pendingEvents=[]; this.pendingBytes=0;
    try {
      const login = await this.verifyIdentity();
      if (this.closed || gen !== this.generation || !this.events.connected) return;
      this.apiReachable = true; this.lastError = null; this.accountOnline = null; this.ready = true;
      this.verifying=false; const pending=this.pendingEvents; this.pendingEvents=[]; this.pendingBytes=0;
      this.emit('open', login);
      for(const event of pending) this.onEvent(event);
    } catch(error) {
      if (gen !== this.generation || this.closed) { this.emit('backendError', error); return; }
      this.verifying=false; this.pendingEvents=[]; this.pendingBytes=0;
      this.apiReachable = false; this.lastError = error.message;
      // Re-dial on transient verification failure; account mismatch has already stopped the socket.
      if (!this.closed && !this.identityRejected && this.events.config.reconnect.enabled && gen === this.generation && this.events.connected) {
        this.events.stop();
        this.retryTimer = setTimeout(() => { if (!this.closed && !this.identityRejected && !this.ready) this.events.start(); }, 3000);
        this.retryTimer.unref?.();
      }
      this.emit('backendError', error);
    }
  }
  onEvent(event) {
    if (this.closed) return;
    if (safeInteger(event.self_id, 'self_id') !== this.selfId) {
      this.identityRejected = true; this.ready = false; this.apiReachable=false; this.lastError='Milky event account mismatch'; this.events.stop(); this.emit('backendError', new Error(this.lastError)); return;
    }
    if (!this.ready) {
      if(this.verifying){const bytes=Buffer.byteLength(JSON.stringify(event));if(this.pendingEvents.length<128&&this.pendingBytes+bytes<=8*1024*1024){this.pendingEvents.push(event);this.pendingBytes+=bytes;}else this.emit('backendError',new Error('Milky pre-verification event buffer full; event dropped'));}
      return;
    }
    try {
      // Suppress replay of message and recall events across reconnects, never genuine nudges.
      if(this.dedup.has(event))return;
      const dto = normalizeEvent(event, this.index, this.selfId);
      if (event.event_type === 'bot_offline') { this.accountOnline = false; }
      else if (event.event_type === 'message_receive') this.accountOnline = true;
      this.lastPacketKind=event.event_type; this.emit('packet', event.event_type);
      if (dto) {this.emit('messageEvent', dto);this.dedup.remember(event);}
    } catch(error) { this.emit('backendError', error); }
  }
  async poll() {
    try { await this.verifyIdentity(); this.apiReachable = true; this.lastError = null; }
    catch(error) { this.apiReachable = false; this.lastError = error.message; }
    return this.snapshot();
  }
  snapshot() {
    const s = this.events.snapshot();
    return {...s, connected: s.connected && this.ready, accountOnline:this.accountOnline, apiReachable:this.apiReachable,
       lastPacketAgoMs:s.lastEventAt == null ? null : Date.now()-s.lastEventAt,
      lastPacketKind:this.lastPacketKind??null, degraded:!this.ready || this.apiReachable===false || this.accountOnline===false, hint:this.lastError || (this.accountOnline===false?'Milky reported account offline':null)};
  }
  scope(kind, peerId) {
    if (!['private','friend','group'].includes(kind)) throw new TypeError('Invalid conversation kind');
    return {selfId:this.selfId,scene:kind==='group'?'group':'friend',peerId:safeInteger(peerId,'peerId')};
  }
  async guard() {
    if (!this.ready || this.closed || this.accountOnline === false) throw new Error('Milky account/event connection not verified');
    const gen = this.generation;
    await this.verifyIdentity();
    if (!this.ready || this.closed || this.accountOnline === false || gen !== this.generation) throw new Error('Milky connection changed during request');
  }
  async send(kind, peerId, message, {authorizeMediaUri, timeoutMs, beforeSend} = {}) {
    const scope=this.scope(kind,peerId);
    await this.guard();
    const native=toMilkySegments(message,{scope,index:this.index,authorizeMediaUri});
    beforeSend?.();
    const action=scope.scene==='group'?'send_group_message':'send_private_message';
    const result=await this.api.request(action,{[scope.scene==='group'?'group_id':'user_id']:scope.peerId,message:native},{timeoutMs});
    // A successful remote send must not be retried if local bookkeeping fails.
    try { return {...result,message_id:registerSentMessage(result,scope,this.index)}; }
    catch(error) { this.log('Milky message sent, but local message indexing failed'); return {...result,message_id:null}; }
  }
  async getMessage(messageId,kind,peerId) {
    const scope=this.scope(kind,peerId), ref=this.index.resolve(messageId,scope);
    if (!ref) return null;
    await this.guard();
    const m=await this.api.getMessage(ref.scene,ref.peerId,ref.messageSeq);
    if (!m || m.message_scene!==ref.scene || safeInteger(m.peer_id,'peer_id')!==ref.peerId || safeInteger(m.message_seq,'message_seq',0)!==ref.messageSeq) throw new Error('Milky returned a message outside the requested scope');
    await this.guard();
    if(!this.index.resolve(messageId,scope))return null; // recalled/evicted during HTTP read
    return normalizeMessage(m,this.selfId,this.index);
  }
  async getGroupMemberList(id) { await this.guard(); return this.api.getGroupMemberList(id); }
  async getGroupMemberInfo(g,u) { await this.guard(); return this.api.getGroupMemberInfo(g,u); }
  async getResourceTempUrl(id) { if(typeof id!=='string'||!id||id.length>4096||/[\x00-\x1f\x7f]/.test(id)) throw new Error('Invalid resource ID'); await this.guard(); return this.api.getResourceTempUrl(id); }
  async nudge(kind,peerId,targetId,beforeSend) {
    const scope=this.scope(kind,peerId); await this.guard(); beforeSend?.();
    return scope.scene==='group'?this.api.sendGroupNudge(scope.peerId,targetId):this.api.sendFriendNudge(scope.peerId);
  }
}
