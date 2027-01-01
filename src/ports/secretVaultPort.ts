/** Structured audit payload accepted by `SecretAndConfigVaultPort.redactForAudit`. */
export interface SecretAuditPayload {
  readonly [key: string]: unknown;
}

/** Provider-agnostic runtime secret & configuration vault contract with TTL caching and redaction (RFC-003 §2.7). */
export interface SecretAndConfigVaultPort {
  getSecret(key: string): Promise<string | null>;
  invalidateSecret(key?: string): void;
  redactForAudit(payload: SecretAuditPayload): SecretAuditPayload;
  redactForAudit(payload: unknown): unknown;
}

/** Injectable options for constructing a TTL-cached, audit-redacting secret vault adapter. */
export interface ManagedSecretVaultOptions {
  readonly loader: (key: string) => Promise<string | null> | string | null;
  readonly ttlMs?: number;
  readonly nowMs?: () => number;
}

const SENSITIVE_KEY_PATTERN = /(secret|token|password|authorization|cookie|ciphertext|private[_-]?key|api[_-]?key)/i;
const REDACTED_MARKER = '[REDACTED]';

function isPlainObject(value: unknown): value is SecretAuditPayload {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function redactObject(record: SecretAuditPayload, knownSecrets: ReadonlySet<string>): SecretAuditPayload {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    out[k] = SENSITIVE_KEY_PATTERN.test(k) ? REDACTED_MARKER : redactValue(v, knownSecrets);
  }

  return out;
}

function redactValue(value: unknown, knownSecrets: ReadonlySet<string>): unknown {
  if (typeof value === 'string') {
    let out = value;
    for (const secret of knownSecrets) {
      if (secret.length >= 6 && out.includes(secret)) {
        out = out.split(secret).join(REDACTED_MARKER);
      }
    }

    return out;
  }

  if (Array.isArray(value)) {
    return value.map((entry) => redactValue(entry, knownSecrets));
  }

  if (isPlainObject(value)) {
    return redactObject(value, knownSecrets);
  }

  return value;
}

/** Creates a provider-neutral secret vault adapter with bounded TTL cache and recursive audit redaction. */
export function createManagedSecretVault(options: ManagedSecretVaultOptions): SecretAndConfigVaultPort {
  const ttlMs = Math.max(1_000, options.ttlMs ?? 300_000);
  const nowMs = options.nowMs ?? Date.now;
  const cache = new Map<string, { value: string | null; expiresAt: number }>();
  const knownSecrets = new Set<string>();

  async function getSecret(key: string): Promise<string | null> {
    const trimmed = key.trim();
    if (!trimmed) return null;

    const now = nowMs();
    const cached = cache.get(trimmed);
    if (cached && cached.expiresAt > now) return cached.value;

    const loaded = await options.loader(trimmed);
    const normalized = typeof loaded === 'string' && loaded.length > 0 ? loaded : null;
    if (normalized) knownSecrets.add(normalized);

    cache.set(trimmed, { value: normalized, expiresAt: now + ttlMs });
    return normalized;
  }

  function invalidateSecret(key?: string): void {
    if (!key) {
      cache.clear();
      return;
    }

    cache.delete(key.trim());
  }

  function redactForAudit(payload: SecretAuditPayload): SecretAuditPayload;
  function redactForAudit(payload: unknown): unknown;
  function redactForAudit(payload: unknown): unknown {
    if (isPlainObject(payload)) {
      return redactObject(payload, knownSecrets);
    }

    return redactValue(payload, knownSecrets);
  }

  return Object.freeze({ getSecret, invalidateSecret, redactForAudit });
}
