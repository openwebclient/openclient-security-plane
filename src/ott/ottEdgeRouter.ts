import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import {
  buildOttJsonResponse,
  routeOttAuthRequest,
  routeOttProfileAndCatalog,
  type OttEdgeRequest,
  type OttEdgeResponse,
} from './ottCoreRoutes.ts';
import type { OttEdgeService } from './ottEdgeService.ts';
import { routeExtendedOttRequest } from './ottExtendedRouter.ts';

export type { OttEdgeRequest, OttEdgeResponse };

/**
 * Declarative thin OTT edge router wiring `createStreamingOttBackendAdapter` paths
 * directly to DynamoDB-backed `OttEdgeService` with Bearer JWT enforcement.
 */
export function createOttEdgeRouter(
  service: OttEdgeService,
  store?: DynamoDocumentStore,
): (req: OttEdgeRequest) => Promise<OttEdgeResponse> {
  return async function _routeOttEdgeRequest(req: OttEdgeRequest): Promise<OttEdgeResponse> {
    const method = req.method.toUpperCase();
    const body = req.body ?? {};

    const authResp = await routeOttAuthRequest(method, req.path, body, service);
    if (authResp) return authResp;

    const accountId = await service.verifyBearer(req.headers['authorization']);
    if (!accountId) {
      return buildOttJsonResponse(401, { error: 'unauthorized' });
    }

    const profileId = String(req.headers['x-profile-id'] || 'prof-main');

    const coreResp = await routeOttProfileAndCatalog(req, accountId, profileId, service);
    if (coreResp) return coreResp;

    if (method === 'GET' && req.path === '/content/v2/discover/watchlist') {
      const items = await service.listWatchlist(accountId, profileId);
      return buildOttJsonResponse(200, { items, total: items.length });
    }

    if (method === 'POST' && req.path === '/content/v2/discover/watchlist') {
      const contentId = String(body['content_id'] || '');
      if (!contentId) return buildOttJsonResponse(400, { error: 'content_id_required' });
      await service.setWatchlistItem(accountId, profileId, contentId, true);

      return buildOttJsonResponse(200, { content_id: contentId, saved: true });
    }

    const wlDelete = /^\/content\/v2\/discover\/watchlist\/([^/]+)$/.exec(req.path);
    if (method === 'DELETE' && wlDelete?.[1]) {
      await service.setWatchlistItem(accountId, profileId, decodeURIComponent(wlDelete[1]), false);
      return buildOttJsonResponse(200, { removed: true });
    }

    if (method === 'GET' && req.path === '/content/v2/discover/watch-history') {
      const items = await service.listWatchHistory(accountId, profileId);
      return buildOttJsonResponse(200, { items, total: items.length });
    }

    const playMatch = /^\/playback\/v2\/([^/]+)\/play$/.exec(req.path);
    if (method === 'GET' && playMatch?.[1]) {
      const item = await service.getCatalogItem(decodeURIComponent(playMatch[1]));
      if (!item) return buildOttJsonResponse(404, { error: 'item_not_found' });

      return buildOttJsonResponse(200, {
        url: item.streamUrl,
        format: item.format,
        token: `ott-play-${item.id}`,
        audio_tracks: item.audioTracks,
        subtitle_tracks: item.subtitleTracks,
        skip_segments: item.skipSegments,
        max_concurrent_streams: 4,
        active_streams: 1,
      });
    }

    const hbMatch = /^\/playback\/v2\/([^/]+)\/heartbeat$/.exec(req.path);
    if (method === 'POST' && hbMatch?.[1]) {
      const itemId = decodeURIComponent(hbMatch[1]);
      await service.recordPlayhead(accountId, profileId, itemId, Number(body['playhead'] || 0), String(body['state'] || 'playing'));

      return buildOttJsonResponse(200, { ok: true, itemId });
    }

    const stopMatch = /^\/playback\/v2\/([^/]+)\/session$/.exec(req.path);
    if (method === 'DELETE' && stopMatch?.[1]) {
      return buildOttJsonResponse(200, { released: true, itemId: decodeURIComponent(stopMatch[1]) });
    }

    if (store) {
      const extended = await routeExtendedOttRequest(req, accountId, profileId, service, store);
      if (extended) return extended;
    }

    return buildOttJsonResponse(404, { error: 'route_not_found' });
  };
}
