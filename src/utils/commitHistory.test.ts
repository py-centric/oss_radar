import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_REPOSITORIES } from '../data/repositories';
import { getCommitVelocity } from './ecosystem';
import { computeYearlyCommitHistory } from './commitHistory';

test('computeYearlyCommitHistory produces deterministic 52-week series anchored to repo commit velocity', () => {
  const repo = CURATED_REPOSITORIES.find((r) => r.id === 'ollama/ollama')!;
  const refDate = new Date('2026-12-11T00:00:00Z');

  const first = computeYearlyCommitHistory(repo, refDate);
  const second = computeYearlyCommitHistory(repo, refDate);

  assert.deepEqual(first, second);
  assert.equal(first.series.length, 52);
  assert.equal(first.latestWeekCommits, getCommitVelocity(repo));
  assert.equal(first.series[51].weekStart, '2026-12-07');

  const summed = first.series.reduce((acc, pt) => acc + pt.commits, 0);
  assert.equal(first.totalCommits52w, summed);
  assert.equal(first.avgWeeklyCommits, Math.round(summed / 52));

  // Verify peakWeek matches maximum in series
  const maxCommits = Math.max(...first.series.map((pt) => pt.commits));
  assert.equal(first.peakWeek.commits, maxCommits);

  // Verify 4-week rolling average on final point
  const last4Avg =
    Math.round(
      (first.series.slice(-4).reduce((s, pt) => s + pt.commits, 0) / 4) * 10
    ) / 10;
  assert.equal(first.series[51].rollingAvg, last4Avg);
});

test('computeYearlyCommitHistory tapers archived repositories down to zero recent commits', () => {
  const archivedRepo = {
    ...CURATED_REPOSITORIES[0],
    id: 'legacy/archived-lib',
    isArchived: true,
    daysSinceLastCommit: 180,
  };

  const history = computeYearlyCommitHistory(archivedRepo, new Date('2026-12-11T00:00:00Z'));
  assert.equal(history.series.length, 52);
  assert.equal(history.latestWeekCommits, 0);
  assert.equal(history.series[51].commits, 0);
  assert.equal(history.series[40].commits, 0);
  assert.equal(history.trendDirection, 'cooling');
});
