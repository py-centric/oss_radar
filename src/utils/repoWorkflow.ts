import { getLicenseMetadata, LICENSE_CATEGORY_LABELS } from '../data/licenses';
import type { CompatibilityStatus, GitPlatform, Repository } from '../types/repo';
import {
  formatCompactNumber,
  getCommitVelocity,
  getStarGrowth30dPct,
  type EvaluatedRepository,
} from './ecosystem';
import { getRepoPlatform, PLATFORM_META } from './platforms';

export type CloneProtocol = 'https' | 'ssh' | 'gh';

export interface GitCloneCommands {
  platform: GitPlatform;
  host: string;
  cliLabel: string;
  httpsUrl: string;
  sshUrl: string;
  https: string;
  ssh: string;
  gh: string;
}

export interface GitForkCommands {
  platform: GitPlatform;
  host: string;
  forkUrl: string;
  targetOrgSlug: string;
  targetFullName: string;
  ghForkCommand: string;
  upstreamRemoteCommand: string;
}

export interface RepoForkRecord {
  repoId: string;
  sourceFullName: string;
  targetOrg: string;
  targetFullName: string;
  forkedAt: string;
}

export interface RepoWorkflowState {
  clonedRepoIds: string[];
  forks: Record<string, RepoForkRecord>;
}

export const WORKFLOW_STORAGE_KEY = 'oss_radar_git_workflow_v1';

export function sanitizeGitHubSlug(input: string, fallback = 'my-org'): string {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 39);
  return cleaned || fallback;
}

function resolveOwnerAndName(repo: Pick<Repository, 'owner' | 'name' | 'fullName'>): {
  owner: string;
  name: string;
  fullName: string;
} {
  const parts = repo.fullName.split('/').filter(Boolean);
  const owner = (repo.owner || parts[0] || 'unknown').trim();
  const name = (repo.name || parts[parts.length - 1] || 'repo').trim();
  return { owner, name, fullName: `${owner}/${name}` };
}

export function buildGitCloneCommands(
  repo: Pick<Repository, 'owner' | 'name' | 'fullName'> & {
    platform?: GitPlatform;
    url?: string;
  }
): GitCloneCommands {
  const { owner, name, fullName } = resolveOwnerAndName(repo);
  const platform = getRepoPlatform(repo);
  const meta = PLATFORM_META[platform];
  const httpsUrl = `https://${meta.host}/${owner}/${name}.git`;
  const sshUrl = `git@${meta.host}:${owner}/${name}.git`;
  const cliCommand =
    platform === 'github'
      ? `gh repo clone ${fullName}`
      : platform === 'gitlab'
      ? `glab repo clone ${fullName}`
      : `git clone ${httpsUrl}`;

  return {
    platform,
    host: meta.host,
    cliLabel: meta.cliToolLabel,
    httpsUrl,
    sshUrl,
    https: `git clone ${httpsUrl}`,
    ssh: `git clone ${sshUrl}`,
    gh: cliCommand,
  };
}

export function buildGitForkCommands(
  repo: Pick<Repository, 'owner' | 'name' | 'fullName'> & {
    platform?: GitPlatform;
    url?: string;
  },
  targetOrgInput?: string
): GitForkCommands {
  const { owner, name, fullName } = resolveOwnerAndName(repo);
  const platform = getRepoPlatform(repo);
  const meta = PLATFORM_META[platform];
  const targetOrgSlug = sanitizeGitHubSlug(targetOrgInput ?? '', '');
  const forkUrl = meta.forkUrl(owner, name);
  const httpsUrl = `https://${meta.host}/${owner}/${name}.git`;

  let ghForkCommand: string;
  if (platform === 'github') {
    ghForkCommand = targetOrgSlug
      ? `gh repo fork ${fullName} --org ${targetOrgSlug} --clone`
      : `gh repo fork ${fullName} --clone`;
  } else if (platform === 'gitlab') {
    ghForkCommand = targetOrgSlug
      ? `glab repo fork ${fullName} --org ${targetOrgSlug} --clone`
      : `glab repo fork ${fullName} --clone`;
  } else {
    const targetNamespace = targetOrgSlug || '<your-workspace>';
    ghForkCommand = `git clone https://${meta.host}/${targetNamespace}/${name}.git && cd ${name} && git remote add upstream ${httpsUrl}`;
  }

  const targetFullName = targetOrgSlug ? `${targetOrgSlug}/${name}` : `your-account/${name}`;

  return {
    platform,
    host: meta.host,
    forkUrl,
    targetOrgSlug,
    targetFullName,
    ghForkCommand,
    upstreamRemoteCommand: `git remote add upstream ${httpsUrl}`,
  };
}

export function recordRepoClone(state: RepoWorkflowState, repoId: string): RepoWorkflowState {
  if (state.clonedRepoIds.includes(repoId)) return state;
  return {
    ...state,
    clonedRepoIds: [repoId, ...state.clonedRepoIds].slice(0, 100),
  };
}

