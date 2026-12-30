import { createFailedResponse, createSuccessfulResponse } from '#src/constants/envelopes';
import {
  isValidReleaseChannel,
  isValidValueType,
  type EvaluationContext,
  type FeatureFlagValue,
  type ReleaseChannel,
  type RolloutRule,
  type SignedConfigBundle,
} from '#src/featureFlags/index';
import type { RequestWithDependencies } from '#src/middleware/types';
import type { HttpResponse } from '#src/types/event';

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function readOptionalString(body: Record<string, unknown>, key: string): string | undefined {
  const val = body[key];
  return typeof val === 'string' && val.trim().length > 0 ? val : undefined;
}

function buildEvaluationContext(body: Record<string, unknown> | undefined): EvaluationContext | null {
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

/** Creates or updates a schema-validated feature flag (`PUT /v1/config/flags/{flagKey}`). */
export async function upsertFeatureFlagController(event: RequestWithDependencies): Promise<HttpResponse> {
  const flagKey = event.pathParams?.['flagKey'];
  const body = event.body;
  if (!flagKey || !body) {
    return createFailedResponse('Invalid Request', 'flagKey path param and JSON body are required.', 400);
  }

  const valueType = body['valueType'];
  const defaultValue = body['defaultValue'];
  const enabled = body['enabled'];
  if (!isValidValueType(valueType) || defaultValue === undefined || typeof enabled !== 'boolean') {
    return createFailedResponse('Invalid Request', 'Fields valueType, defaultValue, and boolean enabled are required.', 400);
  }

  const actor = readOptionalString(body, 'actor') ?? 'operator';
  const description = readOptionalString(body, 'description');
  const rules = Array.isArray(body['rules']) ? (body['rules'] as ReadonlyArray<RolloutRule>) : undefined;
  const channelDefaults = isRecord(body['channelDefaults'])
    ? (body['channelDefaults'] as Readonly<Partial<Record<ReleaseChannel, FeatureFlagValue>>>)
    : undefined;

  const updated = await event.dependencies.featureFlagService.upsertFlag(
    {
      flagKey,
      valueType,
      defaultValue: defaultValue as FeatureFlagValue,
      enabled,
      ...(description !== undefined ? { description } : {}),
      ...(rules !== undefined ? { rules } : {}),
      ...(channelDefaults !== undefined ? { channelDefaults } : {}),
    },
    actor,
  );

  return createSuccessfulResponse('Feature flag saved', updated, 200, { 'cache-control': 'no-store' });
}

/** Lists all configured and default feature flags (`GET /v1/config/flags`). */
export async function listFeatureFlagsController(event: RequestWithDependencies): Promise<HttpResponse> {
  const flags = await event.dependencies.featureFlagService.listFlags();

  return createSuccessfulResponse('Feature flags listed', { flags }, 200, { 'cache-control': 'no-store' });
}

/** Creates or updates a release-channel remote config entry (`PUT /v1/config/remote/{configKey}`). */
export async function upsertRemoteConfigController(event: RequestWithDependencies): Promise<HttpResponse> {
  const configKey = event.pathParams?.['configKey'];
  const body = event.body;
  if (!configKey || !body) {
    return createFailedResponse('Invalid Request', 'configKey path param and JSON body are required.', 400);
  }

  const namespace = readOptionalString(body, 'namespace');
  const releaseChannel = body['releaseChannel'];
  const payload = body['payload'];
  if (!namespace || !isValidReleaseChannel(releaseChannel) || !isRecord(payload)) {
    return createFailedResponse('Invalid Request', 'Fields namespace, releaseChannel, and object payload are required.', 400);
  }

  const actor = readOptionalString(body, 'actor') ?? 'operator';
  const entry = await event.dependencies.featureFlagService.upsertRemoteConfig(
    { configKey, namespace, releaseChannel, payload },
    actor,
  );

  return createSuccessfulResponse('Remote config saved', entry, 200, { 'cache-control': 'no-store' });
}

/** Evaluates all feature flags and remote configs into a KMS-signed bundle (`POST /v1/config/evaluate`). */
export async function evaluateConfigBundleController(event: RequestWithDependencies): Promise<HttpResponse> {
  const context = buildEvaluationContext(event.body ?? undefined);
  if (!context) {
    return createFailedResponse('Invalid Request', 'Invalid releaseChannel in evaluation context.', 400);
  }

  const bundle = await event.dependencies.featureFlagService.evaluateAndSignBundle(context);

  return createSuccessfulResponse('Signed config bundle evaluated', bundle, 200, { 'cache-control': 'no-store' });
}

function isSignedConfigBundle(val: Record<string, unknown>): val is Record<string, unknown> & SignedConfigBundle {
  return (
    typeof val['signatureJwt'] === 'string' &&
    typeof val['digestSha256'] === 'string' &&
    isValidReleaseChannel(val['releaseChannel']) &&
    isRecord(val['flags']) &&
    isRecord(val['configs'])
  );
}

/** Verifies a KMS-signed feature-flag & remote-config bundle (`POST /v1/config/verify`). */
export async function verifyConfigBundleController(event: RequestWithDependencies): Promise<HttpResponse> {
  const body = event.body;
  if (!body || !isSignedConfigBundle(body)) {
    return createFailedResponse('Invalid Request', 'Valid SignedConfigBundle payload is required.', 400);
  }

  const result = await event.dependencies.featureFlagService.verifyBundle(body);

  return createSuccessfulResponse('Config bundle verification completed', result, result.valid ? 200 : 400, {
    'cache-control': 'no-store',
  });
}

/** Returns immutable audit trail entries for a flag or remote config (`GET /v1/config/audit/{entityKey}`). */
export async function getConfigAuditTrailController(event: RequestWithDependencies): Promise<HttpResponse> {
  const entityKey = event.pathParams?.['entityKey'];
  if (!entityKey) {
    return createFailedResponse('Invalid Request', 'entityKey path parameter is required.', 400);
  }

  const entries = await event.dependencies.featureFlagService.listAuditTrail(entityKey);

  return createSuccessfulResponse('Config audit trail', { entityKey, entries }, 200, { 'cache-control': 'no-store' });
}
