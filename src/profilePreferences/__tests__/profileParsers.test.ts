import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildDefaultPreferences,
  parsePreferencesRecord,
  parseProfileRecord,
  toPrefsPk,
  toProfilePk,
  toPublicProfileView,
} from '../profileParsers.ts';

describe('profileParsers', () => {
  it('omits pinSalt and pinHash from public profile projection', () => {
    const parsed = parseProfileRecord({
      pk: toProfilePk('acct-1'),
      sk: 'PROFILE#prof-1',
      accountId: 'acct-1',
      profileId: 'prof-1',
      displayName: 'Alex',
      avatarId: 'avatar-1',
      locale: 'en-US',
      maturityRating: 'PG-13',
      isKids: false,
      pinSalt: 'salt-secret',
      pinHash: 'hash-secret',
      createdAtEpochSec: 100,
      updatedAtEpochSec: 200,
    });
    assert.ok(parsed);
    const view = toPublicProfileView(parsed);
    assert.equal(view.hasPin, true);
    assert.equal('pinSalt' in view, false);
    assert.equal('pinHash' in view, false);
  });

  it('returns null for malformed records and merges preference defaults', () => {
    assert.equal(parseProfileRecord(null), null);
    assert.equal(parseProfileRecord({ pk: 'x', sk: 'y', accountId: 'acct-1' }), null);

    const defaults = buildDefaultPreferences('acct-1', 'prof-1', 50);
    assert.equal(defaults.revision, 0);
    assert.equal(defaults.playbackQuality, 'auto');

    const prefs = parsePreferencesRecord({
      pk: toPrefsPk('acct-1'),
      sk: 'PROFILE#prof-1',
      accountId: 'acct-1',
      profileId: 'prof-1',
      captionsEnabled: true,
      revision: 3,
      updatedAtEpochSec: 99,
    });
    assert.ok(prefs);
    assert.equal(prefs.captionsEnabled, true);
    assert.equal(prefs.captionLanguage, 'en');
    assert.equal(prefs.revision, 3);
  });
});
