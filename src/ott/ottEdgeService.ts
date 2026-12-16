import crypto from 'node:crypto';
import type { KmsCryptoProvider } from '../crypto/kmsSigner.ts';
import { signJwt, verifyJwt } from '../crypto/tokenUtils.ts';
import type { DynamoDocumentStore, DynamoRecord } from '../storage/dynamoClient.ts';
import type { SecurityPlaneConfig } from '../types/config.ts';
import { DEFAULT_OTT_CATALOG, type OttCatalogItem } from './ottCatalogFixtures.ts';

/** Household profile record persisted under DynamoDB `OTT_USER#<accountId>` / `PROFILE#<id>`. */
export interface OttProfileRecord {
  readonly id: string;
  readonly name: string;
  readonly maturity: string;
  readonly active?: boolean;
}

interface OttUserTokenRecord extends DynamoRecord {
  accountId: string;
  refreshToken: string;
}

interface OttProfileDynamoRecord extends DynamoRecord {
  profile: OttProfileRecord;
}

interface OttWatchlistDynamoRecord extends DynamoRecord {
  itemId: string;
}

interface OttPlayheadDynamoRecord extends DynamoRecord {
  itemId: string;
  playhead: number;
  state: string;
}

/**
 * Thin DynamoDB-backed Streaming OTT service operating strictly inside
 * `OTT_CATALOG#*` and `OTT_USER#*` partitions for zero-trust blast-radius isolation.
 */
export class OttEdgeService {
  private readonly config: SecurityPlaneConfig;
  private readonly store: DynamoDocumentStore;
  private readonly cryptoProvider: KmsCryptoProvider;
  private readonly nowEpochSec: () => number;

  constructor(
    config: SecurityPlaneConfig,
    store: DynamoDocumentStore,
    cryptoProvider: KmsCryptoProvider,
    nowEpochSec: () => number = () => Math.floor(Date.now() / 1000),
  ) {
    this.config = config;
    this.store = store;
    this.cryptoProvider = cryptoProvider;
    this.nowEpochSec = nowEpochSec;
  }

  async issueTokens(body: Record<string, unknown>): Promise<Record<string, unknown>> {
    const grantType = String(body.grant_type || 'password');
    const accountId = grantType === 'refresh_token'
      ? await this.resolveAccountFromRefresh(String(body.refresh_token || ''))
      : `acct-${crypto.createHash('sha256').update(String(body.username || 'guest')).digest('hex').slice(0, 10)}`;

    const now = this.nowEpochSec();
    const accessToken = await signJwt(
      {
        iss: this.config.issuer,
        aud: this.config.audience,
        sub: accountId,
        iat: now,
        exp: now + (this.config.accessTokenTtlSec ?? 900),
        scope: 'ott:read ott:play',
      },
      this.cryptoProvider,
    );

    const refreshToken = `ott-rt-${crypto.randomBytes(16).toString('hex')}`;
    await this.store.putItem({
      pk: 'OTT_USER#REFRESH_INDEX',
      sk: `RT#${refreshToken}`,
      accountId,
      refreshToken,
      ttl: now + 86_400,
    });

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      account_id: accountId,
      subscription_tier: 'premium',
    };
  }

  private async resolveAccountFromRefresh(refreshToken: string): Promise<string> {
    if (!refreshToken.startsWith('ott-rt-')) {
      throw new Error('INVALID_REFRESH_TOKEN');
    }

    const tokenRecord = await this.store.getItem<OttUserTokenRecord>('OTT_USER#REFRESH_INDEX', `RT#${refreshToken}`);
    if (!tokenRecord) throw new Error('UNKNOWN_REFRESH_TOKEN');

    return tokenRecord.accountId;
  }

  async verifyBearer(authHeader: string | undefined): Promise<string | null> {
    const token = String(authHeader || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return null;

    const verified = await verifyJwt(token, this.cryptoProvider, this.nowEpochSec());
    if (!verified || verified.claims.iss !== this.config.issuer || verified.claims.aud !== this.config.audience) {
      return null;
    }

    return typeof verified.claims.sub === 'string' ? verified.claims.sub : null;
  }

  async listProfiles(accountId: string): Promise<OttProfileRecord[]> {
    const rows = await this.store.queryByPk<OttProfileDynamoRecord>(`OTT_USER#${accountId}`, 'PROFILE#');
    if (rows.length > 0) return rows.map((r) => r.profile);

    const starter: OttProfileRecord = { id: 'prof-main', name: 'Primary', maturity: 'TV-MA', active: true };
    await this.upsertProfile(accountId, starter);

    return [starter];
  }

  async upsertProfile(accountId: string, raw: Record<string, unknown> | OttProfileRecord): Promise<OttProfileRecord> {
    const id = String(raw.id || `prof-${crypto.randomBytes(4).toString('hex')}`);
    const profile: OttProfileRecord = {
      id,
      name: String(raw.name || 'Viewer'),
      maturity: String(raw.maturity || 'TV-14'),
      active: Boolean(raw.active),
    };

    await this.store.putItem({ pk: `OTT_USER#${accountId}`, sk: `PROFILE#${id}`, profile });

    return profile;
  }

  async listCatalog(): Promise<OttCatalogItem[]> {
    const stored = await this.store.queryByPk<DynamoRecord & { item?: OttCatalogItem }>('OTT_CATALOG#DEFAULT', 'ITEM#');
    if (stored.length > 0) {
      return stored.map((r) => r.item).filter((x): x is OttCatalogItem => Boolean(x));
    }

    return [...DEFAULT_OTT_CATALOG];
  }

  async getCatalogItem(itemId: string): Promise<OttCatalogItem | null> {
    const items = await this.listCatalog();

    return items.find((i) => i.id === itemId) ?? null;
  }

  async listWatchlist(accountId: string, profileId: string): Promise<OttCatalogItem[]> {
    const rows = await this.store.queryByPk<OttWatchlistDynamoRecord>(`OTT_USER#${accountId}`, `WATCHLIST#${profileId}#`);
    const ids = new Set(rows.map((r) => r.itemId));
    const catalog = await this.listCatalog();

    return catalog.filter((item) => ids.has(item.id));
  }

  async setWatchlistItem(accountId: string, profileId: string, itemId: string, add: boolean): Promise<void> {
    const pk = `OTT_USER#${accountId}`;
    const sk = `WATCHLIST#${profileId}#${itemId}`;
    if (add) {
      await this.store.putItem({ pk, sk, itemId });
      return;
    }

    await this.store.deleteItem(pk, sk);
  }

  async recordPlayhead(accountId: string, profileId: string, itemId: string, playhead: number, state: string): Promise<void> {
    await this.store.putItem({
      pk: `OTT_USER#${accountId}`,
      sk: `PLAYHEAD#${profileId}#${itemId}`,
      itemId,
      playhead,
      state,
    });
  }

  async listWatchHistory(accountId: string, profileId: string): Promise<OttCatalogItem[]> {
    const rows = await this.store.queryByPk<OttPlayheadDynamoRecord>(`OTT_USER#${accountId}`, `PLAYHEAD#${profileId}#`);
    const ids = new Set(rows.map((r) => r.itemId));
    const catalog = await this.listCatalog();

    return catalog.filter((item) => ids.has(item.id));
  }
}
