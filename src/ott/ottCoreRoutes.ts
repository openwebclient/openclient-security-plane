import crypto from 'node:crypto';
import { SECURITY_PLANE_CONFIG_DEFAULTS } from '#src/constants/configDefaults';
import type { OttEdgeService } from './ottEdgeService.ts';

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

/** Builds a standardized JSON HTTP response for OTT edge routes. */
export function buildOttJsonResponse(statusCode: number, body: Record<string, unknown>): OttEdgeResponse {
  return {
    statusCode,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    body,
  };
}

/** Handles unauthenticated `/auth/v1/*` OTT device activation, token issuance, and revocation routes. */
export async function routeOttAuthRequest(
  method: string,
  path: string,
  body: Record<string, unknown>,
  service: OttEdgeService,
): Promise<OttEdgeResponse | null> {
  if (method === 'POST' && path === '/auth/v1/device/code') {
    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    return buildOttJsonResponse(200, {
      user_code: `${code.slice(0, 3)}-${code.slice(3)}`,
      device_code: `ott-dc-${crypto.randomBytes(12).toString('hex')}`,
      verification_uri: 'https://app.openclient.local/activate',
      expires_in: SECURITY_PLANE_CONFIG_DEFAULTS.deviceCodeTtlSec,
    });
  }

  if (method === 'POST' && path === '/auth/v1/token') {
    try {
      return buildOttJsonResponse(200, await service.issueTokens(body));
    } catch {
      return buildOttJsonResponse(401, { error: 'invalid_grant' });
    }
  }

  if (method === 'POST' && path === '/auth/v1/revoke') {
    return buildOttJsonResponse(200, { revoked: true });
  }

  return null;
}

/** Handles authenticated OTT household profile and catalog core routes. */
export async function routeOttProfileAndCatalog(
  req: OttEdgeRequest,
  accountId: string,
  profileId: string,
  service: OttEdgeService,
): Promise<OttEdgeResponse | null> {
  const method = req.method.toUpperCase();
  const body = req.body ?? {};

  if (method === 'GET' && req.path === '/accounts/v1/me/multiprofiles') {
    return buildOttJsonResponse(200, { profiles: await service.listProfiles(accountId) });
  }

  if (method === 'POST' && req.path === '/accounts/v1/me/multiprofiles') {
    const created = await service.upsertProfile(accountId, body);
    return buildOttJsonResponse(201, { ...created });
  }

  const activateMatch = /^\/accounts\/v1\/me\/multiprofiles\/([^/]+)\/activate$/.exec(req.path);
  if (method === 'POST' && activateMatch?.[1]) {
    return buildOttJsonResponse(200, { activeProfileId: decodeURIComponent(activateMatch[1]) });
  }

  if (method === 'GET' && req.path === '/content/v2/discover/home_feed') {
    const items = await service.listCatalog();
    const continueWatching = await service.listWatchHistory(accountId, profileId);

    return buildOttJsonResponse(200, {
      hero: items[0] ?? null,
      continue_watching: continueWatching,
      next_up: items.slice(1),
      rails: [{ id: 'featured', title: 'Featured on OpenClient OTT', items }],
    });
  }

  const objectMatch = /^\/content\/v2\/cms\/objects\/([^/]+)$/.exec(req.path);
  if (method === 'GET' && objectMatch?.[1]) {
    const item = await service.getCatalogItem(decodeURIComponent(objectMatch[1]));
    return item ? buildOttJsonResponse(200, { ...item }) : buildOttJsonResponse(404, { error: 'not_found' });
  }

  return null;
}
