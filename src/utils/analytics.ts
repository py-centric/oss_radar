import { LICENSE_CATEGORY_LABELS } from '../data/licenses';
import type {
  CompatibilityStatus,
  LicenseCategory,
  TrendingWindow,
} from '../types/repo';
import { getCommitVelocity, getTrendingVelocity, type EvaluatedRepository } from './ecosystem';

export interface LicenseDistributionDatum {
  category: LicenseCategory;
  label: string;
  count: number;
  percentage: number;
  color: string;
  fill: string;
}

export interface VerdictDistributionDatum {
  status: CompatibilityStatus;
  label: string;
  count: number;
  percentage: number;
  color: string;
}

export interface FrameworkBreakdownDatum {
  framework: string;
  total: number;
  adopt: number;
  review: number;
  restricted: number;
}

export interface StarGrowthDatum {
  id: string;
  repoName: string;
  fullName: string;
  growth: number;
  totalStars: number;
  language: string;
  licenseSpdx: string;
  status: CompatibilityStatus;
  fill: string;
}

const LICENSE_COLORS: Record<LicenseCategory, string> = {
  permissive: '#16A34A',
  'weak-copyleft': '#D97706',
  'strong-copyleft': '#DC2626',
  'source-available': '#7C3AED',
  unknown: '#64748B',
};

const VERDICT_COLORS: Record<CompatibilityStatus, string> = {
  adopt: '#16A34A',
  review: '#D97706',
  restricted: '#DC2626',
};

const VERDICT_LABELS: Record<CompatibilityStatus, string> = {
  adopt: 'Ready to Adopt',
  review: 'Needs Review',
  restricted: 'Restricted',
};

export function computeLicenseDistribution(
  evaluatedRepos: EvaluatedRepository[]
): LicenseDistributionDatum[] {
  const total = evaluatedRepos.length;
  const counts: Record<LicenseCategory, number> = {
    permissive: 0,
    'weak-copyleft': 0,
    'strong-copyleft': 0,
    'source-available': 0,
    unknown: 0,
  };

  for (const item of evaluatedRepos) {
    counts[item.evaluation.licenseCategory] =
      (counts[item.evaluation.licenseCategory] ?? 0) + 1;
  }

  return (Object.keys(counts) as LicenseCategory[])
    .filter((cat) => counts[cat] > 0)
    .map((cat) => ({
      category: cat,
      label: LICENSE_CATEGORY_LABELS[cat],
      count: counts[cat],
      percentage: total > 0 ? Math.round((counts[cat] / total) * 100) : 0,
      color: LICENSE_COLORS[cat],
      fill: LICENSE_COLORS[cat],
    }))
    .sort((a, b) => b.count - a.count);
}

export function computeVerdictDistribution(
  evaluatedRepos: EvaluatedRepository[]
): VerdictDistributionDatum[] {
  const total = evaluatedRepos.length;
  const counts: Record<CompatibilityStatus, number> = {
    adopt: 0,
    review: 0,
    restricted: 0,
  };

  for (const item of evaluatedRepos) {
    counts[item.evaluation.status] += 1;
  }

  return (['adopt', 'review', 'restricted'] as CompatibilityStatus[]).map((status) => ({
    status,
    label: VERDICT_LABELS[status],
    count: counts[status],
    percentage: total > 0 ? Math.round((counts[status] / total) * 100) : 0,
    color: VERDICT_COLORS[status],
  }));
}

export function computeTopFrameworks(
  evaluatedRepos: EvaluatedRepository[],
  limit = 8
): FrameworkBreakdownDatum[] {
  const byFramework: Record<string, FrameworkBreakdownDatum> = {};

  for (const { repo, evaluation } of evaluatedRepos) {
    for (const fw of repo.frameworks) {
      if (!byFramework[fw]) {
        byFramework[fw] = {
          framework: fw,
          total: 0,
          adopt: 0,
          review: 0,
          restricted: 0,
        };
      }
      byFramework[fw].total += 1;
      byFramework[fw][evaluation.status] += 1;
    }
  }

  return Object.values(byFramework)
    .sort((a, b) => b.total - a.total || b.adopt - a.adopt || a.framework.localeCompare(b.framework))
    .slice(0, limit);
}

export function computeStarGrowthLeaders(
  evaluatedRepos: EvaluatedRepository[],
  window: TrendingWindow,
  limit = 10
): StarGrowthDatum[] {
  return [...evaluatedRepos]
    .sort(
      (a, b) =>
        getTrendingVelocity(b.repo, window) - getTrendingVelocity(a.repo, window) ||
        b.repo.stars - a.repo.stars
    )
    .slice(0, limit)
    .map(({ repo, evaluation }) => ({
      id: repo.id,
      repoName: repo.name,
      fullName: repo.fullName,
      growth: getTrendingVelocity(repo, window),
      totalStars: repo.stars,
      language: repo.language,
      licenseSpdx: repo.licenseSpdx,
      status: evaluation.status,
      fill: VERDICT_COLORS[evaluation.status],
    }));
}

export interface RisingTrendPoint {
  week: string;
  commits: number;
  starsGained: number;
}

export interface RisingRepoTrend {
  id: string;
  repoName: string;
  fullName: string;
  language: string;
  licenseSpdx: string;
  status: CompatibilityStatus;
  statusColor: string;
  weeklyCommits: number;
  starsWeekly: number;
  starAccelerationPct: number;
  momentumScore: number;
  series: RisingTrendPoint[];
}

const WEEK_LABELS = ['W-5', 'W-4', 'W-3', 'W-2', 'W-1', 'This Wk'];

function stableHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Computes a deterministic 6-week commit velocity and star growth trajectory
 * anchored to each repository's real weekly/monthly velocity, forks, and recency.
 */
