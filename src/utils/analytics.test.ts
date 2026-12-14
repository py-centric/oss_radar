import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import { evaluateRepoCompatibility } from './ecosystem';
import {
  computeAggregateRisingTrend,
  computeCumulativeStarTimeline,
  computeEcosystemHealthScore,
  computeLanguageDistribution,
  computeLicenseDistribution,
  computeLicenseRiskBreakdown,
  computeRisingRepoTrends,
  computeStackDistribution,
  computeStarGrowthLeaders,
  computeTopFrameworks,
  computeVerdictDistribution,
  HEALTH_WEIGHT_PRESETS,
  scoreRepoHealth,
} from './analytics';
import {
  parseAndValidatePolicyJson,
  serializePolicyToJson,
} from './policyJson';

test('policy JSON export and import round-trips cleanly', () => {
  const json = serializePolicyToJson(DEFAULT_ECOSYSTEM_POLICY, '2026-12-08T12:00:00Z');
  const parsed = parseAndValidatePolicyJson(json);

  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.policy.organizationName, DEFAULT_ECOSYSTEM_POLICY.organizationName);
    assert.deepEqual(parsed.policy.preferredLanguages, DEFAULT_ECOSYSTEM_POLICY.preferredLanguages);
    assert.deepEqual(parsed.policy.licenseRules, DEFAULT_ECOSYSTEM_POLICY.licenseRules);
    assert.equal(parsed.policy.minStars, DEFAULT_ECOSYSTEM_POLICY.minStars);
  }
});

test('policy JSON import accepts bare policy object without wrapper envelope', () => {
  const bareJson = JSON.stringify({
    ...DEFAULT_ECOSYSTEM_POLICY,
    organizationName: 'Platform Security',
    minStars: 10000,
    licenseRules: {
      ...DEFAULT_ECOSYSTEM_POLICY.licenseRules,
      'weak-copyleft': 'allow',
    },
  });

  const parsed = parseAndValidatePolicyJson(bareJson);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.policy.organizationName, 'Platform Security');
    assert.equal(parsed.policy.minStars, 10000);
    assert.equal(parsed.policy.licenseRules['weak-copyleft'], 'allow');
  }
});

test('policy JSON import rejects malformed JSON and invalid license rules', () => {
  const badSyntax = parseAndValidatePolicyJson('{ invalid json');
  assert.equal(badSyntax.ok, false);

  const badRule = parseAndValidatePolicyJson(
    JSON.stringify({
      ...DEFAULT_ECOSYSTEM_POLICY,
      licenseRules: {
        ...DEFAULT_ECOSYSTEM_POLICY.licenseRules,
        'strong-copyleft': 'ignore',
      },
    })
  );
  assert.equal(badRule.ok, false);
  if (!badRule.ok) {
    assert.ok(badRule.error.includes('strong-copyleft'));
  }
});

test('analytics aggregations accurately sum license distribution, verdicts, frameworks, and star growth', () => {
  const evaluated = CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
  }));

  const licenseDist = computeLicenseDistribution(evaluated);
  const licenseSum = licenseDist.reduce((acc, item) => acc + item.count, 0);
  assert.equal(licenseSum, evaluated.length);
  assert.equal(licenseDist[0].category, 'permissive');

  const verdictDist = computeVerdictDistribution(evaluated);
  const verdictSum = verdictDist.reduce((acc, item) => acc + item.count, 0);
  assert.equal(verdictSum, evaluated.length);

  const topFrameworks = computeTopFrameworks(evaluated, 6);
  assert.equal(topFrameworks.length, 6);
  for (let i = 1; i < topFrameworks.length; i++) {
    assert.ok(topFrameworks[i - 1].total >= topFrameworks[i].total);
  }
  for (const fw of topFrameworks) {
    assert.equal(fw.adopt + fw.review + fw.restricted, fw.total);
  }

  const leaders = computeStarGrowthLeaders(evaluated, 'weekly', 8);
  assert.equal(leaders.length, 8);
  for (let i = 1; i < leaders.length; i++) {
    assert.ok(leaders[i - 1].growth >= leaders[i].growth);
  }
});

test('rising repository commit velocity and star growth trend computes 6-week series and aggregate accurately', () => {
  const evaluated = CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
  }));

  const rising = computeRisingRepoTrends(evaluated, 6);
  assert.equal(rising.length, 6);

  for (let i = 1; i < rising.length; i++) {
    assert.ok(rising[i - 1].momentumScore >= rising[i].momentumScore);
  }

  for (const item of rising) {
    assert.equal(item.series.length, 6);
    assert.equal(item.series[5].starsGained, item.starsWeekly);
    assert.ok(item.weeklyCommits > 0);
    assert.ok(Number.isFinite(item.starAccelerationPct));
    for (const pt of item.series) {
      assert.ok(pt.commits > 0);
      assert.ok(pt.starsGained > 0);
    }
  }

  const aggregate = computeAggregateRisingTrend(rising);
  assert.equal(aggregate.length, 6);
  const expectedThisWeekStars = rising.reduce((sum, r) => sum + r.starsWeekly, 0);
  const expectedThisWeekCommits = rising.reduce((sum, r) => sum + r.weeklyCommits, 0);
  assert.equal(aggregate[5].starsGained, expectedThisWeekStars);
  assert.equal(aggregate[5].commits, expectedThisWeekCommits);
});

