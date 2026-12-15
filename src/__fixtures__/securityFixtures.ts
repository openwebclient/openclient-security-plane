import type { SecurityPlaneConfig, UserEntitlements } from '../types/index.ts';

/**
 * Reusable generic fixture factory implementing RFC-001 §10.2 (`mockFactory<T>`).
 */
export function mockFactory<T extends object>(defaults: T): (overrides?: Partial<T>) => T {
  return (overrides: Partial<T> = {}): T => ({ ...defaults, ...overrides });
}

export const mockSecurityPlaneConfig = mockFactory<SecurityPlaneConfig>({
  stage: 'test',
  issuer: 'https://security.openclient.test',
  audience: 'openclient-test-clients',
  verificationUri: 'https://app.openclient.test/activate',
  cloudfrontDomain: 'https://cdn.openclient.test',
  cloudfrontKeyPairId: 'K2TESTKEYPAIR',
  tableName: 'openclient-security-plane-test',
  signingKeyId: 'alias/openclient-test-signing',
  vaultKeyId: 'alias/openclient-test-vault',
  deviceCodeTtlSec: 600,
  accessTokenTtlSec: 900,
  refreshTokenTtlSec: 2592000,
  leaseTtlSec: 120,
  playbackTokenTtlSec: 300,
  oauthRefreshBufferSec: 300,
  maxRefreshRetries: 3,
});

export const mockUserEntitlements = mockFactory<UserEntitlements>({
  isPremium: true,
  maxConcurrentStreams: 2,
  maxMaturityRating: 'TV-MA',
  countryCode: 'US',
});
