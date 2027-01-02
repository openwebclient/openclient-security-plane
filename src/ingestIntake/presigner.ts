import crypto from 'node:crypto';
import type { PresignedUploadGrant } from '#contracts/index';
import { MS_PER_SECOND, TRAILING_SLASHES_PATTERN } from '#src/constants/index';

/** Parameters required to generate a constrained presigned upload grant. */
export interface PresignUploadRequest {
  readonly objectKey: string;
  readonly contentType: string;
  readonly fileSizeBytes: number;
  readonly checksumSha256: string;
  readonly expiresAtEpochSec: number;
}

/** Port abstracting presigned upload URL generation (S3 or deterministic local signer). */
export interface UploadPresignerPort {
  presignPut(request: PresignUploadRequest): PresignedUploadGrant;
}

/** Creates a deterministic HMAC-SHA256 presigner binding key, type, size, checksum, and expiry. */
export function createDeterministicPresigner(
  baseUploadUrl: string,
  signingSecret: string,
): UploadPresignerPort {
  const normalizedBase = baseUploadUrl.replace(TRAILING_SLASHES_PATTERN, '');

  return {
    presignPut(request: PresignUploadRequest): PresignedUploadGrant {
      const expiresAt = new Date(request.expiresAtEpochSec * MS_PER_SECOND).toISOString();
      const canonical = [
        'PUT',
        request.objectKey,
        request.contentType,
        String(request.fileSizeBytes),
        request.checksumSha256,
        String(request.expiresAtEpochSec),
      ].join('\n');

      const signature = crypto
        .createHmac('sha256', signingSecret)
        .update(canonical)
        .digest('hex');

      const query = new URLSearchParams({
        'X-Ingest-Expires': String(request.expiresAtEpochSec),
        'X-Ingest-Sha256': request.checksumSha256,
        'X-Ingest-Content-Type': request.contentType,
        'X-Ingest-Max-Bytes': String(request.fileSizeBytes),
        'X-Ingest-Signature': signature,
      });

      return {
        uploadUrl: `${normalizedBase}/${request.objectKey}?${query.toString()}`,
        method: 'PUT',
        objectKey: request.objectKey,
        headers: Object.freeze({
          'content-type': request.contentType,
          'content-length': String(request.fileSizeBytes),
          'x-amz-checksum-sha256': request.checksumSha256,
        }),
        expiresAt,
      };
    },
  };
}
