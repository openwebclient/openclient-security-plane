import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CRLF_PATTERN,
  EMAIL_ADDRESS_PATTERN,
  SAFE_IDENTIFIER_128_PATTERN,
  SENSITIVE_AUDIT_KEY_PATTERN,
  SHA256_HEX_PATTERN,
  TRAILING_SLASHES_PATTERN,
  WHITESPACE_RUN_PATTERN,
} from '../index.ts';

describe('constants/patterns', () => {
  it('validates bounded 1-128 safe identifiers', () => {
    assert.equal(SAFE_IDENTIFIER_128_PATTERN.test('acct_123:prof-1.v2'), true);
    assert.equal(SAFE_IDENTIFIER_128_PATTERN.test('a'.repeat(128)), true);
    assert.equal(SAFE_IDENTIFIER_128_PATTERN.test(''), false);
    assert.equal(SAFE_IDENTIFIER_128_PATTERN.test('a'.repeat(129)), false);
    assert.equal(SAFE_IDENTIFIER_128_PATTERN.test('bad/id'), false);
  });

  it('validates 64-character lowercase SHA-256 hex digests', () => {
    assert.equal(SHA256_HEX_PATTERN.test('a'.repeat(64)), true);
    assert.equal(SHA256_HEX_PATTERN.test('0123456789abcdef'.repeat(4)), true);
    assert.equal(SHA256_HEX_PATTERN.test('A'.repeat(64)), false);
    assert.equal(SHA256_HEX_PATTERN.test('a'.repeat(63)), false);
    assert.equal(SHA256_HEX_PATTERN.test('g'.repeat(64)), false);
  });

  it('strips trailing slashes without altering internal slashes', () => {
    assert.equal('https://example.com///'.replace(TRAILING_SLASHES_PATTERN, ''), 'https://example.com');
    assert.equal('https://example.com/v1/'.replace(TRAILING_SLASHES_PATTERN, ''), 'https://example.com/v1');
    assert.equal('https://example.com'.replace(TRAILING_SLASHES_PATTERN, ''), 'https://example.com');
  });

  it('scrubs inline email addresses globally', () => {
    const input = 'user@example.com contacted admin+ops@sub.domain.org';
    assert.equal(input.replace(EMAIL_ADDRESS_PATTERN, '[REDACTED]'), '[REDACTED] contacted [REDACTED]');
  });

  it('normalizes CRLF line endings and whitespace runs', () => {
    assert.equal('line1\r\nline2\r\n'.replace(CRLF_PATTERN, '\n'), 'line1\nline2\n');
    assert.equal('a   b\t\nc'.replace(WHITESPACE_RUN_PATTERN, ' '), 'a b c');
  });

  it('matches sensitive audit record keys case-insensitively', () => {
    assert.equal(SENSITIVE_AUDIT_KEY_PATTERN.test('accessToken'), true);
    assert.equal(SENSITIVE_AUDIT_KEY_PATTERN.test('client_secret'), true);
    assert.equal(SENSITIVE_AUDIT_KEY_PATTERN.test('PASSWORD_HASH'), true);
    assert.equal(SENSITIVE_AUDIT_KEY_PATTERN.test('sessionCookie'), true);
    assert.equal(SENSITIVE_AUDIT_KEY_PATTERN.test('apiKey'), true);
    assert.equal(SENSITIVE_AUDIT_KEY_PATTERN.test('requestId'), false);
  });
});
