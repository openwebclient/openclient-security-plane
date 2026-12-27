import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLocalKmsCryptoProvider } from '../kmsSigner.ts';
import {
  buildCloudFrontSignedCookies,
  generateOpaqueToken,
  generateUserCode,
  redactSensitiveFields,
  sha256Hex,
  signJwt,
  verifyJwt,
} from '../tokenUtils.ts';

describe('tokenUtils', () => {
  const nowSec = 1_750_500_000;

  it('should verify valid ES256 JWTs and reject malformed, tampered, or expired tokens', async () => {
    const kms = createLocalKmsCryptoProvider();

    assert.equal(await verifyJwt('only.two', kms, nowSec), null);
    assert.equal(await verifyJwt('header..signature', kms, nowSec), null);

    const token = await signJwt({ sub: 'u-1', exp: nowSec + 60 }, kms);
    assert.ok(await verifyJwt(token, kms, nowSec + 59));
    assert.equal(await verifyJwt(token, kms, nowSec + 60), null);

    const [header, payload] = token.split('.');
    const tampered = `${header}.${payload}.${Buffer.alloc(64, 1).toString('base64url')}`;
    assert.equal(await verifyJwt(tampered, kms, nowSec), null);

    const badHdr = Buffer.from('not-json', 'utf8').toString('base64url');
    const badPay = Buffer.from('also-not-json', 'utf8').toString('base64url');
    const badSig = (await kms.signBytes(Buffer.from(`${badHdr}.${badPay}`, 'utf8'))).toString('base64url');
    assert.equal(await verifyJwt(`${badHdr}.${badPay}.${badSig}`, kms, nowSec), null);
  });

  it('should generate codes, hashes, CloudFront cookies, and redact sensitive audit fields recursively', async () => {
    const kms = createLocalKmsCryptoProvider();
    assert.match(generateUserCode(), /^[A-Z0-9]{3}-[A-Z0-9]{3}$/);
    assert.equal(generateOpaqueToken(16).length > 10, true);
    assert.equal(sha256Hex('abc').length, 64);

    const cookies = await buildCloudFrontSignedCookies('https://cdn.test/*', nowSec + 300, 'K1', kms);
    assert.equal(cookies['CloudFront-Key-Pair-Id'], 'K1');
    assert.ok(cookies['CloudFront-Policy']);
    assert.ok(cookies['CloudFront-Signature']);

    const safe = redactSensitiveFields({
      userId: 'u-1',
      accessToken: 'secret-1',
      nested: { refreshToken: 'secret-2', apiKey: 'secret-3', safeField: 'ok' },
    });
    assert.equal(safe['userId'], 'u-1');
    assert.equal(safe['accessToken'], '[REDACTED]');
    const nested = safe['nested'];
    assert.ok(typeof nested === 'object' && nested !== null && !Array.isArray(nested));
    const nestedObj: Record<string, unknown> = { ...nested };
    assert.equal(nestedObj['refreshToken'], '[REDACTED]');
    assert.equal(nestedObj['apiKey'], '[REDACTED]');
    assert.equal(nestedObj['safeField'], 'ok');
  });
});
