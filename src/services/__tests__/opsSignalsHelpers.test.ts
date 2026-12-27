import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildOpsEmfPayload,
  clampOpsText,
  computeOpsP95,
  parseOpsSignalKind,
  sanitizeOpsSignalEvent,
} from '../opsSignalsHelpers.ts';

describe('opsSignalsHelpers', () => {
  it('should validate signal kinds, clamp text, redact attrs, and compute p95 cleanly', () => {
    assert.equal(parseOpsSignalKind('web_vital'), 'web_vital');
    assert.equal(parseOpsSignalKind('bad_kind'), null);
    assert.equal(clampOpsText('  hello  '), 'hello');
    assert.equal(computeOpsP95([]), null);
    assert.equal(computeOpsP95([10, 20, 30, 100]), 100);

    const sanitized = sanitizeOpsSignalEvent(
      { kind: 'runtime_error', name: 'Boom', attrs: { accessToken: 'secret', detail: 'ok' } },
      'desktop',
      'sess-1',
    );
    assert.ok(sanitized);
    assert.equal(sanitized.attrs?.['accessToken'], '[REDACTED]');

    const emf = buildOpsEmfPayload('dev', 'workbench', 2, 1, 950);
    assert.equal(emf['App'], 'workbench');
    assert.equal(emf['LargestContentfulPaintMs'], 950);
  });
});
