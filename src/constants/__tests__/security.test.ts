import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSecurityAuditRecord } from '../envelopes.ts';
import {
  BEX_CODES,
  CORRUPT_TOKEN_PROVIDER_CODES,
  DEVICE_ACTIVATION_STATUSES,
  INSUFFICIENT_SCOPE_PROVIDER_CODES,
  MATURITY_RANK,
  MATURITY_RATINGS,
  PARTITION_PREFIXES,
  REDACTED_AUDIT_FIELDS,
  SECURITY_AUDIT_EVENTS,
  SECURITY_AUDIT_SEVERITIES,
  isDeviceActivationStatus,
  isMaturityRating,
  isSecurityAuditSeverity,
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

  it('freezes and validates SECURITY_AUDIT_SEVERITIES, DEVICE_ACTIVATION_STATUSES, and MATURITY_RATINGS', () => {
    assert.ok(Object.isFrozen(SECURITY_AUDIT_SEVERITIES));
    assert.ok(Object.isFrozen(DEVICE_ACTIVATION_STATUSES));
    assert.ok(Object.isFrozen(MATURITY_RATINGS));

    for (const severity of Object.values(SECURITY_AUDIT_SEVERITIES)) {
      assert.equal(isSecurityAuditSeverity(severity), true);
    }
    assert.equal(isSecurityAuditSeverity('DEBUG'), false);
    assert.equal(isSecurityAuditSeverity(null), false);

    for (const status of Object.values(DEVICE_ACTIVATION_STATUSES)) {
      assert.equal(isDeviceActivationStatus(status), true);
    }
    assert.equal(isDeviceActivationStatus('EXPIRED'), false);
    assert.equal(isDeviceActivationStatus(42), false);

    for (const rating of Object.values(MATURITY_RATINGS)) {
      assert.equal(isMaturityRating(rating), true);
    }
    assert.equal(isMaturityRating('NC-17'), false);
    assert.equal(isMaturityRating(undefined), false);
  });

  it('builds standardized SecurityAuditRecord envelopes via createSecurityAuditRecord', () => {
    const record = createSecurityAuditRecord({
      timestamp: '2027-01-01T00:00:00.000Z',
      correlationId: 'corr-123',
      eventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_STARTED,
      severity: SECURITY_AUDIT_SEVERITIES.INFO,
      details: { deviceId: 'dev-1' },
    });

    assert.deepEqual(record, {
      timestamp: '2027-01-01T00:00:00.000Z',
      correlationId: 'corr-123',
      eventType: SECURITY_AUDIT_EVENTS.DEVICE_AUTH_STARTED,
      severity: 'INFO',
      details: { deviceId: 'dev-1' },
    });
  });
});
