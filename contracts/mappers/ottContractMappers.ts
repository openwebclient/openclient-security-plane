import {
  ADMIN_INGEST_CAPABILITY,
  type MultipartUploadCompleteResult,
} from '../types/l1AdminIngest.ts';
import {
  L0_CONTRACT_VERSION,
  type L0PaginationMeta,
  type L0PlaybackProtocol,
  type L0ResourceEnvelope,
  type L0ResourceType,
  type L0SubtitleDescriptor,
  type PlaybackSourceDescriptor,
} from '../types/l0Contracts.ts';

/** Structural OTT catalog item projection compatible with `OttCatalogItem`. */
export interface OttCatalogItemProjection {
  readonly id: string;
  readonly title: string;
  readonly type: L0ResourceType;
  readonly streamUrl: string;
  readonly format: L0PlaybackProtocol;
  readonly subtitleTracks: ReadonlyArray<string>;
}

/** Structural multipart commit outcome projection compatible with `MultipartCommitOutcome`. */
export interface MultipartCommitOutcomeProjection {
  readonly uploadId: string;
  readonly documentId: string;
  readonly committedVersion: number;
  readonly stateHash: string;
}

/** Options for converting an OTT catalog item into an L0 `PlaybackSourceDescriptor`. */
export interface ToPlaybackSourceOptions {
  readonly drmScheme?: PlaybackSourceDescriptor['drmScheme'];
  readonly videoCodec?: string | null;
  readonly audioCodec?: string | null;
  readonly bitrateBps?: number | null;
}

/** Maps an OTT catalog item into a canonical L0 `PlaybackSourceDescriptor`. */
export const toPlaybackSourceDescriptor = (
  item: OttCatalogItemProjection,
  options: ToPlaybackSourceOptions = {},
): PlaybackSourceDescriptor => {
  const subtitles: ReadonlyArray<L0SubtitleDescriptor> = Object.freeze(
    item.subtitleTracks
      .filter((track) => track !== 'off')
      .map((lang, idx) =>
        Object.freeze({
          id: `sub-${idx}-${lang}`,
          language: lang,
          label: lang,
          format: 'vtt',
          default: idx === 0,
        }),
      ),
  );

  return Object.freeze({
    url: item.streamUrl,
    protocol: item.format,
    container: item.format,
    videoCodec: options.videoCodec ?? null,
    audioCodec: options.audioCodec ?? null,
    bitrateBps: options.bitrateBps ?? null,
    drmScheme: options.drmScheme ?? 'none',
    subtitles,
    trickplay: null,
  });
};

/** Options for wrapping OTT items into an L0 `L0ResourceEnvelope`. */
export interface ToL0EnvelopeOptions {
  readonly providerId?: string;
  readonly requestId?: string;
  readonly pagination?: L0PaginationMeta;
}

/** Wraps a single OTT catalog item in a canonical L0 `L0ResourceEnvelope`. */
export const toL0ItemEnvelope = <T extends OttCatalogItemProjection>(
  item: T,
  options: ToL0EnvelopeOptions = {},
): L0ResourceEnvelope<T> =>
  Object.freeze({
    contractVersion: L0_CONTRACT_VERSION,
    providerId: options.providerId ?? 'openclient-security-plane',
    resourceType: item.type,
    id: item.id,
    title: item.title,
    capabilities: Object.freeze({
      [ADMIN_INGEST_CAPABILITY]: true,
      playback: true,
    }),
    payload: item,
    meta: Object.freeze({
      ...(options.requestId !== undefined ? { requestId: options.requestId } : {}),
      ...(options.pagination !== undefined ? { pagination: Object.freeze({ ...options.pagination }) } : {}),
    }),
  });

/** Wraps a collection of OTT catalog items in a canonical L0 `L0ResourceEnvelope`. */
export const toL0CatalogEnvelope = <T extends OttCatalogItemProjection>(
  items: ReadonlyArray<T>,
  options: ToL0EnvelopeOptions = {},
): L0ResourceEnvelope<ReadonlyArray<T>> =>
  Object.freeze({
    contractVersion: L0_CONTRACT_VERSION,
    providerId: options.providerId ?? 'openclient-security-plane',
    resourceType: 'media',
    id: 'catalog',
    title: 'OpenClient OTT Catalog',
    capabilities: Object.freeze({
      [ADMIN_INGEST_CAPABILITY]: true,
      playback: true,
    }),
    payload: Object.freeze([...items]),
    meta: Object.freeze({
      ...(options.requestId !== undefined ? { requestId: options.requestId } : {}),
      pagination: Object.freeze({
        totalCount: items.length,
        hasMore: false,
        ...(options.pagination ?? {}),
      }),
    }),
  });

/** Maps a transactional `#64` multipart container commit outcome into L1 `MultipartUploadCompleteResult`. */
export const toL1MultipartUploadResult = (
  outcome: MultipartCommitOutcomeProjection,
): MultipartUploadCompleteResult =>
  Object.freeze({
    uploadId: outcome.uploadId,
    objectKey: `documents/${outcome.documentId}/v${outcome.committedVersion}`,
    assetId: outcome.documentId,
    status: 'completed',
  });
