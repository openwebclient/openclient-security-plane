/**
 * Composition-root deployment defaults for this repository.
 * Override any value via CDK `-c` context or environment variables where supported.
 */
export const DEPLOYMENT_DEFAULTS = Object.freeze({
  stage: 'dev',
  githubOrg: 'openwebclient',
  githubRepo: 'openclient-security-plane',
  githubOwnerId: '370014493',
  githubRepoId: '1498507500',
  awsRegion: 'us-east-1',
});
