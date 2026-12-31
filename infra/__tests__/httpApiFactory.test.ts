import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { createSecurityPlaneHttpApi } from '../httpApiFactory.ts';

describe('httpApiFactory', () => {
  function dummyFn(scope: cdk.Stack, id: string): lambda.Function {
    return new lambda.Function(scope, id, {
      runtime: lambda.Runtime.NODEJS_24_X,
      handler: 'index.handler',
      code: lambda.Code.fromInline('exports.handler = async () => ({ statusCode: 200 });'),
    });
  }

  it('should reject wildcard * CORS origins with TypeError', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'BadCorsStack');
    const fn = dummyFn(stack, 'Fn');

    assert.throws(
      () =>
        createSecurityPlaneHttpApi(stack, {
          apiName: 'bad-api',
          deviceAuthFn: fn,
          playbackLeaseFn: fn,
          oauthVaultFn: fn,
          corsAllowOrigins: ['*'],
        }),
      TypeError,
    );
  });

  it('should synthesize throttled HTTP API v2 routes and stage defaults', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'OkApiStack');
    const fn = dummyFn(stack, 'Fn');

    createSecurityPlaneHttpApi(stack, {
      apiName: 'ok-api',
      deviceAuthFn: fn,
      playbackLeaseFn: fn,
      oauthVaultFn: fn,
      ottEdgeFn: fn,
      opsSignalsFn: fn,
      featureFlagsFn: fn,
      profilePrefsFn: fn,
      ingestIntakeFn: fn,
      throttlingRateLimit: 50,
      throttlingBurstLimit: 100,
    });

    const template = Template.fromStack(stack);
    template.resourceCountIs('AWS::ApiGatewayV2::Route', 69);
    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      DefaultRouteSettings: { ThrottlingRateLimit: 50, ThrottlingBurstLimit: 100 },
    });
  });
});
