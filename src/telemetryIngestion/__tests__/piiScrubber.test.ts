import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PII_SCRUB_MODES, scrubTelemetryPayload } from '../index.ts';

describe('scrubTelemetryPayload', () => {
  it('redacts sensitive keys and inline email, IPv4, and Bearer patterns', () => {
    const result = scrubTelemetryPayload({
      mediaId: 'm-1',
      ipAddress: '192.168.1.44',
      nested: {
        userEmail: 'alice@example.com',
        notes: ['Contact bob@example.org from 10.0.0.5', 'Bearer abcdef1234567890'],
      },
    });

    assert.equal(result.payload['ipAddress'], '[REDACTED]');
    assert.deepEqual(result.payload['nested'], {
      notes: [
        'Contact [REDACTED] from [REDACTED]',
        '[REDACTED]',
      ],
      userEmail: '[REDACTED]',
    });
    assert.deepEqual(result.scrubbedFields, [
      'ipAddress',
      'nested.notes[0]',
      'nested.notes[1]',
      'nested.userEmail',
    ]);
  });

  it('supports deterministic sha256 hashing mode and custom sensitiveKeys', () => {
    const first = scrubTelemetryPayload(
      {
        deviceOwner: 'Jane Doe',
        email: 'jane@example.com',
      },
      {
        mode: PII_SCRUB_MODES.HASH,
        hashSalt: 'salt-1',
        sensitiveKeys: ['deviceOwner'],
      },
    );
    const second = scrubTelemetryPayload(
      {
        deviceOwner: 'Jane Doe',
        email: 'jane@example.com',
      },
      {
        mode: PII_SCRUB_MODES.HASH,
        hashSalt: 'salt-1',
        sensitiveKeys: ['deviceOwner'],
      },
    );

    assert.match(String(first.payload['email']), /^sha256:[0-9a-f]{16}$/);
    assert.match(String(first.payload['deviceOwner']), /^sha256:[0-9a-f]{16}$/);
    assert.deepEqual(first, second);
  });
});
