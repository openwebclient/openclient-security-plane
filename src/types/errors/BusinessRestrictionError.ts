import { SecurityDomainError } from './SecurityDomainError.ts';

/**
 * Business restriction error (`BEX-*`) separated from technical P0 faults per RFC-001 §8.3.
 */
export class BusinessRestrictionError extends SecurityDomainError {
  constructor(bexCode: string, message: string, statusCode = 403) {
    super('Business Restriction', bexCode, message, statusCode);
    this.name = 'BusinessRestrictionError';
  }
}
