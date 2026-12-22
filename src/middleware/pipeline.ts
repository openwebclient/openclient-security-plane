import { createFailedResponse } from '../constants/envelopes.ts';
import { DEFAULT_ALLOWED_CORS_ORIGINS } from '../ports/httpIngressPort.ts';
import type { SecurityPlaneServices } from '../types/dependencies.ts';
import { SecurityDomainError } from '../types/errors/index.ts';
import type { HttpRequestEvent, HttpResponse } from '../types/event.ts';
import { corsAllowlistMiddleware } from './corsMiddleware.ts';

/**
 * Request event enriched immutably with constructor-injected domain services.
 */
export interface RequestWithDependencies extends HttpRequestEvent {
  readonly dependencies: SecurityPlaneServices;
}

export type ControllerHandler = (event: RequestWithDependencies) => Promise<HttpResponse>;
export type Middleware = (
  event: RequestWithDependencies,
  next: ControllerHandler,
) => Promise<HttpResponse>;

/**
 * Attaches immutable `dependencies` to the request event without mutating the input.
 */
export function injectDependencies(
  services: SecurityPlaneServices,
): (event: HttpRequestEvent, next: ControllerHandler) => Promise<HttpResponse> {
  return async function _injectDependencies(
    event: HttpRequestEvent,
    next: ControllerHandler,
  ): Promise<HttpResponse> {
    return next({ ...event, dependencies: services });
  };
}

/**
 * Translates known `SecurityDomainError` / `BusinessRestrictionError` faults into standard
 * JSON envelopes while rethrowing unknown 5xx errors for infrastructure alarms (RFC-001 §6.6).
 */
export function errorEnvelopeMiddleware(): Middleware {
  return async function _errorEnvelopeMiddleware(
    event: RequestWithDependencies,
    next: ControllerHandler,
  ): Promise<HttpResponse> {
    try {
      return await next(event);
    } catch (err: unknown) {
      if (err instanceof SecurityDomainError) {
        return createFailedResponse(err.errorType, err.message, err.statusCode, err.errorCode);
      }

      throw err;
    }
  };
}

/**
 * Composes middleware and a thin controller into a single deterministic handler pipeline.
 */
export function composePipeline(
  services: SecurityPlaneServices,
  controller: ControllerHandler,
  middlewares: ReadonlyArray<Middleware> = [
    corsAllowlistMiddleware({ allowedOrigins: DEFAULT_ALLOWED_CORS_ORIGINS }),
    errorEnvelopeMiddleware(),
  ],
): (event: HttpRequestEvent) => Promise<HttpResponse> {
  const injector = injectDependencies(services);

  return async function _executePipeline(event: HttpRequestEvent): Promise<HttpResponse> {
    const dispatch = middlewares.reduceRight<ControllerHandler>(
      (nextFn, mw) => async function _step(req) {
        return mw(req, nextFn);
      },
      controller,
    );

    return injector(event, dispatch);
  };
}
