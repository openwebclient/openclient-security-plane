import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CONTRACT_VALIDATION_ERROR_CODES } from '../../types/index.ts';
import {
  CONTRACT_VALIDATION_ERROR_REGISTRY,
  ContractValidationError,
} from '../ContractValidationError.ts';

describe('ContractValidationError', () => {
  it('captures typed metadata, hop, schemaVersion, and issues', () => {
    const err = new ContractValidationError({
      code: 'SCHEMA_VALIDATION_FAILED',
      contractName: 'MediaAsset',
      schemaVersion: '1.0.0',
      hop: 'upload-ingress',
      issues: [{ path: 'fileSizeBytes', keyword: 'minimum', message: 'Expected value >= 1' }],
      message: 'Validation failed',
    });

    assert.equal(err.name, 'ContractValidationError');
    assert.equal(err.code, 'SCHEMA_VALIDATION_FAILED');
    assert.equal(err.contractName, 'MediaAsset');
    assert.equal(err.schemaVersion, '1.0.0');
    assert.equal(err.hop, 'upload-ingress');
    assert.equal(err.issues.length, 1);
    assert.equal(err.message, 'Validation failed');
  });

  it('defaults issues to an empty array when omitted', () => {
    const err = new ContractValidationError({
      code: 'UNKNOWN_CONTRACT',
      contractName: 'MissingContract',
      message: 'Not found',
    });

    assert.deepEqual(err.issues, []);
    assert.equal(err.schemaVersion, undefined);
    assert.equal(err.hop, undefined);
    assert.equal(err.statusCode, 404);
  });

  it('derives defaultMessage and httpStatus from CONTRACT_VALIDATION_ERROR_REGISTRY', () => {
    for (const code of Object.values(CONTRACT_VALIDATION_ERROR_CODES)) {
      const descriptor = CONTRACT_VALIDATION_ERROR_REGISTRY[code];
      const err = new ContractValidationError({ code, contractName: 'MediaAsset' });
      assert.equal(err.statusCode, descriptor.httpStatus);
      assert.equal(err.message, descriptor.defaultMessage);
    }
  });
});
