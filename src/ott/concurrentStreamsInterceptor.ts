import { BusinessRestrictionError, SecurityDomainError } from '#src/errors/index';
import type { OttCatalogItem } from './ottCatalogFixtures.ts';
import { buildOttJsonResponse, type OttEdgeRequest, type OttEdgeResponse } from './ottCoreRoutes.ts';
import type { OttPlaybackSessionGrant, OttSessionEntitlementService } from './ottSessionEntitlementService.ts';
import type { OttVerifiedSession } from './ottTokenAuth.ts';

/** Context passed into a `ConcurrentStreamsLimiting`-protected OTT playback handler. */
export interface ConcurrentStreamsContext {
  readonly session: OttVerifiedSession;
  readonly item: OttCatalogItem;
  readonly grant: OttPlaybackSessionGrant;
}

/**
 * `ConcurrentStreamsLimiting`-style interceptor that enforces entitlement policy (`BEX-*`),
 * acquires/renews the concurrent-stream lease, and maps domain/business errors to HTTP JSON responses.
 */
export async function withConcurrentStreamsLimiting(
  req: OttEdgeRequest,
  session: OttVerifiedSession,
  profileId: string,
  item: OttCatalogItem,
  entitlementService: OttSessionEntitlementService,
  handler: (ctx: ConcurrentStreamsContext) => Promise<OttEdgeResponse>,
): Promise<OttEdgeResponse> {
  const deviceId = String(req.headers['x-device-id'] || session.deviceId || 'dev-default');
  const deviceClass = String(req.headers['x-device-class'] || session.deviceClass || 'web');
  const countryOverride = req.headers['x-geo-country']?.trim().toUpperCase();
  const entitlements = countryOverride
    ? { ...session.entitlements, countryCode: countryOverride }
    : session.entitlements;

  try {
    const grant = await entitlementService.startPlaybackSession({
      accountId: session.accountId,
      profileId,
      deviceId,
      deviceClass,
      entitlements,
      item,
    });

    return await handler({ session, item, grant });
  } catch (err) {
    if (err instanceof BusinessRestrictionError) {
      return buildOttJsonResponse(err.statusCode, {
        error: err.errorCode,
        code: err.errorCode,
        message: err.message,
        max_concurrent_streams: entitlements.maxConcurrentStreams,
      });
    }

    if (err instanceof SecurityDomainError) {
      return buildOttJsonResponse(err.statusCode, {
        error: err.errorCode,
        code: err.errorCode,
        message: err.message,
      });
    }

    throw err;
  }
}
