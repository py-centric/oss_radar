import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import { evaluateRepoCompatibility } from './ecosystem';
import {
  computeContributorAndPrMetrics,
  computeMaintainerRiskProfile,
  resolveRepoGovernance,
} from './contributorMetrics';

test('torvalds/linux resolves active BDFL Linus Torvalds with accurate governance metrics', () => {
  const linux = CURATED_REPOSITORIES.find((r) => r.id === 'torvalds/linux');
  assert.ok(linux, 'torvalds/linux should be in curated repositories');
  assert.equal(linux.licenseSpdx, 'GPL-2.0');

  const gov = resolveRepoGovernance(linux);
  assert.equal(gov.model, 'bdfl');
  assert.ok(gov.bdfl);
  assert.equal(gov.bdfl.name, 'Linus Torvalds');
  assert.equal(gov.bdfl.status, 'active');
  assert.equal(gov.bdfl.sinceYear, 1991);

  const metrics = computeContributorAndPrMetrics(linux);
  assert.equal(metrics.weeklyPrSeries.length, 6);
  assert.ok(metrics.prsMergedPerWeek > 0);
  assert.ok(metrics.prsOpenedPerWeek >= metrics.prsMergedPerWeek);
  assert.ok(metrics.prMergeRatePct >= 60 && metrics.prMergeRatePct <= 100);
  assert.ok(metrics.medianTimeToMergeHours > 0);
  const tierSum = metrics.contributorTiers.reduce((sum, t) => sum + t.sharePct, 0);
  assert.equal(tierSum, 100);
});

test('single-maintainer bus-factor-1 repo scores significantly higher dependency risk than CNCF foundation repo', () => {
  const k8s = CURATED_REPOSITORIES.find((r) => r.id === 'kubernetes/kubernetes');
  const openpyxl = CURATED_REPOSITORIES.find((r) => r.id === 'bitbucket:openpyxl/openpyxl');
  assert.ok(k8s);
  assert.ok(openpyxl);

  const k8sMetrics = computeContributorAndPrMetrics(k8s);
  const openpyxlMetrics = computeContributorAndPrMetrics(openpyxl);

  assert.equal(k8sMetrics.riskLevel, 'low');
  assert.equal(openpyxlMetrics.riskLevel, 'high');
  assert.ok(openpyxlMetrics.riskScore >= k8sMetrics.riskScore + 40);
});

test('maintainer risk profile summarizes ecosystem bus factor, BDFL count, and governance breakdown', () => {
  const evaluated = CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
  }));

  const profile = computeMaintainerRiskProfile(evaluated);
  assert.equal(profile.items.length, evaluated.length);
  assert.equal(
    profile.summary.highRiskCount +
      profile.summary.moderateRiskCount +
      profile.summary.lowRiskCount,
    evaluated.length
  );
  assert.ok(profile.summary.activeBdflCount >= 5);
  assert.ok(profile.bdflRepos.some((r) => r.id === 'torvalds/linux' && r.bdflName === 'Linus Torvalds'));

  // Items are sorted descending by riskScore
  for (let i = 1; i < profile.items.length; i++) {
    assert.ok(profile.items[i - 1].riskScore >= profile.items[i].riskScore);
  }

  const breakdownTotal = profile.governanceBreakdown.reduce((sum, g) => sum + g.count, 0);
  assert.equal(breakdownTotal, evaluated.length);
});
