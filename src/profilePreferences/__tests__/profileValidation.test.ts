import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SecurityDomainError } from '#src/errors/index';
import {
  assertValidIdentifier,
  validateCreateProfileInput,
  validatePinFormat,
  validateSyncPreferencesInput,
  validateUpdateProfileInput,
} from '../profileValidation.ts';

describe('profileValidation', () => {
  it('validates and defaults create profile input', () => {
    const res = validateCreateProfileInput({ accountId: 'acct-1', displayName: '  Alex  ', isKids: true });
    assert.equal(res.accountId, 'acct-1');
    assert.equal(res.displayName, 'Alex');
    assert.equal(res.avatarId, 'avatar-default');
    assert.equal(res.locale, 'en-US');
    assert.equal(res.maturityRating, 'PG');
    assert.equal(res.isKids, true);
  });

  it('rejects invalid identifiers, locales, display names, and PINs', () => {
    assert.throws(() => assertValidIdentifier('bad id!', 'accountId'), SecurityDomainError);
    assert.throws(
      () => validatePinFormat('12ab'),
      (err: unknown) =>
        err instanceof SecurityDomainError &&
        err.errorCode === 'INVALID_PROFILE_INPUT' &&
        err.statusCode === 400,
    );
    assert.throws(() => validatePinFormat('123'), SecurityDomainError);
    assert.throws(
      () => validateCreateProfileInput({ accountId: 'acct-1', displayName: '   ' }),
      SecurityDomainError,
    );
    assert.throws(
      () => validateCreateProfileInput({ accountId: 'acct-1', displayName: 'Alex', locale: 'invalid_loc' }),
      SecurityDomainError,
    );
    assert.throws(
      () => validateUpdateProfileInput({ maturityRating: 'NC-17' as 'PG' }),
      SecurityDomainError,
    );
  });

  it('validates preference sync bounds and rejects out-of-range playback rates', () => {
    assert.doesNotThrow(() =>
      validateSyncPreferencesInput({
        captionsEnabled: true,
        captionLanguage: 'en-US',
        captionSize: 'large',
        audioLanguage: 'ja',
        playbackQuality: '4k',
        preferredPlaybackRate: 1.5,
        expectedRevision: 0,
      }),
    );

    assert.throws(() => validateSyncPreferencesInput({ preferredPlaybackRate: 4.0 }), SecurityDomainError);
    assert.throws(() => validateSyncPreferencesInput({ captionSize: 'huge' as 'large' }), SecurityDomainError);
    assert.throws(() => validateSyncPreferencesInput({ expectedRevision: -1 }), SecurityDomainError);
  });
});
