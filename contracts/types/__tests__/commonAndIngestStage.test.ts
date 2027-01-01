import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CONTRACT_VALIDATION_ERROR_CODES,
  DRM_SYSTEM_LIST,
  DRM_SYSTEMS,
  INGEST_STAGES,
  PACKAGING_FORMAT_LIST,
  PACKAGING_FORMATS,
  isContractValidationErrorCode,
  isIngestStage,
} from '#contracts/index';

describe('common, ingestStage, and packaging/DRM enum contracts', () => {
  it('freezes INGEST_STAGES and validates stages via isIngestStage', () => {
    assert.equal(Object.isFrozen(INGEST_STAGES), true);
    for (const stage of Object.values(INGEST_STAGES)) {
      assert.equal(isIngestStage(stage), true);
    }
    assert.equal(isIngestStage('unknown-stage'), false);
    assert.equal(isIngestStage(null), false);
    assert.equal(isIngestStage(123), false);
  });

  it('freezes CONTRACT_VALIDATION_ERROR_CODES and validates codes via isContractValidationErrorCode', () => {
    assert.equal(Object.isFrozen(CONTRACT_VALIDATION_ERROR_CODES), true);
    for (const code of Object.values(CONTRACT_VALIDATION_ERROR_CODES)) {
      assert.equal(isContractValidationErrorCode(code), true);
    }
    assert.equal(isContractValidationErrorCode('UNKNOWN_ERROR'), false);
    assert.equal(isContractValidationErrorCode(undefined), false);
  });

  it('exports frozen PACKAGING_FORMAT_LIST and DRM_SYSTEM_LIST matching canonical enum values', () => {
    assert.equal(Object.isFrozen(PACKAGING_FORMAT_LIST), true);
    assert.deepEqual(PACKAGING_FORMAT_LIST, Object.values(PACKAGING_FORMATS));
    assert.equal(Object.isFrozen(DRM_SYSTEM_LIST), true);
    assert.deepEqual(DRM_SYSTEM_LIST, Object.values(DRM_SYSTEMS));
  });
});
