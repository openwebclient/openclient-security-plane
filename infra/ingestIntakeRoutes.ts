import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type * as lambda from 'aws-cdk-lib/aws-lambda';
import type { RouteBinding } from './profilePrefsRoutes.ts';

/** Builds API Gateway v2 route bindings for ingestion intake submit, finalize, and manifest read. */
export function buildIngestIntakeRoutes(ingestIntakeFn: lambda.IFunction): ReadonlyArray<RouteBinding> {
  const integration = new HttpLambdaIntegration('IngestIntakeIntegration', ingestIntakeFn);

  return [
    { path: '/v1/ingest/intake', methods: [apigwv2.HttpMethod.POST], integration },
    { path: '/v1/ingest/intake/{tenantId}/{assetId}/finalize', methods: [apigwv2.HttpMethod.POST], integration },
    { path: '/v1/ingest/intake/{tenantId}/{assetId}', methods: [apigwv2.HttpMethod.GET], integration },
    { path: '/v1/ingest/probe/validate', methods: [apigwv2.HttpMethod.POST], integration },
    { path: '/v1/ingest/probe/{tenantId}/{assetId}', methods: [apigwv2.HttpMethod.GET], integration },
  ];
}