test('license risk breakdown computes permissive vs copyleft ratio and responds to policy exposure', () => {
  const evaluatedDefault = CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
  }));

  const summary = computeLicenseRiskBreakdown(evaluatedDefault);
  assert.equal(summary.total, CURATED_REPOSITORIES.length);
  assert.equal(summary.permissiveCount, 24);
  assert.equal(summary.weakCopyleftCount, 1);
  assert.equal(summary.strongCopyleftCount, 5);
  assert.equal(summary.copyleftCount, 6);
  assert.equal(summary.sourceAvailableCount, 3);
  assert.equal(summary.ratioLabel, '4:1');
  assert.equal(summary.permissiveShareOfOsiPct, 80);
  assert.equal(summary.copyleftShareOfOsiPct, 20);
  assert.equal(summary.exposedStrongCopyleftCount, 0);
  assert.equal(summary.riskLevel, 'moderate');

  // Permitting strong-copyleft in policy escalates risk posture immediately
  const permissivePolicy = {
    ...DEFAULT_ECOSYSTEM_POLICY,
    licenseRules: {
      ...DEFAULT_ECOSYSTEM_POLICY.licenseRules,
      'strong-copyleft': 'allow' as const,
    },
  };
  const evaluatedRelaxed = CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, permissivePolicy),
  }));
  const relaxedSummary = computeLicenseRiskBreakdown(evaluatedRelaxed);
  assert.equal(relaxedSummary.exposedStrongCopyleftCount, 5);
  assert.equal(relaxedSummary.riskLevel, 'elevated');

  // All-permissive subset reports low risk and "All permissive" ratio label
  const onlyPermissive = evaluatedDefault.filter(
    (item) => item.evaluation.licenseCategory === 'permissive'
  );
  const lowRiskSummary = computeLicenseRiskBreakdown(onlyPermissive);
  assert.equal(lowRiskSummary.copyleftCount, 0);
  assert.equal(lowRiskSummary.ratioLabel, 'All permissive');
  assert.equal(lowRiskSummary.riskLevel, 'low');

  // Empty catalog edge case
  const emptySummary = computeLicenseRiskBreakdown([]);
  assert.equal(emptySummary.total, 0);
  assert.equal(emptySummary.ratioLabel, '0:0');
  assert.equal(emptySummary.riskLevel, 'low');
});

test('ecosystem health score combines commit velocity, license permissiveness, and open issue ratios', () => {
  const evaluated = CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
  }));

  const balanced = computeEcosystemHealthScore(evaluated, HEALTH_WEIGHT_PRESETS.balanced.weights);
  assert.equal(balanced.repoCount, CURATED_REPOSITORIES.length);
  assert.ok(balanced.overallScore >= 0 && balanced.overallScore <= 100);
  assert.equal(balanced.pillars.length, 3);
  assert.equal(
    balanced.pillars.reduce((sum, p) => sum + p.weightPct, 0),
    100
  );
  assert.equal(balanced.topHealthyRepos.length, 3);
  assert.equal(balanced.attentionRepos.length, 3);
  assert.ok(balanced.topHealthyRepos[0].healthScore >= balanced.attentionRepos[0].healthScore);

  // Weighting presets recalculate overall score accurately from the same pillar scores
  const compliance = computeEcosystemHealthScore(
    evaluated,
    HEALTH_WEIGHT_PRESETS.compliance.weights
  );
  const expectedComplianceOverall = Math.round(
    (compliance.pillars[0].score * 20 +
      compliance.pillars[1].score * 60 +
      compliance.pillars[2].score * 20) /
      100
  );
  assert.equal(compliance.overallScore, expectedComplianceOverall);

  // Sensitivity check: permissive low-issue active repo scores significantly higher than copyleft high-issue archived repo
  const healthyRepo = {
    ...CURATED_REPOSITORIES[0],
    id: 'test/healthy',
    licenseSpdx: 'MIT',
    stars: 20000,
    forks: 2500,
    starsWeekly: 900,
    openIssues: 12,
    daysSinceLastCommit: 1,
    isArchived: false,
  };
  const riskyRepo = {
    ...CURATED_REPOSITORIES[0],
    id: 'test/risky',
    licenseSpdx: 'AGPL-3.0',
    stars: 2000,
    forks: 120,
    starsWeekly: 20,
    openIssues: 350,
    daysSinceLastCommit: 90,
    isArchived: true,
  };

  const healthySnap = scoreRepoHealth({
    repo: healthyRepo,
    evaluation: evaluateRepoCompatibility(healthyRepo, DEFAULT_ECOSYSTEM_POLICY),
  });
  const riskySnap = scoreRepoHealth({
    repo: riskyRepo,
    evaluation: evaluateRepoCompatibility(riskyRepo, DEFAULT_ECOSYSTEM_POLICY),
  });

  assert.ok(healthySnap.commitVelocityScore > riskySnap.commitVelocityScore);
  assert.equal(riskySnap.commitVelocityScore, 0);
  assert.equal(healthySnap.licensePermissivenessScore, 100);
  assert.equal(riskySnap.licensePermissivenessScore, 20);
  assert.ok(healthySnap.openIssueRatioScore > riskySnap.openIssueRatioScore);
  assert.ok(healthySnap.healthScore > riskySnap.healthScore + 40);

  // Empty catalog returns safe zeroes
  const emptyHealth = computeEcosystemHealthScore([]);
  assert.equal(emptyHealth.overallScore, 0);
  assert.equal(emptyHealth.repoCount, 0);
  assert.equal(emptyHealth.topHealthyRepos.length, 0);
});

