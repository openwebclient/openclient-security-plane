import { BEX_ERROR_REGISTRY, type BexErrorCode, type BexHttpStatus } from '#contracts/index';
import { SecurityDomainError } from './SecurityDomainError.ts';

/**
 * Business restriction error (`BEX-*`) separated from technical P0 faults per RFC-001 §8.3.
 */
export class BusinessRestrictionError extends SecurityDomainError {
  override readonly errorCode: BexErrorCode;

  constructor(
    bexCode: BexErrorCode,
    message: string,
    statusCode: BexHttpStatus = BEX_ERROR_REGISTRY[bexCode].httpStatus,
  ) {
    super('Business Restriction', bexCode, message, statusCode);
    this.name = 'BusinessRestrictionError';
    this.errorCode = bexCode;
  }
}
