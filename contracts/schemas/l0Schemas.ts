import { L0_CONTRACT_VERSION } from '../types/l0Contracts.ts';
import { JSON_SCHEMA_TYPES } from './common.ts';

/** Canonical L0 JSON Schema Draft 2020-12 component definitions matching `@openwebclient/backend-contract`. */
export const L0_COMPONENT_SCHEMAS = Object.freeze({
  L0PaginationMeta: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    properties: Object.freeze({
      cursor: Object.freeze({ type: [JSON_SCHEMA_TYPES.STRING, JSON_SCHEMA_TYPES.NULL] }),
      nextCursor: Object.freeze({ type: [JSON_SCHEMA_TYPES.STRING, JSON_SCHEMA_TYPES.NULL] }),
      prevCursor: Object.freeze({ type: [JSON_SCHEMA_TYPES.STRING, JSON_SCHEMA_TYPES.NULL] }),
      limit: Object.freeze({ type: JSON_SCHEMA_TYPES.INTEGER, minimum: 1 }),
      offset: Object.freeze({ type: JSON_SCHEMA_TYPES.INTEGER, minimum: 0 }),
      totalCount: Object.freeze({ type: JSON_SCHEMA_TYPES.INTEGER, minimum: 0 }),
      hasMore: Object.freeze({ type: JSON_SCHEMA_TYPES.BOOLEAN }),
    }),
  }),
  L0ResourceEnvelope: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    required: Object.freeze([
      'contractVersion', 'providerId', 'resourceType', 'id', 'title', 'capabilities', 'payload', 'meta',
    ]),
    properties: Object.freeze({
      contractVersion: Object.freeze({ const: L0_CONTRACT_VERSION }),
      providerId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      resourceType: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      id: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      title: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING }),
      capabilities: Object.freeze({ type: JSON_SCHEMA_TYPES.OBJECT, additionalProperties: Object.freeze({ type: JSON_SCHEMA_TYPES.BOOLEAN }) }),
      payload: Object.freeze({}),
      meta: Object.freeze({
        type: JSON_SCHEMA_TYPES.OBJECT,
        properties: Object.freeze({
          requestId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING }),
          correlationId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING }),
          timestamp: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING }),
          etag: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING }),
          cacheTtlSec: Object.freeze({ type: JSON_SCHEMA_TYPES.INTEGER, minimum: 0 }),
          pagination: Object.freeze({ $ref: '#/components/schemas/L0PaginationMeta' }),
        }),
      }),
    }),
  }),
  ContractError: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    required: Object.freeze(['code', 'status', 'retryable', 'providerId', 'correlationId', 'message']),
    properties: Object.freeze({
      code: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      status: Object.freeze({ type: JSON_SCHEMA_TYPES.INTEGER, minimum: 100, maximum: 599 }),
      retryable: Object.freeze({ type: JSON_SCHEMA_TYPES.BOOLEAN }),
      providerId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      correlationId: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      message: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING }),
    }),
  }),
  PlaybackSourceDescriptor: Object.freeze({
    type: JSON_SCHEMA_TYPES.OBJECT,
    required: Object.freeze([
      'url', 'protocol', 'container', 'videoCodec', 'audioCodec', 'bitrateBps', 'drmScheme', 'subtitles', 'trickplay',
    ]),
    properties: Object.freeze({
      url: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      protocol: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      container: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      videoCodec: Object.freeze({ type: [JSON_SCHEMA_TYPES.STRING, JSON_SCHEMA_TYPES.NULL] }),
      audioCodec: Object.freeze({ type: [JSON_SCHEMA_TYPES.STRING, JSON_SCHEMA_TYPES.NULL] }),
      bitrateBps: Object.freeze({ type: [JSON_SCHEMA_TYPES.INTEGER, JSON_SCHEMA_TYPES.NULL], minimum: 0 }),
      drmScheme: Object.freeze({ type: JSON_SCHEMA_TYPES.STRING, minLength: 1 }),
      subtitles: Object.freeze({ type: JSON_SCHEMA_TYPES.ARRAY, items: Object.freeze({ type: JSON_SCHEMA_TYPES.OBJECT }) }),
      trickplay: Object.freeze({ type: [JSON_SCHEMA_TYPES.OBJECT, JSON_SCHEMA_TYPES.NULL] }),
    }),
  }),
});

/** Configuration options for `buildL0OpenApiDocument`. */
export interface L0OpenApiOptions {
  readonly title?: string;
  readonly version?: string;
  readonly serverUrl?: string;
}

/** Deterministic OpenAPI 3.1.0 specification structure for L0 interoperability. */
export interface L0OpenApiDocument {
  readonly openapi: '3.1.0';
  readonly info: { readonly title: string; readonly version: string };
  readonly servers: ReadonlyArray<{ readonly url: string }>;
  readonly paths: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly components: { readonly schemas: Readonly<Record<string, unknown>> };
}

const opEntry = (
  operationId: string,
  okStatus: string,
  okDesc: string,
  okSchema: string,
  errStatus: string,
  errDesc: string,
) => {
  const jsonRef = ($ref: string) =>
    Object.freeze({ 'application/json': Object.freeze({ schema: Object.freeze({ $ref }) }) });
  return Object.freeze({
    operationId,
    responses: Object.freeze({
      [okStatus]: Object.freeze({ description: okDesc, content: jsonRef(`#/components/schemas/${okSchema}`) }),
      [errStatus]: Object.freeze({ description: errDesc, content: jsonRef('#/components/schemas/ContractError') }),
    }),
  });
};

/** Builds a deterministic OpenAPI 3.1.0 specification for L0 client-middleware-backend contracts. */
export const buildL0OpenApiDocument = (options: L0OpenApiOptions = {}): L0OpenApiDocument => {
  const title = options.title ?? 'OpenClient L0 Generic Media Contract API';
  const version = options.version ?? L0_CONTRACT_VERSION;
  const serverUrl = options.serverUrl ?? 'https://api.example.invalid';

  return Object.freeze({
    openapi: '3.1.0',
    info: Object.freeze({ title, version }),
    servers: Object.freeze([Object.freeze({ url: serverUrl })]),
    paths: Object.freeze({
      '/v1/l0/capabilities': Object.freeze({
        get: opEntry('getL0Capabilities', '200', 'Provider L0 capability envelope', 'L0ResourceEnvelope', '500', 'Normalized contract error'),
      }),
      '/v1/l0/catalog': Object.freeze({
        get: opEntry('listL0Catalog', '200', 'Paginated L0 catalog envelope', 'L0ResourceEnvelope', '400', 'Invalid query parameters'),
      }),
      '/v1/l0/items/{id}': Object.freeze({
        get: opEntry('getL0Item', '200', 'Single L0 item envelope', 'L0ResourceEnvelope', '404', 'Item not found'),
      }),
      '/v1/l0/playback/{id}': Object.freeze({
        post: opEntry('resolveL0Playback', '200', 'Resolved playback source descriptor', 'PlaybackSourceDescriptor', '403', 'Playback unauthorized'),
      }),
    }),
    components: Object.freeze({
      schemas: Object.freeze({
        ContractError: L0_COMPONENT_SCHEMAS.ContractError,
        L0PaginationMeta: L0_COMPONENT_SCHEMAS.L0PaginationMeta,
        L0ResourceEnvelope: L0_COMPONENT_SCHEMAS.L0ResourceEnvelope,
        PlaybackSourceDescriptor: L0_COMPONENT_SCHEMAS.PlaybackSourceDescriptor,
      }),
    }),
  });
};
