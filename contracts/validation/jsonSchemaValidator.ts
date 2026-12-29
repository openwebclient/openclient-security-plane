import type { JsonSchemaDefinition, JsonSchemaProperty, ValidationIssue } from '../types/index.ts';

const ISO_DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const matchesType = (value: unknown, expected: JsonSchemaProperty['type']): boolean => {
  switch (expected) {
    case 'object':
      return isPlainRecord(value);
    case 'array':
      return Array.isArray(value);
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'null':
      return value === null;
  }
};

const validateString = (
  value: string,
  schema: JsonSchemaProperty,
  path: string,
  issues: ValidationIssue[],
): void => {
  if (schema.minLength !== undefined && value.length < schema.minLength) {
    issues.push({ path, keyword: 'minLength', message: `Expected length >= ${schema.minLength}` });
  }
  if (schema.maxLength !== undefined && value.length > schema.maxLength) {
    issues.push({ path, keyword: 'maxLength', message: `Expected length <= ${schema.maxLength}` });
  }

  if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value)) {
    issues.push({ path, keyword: 'pattern', message: `Value does not match pattern ${schema.pattern}` });
  }

  if (schema.format === 'date-time') {
    if (!ISO_DATE_TIME_PATTERN.test(value) || Number.isNaN(Date.parse(value))) {
      issues.push({ path, keyword: 'format', message: 'Expected valid ISO-8601 date-time string' });
    }
  }

  if (schema.format === 'uri') {
    try {
      const parsed = new URL(value);
      if (!parsed.protocol) {
        issues.push({ path, keyword: 'format', message: 'Expected valid URI with scheme' });
      }
    } catch {
      issues.push({ path, keyword: 'format', message: 'Expected valid URI' });
    }
  }
};

const validateNumber = (
  value: number,
  schema: JsonSchemaProperty,
  path: string,
  issues: ValidationIssue[],
): void => {
  if (schema.minimum !== undefined && value < schema.minimum) {
    issues.push({ path, keyword: 'minimum', message: `Expected value >= ${schema.minimum}` });
  }
  if (schema.maximum !== undefined && value > schema.maximum) {
    issues.push({ path, keyword: 'maximum', message: `Expected value <= ${schema.maximum}` });
  }
  if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) {
    issues.push({
      path,
      keyword: 'exclusiveMinimum',
      message: `Expected value > ${schema.exclusiveMinimum}`,
    });
  }
};

const validateProperty = (
  value: unknown,
  schema: JsonSchemaProperty,
  path: string,
  issues: ValidationIssue[],
): void => {
  if (!matchesType(value, schema.type)) {
    issues.push({ path, keyword: 'type', message: `Expected type ${schema.type}` });
    return;
  }

  if (schema.const !== undefined && value !== schema.const) {
    issues.push({ path, keyword: 'const', message: `Expected constant value ${String(schema.const)}` });
  }
  if (schema.enum !== undefined && !schema.enum.some((entry) => entry === value)) {
    issues.push({ path, keyword: 'enum', message: `Expected one of [${schema.enum.join(', ')}]` });
  }

  if (typeof value === 'string') {
    validateString(value, schema, path, issues);
  } else if (typeof value === 'number') {
    validateNumber(value, schema, path, issues);
  } else if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      issues.push({ path, keyword: 'minItems', message: `Expected at least ${schema.minItems} items` });
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      issues.push({ path, keyword: 'maxItems', message: `Expected at most ${schema.maxItems} items` });
    }
    if (schema.items) {
      for (let i = 0; i < value.length; i += 1) {
        validateProperty(value[i], schema.items, `${path}[${i}]`, issues);
      }
    }
  } else if (isPlainRecord(value)) {
    validateObjectFields(
      value,
      schema.required ?? [],
      schema.properties ?? {},
      schema.additionalProperties !== false,
      path,
      issues,
    );
  }
};

const validateObjectFields = (
  record: Record<string, unknown>,
  required: readonly string[],
  properties: Readonly<Record<string, JsonSchemaProperty>>,
  allowAdditional: boolean,
  basePath: string,
  issues: ValidationIssue[],
): void => {
  for (const key of required) {
    if (!(key in record) || record[key] === undefined) {
      issues.push({
        path: basePath ? `${basePath}.${key}` : key,
        keyword: 'required',
        message: `Missing required property '${key}'`,
      });
    }
  }

  for (const [key, fieldValue] of Object.entries(record)) {
    const fieldPath = basePath ? `${basePath}.${key}` : key;
    const propSchema = properties[key];

    if (!propSchema) {
      if (!allowAdditional) {
        issues.push({
          path: fieldPath,
          keyword: 'additionalProperties',
          message: `Unexpected property '${key}'`,
        });
      }
      continue;
    }

    if (fieldValue === undefined) {
      issues.push({ path: fieldPath, keyword: 'type', message: `Property '${key}' must not be undefined` });
      continue;
    }

    validateProperty(fieldValue, propSchema, fieldPath, issues);
  }
};

/**
 * Validates an unknown value against a Draft 2020-12 contract JsonSchemaDefinition.
 */
export const validateAgainstSchema = (
  value: unknown,
  schema: JsonSchemaDefinition,
): readonly ValidationIssue[] => {
  if (!isPlainRecord(value)) {
    return [{ path: '$', keyword: 'type', message: 'Expected a JSON object' }];
  }
  const issues: ValidationIssue[] = [];
  validateObjectFields(value, schema.required, schema.properties, schema.additionalProperties, '', issues);
  return issues;
};
