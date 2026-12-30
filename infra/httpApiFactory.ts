import * as cdk from 'aws-cdk-lib';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type * as lambda from 'aws-cdk-lib/aws-lambda';
import type { Construct } from 'constructs';
import { DEFAULT_ALLOWED_CORS_ORIGINS } from '#src/ports/httpIngressPort';
import { buildProfilePrefsRoutes, type RouteBinding } from './profilePrefsRoutes.ts';

/**
 * Least-privilege HTTP Lambda targets wired behind the Security Plane API Gateway HTTP API.
 */
export interface SecurityPlaneHttpApiTargets {
  apiName: string;
  deviceAuthFn: lambda.IFunction;
  playbackLeaseFn: lambda.IFunction;
  oauthVaultFn: lambda.IFunction;
  ottEdgeFn?: lambda.IFunction;
  opsSignalsFn?: lambda.IFunction;
  featureFlagsFn?: lambda.IFunction;
  profilePrefsFn?: lambda.IFunction;
  corsAllowOrigins?: ReadonlyArray<string>;
  throttlingRateLimit?: number;
  throttlingBurstLimit?: number;
}

const DEFAULT_CORS_ALLOW_ORIGINS: ReadonlyArray<string> = DEFAULT_ALLOWED_CORS_ORIGINS;

/**
 * Provisions a pay-per-request AWS API Gateway HTTP API v2 routing each path exclusively
 * to the least-privilege Lambda function owning that DynamoDB `LeadingKeys` partition.
 */
