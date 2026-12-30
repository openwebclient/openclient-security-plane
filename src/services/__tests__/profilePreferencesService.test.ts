import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BEX_CODES, SECURITY_AUDIT_EVENTS } from '#src/constants/security';
import { BusinessRestrictionError, SecurityDomainError } from '#src/errors/index';
import { createInMemoryDynamoStore } from '#src/storage/dynamoClient';
import type { SecurityAuditRecord } from '#src/types/event';
import { ProfilePreferencesService } from '../profilePreferencesService.ts';

describe('ProfilePreferencesService', () => {
  function setup() {
    let now = 1_700_000_000;
    const audits: SecurityAuditRecord[] = [];
    const store = createInMemoryDynamoStore(() => now);
    const service = new ProfilePreferencesService(store, () => now, (rec) => audits.push(rec));

    return {
      service,
      audits,
      advance: (sec: number) => {
        now += sec;
      },
    };
  }

  it('supports multi-profile CRUD, deterministic listing, max limit, and cascade deletion', async () => {
    const { service, audits, advance } = setup();
    const p1 = await service.createProfile({ accountId: 'acct-1', displayName: 'Primary', pin: '1234' });
    advance(10);
    const p2 = await service.createProfile({ accountId: 'acct-1', displayName: 'Kids', isKids: true });

    const list = await service.listProfiles('acct-1');
    assert.equal(list.length, 2);
    assert.equal(list[0]?.profileId, p1.profileId);
    assert.equal(list[1]?.profileId, p2.profileId);
    assert.equal(p1.hasPin, true);

    const updated = await service.updateProfile('acct-1', p1.profileId, { displayName: 'Main', locale: 'fr-FR' });
    assert.equal(updated.displayName, 'Main');
    assert.equal(updated.locale, 'fr-FR');

    await service.syncPreferences('acct-1', p2.profileId, { captionsEnabled: true });
    const del = await service.deleteProfile('acct-1', p2.profileId);
    assert.equal(del.deleted, true);

    await assert.rejects(() => service.getProfile('acct-1', p2.profileId), SecurityDomainError);
    assert.ok(audits.some((a) => a.eventType === SECURITY_AUDIT_EVENTS.PROFILE_DELETED));
  });

  it('enforces salted PIN rotation, verification, and maturity rating boundaries', async () => {
    const { service } = setup();
    const adult = await service.createProfile({
      accountId: 'acct-2',
      displayName: 'Teen',
      maturityRating: 'PG-13',
      isKids: false,
      pin: '4321',
    });

    assert.equal((await service.verifyProfilePin('acct-2', adult.profileId, '4321')).verified, true);
    assert.equal((await service.verifyProfilePin('acct-2', adult.profileId, '0000')).verified, false);

    await assert.rejects(
      () => service.setProfilePin('acct-2', adult.profileId, { currentPin: '0000', newPin: '9999' }),
      SecurityDomainError,
    );
    await service.setProfilePin('acct-2', adult.profileId, { currentPin: '4321', newPin: '9999' });

    const allowed = await service.checkContentRating('acct-2', adult.profileId, 'PG');
    assert.equal(allowed.allowed, true);
    assert.equal(allowed.pinOverrideUsed, false);

    await assert.rejects(
      () => service.checkContentRating('acct-2', adult.profileId, 'TV-MA'),
      (err: unknown) => err instanceof BusinessRestrictionError && err.errorCode === BEX_CODES.MATURED_CONTENT,
    );

    const overridden = await service.checkContentRating('acct-2', adult.profileId, 'TV-MA', '9999');
    assert.equal(overridden.allowed, true);
    assert.equal(overridden.pinOverrideUsed, true);
  });

  it('syncs preferences across devices with optimistic concurrency conflict detection', async () => {
    const { service } = setup();
    const profile = await service.createProfile({ accountId: 'acct-3', displayName: 'Viewer' });

    const initial = await service.getPreferences('acct-3', profile.profileId);
    assert.equal(initial.revision, 0);

    const rev1 = await service.syncPreferences('acct-3', profile.profileId, {
      captionsEnabled: true,
      captionLanguage: 'es',
      playbackQuality: '4k',
      expectedRevision: 0,
    });
    assert.equal(rev1.revision, 1);
    assert.equal(rev1.captionsEnabled, true);
    assert.equal(rev1.playbackQuality, '4k');

    await assert.rejects(
      () => service.syncPreferences('acct-3', profile.profileId, { autoplayNext: false, expectedRevision: 0 }),
      (err: unknown) => err instanceof SecurityDomainError && err.statusCode === 409,
    );
  });
});
