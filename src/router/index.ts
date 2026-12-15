import { createFailedResponse, createSuccessfulResponse } from '../constants/envelopes.ts';
import {
  approveDeviceAuthController,
  authorizePlaybackController,
  exchangeDeviceTokenController,
  getJwksController,
  getOAuthStatusController,
  heartbeatLeaseController,
  releaseLeaseController,
  rotateRefreshTokenController,
  startDeviceAuthController,
  storeOAuthTokenController,
} from '../controllers/apis/index.ts';
import { composePipeline, type ControllerHandler } from '../middleware/pipeline.ts';
import type { SecurityPlaneServices } from '../types/dependencies.ts';
import type { HttpRequestEvent, HttpResponse } from '../types/event.ts';

interface RouteEntry {
  method: string;
  pattern: RegExp;
  paramNames: string[];
  handler: ControllerHandler;
}

const ROUTES: ReadonlyArray<RouteEntry> = [
  { method: 'GET', pattern: /^\/healthz$/, paramNames: [], handler: async () => createSuccessfulResponse('ok', { status: 'healthy' }) },
  { method: 'GET', pattern: /^\/\.well-known\/jwks\.json$/, paramNames: [], handler: getJwksController },
  { method: 'POST', pattern: /^\/v1\/device-auth\/start$/, paramNames: [], handler: startDeviceAuthController },
  { method: 'POST', pattern: /^\/v1\/device-auth\/approve$/, paramNames: [], handler: approveDeviceAuthController },
  { method: 'POST', pattern: /^\/v1\/device-auth\/token$/, paramNames: [], handler: exchangeDeviceTokenController },
  { method: 'POST', pattern: /^\/v1\/tokens\/refresh$/, paramNames: [], handler: rotateRefreshTokenController },
  { method: 'POST', pattern: /^\/v1\/playback\/authorize$/, paramNames: [], handler: authorizePlaybackController },
  { method: 'POST', pattern: /^\/v1\/playback\/heartbeat$/, paramNames: [], handler: heartbeatLeaseController },
  { method: 'DELETE', pattern: /^\/v1\/playback\/leases\/([^/]+)$/, paramNames: ['leaseId'], handler: releaseLeaseController },
  { method: 'PUT', pattern: /^\/v1\/vault\/tokens\/([^/]+)$/, paramNames: ['provider'], handler: storeOAuthTokenController },
  { method: 'GET', pattern: /^\/v1\/vault\/tokens\/([^/]+)\/status$/, paramNames: ['provider'], handler: getOAuthStatusController },
];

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
