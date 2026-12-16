/** Error thrown when an optimistic state mutation supplies a stale `expectedChecksum` (`409 Conflict`). */
export class ChecksumConflictError extends Error {
  readonly statusCode = 409;
  readonly currentChecksum: string;

  constructor(channelId: string, expected: string, actual: string) {
    super(`Checksum conflict on channel "${channelId}": expected ${expected}, actual ${actual}.`);
    this.name = 'ChecksumConflictError';
    this.currentChecksum = actual;
  }
}
