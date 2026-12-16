import type { KmsCryptoProvider } from '../crypto/kmsSigner.ts';
import type { DynamoDocumentStore } from '../storage/dynamoClient.ts';
import type { DeviceAuthService } from '../services/deviceAuthService.ts';
import type { OAuthVaultService } from '../services/oauthVaultService.ts';
import type { OpsSignalsService } from '../services/opsSignalsService.ts';
import type { PlaybackLeaseService } from '../services/playbackLeaseService.ts';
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
  emitAudit(record: SecurityAuditRecord): void;
}

/**
 * Optional collaborator overrides injected when constructing `SecurityPlaneServices`.
 */
export interface CreateServicesOverrides {
  store?: DynamoDocumentStore;
  crypto?: KmsCryptoProvider;
  upstreamOAuth?: UpstreamOAuthClient;
  nowEpochSec?: () => number;
  onAudit?: (record: SecurityAuditRecord) => void;
  onOpsMetricLog?: (line: string) => void;
}
