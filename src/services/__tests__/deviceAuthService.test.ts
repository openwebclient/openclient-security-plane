import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import { verifyJwt } from '#src/crypto/tokenUtils';
import { SecurityDomainError } from '#src/errors/index';
import type { SecurityPlaneServices } from '#src/types/dependencies';
import type { SecurityAuditRecord } from '#src/types/event';
import { mockSecurityPlaneConfig, mockUserEntitlements } from '#src/__fixtures__/index';
import type { DeviceAuthService } from '../deviceAuthService.ts';
import { createServices } from '../index.ts';

function matchesDomainError(err: unknown, statusCode: number, errorCode: string): boolean {
  return err instanceof SecurityDomainError && err.statusCode === statusCode && err.errorCode === errorCode;
}

describe('DeviceAuthService (RFC 8628 + OAuth 2.1 Replay Detection)', () => {
  let sut: DeviceAuthService;
  let services: SecurityPlaneServices;
  let nowSec: number;
  let audits: SecurityAuditRecord[];

  beforeEach(() => {
    nowSec = 1_750_000_000;
    audits = [];
    services = createServices(mockSecurityPlaneConfig(), {
      nowEpochSec: () => nowSec,
      onAudit: (rec) => audits.push(rec),
    });
    sut = services.deviceAuthService;
  });

  it('completes RFC 8628 QR activation and issues KMS-signed ES256 JWT + rotating refresh token', async () => {
    const start = await sut.startDeviceAuthorization('tv-living-room', 'smart-tv', 'corr-1');
    assert.match(start.userCode, /^[A-Z0-9]{3}-[A-Z0-9]{3}$/);
    assert.equal(start.status, 'PENDING');

    await assert.rejects(
      () => sut.exchangeDeviceCode(start.deviceCode, 'corr-1'),
      (err) => matchesDomainError(err, 428, 'AUTHORIZATION_PENDING'),
    );

    const approved = await sut.approveDeviceAuthorization(
      start.userCode,
      'user-42',
      mockUserEntitlements({ maxConcurrentStreams: 2 }),
      true,
      'corr-2',
    );
    assert.equal(approved.status, 'APPROVED');

    const pair = await sut.exchangeDeviceCode(start.deviceCode, 'corr-3');
    assert.equal(pair.tokenType, 'Bearer');
    assert.equal(pair.generation, 1);

    const verified = await verifyJwt(pair.accessToken, services.crypto, nowSec);
    assert.ok(verified);
    assert.equal(verified.header.alg, 'ES256');
    assert.equal(verified.claims['sub'], 'user-42');
    assert.equal(verified.claims['deviceId'], 'tv-living-room');

    await assert.rejects(
      () => sut.exchangeDeviceCode(start.deviceCode, 'corr-4'),
      (err) => matchesDomainError(err, 400, 'EXPIRED_TOKEN'),
    );
  });

  it('rotates refresh tokens and revokes the entire token family on replay attack', async () => {
    const start = await sut.startDeviceAuthorization('console-ps5', 'console', 'corr-a');
    await sut.approveDeviceAuthorization(start.userCode, 'user-99', mockUserEntitlements(), true, 'corr-b');
    const gen1 = await sut.exchangeDeviceCode(start.deviceCode, 'corr-c');

    const gen2 = await sut.rotateRefreshToken(gen1.familyId, gen1.refreshToken, 'corr-d');
    assert.equal(gen2.generation, 2);
    assert.notEqual(gen2.refreshToken, gen1.refreshToken);

    await assert.rejects(
      () => sut.rotateRefreshToken(gen1.familyId, gen1.refreshToken, 'corr-replay'),
      (err) => matchesDomainError(err, 401, 'TOKEN_REUSE_REVOKED'),
    );

    assert.ok(audits.some((a) => a.eventType === SECURITY_AUDIT_EVENTS.TOKEN_REUSE_DETECTED && a.severity === 'HIGH'));

    await assert.rejects(
      () => sut.rotateRefreshToken(gen2.familyId, gen2.refreshToken, 'corr-post-revoke'),
      (err) => matchesDomainError(err, 401, 'TOKEN_REUSE_REVOKED'),
    );
  });

  it('handles denied and TTL-expired device codes cleanly', async () => {
    const deniedStart = await sut.startDeviceAuthorization('tv-2', 'smart-tv', 'corr-d1');
    await sut.approveDeviceAuthorization(deniedStart.userCode, 'user-1', mockUserEntitlements(), false, 'corr-d2');
    await assert.rejects(
      () => sut.exchangeDeviceCode(deniedStart.deviceCode, 'corr-d3'),
      (err) => matchesDomainError(err, 403, 'ACCESS_DENIED'),
    );

    const expiredStart = await sut.startDeviceAuthorization('tv-3', 'smart-tv', 'corr-e1');
    nowSec += 700;
    await assert.rejects(
      () => sut.exchangeDeviceCode(expiredStart.deviceCode, 'corr-e2'),
      (err) => matchesDomainError(err, 400, 'EXPIRED_TOKEN'),
    );
  });
});
