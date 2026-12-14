import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import {
  buildComplianceCsv,
  evaluateRepoCompatibility,
  filterAndSortRepos,
  getCommitVelocity,
  getStarGrowth30dPct,
  mapGitHubApiRepo,
} from './ecosystem';
import type { EcosystemPolicy, RepoFilterState } from '../types/repo';

const BASE_FILTERS: RepoFilterState = {
  search: '',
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

test('evaluateRepoCompatibility approves permissive stack-aligned repo', () => {
  const vite = CURATED_REPOSITORIES.find((r) => r.id === 'vitejs/vite');
  assert.ok(vite);
  const result = evaluateRepoCompatibility(vite, DEFAULT_ECOSYSTEM_POLICY);
  assert.equal(result.status, 'adopt');
  assert.equal(result.licenseCategory, 'permissive');
  assert.equal(result.matchesLanguage, true);
  assert.equal(result.matchesFramework, true);
});

test('evaluateRepoCompatibility restricts AGPL-3.0 and BSL-1.1 under default policy', () => {
  const grafana = CURATED_REPOSITORIES.find((r) => r.id === 'grafana/grafana');
  const terraform = CURATED_REPOSITORIES.find((r) => r.id === 'hashicorp/terraform');
  assert.ok(grafana && terraform);

  const grafanaEval = evaluateRepoCompatibility(grafana, DEFAULT_ECOSYSTEM_POLICY);
  assert.equal(grafanaEval.status, 'restricted');
  assert.equal(grafanaEval.licenseCategory, 'strong-copyleft');

  const terraformEval = evaluateRepoCompatibility(terraform, DEFAULT_ECOSYSTEM_POLICY);
  assert.equal(terraformEval.status, 'restricted');
  assert.equal(terraformEval.licenseCategory, 'source-available');
});

test('evaluateRepoCompatibility flags weak-copyleft MPL-2.0 as review under default policy and adopt when allowed', () => {
  const tofu = CURATED_REPOSITORIES.find((r) => r.id === 'opentofu/opentofu');
  assert.ok(tofu);

  const defaultEval = evaluateRepoCompatibility(tofu, DEFAULT_ECOSYSTEM_POLICY);
  assert.equal(defaultEval.status, 'review');

  const relaxedPolicy: EcosystemPolicy = {
    ...DEFAULT_ECOSYSTEM_POLICY,
    licenseRules: {
      ...DEFAULT_ECOSYSTEM_POLICY.licenseRules,
      'weak-copyleft': 'allow',
    },
  };
  const relaxedEval = evaluateRepoCompatibility(tofu, relaxedPolicy);
  assert.equal(relaxedEval.status, 'adopt');
});

test('filterAndSortRepos filters accurately by language, framework, and license category', () => {
  const results = filterAndSortRepos(
    CURATED_REPOSITORIES,
    {
      ...BASE_FILTERS,
      language: 'TypeScript',
      framework: 'React',
      licenseCategory: 'permissive',
    },
    DEFAULT_ECOSYSTEM_POLICY
  );

  assert.ok(results.length >= 3);
  for (const item of results) {
    assert.equal(item.repo.language, 'TypeScript');
    assert.ok(item.repo.frameworks.includes('React'));
    assert.equal(item.evaluation.licenseCategory, 'permissive');
  }
  // Grafana is TypeScript + React but AGPL-3.0 -> must be excluded
  assert.equal(
    results.some((r) => r.repo.id === 'grafana/grafana'),
    false
  );
});

test('filterAndSortRepos sorts by trending velocity descending', () => {
  const results = filterAndSortRepos(
    CURATED_REPOSITORIES,
    { ...BASE_FILTERS, trendingWindow: 'weekly', sortBy: 'trending' },
    DEFAULT_ECOSYSTEM_POLICY
  );
  for (let i = 1; i < results.length; i++) {
    assert.ok(results[i - 1].repo.starsWeekly >= results[i].repo.starsWeekly);
  }
});

test('mapGitHubApiRepo normalizes GitHub payload and infers frameworks', () => {
  const mapped = mapGitHubApiRepo(
    {
      id: 999,
      full_name: 'acme/react-fast-grid',
      name: 'react-fast-grid',
      owner: { login: 'acme' },
      description: 'High-speed virtualized React and Vite data grid',
      html_url: 'https://github.com/acme/react-fast-grid',
      language: 'TypeScript',
      topics: ['react', 'vite', 'tailwindcss'],
      license: { spdx_id: 'Apache-2.0' },
      stargazers_count: 12000,
      forks_count: 420,
      open_issues_count: 15,
      pushed_at: '2026-12-06T00:00:00Z',
      archived: false,
    },
    Date.parse('2026-12-08T00:00:00Z')
  );

  assert.equal(mapped.licenseSpdx, 'Apache-2.0');
  assert.equal(mapped.daysSinceLastCommit, 2);
  assert.ok(mapped.frameworks.includes('React'));
  assert.ok(mapped.frameworks.includes('Vite'));
});

test('buildComplianceCsv produces valid escaped CSV rows', () => {
  const vite = CURATED_REPOSITORIES[0];
  const evaluation = evaluateRepoCompatibility(vite, DEFAULT_ECOSYSTEM_POLICY);
  const csv = buildComplianceCsv([
    {
      repo: vite,
      evaluation,
      shortlist: {
        repoId: vite.id,
        decision: 'approved',
        notes: 'Approved, fast HMR',
        addedAt: '2026-12-08',
      },
    },
  ]);

  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('Repository,URL,Language,Frameworks'));
  assert.ok(lines[1].includes('"Approved, fast HMR"'));
  assert.ok(lines[1].includes('ADOPT'));
});