export function computeRisingRepoTrends(
  evaluatedRepos: EvaluatedRepository[],
  limit = 6
): RisingRepoTrend[] {
  const scored = evaluatedRepos.map(({ repo, evaluation }) => {
    const monthlyAvgWeekly = Math.max(1, repo.starsMonthly / 4);
    const weeklyRunRateFromDaily = repo.starsDaily * 7;
    const blendedCurrentRate = (repo.starsWeekly + weeklyRunRateFromDaily) / 2;
    const rawAccelRatio = (blendedCurrentRate - monthlyAvgWeekly) / monthlyAvgWeekly;
    const hash = stableHash(repo.id);

    const baseWeeklyCommits = getCommitVelocity(repo);

    // Build 6-week progression ending cleanly at current repo.starsWeekly and baseWeeklyCommits
    const starFactors = [0.68, 0.74, 0.81, 0.88, 0.94, 1.0];
    const commitFactors = [0.76, 0.83, 0.79, 0.91, 0.95, 1.0];

    const series: RisingTrendPoint[] = WEEK_LABELS.map((week, idx) => {
      const jitter = idx === 5 ? 0 : (((hash >> (idx * 3)) % 11) - 5) * 0.015;
      const starMult = idx === 5 ? 1 : Math.max(0.5, starFactors[idx] + jitter);
      const commitMult = idx === 5 ? 1 : Math.max(0.55, commitFactors[idx] - jitter);
      return {
        week,
        commits: Math.max(6, Math.round(baseWeeklyCommits * commitMult)),
        starsGained: idx === 5 ? repo.starsWeekly : Math.max(10, Math.round(repo.starsWeekly * starMult)),
      };
    });

    const firstWeekStars = Math.max(1, series[0].starsGained);
    const starAccelerationPct = Math.round(((repo.starsWeekly - firstWeekStars) / firstWeekStars) * 100);

    // Composite momentum score rewards both star acceleration and high commit velocity
    const momentumScore = Math.round(
      repo.starsWeekly * 0.55 + baseWeeklyCommits * 4.5 + Math.max(0, rawAccelRatio * 120)
    );

    return {
      id: repo.id,
      repoName: repo.name,
      fullName: repo.fullName,
      language: repo.language,
      licenseSpdx: repo.licenseSpdx,
      status: evaluation.status,
      statusColor: VERDICT_COLORS[evaluation.status],
      weeklyCommits: baseWeeklyCommits,
      starsWeekly: repo.starsWeekly,
      starAccelerationPct,
      momentumScore,
      series,
    };
  });

  return scored
    .sort((a, b) => b.momentumScore - a.momentumScore || b.starsWeekly - a.starsWeekly)
    .slice(0, limit);
}

export function computeAggregateRisingTrend(risingRepos: RisingRepoTrend[]): RisingTrendPoint[] {
  return WEEK_LABELS.map((week, idx) => {
    let commits = 0;
    let starsGained = 0;
    for (const repo of risingRepos) {
      const point = repo.series[idx];
      if (point) {
        commits += point.commits;
        starsGained += point.starsGained;
      }
    }
    return { week, commits, starsGained };
  });
}

export type LicenseRiskLevel = 'low' | 'moderate' | 'elevated';

export interface LicenseRiskBreakdown {
  total: number;
  permissiveCount: number;
  weakCopyleftCount: number;
  strongCopyleftCount: number;
  copyleftCount: number;
  sourceAvailableCount: number;
  unknownCount: number;
  permissivePct: number;
  weakCopyleftPct: number;
  strongCopyleftPct: number;
  copyleftPct: number;
  sourceAvailablePct: number;
  unknownPct: number;
  permissiveShareOfOsiPct: number;
  copyleftShareOfOsiPct: number;
  permissiveToCopyleftRatio: number | null;
  ratioLabel: string;
  allowedCopyleftCount: number;
  exposedStrongCopyleftCount: number;
  riskLevel: LicenseRiskLevel;
  riskLabel: string;
}

export function computeLicenseRiskBreakdown(
  evaluatedRepos: EvaluatedRepository[]
): LicenseRiskBreakdown {
  const total = evaluatedRepos.length;

  let permissiveCount = 0;
  let weakCopyleftCount = 0;
  let strongCopyleftCount = 0;
  let sourceAvailableCount = 0;
  let unknownCount = 0;
  let allowedCopyleftCount = 0;
  let exposedStrongCopyleftCount = 0;

  for (const { evaluation } of evaluatedRepos) {
    switch (evaluation.licenseCategory) {
      case 'permissive':
        permissiveCount += 1;
        break;
      case 'weak-copyleft':
        weakCopyleftCount += 1;
        if (evaluation.status === 'adopt') allowedCopyleftCount += 1;
        break;
      case 'strong-copyleft':
        strongCopyleftCount += 1;
        if (evaluation.status === 'adopt') allowedCopyleftCount += 1;
        if (evaluation.status !== 'restricted') exposedStrongCopyleftCount += 1;
        break;
      case 'source-available':
        sourceAvailableCount += 1;
        break;
      default:
        unknownCount += 1;
        break;
    }
  }

  const copyleftCount = weakCopyleftCount + strongCopyleftCount;
  const pct = (count: number) => (total > 0 ? Math.round((count / total) * 100) : 0);

  const permissivePct = pct(permissiveCount);
  const weakCopyleftPct = pct(weakCopyleftCount);
  const strongCopyleftPct = pct(strongCopyleftCount);
  const copyleftPct = pct(copyleftCount);
  const sourceAvailablePct = pct(sourceAvailableCount);
  const unknownPct = pct(unknownCount);

  const osiTotal = permissiveCount + copyleftCount;
  const permissiveShareOfOsiPct = osiTotal > 0 ? Math.round((permissiveCount / osiTotal) * 100) : 0;
  const copyleftShareOfOsiPct = osiTotal > 0 ? 100 - permissiveShareOfOsiPct : 0;

  let permissiveToCopyleftRatio: number | null = null;
  let ratioLabel = '0:0';
  if (copyleftCount > 0 && permissiveCount > 0) {
    permissiveToCopyleftRatio = Math.round((permissiveCount / copyleftCount) * 10) / 10;
    const formatted = Number.isInteger(permissiveToCopyleftRatio)
      ? `${permissiveToCopyleftRatio}`
      : permissiveToCopyleftRatio.toFixed(1);
    ratioLabel = `${formatted}:1`;
  } else if (permissiveCount > 0 && copyleftCount === 0) {
    ratioLabel = 'All permissive';
  } else if (permissiveCount === 0 && copyleftCount > 0) {
    permissiveToCopyleftRatio = 0;
    ratioLabel = `0:${copyleftCount}`;
  }

  let riskLevel: LicenseRiskLevel = 'low';
  let riskLabel = 'Low License Risk';

  if (total === 0) {
    riskLevel = 'low';
    riskLabel = 'No Risk Data';
  } else if (exposedStrongCopyleftCount > 0 || copyleftPct >= 30 || unknownPct >= 20) {
    riskLevel = 'elevated';
    riskLabel = 'Elevated License Risk';
  } else if (copyleftCount > 0 || sourceAvailableCount > 0 || unknownCount > 0) {
    riskLevel = 'moderate';
    riskLabel = 'Moderate License Risk';
  }

  return {
    total,
    permissiveCount,
    weakCopyleftCount,
    strongCopyleftCount,
    copyleftCount,
    sourceAvailableCount,
    unknownCount,
    permissivePct,
    weakCopyleftPct,
    strongCopyleftPct,
    copyleftPct,
    sourceAvailablePct,
    unknownPct,
    permissiveShareOfOsiPct,
    copyleftShareOfOsiPct,
    permissiveToCopyleftRatio,
    ratioLabel,
    allowedCopyleftCount,
    exposedStrongCopyleftCount,
    riskLevel,
    riskLabel,
  };
}

