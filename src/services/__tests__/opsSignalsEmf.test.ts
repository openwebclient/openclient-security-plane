import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildOpsEmfPayload, clampOpsText, computeOpsP95, OPS_SIGNALS_LIMITS } from '../opsSignalsEmf.ts';

describe('opsSignalsEmf', () => {
  it('should clamp text, compute p95 percentiles, and emit CloudWatch EMF records', () => {
    assert.equal(clampOpsText('  test  '), 'test');
    assert.equal(clampOpsText('a'.repeat(300)).length, OPS_SIGNALS_LIMITS.maxStringLen);
    assert.equal(computeOpsP95([]), null);
    assert.equal(computeOpsP95([10, 50, 100]), 100);

    const emf = buildOpsEmfPayload('prod', 'media-app', 4, 1, 820);
    assert.equal(emf['App'], 'media-app');
    assert.equal(emf['SignalsIngested'], 4);
    assert.equal(emf['ClientErrors'], 1);
    assert.equal(emf['LargestContentfulPaintMs'], 820);
  });
});
