import { createFailedResponse, createSuccessfulResponse } from '#src/constants/envelopes';
import { SECURITY_PLANE_ROUTE_PATHS } from '#src/constants/routes';
import {
  approveDeviceAuthController,
  authorizePlaybackController,
  checkContentRatingController,
  createProfileController,
  deleteProfileController,
  evaluateConfigBundleController,
  exchangeDeviceTokenController,
  finalizeIngestIntakeController,
  getAcceptanceFloorController,
  getActivationAuditController,
  getConfigAuditTrailController,
  getIngestManifestController,
  getIngestProbeController,
  getJwksController,
  getOAuthStatusController,
  getOpsSignalsSummaryController,
  getPreferencesController,
  getProfileController,
  heartbeatLeaseController,
  ingestOpsSignalsController,
  listFeatureFlagsController,
  listProfilesController,
  releaseLeaseController,
  revokeDeviceActivationController,
  rotateRefreshTokenController,
  setProfilePinController,
  startDeviceAuthController,
  startHardenedDeviceAuthController,
  storeOAuthTokenController,
  submitIngestIntakeController,
  syncPreferencesController,
  updateProfileController,
  upsertFeatureFlagController,
  upsertRemoteConfigController,
  validateIngestProbeController,
  verifyConfigBundleController,
  verifyProfilePinController,
  verifyQrActivationController,
} from '#src/controllers/apis/index';
import { composePipeline } from '#src/middleware/pipeline';
import type { ControllerHandler } from '#src/middleware/types';
import type { SecurityPlaneServices } from '#src/types/dependencies';
import type { HttpRequestEvent, HttpResponse } from '#src/types/event';

interface RouteEntry {
  method: string;
  openApiPath: string;
  pattern: RegExp;
  paramNames: string[];
  handler: ControllerHandler;
}