export type HealthWeightPresetId = 'balanced' | 'compliance' | 'velocity' | 'stability';

export interface EcosystemHealthWeights {
  commitVelocity: number;
  licensePermissiveness: number;
  openIssueRatio: number;
}

export const HEALTH_WEIGHT_PRESETS: Record<
  HealthWeightPresetId,
  {
    id: HealthWeightPresetId;
    label: string;
    description: string;
    weights: EcosystemHealthWeights;
  }
> = {
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    description: '35% commit velocity · 40% license permissiveness · 25% issue hygiene',
    weights: { commitVelocity: 35, licensePermissiveness: 40, openIssueRatio: 25 },
  },
  compliance: {
    id: 'compliance',
    label: 'Compliance',
    description: '20% commit velocity · 60% license permissiveness · 20% issue hygiene',
    weights: { commitVelocity: 20, licensePermissiveness: 60, openIssueRatio: 20 },
  },
  velocity: {
    id: 'velocity',
    label: 'Velocity',
    description: '55% commit velocity · 25% license permissiveness · 20% issue hygiene',
    weights: { commitVelocity: 55, licensePermissiveness: 25, openIssueRatio: 20 },
  },
  stability: {
    id: 'stability',
    label: 'Stability',
    description: '25% commit velocity · 25% license permissiveness · 50% issue hygiene',
    weights: { commitVelocity: 25, licensePermissiveness: 25, openIssueRatio: 50 },
  },
};

export type HealthPillarKey =
  | 'commitVelocity'
  | 'licensePermissiveness'
  | 'openIssueRatio';

export type HealthStatusBand = 'strong' | 'moderate' | 'attention';

export interface EcosystemHealthPillar {
  key: HealthPillarKey;
  label: string;
  score: number;
  weightPct: number;
  weightedContribution: number;
  status: HealthStatusBand;
  headlineValue: string;
  detail: string;
}

export interface RepoHealthSnapshot {
  id: string;
  fullName: string;
  repoName: string;
  language: string;
  licenseSpdx: string;
  healthScore: number;
  commitVelocityScore: number;
  licensePermissivenessScore: number;
  openIssueRatioScore: number;
  weeklyCommits: number;
  issuesPer1kStars: number;
}

export interface EcosystemHealthScore {
  overallScore: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  ratingLabel: 'Healthy' | 'Strong' | 'Moderate' | 'Needs Attention' | 'Critical';
  status: HealthStatusBand;
  repoCount: number;
  pillars: [EcosystemHealthPillar, EcosystemHealthPillar, EcosystemHealthPillar];
  averages: {
    avgWeeklyCommits: number;
    activeWithin7dPct: number;
    permissivePct: number;
    copyleftOrRestrictedPct: number;
    avgIssuesPer1kStars: number;
    totalOpenIssues: number;
    zeroIssueRepoCount: number;
  };
  topHealthyRepos: RepoHealthSnapshot[];
  attentionRepos: RepoHealthSnapshot[];
}

const LICENSE_PERMISSIVENESS_SCORES: Record<LicenseCategory, number> = {
  permissive: 100,
  'weak-copyleft': 65,
  'source-available': 35,
  'strong-copyleft': 20,
  unknown: 15,
};

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function classifyBand(score: number): HealthStatusBand {
  if (score >= 78) return 'strong';
  if (score >= 55) return 'moderate';
  return 'attention';
}

function scoreToGrade(score: number): {
  grade: EcosystemHealthScore['grade'];
  ratingLabel: EcosystemHealthScore['ratingLabel'];
} {
  if (score >= 85) return { grade: 'A', ratingLabel: 'Healthy' };
  if (score >= 72) return { grade: 'B', ratingLabel: 'Strong' };
  if (score >= 58) return { grade: 'C', ratingLabel: 'Moderate' };
  if (score >= 42) return { grade: 'D', ratingLabel: 'Needs Attention' };
  return { grade: 'F', ratingLabel: 'Critical' };
}

/**
 * Evaluates a single repository across commit velocity, license permissiveness,
 * and open issue ratio (open issues per 1,000 stars).
 */
