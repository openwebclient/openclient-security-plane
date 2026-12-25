import { defineGovernanceConfig } from '@build-once-spa/governance';

export default defineGovernanceConfig({
  presets: ['rfc-001', 'backend-service'],
  lint: {
    noFrameworks: true,
  },
  coverage: {
    minLines: 80,
    minBranches: 75,
    minFuncs: 80,
    includes: ['dist/src/**', 'dist/infra/**'],
    excludes: ['**/__tests__/**'],
  },
  rfcScore: {
    rfcRepo: 'bbcawodu/engineering-rfcs',
    rfcRef: 'v2.34',
    baseRef: 'origin/main',
    failUnder: 85,
    warnUnder: 95,
  },
  pr: {
    requireTicket: true,
    requireConventionalTitle: true,
  },
});
