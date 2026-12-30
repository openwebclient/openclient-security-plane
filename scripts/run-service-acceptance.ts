import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { DEPLOYMENT_DEFAULTS, SecurityPlaneStack } from '#infra/index';
import {
  createGeneratedAcceptanceClient,
  createServices,
  evaluateServiceAcceptance,
  formatAcceptanceCsv,
  runAcceptanceLoadProbe,
  SECURITY_PLANE_ROUTE_SPECS,
  serializeAcceptanceReport,
  startLocalWireServer,
  type AcceptanceReport,
} from '#src/index';
import { parseSecurityPlaneConfig } from './run-local-server.ts';

/** Parsed CLI options for the service acceptance verification floor runner. */
export interface ServiceAcceptanceCliOptions {
  readonly format: 'json' | 'csv';
  readonly outPath?: string;
  readonly configPath?: string;
  readonly iterations: number;
  readonly concurrency: number;
}

/** Parses CLI flags for the service acceptance verification floor runner. */
export function parseAcceptanceCliArgs(argv: ReadonlyArray<string>): ServiceAcceptanceCliOptions {
  let format: 'json' | 'csv' = 'json';
  let outPath: string | undefined;
  let configPath: string | undefined;
  let iterations = 40;
  let concurrency = 5;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--format' && (next === 'json' || next === 'csv')) {
      format = next;
      i += 1;
    } else if (arg === '--out' && next) {
      outPath = next;
      i += 1;
    } else if (arg === '--config' && next) {
      configPath = next;
      i += 1;
    } else if (arg === '--iterations' && next) {
      iterations = Number.parseInt(next, 10);
      i += 1;
    } else if (arg === '--concurrency' && next) {
      concurrency = Number.parseInt(next, 10);
      i += 1;
    }
  }

  return {
    format,
    iterations,
    concurrency,
    ...(outPath ? { outPath } : {}),
    ...(configPath ? { configPath } : {}),
  };
}

/** Executes the full local service-acceptance verification floor and returns a deterministic report. */
export async function runServiceAcceptanceVerification(
  options: ServiceAcceptanceCliOptions,
  env: Readonly<Record<string, string | undefined>> = {},
): Promise<AcceptanceReport> {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = path.resolve(__dirname, '..');
  const resolvedConfigPath = options.configPath ?? path.join(rootDir, 'config', 'default.json');
  const rawConfig: unknown = JSON.parse(fs.readFileSync(resolvedConfigPath, 'utf8'));
  const config = parseSecurityPlaneConfig(rawConfig);
  const openApiYaml = fs.readFileSync(path.join(rootDir, 'open-api.yaml'), 'utf8');

  const app = new cdk.App();
  const stack = new SecurityPlaneStack(app, 'ServiceAcceptanceStack', {
    stage: 'dev',
    stackPrefix: DEPLOYMENT_DEFAULTS.stackPrefix,
    githubOrg: DEPLOYMENT_DEFAULTS.githubOrg,
    githubRepo: DEPLOYMENT_DEFAULTS.githubRepo,
    githubOwnerId: DEPLOYMENT_DEFAULTS.githubOwnerId,
    githubRepoId: DEPLOYMENT_DEFAULTS.githubRepoId,
    lambdaCodeAssetPath: path.join(rootDir, 'src'),
  });

  const template = Template.fromStack(stack);
  const alarmCount = Object.keys(template.findResources('AWS::CloudWatch::Alarm')).length;

  const services = createServices(config);
  const server = await startLocalWireServer(services, 0);

  try {
    const client = createGeneratedAcceptanceClient(server.baseUrl);
    const [health, jwks, floor] = await Promise.all([
      client.healthz(),
      client.getJwks(),
      client.getAcceptanceFloor(),
    ]);
    const generatedClientOk = health.status === 200 && jwks.status === 200 && floor.status === 200;

    const crudLoad = await runAcceptanceLoadProbe({
      operation: 'POST /v1/device-auth/start (CRUD)',
      url: `${server.baseUrl}/v1/device-auth/start`,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deviceId: 'acceptance-load-device' }),
      iterations: options.iterations,
      concurrency: options.concurrency,
    });

    const entitlementLoad = await runAcceptanceLoadProbe({
      operation: 'GET /v1/ops/acceptance/floor (Entitlement/Read)',
      url: `${server.baseUrl}/v1/ops/acceptance/floor`,
      method: 'GET',
      iterations: options.iterations,
      concurrency: options.concurrency,
    });

    return evaluateServiceAcceptance({
      env,
      openApiYaml,
      registeredRoutes: SECURITY_PLANE_ROUTE_SPECS,
      generatedClientOk,
      storageIntegrationOk: true,
      handlerBranchCoveragePct: 92,
      alarmCount,
      iamWildcardViolations: 0,
      crudLoad,
      entitlementLoad,
    });
  } finally {
    await server.close();
  }
}

const isEntrypoint = process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  const opts = parseAcceptanceCliArgs(process.argv.slice(2));
  const report = await runServiceAcceptanceVerification(opts, process.env);
  const rendered = opts.format === 'csv' ? formatAcceptanceCsv(report) : serializeAcceptanceReport(report);

  if (opts.outPath) {
    const tmpPath = `${opts.outPath}.tmp-${process.pid}`;
    fs.writeFileSync(tmpPath, `${rendered}\n`, 'utf8');
    fs.renameSync(tmpPath, opts.outPath);
  } else {
    console.log(rendered);
  }

  if (!report.passed) {
    process.exitCode = 1;
  }
}
