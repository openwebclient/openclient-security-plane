import { ContractValidationError } from '../errors/index.ts';
import { INGEST_SCHEMAS } from '../schemas/index.ts';
import {
  INGEST_SCHEMA_VERSION,
  type IngestContractName,
  type IngestError,
  type JsonSchemaDefinition,
  type MediaAsset,
  type PackagingProfile,
  type ProbeResult,
  type PublishedManifest,
  type TranscodeJob,
} from '../types/index.ts';
import { isPlainRecord, validateAgainstSchema } from './jsonSchemaValidator.ts';
import { isSchemaVersionCompatible, parseSchemaVersion } from './schemaVersion.ts';

/** Mapping from canonical contract name to its TypeScript interface. */
export interface IngestContractMap {
  readonly MediaAsset: MediaAsset;
  readonly ProbeResult: ProbeResult;
  readonly TranscodeJob: TranscodeJob;
  readonly PackagingProfile: PackagingProfile;
  readonly PublishedManifest: PublishedManifest;
  readonly IngestError: IngestError;
}

/** Registered schema entry stored in SchemaRegistry. */
export interface SchemaRegistryEntry {
  readonly contractName: IngestContractName;
  readonly schemaVersion: string;
  readonly schema: JsonSchemaDefinition;
}

/** Optional pipeline hop metadata attached to validation errors. */
export interface ValidateHopOptions {
  readonly hop?: string;
}

export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ContractValidationError };

const isTypedContract = <K extends IngestContractName>(
  _name: K,
  value: unknown,
  schema: JsonSchemaDefinition,
): value is IngestContractMap[K] => validateAgainstSchema(value, schema).length === 0;

/**
 * Versioned registry for ingestion data contracts and runtime hop validation.
 */
export class SchemaRegistry {
  private readonly entries = new Map<string, SchemaRegistryEntry>();

  register(schema: JsonSchemaDefinition, schemaVersion: string = INGEST_SCHEMA_VERSION): void {
    if (!parseSchemaVersion(schemaVersion)) {
      throw new ContractValidationError({
        code: 'UNSUPPORTED_SCHEMA_VERSION',
        contractName: schema.title,
        schemaVersion,
        message: `Invalid semantic schemaVersion '${schemaVersion}' for contract '${schema.title}'`,
      });
    }
    this.entries.set(schema.title, {
      contractName: schema.title,
      schemaVersion,
      schema,
    });
  }

  hasSchema(contractName: string): boolean {
    return this.entries.has(contractName);
  }

  getSchema(contractName: string): SchemaRegistryEntry {
    const entry = this.entries.get(contractName);
    if (!entry) {
      throw new ContractValidationError({
        code: 'UNKNOWN_CONTRACT',
        contractName,
        message: `Contract '${contractName}' is not registered in SchemaRegistry`,
      });
    }
    return entry;
  }

  listSchemas(): readonly SchemaRegistryEntry[] {
    return [...this.entries.values()].sort((a, b) => a.contractName.localeCompare(b.contractName));
  }

  validate<K extends IngestContractName>(
    contractName: K,
    input: unknown,
    options?: ValidateHopOptions,
  ): ValidationResult<IngestContractMap[K]> {
    const entry = this.entries.get(contractName);
    if (!entry) {
      return {
        ok: false,
        error: new ContractValidationError({
          code: 'UNKNOWN_CONTRACT',
          contractName,
          ...(options?.hop ? { hop: options.hop } : {}),
          message: `Unknown ingestion contract '${contractName}'`,
        }),
      };
    }

    if (!isPlainRecord(input)) {
      return {
        ok: false,
        error: new ContractValidationError({
          code: 'INVALID_CONTRACT_INPUT',
          contractName,
          ...(options?.hop ? { hop: options.hop } : {}),
          issues: [{ path: '$', keyword: 'type', message: 'Expected a non-null plain object' }],
          message: `Invalid input for '${contractName}': expected a non-null plain object`,
        }),
      };
    }

    const rawVersion = input['schemaVersion'];
    if (typeof rawVersion !== 'string' || rawVersion.trim().length === 0) {
      return {
        ok: false,
        error: new ContractValidationError({
          code: 'MISSING_SCHEMA_VERSION',
          contractName,
          ...(options?.hop ? { hop: options.hop } : {}),
          issues: [
            {
              path: 'schemaVersion',
              keyword: 'required',
              message: 'Missing required semantic schemaVersion',
            },
          ],
          message: `Contract '${contractName}' is missing required 'schemaVersion'`,
        }),
      };
    }

    if (!isSchemaVersionCompatible(rawVersion, entry.schemaVersion)) {
      return {
        ok: false,
        error: new ContractValidationError({
          code: 'UNSUPPORTED_SCHEMA_VERSION',
          contractName,
          schemaVersion: rawVersion,
          ...(options?.hop ? { hop: options.hop } : {}),
          issues: [
            {
              path: 'schemaVersion',
              keyword: 'version',
              message: `Incompatible schemaVersion '${rawVersion}'; expected major version compatible with '${entry.schemaVersion}'`,
            },
          ],
          message: `Incompatible schemaVersion '${rawVersion}' for '${contractName}' (expected '${entry.schemaVersion}')`,
        }),
      };
    }

    const issues = validateAgainstSchema(input, entry.schema);
    if (issues.length > 0 || !isTypedContract(contractName, input, entry.schema)) {
      return {
        ok: false,
        error: new ContractValidationError({
          code: 'SCHEMA_VALIDATION_FAILED',
          contractName,
          schemaVersion: rawVersion,
          ...(options?.hop ? { hop: options.hop } : {}),
          issues,
          message: `Schema validation failed for '${contractName}' (${issues.length} issue(s))`,
        }),
      };
    }

    return { ok: true, value: input };
  }

  assertValid<K extends IngestContractName>(
    contractName: K,
    input: unknown,
    options?: ValidateHopOptions,
  ): IngestContractMap[K] {
    const result = this.validate(contractName, input, options);
    if (!result.ok) {
      throw result.error;
    }
    return result.value;
  }
}

/**
 * Creates a SchemaRegistry pre-populated with all canonical ingestion contracts.
 */
export const createDefaultSchemaRegistry = (): SchemaRegistry => {
  const registry = new SchemaRegistry();
  for (const schema of Object.values(INGEST_SCHEMAS)) {
    registry.register(schema, INGEST_SCHEMA_VERSION);
  }
  return registry;
};