const ROUTES: ReadonlyArray<RouteEntry> = [
  { method: 'GET', openApiPath: SECURITY_PLANE_ROUTE_PATHS.HEALTHZ, pattern: /^\/healthz$/, paramNames: [], handler: async () => createSuccessfulResponse('ok', { status: 'healthy' }) },
  { method: 'GET', openApiPath: SECURITY_PLANE_ROUTE_PATHS.JWKS, pattern: /^\/\.well-known\/jwks\.json$/, paramNames: [], handler: getJwksController },
  { method: 'POST', openApiPath: SECURITY_PLANE_ROUTE_PATHS.DEVICE_AUTH_START, pattern: /^\/v1\/device-auth\/start$/, paramNames: [], handler: startDeviceAuthController },
  { method: 'POST', openApiPath: '/v1/device-auth/hardened/start', pattern: /^\/v1\/device-auth\/hardened\/start$/, paramNames: [], handler: startHardenedDeviceAuthController },
  { method: 'POST', openApiPath: '/v1/device-auth/qr/verify', pattern: /^\/v1\/device-auth\/qr\/verify$/, paramNames: [], handler: verifyQrActivationController },
  { method: 'POST', openApiPath: '/v1/device-auth/revoke', pattern: /^\/v1\/device-auth\/revoke$/, paramNames: [], handler: revokeDeviceActivationController },
  { method: 'GET', openApiPath: '/v1/device-auth/audit/{challengeId}', pattern: /^\/v1\/device-auth\/audit\/([^/]+)$/, paramNames: ['challengeId'], handler: getActivationAuditController },
  { method: 'POST', openApiPath: '/v1/device-auth/approve', pattern: /^\/v1\/device-auth\/approve$/, paramNames: [], handler: approveDeviceAuthController },
  { method: 'POST', openApiPath: '/v1/device-auth/token', pattern: /^\/v1\/device-auth\/token$/, paramNames: [], handler: exchangeDeviceTokenController },
  { method: 'POST', openApiPath: '/v1/tokens/refresh', pattern: /^\/v1\/tokens\/refresh$/, paramNames: [], handler: rotateRefreshTokenController },
  { method: 'POST', openApiPath: '/v1/playback/authorize', pattern: /^\/v1\/playback\/authorize$/, paramNames: [], handler: authorizePlaybackController },
  { method: 'POST', openApiPath: '/v1/playback/heartbeat', pattern: /^\/v1\/playback\/heartbeat$/, paramNames: [], handler: heartbeatLeaseController },
  { method: 'DELETE', openApiPath: '/v1/playback/leases/{leaseId}', pattern: /^\/v1\/playback\/leases\/([^/]+)$/, paramNames: ['leaseId'], handler: releaseLeaseController },
  { method: 'PUT', openApiPath: '/v1/vault/tokens/{provider}', pattern: /^\/v1\/vault\/tokens\/([^/]+)$/, paramNames: ['provider'], handler: storeOAuthTokenController },
  { method: 'GET', openApiPath: '/v1/vault/tokens/{provider}/status', pattern: /^\/v1\/vault\/tokens\/([^/]+)\/status$/, paramNames: ['provider'], handler: getOAuthStatusController },
  { method: 'POST', openApiPath: '/v1/ops/signals', pattern: /^\/v1\/ops\/signals$/, paramNames: [], handler: ingestOpsSignalsController },
  { method: 'GET', openApiPath: '/v1/ops/signals/summary', pattern: /^\/v1\/ops\/signals\/summary$/, paramNames: [], handler: getOpsSignalsSummaryController },
  { method: 'GET', openApiPath: '/v1/ops/acceptance/floor', pattern: /^\/v1\/ops\/acceptance\/floor$/, paramNames: [], handler: getAcceptanceFloorController },
  { method: 'GET', openApiPath: '/v1/config/flags', pattern: /^\/v1\/config\/flags$/, paramNames: [], handler: listFeatureFlagsController },
  { method: 'PUT', openApiPath: '/v1/config/flags/{flagKey}', pattern: /^\/v1\/config\/flags\/([^/]+)$/, paramNames: ['flagKey'], handler: upsertFeatureFlagController },
  { method: 'PUT', openApiPath: '/v1/config/remote/{configKey}', pattern: /^\/v1\/config\/remote\/([^/]+)$/, paramNames: ['configKey'], handler: upsertRemoteConfigController },
  { method: 'POST', openApiPath: '/v1/config/evaluate', pattern: /^\/v1\/config\/evaluate$/, paramNames: [], handler: evaluateConfigBundleController },
  { method: 'POST', openApiPath: '/v1/config/verify', pattern: /^\/v1\/config\/verify$/, paramNames: [], handler: verifyConfigBundleController },
  { method: 'GET', openApiPath: '/v1/config/audit/{entityKey}', pattern: /^\/v1\/config\/audit\/([^/]+)$/, paramNames: ['entityKey'], handler: getConfigAuditTrailController },
  { method: 'POST', openApiPath: '/v1/profiles', pattern: /^\/v1\/profiles$/, paramNames: [], handler: createProfileController },
  { method: 'GET', openApiPath: '/v1/profiles/{accountId}', pattern: /^\/v1\/profiles\/([^/]+)$/, paramNames: ['accountId'], handler: listProfilesController },
  { method: 'GET', openApiPath: '/v1/profiles/{accountId}/{profileId}', pattern: /^\/v1\/profiles\/([^/]+)\/([^/]+)$/, paramNames: ['accountId', 'profileId'], handler: getProfileController },
  { method: 'PATCH', openApiPath: '/v1/profiles/{accountId}/{profileId}', pattern: /^\/v1\/profiles\/([^/]+)\/([^/]+)$/, paramNames: ['accountId', 'profileId'], handler: updateProfileController },
  { method: 'DELETE', openApiPath: '/v1/profiles/{accountId}/{profileId}', pattern: /^\/v1\/profiles\/([^/]+)\/([^/]+)$/, paramNames: ['accountId', 'profileId'], handler: deleteProfileController },
  { method: 'PUT', openApiPath: '/v1/profiles/{accountId}/{profileId}/pin', pattern: /^\/v1\/profiles\/([^/]+)\/([^/]+)\/pin$/, paramNames: ['accountId', 'profileId'], handler: setProfilePinController },
  { method: 'POST', openApiPath: '/v1/profiles/{accountId}/{profileId}/pin/verify', pattern: /^\/v1\/profiles\/([^/]+)\/([^/]+)\/pin\/verify$/, paramNames: ['accountId', 'profileId'], handler: verifyProfilePinController },
  { method: 'POST', openApiPath: '/v1/profiles/{accountId}/{profileId}/ratings/check', pattern: /^\/v1\/profiles\/([^/]+)\/([^/]+)\/ratings\/check$/, paramNames: ['accountId', 'profileId'], handler: checkContentRatingController },
  { method: 'GET', openApiPath: '/v1/profiles/{accountId}/{profileId}/preferences', pattern: /^\/v1\/profiles\/([^/]+)\/([^/]+)\/preferences$/, paramNames: ['accountId', 'profileId'], handler: getPreferencesController },
  { method: 'PUT', openApiPath: '/v1/profiles/{accountId}/{profileId}/preferences', pattern: /^\/v1\/profiles\/([^/]+)\/([^/]+)\/preferences$/, paramNames: ['accountId', 'profileId'], handler: syncPreferencesController },
  { method: 'POST', openApiPath: '/v1/ingest/intake', pattern: /^\/v1\/ingest\/intake$/, paramNames: [], handler: submitIngestIntakeController },
  { method: 'POST', openApiPath: '/v1/ingest/intake/{tenantId}/{assetId}/finalize', pattern: /^\/v1\/ingest\/intake\/([^/]+)\/([^/]+)\/finalize$/, paramNames: ['tenantId', 'assetId'], handler: finalizeIngestIntakeController },
  { method: 'GET', openApiPath: '/v1/ingest/intake/{tenantId}/{assetId}', pattern: /^\/v1\/ingest\/intake\/([^/]+)\/([^/]+)$/, paramNames: ['tenantId', 'assetId'], handler: getIngestManifestController },
  { method: 'POST', openApiPath: '/v1/ingest/probe/validate', pattern: /^\/v1\/ingest\/probe\/validate$/, paramNames: [], handler: validateIngestProbeController },
  { method: 'GET', openApiPath: '/v1/ingest/probe/{tenantId}/{assetId}', pattern: /^\/v1\/ingest\/probe\/([^/]+)\/([^/]+)$/, paramNames: ['tenantId', 'assetId'], handler: getIngestProbeController },
];

