import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ChannelBroadcastService,
  ChecksumConflictError,
  computeCanonicalChecksum,
  createInMemoryDynamoStore,
  executePartnerFanout,
} from '../../../dist/src/index.js';

interface TaggedTestError extends Error {
  kind?: string;
}

function getErrorKind(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'kind' in err) {
    return (err as TaggedTestError).kind;
  }
  return undefined;
}

describe('RFC-003 v1.2 Partner Fan-Out & Checksum-Guarded Channel Sync', () => {
  describe('executePartnerFanout (3-bucket error classification & sibling fault isolation)', () => {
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
          const kind = getErrorKind(err);
          if (kind === 'transient') return 'transient-retry';
          if (kind === 'scope') return 'insufficient-scope';
          return 'corrupt-delete';
        },
        async onDeleteCorruptCredential(accountId) {
          deleted.push(accountId);
        },
      });

      assert.equal(report.ok, false);
      assert.deepEqual(
        report.succeeded.map((s) => s.accountId).sort(),
        ['acct-healthy', 'acct-transient'],
      );
      assert.equal(transientAttempts, 2);
      assert.deepEqual(deleted, ['acct-corrupt']);
      assert.deepEqual(report.deletedAccounts, ['acct-corrupt']);
      const scopeFailure = report.failed.find((f) => f.accountId === 'acct-scope');
      assert.ok(scopeFailure);
      assert.equal(scopeFailure.attempts, 1);
      assert.equal(scopeFailure.deletedCredential, false);
    });
  });

  describe('ChannelBroadcastService (optimistic checksum guard & 410 Gone self-pruning)', () => {
    it('should reject stale checksum updates with 409 and auto-prune 410 Gone subscribers during broadcast', async () => {
      const store = createInMemoryDynamoStore();
      const svc = new ChannelBroadcastService(store);

      assert.equal(
        computeCanonicalChecksum({ b: 2, a: 1 }),
        computeCanonicalChecksum({ a: 1, b: 2 }),
      );

      const rev1 = await svc.applyChecksumGuardedState('doc-1', { title: 'Draft 1', blocks: [1] });
      assert.equal(rev1.revision, 1);

      await assert.rejects(
        () => svc.applyChecksumGuardedState('doc-1', { title: 'Stale Write' }, 'deadbeef'),
        (err) => err instanceof ChecksumConflictError && err.statusCode === 409,
      );

      const rev2 = await svc.applyChecksumGuardedState('doc-1', { title: 'Draft 2', blocks: [1, 2] }, rev1.checksum);
      assert.equal(rev2.revision, 2);

      await svc.subscribe('doc-1', 'conn-live', 'wss://ws.example/prod');
      await svc.subscribe('doc-1', 'conn-stale', 'wss://ws.example/prod');
      await svc.subscribe('doc-1', 'conn-err', 'wss://ws.example/prod');

      const deliveredTo: string[] = [];
      const bcast = await svc.broadcast('doc-1', { revision: 2 }, async (sub) => {
        if (sub.connectionId === 'conn-stale') {
          throw Object.assign(new Error('Gone'), { statusCode: 410 });
        }
        if (sub.connectionId === 'conn-err') {
          throw new Error('500 internal');
        }
        deliveredTo.push(sub.connectionId);
      });

      assert.equal(bcast.delivered, 1);
      assert.deepEqual(deliveredTo, ['conn-live']);
      assert.deepEqual(bcast.prunedConnections, ['conn-stale']);
      assert.deepEqual(bcast.failedConnections, ['conn-err']);

      const remaining = await svc.listSubscribers('doc-1');
      assert.deepEqual(remaining.map((r) => r.connectionId).sort(), ['conn-err', 'conn-live']);
    });
  });
});