export function scoreRepoHealth(
  item: EvaluatedRepository,
  weights: EcosystemHealthWeights = HEALTH_WEIGHT_PRESETS.balanced.weights
): RepoHealthSnapshot {
  const { repo, evaluation } = item;
  const weeklyCommits = repo.isArchived ? 0 : getCommitVelocity(repo);

  // 1. Commit velocity score (0-100), normalized against a 130 commits/wk benchmark with recency factor
  let commitVelocityScore = 0;
  if (!repo.isArchived) {
    const velocityBase = Math.min(100, (weeklyCommits / 130) * 100);
    const freshnessAdjustment =
      repo.daysSinceLastCommit <= 2
        ? 8
        : repo.daysSinceLastCommit <= 7
        ? 0
        : repo.daysSinceLastCommit <= 30
        ? -12
        : -28;
    commitVelocityScore = clampScore(velocityBase + freshnessAdjustment);
  }

  // 2. License permissiveness score (0-100)
  const licensePermissivenessScore =
    LICENSE_PERMISSIVENESS_SCORES[evaluation.licenseCategory] ?? 15;

  // 3. Open issue ratio score (0-100): open issues per 1k stars
  const issuesPer1kStars =
    repo.stars > 0
      ? Math.round((repo.openIssues / repo.stars) * 10000) / 10
      : repo.openIssues;
  let openIssueRatioScore: number;
  if (repo.openIssues === 0) {
    openIssueRatioScore = repo.isArchived ? 70 : 100;
  } else {
    const rawIssueScore = 100 * Math.exp(-issuesPer1kStars / 38);
    openIssueRatioScore = clampScore(
      Math.max(10, repo.isArchived ? rawIssueScore * 0.7 : rawIssueScore)
    );
  }

  const totalWeight = Math.max(
    1,
    weights.commitVelocity + weights.licensePermissiveness + weights.openIssueRatio
  );
  const healthScore = clampScore(
    (commitVelocityScore * weights.commitVelocity +
      licensePermissivenessScore * weights.licensePermissiveness +
      openIssueRatioScore * weights.openIssueRatio) /
      totalWeight
  );

  return {
    id: repo.id,
    fullName: repo.fullName,
    repoName: repo.name,
    language: repo.language,
    licenseSpdx: repo.licenseSpdx,
    healthScore,
    commitVelocityScore,
    licensePermissivenessScore,
    openIssueRatioScore,
    weeklyCommits,
    issuesPer1kStars,
  };
}

/**
 * Computes the overall Ecosystem Health Score (0-100) combining commit velocity,
 * license permissiveness, and open issue ratios across all tracked repositories.
 */
export function computeEcosystemHealthScore(
  evaluatedRepos: EvaluatedRepository[],
  weights: EcosystemHealthWeights = HEALTH_WEIGHT_PRESETS.balanced.weights
): EcosystemHealthScore {
  const totalWeight = Math.max(
    1,
    weights.commitVelocity + weights.licensePermissiveness + weights.openIssueRatio
  );
  const wCommit = Math.round((weights.commitVelocity / totalWeight) * 100);
  const wLicense = Math.round((weights.licensePermissiveness / totalWeight) * 100);
  const wIssue = Math.max(0, 100 - wCommit - wLicense);

  const count = evaluatedRepos.length;

  if (count === 0) {
    return {
      overallScore: 0,
      grade: 'F',
      ratingLabel: 'Critical',
      status: 'attention',
      repoCount: 0,
      pillars: [
        {
          key: 'commitVelocity',
          label: 'Commit Velocity',
          score: 0,
          weightPct: wCommit,
          weightedContribution: 0,
          status: 'attention',
          headlineValue: '0 commits/wk',
          detail: 'No repositories tracked yet.',
        },
        {
          key: 'licensePermissiveness',
          label: 'License Permissiveness',
          score: 0,
          weightPct: wLicense,
          weightedContribution: 0,
          status: 'attention',
          headlineValue: '0% permissive',
          detail: 'No SPDX license data available.',
        },
        {
          key: 'openIssueRatio',
          label: 'Open Issue Ratio',
          score: 0,
          weightPct: wIssue,
          weightedContribution: 0,
          status: 'attention',
          headlineValue: '0 / 1k stars',
          detail: 'No open issue telemetry available.',
        },
      ],
      averages: {
        avgWeeklyCommits: 0,
        activeWithin7dPct: 0,
        permissivePct: 0,
        copyleftOrRestrictedPct: 0,
        avgIssuesPer1kStars: 0,
        totalOpenIssues: 0,
        zeroIssueRepoCount: 0,
      },
      topHealthyRepos: [],
      attentionRepos: [],
    };
  }

  const normalizedWeights: EcosystemHealthWeights = {
    commitVelocity: wCommit,
    licensePermissiveness: wLicense,
    openIssueRatio: wIssue,
  };

  const repoSnapshots = evaluatedRepos.map((item) => scoreRepoHealth(item, normalizedWeights));

  const commitVelocityScore = clampScore(
    repoSnapshots.reduce((sum, r) => sum + r.commitVelocityScore, 0) / count
  );
  const licensePermissivenessScore = clampScore(
    repoSnapshots.reduce((sum, r) => sum + r.licensePermissivenessScore, 0) / count
  );
  const openIssueRatioScore = clampScore(
    repoSnapshots.reduce((sum, r) => sum + r.openIssueRatioScore, 0) / count
  );

  const commitContribution = Math.round((commitVelocityScore * wCommit) / 100);
  const licenseContribution = Math.round((licensePermissivenessScore * wLicense) / 100);
  const issueContribution = Math.round((openIssueRatioScore * wIssue) / 100);

  const overallScore = clampScore(
    (commitVelocityScore * wCommit +
      licensePermissivenessScore * wLicense +
      openIssueRatioScore * wIssue) /
      100
  );

  const avgWeeklyCommits = Math.round(
    repoSnapshots.reduce((sum, r) => sum + r.weeklyCommits, 0) / count
  );
  const activeWithin7dCount = evaluatedRepos.filter(
    ({ repo }) => !repo.isArchived && repo.daysSinceLastCommit <= 7
  ).length;
  const activeWithin7dPct = Math.round((activeWithin7dCount / count) * 100);

  const permissiveCount = evaluatedRepos.filter(
    ({ evaluation }) => evaluation.licenseCategory === 'permissive'
  ).length;
  const permissivePct = Math.round((permissiveCount / count) * 100);
  const copyleftOrRestrictedPct = 100 - permissivePct;

  const totalOpenIssues = evaluatedRepos.reduce((sum, { repo }) => sum + repo.openIssues, 0);
  const zeroIssueRepoCount = evaluatedRepos.filter(({ repo }) => repo.openIssues === 0).length;
  const avgIssuesPer1kStars =
    Math.round(
      (repoSnapshots.reduce((sum, r) => sum + r.issuesPer1kStars, 0) / count) * 10
    ) / 10;

  const { grade, ratingLabel } = scoreToGrade(overallScore);

  const sortedByHealth = [...repoSnapshots].sort(
    (a, b) => b.healthScore - a.healthScore || b.weeklyCommits - a.weeklyCommits
  );
  const topHealthyRepos = sortedByHealth.slice(0, 3);
  const attentionRepos = [...sortedByHealth].reverse().slice(0, 3);

  return {
    overallScore,
    grade,
    ratingLabel,
    status: classifyBand(overallScore),
    repoCount: count,
    pillars: [
      {
        key: 'commitVelocity',
        label: 'Commit Velocity',
        score: commitVelocityScore,
        weightPct: wCommit,
        weightedContribution: commitContribution,
        status: classifyBand(commitVelocityScore),
        headlineValue: `${avgWeeklyCommits} commits/wk`,
        detail: `${activeWithin7dPct}% of repos active within 7 days`,
      },
      {
        key: 'licensePermissiveness',
        label: 'License Permissiveness',
        score: licensePermissivenessScore,
        weightPct: wLicense,
        weightedContribution: licenseContribution,
        status: classifyBand(licensePermissivenessScore),
        headlineValue: `${permissivePct}% permissive`,
        detail: `${permissiveCount} of ${count} repos on MIT, Apache-2.0, BSD, or ISC`,
      },
      {
        key: 'openIssueRatio',
        label: 'Open Issue Ratio',
        score: openIssueRatioScore,
        weightPct: wIssue,
        weightedContribution: issueContribution,
        status: classifyBand(openIssueRatioScore),
        headlineValue: `${avgIssuesPer1kStars.toFixed(1)} / 1k stars`,
        detail: `${totalOpenIssues.toLocaleString()} open issues · ${zeroIssueRepoCount} zero-issue repos`,
      },
    ],
    averages: {
      avgWeeklyCommits,
      activeWithin7dPct,
      permissivePct,
      copyleftOrRestrictedPct,
      avgIssuesPer1kStars,
      totalOpenIssues,
      zeroIssueRepoCount,
    },
    topHealthyRepos,
    attentionRepos,
  };
}

