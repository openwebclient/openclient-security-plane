import { defineGovernanceConfig } from '@build-once-spa/governance/config';

export default defineGovernanceConfig({
  presets: ['rfc-001', 'backend-service'],
  lint: {
    forbiddenImports: ['react', 'vue'],
    structure: {
      granularImports: {
        mode: 'error',
        scope: 'all',
        allowNamespaceFor: ['aws-cdk-lib', 'aws-cdk-lib/*'],
        checkNoWildcardReexport: true,
        checkNoLocalWildcardReexport: true,
      },
    },
  },
  coverage: {
    minLines: 80,
    minBranches: 75,
    minFuncs: 80,
    includes: ['src/**', 'infra/**', 'scripts/**', 'contracts/**'],
    excludes: ['**/__tests__/**', '**/__fixtures__/**'],
    tests: [
      'src/*/__tests__/*.test.ts',
      'src/*/*/__tests__/*.test.ts',
      'infra/__tests__/*.test.ts',
      'infra/*/__tests__/*.test.ts',
      'scripts/__tests__/*.test.ts',
      'contracts/__tests__/*.test.ts',
      'contracts/*/__tests__/*.test.ts',
      'tests/*.test.ts',
    ],
  },
  rfcScore: {
    rfcRepo: 'bbcawodu/engineering-rfcs',
    rfcRef: 'v2.88',
    baseRef: 'origin/main',
    failUnder: 85,
    warnUnder: 95,
  },
  changesetPolicy: {
    conventionalTitle: { enabled: true },
    ticketPolicy: { required: true },
  },
  aiContext: {
    targets: [
      { kind: 'agents-md', path: 'AGENTS.md' },
      { kind: 'claude-md', path: 'CLAUDE.md' },
      { kind: 'gemini-md', path: 'GEMINI.md' },
    ],
    budgets: { alwaysLoadedBytes: 16384 },
    rfc: { ref: 'v2.88' },
    handoff: { path: '.ai/handoff.md', staleEnvDays: 30 },
  },
});
