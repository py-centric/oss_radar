import test from 'node:test';
import assert from 'node:assert/strict';
import { LICENSE_CATEGORY_LABELS } from '../data/licenses';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import type { RepoFilterState } from '../types/repo';
import { filterAndSortRepos } from './ecosystem';
import {
  applyPolicyHardeningPatch,
  describePolicyPatchChanges,
  normalizeAuditReportPayload,
} from './policyAudit';
import { BACKEND_FRAMEWORKS, FRONTEND_FRAMEWORKS, QUICK_FILTER_PRESETS } from './presets';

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

test('Production Ready Frontend preset returns only adoptable permissive high-star frontend repos', () => {
  const preset = QUICK_FILTER_PRESETS.find((p) => p.id === 'prod-frontend');
  assert.ok(preset);

  const results = filterAndSortRepos(
    CURATED_REPOSITORIES,
    preset.buildFilters(BASE_FILTERS),
    DEFAULT_ECOSYSTEM_POLICY
  );

  assert.ok(results.length >= 4);
  for (const { repo, evaluation } of results) {
    assert.equal(evaluation.status, 'adopt');
    assert.equal(evaluation.licenseCategory, 'permissive');
    assert.ok(repo.stars >= 50000);
    assert.equal(repo.hasSecurityPolicy, true);
    assert.ok(repo.frameworks.some((fw) => FRONTEND_FRAMEWORKS.has(fw)));
  }
});

test('Permissive Backend preset filters permissive backend/infra repos only', () => {
  const preset = QUICK_FILTER_PRESETS.find((p) => p.id === 'permissive-backend');
  assert.ok(preset);

  const results = filterAndSortRepos(
    CURATED_REPOSITORIES,
    preset.buildFilters(BASE_FILTERS),
    DEFAULT_ECOSYSTEM_POLICY
  );

  assert.ok(results.length >= 5);
  for (const { repo, evaluation } of results) {
    assert.equal(evaluation.licenseCategory, 'permissive');
    assert.ok(repo.frameworks.some((fw) => BACKEND_FRAMEWORKS.has(fw)));
  }
  // Source-available Redis and BSL Terraform must be excluded
  assert.equal(results.some((r) => r.repo.id === 'redis/redis'), false);
  assert.equal(results.some((r) => r.repo.id === 'hashicorp/terraform'), false);
});

test('Zero Open Issues preset returns only repositories with 0 open issues', () => {
  const preset = QUICK_FILTER_PRESETS.find((p) => p.id === 'zero-open-issues');
  assert.ok(preset);

  const results = filterAndSortRepos(
    CURATED_REPOSITORIES,
    preset.buildFilters(BASE_FILTERS),
    DEFAULT_ECOSYSTEM_POLICY
  );

  assert.ok(results.length >= 3);
  for (const { repo } of results) {
    assert.equal(repo.openIssues, 0);
  }
});

test('applyPolicyHardeningPatch safely applies valid hardening rules and ignores invalid fields', () => {
  const next = applyPolicyHardeningPatch(DEFAULT_ECOSYSTEM_POLICY, {
    licenseRules: {
      unknown: 'block',
      'weak-copyleft': 'block',
    },
    minStars: 12000,
    maxDaysSinceCommit: 14,
    requireSecurityPolicy: true,
  });

  assert.equal(next.licenseRules.unknown, 'block');
  assert.equal(next.licenseRules['weak-copyleft'], 'block');
  assert.equal(next.licenseRules.permissive, 'allow');
  assert.equal(next.minStars, 12000);
  assert.equal(next.maxDaysSinceCommit, 14);
  assert.equal(next.organizationName, DEFAULT_ECOSYSTEM_POLICY.organizationName);

  const changes = describePolicyPatchChanges(
    DEFAULT_ECOSYSTEM_POLICY,
    {
      licenseRules: { unknown: 'block' },
      minStars: 12000,
    },
    LICENSE_CATEGORY_LABELS
  );
  assert.equal(changes.length, 2);
  assert.ok(changes[0].includes('review → block'));
  assert.ok(changes[1].includes('5,000 → 12,000'));
});

test('normalizeAuditReportPayload sanitizes AI audit JSON into strict typed report', () => {
  const report = normalizeAuditReportPayload(
    {
      overallRiskLevel: 'elevated',
      hardeningScore: 68,
      executiveSummary: 'Unverified licenses remain in review rather than blocked.',
      licenseFindings: [
        {
          category: 'unknown',
          status: 'exposure',
          assessment: 'Unrecognized SPDX identifiers should be blocked for regulated environments.',
        },
        {
          category: 'not-a-real-category',
          status: 'exposure',
          assessment: 'Should be ignored',
        },
      ],
      recommendations: [
        {
          id: 'block-unknown',
          title: 'Block Unverified Licenses',
          priority: 'high',
          rationale: 'Prevents unvetted legal terms from entering production builds.',
          impactSummary: 'Moves unverified repos from Review to Restricted.',
          patch: {
            licenseRules: { unknown: 'block' },
            maxDaysSinceCommit: 14,
          },
        },
      ],
    },
    DEFAULT_ECOSYSTEM_POLICY,
    'gemini-4-hydrogen'
  );

  assert.ok(report);
  assert.equal(report.overallRiskLevel, 'elevated');
  assert.equal(report.hardeningScore, 68);
  assert.equal(report.licenseFindings.length, 1);
  assert.equal(report.licenseFindings[0].category, 'unknown');
  assert.equal(report.licenseFindings[0].currentAction, 'review');
  assert.equal(report.recommendations.length, 1);
  assert.equal(report.recommendations[0].patch.licenseRules?.unknown, 'block');
  assert.equal(report.recommendations[0].patch.maxDaysSinceCommit, 14);
});