export type StarTimelineRankingMode = 'top-stars' | 'fastest-growing';

export interface CumulativeStarSeriesMeta {
  id: string;
  repoName: string;
  fullName: string;
  language: string;
  licenseSpdx: string;
  color: string;
  currentStars: number;
  annualGain: number;
  annualGrowthPct: number;
}

export interface CumulativeStarMonthPoint {
  month: string;
  monthIndex: number;
  [repoId: string]: string | number;
}

export interface CumulativeStarTimeline {
  series: CumulativeStarSeriesMeta[];
  points: CumulativeStarMonthPoint[];
  totalAnnualStarsAdded: number;
}

const TIMELINE_LINE_COLORS = [
  '#2563EB', // Blue
  '#059669', // Emerald
  '#D97706', // Amber
  '#7C3AED', // Violet
  '#E11D48', // Rose
  '#0891B2', // Cyan
];

const SHORT_MONTHS = [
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

/**
 * Generates a deterministic 12-month cumulative star growth historical timeline
 * comparing top tracked repositories over the past year, ending cleanly at each
 * repository's exact current star count in month 12.
 */
export function computeCumulativeStarTimeline(
  evaluatedRepos: EvaluatedRepository[],
  limit = 6,
  mode: StarTimelineRankingMode = 'top-stars',
  referenceDate = new Date()
): CumulativeStarTimeline {
  const sorted = [...evaluatedRepos].sort((a, b) => {
    if (mode === 'fastest-growing') {
      return b.repo.starsMonthly - a.repo.starsMonthly || b.repo.stars - a.repo.stars;
    }
    return b.repo.stars - a.repo.stars || b.repo.starsMonthly - a.repo.starsMonthly;
  });

  const selected = sorted.slice(0, Math.max(1, Math.min(limit, TIMELINE_LINE_COLORS.length)));

  const monthLabels: string[] = [];
  const endMonth = referenceDate.getUTCMonth();
  const endYear = referenceDate.getUTCFullYear();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(endYear, endMonth - i, 1));
    const yr = String(d.getUTCFullYear()).slice(-2);
    monthLabels.push(`${SHORT_MONTHS[d.getUTCMonth()]} '${yr}`);
  }

  const perRepoCurves: Record<string, number[]> = {};
  const series: CumulativeStarSeriesMeta[] = selected.map(({ repo }, idx) => {
    const hash = stableHash(repo.id);
    // Estimate realistic annual star additions capped at 82% of current stars so starting baseline is positive
    const rawAnnualGain = Math.round(repo.starsMonthly * (10.6 + ((hash % 15) - 5) * 0.14));
    const annualGain = Math.max(
      repo.starsMonthly,
      Math.min(Math.round(repo.stars * 0.82), rawAnnualGain)
    );
    const startStars = Math.max(100, repo.stars - annualGain);

    // Build 11 monthly growth increments summing strictly to annualGain with slight acceleration
    const rawWeights: number[] = [];
    for (let m = 0; m < 11; m++) {
      const progress = m / 10;
      const accel = 0.78 + progress * 0.44;
      const seasonal = 1 + Math.sin(((m + (hash % 5)) / 11) * Math.PI * 2) * 0.08;
      rawWeights.push(Math.max(0.35, accel * seasonal));
    }
    const weightSum = rawWeights.reduce((acc, w) => acc + w, 0);

    const curve: number[] = [startStars];
    let cumulative = startStars;
    for (let m = 0; m < 10; m++) {
      const step = Math.round((rawWeights[m] / weightSum) * annualGain);
      cumulative += step;
      curve.push(Math.min(repo.stars, cumulative));
    }
    // Anchor final month (index 11) to exact current star total
    curve.push(repo.stars);
    perRepoCurves[repo.id] = curve;

    const actualAnnualGain = repo.stars - startStars;
    const annualGrowthPct =
      startStars > 0 ? Math.round((actualAnnualGain / startStars) * 1000) / 10 : 0;

    return {
      id: repo.id,
      repoName: repo.name,
      fullName: repo.fullName,
      language: repo.language,
      licenseSpdx: repo.licenseSpdx,
      color: TIMELINE_LINE_COLORS[idx % TIMELINE_LINE_COLORS.length],
      currentStars: repo.stars,
      annualGain: actualAnnualGain,
      annualGrowthPct,
    };
  });

  const points: CumulativeStarMonthPoint[] = monthLabels.map((month, idx) => {
    const point: CumulativeStarMonthPoint = { month, monthIndex: idx };
    for (const s of series) {
      point[s.id] = perRepoCurves[s.id][idx];
    }
    return point;
  });

  const totalAnnualStarsAdded = series.reduce((sum, s) => sum + s.annualGain, 0);

  return {
    series,
    points,
    totalAnnualStarsAdded,
  };
}

