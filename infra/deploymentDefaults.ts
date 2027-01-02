import { SECURITY_PLANE_CONFIG_DEFAULTS } from '#src/constants/configDefaults';

/**
 * Composition-root deployment defaults for this repository.
 * Override any value via CDK `-c` context or environment variables where supported.
 */
export const DEPLOYMENT_DEFAULTS = Object.freeze({
  stage: SECURITY_PLANE_CONFIG_DEFAULTS.stage,
  stackPrefix: 'openclient-security-plane',
  allowedBranch: 'main',
  githubOrg: 'openwebclient',
  githubRepo: 'openclient-security-plane',
  githubOwnerId: '370014493',
  githubRepoId: '1498507500',
  awsRegion: 'us-east-1',
  corsAllowOrigins: Object.freeze([
    'https://bradleyawodu.com',
    'https://www.bradleyawodu.com',
    'https://bbcawodu-portfolio.web.app',
    'https://build-once-spa-platform.web.app',
    'https://openwebclient-workbench.web.app',
    'https://openwebclient-media.web.app',
    'https://openwebclient.github.io',
    'https://bbcawodu.github.io',
    'http://127.0.0.1:4173',
    'http://localhost:4173',
    'http://localhost:5173',
  ]),
});

/** Default API Gateway HTTP API throttling limits. */
export const HTTP_API_DEFAULTS = Object.freeze({
  throttlingRateLimit: 100,
  throttlingBurstLimit: 200,
} as const);

/** Default Lambda function resource sizing and timeout settings. */
export const LAMBDA_FUNCTION_DEFAULTS = Object.freeze({
  memorySizeMb: 256,
  opsSignalsMemorySizeMb: 128,
  timeoutSeconds: 15,
} as const);

/** Default shared Lambda environment identifiers for local/dev synthesis. */
export const SHARED_LAMBDA_ENV_DEFAULTS = Object.freeze({
  audience: SECURITY_PLANE_CONFIG_DEFAULTS.audience,
  cloudfrontKeyPairId: SECURITY_PLANE_CONFIG_DEFAULTS.cloudfrontKeyPairId,
} as const);
