import { safeInteger, messageScene } from './connection.js';
import { normalizeMessageRef } from './message-index.js';
import { MilkyUnsupportedError } from './client.js';

const str = v => typeof v === 'string' ? v : '';
const segment = (type, data) => ({ type, data });
export const text = value => [segment('text', { text: String(value ?? '') })];
const validScope = scope => normalizeMessageRef({ ...scope, messageSeq: 0 });
const refOf = (scope, seq) => normalizeMessageRef({ ...scope, messageSeq: seq });

function requireSegments(value) {
  if (!Array.isArray(value)) throw new TypeError('Expected segment array');
  return value;
}
function dataOf(s) {
  if (!s || typeof s.type !== 'string' || !s.data || typeof s.data !== 'object' || Array.isArray(s.data)) throw new TypeError('Invalid message segment');
  return s.data;
}

// Translate to the existing bridge's legacy bridge DTO, not a wire protocol.
// Incoming media URLs are untrusted metadata: downstream must keep safe-fetch checks.
export function toBridgeSegments(segments, { scope, index, replyIds = null } = {}) {
  const list = requireSegments(segments);
  const replies = replyIds ?? (() => {
    const refs = list.filter(s => s?.type === 'reply').map(s => refOf(scope, dataOf(s).message_seq));
    return refs.length ? index.registerMany(refs) : [];
  })();
  let pos = 0;
  return list.map(s => {
    const d = dataOf(s);
    switch (s.type) {
      case 'text': return segment('text', { text: str(d.text) });
      case 'mention': return segment('at', { qq: String(safeInteger(d.user_id, 'user_id')), name: str(d.name) });
      case 'mention_all': return segment('at', { qq: 'all' });
      case 'reply': return segment('reply', { id: String(replies[pos++]), message_seq: safeInteger(d.message_seq, 'message_seq', 0), sender_id: d.sender_id == null ? undefined : safeInteger(d.sender_id, 'sender_id') });
      case 'face': return segment('face', { id: str(d.face_id), is_large: d.is_large === true });
      case 'image': case 'record': case 'video':
        return segment(s.type, { resource_id: str(d.resource_id), url: str(d.temp_url), temp_url: str(d.temp_url), width: d.width, height: d.height, duration: d.duration, summary: str(d.summary), sub_type: d.sub_type });
      case 'market_face':
        return segment('market_face', { emoji_id: str(d.emoji_id), emoji_package_id: d.emoji_package_id, key: str(d.key), summary: str(d.summary), url: str(d.url) });
      case 'forward': return segment('forward', { id: str(d.forward_id), title: str(d.title), preview: Array.isArray(d.preview) ? d.preview.filter(x => typeof x === 'string') : [], summary: str(d.summary) });
      case 'light_app': return segment('json', { data: str(d.json_payload), app_name: str(d.app_name) });
      case 'file': return segment('file', { file_id: str(d.file_id), name: str(d.file_name), size: d.file_size, file_hash: d.file_hash });
      default: return segment('unsupported', { milky_type: s.type });
    }
  });
}

// Outgoing media must be explicitly approved by the caller after path/URL/size checks.
// Never turn inbound resource IDs or untrusted message strings into download URLs implicitly.
function mediaUri(d, type, authorizeMediaUri) {
  const uri = d.uri ?? d.file ?? d.url;
  if (typeof uri !== 'string' || !uri || typeof authorizeMediaUri !== 'function' || authorizeMediaUri(uri, type) !== true) throw new Error('Outgoing media URI has not been authorized');
  return uri;
}
export function toMilkySegments(message, { scope, index, allowMentionAll = false, authorizeMediaUri, allowLightApp = false } = {}) {
  const ctx = validScope(scope);
  const list = typeof message === 'string' ? text(message) : requireSegments(message);
  if (!list.length) throw new TypeError('Empty outgoing message');
  return list.map(s => {
    const d = dataOf(s);
    switch (s.type) {
      case 'text':
        if (typeof d.text !== 'string') throw new TypeError('Invalid text segment');
        return segment('text', { text: d.text }); // Plain text, no CQ parsing or escaping.
      case 'at':
        if (ctx.scene !== 'group') throw new Error('Mention requires group context');
        if (d.qq === 'all') {
          if (!allowMentionAll) throw new Error('@all is disabled');
          return segment('mention_all', {});
        }
        return segment('mention', { user_id: safeInteger(d.qq, 'qq') });
      case 'reply': {
        const ref = index?.resolve(d.id, ctx);
        if (!ref) throw new Error('Reply target not found in this conversation');
        return segment('reply', { message_seq: ref.messageSeq });
      }
      case 'image': return segment('image', { uri: mediaUri(d, s.type, authorizeMediaUri), ...(typeof d.summary === 'string' ? { summary: d.summary } : {}), ...(d.sub_type === 'sticker' ? { sub_type: 'sticker' } : {}) });
      case 'record': case 'video': return segment(s.type, { uri: mediaUri(d, s.type, authorizeMediaUri) });
      case 'json':
        if (!allowLightApp || typeof d.data !== 'string') throw new MilkyUnsupportedError('unapproved light_app sending');
        JSON.parse(d.data);
        return segment('light_app', { json_payload: d.data });
      // Current Lagrange outgoing polymorphic model does NOT register face or market_face.
      // Forward construction and arbitrary cards are not needed by the existing send path.
      default: throw new MilkyUnsupportedError(`outgoing segment ${s.type}`);
    }
  });
}

