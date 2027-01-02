import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HTTP_STATUS } from '../httpStatus.ts';
import { MS_PER_SECOND, TIME_CONSTANTS } from '../time.ts';

describe('constants/httpStatus and constants/time', () => {
  it('exposes frozen HTTP_STATUS codes matching RFC semantics', () => {
    assert.equal(Object.isFrozen(HTTP_STATUS), true);
    assert.equal(HTTP_STATUS.OK, 200);
    assert.equal(HTTP_STATUS.CREATED, 201);
    assert.equal(HTTP_STATUS.ACCEPTED, 202);
    assert.equal(HTTP_STATUS.NO_CONTENT, 204);
    assert.equal(HTTP_STATUS.BAD_REQUEST, 400);
    assert.equal(HTTP_STATUS.UNAUTHORIZED, 401);
    assert.equal(HTTP_STATUS.FORBIDDEN, 403);
    assert.equal(HTTP_STATUS.NOT_FOUND, 404);
    assert.equal(HTTP_STATUS.CONFLICT, 409);
    assert.equal(HTTP_STATUS.PAYLOAD_TOO_LARGE, 413);
    assert.equal(HTTP_STATUS.TOO_MANY_REQUESTS, 429);
    assert.equal(HTTP_STATUS.INTERNAL_SERVER_ERROR, 500);
  });

  it('exposes frozen TIME_CONSTANTS with MS_PER_SECOND = 1000', () => {
    assert.equal(Object.isFrozen(TIME_CONSTANTS), true);
    assert.equal(MS_PER_SECOND, 1000);
    assert.equal(TIME_CONSTANTS.MS_PER_SECOND, 1000);
  });
});
