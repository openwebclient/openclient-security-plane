import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type * as lambda from 'aws-cdk-lib/aws-lambda';
import type { Construct } from 'constructs';

/**
 * Least-privilege HTTP Lambda targets wired behind the Security Plane API Gateway HTTP API.
 */
export interface SecurityPlaneHttpApiTargets {
  apiName: string;
  deviceAuthFn: lambda.IFunction;
  playbackLeaseFn: lambda.IFunction;
  oauthVaultFn: lambda.IFunction;
  throttlingRateLimit?: number;
  throttlingBurstLimit?: number;
}

interface RouteBinding {
  path: string;
  methods: apigwv2.HttpMethod[];
  integration: HttpLambdaIntegration;
}

/**
 * Provisions a pay-per-request AWS API Gateway HTTP API v2 routing each path exclusively
 * to the least-privilege Lambda function owning that DynamoDB `LeadingKeys` partition.
 */
export function createSecurityPlaneHttpApi(
  scope: Construct,
  targets: SecurityPlaneHttpApiTargets,
): apigwv2.HttpApi {
  const httpApi = new apigwv2.HttpApi(scope, 'SecurityPlaneHttpApi', {
    apiName: targets.apiName,
    description: 'Zero-trust Security Plane HTTP API splitting auth, lease, and vault blast radii.',
  });

  const deviceAuthIntegration = new HttpLambdaIntegration('DeviceAuthIntegration', targets.deviceAuthFn);
  const playbackLeaseIntegration = new HttpLambdaIntegration('PlaybackLeaseIntegration', targets.playbackLeaseFn);
  const oauthVaultIntegration = new HttpLambdaIntegration('OAuthVaultIntegration', targets.oauthVaultFn);

  const routes: ReadonlyArray<RouteBinding> = [
    { path: '/healthz', methods: [apigwv2.HttpMethod.GET], integration: deviceAuthIntegration },
    { path: '/.well-known/jwks.json', methods: [apigwv2.HttpMethod.GET], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/start', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/approve', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/device-auth/token', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/tokens/refresh', methods: [apigwv2.HttpMethod.POST], integration: deviceAuthIntegration },
    { path: '/v1/playback/authorize', methods: [apigwv2.HttpMethod.POST], integration: playbackLeaseIntegration },
    { path: '/v1/playback/heartbeat', methods: [apigwv2.HttpMethod.POST], integration: playbackLeaseIntegration },
    { path: '/v1/playback/leases/{leaseId}', methods: [apigwv2.HttpMethod.DELETE], integration: playbackLeaseIntegration },
    { path: '/v1/vault/tokens/{provider}', methods: [apigwv2.HttpMethod.PUT], integration: oauthVaultIntegration },
    { path: '/v1/vault/tokens/{provider}/status', methods: [apigwv2.HttpMethod.GET], integration: oauthVaultIntegration },
  ];

  for (const route of routes) {
    httpApi.addRoutes({ path: route.path, methods: route.methods, integration: route.integration });
  }

  const cfnStage = httpApi.defaultStage?.node.defaultChild as apigwv2.CfnStage | undefined;
  if (cfnStage) {
    cfnStage.defaultRouteSettings = {
      throttlingRateLimit: targets.throttlingRateLimit ?? 100,
      throttlingBurstLimit: targets.throttlingBurstLimit ?? 200,
    };
  }

  return httpApi;
}
