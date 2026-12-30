import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mockSecurityPlaneConfig, mockUserEntitlements } from '#src/__fixtures__/index';
import { SecurityDomainError } from '#src/errors/index';
import { createServices } from '#src/services/index';
import type { SecurityAuditRecord } from '#src/types/event';

describe('DeviceAuthService hardening', () => {
  it('issues hardened challenge with signed QR payload, verifies once, binds fingerprint, and records sanitized audit', async () => {
    let now = 1_700_000_000;
    const audits: SecurityAuditRecord[] = [];
    const services = createServices(mockSecurityPlaneConfig(), {
      nowEpochSec: () => now,
      onAudit: (rec) => audits.push(rec),
    });

    const started = await services.deviceAuthService.startHardenedDeviceAuthorization(
      {
        deviceId: 'tv-hardened-1',
        clientClass: 'smart-tv',
        clientIp: '198.51.100.10',
        deviceFingerprint: { model: 'OLED-C3', os: 'webOS' },
        ttlSec: 180,
      },
      'corr-hard-1',
    );

    assert.equal(started.schemaVersion, '1.0.0');
    assert.ok(started.challengeId);
    assert.ok(started.fingerprintHash);
    assert.equal(started.qrToken.alg, 'ES256');

    const verified = await services.deviceAuthService.verifyQrActivationToken(
      {
        qrToken: started.qrToken,
        clientIp: '198.51.100.10',
        deviceFingerprint: { os: 'webos', model: 'oled-c3' },
      },
      'corr-hard-2',
    );
    assert.equal(verified.valid, true);

    await assert.rejects(
      () =>
        services.deviceAuthService.verifyQrActivationToken(
          { qrToken: started.qrToken, clientIp: '198.51.100.10', deviceFingerprint: { model: 'OLED-C3', os: 'webOS' } },
          'corr-hard-3',
        ),
      (err: unknown) => err instanceof SecurityDomainError && err.statusCode === 409 && err.errorCode === 'QR_PAYLOAD_REPLAYED',
    );

    await services.deviceAuthService.approveDeviceAuthorization(
      started.userCode,
      'user-hard-1',
      mockUserEntitlements(),
      true,
      'corr-hard-4',
    );

    await assert.rejects(
      () =>
        services.deviceAuthService.exchangeDeviceCode(started.deviceCode, 'corr-hard-5', {
          deviceFingerprint: { model: 'SPOOFED', os: 'Linux' },
          clientIp: '198.51.100.10',
        }),
      (err: unknown) => err instanceof SecurityDomainError && err.statusCode === 403 && err.errorCode === 'DEVICE_FINGERPRINT_MISMATCH',
    );

    const tokens = await services.deviceAuthService.exchangeDeviceCode(started.deviceCode, 'corr-hard-6', {
      deviceFingerprint: { model: 'OLED-C3', os: 'webOS' },
      clientIp: '198.51.100.10',
    });
    assert.ok(tokens.accessToken);

    const trail = await services.deviceAuthService.getActivationAuditTrail(started.challengeId);
    assert.ok(trail.length >= 5);
    const serializedTrail = JSON.stringify(trail);
    assert.equal(serializedTrail.includes(started.deviceCode), false);
    assert.equal(serializedTrail.includes('198.51.100.10'), false);
    assert.ok(audits.length >= 5);
  });

  it('enforces per-IP rate limits with 429 retryAfterSeconds and supports explicit revocation', async () => {
    const now = 1_700_000_000;
    const services = createServices(mockSecurityPlaneConfig(), { nowEpochSec: () => now });

    const started = await services.deviceAuthService.startHardenedDeviceAuthorization(
      {
        deviceId: 'tv-rate-1',
        clientIp: '203.0.113.99',
        policy: { maxIpAttemptsPerWindow: 2, rateLimitWindowSec: 60 },
      },
      'corr-rate-1',
    );

    const revoked = await services.deviceAuthService.revokeDeviceAuthorization(
      { challengeId: started.challengeId, reason: 'USER_CANCELLED' },
      'corr-rate-2',
    );
    assert.equal(revoked.status, 'REVOKED');

    await assert.rejects(
      () => services.deviceAuthService.exchangeDeviceCode(started.deviceCode, 'corr-rate-3'),
      (err: unknown) => err instanceof SecurityDomainError && err.statusCode === 403 && err.errorCode === 'DEVICE_ACTIVATION_REVOKED',
    );

    await services.deviceAuthService.startHardenedDeviceAuthorization(
      { deviceId: 'tv-rate-2', clientIp: '203.0.113.99', policy: { maxIpAttemptsPerWindow: 2, rateLimitWindowSec: 60 } },
      'corr-rate-4',
    );

    await assert.rejects(
      () =>
        services.deviceAuthService.startHardenedDeviceAuthorization(
          { deviceId: 'tv-rate-3', clientIp: '203.0.113.99', policy: { maxIpAttemptsPerWindow: 2, rateLimitWindowSec: 60 } },
          'corr-rate-5',
        ),
      (err: unknown) =>
        err instanceof SecurityDomainError
        && err.statusCode === 429
        && err.errorCode === 'RATE_LIMIT_EXCEEDED'
        && typeof err.retryAfterSeconds === 'number'
        && err.retryAfterSeconds >= 1,
    );
  });
});
