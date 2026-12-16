import crypto from 'node:crypto';
import type { DynamoDocumentStore } from '../storage/dynamoClient.ts';
import type { OttEdgeService } from './ottEdgeService.ts';
import { routeExtendedOttRequest } from './ottExtendedRouter.ts';

/** Minimal HTTP request contract consumed by `createOttEdgeRouter` (Lambda v2 & local Node HTTP). */
export interface OttEdgeRequest {
  readonly method: string;
  readonly path: string;
  readonly query?: Readonly<Record<string, string | undefined>>;
  readonly headers: Readonly<Record<string, string | undefined>>;
  readonly body: Record<string, unknown> | null;
}

/** Raw JSON HTTP response matching `createStreamingOttBackendAdapter` wire expectations. */
export interface OttEdgeResponse {
  readonly statusCode: number;
  readonly headers: Record<string, string>;
  readonly body: Record<string, unknown>;
}

function jsonResp(statusCode: number, body: Record<string, unknown>): OttEdgeResponse {
  return {
    statusCode,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    body,
  };
}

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

    if (method === 'POST' && req.path === '/auth/v1/device/code') {
      const code = crypto.randomBytes(3).toString('hex').toUpperCase();
      return jsonResp(200, {
        user_code: `${code.slice(0, 3)}-${code.slice(3)}`,
        device_code: `ott-dc-${crypto.randomBytes(12).toString('hex')}`,
        verification_uri: 'https://app.openclient.local/activate',
        expires_in: 600,
      });
    }

    if (method === 'POST' && req.path === '/auth/v1/token') {
      try {
        return jsonResp(200, await service.issueTokens(body));
      } catch {
        return jsonResp(401, { error: 'invalid_grant' });
      }
    }

    if (method === 'POST' && req.path === '/auth/v1/revoke') {
      return jsonResp(200, { revoked: true });
    }

    const accountId = await service.verifyBearer(req.headers.authorization);
    if (!accountId) {
      return jsonResp(401, { error: 'unauthorized' });
    }

    const profileId = String(req.headers['x-profile-id'] || 'prof-main');

    if (method === 'GET' && req.path === '/accounts/v1/me/multiprofiles') {
      return jsonResp(200, { profiles: await service.listProfiles(accountId) });
    }

    if (method === 'POST' && req.path === '/accounts/v1/me/multiprofiles') {
      const created = await service.upsertProfile(accountId, body);
      return jsonResp(201, { ...created });
    }

    const activateMatch = /^\/accounts\/v1\/me\/multiprofiles\/([^/]+)\/activate$/.exec(req.path);
    if (method === 'POST' && activateMatch?.[1]) {
      return jsonResp(200, { activeProfileId: decodeURIComponent(activateMatch[1]) });
    }

    if (method === 'GET' && req.path === '/content/v2/discover/home_feed') {
      const items = await service.listCatalog();
      const continueWatching = await service.listWatchHistory(accountId, profileId);

      return jsonResp(200, {
        hero: items[0] ?? null,
        continue_watching: continueWatching,
        next_up: items.slice(1),
        rails: [{ id: 'featured', title: 'Featured on OpenClient OTT', items }],
      });
    }

    const objectMatch = /^\/content\/v2\/cms\/objects\/([^/]+)$/.exec(req.path);
    if (method === 'GET' && objectMatch?.[1]) {
      const item = await service.getCatalogItem(decodeURIComponent(objectMatch[1]));
      return item ? jsonResp(200, { ...item }) : jsonResp(404, { error: 'not_found' });
    }

    if (method === 'GET' && req.path === '/content/v2/discover/watchlist') {
      const items = await service.listWatchlist(accountId, profileId);
      return jsonResp(200, { items, total: items.length });
    }

    if (method === 'POST' && req.path === '/content/v2/discover/watchlist') {
      const contentId = String(body.content_id || '');
      if (!contentId) return jsonResp(400, { error: 'content_id_required' });
      await service.setWatchlistItem(accountId, profileId, contentId, true);

      return jsonResp(200, { content_id: contentId, saved: true });
    }

    const wlDelete = /^\/content\/v2\/discover\/watchlist\/([^/]+)$/.exec(req.path);
    if (method === 'DELETE' && wlDelete?.[1]) {
      await service.setWatchlistItem(accountId, profileId, decodeURIComponent(wlDelete[1]), false);
      return jsonResp(200, { removed: true });
    }

    if (method === 'GET' && req.path === '/content/v2/discover/watch-history') {
      const items = await service.listWatchHistory(accountId, profileId);
      return jsonResp(200, { items, total: items.length });
    }

    const playMatch = /^\/playback\/v2\/([^/]+)\/play$/.exec(req.path);
    if (method === 'GET' && playMatch?.[1]) {
      const item = await service.getCatalogItem(decodeURIComponent(playMatch[1]));
      if (!item) return jsonResp(404, { error: 'item_not_found' });

      return jsonResp(200, {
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
      await service.recordPlayhead(accountId, profileId, itemId, Number(body.playhead || 0), String(body.state || 'playing'));

      return jsonResp(200, { ok: true, itemId });
    }

    const stopMatch = /^\/playback\/v2\/([^/]+)\/session$/.exec(req.path);
    if (method === 'DELETE' && stopMatch?.[1]) {
      return jsonResp(200, { released: true, itemId: decodeURIComponent(stopMatch[1]) });
    }

    if (store) {
      const extended = await routeExtendedOttRequest(req, accountId, profileId, service, store);
      if (extended) return extended;
    }

    return jsonResp(404, { error: 'route_not_found' });
  };
}
