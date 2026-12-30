import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mockSecurityPlaneConfig } from '#src/__fixtures__/securityFixtures';
import { createServices } from '#src/services/index';
import type { SecurityAuditRecord } from '#src/types/event';

describe('FeatureFlagService', () => {
  it('supports flag/config upserts, versioned audit trails, channel defaults, and KMS-signed bundle verification', async () => {
    let now = 1_700_000_000;
    const audits: SecurityAuditRecord[] = [];
    const services = createServices(mockSecurityPlaneConfig(), {
      nowEpochSec: () => now,
      onAudit: (rec) => audits.push(rec),
    });

    const created = await services.featureFlagService.upsertFlag(
      {
        flagKey: 'player.low_latency_hls',
        valueType: 'boolean',
        defaultValue: false,
        enabled: true,
        rules: [
          {
            ruleId: 'us-canary',
            priority: 10,
            countries: ['US'],
            releaseChannels: ['canary'],
            value: true,
          },
        ],
      },
      'alice',
    );
    assert.equal(created.version, 1);

    now += 10;
    const updated = await services.featureFlagService.upsertFlag(
      {
        flagKey: 'player.low_latency_hls',
        valueType: 'boolean',
        defaultValue: false,
        enabled: true,
        channelDefaults: { beta: true },
        rules: created.rules,
      },
      'bob',
    );
    assert.equal(updated.version, 2);

    const cfg = await services.featureFlagService.upsertRemoteConfig(
      {
        configKey: 'player.timeouts',
        namespace: 'player',
        releaseChannel: 'canary',
        payload: { manifestTimeoutMs: 2500 },
      },
      'alice',
    );
    assert.equal(cfg.version, 2);

    const bundle = await services.featureFlagService.evaluateAndSignBundle({
      releaseChannel: 'canary',
      countryCode: 'US',
      userId: 'user-99',
    });
    assert.equal(bundle.flags['player.low_latency_hls']?.value, true);
    assert.equal(bundle.configs['player.timeouts']?.payload['manifestTimeoutMs'], 2500);

    const verification = await services.featureFlagService.verifyBundle(bundle);
    assert.equal(verification.valid, true);

    const auditTrail = await services.featureFlagService.listAuditTrail('player.low_latency_hls');
    assert.equal(auditTrail.length, 2);
    assert.equal(auditTrail[0]?.action, 'UPDATED');
    assert.equal(auditTrail[1]?.action, 'CREATED');
    assert.ok(audits.some((a) => a.eventType === 'SECURITY_FEATURE_FLAG_UPDATED'));
  });
});
