import type { GovernanceModel, RepoGovernance, Repository } from '../types/repo';
import { getCommitVelocity, type EvaluatedRepository } from './ecosystem';
import { getRepoPlatform } from './platforms';

export type MaintainerRiskLevel = 'low' | 'moderate' | 'high';

export const GOVERNANCE_MODEL_LABELS: Record<GovernanceModel, string> = {
  bdfl: 'BDFL',
  foundation: 'Foundation',
  corporate: 'Corporate',
  committee: 'Committee',
  'single-maintainer': 'Single Maintainer',
};

export const GOVERNANCE_MODEL_LONG_LABELS: Record<GovernanceModel, string> = {
  bdfl: 'Benevolent Dictator for Life (BDFL)',
  foundation: 'Independent Foundation',
  corporate: 'Corporate-Backed Open Source',
  committee: 'Elected Community Committee',
  'single-maintainer': 'Single-Maintainer Stewardship',
};

function stableHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Resolves explicit governance metadata on a repository or synthesizes a consistent,
 * realistic governance & bus-factor profile from org, fork/star ratios, and activity.
 */
export function resolveRepoGovernance(repo: Repository): RepoGovernance {
  if (repo.governance) {
    return repo.governance;
  }

  const hash = stableHash(repo.id);
  const orgLower = repo.maintainerOrg.toLowerCase();

  let model: GovernanceModel = 'corporate';
  if (
    orgLower.includes('foundation') ||
    orgLower.includes('apache') ||
    orgLower.includes('cncf') ||
    orgLower.includes('linux')
  ) {
    model = 'foundation';
  } else if (
    orgLower.includes('group') ||
    orgLower.includes('community') ||
    orgLower.includes('committee') ||
    orgLower.includes('conservancy')
  ) {
    model = 'committee';
  } else if (repo.forks < 900 && repo.stars < 12000) {
    model = 'single-maintainer';
  }

  const baseContributors = Math.max(
    8,
    Math.min(
      650,
      Math.round(Math.sqrt(Math.max(100, repo.forks)) * (model === 'foundation' ? 3.2 : 1.7))
    )
  );

  let busFactor: number;
  let topMaintainerSharePct: number;

  if (model === 'foundation') {
    busFactor = 6 + (hash % 8);
    topMaintainerSharePct = 10 + (hash % 9);
  } else if (model === 'committee') {
    busFactor = 4 + (hash % 5);
    topMaintainerSharePct = 18 + (hash % 11);
  } else if (model === 'single-maintainer') {
    busFactor = 1 + (hash % 2);
    topMaintainerSharePct = 58 + (hash % 22);
  } else {
    busFactor = 3 + (hash % 5);
    topMaintainerSharePct = 22 + (hash % 18);
  }

  const summaryByModel: Record<GovernanceModel, string> = {
    bdfl: 'Creator-led stewardship with final architectural merge authority.',
    foundation: 'Neutral non-profit foundation with multi-organization committers.',
    corporate: 'Backed by a commercial sponsor engineering organization.',
    committee: 'Community-governed via consensus committee and subsystem maintainers.',
    'single-maintainer': 'Concentrated stewardship reliant on one or two primary authors.',
  };

  return {
    model,
    busFactor,
    topMaintainerSharePct,
    activeContributors90d: baseContributors,
    summary: summaryByModel[model],
  };
}

export interface PrVelocityWeekPoint {
  week: string;
  opened: number;
  merged: number;
}

export interface ContributorTierBreakdown {
  label: string;
  sharePct: number;
  contributors: number;
}

export interface RepoContributorPrMetrics {
  governance: RepoGovernance;
  activeContributors90d: number;
  coreMaintainers: number;
  newContributors30d: number;
  prsOpenedPerWeek: number;
  prsMergedPerWeek: number;
  prMergeRatePct: number;
  medianTimeToMergeHours: number;
  reviewParticipationPct: number;
  riskScore: number;
  riskLevel: MaintainerRiskLevel;
  riskLabel: string;
  weeklyPrSeries: PrVelocityWeekPoint[];
  contributorTiers: ContributorTierBreakdown[];
}

export function computeMaintainerRiskScore(governance: RepoGovernance, isArchived: boolean): {
  riskScore: number;
  riskLevel: MaintainerRiskLevel;
  riskLabel: string;
} {
  if (isArchived) {
    return { riskScore: 95, riskLevel: 'high', riskLabel: 'High Risk' };
  }

  // Bus factor component (lower bus factor => higher dependency risk)
  let busFactorRisk: number;
  if (governance.busFactor <= 1) busFactorRisk = 54;
  else if (governance.busFactor === 2) busFactorRisk = 40;
  else if (governance.busFactor <= 4) busFactorRisk = 25;
  else if (governance.busFactor <= 7) busFactorRisk = 14;
  else busFactorRisk = 6;

  // Top maintainer commit share component (0..40 pts)
  const shareRisk = Math.round(Math.min(40, Math.max(4, governance.topMaintainerSharePct * 0.52)));

  // Governance resilience adjustment
  let modelAdjust = 0;
  if (governance.model === 'foundation') modelAdjust = -8;
  else if (governance.model === 'committee') modelAdjust = -4;
  else if (governance.model === 'bdfl') {
    modelAdjust = governance.bdfl?.status === 'active' && governance.busFactor <= 2 ? 10 : 4;
  } else if (governance.model === 'single-maintainer') {
    modelAdjust = 10;
  }

  const riskScore = Math.max(8, Math.min(98, busFactorRisk + shareRisk + modelAdjust));
  if (riskScore >= 65) {
    return { riskScore, riskLevel: 'high', riskLabel: 'High Risk' };
  }
  if (riskScore >= 38) {
    return { riskScore, riskLevel: 'moderate', riskLabel: 'Moderate Risk' };
  }
  return { riskScore, riskLevel: 'low', riskLabel: 'Low Risk' };
}