export type StarVelocityChartMetric = 'monthly-velocity' | 'cumulative-stars' | 'growth-index';

export interface ShortlistVelocitySeriesMeta {
  id: string;
  repoName: string;
  fullName: string;
  platform: string;
  language: string;
  licenseSpdx: string;
  decision: 'approved' | 'evaluating' | 'rejected';
  color: string;
  currentStars: number;
  currentMonthlyVelocity: number;
  avgMonthlyVelocity: number;
  peakMonthlyVelocity: number;
  velocityChangePct: number;
  annualGain: number;
}

export interface ShortlistVelocityMonthPoint {
  month: string;
  monthIndex: number;
  [repoId: string]: string | number;
}

export interface ShortlistStarVelocityComparison {
  series: ShortlistVelocitySeriesMeta[];
  points: ShortlistVelocityMonthPoint[];
  totalMonthlyVelocityNow: number;
  totalAnnualStarsAdded: number;
}

const SHORTLIST_VELOCITY_COLORS = [
  '#2563EB', // Blue
  '#059669', // Emerald
  '#D97706', // Amber
  '#7C3AED', // Violet
  '#E11D48', // Rose
  '#0891B2', // Cyan
  '#4F46E5', // Indigo
  '#EA580C', // Orange
];

/**
 * Computes 12-month star velocity curves (monthly new stars gained, cumulative
 * stars, or normalized velocity index where Month 1 = 100) for shortlisted
 * repositories so teams can compare adoption momentum side by side.
 */
export function computeShortlistStarVelocityCurves(
  shortlistItems: Array<{
    shortlist: { decision: 'approved' | 'evaluating' | 'rejected' };
    evaluated: EvaluatedRepository;
  }>,
  metric: StarVelocityChartMetric = 'monthly-velocity',
  referenceDate = new Date()
): ShortlistStarVelocityComparison {
  const monthLabels: string[] = [];
  const endMonth = referenceDate.getUTCMonth();
  const endYear = referenceDate.getUTCFullYear();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(endYear, endMonth - i, 1));
    const yr = String(d.getUTCFullYear()).slice(-2);
    monthLabels.push(`${SHORT_MONTHS[d.getUTCMonth()]} '${yr}`);
  }

  const ordered = [...shortlistItems]
    .sort(
      (a, b) =>
        b.evaluated.repo.starsMonthly - a.evaluated.repo.starsMonthly ||
        b.evaluated.repo.stars - a.evaluated.repo.stars
    )
    .slice(0, SHORTLIST_VELOCITY_COLORS.length);

  const perRepoCurves: Record<string, number[]> = {};
  const series: ShortlistVelocitySeriesMeta[] = ordered.map(({ shortlist, evaluated }, idx) => {
    const { repo } = evaluated;
    const hash = stableHash(repo.id);
    const currentMonthly = Math.max(25, repo.starsMonthly);

    const weeklyImpliedMonthly = Math.max(20, repo.starsWeekly * 4.3);
    const momentumRatio = Math.max(
      0.65,
      Math.min(1.55, weeklyImpliedMonthly / Math.max(1, currentMonthly))
    );

    const monthlyVelocities: number[] = [];
    for (let m = 0; m < 12; m++) {
      if (m === 11) {
        monthlyVelocities.push(currentMonthly);
        continue;
      }
      const progress = m / 11;
      const startFactor = Math.max(0.42, Math.min(1.18, 1 / (0.68 + momentumRatio * 0.42)));
      const trend = startFactor + (1 - startFactor) * progress;
      const wave = 1 + Math.sin(((m + (hash % 7)) / 11) * Math.PI * 2) * 0.11;
      const micro = 1 + (((hash >> (m % 8)) % 9) - 4) * 0.014;
      const val = Math.max(15, Math.round(currentMonthly * trend * wave * micro));
      monthlyVelocities.push(val);
    }

    const rawAnnualSum = monthlyVelocities.reduce((sum, v) => sum + v, 0);
    const cappedAnnualGain = Math.min(Math.round(repo.stars * 0.84), rawAnnualSum);
    const scaleFactor = rawAnnualSum > 0 ? cappedAnnualGain / rawAnnualSum : 1;
    const scaledMonthly = monthlyVelocities.map((v, m) =>
      m === 11 ? Math.min(repo.stars, v) : Math.max(10, Math.round(v * scaleFactor))
    );

    const totalScaledAnnual = scaledMonthly.reduce((sum, v) => sum + v, 0);
    const startStars = Math.max(100, repo.stars - totalScaledAnnual);
    const cumulativeCurve: number[] = [];
    let running = startStars;
    for (let m = 0; m < 11; m++) {
      running += scaledMonthly[m];
      cumulativeCurve.push(Math.min(repo.stars, running));
    }
    cumulativeCurve.push(repo.stars);

    const firstMonthVel = Math.max(1, scaledMonthly[0]);
    const indexedCurve = scaledMonthly.map((v) => Math.round((v / firstMonthVel) * 100));

    if (metric === 'cumulative-stars') {
      perRepoCurves[repo.id] = cumulativeCurve;
    } else if (metric === 'growth-index') {
      perRepoCurves[repo.id] = indexedCurve;
    } else {
      perRepoCurves[repo.id] = scaledMonthly;
    }

    const avgMonthlyVelocity = Math.round(
      scaledMonthly.reduce((sum, v) => sum + v, 0) / scaledMonthly.length
    );
    const peakMonthlyVelocity = Math.max(...scaledMonthly);
    const velocityChangePct = Math.round(
      ((scaledMonthly[11] - firstMonthVel) / firstMonthVel) * 100
    );

    return {
      id: repo.id,
      repoName: repo.name,
      fullName: repo.fullName,
      platform: repo.platform ?? 'github',
      language: repo.language,
      licenseSpdx: repo.licenseSpdx,
      decision: shortlist.decision,
      color: SHORTLIST_VELOCITY_COLORS[idx % SHORTLIST_VELOCITY_COLORS.length],
      currentStars: repo.stars,
      currentMonthlyVelocity: scaledMonthly[11],
      avgMonthlyVelocity,
      peakMonthlyVelocity,
      velocityChangePct,
      annualGain: repo.stars - startStars,
    };
  });

  const points: ShortlistVelocityMonthPoint[] = monthLabels.map((month, idx) => {
    const pt: ShortlistVelocityMonthPoint = { month, monthIndex: idx };
    for (const s of series) {
      pt[s.id] = perRepoCurves[s.id][idx];
    }
    return pt;
  });

  return {
    series,
    points,
    totalMonthlyVelocityNow: series.reduce((sum, s) => sum + s.currentMonthlyVelocity, 0),
    totalAnnualStarsAdded: series.reduce((sum, s) => sum + s.annualGain, 0),
  };
}

