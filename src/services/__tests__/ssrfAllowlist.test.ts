import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SecurityDomainError } from '#src/errors/index';
import { assertAllowedOutboundUrl, validateOutboundUrl } from '../ssrfAllowlist.ts';

const POLICY = { allowedHosts: ['id.example-live.net', 'api.example-live.net'] } as const;

describe('ssrfAllowlist', () => {
  it('allows explicitly allowlisted HTTPS hosts on port 443', () => {
    const validated = validateOutboundUrl('https://ID.EXAMPLE-LIVE.NET/oauth2/token', POLICY);
    assert.equal(validated.hostname, 'id.example-live.net');
    assert.equal(validated.port, 443);
    assert.equal(
      assertAllowedOutboundUrl('https://api.example-live.net/helix/users', POLICY),
      'https://api.example-live.net/helix/users',
    );
  });

  it('blocks non-HTTPS schemes and malformed URLs', () => {
    for (const bad of ['', 'not-a-url', 'http://id.example-live.net/token', 'file:///etc/passwd', 'ftp://id.example-live.net']) {
      assert.throws(() => validateOutboundUrl(bad, POLICY), (err: unknown) => (
        err instanceof SecurityDomainError && err.statusCode === 403
      ));
    }
  });

  it('blocks URL userinfo credential smuggling', () => {
    assert.throws(
      () => validateOutboundUrl('https://user:pass@id.example-live.net/token', POLICY),
      (err: unknown) => err instanceof SecurityDomainError && err.errorCode === 'SSRF_CREDENTIALS_BLOCKED',
    );
    assert.throws(
      () => validateOutboundUrl('https://id.example-live.net@169.254.169.254/latest', POLICY),
      (err: unknown) => err instanceof SecurityDomainError && err.errorCode === 'SSRF_CREDENTIALS_BLOCKED',
    );
  });

  it('blocks private, loopback, link-local, metadata, and IPv6-mapped IP ranges', () => {
    const blockedIps = [
      'https://127.0.0.1/token',
      'https://127.1/token',
      'https://2130706433/token',
      'https://169.254.169.254/latest/meta-data/',
      'https://10.0.0.1/internal',
      'https://172.16.0.1/internal',
      'https://192.168.1.1/admin',
      'https://100.64.0.1/cgnat',
      'https://0.0.0.0/zero',
      'https://[::1]/loopback',
      'https://[::ffff:127.0.0.1]/mapped-loopback',
      'https://[::ffff:169.254.169.254]/mapped-metadata',
      'https://[fe80::1]/link-local',
      'https://[fd00::1]/ula',
      'https://localhost/local',
      'https://metadata.google.internal/computeMetadata/v1/',
    ];

    for (const target of blockedIps) {
      assert.throws(
        () => validateOutboundUrl(target, { allowedHosts: ['127.0.0.1', '169.254.169.254', 'localhost', '::1'] }),
        (err: unknown) => err instanceof SecurityDomainError && err.errorCode === 'SSRF_PRIVATE_IP_BLOCKED',
        `Expected SSRF_PRIVATE_IP_BLOCKED for ${target}`,
      );
    }
  });

  it('blocks unapproved hosts and non-allowlisted ports', () => {
    assert.throws(
      () => validateOutboundUrl('https://evil.attacker.example/oauth/token', POLICY),
      (err: unknown) => err instanceof SecurityDomainError && err.errorCode === 'SSRF_HOST_NOT_ALLOWLISTED',
    );
    assert.throws(
      () => validateOutboundUrl('https://id.example-live.net:8443/oauth/token', POLICY),
      (err: unknown) => err instanceof SecurityDomainError && err.errorCode === 'SSRF_PORT_BLOCKED',
    );
  });

  it('validates wss:// when allowedSchemes includes wss: and blocks ws://', () => {
    const wss = validateOutboundUrl('wss://api.example-live.net/ws', { ...POLICY, allowedSchemes: ['wss:'] });
    assert.equal(wss.href, 'wss://api.example-live.net/ws');
    assert.throws(
      () => validateOutboundUrl('ws://api.example-live.net/ws', { ...POLICY, allowedSchemes: ['wss:'] }),
      (err: unknown) => err instanceof SecurityDomainError && err.errorCode === 'SSRF_SCHEME_BLOCKED',
    );
  });
});
