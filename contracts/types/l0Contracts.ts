/** Canonical L0 contract wire version stamped onto all envelopes. */
export const L0_CONTRACT_VERSION = '1.0' as const;

/** Canonical L0 resource kinds shared across media providers and middleware layers. */
export const L0_RESOURCE_TYPES = [
  'media',
  'series',
  'season',
  'episode',
  'channel',
  'program',
  'collection',
  'playlist',
  'user',
  'profile',
  'session',
  'library',
  'album',
  'track',
  'book',
  'comic',
  'photo',
] as const;

/** L0 resource type literal union or extensible provider string. */
export type L0ResourceType = (typeof L0_RESOURCE_TYPES)[number] | (string & {});

/** Canonical streaming transport protocols advertised by `PlaybackSourceDescriptor`. */
export const L0_PLAYBACK_PROTOCOLS = ['hls', 'dash', 'mp4', 'webm', 'mkv', 'webrtc', 'audio'] as const;

/** Streaming transport protocol advertised by a `PlaybackSourceDescriptor`. */
export type L0PlaybackProtocol = (typeof L0_PLAYBACK_PROTOCOLS)[number] | (string & {});

/** Canonical content protection schemes required for playback decryption. */
export const L0_DRM_SCHEMES = ['none', 'widevine', 'fairplay', 'playready', 'clearkey'] as const;

/** Content protection scheme required for playback decryption. */
export type L0DrmScheme = (typeof L0_DRM_SCHEMES)[number] | (string & {});

/** Canonical subtitle formats supported by L0 playback descriptors. */
export const L0_SUBTITLE_FORMATS = ['vtt', 'srt', 'ass', 'ttml'] as const;

/** Subtitle format identifier. */
export type L0SubtitleFormat = (typeof L0_SUBTITLE_FORMATS)[number] | (string & {});

/** Canonical L0 normalized error codes shared across adapters and middleware. */
export const L0_ERROR_CODES = [
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
  'TIMEOUT',
  'UPSTREAM_ERROR',
  'UNAVAILABLE',
  'CAPABILITY_UNSUPPORTED',
  'CONTRACT_VIOLATION',
  'INTERNAL_ERROR',
] as const;

/** Normalized L0 error code. */
export type L0ErrorCode = (typeof L0_ERROR_CODES)[number] | (string & {});

/** Cursor and offset pagination metadata carried inside `L0EnvelopeMeta`. */
export interface L0PaginationMeta {
  readonly cursor?: string | null;
  readonly nextCursor?: string | null;
  readonly prevCursor?: string | null;
  readonly limit?: number;
  readonly offset?: number;
  readonly totalCount?: number;
  readonly hasMore?: boolean;
}

/** Operational tracing, caching, and pagination metadata attached to an L0 envelope. */
export interface L0EnvelopeMeta {
  readonly requestId?: string;
  readonly correlationId?: string;
  readonly timestamp?: string;
  readonly etag?: string;
  readonly cacheTtlSec?: number;
  readonly pagination?: L0PaginationMeta;
}

/** Canonical L0 generic resource envelope bridging front-end, middleware, and backends. */
export interface L0ResourceEnvelope<T> {
  readonly contractVersion: typeof L0_CONTRACT_VERSION;
  readonly providerId: string;
  readonly resourceType: L0ResourceType;
  readonly id: string;
  readonly title: string;
  readonly capabilities: Readonly<Record<string, boolean>>;
  readonly payload: T;
  readonly meta: L0EnvelopeMeta;
}

/** Serializable L0 normalized contract error payload. */
export interface ContractErrorShape {
  readonly code: L0ErrorCode;
  readonly status: number;
  readonly retryable: boolean;
  readonly providerId: string;
  readonly correlationId: string;
  readonly message: string;
}

/** Normalized subtitle or closed-caption track attached to an L0 playback source. */
export interface L0SubtitleDescriptor {
  readonly id: string;
  readonly language: string;
  readonly label: string;
  readonly format: L0SubtitleFormat;
  readonly url?: string;
  readonly codec?: string;
  readonly fallbackUrls?: ReadonlyArray<string>;
  readonly requiresServerBurnIn?: boolean;
  readonly embedded?: boolean;
  readonly forced?: boolean;
  readonly default?: boolean;
}