const PR_WEEK_LABELS = ['W-5', 'W-4', 'W-3', 'W-2', 'W-1', 'This Wk'];

/**
 * Computes deterministic contributor activity and pull request velocity breakdown
 * for the Repository Inspector Drawer.
 */
export function computeContributorAndPrMetrics(repo: Repository): RepoContributorPrMetrics {
  const governance = resolveRepoGovernance(repo);
  const hash = stableHash(repo.id);
  const weeklyCommits = repo.isArchived ? 0 : getCommitVelocity(repo);

  const activeContributors90d = governance.activeContributors90d;
  const coreMaintainers = Math.max(
    governance.busFactor,
    Math.min(activeContributors90d, governance.busFactor + 2 + (hash % 5))
  );
  const newContributors30d = repo.isArchived
    ? 0
    : Math.max(1, Math.round(activeContributors90d * (0.09 + ((hash % 7) * 0.012))));

  // PR throughput scales realistically with commit velocity
  const prsMergedPerWeek = repo.isArchived
    ? 0
    : Math.max(4, Math.round(weeklyCommits * (0.28 + ((hash % 11) * 0.015))));
  const mergeRatePct = repo.isArchived
    ? 0
    : Math.max(
        62,
        Math.min(
          94,
          Math.round(
            84 -
              Math.min(14, (repo.openIssues / Math.max(1000, repo.stars)) * 180) +
              ((hash % 9) - 4)
          )
        )
      );
  const prsOpenedPerWeek = repo.isArchived
    ? 0
    : Math.max(prsMergedPerWeek, Math.round(prsMergedPerWeek / (mergeRatePct / 100)));

  const medianTimeToMergeHours = repo.isArchived
    ? 0
    : Math.max(
        4,
        Math.round(
          (governance.busFactor <= 2 ? 34 : governance.busFactor <= 5 ? 20 : 12) +
            repo.daysSinceLastCommit * 3.5 +
            (hash % 14)
        )
      );

  const reviewParticipationPct = repo.isArchived
    ? 0
    : Math.max(
        52,
        Math.min(
          97,
          Math.round(
            (governance.model === 'foundation' || governance.model === 'committee' ? 84 : 74) +
              ((hash % 15) - 5)
          )
        )
      );

  const factors = [0.84, 0.91, 0.87, 0.96, 1.03, 1.0];
  const weeklyPrSeries: PrVelocityWeekPoint[] = PR_WEEK_LABELS.map((week, idx) => {
    const jitter = idx === 5 ? 0 : (((hash >> (idx * 3)) % 9) - 4) * 0.025;
    const mult = Math.max(0.6, factors[idx] + jitter);
    const merged = idx === 5 ? prsMergedPerWeek : Math.max(1, Math.round(prsMergedPerWeek * mult));
    const opened =
      idx === 5
        ? prsOpenedPerWeek
        : Math.max(merged, Math.round(prsOpenedPerWeek * (mult + 0.02)));
    return { week, opened, merged };
  });

  const leadShare = governance.topMaintainerSharePct;
  const remaining = Math.max(0, 100 - leadShare);
  const coreOtherShare = Math.round(remaining * (governance.busFactor <= 2 ? 0.45 : 0.62));
  const communityShare = Math.max(0, 100 - leadShare - coreOtherShare);

  const contributorTiers: ContributorTierBreakdown[] = [
    {
      label: governance.bdfl?.status === 'active' ? `Lead (${governance.bdfl.name})` : 'Top Maintainer',
      sharePct: leadShare,
      contributors: 1,
    },
    {
      label: 'Core Maintainers',
      sharePct: coreOtherShare,
      contributors: Math.max(1, coreMaintainers - 1),
    },
    {
      label: 'Community Contributors',
      sharePct: communityShare,
      contributors: Math.max(0, activeContributors90d - coreMaintainers),
    },
  ];

  const { riskScore, riskLevel, riskLabel } = computeMaintainerRiskScore(
    governance,
    repo.isArchived
  );

  return {
    governance,
    activeContributors90d,
    coreMaintainers,
    newContributors30d,
    prsOpenedPerWeek,
    prsMergedPerWeek,
    prMergeRatePct: mergeRatePct,
    medianTimeToMergeHours,
    reviewParticipationPct,
    riskScore,
    riskLevel,
    riskLabel,
    weeklyPrSeries,
    contributorTiers,
  };
}

