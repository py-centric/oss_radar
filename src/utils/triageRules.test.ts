import assert from 'node:assert/strict';
import test from 'node:test';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories.ts';
import type { AutoTriageRule, ShortlistEntry } from '../types/repo.ts';
import { computeShortlistStarVelocityCurves } from './analytics.ts';
import { evaluateRepoCompatibility, getStarGrowth30dPct } from './ecosystem.ts';
import {
  buildShortlistCsvFilename,
  DEFAULT_SHORTLIST_FILTERS,
  filterShortlistEntries,
} from './shortlistFilter.ts';
import {
  applyTriageMatchesToShortlist,
  DEFAULT_AUTO_TRIAGE_RULES,
  evaluateIncomingReposWithPolicyTriage,
  evaluateTriageRulesForRepos,
  sanitizeAutoTriageRules,
} from './triageRules.ts';

test('evaluateTriageRulesForRepos auto-shortlists fast-growing permissive repos and auto-rejects strong-copyleft/source-available', () => {
  const evaluated = CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
  }));

  const existing: Record<string, ShortlistEntry> = {
    'vitejs/vite': {
      repoId: 'vitejs/vite',
      decision: 'approved',
      notes: 'Manual sign-off',
      addedAt: '2026-12-01',
    },
  };

  const result = evaluateTriageRulesForRepos(
    evaluated,
    DEFAULT_AUTO_TRIAGE_RULES,
    existing,
    { onlyUnshortlisted: true }
  );

  assert.equal(result.skippedExistingCount, 1, 'vitejs/vite already in shortlist should be skipped');
  assert.ok(result.newShortlistCount > 0, 'expected permissive fast-growing repos to match auto-shortlist');
  assert.ok(result.newRejectCount > 0, 'expected copyleft/source-available repos to match auto-reject');

  for (const m of result.matches) {
    if (m.rule.action === 'shortlist') {
      assert.equal(m.targetDecision, 'evaluating');
      assert.ok(getStarGrowth30dPct(m.repo) >= 6);
    } else {
      assert.equal(m.targetDecision, 'rejected');
    }
  }

  const applied = applyTriageMatchesToShortlist(existing, result.matches, {
    overwriteExisting: false,
    dateStr: '2026-12-11',
  });
  assert.equal(applied.appliedShortlisted, result.newShortlistCount);
  assert.equal(applied.appliedRejected, result.newRejectCount);
  // Existing manual note must remain intact
  assert.equal(applied.nextShortlist['vitejs/vite'].notes, 'Manual sign-off');
});

test('sanitizeAutoTriageRules drops invalid rules and clamps thresholds cleanly', () => {
  const sanitized = sanitizeAutoTriageRules([
    {
      id: 'rule-1',
      name: 'High Monthly Stars',
      enabled: true,
      action: 'shortlist',
      shortlistDecision: 'approved',
      licenseCategories: ['permissive', 'not-a-license'],
      starGrowthMetric: 'starsMonthly',
      starGrowthOperator: 'gte',
      starGrowthThreshold: 2000,
      noteTemplate: 'Approved automatically',
    },
    {
      id: 'bad-no-license',
      name: 'Invalid empty license list',
      action: 'reject',
      licenseCategories: [],
    },
  ]);

  assert.equal(sanitized.length, 1);
  assert.deepEqual(sanitized[0].licenseCategories, ['permissive']);
  assert.equal(sanitized[0].shortlistDecision, 'approved');
  assert.equal(sanitized[0].starGrowthThreshold, 2000);
});

test('evaluateIncomingReposWithPolicyTriage evaluates incoming repos against custom policy rules', () => {
  const customRule: AutoTriageRule = {
    id: 'strict-stars',
    name: 'Very Fast Growing Only',
    enabled: true,
    action: 'shortlist',
    shortlistDecision: 'approved',
    licenseCategories: ['permissive'],
    starGrowthMetric: 'starsMonthly',
    starGrowthOperator: 'gte',
    starGrowthThreshold: 5000,
    noteTemplate: 'Auto-approved viral permissive repo.',
  };

  const policy = { ...DEFAULT_ECOSYSTEM_POLICY, autoTriageRules: [customRule] };
  const result = evaluateIncomingReposWithPolicyTriage(CURATED_REPOSITORIES, policy, {});
  assert.ok(result.matches.length > 0);
  for (const m of result.matches) {
    assert.equal(m.targetDecision, 'approved');
    assert.ok(m.repo.starsMonthly >= 5000);
  }
});

test('computeShortlistStarVelocityCurves generates 12-month velocity, cumulative, and indexed curves', () => {
  const sampleRepos = CURATED_REPOSITORIES.slice(0, 3).map((repo, idx) => ({
    shortlist: {
      decision: (idx === 0 ? 'approved' : 'evaluating') as 'approved' | 'evaluating',
    },
    evaluated: {
      repo,
      evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
    },
  }));

  const refDate = new Date('2026-12-11T00:00:00Z');
  const velocity = computeShortlistStarVelocityCurves(sampleRepos, 'monthly-velocity', refDate);
  assert.equal(velocity.points.length, 12);
  assert.equal(velocity.series.length, 3);
  assert.ok(velocity.totalMonthlyVelocityNow > 0);
  assert.equal(velocity.points[11].month, "Dec '26");

  const cumulative = computeShortlistStarVelocityCurves(sampleRepos, 'cumulative-stars', refDate);
  for (const s of cumulative.series) {
    assert.equal(cumulative.points[11][s.id], s.currentStars);
  }

  const indexed = computeShortlistStarVelocityCurves(sampleRepos, 'growth-index', refDate);
  for (const s of indexed.series) {
    assert.equal(indexed.points[0][s.id], 100);
  }
});

test('filterShortlistEntries and buildShortlistCsvFilename support Git platform filtering', () => {
  const gitlabRepo = CURATED_REPOSITORIES.find((r) => r.platform === 'gitlab');
  const githubRepo = CURATED_REPOSITORIES.find((r) => r.platform === 'github');
  assert.ok(gitlabRepo && githubRepo);

  const items = [gitlabRepo, githubRepo].map((repo) => ({
    shortlist: {
      repoId: repo.id,
      decision: 'evaluating' as const,
      notes: '',
      addedAt: '2026-12-11',
    },
    evaluated: {
      repo,
      evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
    },
  }));

  const onlyGitLab = filterShortlistEntries(items, {
    ...DEFAULT_SHORTLIST_FILTERS,
    platform: 'gitlab',
  });
  assert.equal(onlyGitLab.length, 1);
  assert.equal(onlyGitLab[0].evaluated.repo.id, gitlabRepo.id);

  assert.equal(
    buildShortlistCsvFilename(
      { ...DEFAULT_SHORTLIST_FILTERS, platform: 'gitlab' },
      '2026-12-11'
    ),
    'oss-radar-shortlist-gitlab-compliance-2026-12-11.csv'
  );
});
