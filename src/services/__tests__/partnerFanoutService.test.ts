import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { executePartnerFanout } from '../partnerFanoutService.ts';

function readErrorKind(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'kind' in err && typeof err.kind === 'string') {
    return err.kind;
  }

  return undefined;
}

describe('executePartnerFanout', () => {
  it('should return empty report when accounts list is empty', async () => {
    const report = await executePartnerFanout({
      accounts: [],
      async dispatch() { return null; },
      classifyError: () => 'transient-retry',
    });

    assert.equal(report.ok, true);
    assert.deepEqual(report.succeeded, []);
  });

  it('should isolate healthy siblings, retry transient errors, preserve insufficient-scope creds, and delete corrupt creds', async () => {
    const deleted: string[] = [];
    let transientAttempts = 0;

    const report = await executePartnerFanout({
      accounts: [
        { accountId: 'acct-healthy', token: 'tok-1' },
        { accountId: 'acct-transient', token: 'tok-2' },
        { accountId: 'acct-scope', token: 'tok-3' },
        { accountId: 'acct-corrupt', token: 'tok-4' },
      ],
      maxRetries: 2,
      async dispatch(acct) {
        if (acct.accountId === 'acct-healthy') return { status: 'updated' };
        if (acct.accountId === 'acct-transient') {
          transientAttempts += 1;
          if (transientAttempts < 2) throw Object.assign(new Error('503 upstream'), { kind: 'transient' });
          return { status: 'recovered' };
        }
        if (acct.accountId === 'acct-scope') throw Object.assign(new Error('missing scope'), { kind: 'scope' });
        throw Object.assign(new Error('revoked token'), { kind: 'corrupt' });
      },
      classifyError(err) {
        const kind = readErrorKind(err);
        if (kind === 'transient') return 'transient-retry';
        if (kind === 'scope') return 'insufficient-scope';
        return 'corrupt-delete';
      },
      async onDeleteCorruptCredential(accountId) {
        deleted.push(accountId);
      },
    });

    assert.equal(report.ok, false);
    assert.deepEqual(report.succeeded.map((s) => s.accountId).sort(), ['acct-healthy', 'acct-transient']);
    assert.equal(transientAttempts, 2);
    assert.deepEqual(deleted, ['acct-corrupt']);
    assert.deepEqual(report.deletedAccounts, ['acct-corrupt']);
    const scopeFailure = report.failed.find((f) => f.accountId === 'acct-scope');
    assert.equal(scopeFailure?.attempts, 1);
    assert.equal(scopeFailure?.deletedCredential, false);
  });
});