export function recordRepoFork(
  state: RepoWorkflowState,
  repo: Pick<Repository, 'id' | 'owner' | 'name' | 'fullName'>,
  targetOrgInput: string,
  forkedAt = new Date().toISOString().slice(0, 10)
): RepoWorkflowState {
  const { name, fullName } = resolveOwnerAndName(repo);
  const targetOrg = sanitizeGitHubSlug(targetOrgInput, 'my-org');
  return {
    ...state,
    forks: {
      ...state.forks,
      [repo.id]: {
        repoId: repo.id,
        sourceFullName: fullName,
        targetOrg,
        targetFullName: `${targetOrg}/${name}`,
        forkedAt,
      },
    },
  };
}

export function removeRepoFork(state: RepoWorkflowState, repoId: string): RepoWorkflowState {
  if (!state.forks[repoId]) return state;
  const nextForks = { ...state.forks };
  delete nextForks[repoId];
  return {
    ...state,
    forks: nextForks,
  };
}

export function sanitizeWorkflowState(raw: unknown): RepoWorkflowState {
  if (!raw || typeof raw !== 'object') {
    return { clonedRepoIds: [], forks: {} };
  }
  const obj = raw as Partial<RepoWorkflowState>;
  const clonedRepoIds = Array.isArray(obj.clonedRepoIds)
    ? obj.clonedRepoIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
    : [];
  const forks: Record<string, RepoForkRecord> = {};
  if (obj.forks && typeof obj.forks === 'object') {
    for (const [key, value] of Object.entries(obj.forks)) {
      if (
        value &&
        typeof value === 'object' &&
        typeof value.repoId === 'string' &&
        typeof value.sourceFullName === 'string' &&
        typeof value.targetOrg === 'string' &&
        typeof value.targetFullName === 'string'
      ) {
        forks[key] = {
          repoId: value.repoId,
          sourceFullName: value.sourceFullName,
          targetOrg: value.targetOrg,
          targetFullName: value.targetFullName,
          forkedAt: typeof value.forkedAt === 'string' ? value.forkedAt : '',
        };
      }
    }
  }
  return { clonedRepoIds, forks };
}

export function searchEvaluatedCatalog(
  query: string,
  evaluatedRepos: EvaluatedRepository[],
  limit = 12
): EvaluatedRepository[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return [...evaluatedRepos]
      .sort((a, b) => b.repo.starsWeekly - a.repo.starsWeekly)
      .slice(0, limit);
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);

  return evaluatedRepos
    .map((item) => {
      const { repo } = item;
      const fullNameLower = repo.fullName.toLowerCase();
      const nameLower = repo.name.toLowerCase();
      const haystack = [
        fullNameLower,
        repo.description.toLowerCase(),
        repo.language.toLowerCase(),
        repo.licenseSpdx.toLowerCase(),
        repo.maintainerOrg.toLowerCase(),
        ...repo.frameworks.map((f) => f.toLowerCase()),
        ...repo.topics.map((t) => t.toLowerCase()),
      ].join(' ');

      if (!tokens.every((token) => haystack.includes(token))) {
        return null;
      }

      let score = 0;
      if (fullNameLower === trimmed || nameLower === trimmed) score += 100;
      else if (fullNameLower.startsWith(trimmed) || nameLower.startsWith(trimmed)) score += 60;
      else if (fullNameLower.includes(trimmed)) score += 35;
      score += Math.min(25, Math.log10(Math.max(10, repo.stars)) * 5);

      return { item, score };
    })
    .filter((entry): entry is { item: EvaluatedRepository; score: number } => entry !== null)
    .sort((a, b) => b.score - a.score || b.item.repo.stars - a.item.repo.stars)
    .slice(0, limit)
    .map((entry) => entry.item);
}

export type ComparisonWinner = 'left' | 'right' | 'tie';

export interface RepoComparisonMetrics {
  left: {
    evaluated: EvaluatedRepository;
    stars: number;
    starGrowth30dPct: number;
    commitVelocity: number;
    openIssues: number;
    licenseLabel: string;
    licenseCategoryLabel: string;
    commercialUse: boolean;
    patentGrant: boolean;
    discloseSource: string;
    passedChecks: number;
    totalChecks: number;
  };
  right: {
    evaluated: EvaluatedRepository;
    stars: number;
    starGrowth30dPct: number;
    commitVelocity: number;
    openIssues: number;
    licenseLabel: string;
    licenseCategoryLabel: string;
    commercialUse: boolean;
    patentGrant: boolean;
    discloseSource: string;
    passedChecks: number;
    totalChecks: number;
  };
  starsWinner: ComparisonWinner;
  starsDeltaLabel: string;
  licenseWinner: ComparisonWinner;
  licenseComparisonSummary: string;
  commitVelocityWinner: ComparisonWinner;
  commitVelocityDeltaLabel: string;
  openIssuesWinner: ComparisonWinner;
  openIssuesDeltaLabel: string;
  recommendedSide: ComparisonWinner;
  recommendationHeadline: string;
}

const STATUS_SCORE: Record<CompatibilityStatus, number> = {
  adopt: 3,
  review: 2,
  restricted: 1,
};

