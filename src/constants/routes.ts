/**
 * Canonical HTTP route paths shared across the runtime router, CDK API Gateway bindings,
 * and OpenAPI acceptance clients.
 */
export const SECURITY_PLANE_ROUTE_PATHS = Object.freeze({
  HEALTHZ: '/healthz',
  JWKS: '/.well-known/jwks.json',
  DEVICE_AUTH_START: '/v1/device-auth/start',
} as const);