/** Normalized scrub-preview sprite sheet metadata for timeline trickplay. */
export interface L0TrickplayDescriptor {
  readonly width: number;
  readonly height: number;
  readonly intervalMs: number;
  readonly spriteUrls: ReadonlyArray<string>;
  readonly tileWidth?: number;
  readonly tileHeight?: number;
}

/** Canonical L0 stream source descriptor consumed by player adapters across providers. */
export interface PlaybackSourceDescriptor {
  readonly url: string;
  readonly protocol: L0PlaybackProtocol;
  readonly container: string;
  readonly videoCodec: string | null;
  readonly audioCodec: string | null;
  readonly bitrateBps: number | null;
  readonly drmScheme: L0DrmScheme;
  readonly subtitles: ReadonlyArray<L0SubtitleDescriptor>;
  readonly trickplay: L0TrickplayDescriptor | null;
}

const isRecord = (value: unknown): value is object =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));

/** Runtime type guard verifying whether `value` satisfies `L0ResourceEnvelope<unknown>`. */
export const isL0ResourceEnvelope = (value: unknown): value is L0ResourceEnvelope<unknown> => {
  if (!isRecord(value)) return false;

  const contractVersion = Reflect.get(value, 'contractVersion');
  const providerId = Reflect.get(value, 'providerId');
  const resourceType = Reflect.get(value, 'resourceType');

  if (contractVersion !== L0_CONTRACT_VERSION || typeof providerId !== 'string' || !providerId) return false;
  if (typeof resourceType !== 'string' || !resourceType) return false;

  const id = Reflect.get(value, 'id');
  const title = Reflect.get(value, 'title');
  const capabilities = Reflect.get(value, 'capabilities');
  const meta = Reflect.get(value, 'meta');

  return (
    typeof id === 'string' &&
    id.length > 0 &&
    typeof title === 'string' &&
    'payload' in value &&
    isRecord(capabilities) &&
    isRecord(meta)
  );
};

/** Runtime type guard verifying whether `value` matches `PlaybackSourceDescriptor`. */
export const isPlaybackSourceDescriptor = (value: unknown): value is PlaybackSourceDescriptor => {
  if (!isRecord(value)) return false;

  const url = Reflect.get(value, 'url');
  const protocol = Reflect.get(value, 'protocol');
  const container = Reflect.get(value, 'container');
  const drmScheme = Reflect.get(value, 'drmScheme');
  const subtitles = Reflect.get(value, 'subtitles');
  const trickplay = Reflect.get(value, 'trickplay');

  return (
    typeof url === 'string' &&
    url.length > 0 &&
    typeof protocol === 'string' &&
    protocol.length > 0 &&
    typeof container === 'string' &&
    container.length > 0 &&
    typeof drmScheme === 'string' &&
    drmScheme.length > 0 &&
    Array.isArray(subtitles) &&
    (trickplay === null || isRecord(trickplay))
  );
};

/** Runtime type guard verifying whether `value` matches `ContractErrorShape`. */
export const isContractErrorShape = (value: unknown): value is ContractErrorShape => {
  if (!isRecord(value)) return false;

  const code = Reflect.get(value, 'code');
  const status = Reflect.get(value, 'status');
  const retryable = Reflect.get(value, 'retryable');
  const providerId = Reflect.get(value, 'providerId');
  const correlationId = Reflect.get(value, 'correlationId');
  const message = Reflect.get(value, 'message');

  return (
    typeof code === 'string' &&
    code.length > 0 &&
    typeof status === 'number' &&
    Number.isInteger(status) &&
    status >= 100 &&
    status <= 599 &&
    typeof retryable === 'boolean' &&
    typeof providerId === 'string' &&
    providerId.length > 0 &&
    typeof correlationId === 'string' &&
    correlationId.length > 0 &&
    typeof message === 'string'
  );
};
