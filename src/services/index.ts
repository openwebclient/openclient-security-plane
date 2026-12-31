import { createLocalKmsCryptoProvider } from '#src/crypto/kmsSigner';
import { redactSensitiveFields } from '#src/crypto/tokenUtils';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { CreateServicesOverrides, SecurityPlaneServices } from '#src/types/dependencies';
import type { UpstreamOAuthClient } from '#src/types/domain';
import type { SecurityAuditRecord } from '#src/types/event';
import { DeviceAuthService } from './deviceAuthService.ts';
import { FeatureFlagService } from './featureFlagService.ts';
import { IngestIntakeService } from './ingestIntakeService.ts';
import { OAuthVaultService } from './oauthVaultService.ts';
import { OpsSignalsService } from './opsSignalsService.ts';
import { PlaybackLeaseService } from './playbackLeaseService.ts';
import { ProfilePreferencesService } from './profilePreferencesService.ts';

const REQUIRED_CONFIG_KEYS: ReadonlyArray<keyof SecurityPlaneConfig> = [
  'stage',
  'issuer',
  'audience',
  'verificationUri',
  'cloudfrontDomain',
  'cloudfrontKeyPairId',
  'tableName',
  'signingKeyId',
  'vaultKeyId',
];

const MAX_SHORT_LIVED_JWT_TTL_SEC = 900;

function assertValidConfig(config: Partial<SecurityPlaneConfig> | null | undefined): asserts config is SecurityPlaneConfig {
  if (!config || typeof config !== 'object') {
    throw new TypeError(`config must contain ${REQUIRED_CONFIG_KEYS.join(', ')}`);
  }

  for (const key of REQUIRED_CONFIG_KEYS) {
    const val = config[key];
    if (typeof val !== 'string' || val.trim().length === 0) {
      throw new TypeError(`config must contain non-empty string "${key}"`);
    }
  }

  if (typeof config.accessTokenTtlSec === 'number' && config.accessTokenTtlSec > MAX_SHORT_LIVED_JWT_TTL_SEC) {
    throw new TypeError(`config.accessTokenTtlSec must be <= ${MAX_SHORT_LIVED_JWT_TTL_SEC}s (RFC-003 v1.1 §2.2)`);
  }

  if (typeof config.playbackTokenTtlSec === 'number' && config.playbackTokenTtlSec > MAX_SHORT_LIVED_JWT_TTL_SEC) {
    throw new TypeError(`config.playbackTokenTtlSec must be <= ${MAX_SHORT_LIVED_JWT_TTL_SEC}s (RFC-003 v1.1 §2.2)`);
  }
}

const DEFAULT_UPSTREAM_OAUTH: UpstreamOAuthClient = {
  async refreshToken(provider: string, refreshToken: string) {
    return {
      accessToken: `refreshed-access-${provider}-${refreshToken.slice(0, 6)}`,
      refreshToken: `refreshed-rt-${provider}-${Date.now()}`,
      expiresInSec: 3600,
      scope: 'presence:write',
    };
  },
};

/**
 * Wires all domain services once with constructor-injected collaborators and fail-fast
 * startup validation (RFC-001 §6.6 & §8.2 Tier A).
 */
export function createServices(
  config: Partial<SecurityPlaneConfig>,
  overrides: CreateServicesOverrides = {},
): SecurityPlaneServices {
  assertValidConfig(config);

  const nowEpochSec = overrides.nowEpochSec ?? (() => Math.floor(Date.now() / 1000));
  const store = overrides.store ?? createInMemoryDynamoStore(nowEpochSec);
  const crypto = overrides.crypto ?? createLocalKmsCryptoProvider(config.signingKeyId, config.vaultKeyId);
  const upstreamOAuth = overrides.upstreamOAuth ?? DEFAULT_UPSTREAM_OAUTH;

  const emitAudit = (record: SecurityAuditRecord): void => {
    const safeRecord: SecurityAuditRecord = { ...record, details: redactSensitiveFields(record.details) };
    overrides.onAudit?.(safeRecord);
  };

  const deviceAuthService = new DeviceAuthService(config, store, crypto, nowEpochSec, emitAudit);
  const playbackLeaseService = new PlaybackLeaseService(config, store, crypto, nowEpochSec, emitAudit);
  const oauthVaultService = new OAuthVaultService(config, store, crypto, upstreamOAuth, nowEpochSec, emitAudit);
  const opsSignalsService = new OpsSignalsService(config.stage, overrides.onOpsMetricLog);
  const featureFlagService = new FeatureFlagService(config, store, crypto, nowEpochSec, emitAudit);
  const ingestIntakeService = new IngestIntakeService(config, store, nowEpochSec, emitAudit);

  const profilePreferencesService = new ProfilePreferencesService(store, nowEpochSec, emitAudit);

  return Object.freeze({
    config,
    store,
    crypto,
    deviceAuthService,
    playbackLeaseService,
    oauthVaultService,
    opsSignalsService,
    featureFlagService,
    ingestIntakeService,
    profilePreferencesService,
    emitAudit,
  });
}

export {
  ChannelBroadcastService,
  ChecksumConflictError,
  computeCanonicalChecksum,
  type ChannelBroadcastReport,
  type ChannelSubscriber,
  type ChecksummedChannelState,
} from './channelBroadcastService.ts';
export { DeviceAuthService } from './deviceAuthService.ts';
export { ExternalOAuthBrokerService } from './externalOAuthBrokerService.ts';
export type {
  ExchangePkceCodeInput,
  ExternalDeviceCodeStartResult,
  ExternalDevicePollResult,
  ExternalDevicePollStatus,
  ExternalOAuthHttpClient,
  ExternalOAuthHttpResponse,
  ExternalOAuthProviderConfig,
  PkceAuthStartResult,
  PollExternalDeviceCodeInput,
  StartExternalDeviceCodeInput,
  StartPkceAuthInput,
} from './externalOAuthBrokerTypes.ts';
export { FeatureFlagService } from './featureFlagService.ts';
export { IngestIntakeService } from './ingestIntakeService.ts';
export { OAuthVaultService, type OAuthVaultStatus } from './oauthVaultService.ts';
export {
  OPS_SIGNALS_LIMITS,
  OpsSignalsService,
  type OpsSignalEvent,
  type OpsSignalKind,
  type OpsSignalsBatchInput,
  type OpsSignalsIngestResult,
  type OpsSignalsSummary,
} from './opsSignalsService.ts';
export {
  executePartnerFanout,
  type LinkedPartnerAccount,
  type PartnerErrorDisposition,
  type PartnerFanoutFailure,
  type PartnerFanoutOptions,
  type PartnerFanoutReport,
} from './partnerFanoutService.ts';
export { PlaybackLeaseService, type PlaybackAuthorizeInput } from './playbackLeaseService.ts';
export { ProfilePreferencesService } from './profilePreferencesService.ts';
export { RealtimeWssBridge } from './realtimeWssBridge.ts';
export { normalizeRealtimeFrame, TokenBucketLimiter } from './realtimeWssNormalize.ts';
export type {
  NormalizedRealtimeEvent,
  RealtimeEventKind,
  RealtimeWssBridgeOptions,
  RealtimeWssBridgeState,
} from './realtimeWssTypes.ts';
export {
  assertAllowedOutboundUrl,
  validateOutboundUrl,
  type SsrfAllowlistPolicy,
  type ValidatedEgressUrl,
} from './ssrfAllowlist.ts';