export interface LanguageDistributionDatum {
  language: string;
  count: number;
  repoSharePct: number;
  totalStars: number;
  starSharePct: number;
  avgCommitVelocity: number;
  adopt: number;
  review: number;
  restricted: number;
  color: string;
  topRepos: Array<{ id: string; fullName: string; stars: number }>;
}

export interface LanguageDistributionSummary {
  items: LanguageDistributionDatum[];
  totalRepos: number;
  totalStars: number;
  uniqueLanguages: number;
  topLanguage: LanguageDistributionDatum | null;
}

export type StackLayerId =
  | 'frontend-ui'
  | 'ai-ml'
  | 'developer-tooling'
  | 'cloud-runtime'
  | 'backend-apis'
  | 'data-storage'
  | 'other';

export interface StackLayerDistributionDatum {
  layerId: StackLayerId;
  layerLabel: string;
  description: string;
  count: number;
  repoSharePct: number;
  totalStars: number;
  starSharePct: number;
  adopt: number;
  review: number;
  restricted: number;
  readinessPct: number;
  color: string;
  frameworks: Array<{ name: string; count: number }>;
  topRepos: Array<{ id: string; fullName: string; stars: number }>;
}

export interface StackDistributionSummary {
  layers: StackLayerDistributionDatum[];
  totalRepos: number;
  uniqueFrameworks: number;
  topLayer: StackLayerDistributionDatum | null;
}

const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: '#2563EB',
  Rust: '#EA580C',
  Python: '#0D9488',
  Go: '#0891B2',
  'C++': '#4F46E5',
  C: '#475569',
  JavaScript: '#CA8A04',
  Java: '#D97706',
  Ruby: '#E11D48',
  Zig: '#7C3AED',
};

const FALLBACK_LANGUAGE_COLORS = [
  '#2563EB',
  '#0D9488',
  '#EA580C',
  '#4F46E5',
  '#0891B2',
  '#E11D48',
  '#7C3AED',
  '#CA8A04',
];

const STACK_LAYER_DEFS: Array<{
  id: StackLayerId;
  label: string;
  description: string;
  color: string;
  frameworks: string[];
}> = [
  {
    id: 'frontend-ui',
    label: 'Frontend & UI',
    description: 'React, Next.js, Vue, Svelte, Vite, Tailwind CSS',
    color: '#2563EB',
    frameworks: ['React', 'Next.js', 'Vue', 'Svelte', 'Tailwind CSS', 'Vite'],
  },
  {
    id: 'ai-ml',
    label: 'AI & ML Infra',
    description: 'Model inference, agents, LLM runtimes',
    color: '#7C3AED',
    frameworks: ['AI/LLM'],
  },
  {
    id: 'developer-tooling',
    label: 'Developer Tooling',
    description: 'Compilers, build systems, CLI & workflow engines',
    color: '#0D9488',
    frameworks: ['DevTools'],
  },
  {
    id: 'cloud-runtime',
    label: 'Cloud & Runtime',
    description: 'Kernels, orchestrators, JS/Edge runtimes',
    color: '#0891B2',
    frameworks: ['Kubernetes', 'Runtime'],
  },
  {
    id: 'backend-apis',
    label: 'Backend & APIs',
    description: 'Web frameworks, async networking & services',
    color: '#EA580C',
    frameworks: ['FastAPI', 'Django', 'Tokio'],
  },
  {
    id: 'data-storage',
    label: 'Data & Storage',
    description: 'OLAP, vector stores, transactional engines',
    color: '#4F46E5',
    frameworks: ['Database'],
  },
];

