import type { SecurityPlaneServices } from '#src/types/dependencies';
import type { HttpRequestEvent, HttpResponse } from '#src/types/event';

/**
 * Request event enriched immutably with constructor-injected domain services.
 */
export interface RequestWithDependencies extends HttpRequestEvent {
  readonly dependencies: SecurityPlaneServices;
}

/** Handler signature for thin HTTP controllers receiving injected services. */
export type ControllerHandler = (event: RequestWithDependencies) => Promise<HttpResponse>;

/** Middleware function wrapping a downstream controller handler in the DI pipeline. */
export type Middleware = (
  event: RequestWithDependencies,
  next: ControllerHandler,
) => Promise<HttpResponse>;
