import { TRAILING_SLASHES_PATTERN } from '#src/constants/index';
import { SECURITY_PLANE_ROUTE_PATHS } from '#src/constants/routes';
import type { OpenApiOperationSpec } from './types.ts';

const OPENAPI_PATHS_HEADER_PATTERN = /^paths:\s*$/;
const TOP_LEVEL_YAML_KEY_PATTERN = /^\S/;
const OPENAPI_PATH_ENTRY_PATTERN = /^  (\/[^:\s]+):\s*$/;
const OPENAPI_METHOD_ENTRY_PATTERN = /^    (get|post|put|patch|delete|head|options):\s*$/;

/** Result of comparing OpenAPI 3.1 operations against registered router routes. */
export interface OpenApiParityResult {
  readonly passed: boolean;
  readonly specCount: number;
  readonly registeredCount: number;
  readonly missingInSpec: ReadonlyArray<string>;
  readonly missingInRouter: ReadonlyArray<string>;
}

/** Typed OpenAPI-first HTTP client for service acceptance smoke and load verification. */
export interface GeneratedAcceptanceClient {
  healthz(): Promise<{ status: number; body: unknown }>;
  getJwks(): Promise<{ status: number; body: unknown }>;
  getAcceptanceFloor(): Promise<{ status: number; body: unknown }>;
  startDeviceAuth(deviceId: string): Promise<{ status: number; body: unknown }>;
  authorizePlayback(accessToken: string, assetId: string): Promise<{ status: number; body: unknown }>;
}

export type FetchLike = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{
  status: number;
  json(): Promise<unknown>;
}>;

/**
 * Extracts and deterministically sorts `METHOD /path` operations from an OpenAPI 3.1 YAML document.
 */
export function extractOpenApiOperations(yamlText: string): ReadonlyArray<OpenApiOperationSpec> {
  const ops: OpenApiOperationSpec[] = [];
  let currentPath: string | null = null;
  let inPaths = false;

  for (const line of yamlText.split('\n')) {
    if (OPENAPI_PATHS_HEADER_PATTERN.test(line)) {
      inPaths = true;
      continue;
    }
    if (inPaths && TOP_LEVEL_YAML_KEY_PATTERN.test(line)) {
      inPaths = false;
      currentPath = null;
      continue;
    }
    if (!inPaths) continue;

    const pathMatch = line.match(OPENAPI_PATH_ENTRY_PATTERN);
    if (pathMatch) {
      currentPath = pathMatch[1] ?? null;
      continue;
    }

    const methodMatch = line.match(OPENAPI_METHOD_ENTRY_PATTERN);
    if (methodMatch && methodMatch[1] && currentPath) {
      ops.push({ method: methodMatch[1].toUpperCase(), path: currentPath });
    }
  }

  return ops.sort((a, b) => `${a.method} ${a.path}`.localeCompare(`${b.method} ${b.path}`));
}

/**
 * Verifies 1:1 parity between OpenAPI 3.1 operations and registered router operations.
 */
export function verifyOpenApiContractFloor(
  yamlText: string,
  registeredRoutes: ReadonlyArray<OpenApiOperationSpec>,
): OpenApiParityResult {
  const specOps = extractOpenApiOperations(yamlText);
  const specKeys = new Set(specOps.map((o) => `${o.method} ${o.path}`));
  const routerKeys = new Set(registeredRoutes.map((o) => `${o.method.toUpperCase()} ${o.path}`));

  const missingInSpec = [...routerKeys].filter((k) => !specKeys.has(k)).sort((a, b) => a.localeCompare(b));
  const missingInRouter = [...specKeys].filter((k) => !routerKeys.has(k)).sort((a, b) => a.localeCompare(b));

  return {
    passed: missingInSpec.length === 0 && missingInRouter.length === 0 && specKeys.size > 0,
    specCount: specKeys.size,
    registeredCount: routerKeys.size,
    missingInSpec,
    missingInRouter,
  };
}

/**
 * OpenAPI-first typed HTTP client for exercising security-plane acceptance & latency probes.
 */
export function createGeneratedAcceptanceClient(
  baseUrl: string,
  fetchImpl: FetchLike = fetch,
): GeneratedAcceptanceClient {
  const normalizedBase = baseUrl.replace(TRAILING_SLASHES_PATTERN, '');

  async function request(method: string, path: string, body?: unknown, token?: string): Promise<{ status: number; body: unknown }> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers['authorization'] = `Bearer ${token}`;

    const res = await fetchImpl(`${normalizedBase}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    return { status: res.status, body: await res.json() };
  }

  return {
    healthz: () => request('GET', SECURITY_PLANE_ROUTE_PATHS.HEALTHZ),
    getJwks: () => request('GET', SECURITY_PLANE_ROUTE_PATHS.JWKS),
    getAcceptanceFloor: () => request('GET', '/v1/ops/acceptance/floor'),
    startDeviceAuth: (deviceId: string) => request('POST', SECURITY_PLANE_ROUTE_PATHS.DEVICE_AUTH_START, { deviceId }),
    authorizePlayback: (accessToken: string, assetId: string) => request('POST', '/v1/playback/authorize', { assetId }, accessToken),
  };
}
