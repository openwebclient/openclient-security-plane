import { HTTP_STATUS } from '#src/constants/httpStatus';
import { SecurityDomainError } from '#src/errors/index';
import type { DynamoDocumentStore } from '#src/storage/dynamoClient';
import { withConcurrentStreamsLimiting } from './concurrentStreamsInterceptor.ts';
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

    const session = await service.verifySession(req.headers['authorization']);
    if (!session) {
      return buildOttJsonResponse(HTTP_STATUS.UNAUTHORIZED, { error: 'unauthorized' });
    }

    const accountId = session.accountId;
    const profileId = String(req.headers['x-profile-id'] || 'prof-main');
    const deviceId = String(req.headers['x-device-id'] || session.deviceId || 'dev-default');

    const coreResp = await routeOttProfileAndCatalog(req, accountId, profileId, service);
    if (coreResp) return coreResp;

    if (method === 'GET' && req.path === '/content/v2/discover/watchlist') {
      const items = await service.listWatchlist(accountId, profileId);
      return buildOttJsonResponse(HTTP_STATUS.OK, { items, total: items.length });
    }

    if (method === 'POST' && req.path === '/content/v2/discover/watchlist') {
      const contentId = String(body['content_id'] || '');
      if (!contentId) return buildOttJsonResponse(HTTP_STATUS.BAD_REQUEST, { error: 'content_id_required' });
      await service.setWatchlistItem(accountId, profileId, contentId, true);

      return buildOttJsonResponse(HTTP_STATUS.OK, { content_id: contentId, saved: true });
    }

    const wlDelete = /^\/content\/v2\/discover\/watchlist\/([^/]+)$/.exec(req.path);
    if (method === 'DELETE' && wlDelete?.[1]) {
      await service.setWatchlistItem(accountId, profileId, decodeURIComponent(wlDelete[1]), false);
      return buildOttJsonResponse(HTTP_STATUS.OK, { removed: true });
    }

    if (method === 'GET' && req.path === '/content/v2/discover/watch-history') {
      const items = await service.listWatchHistory(accountId, profileId);
      return buildOttJsonResponse(HTTP_STATUS.OK, { items, total: items.length });
    }

    const playMatch = /^\/playback\/v2\/([^/]+)\/play$/.exec(req.path);
    if (method === 'GET' && playMatch?.[1]) {
      const item = await service.getCatalogItem(decodeURIComponent(playMatch[1]));
      if (!item) return buildOttJsonResponse(HTTP_STATUS.NOT_FOUND, { error: 'item_not_found' });

      return withConcurrentStreamsLimiting(req, session, profileId, item, service.entitlements, async ({ grant }) =>
        buildOttJsonResponse(HTTP_STATUS.OK, {
          url: item.streamUrl,
          format: item.format,
          token: grant.playbackToken,
          lease_id: grant.leaseId,
          expires_at: grant.expiresAtEpochSec,
          audio_tracks: item.audioTracks,
          subtitle_tracks: item.subtitleTracks,
          skip_segments: item.skipSegments,
          max_concurrent_streams: grant.maxConcurrentStreams,
          active_streams: grant.activeStreams,
        }),
      );
    }

    const hbMatch = /^\/playback\/v2\/([^/]+)\/heartbeat$/.exec(req.path);
    if (method === 'POST' && hbMatch?.[1]) {
      const itemId = decodeURIComponent(hbMatch[1]);
      const leaseId = typeof body['lease_id'] === 'string' && body['lease_id'] ? body['lease_id'] : undefined;
      try {
        const hb = await service.entitlements.heartbeatSession(accountId, itemId, deviceId, leaseId);
        await service.recordPlayhead(accountId, profileId, itemId, Number(body['playhead'] || 0), String(body['state'] || 'playing'));

        return buildOttJsonResponse(HTTP_STATUS.OK, {
          ok: true,
          itemId,
          lease_id: hb.leaseId,
          expires_at: hb.expiresAtEpochSec,
          active_streams: hb.activeStreams,
        });
      } catch (err) {
        if (err instanceof SecurityDomainError) {
          return buildOttJsonResponse(err.statusCode, { error: err.errorCode, code: err.errorCode, message: err.message });
        }
        throw err;
      }
    }

    const stopMatch = /^\/playback\/v2\/([^/]+)\/session$/.exec(req.path);
    if (method === 'DELETE' && stopMatch?.[1]) {
      const itemId = decodeURIComponent(stopMatch[1]);
      const leaseId = typeof body['lease_id'] === 'string' && body['lease_id']
        ? body['lease_id']
        : req.query?.['lease_id'];
      const released = await service.entitlements.releaseSession(accountId, itemId, deviceId, leaseId);

      return buildOttJsonResponse(HTTP_STATUS.OK, {
        released: released.released,
        itemId: released.itemId,
        active_streams: released.activeStreams,
      });
    }

    if (store) {
      const extended = await routeExtendedOttRequest(req, accountId, profileId, service, store, session);
      if (extended) return extended;
    }

    return buildOttJsonResponse(HTTP_STATUS.NOT_FOUND, { error: 'route_not_found' });
  };
}