const DISCLOSE_SHORT: Record<string, string> = {
  none: 'None',
  file: 'Modified files',
  derivative: 'Full derivative',
  network: 'Network / SaaS',
};

export function compareEvaluatedRepositories(
  leftEval: EvaluatedRepository,
  rightEval: EvaluatedRepository
): RepoComparisonMetrics {
  const buildSide = (evaluated: EvaluatedRepository) => {
    const license = getLicenseMetadata(evaluated.repo.licenseSpdx);
    const passedChecks = evaluated.evaluation.checks.filter((c) => c.passed).length;
    return {
      evaluated,
      stars: evaluated.repo.stars,
      starGrowth30dPct: getStarGrowth30dPct(evaluated.repo),
      commitVelocity: getCommitVelocity(evaluated.repo),
      openIssues: evaluated.repo.openIssues,
      licenseLabel: license.spdxId,
      licenseCategoryLabel: LICENSE_CATEGORY_LABELS[license.category],
      commercialUse: license.commercialUse,
      patentGrant: license.patentGrant,
      discloseSource: DISCLOSE_SHORT[license.discloseSource] ?? 'Verify',
      passedChecks,
      totalChecks: evaluated.evaluation.checks.length,
    };
  };

  const left = buildSide(leftEval);
  const right = buildSide(rightEval);

  // Stars comparison (higher wins)
  const starDiff = Math.abs(left.stars - right.stars);
  const starsWinner: ComparisonWinner =
    left.stars > right.stars ? 'left' : right.stars > left.stars ? 'right' : 'tie';
  const starsDeltaLabel =
    starsWinner === 'tie'
      ? 'Equal star count'
      : `+${formatCompactNumber(starDiff)} more stars`;

  // License & policy compatibility comparison (Adopt > Review > Restricted, tie-break by passed checks)
  const leftStatusScore = STATUS_SCORE[left.evaluated.evaluation.status];
  const rightStatusScore = STATUS_SCORE[right.evaluated.evaluation.status];
  let licenseWinner: ComparisonWinner = 'tie';
  if (leftStatusScore !== rightStatusScore) {
    licenseWinner = leftStatusScore > rightStatusScore ? 'left' : 'right';
  } else if (left.passedChecks !== right.passedChecks) {
    licenseWinner = left.passedChecks > right.passedChecks ? 'left' : 'right';
  }
  const licenseComparisonSummary =
    licenseWinner === 'tie'
      ? `Both rated ${left.evaluated.evaluation.status.toUpperCase()} (${left.passedChecks}/${left.totalChecks} checks)`
      : `${
          licenseWinner === 'left' ? left.evaluated.repo.name : right.evaluated.repo.name
        } has stronger policy alignment`;

  // Commit velocity comparison (higher wins)
  const commitDiff = Math.abs(left.commitVelocity - right.commitVelocity);
  const commitVelocityWinner: ComparisonWinner =
    left.commitVelocity > right.commitVelocity
      ? 'left'
      : right.commitVelocity > left.commitVelocity
      ? 'right'
      : 'tie';
  const commitVelocityDeltaLabel =
    commitVelocityWinner === 'tie'
      ? 'Identical commit cadence'
      : `+${commitDiff} commits/wk faster`;

  // Open issues comparison (lower wins)
  const issuesDiff = Math.abs(left.openIssues - right.openIssues);
  const openIssuesWinner: ComparisonWinner =
    left.openIssues < right.openIssues
      ? 'left'
      : right.openIssues < left.openIssues
      ? 'right'
      : 'tie';
  const openIssuesDeltaLabel =
    openIssuesWinner === 'tie'
      ? 'Equal open issue backlog'
      : `${formatCompactNumber(issuesDiff)} fewer open issues`;

  // Overall recommendation prioritizes license/policy compatibility, then commit velocity & issues
  let recommendedSide: ComparisonWinner = 'tie';
  if (licenseWinner !== 'tie') {
    recommendedSide = licenseWinner;
  } else {
    const leftPoints =
      (starsWinner === 'left' ? 1 : 0) +
      (commitVelocityWinner === 'left' ? 1 : 0) +
      (openIssuesWinner === 'left' ? 1 : 0);
    const rightPoints =
      (starsWinner === 'right' ? 1 : 0) +
      (commitVelocityWinner === 'right' ? 1 : 0) +
      (openIssuesWinner === 'right' ? 1 : 0);
    if (leftPoints > rightPoints) recommendedSide = 'left';
    else if (rightPoints > leftPoints) recommendedSide = 'right';
  }

  const recommendationHeadline =
    recommendedSide === 'tie'
      ? 'Both repositories are evenly matched under your active ecosystem policy.'
      : `${
          recommendedSide === 'left'
            ? left.evaluated.repo.fullName
            : right.evaluated.repo.fullName
        } is the stronger candidate for your current ecosystem policy.`;

  return {
    left,
    right,
    starsWinner,
    starsDeltaLabel,
    licenseWinner,
    licenseComparisonSummary,
    commitVelocityWinner,
    commitVelocityDeltaLabel,
    openIssuesWinner,
    openIssuesDeltaLabel,
    recommendedSide,
    recommendationHeadline,
  };
}
