import { L0_CONTRACT_VERSION } from '../types/l0Contracts.ts';

/** Canonical L0 JSON Schema Draft 2020-12 component definitions matching `@openwebclient/backend-contract`. */
export const L0_COMPONENT_SCHEMAS = Object.freeze({
  L0PaginationMeta: Object.freeze({
    type: 'object',
    properties: Object.freeze({
      cursor: Object.freeze({ type: ['string', 'null'] }),
      nextCursor: Object.freeze({ type: ['string', 'null'] }),
      prevCursor: Object.freeze({ type: ['string', 'null'] }),
      limit: Object.freeze({ type: 'integer', minimum: 1 }),
      offset: Object.freeze({ type: 'integer', minimum: 0 }),
      totalCount: Object.freeze({ type: 'integer', minimum: 0 }),
      hasMore: Object.freeze({ type: 'boolean' }),
    }),
  }),
  L0ResourceEnvelope: Object.freeze({
    type: 'object',
    required: Object.freeze([
      'contractVersion',
      'providerId',
      'resourceType',
      'id',
      'title',
      'capabilities',
      'payload',
      'meta',
    ]),
    properties: Object.freeze({
      contractVersion: Object.freeze({ const: L0_CONTRACT_VERSION }),
      providerId: Object.freeze({ type: 'string', minLength: 1 }),
      resourceType: Object.freeze({ type: 'string', minLength: 1 }),
      id: Object.freeze({ type: 'string', minLength: 1 }),
      title: Object.freeze({ type: 'string' }),
      capabilities: Object.freeze({ type: 'object', additionalProperties: Object.freeze({ type: 'boolean' }) }),
      payload: Object.freeze({}),
      meta: Object.freeze({
        type: 'object',
        properties: Object.freeze({
          requestId: Object.freeze({ type: 'string' }),
          correlationId: Object.freeze({ type: 'string' }),
          timestamp: Object.freeze({ type: 'string' }),
          etag: Object.freeze({ type: 'string' }),
          cacheTtlSec: Object.freeze({ type: 'integer', minimum: 0 }),
          pagination: Object.freeze({ $ref: '#/components/schemas/L0PaginationMeta' }),
        }),
      }),
    }),
  }),
  ContractError: Object.freeze({
    type: 'object',
    required: Object.freeze(['code', 'status', 'retryable', 'providerId', 'correlationId', 'message']),
    properties: Object.freeze({
      code: Object.freeze({ type: 'string', minLength: 1 }),
      status: Object.freeze({ type: 'integer', minimum: 100, maximum: 599 }),
      retryable: Object.freeze({ type: 'boolean' }),
      providerId: Object.freeze({ type: 'string', minLength: 1 }),
      correlationId: Object.freeze({ type: 'string', minLength: 1 }),
      message: Object.freeze({ type: 'string' }),
    }),
  }),
  PlaybackSourceDescriptor: Object.freeze({
    type: 'object',
    required: Object.freeze([
      'url',
      'protocol',
      'container',
      'videoCodec',
      'audioCodec',
      'bitrateBps',
      'drmScheme',
      'subtitles',
      'trickplay',
    ]),
    properties: Object.freeze({
      url: Object.freeze({ type: 'string', minLength: 1 }),
      protocol: Object.freeze({ type: 'string', minLength: 1 }),
      container: Object.freeze({ type: 'string', minLength: 1 }),
      videoCodec: Object.freeze({ type: ['string', 'null'] }),
      audioCodec: Object.freeze({ type: ['string', 'null'] }),
      bitrateBps: Object.freeze({ type: ['integer', 'null'], minimum: 0 }),
      drmScheme: Object.freeze({ type: 'string', minLength: 1 }),
      subtitles: Object.freeze({ type: 'array', items: Object.freeze({ type: 'object' }) }),
      trickplay: Object.freeze({ type: ['object', 'null'] }),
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
