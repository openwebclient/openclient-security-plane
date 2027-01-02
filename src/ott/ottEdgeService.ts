import { MS_PER_SECOND } from '#src/constants/time';
import type { KmsCryptoProvider } from '#src/crypto/kmsSigner';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import type { SecurityPlaneConfig } from '#src/types/config';
import { DEFAULT_OTT_CATALOG, type OttCatalogItem } from './ottCatalogFixtures.ts';
import {
  extractCatalogItem,
  extractItemId,
  extractOttProfile,
  normalizeOttProfileInput,
  type OttProfileRecord,
} from './ottEdgeHelpers.ts';
import {
  issueOttAccessTokens,
  verifyOttBearerSession,
  verifyOttBearerToken,
  type OttVerifiedSession,
} from './ottTokenAuth.ts';
import { OttSessionEntitlementService } from './ottSessionEntitlementService.ts';

export type { OttProfileRecord, OttVerifiedSession };

/**
 * Thin DynamoDB-backed Streaming OTT service operating strictly inside
 * `OTT_CATALOG#*` and `OTT_USER#*` partitions for zero-trust blast-radius isolation.
 */
export class OttEdgeService {
  private readonly config: SecurityPlaneConfig;
  private readonly store: DynamoDocumentStore;
  private readonly cryptoProvider: KmsCryptoProvider;
  private readonly nowEpochSec: () => number;
  private readonly inFlightRefreshes = new Map<string, Promise<Record<string, unknown>>>();
  readonly entitlements: OttSessionEntitlementService;

  constructor(
    config: SecurityPlaneConfig,
    store: DynamoDocumentStore,
    cryptoProvider: KmsCryptoProvider,
    nowEpochSec: () => number = () => Math.floor(Date.now() / MS_PER_SECOND),
  ) {
    this.config = config;
    this.store = store;
    this.cryptoProvider = cryptoProvider;
    this.nowEpochSec = nowEpochSec;
    this.entitlements = new OttSessionEntitlementService(config, store, cryptoProvider, nowEpochSec);
  }

  async issueTokens(body: Record<string, unknown>): Promise<Record<string, unknown>> {
    return issueOttAccessTokens(this.config, this.store, this.cryptoProvider, this.nowEpochSec, body, this.inFlightRefreshes);
  }

  async verifyBearer(authHeader: string | undefined): Promise<string | null> {
    return verifyOttBearerToken(this.config, this.cryptoProvider, this.nowEpochSec, authHeader);
  }

  async verifySession(authHeader: string | undefined): Promise<OttVerifiedSession | null> {
    return verifyOttBearerSession(this.config, this.cryptoProvider, this.nowEpochSec, authHeader);
  }

  async listProfiles(accountId: string): Promise<OttProfileRecord[]> {
    const rows = await this.store.queryByPk(`OTT_USER#${accountId}`, 'PROFILE#');
    const profiles = rows.map(extractOttProfile).filter((p): p is OttProfileRecord => p !== null);
    if (profiles.length > 0) return profiles;

    const starter: OttProfileRecord = { id: 'prof-main', name: 'Primary', maturity: 'TV-MA', active: true };
    await this.upsertProfile(accountId, starter);

    return [starter];
  }

  async upsertProfile(accountId: string, raw: Record<string, unknown> | OttProfileRecord): Promise<OttProfileRecord> {
    const profile = normalizeOttProfileInput(raw);
    await this.store.putItem({ pk: `OTT_USER#${accountId}`, sk: `PROFILE#${profile.id}`, profile });

    return profile;
  }

  async listCatalog(): Promise<OttCatalogItem[]> {
    const stored = await this.store.queryByPk('OTT_CATALOG#DEFAULT', 'ITEM#');
    const items = stored.map(extractCatalogItem).filter((x): x is OttCatalogItem => x !== null);
    if (items.length > 0) return items;

    return [...DEFAULT_OTT_CATALOG];
  }

  async getCatalogItem(itemId: string): Promise<OttCatalogItem | null> {
    const items = await this.listCatalog();

    return items.find((i) => i.id === itemId) ?? null;
  }

  async listWatchlist(accountId: string, profileId: string): Promise<OttCatalogItem[]> {
    const rows = await this.store.queryByPk(`OTT_USER#${accountId}`, `WATCHLIST#${profileId}#`);
    const ids = new Set(rows.map(extractItemId).filter((id): id is string => id !== null));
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
    const rows = await this.store.queryByPk(`OTT_USER#${accountId}`, `PLAYHEAD#${profileId}#`);
    const ids = new Set(rows.map(extractItemId).filter((id): id is string => id !== null));
    const catalog = await this.listCatalog();

    return catalog.filter((item) => ids.has(item.id));
  }
}