/**
 * Canonical route contract exported for automated OpenAPI parity assertions (RFC-001 v2.4 §6.6).
 */
export const SECURITY_PLANE_ROUTE_SPECS: ReadonlyArray<{ method: string; path: string }> = Object.freeze(
  ROUTES.map((route) => ({ method: route.method, path: route.openApiPath })),
);

/**
 * Declarative HTTP router composing Middleware-DI pipelines with zero business logic (RFC-001 §6.6).
 */
export function createSecurityPlaneRouter(
  services: SecurityPlaneServices,
): (event: HttpRequestEvent) => Promise<HttpResponse> {
  return async function _routeSecurityPlaneRequest(event: HttpRequestEvent): Promise<HttpResponse> {
    const method = event.method.toUpperCase();

    for (const route of ROUTES) {
      if (route.method !== method) continue;

      const match = route.pattern.exec(event.path);
      if (!match) continue;

      const pathParams: Record<string, string> = {};
      route.paramNames.forEach((name, idx) => {
        pathParams[name] = decodeURIComponent(match[idx + 1] ?? '');
      });

      const pipeline = composePipeline(services, route.handler);

      return pipeline({ ...event, pathParams });
    }

    return createFailedResponse('Not Found', `No route matches ${method} ${event.path}.`, 404);
  };
}
