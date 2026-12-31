import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import type { DeviceAuthService } from '#src/services/deviceAuthService';
import type { FeatureFlagService } from '#src/services/featureFlagService';
import type { IngestIntakeService } from '#src/services/ingestIntakeService';
import type { IngestProbeService } from '#src/services/ingestProbeService';
import type { OAuthVaultService } from '#src/services/oauthVaultService';
import type { OpsSignalsService } from '#src/services/opsSignalsService';
import type { PlaybackLeaseService } from '#src/services/playbackLeaseService';
import type { ProfilePreferencesService } from '#src/services/profilePreferencesService';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from './config.ts';
import type { UpstreamOAuthClient } from './domain.ts';
import type { SecurityAuditRecord } from './event.ts';

/**
 * Immutable service container assembled once in `createServices` and attached by middleware.
 */
export interface SecurityPlaneServices {
  config: SecurityPlaneConfig;
  store: DynamoDocumentStore;
  crypto: KmsCryptoProvider;
  deviceAuthService: DeviceAuthService;
  playbackLeaseService: PlaybackLeaseService;
  oauthVaultService: OAuthVaultService;
  opsSignalsService: OpsSignalsService;
  featureFlagService: FeatureFlagService;
  ingestIntakeService: IngestIntakeService;
  ingestProbeService: IngestProbeService;
  profilePreferencesService: ProfilePreferencesService;
  emitAudit(record: SecurityAuditRecord): void;
}

/**
 * Optional collaborator overrides injected when constructing `SecurityPlaneServices`.
 */
export interface CreateServicesOverrides {
  store?: DynamoDocumentStore | undefined;
  crypto?: KmsCryptoProvider | undefined;
  upstreamOAuth?: UpstreamOAuthClient | undefined;
  nowEpochSec?: (() => number) | undefined;
  onAudit?: ((record: SecurityAuditRecord) => void) | undefined;
  onOpsMetricLog?: ((line: string) => void) | undefined;
}
