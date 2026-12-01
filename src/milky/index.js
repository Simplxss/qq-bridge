export { resolveMilkyConfig, safeInteger, messageScene } from './connection.js';
export { MilkyClient, MilkyApiError, MilkyUnsupportedError } from './client.js';
export { MilkyEventClient, MilkyEventDeduplicator } from './events.js';
export { MessageIndex, normalizeMessageRef } from './message-index.js';
export { text, toBridgeSegments, toMilkySegments, normalizeMessage, normalizeEvent, registerSentMessage } from './message.js';
