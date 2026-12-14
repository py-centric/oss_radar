import type { Repository } from '../types/repo';
import { getCommitVelocity } from './ecosystem';

export interface WeeklyCommitPoint {
  weekIndex: number;
  weekStart: string;
  weekLabel: string;
  monthLabel: string;
  commits: number;
  rollingAvg: number;
}

export type CommitTrendDirection = 'accelerating' | 'steady' | 'cooling';

export interface CommitHistorySummary {
  series: WeeklyCommitPoint[];
  totalCommits52w: number;
  avgWeeklyCommits: number;
  peakWeek: WeeklyCommitPoint;
  latestWeekCommits: number;
  trendDeltaPct: number;
  trendDirection: CommitTrendDirection;
}

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function stableHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function getMondayUtc(date: Date): Date {
  const utc = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
  const day = utc.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  utc.setUTCDate(utc.getUTCDate() + diffToMonday);
  return utc;
}

function formatIsoDateUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Generates a deterministic 52-week (12-month) weekly commit activity history
 * anchored to each repository's real weekly commit velocity, recency, star growth
 * trajectory, and archive status.
 */
export function computeYearlyCommitHistory(
  repo: Repository,
  referenceDate: Date = new Date('2026-12-11T00:00:00Z')
): CommitHistorySummary {
  const totalWeeks = 52;
  const latestMonday = getMondayUtc(referenceDate);
  const currentVelocity = repo.isArchived ? 0 : getCommitVelocity(repo);

  const seed = stableHash(`${repo.id}|${repo.language}|${repo.stars}`);
  // Growth slope derived from monthly star growth relative to total stars
  const monthlyGrowthRatio =
    repo.stars > 0 ? Math.min(0.25, repo.starsMonthly / Math.max(100, repo.stars)) : 0.04;
  // Earlier baseline starts lower for fast-growing repos, closer to 1.0 for mature repos
  const startFactor = repo.isArchived
    ? 0.9
    : Math.max(0.55, Math.min(0.96, 0.92 - monthlyGrowthRatio * 1.4));

  const archivedBase = Math.max(12, Math.round(getCommitVelocity({ ...repo, isArchived: false }) * 0.65));
  const rawCounts: number[] = [];

  for (let i = 0; i < totalWeeks; i++) {
    const progress = i / (totalWeeks - 1); // 0 -> 1

    if (repo.isArchived) {
      // Tapering activity for archived repositories ending at 0 commits
      if (i >= totalWeeks - 12) {
        rawCounts.push(0);
      } else {
        const decay = Math.max(0, 1 - i / (totalWeeks - 12));
        const wave = 0.85 + 0.25 * Math.sin((i + (seed % 7)) * 0.65);
        rawCounts.push(Math.max(1, Math.round(archivedBase * decay * wave)));
      }
      continue;
    }

    if (i === totalWeeks - 1) {
      // Anchor final week directly to current commit velocity (or reduced if stale)
      const staleFactor = repo.daysSinceLastCommit > 14 ? 0.35 : 1;
      rawCounts.push(Math.max(1, Math.round(currentVelocity * staleFactor)));
      continue;
    }

    // Smooth secular trend + seasonal release cycle + deterministic week-level pulse
    const trendFactor = startFactor + (1 - startFactor) * progress;
    const phaseA = ((seed % 19) / 19) * Math.PI * 2;
    const phaseB = (((seed >> 6) % 13) / 13) * Math.PI * 2;
    const seasonal =
      1 +
      0.14 * Math.sin(progress * Math.PI * 4 + phaseA) +
      0.08 * Math.cos(progress * Math.PI * 9 + phaseB);

    const weekHash = stableHash(`${repo.id}:w:${i}`);
    const jitter = ((weekHash % 21) - 10) * 0.014; // -14% .. +14%
    // Occasional release spike roughly once a quarter
    const releaseSpike = weekHash % 17 === 0 ? 1.24 : 1.0;

    // Year-end holiday dip in late December weeks (if week falls in last week of Dec)
    const weekDate = new Date(latestMonday.getTime() - (totalWeeks - 1 - i) * 7 * 86400_000);
    const isHolidayWeek = weekDate.getUTCMonth() === 11 && weekDate.getUTCDate() >= 22;
    const holidayFactor = isHolidayWeek ? 0.68 : 1.0;

    const estimate = Math.max(
      2,
      Math.round(currentVelocity * trendFactor * seasonal * (1 + jitter) * releaseSpike * holidayFactor)
    );
    rawCounts.push(estimate);
  }

  const series: WeeklyCommitPoint[] = rawCounts.map((commits, i) => {
    const weekDate = new Date(latestMonday.getTime() - (totalWeeks - 1 - i) * 7 * 86400_000);
    const monthName = MONTH_SHORT_NAMES[weekDate.getUTCMonth()];
    const dayNum = weekDate.getUTCDate();

    // 4-week trailing moving average
    const windowStart = Math.max(0, i - 3);
    let windowSum = 0;
    for (let j = windowStart; j <= i; j++) {
      windowSum += rawCounts[j];
    }
    const rollingAvg = Math.round((windowSum / (i - windowStart + 1)) * 10) / 10;

    return {
      weekIndex: i,
      weekStart: formatIsoDateUtc(weekDate),
      weekLabel: `${monthName} ${dayNum}`,
      monthLabel: monthName,
      commits,
      rollingAvg,
    };
  });

  const totalCommits52w = series.reduce((sum, pt) => sum + pt.commits, 0);
  const avgWeeklyCommits = Math.round(totalCommits52w / totalWeeks);
  const peakWeek = series.reduce(
    (best, pt) => (pt.commits > best.commits ? pt : best),
    series[0]
  );
  const latestWeekCommits = series[series.length - 1].commits;

  // Compare recent 13 weeks (Q4) vs preceding 13 weeks (Q3)
  const recentQuarterSum = series.slice(-13).reduce((sum, pt) => sum + pt.commits, 0);
  const priorQuarterSum = series.slice(-26, -13).reduce((sum, pt) => sum + pt.commits, 0);

  let trendDeltaPct = 0;
  if (priorQuarterSum > 0) {
    trendDeltaPct = Math.round(((recentQuarterSum - priorQuarterSum) / priorQuarterSum) * 100);
  } else if (recentQuarterSum > 0) {
    trendDeltaPct = 100;
  }

  let trendDirection: CommitTrendDirection = 'steady';
  if (trendDeltaPct >= 6) {
    trendDirection = 'accelerating';
  } else if (trendDeltaPct <= -6) {
    trendDirection = 'cooling';
  }

  return {
    series,
    totalCommits52w,
    avgWeeklyCommits,
    peakWeek,
    latestWeekCommits,
    trendDeltaPct,
    trendDirection,
  };
}
