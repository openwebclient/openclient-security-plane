import {
  isValidReleaseChannel,
  type EvaluationContext,
  type SignedConfigBundle,
} from '#src/featureFlags/index';

export function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function readOptionalString(body: Record<string, unknown>, key: string): string | undefined {
  const val = body[key];

  return typeof val === 'string' && val.trim().length > 0 ? val : undefined;
}

export function buildEvaluationContext(body: Record<string, unknown> | undefined): EvaluationContext | null {
  if (!body) return {};
  const rawChannel = body['releaseChannel'];
  if (rawChannel !== undefined && !isValidReleaseChannel(rawChannel)) {
    return null;
  }

  const userId = readOptionalString(body, 'userId');
  const deviceId = readOptionalString(body, 'deviceId');
  const deviceClass = readOptionalString(body, 'deviceClass');
  const countryCode = readOptionalString(body, 'countryCode');
  const appVersion = readOptionalString(body, 'appVersion');

  return {
    ...(userId !== undefined ? { userId } : {}),
    ...(deviceId !== undefined ? { deviceId } : {}),
    ...(deviceClass !== undefined ? { deviceClass } : {}),
    ...(countryCode !== undefined ? { countryCode } : {}),
    ...(rawChannel !== undefined ? { releaseChannel: rawChannel } : {}),
    ...(appVersion !== undefined ? { appVersion } : {}),
  };
}

export function isSignedConfigBundle(
  val: Record<string, unknown>,
): val is Record<string, unknown> & SignedConfigBundle {
  return (
    typeof val['signatureJwt'] === 'string' &&
    typeof val['digestSha256'] === 'string' &&
    isValidReleaseChannel(val['releaseChannel']) &&
    isRecord(val['flags']) &&
    isRecord(val['configs'])
  );
}
