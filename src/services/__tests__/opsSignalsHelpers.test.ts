import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildOpsEmfPayload,
  clampOpsText,
  computeOpsP95,
  parseOpsSignalKind,
  sanitizeOpsSignalEvent,
  scrubOpsPiiText,
} from '../opsSignalsHelpers.ts';

describe('opsSignalsHelpers', () => {
  it('should validate signal kinds, clamp text, redact attrs, and compute p95 cleanly', () => {
    assert.equal(parseOpsSignalKind('web_vital'), 'web_vital');
    assert.equal(parseOpsSignalKind('bad_kind'), null);
    assert.equal(clampOpsText('  hello  '), 'hello');
    assert.equal(computeOpsP95([]), null);
    assert.equal(computeOpsP95([10, 20, 30, 100]), 100);

    const sanitized = sanitizeOpsSignalEvent(
      {
        kind: 'runtime_error',
        name: 'Failed fetching http://192.168.1.50:8096/Items?api_key=secret99',
        route: '/player/scifi-007',
        attrs: {
          accessToken: 'secret',
          errorCode: 'ERR-NET-001',
          correlationId: 'corr-abc-123',
          detail: 'User user@example.com failed with Bearer tok_12345 at https://internal.lan:8096/auth',
        },
      },
      'desktop',
      'sess-1',
    );
    assert.ok(sanitized);
    assert.equal(sanitized.errorCode, 'ERR-NET-001');
    assert.equal(sanitized.correlationId, 'corr-abc-123');
    assert.equal(sanitized.attrs?.['accessToken'], '[REDACTED]');
    assert.equal(sanitized.name.includes('192.168.1.50'), false);
    assert.equal(sanitized.name.includes('[REDACTED_URL]'), true);
    const detail = String(sanitized.attrs?.['detail'] ?? '');
    assert.equal(detail.includes('user@example.com'), false);
    assert.equal(detail.includes('tok_12345'), false);
    assert.equal(detail.includes('internal.lan'), false);
    assert.equal(scrubOpsPiiText('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig'), '[REDACTED_JWT]');

    const emf = buildOpsEmfPayload('dev', 'workbench', 2, 1, 950);
    assert.equal(emf['App'], 'workbench');
    assert.equal(emf['LargestContentfulPaintMs'], 950);
  });

  it('should reject invalid errorCode or correlationId values while preserving valid BEX/ERR codes', () => {
    const valid = sanitizeOpsSignalEvent(
      { kind: 'runtime_error', name: 'GeoGate', errorCode: 'BEX-GEO-LOCATION', correlationId: 'corr_99' },
      'tv',
      'sess-2',
    );
    assert.equal(valid?.errorCode, 'BEX-GEO-LOCATION');
    assert.equal(valid?.correlationId, 'corr_99');

    const invalid = sanitizeOpsSignalEvent(
      { kind: 'runtime_error', name: 'Bad', errorCode: 'NOT_A_CODE', correlationId: 'bad corr id with spaces' },
      'tv',
      'sess-2',
    );
    assert.equal(invalid?.errorCode, undefined);
    assert.equal(invalid?.correlationId, undefined);
  });
});