export interface MaintainerRiskDatum {
  id: string;
  repoName: string;
  fullName: string;
  platform: string;
  language: string;
  stars: number;
  busFactor: number;
  topMaintainerSharePct: number;
  activeContributors90d: number;
  governanceModel: GovernanceModel;
  governanceLabel: string;
  hasActiveBdfl: boolean;
  bdflName: string | null;
  bdflStatus: 'active' | 'emeritus' | null;
  riskScore: number;
  riskLevel: MaintainerRiskLevel;
  riskLabel: string;
  fill: string;
}

export interface GovernanceBreakdownDatum {
  model: GovernanceModel;
  label: string;
  count: number;
  avgBusFactor: number;
  avgRiskScore: number;
}

export interface MaintainerRiskProfile {
  items: MaintainerRiskDatum[];
  highRiskRepos: MaintainerRiskDatum[];
  bdflRepos: MaintainerRiskDatum[];
  governanceBreakdown: GovernanceBreakdownDatum[];
  summary: {
    totalRepos: number;
    highRiskCount: number;
    moderateRiskCount: number;
    lowRiskCount: number;
    activeBdflCount: number;
    avgBusFactor: number;
    avgTopMaintainerSharePct: number;
  };
}

const RISK_COLORS: Record<MaintainerRiskLevel, string> = {
  high: '#DC2626',
  moderate: '#D97706',
  low: '#059669',
};

/**
 * Computes ecosystem-wide contributor & maintainer dependency risk metrics for Analytics.
 */
export function computeMaintainerRiskProfile(
  evaluatedRepos: EvaluatedRepository[]
): MaintainerRiskProfile {
  const items: MaintainerRiskDatum[] = evaluatedRepos.map(({ repo }) => {
    const governance = resolveRepoGovernance(repo);
    const { riskScore, riskLevel, riskLabel } = computeMaintainerRiskScore(
      governance,
      repo.isArchived
    );
    const hasActiveBdfl = Boolean(governance.bdfl && governance.bdfl.status === 'active');

    return {
      id: repo.id,
      repoName: repo.name,
      fullName: repo.fullName,
      platform: getRepoPlatform(repo),
      language: repo.language,
      stars: repo.stars,
      busFactor: governance.busFactor,
      topMaintainerSharePct: governance.topMaintainerSharePct,
      activeContributors90d: governance.activeContributors90d,
      governanceModel: governance.model,
      governanceLabel: GOVERNANCE_MODEL_LABELS[governance.model],
      hasActiveBdfl,
      bdflName: governance.bdfl?.name ?? null,
      bdflStatus: governance.bdfl?.status ?? null,
      riskScore,
      riskLevel,
      riskLabel,
      fill: RISK_COLORS[riskLevel],
    };
  });

  const sortedByRisk = [...items].sort(
    (a, b) =>
      b.riskScore - a.riskScore ||
      a.busFactor - b.busFactor ||
      b.topMaintainerSharePct - a.topMaintainerSharePct
  );

  const highRiskRepos = sortedByRisk.filter((item) => item.riskLevel === 'high');
  const bdflRepos = [...items]
    .filter((item) => item.hasActiveBdfl)
    .sort((a, b) => b.stars - a.stars);

  const models: GovernanceModel[] = [
    'bdfl',
    'single-maintainer',
    'corporate',
    'committee',
    'foundation',
  ];
  const governanceBreakdown: GovernanceBreakdownDatum[] = models
    .map((model) => {
      const subset = items.filter((i) => i.governanceModel === model);
      const count = subset.length;
      if (count === 0) return null;
      return {
        model,
        label: GOVERNANCE_MODEL_LABELS[model],
        count,
        avgBusFactor:
          Math.round((subset.reduce((s, r) => s + r.busFactor, 0) / count) * 10) / 10,
        avgRiskScore: Math.round(subset.reduce((s, r) => s + r.riskScore, 0) / count),
      };
    })
    .filter((entry): entry is GovernanceBreakdownDatum => entry !== null);

  const totalRepos = items.length;
  const highRiskCount = highRiskRepos.length;
  const moderateRiskCount = items.filter((i) => i.riskLevel === 'moderate').length;
  const lowRiskCount = items.filter((i) => i.riskLevel === 'low').length;
  const activeBdflCount = bdflRepos.length;
  const avgBusFactor =
    totalRepos > 0
      ? Math.round((items.reduce((s, r) => s + r.busFactor, 0) / totalRepos) * 10) / 10
      : 0;
  const avgTopMaintainerSharePct =
    totalRepos > 0
      ? Math.round(items.reduce((s, r) => s + r.topMaintainerSharePct, 0) / totalRepos)
      : 0;

  return {
    items: sortedByRisk,
    highRiskRepos,
    bdflRepos,
    governanceBreakdown,
    summary: {
      totalRepos,
      highRiskCount,
      moderateRiskCount,
      lowRiskCount,
      activeBdflCount,
      avgBusFactor,
      avgTopMaintainerSharePct,
    },
  };
}
