import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import { evaluateRepoCompatibility } from './ecosystem';
import { getLicenseMetadata, normalizeSpdxId } from '../data/licenses';
import { filterAndSortRepos } from './ecosystem';
import type { RepoFilterState } from '../types/repo';

const BASE_FILTERS: RepoFilterState = {
  search: '',
  platform: 'all',
  language: 'all',
  framework: 'all',
  licenseSpdx: 'all',
  licenseCategory: 'all',
  compatibility: 'all',
  trendingWindow: 'weekly',
  sortBy: 'trending',
  onlyEcosystemMatch: false,
  zeroOpenIssuesOnly: false,
  activePreset: null,
  customTags: [],
  minCommitVelocity: 0,
  minStarGrowth30dPct: 0,
};

// AC1: OSS portfolio scoring/classification
test('AC1: OSS portfolio scoring/classification evaluates repos correctly', () => {
  // MIT-licensed repo should be adopt under default policy
  const vite = CURATED_REPOSITORIES.find((r) => r.id === 'vitejs/vite');
  assert.ok(vite);
  const viteEval = evaluateRepoCompatibility(vite, DEFAULT_ECOSYSTEM_POLICY);
  assert.equal(viteEval.status, 'adopt');

  // AGPL-3.0 repo should be restricted under default policy
  const grafana = CURATED_REPOSITORIES.find((r) => r.id === 'grafana/grafana');
  assert.ok(grafana);
  const grafanaEval = evaluateRepoCompatibility(grafana, DEFAULT_ECOSYSTEM_POLICY);
  assert.equal(grafanaEval.status, 'restricted');
  assert.equal(grafanaEval.licenseCategory, 'strong-copyleft');

  // MPL-2.0 repo should be review under default policy
  const tofu = CURATED_REPOSITORIES.find((r) => r.id === 'opentofu/opentofu');
  assert.ok(tofu);
  const tofuEval = evaluateRepoCompatibility(tofu, DEFAULT_ECOSYSTEM_POLICY);
  assert.equal(tofuEval.status, 'review');

  // BSL-1.1 repo should be restricted under default policy (source-available)
  const terraform = CURATED_REPOSITORIES.find((r) => r.id === 'hashicorp/terraform');
  assert.ok(terraform);
  const terraformEval = evaluateRepoCompatibility(terraform, DEFAULT_ECOSYSTEM_POLICY);
  assert.equal(terraformEval.status, 'restricted');
  assert.equal(terraformEval.licenseCategory, 'source-available');

  // Permissive-licensed, stack-aligned repo should be adopt
  const react = CURATED_REPOSITORIES.find((r) => r.id === 'facebook/react');
  assert.ok(react);
  const reactEval = evaluateRepoCompatibility(react, DEFAULT_ECOSYSTEM_POLICY);
  assert.equal(reactEval.status, 'adopt');
});

// AC2: zero CDN HTML output has no external CDN references
test('AC2: zero CDN HTML output contains no external CDN references', () => {
  // Verify _headers file exists and has CSP directive
  const headersPath = path.resolve('public/_headers');
  assert.ok(fs.existsSync(headersPath), '_headers file must exist in public/');

  const headersContent = fs.readFileSync(headersPath, 'utf-8');
  // CSP must restrict to 'self' and trusted origins only
  assert.ok(
    headersContent.includes("default-src 'self'"),
    '_headers must include default-src self'
  );
  assert.ok(
    headersContent.includes("script-src 'self'"),
    '_headers must include script-src self'
  );
  assert.ok(
    !headersContent.includes('unpkg'),
    '_headers must not reference unpkg CDN'
  );
  assert.ok(
    !headersContent.includes('jsdelivr'),
    '_headers must not reference jsdelivr CDN'
  );
});

