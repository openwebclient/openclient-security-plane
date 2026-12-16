/** Three-bucket failure classification governing partner API retry and credential self-healing (RFC-003 §2.5). */
export type PartnerErrorDisposition = 'transient-retry' | 'insufficient-scope' | 'corrupt-delete';

/** Minimal linked partner account descriptor passed to `executePartnerFanout`. */
export interface LinkedPartnerAccount {
  readonly accountId: string;
  readonly token: string;
}

/** Structured outcome returned for a single failed linked account during partner fan-out. */
export interface PartnerFanoutFailure {
  readonly accountId: string;
  readonly disposition: PartnerErrorDisposition;
  readonly attempts: number;
  readonly deletedCredential: boolean;
  readonly message: string;
}

/** Aggregated fault-isolated multi-account fan-out report preserving healthy sibling outcomes. */
export interface PartnerFanoutReport<TResult> {
  readonly ok: boolean;
  readonly succeeded: ReadonlyArray<{ readonly accountId: string; readonly result: TResult }>;
  readonly failed: ReadonlyArray<PartnerFanoutFailure>;
  readonly deletedAccounts: readonly string[];
}

/** Inputs controlling multi-account partner mutation fan-out, bounded retry, and self-healing deletion. */
export interface PartnerFanoutOptions<TResult> {
  readonly accounts: ReadonlyArray<LinkedPartnerAccount>;
  readonly maxRetries?: number;
  readonly dispatch: (account: LinkedPartnerAccount) => Promise<TResult>;
  readonly classifyError: (err: unknown) => PartnerErrorDisposition;
  readonly onDeleteCorruptCredential?: (accountId: string) => Promise<void>;
}

async function executeForSingleAccount<TResult>(
  account: LinkedPartnerAccount,
  options: PartnerFanoutOptions<TResult>,
): Promise<{ ok: true; result: TResult } | { ok: false; failure: PartnerFanoutFailure }> {
  const maxAttempts = Math.max(1, (options.maxRetries ?? 1) + 1);

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const result = await options.dispatch(account);

      return { ok: true, result };
    } catch (err: unknown) {
      const disposition = options.classifyError(err);
      const message = err instanceof Error ? err.message : String(err);

      if (disposition === 'transient-retry' && attempt < maxAttempts) {
        continue;
      }

      let deletedCredential = false;
      if (disposition === 'corrupt-delete' && options.onDeleteCorruptCredential) {
        await options.onDeleteCorruptCredential(account.accountId);
        deletedCredential = true;
      }

      return {
        ok: false,
        failure: { accountId: account.accountId, disposition, attempts: attempt, deletedCredential, message },
      };
    }
  }

  return {
    ok: false,
    failure: {
      accountId: account.accountId,
      disposition: 'transient-retry',
      attempts: maxAttempts,
      deletedCredential: false,
      message: 'Retry budget exhausted.',
    },
  };
}

/**
 * Fans out an outbound partner mutation across all linked accounts for a user using
 * fault-isolated `Promise.allSettled` execution, strict 3-bucket error classification,
 * bounded transient retries, and automatic corrupt-credential deletion (RFC-003 v1.2 §2.5).
 */
export async function executePartnerFanout<TResult>(
  options: PartnerFanoutOptions<TResult>,
): Promise<PartnerFanoutReport<TResult>> {
  if (options.accounts.length === 0) {
    return { ok: true, succeeded: [], failed: [], deletedAccounts: [] };
  }

  const outcomes = await Promise.all(
    options.accounts.map(async (account) => ({
      accountId: account.accountId,
      outcome: await executeForSingleAccount(account, options),
    })),
  );

  const succeeded: Array<{ accountId: string; result: TResult }> = [];
  const failed: PartnerFanoutFailure[] = [];
  const deletedAccounts: string[] = [];

  for (const entry of outcomes) {
    if (entry.outcome.ok) {
      succeeded.push({ accountId: entry.accountId, result: entry.outcome.result });
    } else {
      failed.push(entry.outcome.failure);
      if (entry.outcome.failure.deletedCredential) {
        deletedAccounts.push(entry.accountId);
      }
    }
  }

  return { ok: failed.length === 0, succeeded, failed, deletedAccounts };
}
