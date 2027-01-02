import { SecurityDomainError, type ErrorDescriptor } from '#src/errors/SecurityDomainError';
import { CATALOG_ERROR_CODES, type CatalogErrorCode } from './catalogSearchTypes.ts';

/** Exhaustive coupled registry mapping every `CatalogErrorCode` to its HTTP status and default message. */
export const CATALOG_ERROR_REGISTRY: Readonly<Record<CatalogErrorCode, ErrorDescriptor>> = Object.freeze({
  [CATALOG_ERROR_CODES.INVALID_INPUT]: Object.freeze({
    httpStatus: 400,
    defaultMessage: 'Invalid catalog search input.',
  }),
  [CATALOG_ERROR_CODES.INVALID_LOCALE]: Object.freeze({
    httpStatus: 400,
    defaultMessage: 'Invalid catalog locale.',
  }),
  [CATALOG_ERROR_CODES.INVALID_CURSOR]: Object.freeze({
    httpStatus: 400,
    defaultMessage: 'Invalid search cursor.',
  }),
  [CATALOG_ERROR_CODES.NOT_FOUND]: Object.freeze({
    httpStatus: 404,
    defaultMessage: 'Catalog item not found.',
  }),
});

/**
 * Typed domain error for catalog & search validation, cursor, locale, and lookup failures.
 */
export class CatalogSearchError extends SecurityDomainError {
  readonly catalogSearchCode: CatalogErrorCode;

  constructor(
    code: CatalogErrorCode,
    message: string = CATALOG_ERROR_REGISTRY[code].defaultMessage,
  ) {
    super('Catalog Search Error', code, message, CATALOG_ERROR_REGISTRY[code].httpStatus);
    this.name = 'CatalogSearchError';
    this.catalogSearchCode = code;
  }
}