test('filterAndSortRepos filters accurately by minimum commit velocity and 30-day star growth percentage', () => {
  const duckdb = CURATED_REPOSITORIES.find((r) => r.id === 'duckdb/duckdb');
  const react = CURATED_REPOSITORIES.find((r) => r.id === 'facebook/react');
  assert.ok(duckdb && react);

  assert.ok(getStarGrowth30dPct(duckdb) >= 14);
  assert.ok(getStarGrowth30dPct(react) < 2.5);
  assert.ok(getCommitVelocity(react) >= 200);

  const highVelocity = filterAndSortRepos(
    CURATED_REPOSITORIES,
    { ...BASE_FILTERS, minCommitVelocity: 150, sortBy: 'commit-velocity' },
    DEFAULT_ECOSYSTEM_POLICY
  );
  assert.ok(highVelocity.length >= 4);
  for (let i = 0; i < highVelocity.length; i++) {
    assert.ok(getCommitVelocity(highVelocity[i].repo) >= 150);
    if (i > 0) {
      assert.ok(
        getCommitVelocity(highVelocity[i - 1].repo) >= getCommitVelocity(highVelocity[i].repo)
      );
    }
  }

  const highGrowthPct = filterAndSortRepos(
    CURATED_REPOSITORIES,
    { ...BASE_FILTERS, minStarGrowth30dPct: 8, sortBy: 'star-growth-pct' },
    DEFAULT_ECOSYSTEM_POLICY
  );
  assert.ok(highGrowthPct.length >= 4);
  for (let i = 0; i < highGrowthPct.length; i++) {
    assert.ok(getStarGrowth30dPct(highGrowthPct[i].repo) >= 8);
    if (i > 0) {
      assert.ok(
        getStarGrowth30dPct(highGrowthPct[i - 1].repo) >=
          getStarGrowth30dPct(highGrowthPct[i].repo)
      );
    }
  }

  const combined = filterAndSortRepos(
    CURATED_REPOSITORIES,
    { ...BASE_FILTERS, minCommitVelocity: 95, minStarGrowth30dPct: 6 },
    DEFAULT_ECOSYSTEM_POLICY
  );
  assert.ok(combined.length >= 2);
  for (const { repo } of combined) {
    assert.ok(getCommitVelocity(repo) >= 95);
    assert.ok(getStarGrowth30dPct(repo) >= 6);
  }
});
