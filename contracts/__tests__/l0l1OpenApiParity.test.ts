import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  ADMIN_INGEST_CAPABILITY,
  buildL0OpenApiDocument,
  L0_COMPONENT_SCHEMAS,
  L0_CONTRACT_VERSION,
  L1_ADMIN_INGEST_SCHEMAS,
} from '#contracts/index';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

interface ParsedYamlSchema {
  readonly required: string[];
  readonly properties: string[];
}

function parseInlineArray(raw: string): string[] {
  return raw
    .replace(/^\[/, '')
    .replace(/\]$/, '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function extractYamlComponentSchemas(yamlText: string): Map<string, ParsedYamlSchema> {
  const schemas = new Map<string, ParsedYamlSchema>();
  const lines = yamlText.split('\n');
  let inSchemas = false;
  let currentName: string | null = null;
  let currentRequired: string[] = [];
  let currentProperties: string[] = [];
  let inProperties = false;

  const flush = (): void => {
    if (currentName) {
      schemas.set(currentName, {
        required: currentRequired,
        properties: currentProperties,
      });
    }
    currentName = null;
    currentRequired = [];
    currentProperties = [];
    inProperties = false;
  };

  for (const line of lines) {
    if (/^  schemas:\s*$/.test(line)) {
      inSchemas = true;
      continue;
    }
    if (inSchemas && /^(?:  [a-zA-Z]|paths:)/.test(line)) {
      flush();
      inSchemas = false;
      continue;
    }
    if (!inSchemas) continue;

    const schemaMatch = /^    ([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (schemaMatch?.[1]) {
      flush();
      currentName = schemaMatch[1];
      continue;
    }

    if (!currentName) continue;

    const reqMatch = /^      required:\s*\[([^\]]*)\]\s*$/.exec(line);
    if (reqMatch?.[1] !== undefined) {
      currentRequired = parseInlineArray(reqMatch[1]);
      inProperties = false;
      continue;
    }

    if (/^      properties:\s*$/.test(line)) {
      inProperties = true;
      continue;
    }

    if (inProperties) {
      if (/^      \S/.test(line)) {
        inProperties = false;
        continue;
      }
      const propMatch = /^        ([A-Za-z0-9_-]+):\s*/.exec(line);
      if (propMatch?.[1]) {
        currentProperties.push(propMatch[1]);
      }
    }
  }

  flush();
  return schemas;
}

function extractAllSchemaRefs(yamlText: string): string[] {
  const refs: string[] = [];
  const pattern = /\$ref:\s*'#\/components\/schemas\/([A-Za-z0-9_-]+)'/g;
  for (const match of yamlText.matchAll(pattern)) {
    if (match[1]) refs.push(match[1]);
  }
  return refs;
}

describe('L0/L1 Backend-Contract OpenAPI Schema Parity (#68)', () => {
  it('declares every L0 and L1 AdminIngestStorage schema in ott-open-api.yaml with exact required and property parity', () => {
    const ottYaml = fs.readFileSync(path.join(ROOT, 'ott-open-api.yaml'), 'utf8');
    const parsedSchemas = extractYamlComponentSchemas(ottYaml);

    const expectedSchemas: Record<
      string,
      { readonly required?: readonly string[]; readonly properties: Readonly<Record<string, unknown>> }
    > = {
      ...L0_COMPONENT_SCHEMAS,
      ...L1_ADMIN_INGEST_SCHEMAS,
    };

    for (const [name, expected] of Object.entries(expectedSchemas)) {
      const actual = parsedSchemas.get(name);
      assert.ok(actual, `Missing component schema '${name}' in ott-open-api.yaml`);

      const expectedReq = [...(expected.required ?? [])].sort();
      const actualReq = [...actual.required].sort();
      assert.deepEqual(
        actualReq,
        expectedReq,
        `Required fields mismatch for '${name}' in ott-open-api.yaml`,
      );

      const expectedProps = Object.keys(expected.properties).sort();
      const actualProps = [...actual.properties].sort();
      assert.deepEqual(
        actualProps,
        expectedProps,
        `Property keys mismatch for '${name}' in ott-open-api.yaml`,
      );
    }
  });

  it('resolves every $ref in ott-open-api.yaml to a defined component schema', () => {
    const ottYaml = fs.readFileSync(path.join(ROOT, 'ott-open-api.yaml'), 'utf8');
    const parsedSchemas = extractYamlComponentSchemas(ottYaml);
    const refs = extractAllSchemaRefs(ottYaml);

    assert.ok(refs.length >= 4, 'Expected ott-open-api.yaml to reference L0/L1 component schemas');
    for (const refName of refs) {
      assert.ok(parsedSchemas.has(refName), `Dangling $ref '#/components/schemas/${refName}' in ott-open-api.yaml`);
    }
  });

  it('builds deterministic L0 OpenAPI 3.1.0 specification matching @openwebclient/backend-contract L0', () => {
    const docA = buildL0OpenApiDocument({ serverUrl: 'https://api.dev.openclient.local' });
    const docB = buildL0OpenApiDocument({ serverUrl: 'https://api.dev.openclient.local' });

    assert.equal(docA.openapi, '3.1.0');
    assert.equal(docA.info.version, L0_CONTRACT_VERSION);
    assert.equal(ADMIN_INGEST_CAPABILITY, 'adminIngest');
    assert.equal(JSON.stringify(docA), JSON.stringify(docB));
    assert.ok('/v1/l0/capabilities' in docA.paths);
    assert.ok('/v1/l0/catalog' in docA.paths);
    assert.ok('/v1/l0/items/{id}' in docA.paths);
    assert.ok('/v1/l0/playback/{id}' in docA.paths);
  });
});