export function normalizeMessage(message, selfId, index) {
  const scope = { selfId: safeInteger(selfId, 'self_id'), scene: messageScene(message?.message_scene), peerId: safeInteger(message?.peer_id, 'peer_id') };
  const current = refOf(scope, message.message_seq);
  const senderId = safeInteger(message.sender_id, 'sender_id');
  if (scope.scene === 'friend' && senderId !== scope.peerId && senderId !== scope.selfId) throw new Error('Milky private message sender outside conversation');
  const time = safeInteger(message.time, 'time', 0);
  const source = requireSegments(message.segments);
  // Validate before allocating IDs; all message and reply IDs are committed in one batch.
  source.forEach(dataOf);
  const replyRefs = source.filter(s => s.type === 'reply').map(s => refOf(scope, s.data.message_seq));
  // Convert once with placeholders to validate every known field before touching persistent state.
  toBridgeSegments(source, { scope, index, replyIds: replyRefs.map(() => 0) });
  const [messageId, ...replyIds] = index.registerMany([current, ...replyRefs]);
  const segments = toBridgeSegments(source, { scope, index, replyIds });
  const isGroup = scope.scene === 'group';
  const sender = isGroup ? message.group_member : message.friend;
  const matchingSender = sender?.user_id != null && String(sender.user_id) === String(senderId);
  return {
    post_type: 'message', message_type: isGroup ? 'group' : 'private',
    sub_type: isGroup ? 'normal' : 'friend', self_id: scope.selfId,
    user_id: senderId, ...(isGroup ? { group_id: scope.peerId } : {}),
    peer_id: scope.peerId, message_scene: scope.scene, message_seq: current.messageSeq,
    message_id: messageId, time,
    sender: { user_id: senderId, nickname: matchingSender ? str(sender.nickname) : '', ...(isGroup && matchingSender ? { card: str(sender.card), role: str(sender.role), title: str(sender.title) } : {}) },
    message: segments, raw_message: segments.map(s => s.type === 'text' ? s.data.text : `[${s.type}]`).join('')
  };
}

export function normalizeEvent(event, index, expectedSelfId) {
  const selfId = safeInteger(event?.self_id, 'self_id');
  if (expectedSelfId == null || selfId !== safeInteger(expectedSelfId, 'expectedSelfId')) throw new Error('Milky event account not verified');
  const time = safeInteger(event.time, 'time', 0);
  const d = event.data;
  if (!d || typeof d !== 'object') throw new TypeError('Invalid event data');
  const base = { self_id: selfId, time };
  switch (event.event_type) {
    case 'message_receive': return normalizeMessage(d, selfId, index);
    case 'message_recall': {
      const ref = normalizeMessageRef({ selfId, scene: d.message_scene, peerId: d.peer_id, messageSeq: d.message_seq });
      const senderId = safeInteger(d.sender_id, 'sender_id');
      const operatorId = safeInteger(d.operator_id, 'operator_id');
      return { ...base, post_type: 'notice', notice_type: ref.scene === 'group' ? 'group_recall' : 'friend_recall', user_id: senderId, operator_id: operatorId, peer_id: ref.peerId, ...(ref.scene === 'group' ? { group_id: ref.peerId } : {}), message_id: index.markRecalled(ref), message_seq: ref.messageSeq };
    }
    case 'group_nudge': {
      const senderId = safeInteger(d.sender_id, 'sender_id');
      return { ...base, post_type: 'notice', notice_type: 'notify', sub_type: 'poke', group_id: safeInteger(d.group_id, 'group_id'), user_id: senderId, sender_id: senderId, target_id: safeInteger(d.receiver_id, 'receiver_id') };
    }
    case 'bot_offline': return { ...base, post_type: 'notice', notice_type: 'bot_status', sub_type: 'offline', reason: str(d.reason) };
    default: return null; // Original Milky event remains available to explicitly registered consumers.
  }
}

export function registerSentMessage(result, scope, index) {
  return index.register(refOf(scope, result?.message_seq));
}