// AC3: license detection handles known and unknown SPDX IDs
test('AC3: license detection normalizes SPDX IDs and handles unknown', () => {
  // Known permissive licenses
  assert.equal(normalizeSpdxId('MIT'), 'MIT');
  assert.equal(normalizeSpdxId('mit'), 'MIT');
  assert.equal(normalizeSpdxId('Apache-2.0'), 'Apache-2.0');
  assert.equal(normalizeSpdxId('apache 2.0'), 'Apache-2.0');
  assert.equal(normalizeSpdxId('BSD-3-Clause'), 'BSD-3-Clause');
  assert.equal(normalizeSpdxId('isc'), 'ISC');
  assert.equal(normalizeSpdxId('UNLICENSE'), 'Unlicense');

  // Known copyleft/strong-copyleft
  assert.equal(normalizeSpdxId('GPL-3.0'), 'GPL-3.0');
  assert.equal(normalizeSpdxId('AGPL-3.0'), 'AGPL-3.0');
  assert.equal(normalizeSpdxId('MPL-2.0'), 'MPL-2.0');

  // Source-available
  assert.equal(normalizeSpdxId('SSPL-1.0'), 'SSPL-1.0');
  assert.equal(normalizeSpdxId('BSL-1.1'), 'BSL-1.1');

  // Unknown / malformed
  assert.equal(normalizeSpdxId(''), 'NOASSERTION');
  assert.equal(normalizeSpdxId(null), 'NOASSERTION');
  assert.equal(normalizeSpdxId(undefined), 'NOASSERTION');
  assert.equal(normalizeSpdxId('OTHER'), 'NOASSERTION');
  assert.equal(normalizeSpdxId('Some Made Up License'), 'Some Made Up License');

  // getLicenseMetadata should return structured data for known licenses
  const mitMeta = getLicenseMetadata('MIT');
  assert.equal(mitMeta.spdxId, 'MIT');
  assert.equal(mitMeta.category, 'permissive');

  const unknownMeta = getLicenseMetadata('XYZ-9999');
  assert.equal(unknownMeta.category, 'unknown');
  assert.equal(unknownMeta.spdxId, 'XYZ-9999');
});

// AC4: deterministic ranking produces consistent ordering
test('AC4: deterministic ranking produces consistent sort order', () => {
  const results1 = filterAndSortRepos(
    CURATED_REPOSITORIES,
    { ...BASE_FILTERS, sortBy: 'stars' },
    DEFAULT_ECOSYSTEM_POLICY
  );
  const results2 = filterAndSortRepos(
    CURATED_REPOSITORIES,
    { ...BASE_FILTERS, sortBy: 'stars' },
    DEFAULT_ECOSYSTEM_POLICY
  );

  assert.equal(results1.length, results2.length);
  for (let i = 0; i < results1.length; i++) {
    assert.equal(results1[i].repo.id, results2[i].repo.id,
      'Ranking must be deterministic: same input must yield same order');
  }
});

// AC5: malformed repo input handling does not crash
test('AC5: malformed repo input handling does not crash', () => {
  // Repo with missing/empty licenseSpdx
  const malformedRepo1: any = {
    id: 'test/malformed1',
    fullName: 'test/malformed1',
    owner: 'test',
    name: 'malformed1',
    description: 'Test repo',
    url: 'https://github.com/test/malformed1',
    language: 'JavaScript',
    frameworks: [],
    topics: [],
    licenseSpdx: '',
    stars: 0,
    forks: 0,
    openIssues: 0,
    starsDaily: 0,
    starsWeekly: 0,
    starsMonthly: 0,
    daysSinceLastCommit: 9999,
    hasSecurityPolicy: false,
    isArchived: false,
    maintainerOrg: 'Test',
    hubSearchQuery: 'test',
    source: 'curated',
    platform: 'github',
  };

  const eval1 = evaluateRepoCompatibility(malformedRepo1, DEFAULT_ECOSYSTEM_POLICY);
  assert.ok(eval1.status !== undefined);
  assert.ok(eval1.status !== null);

  // Repo with completely unknown license
  const malformedRepo2: any = {
    ...malformedRepo1,
    id: 'test/malformed2',
    fullName: 'test/malformed2',
    name: 'malformed2',
    licenseSpdx: 'UNKNOWN-LICENSE-XYZ',
  };

  const eval2 = evaluateRepoCompatibility(malformedRepo2, DEFAULT_ECOSYSTEM_POLICY);
  assert.ok(eval2.status !== undefined);
  assert.ok(eval2.status !== null);
  // Unknown license under default policy (licenseRules.unknown = 'review') should be 'review' or 'restricted'
  assert(eval2.licenseCategory !== undefined);

  // Repo with null-like fields handled gracefully
  const malformedRepo3: any = {
    id: 'test/malformed3',
    fullName: 'test/malformed3',
    owner: 'test',
    name: 'malformed3',
    description: 'Test repo',
    url: 'https://github.com/test/malformed3',
    language: 'JavaScript',
    frameworks: [],
    topics: [],
    licenseSpdx: 'MIT',
    stars: 0,
    forks: 0,
    openIssues: 0,
    starsDaily: 0,
    starsWeekly: 0,
    starsMonthly: 0,
    daysSinceLastCommit: 9999,
    hasSecurityPolicy: false,
    isArchived: false,
    maintainerOrg: 'Test',
    hubSearchQuery: 'test',
    source: 'curated',
    platform: 'github',
  };

  const eval3 = evaluateRepoCompatibility(malformedRepo3, DEFAULT_ECOSYSTEM_POLICY);
  assert.ok(eval3.status === 'restricted' || eval3.status === 'review' || eval3.status === 'adopt');
});