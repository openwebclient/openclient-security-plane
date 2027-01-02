import { BEX_ERROR_REGISTRY, type BexErrorCode } from '#contracts/index';
import { SecurityDomainError } from './SecurityDomainError.ts';

/**
 * Business restriction error (`BEX-*`) separated from technical P0 faults per RFC-001 §8.3.
 */
export class BusinessRestrictionError extends SecurityDomainError {
  override readonly errorCode: BexErrorCode;

  constructor(
    bexCode: BexErrorCode,
    message: string = BEX_ERROR_REGISTRY[bexCode].defaultMessage,
  ) {
    super('Business Restriction', bexCode, message, BEX_ERROR_REGISTRY[bexCode].httpStatus);
    this.name = 'BusinessRestrictionError';
    this.errorCode = bexCode;
  }
}
