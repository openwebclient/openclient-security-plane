import { MS_PER_SECOND } from '#src/constants/time';
import type { NormalizedRealtimeEvent, RealtimeEventKind } from './realtimeWssTypes.ts';

const EVENTSUB_KIND_MAP = Object.freeze({
  'channel.chat.message': 'chat',
  'channel.moderate': 'moderation',
  'channel.ban': 'moderation',
  'channel.channel_points_custom_reward_redemption.add': 'channel_points',
  'channel.poll.begin': 'poll',
  'channel.poll.end': 'poll',
  'channel.prediction.begin': 'prediction',
  'channel.prediction.end': 'prediction',
  'channel.raid': 'raid',
  'channel.hype_train.begin': 'hype_train',
  'user.whisper.message': 'whisper',
  'drop.entitlement.grant': 'drops',
  session_keepalive: 'heartbeat',
} as const satisfies Readonly<Record<string, RealtimeEventKind>>);

const EVENTSUB_KIND_LOOKUP: ReadonlyMap<string, RealtimeEventKind> = new Map(
  Object.entries(EVENTSUB_KIND_MAP),
);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readStr(record: Record<string, unknown>, key: string): string | undefined {
  const val = record[key];
  return typeof val === 'string' && val.length > 0 ? val : undefined;
}

function normalizeIrcLine(raw: string, providerId: string, nowMs: number): NormalizedRealtimeEvent {
  const privmsg = /^:([^!\s]+)![^\s]+\s+PRIVMSG\s+#([^\s]+)\s+:(.+)$/.exec(raw);
  if (privmsg) {
    return {
      kind: EVENTSUB_KIND_MAP['channel.chat.message'],
      providerId,
      eventId: `irc-${nowMs}`,
      occurredAtEpochMs: nowMs,
      channelId: privmsg[2],
      actor: privmsg[1],
      text: privmsg[3],
      payload: { raw },
    };
  }

  const kind: RealtimeEventKind = raw.startsWith('PING') || raw.startsWith('PONG') ? 'heartbeat' : 'unknown';
  return { kind, providerId, eventId: `irc-${nowMs}`, occurredAtEpochMs: nowMs, text: raw, payload: { raw } };
}

function readRecord(record: Record<string, unknown>, key: string): Record<string, unknown> {
  const val = record[key];
  return isPlainRecord(val) ? val : {};
}

/** Parses an EventSub JSON frame or raw IRC line into a normalized event without leaking secrets. */
export function normalizeRealtimeFrame(raw: string, providerId: string, nowMs: number): NormalizedRealtimeEvent {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return normalizeIrcLine(trimmed, providerId, nowMs);

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { kind: 'unknown', providerId, eventId: `raw-${nowMs}`, occurredAtEpochMs: nowMs, payload: { raw: trimmed } };
  }
  if (!isPlainRecord(parsed)) {
    return { kind: 'unknown', providerId, eventId: `raw-${nowMs}`, occurredAtEpochMs: nowMs, payload: {} };
  }

  const meta = readRecord(parsed, 'metadata');
  const payload = isPlainRecord(parsed['payload']) ? parsed['payload'] : parsed;
  const sub = readRecord(payload, 'subscription');
  const evt = isPlainRecord(payload['event']) ? payload['event'] : payload;
  const rawType = readStr(meta, 'message_type') === 'session_keepalive'
    ? 'session_keepalive'
    : (readStr(sub, 'type') ?? readStr(parsed, 'type') ?? 'unknown');

  return {
    kind: EVENTSUB_KIND_LOOKUP.get(rawType) ?? 'unknown',
    providerId,
    eventId: readStr(meta, 'message_id') ?? readStr(evt, 'id') ?? `evt-${nowMs}`,
    occurredAtEpochMs: nowMs,
    channelId: readStr(evt, 'broadcaster_user_id') ?? readStr(evt, 'channel_id'),
    actor: readStr(evt, 'chatter_user_login') ?? readStr(evt, 'user_login'),
    text: readStr(evt, 'message') ?? readStr(readRecord(evt, 'message'), 'text'),
    payload: evt,
  };
}

/** Stateful token-bucket rate limiter protecting EventSub/IRC dispatch quotas. */
export class TokenBucketLimiter {
  private tokens: number;
  private lastRefillMs: number;
  private readonly capacity: number;
  private readonly refillPerMs: number;

  constructor(capacity: number, refillPerSec: number, nowMs: number) {
    this.capacity = Math.max(1, capacity);
    this.tokens = this.capacity;
    this.refillPerMs = Math.max(0.001, refillPerSec / MS_PER_SECOND);
    this.lastRefillMs = nowMs;
  }

  consume(nowMs: number): boolean {
    const elapsed = Math.max(0, nowMs - this.lastRefillMs);
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerMs);
    this.lastRefillMs = nowMs;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
