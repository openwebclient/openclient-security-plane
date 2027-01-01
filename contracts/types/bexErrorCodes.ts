/** Canonical five-tier business-restriction (`BEX-*`) error codes (RFC-001 §8.3). */
export const BEX_ERROR_CODES = Object.freeze({
  PREMIUM_REQUIRED: 'BEX-PREMIUM-REQUIRED',
  MATURED_CONTENT: 'BEX-MATURED-CONTENT',
  GEO_LOCATION: 'BEX-GEO-LOCATION',
  STREAM_LIMIT_REACHED: 'BEX-STREAM-LIMIT-REACHED',
  DEVICE_NOT_ENTITLED: 'BEX-DEVICE-NOT-ENTITLED',
} as const);

/** Union of all canonical `BEX-*` business-restriction error codes. */
export type BexErrorCode = (typeof BEX_ERROR_CODES)[keyof typeof BEX_ERROR_CODES];

/** Ordered list of all canonical `BEX-*` error codes. */
export const BEX_ERROR_CODE_LIST: readonly BexErrorCode[] = Object.freeze(
  Object.values(BEX_ERROR_CODES),
);

/** HTTP status codes permitted for `BEX-*` business restrictions. */
export type BexHttpStatus = 403 | 429;

/** Canonical UI remediation action identifiers mapped by client `mapBexUiGate`. */
export const BEX_GATE_ACTIONS = Object.freeze({
  UPGRADE_PLAN: 'upgrade-plan',
  ENTER_MATURITY_PIN: 'enter-maturity-pin',
  DISMISS_GEO_NOTICE: 'dismiss-geo-notice',
  RELEASE_OTHER_STREAM: 'release-other-stream',
  SWITCH_DEVICE: 'switch-device',
} as const);

/** UI remediation action identifiers mapped by client `mapBexUiGate`. */
export type BexGateAction = (typeof BEX_GATE_ACTIONS)[keyof typeof BEX_GATE_ACTIONS];

const BEX_GATE_ACTION_SET: ReadonlySet<unknown> = new Set(Object.values(BEX_GATE_ACTIONS));

/** Runtime type guard for `BexGateAction`. */
export const isBexGateAction = (value: unknown): value is BexGateAction =>
  typeof value === 'string' && BEX_GATE_ACTION_SET.has(value);

/** Exhaustive metadata descriptor for a single `BEX-*` business-restriction code. */
export interface BexErrorMetadata {
  readonly code: BexErrorCode;
  readonly httpStatus: BexHttpStatus;
  readonly title: string;
  readonly defaultMessage: string;
  readonly ctaAction: BexGateAction;
  readonly ctaLabel: string;
  readonly pinLength?: number;
}

/** Exhaustive coupled registry mapping every `BexErrorCode` to its HTTP and UI gate metadata. */
export const BEX_ERROR_REGISTRY: Readonly<Record<BexErrorCode, BexErrorMetadata>> = Object.freeze({
  [BEX_ERROR_CODES.PREMIUM_REQUIRED]: Object.freeze({
    code: BEX_ERROR_CODES.PREMIUM_REQUIRED,
    httpStatus: 403,
    title: 'Premium Required',
    defaultMessage: 'Active premium subscription required.',
    ctaAction: BEX_GATE_ACTIONS.UPGRADE_PLAN,
    ctaLabel: 'Upgrade Plan',
  }),
  [BEX_ERROR_CODES.MATURED_CONTENT]: Object.freeze({
    code: BEX_ERROR_CODES.MATURED_CONTENT,
    httpStatus: 403,
    title: 'Maturity PIN Required',
    defaultMessage: 'Title exceeds profile maturity rating.',
    ctaAction: BEX_GATE_ACTIONS.ENTER_MATURITY_PIN,
    ctaLabel: 'Enter PIN',
    pinLength: 4,
  }),
  [BEX_ERROR_CODES.GEO_LOCATION]: Object.freeze({
    code: BEX_ERROR_CODES.GEO_LOCATION,
    httpStatus: 403,
    title: 'Region Restricted',
    defaultMessage: 'Title is unavailable in this territory.',
    ctaAction: BEX_GATE_ACTIONS.DISMISS_GEO_NOTICE,
    ctaLabel: 'Region Info',
  }),
  [BEX_ERROR_CODES.STREAM_LIMIT_REACHED]: Object.freeze({
    code: BEX_ERROR_CODES.STREAM_LIMIT_REACHED,
    httpStatus: 429,
    title: 'Stream Limit Reached',
    defaultMessage: 'Concurrent stream limit reached.',
    ctaAction: BEX_GATE_ACTIONS.RELEASE_OTHER_STREAM,
    ctaLabel: 'Release Stream',
  }),
  [BEX_ERROR_CODES.DEVICE_NOT_ENTITLED]: Object.freeze({
    code: BEX_ERROR_CODES.DEVICE_NOT_ENTITLED,
    httpStatus: 403,
    title: 'Device Not Entitled',
    defaultMessage: 'Device class is not entitled for this title.',
    ctaAction: BEX_GATE_ACTIONS.SWITCH_DEVICE,
    ctaLabel: 'Switch Device',
  }),
});

const BEX_ERROR_CODE_SET: ReadonlySet<string> = new Set(BEX_ERROR_CODE_LIST);

/** Type guard verifying that an unknown value is a canonical `BexErrorCode`. */
export const isBexErrorCode = (value: unknown): value is BexErrorCode =>
  typeof value === 'string' && BEX_ERROR_CODE_SET.has(value);
