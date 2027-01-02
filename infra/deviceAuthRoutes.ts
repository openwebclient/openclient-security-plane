import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import type { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { SECURITY_PLANE_ROUTE_PATHS } from '#src/constants/routes';
import type { RouteBinding } from './profilePrefsRoutes.ts';

/** Builds HTTP API route bindings for the device-auth and hardening Lambda. */
export function buildDeviceAuthRoutes(deviceAuthIntegration: HttpLambdaIntegration): ReadonlyArray<RouteBinding> {
  return [
    { path: SECURITY_PLANE_ROUTE_PATHS.HEALTHZ, methods: [apigwv2.HttpMethod.GET], integration: deviceAuthIntegration },
    { path: SECURITY_PLANE_ROUTE_PATHS.JWKS, methods: [apigwv2.HttpMethod.GET], integration: deviceAuthIntegration },
    { path: SECURITY_PLANE_ROUTE_PATHS.DEVICE_AUTH_START, methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/hardened/start', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/qr/verify', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/revoke', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/audit/{challengeId}', methods: [apigwv2.HttpMethod.GET], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/approve', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/token', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/tokens/refresh', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
  ];
}
