import type { DynamoDocumentStore, DynamoRecord } from '#src/storage/dynamoClient';
import { isCatalogAvailabilityStatus, isCatalogMediaType } from './catalogSearchGuards.ts';
import type {
  CatalogSearchBackendPort,
  LocalizedCatalogFields,
  NormalizedCatalogItem,
} from './catalogSearchTypes.ts';

export const CATALOG_PK_PREFIX = 'CATALOG#' as const;
export const CATALOG_ITEM_SK_PREFIX = 'ITEM#' as const;

export function toCatalogPk(tenantId: string): string {
  return `${CATALOG_PK_PREFIX}${tenantId}`;
}

export function toCatalogItemSk(itemId: string): string {
  return `${CATALOG_ITEM_SK_PREFIX}${itemId}`;
}

function toGsi1Sk(item: NormalizedCatalogItem): string {
  const paddedScore = String(Math.round(item.popularityScore * 100)).padStart(10, '0');
  return `TYPE#${item.mediaType}#POP#${paddedScore}#ID#${item.itemId}`;
}

function parseCatalogRecord(record: DynamoRecord): NormalizedCatalogItem | null {
  const item = record['payload'];
  if (typeof item !== 'object' || item === null || Array.isArray(item)) return null;

  const obj = item as Record<string, unknown>;
  const { schemaVersion, tenantId, itemId, mediaType, defaultLocale, localized, releaseYear, maturityRating, durationSeconds, popularityScore, availabilityStatus, createdAtEpochSec, updatedAtEpochSec } = obj;

  if (
    typeof schemaVersion !== 'string' || typeof tenantId !== 'string' || typeof itemId !== 'string' ||
    !isCatalogMediaType(mediaType) || typeof defaultLocale !== 'string' || typeof maturityRating !== 'string'
  ) return null;

  if (
    typeof releaseYear !== 'number' || typeof durationSeconds !== 'number' || typeof popularityScore !== 'number' ||
    typeof createdAtEpochSec !== 'number' || typeof updatedAtEpochSec !== 'number'
  ) return null;

  if (!isCatalogAvailabilityStatus(availabilityStatus) || typeof localized !== 'object' || localized === null) {
    return null;
  }

  return {
    schemaVersion,
    tenantId,
    itemId,
    mediaType,
    defaultLocale,
    localized: localized as Readonly<Record<string, LocalizedCatalogFields>>,
    releaseYear,
    maturityRating,
    durationSeconds,
    popularityScore,
    availabilityStatus,
    createdAtEpochSec,
    updatedAtEpochSec,
  };
}

/**
 * Single-table DynamoDB + GSI projection adapter implementing `CatalogSearchBackendPort`.
 */
export class DynamoCatalogSearchStore implements CatalogSearchBackendPort {
  private readonly store: DynamoDocumentStore;

  constructor(store: DynamoDocumentStore) {
    this.store = store;
  }

  async upsertItem(item: NormalizedCatalogItem): Promise<void> {
    await this.store.putItem({
      pk: toCatalogPk(item.tenantId),
      sk: toCatalogItemSk(item.itemId),
      gsi1pk: `${CATALOG_PK_PREFIX}${item.tenantId}#${item.availabilityStatus}`,
      gsi1sk: toGsi1Sk(item),
      payload: item,
    });
  }

  async getItem(tenantId: string, itemId: string): Promise<NormalizedCatalogItem | null> {
    const found = await this.store.getItem(toCatalogPk(tenantId), toCatalogItemSk(itemId));
    return found ? parseCatalogRecord(found) : null;
  }

  async deleteItem(tenantId: string, itemId: string): Promise<boolean> {
    const pk = toCatalogPk(tenantId);
    const sk = toCatalogItemSk(itemId);
    const existing = await this.store.getItem(pk, sk);
    if (!existing) return false;
    await this.store.deleteItem(pk, sk);
    return true;
  }

  async listTenantItems(tenantId: string): Promise<readonly NormalizedCatalogItem[]> {
    const rows = await this.store.queryByPk(toCatalogPk(tenantId), CATALOG_ITEM_SK_PREFIX);
    const items: NormalizedCatalogItem[] = [];
    for (const row of rows) {
      const parsed = parseCatalogRecord(row);
      if (parsed) items.push(parsed);
    }
    return items;
  }
}
