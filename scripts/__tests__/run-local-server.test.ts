import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { parseSecurityPlaneConfig, startConfiguredLocalServer } from '../run-local-server.ts';

describe('scripts/run-local-server', () => {
  it('should validate config JSON with parseSecurityPlaneConfig and reject invalid fields', () => {
    assert.throws(() => parseSecurityPlaneConfig(null), TypeError);
    assert.throws(() => parseSecurityPlaneConfig({ stage: 'dev' }), TypeError);

    const valid = parseSecurityPlaneConfig({
      stage: 'local',
      issuer: 'https://iss',
      audience: 'aud',
      verificationUri: 'https://ver',
      cloudfrontDomain: 'https://cdn',
      cloudfrontKeyPairId: 'K1',
      tableName: 'tbl',
      signingKeyId: 'sk',
      vaultKeyId: 'vk',
      deviceCodeTtlSec: 600,
      accessTokenTtlSec: 900,
      refreshTokenTtlSec: 3600,
      leaseTtlSec: 90,
      playbackTokenTtlSec: 300,
      oauthRefreshBufferSec: 300,
      maxRefreshRetries: 3,
    });
    assert.equal(valid.stage, 'local');
  });

  it('should boot and shut down the local wire server from a config file', async () => {
    const tmpFile = path.join(os.tmpdir(), `sec-plane-cfg-${Date.now()}.json`);
    fs.writeFileSync(
      tmpFile,
      JSON.stringify({
        stage: 'local',
        issuer: 'https://security.openclient.local',
        audience: 'openclient-media-clients',
        verificationUri: 'https://app.openclient.local/activate',
        cloudfrontDomain: 'https://cdn.openclient.local',
        cloudfrontKeyPairId: 'K2OPENCLIENTKEY',
        tableName: 'security-plane-local',
        signingKeyId: 'alias/openclient-jwt-signing',
        vaultKeyId: 'alias/openclient-oauth-vault',
        deviceCodeTtlSec: 600,
        accessTokenTtlSec: 900,
        refreshTokenTtlSec: 2592000,
        leaseTtlSec: 120,
        playbackTokenTtlSec: 300,
        oauthRefreshBufferSec: 300,
        maxRefreshRetries: 3,
      }),
    );

    try {
      const handle = await startConfiguredLocalServer({ configPath: tmpFile, port: 0, onAudit: () => {} });
      try {
        const res = await fetch(`${handle.baseUrl}/healthz`);
        assert.equal(res.status, 200);
      } finally {
        await handle.close();
      }
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  });
});
