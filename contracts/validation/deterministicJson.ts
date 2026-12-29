import { ContractValidationError } from '../errors/index.ts';
import type { IngestContractName } from '../types/index.ts';
import { isPlainRecord } from './jsonSchemaValidator.ts';
import type { IngestContractMap, SchemaRegistry, ValidateHopOptions } from './SchemaRegistry.ts';

/**
 * Recursively sorts object keys lexicographically and omits undefined properties
 * to guarantee deterministic JSON serialization across runtimes.
 */
export const canonicalizeJsonValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeJsonValue(item));
  }
  if (!isPlainRecord(value)) {
    return value;
  }

  const sorted: Record<string, unknown> = {};
  const keys = Object.keys(value).sort((a, b) => a.localeCompare(b));
  for (const key of keys) {
    const prop = value[key];
    if (prop !== undefined) {
      sorted[key] = canonicalizeJsonValue(prop);
    }
  }
  return sorted;
};

/**
 * Validates and deterministically serializes an ingestion contract to canonical JSON.
 */
export const serializeContract = <K extends IngestContractName>(
  registry: SchemaRegistry,
  contractName: K,
  input: IngestContractMap[K],
  options?: ValidateHopOptions,
): string => {
  const validated = registry.assertValid(contractName, input, options);
  return JSON.stringify(canonicalizeJsonValue(validated));
};

/**
 * Parses raw JSON and validates it against the registered ingestion contract schema.
 */
export const deserializeContract = <K extends IngestContractName>(
  registry: SchemaRegistry,
  contractName: K,
  rawJson: string,
  options?: ValidateHopOptions,
): IngestContractMap[K] => {
  if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    throw new ContractValidationError({
      code: 'MALFORMED_JSON',
      contractName,
      ...(options?.hop ? { hop: options.hop } : {}),
      issues: [{ path: '$', keyword: 'parse', message: 'Input JSON string must not be empty' }],
      message: `Cannot deserialize empty JSON input for '${contractName}'`,
    });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : 'Unknown JSON parse failure';
    throw new ContractValidationError({
      code: 'MALFORMED_JSON',
      contractName,
      ...(options?.hop ? { hop: options.hop } : {}),
      issues: [{ path: '$', keyword: 'parse', message: detail }],
      message: `Malformed JSON for '${contractName}': ${detail}`,
    });
  }

  return registry.assertValid(contractName, parsed, options);
};
