import { SecurityDomainError } from '#src/errors/index';
import type { CatalogErrorCode } from './catalogSearchTypes.ts';

/**
 * Typed domain error for catalog & search validation, cursor, locale, and lookup failures.
 */
export class CatalogSearchError extends SecurityDomainError {
  readonly catalogSearchCode: CatalogErrorCode;

  constructor(code: CatalogErrorCode, message: string, statusCode = 400) {
    super('Catalog Search Error', code, message, statusCode);
    this.name = 'CatalogSearchError';
    this.catalogSearchCode = code;
  }
}
