import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type * as lambda from 'aws-cdk-lib/aws-lambda';

/** API Gateway HTTP route binding pairing a path and HTTP methods with a Lambda integration. */
export interface RouteBinding {
  path: string;
  methods: apigwv2.HttpMethod[];
  integration: HttpLambdaIntegration;
}

/** Builds least-privilege HTTP API route bindings for the profile-preferences Lambda. */
export function buildProfilePrefsRoutes(profilePrefsFn: lambda.IFunction): ReadonlyArray<RouteBinding> {
  const integration = new HttpLambdaIntegration('ProfilePrefsIntegration', profilePrefsFn);

  return [
    { path: '/v1/profiles', methods: [apigwv2.HttpMethod.POST], integration },
    { path: '/v1/profiles/{accountId}', methods: [apigwv2.HttpMethod.GET], integration },
    {
      path: '/v1/profiles/{accountId}/{profileId}',
      methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.PATCH, apigwv2.HttpMethod.DELETE],
      integration,
    },
    { path: '/v1/profiles/{accountId}/{profileId}/pin', methods: [apigwv2.HttpMethod.PUT], integration },
    { path: '/v1/profiles/{accountId}/{profileId}/pin/verify', methods: [apigwv2.HttpMethod.POST], integration },
    { path: '/v1/profiles/{accountId}/{profileId}/ratings/check', methods: [apigwv2.HttpMethod.POST], integration },
    {
      path: '/v1/profiles/{accountId}/{profileId}/preferences',
      methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.PUT],
      integration,
    },
  ];
}