test('cumulative star timeline generates 12 monotonic monthly points anchored to current star totals', () => {
  const evaluated = CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
  }));

  const refDate = new Date('2026-12-11T00:00:00Z');
  const topStars = computeCumulativeStarTimeline(evaluated, 6, 'top-stars', refDate);
  assert.equal(topStars.series.length, 6);
  assert.equal(topStars.points.length, 12);
  assert.equal(topStars.points[11].month, "Dec '26");
  assert.ok(topStars.totalAnnualStarsAdded > 0);

  for (const s of topStars.series) {
    assert.equal(topStars.points[11][s.id], s.currentStars);
    for (let m = 1; m < 12; m++) {
      assert.ok(
        Number(topStars.points[m][s.id]) >= Number(topStars.points[m - 1][s.id]),
        `Expected monotonic star growth for ${s.fullName} at month ${m}`
      );
    }
  }

  const fastest = computeCumulativeStarTimeline(evaluated, 6, 'fastest-growing', refDate);
  assert.equal(fastest.series.length, 6);
  assert.equal(fastest.series[0].id, 'ollama/ollama');
});

test('language and stack distribution accurately summarize catalog languages, stars, and deduplicated stack layers', () => {
  const evaluated = CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
  }));

  const langDist = computeLanguageDistribution(evaluated);
  assert.equal(langDist.totalRepos, evaluated.length);
  assert.ok(langDist.uniqueLanguages >= 8);
  assert.ok(langDist.topLanguage !== null);
  assert.equal(
    langDist.items.reduce((sum, item) => sum + item.count, 0),
    evaluated.length
  );
  assert.equal(
    langDist.items.reduce((sum, item) => sum + item.totalStars, 0),
    langDist.totalStars
  );
  for (const item of langDist.items) {
    assert.equal(item.adopt + item.review + item.restricted, item.count);
    assert.ok(item.topRepos.length >= 1 && item.topRepos.length <= 3);
  }

  const stackDist = computeStackDistribution(evaluated);
  assert.equal(stackDist.totalRepos, evaluated.length);
  assert.ok(stackDist.uniqueFrameworks >= 10);
  assert.ok(stackDist.layers.length >= 5);
  for (const layer of stackDist.layers) {
    assert.equal(layer.adopt + layer.review + layer.restricted, layer.count);
    assert.ok(layer.frameworks.length >= 1);
  }

  // Multi-framework repository inside same layer should be deduplicated once per layer
  const viteReactRepo = {
    ...CURATED_REPOSITORIES[0],
    id: 'test/vite-react',
    frameworks: ['Vite', 'React', 'Tailwind CSS'],
  };
  const singleLayerCheck = computeStackDistribution([
    {
      repo: viteReactRepo,
      evaluation: evaluateRepoCompatibility(viteReactRepo, DEFAULT_ECOSYSTEM_POLICY),
    },
  ]);
  assert.equal(singleLayerCheck.layers.length, 1);
  assert.equal(singleLayerCheck.layers[0].layerId, 'frontend-ui');
  assert.equal(singleLayerCheck.layers[0].count, 1);
  assert.equal(singleLayerCheck.layers[0].frameworks.length, 3);

  const emptyLang = computeLanguageDistribution([]);
  assert.equal(emptyLang.totalRepos, 0);
  assert.equal(emptyLang.topLanguage, null);

  const emptyStack = computeStackDistribution([]);
  assert.equal(emptyStack.totalRepos, 0);
  assert.equal(emptyStack.layers.length, 0);
});



