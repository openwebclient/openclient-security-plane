import { TRAILING_SLASHES_PATTERN } from '#src/constants/index';
import { SECURITY_PLANE_CONFIG_DEFAULTS } from '../constants/configDefaults.ts';
import { createFailedResponse } from '../constants/envelopes.ts';
import type { Middleware } from './types.ts';

/** Explicit per-stage CORS origin allowlist options (zero credentialed `*` wildcards; RFC-003 §2.6). */
export interface CorsAllowlistOptions {
  readonly allowedOrigins: ReadonlyArray<string>;
  readonly allowCredentials?: boolean;
  readonly allowedMethods?: ReadonlyArray<string>;
  readonly allowedHeaders?: ReadonlyArray<string>;
  readonly maxAgeSec?: number;
}

const DEFAULT_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
const DEFAULT_HEADERS = ['Authorization', 'Content-Type', 'X-Request-Id', 'X-Client-Id', 'X-Profile-Id'];

function readHeaderCaseInsensitive(
  headers: Readonly<Record<string, string | undefined>>,
  name: string,
): string | null {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower && typeof v === 'string' && v.trim()) {
      return v.trim();
    }
  }
  return null;
}

/**
 * Enforces an explicit per-stage origin allowlist (never `*` on authenticated routes)
 * and handles `OPTIONS` preflight cleanly with `Vary: Origin`.
 */
export function corsAllowlistMiddleware(options: CorsAllowlistOptions): Middleware {
  const normalizedSet = new Set(
    options.allowedOrigins
      .map((o) => o.trim().replace(TRAILING_SLASHES_PATTERN, ''))
      .filter((o) => Boolean(o) && o !== '*'),
  );
  const methodsHeader = (options.allowedMethods ?? DEFAULT_METHODS).join(', ');
  const headersHeader = (options.allowedHeaders ?? DEFAULT_HEADERS).join(', ');
  const maxAge = String(options.maxAgeSec ?? SECURITY_PLANE_CONFIG_DEFAULTS.corsMaxAgeSec);

  return async function _corsAllowlistMiddleware(event, next) {
    const rawOrigin = readHeaderCaseInsensitive(event.headers, 'origin');
    const cleanOrigin = rawOrigin ? rawOrigin.replace(TRAILING_SLASHES_PATTERN, '') : null;
    const isAllowed = Boolean(cleanOrigin && normalizedSet.has(cleanOrigin));

    if (event.method.toUpperCase() === 'OPTIONS') {
      if (!isAllowed || !cleanOrigin) {
        return createFailedResponse('FORBIDDEN_ORIGIN', 'Origin is not permitted by CORS allowlist', 403, 'CORS_ORIGIN_DENIED');
      }

      return {
        statusCode: 204,
        headers: {
          'access-control-allow-origin': cleanOrigin,
          'access-control-allow-methods': methodsHeader,
          'access-control-allow-headers': headersHeader,
          'access-control-max-age': maxAge,
          vary: 'Origin',
          ...(options.allowCredentials ? { 'access-control-allow-credentials': 'true' } : {}),
        },
        body: { code: 204, type: 'OK', message: 'Preflight allowed' },
      };
    }

    const res = await next(event);
    if (!isAllowed || !cleanOrigin) {
      return { ...res, headers: { ...res.headers, vary: 'Origin' } };
    }

    return {
      ...res,
      headers: {
        ...res.headers,
        'access-control-allow-origin': cleanOrigin,
        vary: 'Origin',
        ...(options.allowCredentials ? { 'access-control-allow-credentials': 'true' } : {}),
      },
    };
  };
}
