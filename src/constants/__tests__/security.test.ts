import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BEX_CODES,
  CORRUPT_TOKEN_PROVIDER_CODES,
  INSUFFICIENT_SCOPE_PROVIDER_CODES,
  MATURITY_RANK,
  PARTITION_PREFIXES,
  REDACTED_AUDIT_FIELDS,
  SECURITY_AUDIT_EVENTS,
} from '../security.ts';

describe('constants/security', () => {
  it('should define strictly ordered maturity ranks and BEX-* restriction codes', () => {
    assert.ok((MATURITY_RANK['G'] ?? 0) < (MATURITY_RANK['PG'] ?? 0));
    assert.ok((MATURITY_RANK['PG'] ?? 0) < (MATURITY_RANK['PG-13'] ?? 0));
    assert.ok((MATURITY_RANK['PG-13'] ?? 0) < (MATURITY_RANK['TV-MA'] ?? 0));

    assert.ok(BEX_CODES.STREAM_LIMIT_REACHED.startsWith('BEX-'));
    assert.ok(PARTITION_PREFIXES.VAULT.endsWith('#'));
    assert.ok(CORRUPT_TOKEN_PROVIDER_CODES.includes('invalid_grant'));
    assert.ok(INSUFFICIENT_SCOPE_PROVIDER_CODES.includes('insufficient_scope'));
    assert.ok(REDACTED_AUDIT_FIELDS.has('accessToken'));
    assert.equal(SECURITY_AUDIT_EVENTS.TOKEN_REUSE_DETECTED, 'SECURITY_TOKEN_REUSE_DETECTED');
  });
});