export function createSecurityPlaneHttpApi(
  scope: Construct,
  targets: SecurityPlaneHttpApiTargets,
): apigwv2.HttpApi {
  const allowOrigins = [...(targets.corsAllowOrigins?.length ? targets.corsAllowOrigins : DEFAULT_CORS_ALLOW_ORIGINS)];
  if (allowOrigins.includes('*')) {
    throw new TypeError('SecurityPlaneHttpApi forbids wildcard "*" CORS origin (RFC-003 §2.6).');
  }

  const httpApi = new apigwv2.HttpApi(scope, 'SecurityPlaneHttpApi', {
    apiName: targets.apiName,
    description: 'Zero-trust Security Plane HTTP API splitting auth, lease, and vault blast radii.',
    corsPreflight: {
      allowOrigins,
      allowMethods: [
        apigwv2.CorsHttpMethod.GET,
        apigwv2.CorsHttpMethod.POST,
        apigwv2.CorsHttpMethod.PUT,
        apigwv2.CorsHttpMethod.PATCH,
        apigwv2.CorsHttpMethod.DELETE,
        apigwv2.CorsHttpMethod.OPTIONS,
      ],
      allowHeaders: ['content-type', 'authorization', 'x-request-id'],
      maxAge: cdk.Duration.hours(1),
    },
  });

  const deviceAuthIntegration = new HttpLambdaIntegration('DeviceAuthIntegration', targets.deviceAuthFn);
  const playbackLeaseIntegration = new HttpLambdaIntegration('PlaybackLeaseIntegration', targets.playbackLeaseFn);
  const oauthVaultIntegration = new HttpLambdaIntegration('OAuthVaultIntegration', targets.oauthVaultFn);

  const routes: ReadonlyArray<RouteBinding> = [
    { path: '/healthz', methods: [apigwv2.HttpMethod.GET], integration: deviceAuthIntegration },
    { path: '/.well-known/jwks.json', methods: [apigwv2.HttpMethod.GET], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/start', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/hardened/start', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/qr/verify', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/revoke', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/audit/{challengeId}', methods: [apigwv2.HttpMethod.GET], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/approve', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/token', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/tokens/refresh', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/playback/authorize', methods: [apigwv2.HttpMethod.POST], integration: playbackLeaseIntegration },
    { path: '/v1/playback/heartbeat', methods: [apigwv2.HttpMethod.POST], integration: playbackLeaseIntegration },
    { path: '/v1/playback/leases/{leaseId}', methods: [apigwv2.HttpMethod.DELETE], integration: playbackLeaseIntegration },
    { path: '/v1/vault/tokens/{provider}', methods: [apigwv2.HttpMethod.PUT], integration: oauthVaultIntegration },
    { path: '/v1/vault/tokens/{provider}/status', methods: [apigwv2.HttpMethod.GET], integration: oauthVaultIntegration },
  ];

  const allRoutes: RouteBinding[] = [...routes];
  if (targets.ottEdgeFn) {
    const ottIntegration = new HttpLambdaIntegration('OttEdgeIntegration', targets.ottEdgeFn);
    allRoutes.push(
      { path: '/auth/v1/device/code', methods: [apigwv2.HttpMethod.POST], integration: ottIntegration },
      { path: '/auth/v1/token', methods: [apigwv2.HttpMethod.POST], integration: ottIntegration },
      { path: '/auth/v1/revoke', methods: [apigwv2.HttpMethod.POST], integration: ottIntegration },
      { path: '/accounts/v1/me/multiprofiles', methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.POST], integration: ottIntegration },
      { path: '/accounts/v1/me/multiprofiles/{profileId}', methods: [apigwv2.HttpMethod.PATCH, apigwv2.HttpMethod.DELETE], integration: ottIntegration },
      { path: '/accounts/v1/me/multiprofiles/{profileId}/activate', methods: [apigwv2.HttpMethod.POST], integration: ottIntegration },
      { path: '/content/v2/discover/home_feed', methods: [apigwv2.HttpMethod.GET], integration: ottIntegration },
      { path: '/content/v2/discover/browse', methods: [apigwv2.HttpMethod.GET], integration: ottIntegration },
      { path: '/content/v2/discover/search', methods: [apigwv2.HttpMethod.GET], integration: ottIntegration },
      { path: '/content/v2/discover/similar_to/{itemId}', methods: [apigwv2.HttpMethod.GET], integration: ottIntegration },
      { path: '/content/v2/cms/objects/{itemId}', methods: [apigwv2.HttpMethod.GET], integration: ottIntegration },
      { path: '/content/v2/cms/series/{seriesId}/seasons', methods: [apigwv2.HttpMethod.GET], integration: ottIntegration },
      { path: '/content/v2/cms/seasons/{seasonId}/episodes', methods: [apigwv2.HttpMethod.GET], integration: ottIntegration },
      { path: '/content/v2/discover/watchlist', methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.POST], integration: ottIntegration },
      { path: '/content/v2/discover/watchlist/{itemId}', methods: [apigwv2.HttpMethod.DELETE], integration: ottIntegration },
      { path: '/content/v2/discover/watch-history', methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.DELETE], integration: ottIntegration },
      { path: '/content/v2/discover/playheads/{itemId}', methods: [apigwv2.HttpMethod.POST], integration: ottIntegration },
      { path: '/content/v2/discover/custom-lists', methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.POST], integration: ottIntegration },
      { path: '/content-reviews/v2/user/rating/{itemId}', methods: [apigwv2.HttpMethod.PUT], integration: ottIntegration },
      { path: '/content/v2/live/channels', methods: [apigwv2.HttpMethod.GET], integration: ottIntegration },
      { path: '/content/v2/live/schedule', methods: [apigwv2.HttpMethod.GET], integration: ottIntegration },
      { path: '/offline/v1/downloads/{itemId}/entitlement', methods: [apigwv2.HttpMethod.POST], integration: ottIntegration },
      { path: '/playback/v2/{itemId}/play', methods: [apigwv2.HttpMethod.GET], integration: ottIntegration },
      { path: '/playback/v2/{itemId}/heartbeat', methods: [apigwv2.HttpMethod.POST], integration: ottIntegration },
      { path: '/playback/v2/{itemId}/session', methods: [apigwv2.HttpMethod.DELETE], integration: ottIntegration },
    );
  }

  if (targets.opsSignalsFn) {
    const opsIntegration = new HttpLambdaIntegration('OpsSignalsIntegration', targets.opsSignalsFn);
    allRoutes.push(
      { path: '/v1/ops/signals', methods: [apigwv2.HttpMethod.POST], integration: opsIntegration },
      { path: '/v1/ops/signals/summary', methods: [apigwv2.HttpMethod.GET], integration: opsIntegration },
      { path: '/v1/ops/acceptance/floor', methods: [apigwv2.HttpMethod.GET], integration: opsIntegration },
    );
  }

  if (targets.featureFlagsFn) {
    const featureFlagsIntegration = new HttpLambdaIntegration('FeatureFlagsIntegration', targets.featureFlagsFn);
    allRoutes.push(
      { path: '/v1/config/flags', methods: [apigwv2.HttpMethod.GET], integration: featureFlagsIntegration },
      { path: '/v1/config/flags/{flagKey}', methods: [apigwv2.HttpMethod.PUT], integration: featureFlagsIntegration },
      { path: '/v1/config/remote/{configKey}', methods: [apigwv2.HttpMethod.PUT], integration: featureFlagsIntegration },
      { path: '/v1/config/evaluate', methods: [apigwv2.HttpMethod.POST], integration: featureFlagsIntegration },
      { path: '/v1/config/verify', methods: [apigwv2.HttpMethod.POST], integration: featureFlagsIntegration },
      { path: '/v1/config/audit/{entityKey}', methods: [apigwv2.HttpMethod.GET], integration: featureFlagsIntegration },
    );
  }

  if (targets.profilePrefsFn) {
    allRoutes.push(...buildProfilePrefsRoutes(targets.profilePrefsFn));
  }

  for (const route of allRoutes) {
    httpApi.addRoutes({ path: route.path, methods: route.methods, integration: route.integration });
  }

  const cfnStage = httpApi.defaultStage?.node.defaultChild;
  if (cfnStage instanceof apigwv2.CfnStage) {
    cfnStage.defaultRouteSettings = {
      throttlingRateLimit: targets.throttlingRateLimit ?? 100,
      throttlingBurstLimit: targets.throttlingBurstLimit ?? 200,
    };
  }

  return httpApi;
}