export function classifyFrameworkToStackLayer(framework: string): StackLayerId {
  const normalized = framework.trim().toLowerCase();
  for (const def of STACK_LAYER_DEFS) {
    if (def.frameworks.some((fw) => fw.toLowerCase() === normalized)) {
      return def.id;
    }
  }
  return 'other';
}

/**
 * Computes repository and star distribution broken down by primary programming language,
 * including policy compliance verdict counts and top repositories per language.
 */
export function computeLanguageDistribution(
  evaluatedRepos: EvaluatedRepository[]
): LanguageDistributionSummary {
  const totalRepos = evaluatedRepos.length;
  const totalStars = evaluatedRepos.reduce((sum, item) => sum + item.repo.stars, 0);

  const buckets = new Map<
    string,
    {
      count: number;
      totalStars: number;
      velocitySum: number;
      adopt: number;
      review: number;
      restricted: number;
      repos: Array<{ id: string; fullName: string; stars: number }>;
    }
  >();

  for (const { repo, evaluation } of evaluatedRepos) {
    const lang = repo.language || 'Unknown';
    const current = buckets.get(lang) ?? {
      count: 0,
      totalStars: 0,
      velocitySum: 0,
      adopt: 0,
      review: 0,
      restricted: 0,
      repos: [],
    };
    current.count += 1;
    current.totalStars += repo.stars;
    current.velocitySum += getCommitVelocity(repo);
    current[evaluation.status] += 1;
    current.repos.push({ id: repo.id, fullName: repo.fullName, stars: repo.stars });
    buckets.set(lang, current);
  }

  const items: LanguageDistributionDatum[] = Array.from(buckets.entries())
    .map(([language, stats], idx) => ({
      language,
      count: stats.count,
      repoSharePct: totalRepos > 0 ? Math.round((stats.count / totalRepos) * 100) : 0,
      totalStars: stats.totalStars,
      starSharePct: totalStars > 0 ? Math.round((stats.totalStars / totalStars) * 100) : 0,
      avgCommitVelocity: stats.count > 0 ? Math.round(stats.velocitySum / stats.count) : 0,
      adopt: stats.adopt,
      review: stats.review,
      restricted: stats.restricted,
      color:
        LANGUAGE_COLORS[language] ??
        FALLBACK_LANGUAGE_COLORS[idx % FALLBACK_LANGUAGE_COLORS.length],
      topRepos: [...stats.repos].sort((a, b) => b.stars - a.stars).slice(0, 3),
    }))
    .sort((a, b) => b.count - a.count || b.totalStars - a.totalStars || a.language.localeCompare(b.language));

  return {
    items,
    totalRepos,
    totalStars,
    uniqueLanguages: items.length,
    topLanguage: items[0] ?? null,
  };
}

/**
 * Computes engineering stack layer distribution from repository framework tags,
 * deduplicating multi-framework repositories within the same stack layer.
 */
export function computeStackDistribution(
  evaluatedRepos: EvaluatedRepository[]
): StackDistributionSummary {
  const totalRepos = evaluatedRepos.length;
  const totalStars = evaluatedRepos.reduce((sum, item) => sum + item.repo.stars, 0);
  const allFrameworksSet = new Set<string>();

  const layerBuckets = new Map<
    StackLayerId,
    {
      repoMap: Map<string, EvaluatedRepository>;
      frameworkCounts: Map<string, number>;
    }
  >();

  for (const item of evaluatedRepos) {
    for (const fw of item.repo.frameworks) {
      allFrameworksSet.add(fw);
      const layerId = classifyFrameworkToStackLayer(fw);
      const bucket = layerBuckets.get(layerId) ?? {
        repoMap: new Map<string, EvaluatedRepository>(),
        frameworkCounts: new Map<string, number>(),
      };
      bucket.repoMap.set(item.repo.id, item);
      bucket.frameworkCounts.set(fw, (bucket.frameworkCounts.get(fw) ?? 0) + 1);
      layerBuckets.set(layerId, bucket);
    }
  }

  const allDefs: Array<{
    id: StackLayerId;
    label: string;
    description: string;
    color: string;
  }> = [
    ...STACK_LAYER_DEFS,
    {
      id: 'other',
      label: 'Specialized & Other',
      description: 'Domain-specific frameworks outside primary categories',
      color: '#64748B',
    },
  ];

  const layers: StackLayerDistributionDatum[] = [];

  for (const def of allDefs) {
    const bucket = layerBuckets.get(def.id);
    if (!bucket || bucket.repoMap.size === 0) continue;

    const reposInLayer = Array.from(bucket.repoMap.values());
    let adopt = 0;
    let review = 0;
    let restricted = 0;
    let layerStars = 0;

    for (const { repo, evaluation } of reposInLayer) {
      layerStars += repo.stars;
      if (evaluation.status === 'adopt') adopt += 1;
      else if (evaluation.status === 'review') review += 1;
      else restricted += 1;
    }

    const count = reposInLayer.length;
    const frameworks = Array.from(bucket.frameworkCounts.entries())
      .map(([name, fwCount]) => ({ name, count: fwCount }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const topRepos = reposInLayer
      .map(({ repo }) => ({ id: repo.id, fullName: repo.fullName, stars: repo.stars }))
      .sort((a, b) => b.stars - a.stars)
      .slice(0, 3);

    layers.push({
      layerId: def.id,
      layerLabel: def.label,
      description: def.description,
      count,
      repoSharePct: totalRepos > 0 ? Math.round((count / totalRepos) * 100) : 0,
      totalStars: layerStars,
      starSharePct: totalStars > 0 ? Math.round((layerStars / totalStars) * 100) : 0,
      adopt,
      review,
      restricted,
      readinessPct: count > 0 ? Math.round((adopt / count) * 100) : 0,
      color: def.color,
      frameworks,
      topRepos,
    });
  }

  layers.sort((a, b) => b.count - a.count || b.totalStars - a.totalStars);

  return {
    layers,
    totalRepos,
    uniqueFrameworks: allFrameworksSet.size,
    topLayer: layers[0] ?? null,
  };
}



