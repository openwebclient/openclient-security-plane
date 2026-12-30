import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeRealtimeFrame, TokenBucketLimiter } from '../realtimeWssNormalize.ts';

describe('realtimeWssNormalize', () => {
  it('normalizes EventSub chat, moderation, raid, and keepalive frames', () => {
    const chat = normalizeRealtimeFrame(
      JSON.stringify({
        metadata: { message_id: 'm1', message_type: 'notification' },
        payload: {
          subscription: { type: 'channel.chat.message' },
          event: { broadcaster_user_id: 'b1', chatter_user_login: 'alice', message: { text: 'hello' } },
        },
      }),
      'twitch',
      1000,
    );
    assert.equal(chat.kind, 'chat');
    assert.equal(chat.channelId, 'b1');
    assert.equal(chat.actor, 'alice');
    assert.equal(chat.text, 'hello');

    const keepalive = normalizeRealtimeFrame(
      JSON.stringify({ metadata: { message_id: 'k1', message_type: 'session_keepalive' }, payload: {} }),
      'twitch',
      1001,
    );
    assert.equal(keepalive.kind, 'heartbeat');

    const raid = normalizeRealtimeFrame(
      JSON.stringify({ payload: { subscription: { type: 'channel.raid' }, event: { broadcaster_user_id: 'b2' } } }),
      'twitch',
      1002,
    );
    assert.equal(raid.kind, 'raid');
  });

  it('normalizes IRC PRIVMSG and PING lines and handles malformed JSON safely', () => {
    const irc = normalizeRealtimeFrame(':bob!bob@bob.tmi.twitch.tv PRIVMSG #chan1 :gg wp', 'twitch', 2000);
    assert.equal(irc.kind, 'chat');
    assert.equal(irc.actor, 'bob');
    assert.equal(irc.channelId, 'chan1');
    assert.equal(irc.text, 'gg wp');

    const ping = normalizeRealtimeFrame('PING :tmi.twitch.tv', 'twitch', 2001);
    assert.equal(ping.kind, 'heartbeat');

    const badJson = normalizeRealtimeFrame('{not-json', 'twitch', 2002);
    assert.equal(badJson.kind, 'unknown');
  });

  it('enforces token-bucket capacity and time-based refill', () => {
    const limiter = new TokenBucketLimiter(2, 10, 0);
    assert.equal(limiter.consume(0), true);
    assert.equal(limiter.consume(0), true);
    assert.equal(limiter.consume(0), false);
    assert.equal(limiter.consume(100), true);
  });
});
