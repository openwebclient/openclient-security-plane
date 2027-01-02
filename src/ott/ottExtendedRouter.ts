import { HTTP_STATUS } from '#src/constants/httpStatus';
import { BusinessRestrictionError } from '#src/errors/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import { DEFAULT_OTT_LIVE_CHANNELS } from './ottCatalogFixtures.ts';
import { buildOttJsonResponse, type OttEdgeRequest, type OttEdgeResponse } from './ottCoreRoutes.ts';
import {
  buildSeasonsForSeries,
  clearProfileWatchHistory,
  createProfileCustomList,
  deleteAccountProfile,
  filterAndPaginateCatalog,
  findSimilarCatalogItems,
  listLiveSchedule,
  listProfileCustomLists,
  searchCatalogItems,
  setItemRating,
} from './ottDiscoveryAndLists.ts';
import type { OttEdgeService, OttVerifiedSession } from './ottEdgeService.ts';

/** Handles extended OTT discovery, series/episodes, ratings, custom lists, live EPG, and offline entitlements. */
export async function routeExtendedOttRequest(
  req: OttEdgeRequest,
  accountId: string,
  profileId: string,
  service: OttEdgeService,
  store: DynamoDocumentStore,
  session?: OttVerifiedSession,
): Promise<OttEdgeResponse | null> {
  const method = req.method.toUpperCase();
  const body = req.body ?? {};
  const query = req.query ?? {};

  const profMatch = /^\/accounts\/v1\/me\/multiprofiles\/([^/]+)$/.exec(req.path);
  if (profMatch?.[1] && method === 'PATCH') {
    const updated = await service.upsertProfile(accountId, { ...body, id: decodeURIComponent(profMatch[1]) });
    return buildOttJsonResponse(HTTP_STATUS.OK, { ...updated });
  }
  if (profMatch?.[1] && method === 'DELETE') {
    await deleteAccountProfile(store, accountId, decodeURIComponent(profMatch[1]));
    return buildOttJsonResponse(HTTP_STATUS.OK, { removed: decodeURIComponent(profMatch[1]) });
  }

  if (method === 'GET' && req.path === '/content/v2/discover/browse') {
    const catalog = await service.listCatalog();
    const res = filterAndPaginateCatalog(catalog, {
      ...(query['genre'] !== undefined ? { genre: query['genre'] } : {}),
      ...(query['sort_by'] !== undefined ? { sortBy: query['sort_by'] } : {}),
      start: query['start'] ? Number(query['start']) : 0,
      limit: query['n'] ? Number(query['n']) : 24,
    });
    return buildOttJsonResponse(HTTP_STATUS.OK, res);
  }

  if (method === 'GET' && req.path === '/content/v2/discover/search') {
    const items = searchCatalogItems(await service.listCatalog(), query['q'] ?? '');
    return buildOttJsonResponse(HTTP_STATUS.OK, { items, total: items.length });
  }

  const similarMatch = /^\/content\/v2\/discover\/similar_to\/([^/]+)$/.exec(req.path);
  if (method === 'GET' && similarMatch?.[1]) {
    const items = findSimilarCatalogItems(await service.listCatalog(), decodeURIComponent(similarMatch[1]));
    return buildOttJsonResponse(HTTP_STATUS.OK, { items, total: items.length });
  }

  const seasonsMatch = /^\/content\/v2\/cms\/series\/([^/]+)\/seasons$/.exec(req.path);
  if (method === 'GET' && seasonsMatch?.[1]) {
    return buildOttJsonResponse(HTTP_STATUS.OK, { items: buildSeasonsForSeries(decodeURIComponent(seasonsMatch[1])) });
  }

  const episodesMatch = /^\/content\/v2\/cms\/seasons\/([^/]+)\/episodes$/.exec(req.path);
  if (method === 'GET' && episodesMatch?.[1]) {
    const seasonId = decodeURIComponent(episodesMatch[1]);
    const all = await service.listCatalog();
    const items = all.filter((i) => i.seasonId === seasonId || i.type === 'episode');
    return buildOttJsonResponse(HTTP_STATUS.OK, { items, total: items.length });
  }

  if (method === 'DELETE' && req.path === '/content/v2/discover/watch-history') {
    const cleared = await clearProfileWatchHistory(store, accountId, profileId);
    return buildOttJsonResponse(HTTP_STATUS.OK, { cleared: true, count: cleared });
  }

  const playheadMatch = /^\/content\/v2\/discover\/playheads\/([^/]+)$/.exec(req.path);
  if (method === 'POST' && playheadMatch?.[1]) {
    const itemId = decodeURIComponent(playheadMatch[1]);
    await service.recordPlayhead(accountId, profileId, itemId, 0, body['fully_watched'] ? 'completed' : 'unwatched');
    return buildOttJsonResponse(HTTP_STATUS.OK, { itemId, played: Boolean(body['fully_watched']) });
  }

  const ratingMatch = /^\/content-reviews\/v2\/user\/rating\/([^/]+)$/.exec(req.path);
  if (method === 'PUT' && ratingMatch?.[1]) {
    const saved = await setItemRating(store, accountId, profileId, decodeURIComponent(ratingMatch[1]), Number(body['rating'] ?? 5));
    return buildOttJsonResponse(HTTP_STATUS.OK, saved);
  }

  if (method === 'GET' && req.path === '/content/v2/discover/custom-lists') {
    const items = await listProfileCustomLists(store, accountId, profileId);
    return buildOttJsonResponse(HTTP_STATUS.OK, { items });
  }

  if (method === 'POST' && req.path === '/content/v2/discover/custom-lists') {
    const rawIds = body['item_ids'];
    const ids = Array.isArray(rawIds) ? rawIds.map(String) : [];
    const created = await createProfileCustomList(store, accountId, profileId, String(body['title'] ?? ''), ids);
    return buildOttJsonResponse(HTTP_STATUS.CREATED, { ...created });
  }

  if (method === 'GET' && req.path === '/content/v2/live/channels') {
    return buildOttJsonResponse(HTTP_STATUS.OK, { items: [...DEFAULT_OTT_LIVE_CHANNELS] });
  }

  if (method === 'GET' && req.path === '/content/v2/live/schedule') {
    return buildOttJsonResponse(HTTP_STATUS.OK, { programs: listLiveSchedule() });
  }

  const dlMatch = /^\/offline\/v1\/downloads\/([^/]+)\/entitlement$/.exec(req.path);
  if (method === 'POST' && dlMatch?.[1]) {
    const item = await service.getCatalogItem(decodeURIComponent(dlMatch[1]));
    if (!item) return buildOttJsonResponse(HTTP_STATUS.NOT_FOUND, { error: 'item_not_found' });

    const country = req.headers['x-geo-country']?.trim().toUpperCase();
    const baseEnt = session?.entitlements ?? { isPremium: true, maxConcurrentStreams: 4, maxMaturityRating: 'TV-MA', countryCode: 'US' };

    try {
      const grant = await service.entitlements.issueOfflineEntitlement({
        accountId,
        profileId,
        deviceId: String(req.headers['x-device-id'] || session?.deviceId || 'dev-default'),
        deviceClass: String(req.headers['x-device-class'] || session?.deviceClass || 'web'),
        entitlements: country ? { ...baseEnt, countryCode: country } : baseEnt,
        item,
      });

      return buildOttJsonResponse(HTTP_STATUS.OK, { ...grant });
    } catch (err) {
      if (err instanceof BusinessRestrictionError) {
        return buildOttJsonResponse(err.statusCode, { error: err.errorCode, code: err.errorCode, message: err.message });
      }
      throw err;
    }
  }

  return null;
}
