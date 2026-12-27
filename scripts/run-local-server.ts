import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createServices,
  startLocalWireServer,
  type LocalWireServerHandle,
  type SecurityPlaneConfig,
} from '#src/index';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readStringField(obj: Record<string, unknown>, key: string): string {
  const val = obj[key];
  if (typeof val !== 'string' || !val.trim()) {
    throw new TypeError(`Invalid security-plane config: missing string "${key}".`);
  }

  return val;
}

function readNumberField(obj: Record<string, unknown>, key: string): number {
  const val = obj[key];
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new TypeError(`Invalid security-plane config: missing number "${key}".`);
  }

  return val;
}

/** Validates an unknown parsed JSON object against `SecurityPlaneConfig` without unsafe casts. */
export function parseSecurityPlaneConfig(raw: unknown): SecurityPlaneConfig {
  if (!isPlainObject(raw)) {
    throw new TypeError('Invalid security-plane config: expected JSON object.');
  }

  return {
    stage: readStringField(raw, 'stage'),
    issuer: readStringField(raw, 'issuer'),
    audience: readStringField(raw, 'audience'),
    verificationUri: readStringField(raw, 'verificationUri'),
    cloudfrontDomain: readStringField(raw, 'cloudfrontDomain'),
    cloudfrontKeyPairId: readStringField(raw, 'cloudfrontKeyPairId'),
    tableName: readStringField(raw, 'tableName'),
    signingKeyId: readStringField(raw, 'signingKeyId'),
    vaultKeyId: readStringField(raw, 'vaultKeyId'),
    deviceCodeTtlSec: readNumberField(raw, 'deviceCodeTtlSec'),
    accessTokenTtlSec: readNumberField(raw, 'accessTokenTtlSec'),
    refreshTokenTtlSec: readNumberField(raw, 'refreshTokenTtlSec'),
    leaseTtlSec: readNumberField(raw, 'leaseTtlSec'),
    playbackTokenTtlSec: readNumberField(raw, 'playbackTokenTtlSec'),
    oauthRefreshBufferSec: readNumberField(raw, 'oauthRefreshBufferSec'),
    maxRefreshRetries: readNumberField(raw, 'maxRefreshRetries'),
  };
}

/** Starts the local wire-protocol HTTP server using an explicit config path and TCP port. */
export async function startConfiguredLocalServer(options: {
  configPath?: string;
  port?: number;
  onAudit?: (record: unknown) => void;
} = {}): Promise<LocalWireServerHandle> {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const resolvedPath = options.configPath ?? path.resolve(__dirname, '../config/default.json');
  const rawConfig: unknown = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
  const config = parseSecurityPlaneConfig(rawConfig);
  const port = options.port ?? Number(process.env['PORT'] ?? 4190);

  const services = createServices(config, {
    onAudit: options.onAudit ?? ((record) => console.log(JSON.stringify({ audit: record }))),
  });

  return startLocalWireServer(services, port);
}

const isEntrypoint = process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  const handle = await startConfiguredLocalServer();
  console.log(`Security plane wire server listening at ${handle.baseUrl}`);
}
