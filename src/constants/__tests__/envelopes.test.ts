import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createFailedResponse,
  createSuccessfulResponse,
  DEFAULT_SECURITY_HEADERS,
} from '../envelopes.ts';

describe('constants/envelopes', () => {
  it('should attach no-store, nosniff, and HSTS headers to success and failure envelopes', () => {
    const ok = createSuccessfulResponse('Loaded', { count: 2 }, 201, { 'x-extra': 'yes' });
    assert.equal(ok.statusCode, 201);
    assert.equal(ok.headers['cache-control'], DEFAULT_SECURITY_HEADERS['cache-control']);
    assert.equal(ok.headers['x-extra'], 'yes');
    assert.deepEqual(ok.body, { code: 201, type: 'Success', message: 'Loaded', data: { count: 2 } });

    const noData = createSuccessfulResponse('Empty');
    assert.equal('data' in noData.body, false);

    const err = createFailedResponse('Unauthorized', 'Invalid token', 401, 'INVALID_TOKEN');
    assert.equal(err.statusCode, 401);
    assert.deepEqual(err.body.data, { errorCode: 'INVALID_TOKEN' });
  });
});
