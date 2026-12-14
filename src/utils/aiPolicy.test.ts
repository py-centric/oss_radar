import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_POLICY_META,
  AI_POLICY_STATUSES,
  DEFAULT_AI_POLICY_RULES,
  DEFAULT_AI_POLICY_STATEMENT,
  getRepoAiPolicy,
} from '../data/aiPolicies';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import type { EcosystemPolicy, RepoFilterState } from '../types/repo';
import { evaluateRepoCompatibility, filterAndSortRepos } from './ecosystem';
import { parseAndValidatePolicyJson, serializePolicyToJson } from './policyJson';

const BASE_FILTERS: RepoFilterState = {
  search: '',
  language: 'all',
  framework: 'all',
  licenseSpdx: 'all',
  licenseCategory: 'all',
  aiPolicy: 'all',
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

test('all 5 AI policy statuses are represented in curated repositories and catalog metadata', () => {
  for (const status of AI_POLICY_STATUSES) {
    assert.ok(AI_POLICY_META[status]);
    const matching = CURATED_REPOSITORIES.filter(
      (repo) => getRepoAiPolicy(repo).status === status
    );
    assert.ok(matching.length >= 1, `Expected curated repos for AI policy status ${status}`);
  }
});

test('filterAndSortRepos filters accurately across all AI policy statuses', () => {
  for (const status of AI_POLICY_STATUSES) {
    const filtered = filterAndSortRepos(
      CURATED_REPOSITORIES,
      { ...BASE_FILTERS, aiPolicy: status },
      DEFAULT_ECOSYSTEM_POLICY
    );
    assert.ok(filtered.length >= 1);
    for (const item of filtered) {
      assert.equal(getRepoAiPolicy(item.repo).status, status);
    }
  }

  const humanOnlyIds = new Set(
    filterAndSortRepos(
      CURATED_REPOSITORIES,
      { ...BASE_FILTERS, aiPolicy: 'human-only' },
      DEFAULT_ECOSYSTEM_POLICY
    ).map((r) => r.repo.id)
  );
  assert.equal(humanOnlyIds.has('torvalds/linux'), true);
  assert.equal(humanOnlyIds.has('sqlite/sqlite'), true);
  assert.equal(humanOnlyIds.has('vitejs/vite'), false);
});

test('evaluateRepoCompatibility responds to AI policy allow, review, and block rules', () => {
  const vite = CURATED_REPOSITORIES.find((r) => r.id === 'vitejs/vite');
  assert.ok(vite);

  const allowEval = evaluateRepoCompatibility(vite, DEFAULT_ECOSYSTEM_POLICY);
  assert.equal(allowEval.aiPolicyStatus, 'disclosure-required');
  assert.equal(allowEval.aiPolicyRule, 'allow');
  assert.equal(allowEval.status, 'adopt');

  const reviewPolicy: EcosystemPolicy = {
    ...DEFAULT_ECOSYSTEM_POLICY,
    aiPolicyRules: {
      ...DEFAULT_AI_POLICY_RULES,
      'disclosure-required': 'review',
    },
  };
  const reviewEval = evaluateRepoCompatibility(vite, reviewPolicy);
  assert.equal(reviewEval.aiPolicyRule, 'review');
  assert.equal(reviewEval.status, 'review');

  const blockPolicy: EcosystemPolicy = {
    ...DEFAULT_ECOSYSTEM_POLICY,
    aiPolicyRules: {
      ...DEFAULT_AI_POLICY_RULES,
      'disclosure-required': 'block',
    },
  };
  const blockEval = evaluateRepoCompatibility(vite, blockPolicy);
  assert.equal(blockEval.aiPolicyRule, 'block');
  assert.equal(blockEval.status, 'restricted');
  assert.ok(blockEval.summary.includes('AI policy'));
});

test('policyJson preserves AI policy rules and statement while keeping v1 backward compatibility', () => {
  const customPolicy: EcosystemPolicy = {
    ...DEFAULT_ECOSYSTEM_POLICY,
    aiPolicyStatement: 'Custom AI governance statement for OSS Radar.',
    aiPolicyRules: {
      ...DEFAULT_AI_POLICY_RULES,
      'human-only': 'block',
    },
  };
  const serialized = serializePolicyToJson(customPolicy, '2026-12-14T00:00:00Z');
  const parsed = parseAndValidatePolicyJson(serialized);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(
      parsed.policy.aiPolicyStatement,
      'Custom AI governance statement for OSS Radar.'
    );
    assert.equal(parsed.policy.aiPolicyRules?.['human-only'], 'block');
  }

  const invalid = parseAndValidatePolicyJson(
    JSON.stringify({
      ...DEFAULT_ECOSYSTEM_POLICY,
      aiPolicyRules: {
        ...DEFAULT_AI_POLICY_RULES,
        'no-training': 'invalid-action',
      },
    })
  );
  assert.equal(invalid.ok, false);

  const { aiPolicyRules: _r, aiPolicyStatement: _s, ...legacyPolicy } =
    DEFAULT_ECOSYSTEM_POLICY;
  const legacyParsed = parseAndValidatePolicyJson(JSON.stringify(legacyPolicy));
  assert.equal(legacyParsed.ok, true);
  assert.ok(DEFAULT_AI_POLICY_STATEMENT.length > 20);
});
