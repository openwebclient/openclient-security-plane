import { createSecurityAuditRecord } from '#src/constants/envelopes';
import {
  PARTITION_PREFIXES,
  SECURITY_AUDIT_EVENTS,
  SECURITY_AUDIT_SEVERITIES,
  type SecurityAuditSeverity,
} from '#src/constants/security';
import { MS_PER_SECOND } from '#src/constants/time';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import { SecurityDomainError } from '#src/errors/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import type { OAuthPartnerCredential, UpstreamOAuthClient } from '#src/types/domain';
import type { SecurityAuditRecord } from '#src/types/event';
import { parseStoredVaultRecord } from './recordParsers.ts';
import {
  isCorruptTokenError,
  isInsufficientScopeError,
  isRateLimitedError,
  type OAuthVaultStatus,
} from './serviceHelpers.ts';

export type { OAuthVaultStatus };

function extractDecryptedRefreshToken(jsonText: string): string {
  const parsed: unknown = JSON.parse(jsonText);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Malformed decrypted OAuth vault payload.');
  }

  const rec: Record<string, unknown> = { ...parsed };
  const refreshToken = rec['refreshToken'];
  if (typeof refreshToken !== 'string' || !refreshToken) {
    throw new Error('Missing refreshToken in decrypted OAuth vault payload.');
  }

  return refreshToken;
}

/**
 * Stores KMS-encrypted third-party OAuth tokens and proactively refreshes them via
 * DynamoDB TTL -> Stream -> SNS with bounded retries and corrupt-token remediation.
 */
export class OAuthVaultService {
  private readonly config: SecurityPlaneConfig;
  private readonly store: DynamoDocumentStore;
  private readonly crypto: KmsCryptoProvider;
  private readonly upstreamClient: UpstreamOAuthClient;
  private readonly nowEpochSec: () => number;
  private readonly emitAudit: (record: SecurityAuditRecord) => void;

  constructor(
    config: SecurityPlaneConfig,
    store: DynamoDocumentStore,
    crypto: KmsCryptoProvider,
    upstreamClient: UpstreamOAuthClient,
    nowEpochSec: () => number,
    emitAudit: (record: SecurityAuditRecord) => void,
  ) {
    this.config = config;
    this.store = store;
    this.crypto = crypto;
    this.upstreamClient = upstreamClient;
    this.nowEpochSec = nowEpochSec;
    this.emitAudit = emitAudit;
  }

  async storePartnerToken(userId: string, credential: OAuthPartnerCredential, correlationId: string): Promise<OAuthVaultStatus> {
    const encryptedPayload = await this.crypto.encryptSecret(
      JSON.stringify({ accessToken: credential.accessToken, refreshToken: credential.refreshToken }),
    );
    const refreshAt = Math.max(this.nowEpochSec() + 1, credential.expiresAtEpochSec - this.config.oauthRefreshBufferSec);

    await this.store.putItem({
      pk: `${PARTITION_PREFIXES.VAULT}${userId}`,
      sk: `PROVIDER#${credential.provider}`,
      ttl: refreshAt,
      userId,
      provider: credential.provider,
      scope: credential.scope,
      expiresAtEpochSec: credential.expiresAtEpochSec,
      encryptedPayload,
    });

    this.audit(correlationId, SECURITY_AUDIT_EVENTS.OAUTH_VAULT_STORED, SECURITY_AUDIT_SEVERITIES.INFO, { userId, provider: credential.provider });

    return {
      connected: true,
      provider: credential.provider,
      scope: credential.scope,
      expiresAtEpochSec: credential.expiresAtEpochSec,
      refreshScheduledAtEpochSec: refreshAt,
    };
  }

  async getPartnerStatus(userId: string, provider: string): Promise<OAuthVaultStatus> {
    const record = parseStoredVaultRecord(
      await this.store.getItem(`${PARTITION_PREFIXES.VAULT}${userId}`, `PROVIDER#${provider}`, true),
    );
    if (!record) return { connected: false, provider };

    return {
      connected: true,
      provider: record.provider,
      scope: record.scope,
      expiresAtEpochSec: record.expiresAtEpochSec,
      ...(record.ttl !== undefined ? { refreshScheduledAtEpochSec: record.ttl } : {}),
    };
  }

  async refreshPartnerToken(userId: string, provider: string, correlationId: string): Promise<OAuthVaultStatus> {
    const pk = `${PARTITION_PREFIXES.VAULT}${userId}`;
    const sk = `PROVIDER#${provider}`;
    const record = parseStoredVaultRecord(await this.store.getItem(pk, sk, true));
    if (!record) throw new SecurityDomainError('Not Found', 'VAULT_CREDENTIAL_NOT_FOUND', `No stored credential for ${provider}.`, 404);

    const storedRefreshToken = extractDecryptedRefreshToken(await this.crypto.decryptSecret(record.encryptedPayload));
    let lastError: unknown;

    for (let attempt = 1; attempt <= this.config.maxRefreshRetries; attempt += 1) {
      try {
        const refreshed = await this.upstreamClient.refreshToken(provider, storedRefreshToken);
        const status = await this.storePartnerToken(
          userId,
          { provider, accessToken: refreshed.accessToken, refreshToken: refreshed.refreshToken, scope: refreshed.scope, expiresAtEpochSec: this.nowEpochSec() + refreshed.expiresInSec },
          correlationId,
        );

        this.audit(correlationId, SECURITY_AUDIT_EVENTS.OAUTH_VAULT_REFRESHED, SECURITY_AUDIT_SEVERITIES.INFO, { userId, provider, attempt });
        return status;
      } catch (err: unknown) {
        lastError = err;

        if (isRateLimitedError(err)) throw new SecurityDomainError('Rate Limited', 'UPSTREAM_RATE_LIMITED', 'Partner OAuth endpoint rate-limited.', 429);
        if (isInsufficientScopeError(err)) throw new SecurityDomainError('Insufficient Scope', 'UPSTREAM_INSUFFICIENT_SCOPE', 'Partner token lacks required scope.', 490);

        if (isCorruptTokenError(err) || attempt >= this.config.maxRefreshRetries) {
          await this.store.deleteItem(pk, sk);
          this.audit(correlationId, SECURITY_AUDIT_EVENTS.OAUTH_VAULT_CORRUPT_DELETED, SECURITY_AUDIT_SEVERITIES.WARN, { userId, provider, attempt });
          throw new SecurityDomainError('Corrupt Token', 'UPSTREAM_CORRUPT_TOKEN', 'Corrupt partner token remediated and removed.', 498);
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  private audit(correlationId: string, eventType: string, severity: SecurityAuditSeverity, details: Record<string, unknown>): void {
    this.emitAudit(createSecurityAuditRecord({
      timestamp: new Date(this.nowEpochSec() * MS_PER_SECOND).toISOString(),
      correlationId,
      eventType,
      severity,
      details,
    }));
  }
}
