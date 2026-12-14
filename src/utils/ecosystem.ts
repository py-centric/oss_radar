import { getLicenseMetadata, LICENSE_CATEGORY_LABELS, normalizeSpdxId } from '../data/licenses';
import { AI_POLICY_META, getRepoAiPolicy } from '../data/aiPolicies';
import type {
  AiPolicyStatus,
  CompatibilityCheck,
  CompatibilityEvaluation,
  CompatibilityStatus,
  EcosystemPolicy,
  PolicyRuleAction,
  RepoFilterState,
  Repository,
  ShortlistEntry,
  TrendingWindow,
} from '../types/repo';
import { getQuickFilterPreset } from './presets';
import { getRepoPlatform } from './platforms';

export function getTrendingVelocity(repo: Repository, window: TrendingWindow): number {
  switch (window) {
    case 'daily':
      return repo.starsDaily;
    case 'monthly':
      return repo.starsMonthly;
    case 'weekly':
    default:
      return repo.starsWeekly;
  }
}

/**
 * Deterministic weekly commit velocity derived from activity recency, forks,
 * and recent star velocity. Shared between the radar table and analytics views.
 */
export function getCommitVelocity(repo: Repository): number {
  const recencyFactor =
    repo.daysSinceLastCommit <= 1 ? 1.25 : repo.daysSinceLastCommit <= 2 ? 1.0 : 0.72;
  return Math.max(
    14,
    Math.round(
      (Math.sqrt(Math.max(100, repo.forks)) * 0.65 +
        Math.sqrt(Math.max(50, repo.starsWeekly)) * 1.45) *
        recencyFactor
    )
  );
}

/**
 * Percentage star growth over the last 30 days relative to the repository's
 * star count 30 days ago, rounded to one decimal place.
 */
export function getStarGrowth30dPct(repo: Repository): number {
  if (repo.starsMonthly <= 0 || repo.stars <= 0) return 0;
  const baselineStars = Math.max(1, repo.stars - repo.starsMonthly);
  return Math.round((repo.starsMonthly / baselineStars) * 1000) / 10;
}

export function evaluateRepoCompatibility(
  repo: Repository,
  policy: EcosystemPolicy
): CompatibilityEvaluation {
  const license = getLicenseMetadata(repo.licenseSpdx);
  const licenseRule = policy.licenseRules[license.category] ?? 'review';
  const aiPolicy = getRepoAiPolicy(repo);
  const aiPolicyRule: PolicyRuleAction = policy.aiPolicyRules?.[aiPolicy.status] ?? 'allow';
  const matchesLanguage =
    policy.preferredLanguages.length === 0 ||
    policy.preferredLanguages.some(
      (lang) => lang.toLowerCase() === repo.language.toLowerCase()
    );
  const matchesFramework =
    policy.preferredFrameworks.length === 0 ||
    repo.frameworks.some((fw) =>
      policy.preferredFrameworks.some((pf) => pf.toLowerCase() === fw.toLowerCase())
    );

  const checks: CompatibilityCheck[] = [];

  // 1. License policy check
  if (licenseRule === 'allow') {
    checks.push({
      label: 'License Compliance',
      passed: true,
      severity: 'pass',
      detail: `${license.spdxId} (${LICENSE_CATEGORY_LABELS[license.category]}) is pre-approved by ecosystem policy.`,
    });
  } else if (licenseRule === 'review') {
    checks.push({
      label: 'License Compliance',
      passed: false,
      severity: 'warn',
      detail: `${license.spdxId} (${LICENSE_CATEGORY_LABELS[license.category]}) requires legal sign-off before production use.`,
    });
  } else {
    checks.push({
      label: 'License Compliance',
      passed: false,
      severity: 'fail',
      detail: `${license.spdxId} (${LICENSE_CATEGORY_LABELS[license.category]}) is blocked by ecosystem license policy.`,
    });
  }

  // 2. Archive / Maintenance check
  if (repo.isArchived) {
    checks.push({
      label: 'Maintenance Status',
      passed: false,
      severity: 'fail',
      detail: 'Repository is archived and no longer receiving security fixes.',
    });
  } else if (repo.daysSinceLastCommit <= policy.maxDaysSinceCommit) {
    checks.push({
      label: 'Maintenance Activity',
      passed: true,
      severity: 'pass',
      detail: `Active commits ${repo.daysSinceLastCommit}d ago (within ${policy.maxDaysSinceCommit}d threshold).`,
    });
  } else {
    checks.push({
      label: 'Maintenance Activity',
      passed: false,
      severity: 'warn',
      detail: `Last commit ${repo.daysSinceLastCommit}d ago exceeds ${policy.maxDaysSinceCommit}d freshness target.`,
    });
  }

  // 3. Community adoption check
  if (repo.stars >= policy.minStars) {
    checks.push({
      label: 'Community Maturity',
      passed: true,
      severity: 'pass',
      detail: `${formatCompactNumber(repo.stars)} stars meets minimum ${formatCompactNumber(policy.minStars)} threshold.`,
    });
  } else {
    checks.push({
      label: 'Community Maturity',
      passed: false,
      severity: 'warn',
      detail: `${formatCompactNumber(repo.stars)} stars is below the ${formatCompactNumber(policy.minStars)} maturity threshold.`,
    });
  }

  // 4. Security policy check
  if (!policy.requireSecurityPolicy || repo.hasSecurityPolicy) {
    checks.push({
      label: 'Security Disclosure Policy',
      passed: true,
      severity: 'pass',
      detail: repo.hasSecurityPolicy
        ? 'SECURITY.md vulnerability disclosure policy detected.'
        : 'Security policy check not required by current policy.',
    });
  } else {
    checks.push({
      label: 'Security Disclosure Policy',
      passed: false,
      severity: 'warn',
      detail: 'No published SECURITY.md policy detected.',
    });
  }

  // 5. Stack alignment check
  if (matchesLanguage || matchesFramework) {
    const matchedParts: string[] = [];
    if (matchesLanguage) matchedParts.push(repo.language);
    if (matchesFramework) {
      const alignedFws = repo.frameworks.filter((fw) =>
        policy.preferredFrameworks.some((pf) => pf.toLowerCase() === fw.toLowerCase())
      );
      if (alignedFws.length > 0) matchedParts.push(alignedFws.join(', '));
    }
    checks.push({
      label: 'Stack Alignment',
      passed: true,
      severity: 'pass',
      detail: `Aligns with ecosystem stack (${matchedParts.join(' · ')}).`,
    });
  } else {
    checks.push({
      label: 'Stack Alignment',
      passed: false,
      severity: 'warn',
      detail: `${repo.language} / ${repo.frameworks.join(', ') || 'General'} falls outside primary stack.`,
    });
  }

  // 6. AI Contribution & Training Policy check
  const aiMeta = AI_POLICY_META[aiPolicy.status];
  if (aiPolicyRule === 'allow') {
    checks.push({
      label: 'AI Contribution & Training Policy',
      passed: true,
      severity: 'pass',
      detail: `${aiMeta.label} - ${aiPolicy.summary}`,
    });
  } else if (aiPolicyRule === 'review') {
    checks.push({
      label: 'AI Contribution & Training Policy',
      passed: false,
      severity: 'warn',
      detail: `${aiMeta.label} flagged for engineering governance review - ${aiPolicy.summary}`,
    });
  } else {
    checks.push({
      label: 'AI Contribution & Training Policy',
      passed: false,
      severity: 'fail',
      detail: `${aiMeta.label} is blocked by ecosystem AI policy - ${aiPolicy.summary}`,
    });
  }

  const hasFail = checks.some((c) => c.severity === 'fail');
  const hasWarn = checks.some((c) => c.severity === 'warn');

  let status: CompatibilityStatus;
  let summary: string;

  if (hasFail) {
    status = 'restricted';
    summary = repo.isArchived
      ? 'Restricted - archived repository'
      : licenseRule === 'block'
      ? `Restricted - ${license.spdxId} blocked by policy`
      : `Restricted - AI policy (${aiMeta.label}) blocked by policy`;
  } else if (hasWarn) {
    status = 'review';
    const firstWarn = checks.find((c) => c.severity === 'warn');
    summary = `Review - ${firstWarn ? firstWarn.label.toLowerCase() : 'check policy notes'}`;
  } else {
    status = 'adopt';
    summary = `Ready to adopt - ${license.spdxId} & stack aligned`;
  }

  return {
    status,
    licenseCategory: license.category,
    licenseRule,
    aiPolicyStatus: aiPolicy.status as AiPolicyStatus,
    aiPolicyRule,
    matchesLanguage,
    matchesFramework,
    checks,
    summary,
  };
}

const COMPATIBILITY_RANK: Record<CompatibilityStatus, number> = {
  adopt: 0,
  review: 1,
  restricted: 2,
};

export interface EvaluatedRepository {
  repo: Repository;
  evaluation: CompatibilityEvaluation;
}

export function filterAndSortRepos(
  repos: Repository[],
  filters: RepoFilterState,
  policy: EcosystemPolicy,
  customTagMap: Record<string, string[]> = {}
): EvaluatedRepository[] {
  const query = filters.search.trim().toLowerCase();
  const activeCustomTags = filters.customTags ?? [];

  const evaluated: EvaluatedRepository[] = repos.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, policy),
  }));

  const filtered = evaluated.filter(({ repo, evaluation }) => {
    const repoCustomTags = customTagMap[repo.id] ?? [];

    if (query) {
      const repoPlatform = getRepoPlatform(repo);
      const haystack = [
        repo.fullName,
        repo.description,
        repo.language,
        repo.licenseSpdx,
        repo.maintainerOrg,
        repoPlatform,
        repo.governance?.model ?? '',
        repo.governance?.bdfl?.name ?? '',
        repo.governance?.bdfl ? 'bdfl' : '',
        ...repo.frameworks,
        ...repo.topics,
        ...repoCustomTags,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    if (
      filters.platform &&
      filters.platform !== 'all' &&
      getRepoPlatform(repo) !== filters.platform
    ) {
      return false;
    }

    if (filters.language !== 'all' && repo.language.toLowerCase() !== filters.language.toLowerCase()) {
      return false;
    }

    if (
      filters.framework !== 'all' &&
      !repo.frameworks.some((fw) => fw.toLowerCase() === filters.framework.toLowerCase())
    ) {
      return false;
    }

    if (
      filters.licenseSpdx !== 'all' &&
      normalizeSpdxId(repo.licenseSpdx) !== normalizeSpdxId(filters.licenseSpdx)
    ) {
      return false;
    }

    if (filters.licenseCategory !== 'all' && evaluation.licenseCategory !== filters.licenseCategory) {
      return false;
    }

    if (
      filters.aiPolicy &&
      filters.aiPolicy !== 'all' &&
      getRepoAiPolicy(repo).status !== filters.aiPolicy
    ) {
      return false;
    }

    if (filters.compatibility !== 'all' && evaluation.status !== filters.compatibility) {
      return false;
    }

    if (filters.onlyEcosystemMatch && evaluation.status !== 'adopt') {
      return false;
    }

    if (filters.zeroOpenIssuesOnly && repo.openIssues !== 0) {
      return false;
    }

    if (
      activeCustomTags.length > 0 &&
      !activeCustomTags.every((tag) => repoCustomTags.includes(tag))
    ) {
      return false;
    }

    if (filters.minCommitVelocity > 0 && getCommitVelocity(repo) < filters.minCommitVelocity) {
      return false;
    }

    if (
      filters.minStarGrowth30dPct > 0 &&
      getStarGrowth30dPct(repo) < filters.minStarGrowth30dPct
    ) {
      return false;
    }

    if (filters.activePreset) {
      const preset = getQuickFilterPreset(filters.activePreset);
      if (preset && !preset.matchesRepo({ repo, evaluation })) {
        return false;
      }
    }

    return true;
  });

  return filtered.sort((a, b) => {
    switch (filters.sortBy) {
      case 'stars':
        return b.repo.stars - a.repo.stars;
      case 'activity':
        return a.repo.daysSinceLastCommit - b.repo.daysSinceLastCommit || b.repo.stars - a.repo.stars;
      case 'commit-velocity':
        return (
          getCommitVelocity(b.repo) - getCommitVelocity(a.repo) ||
          b.repo.starsMonthly - a.repo.starsMonthly
        );
      case 'star-growth-pct':
        return (
          getStarGrowth30dPct(b.repo) - getStarGrowth30dPct(a.repo) ||
          b.repo.starsMonthly - a.repo.starsMonthly
        );
      case 'compatibility': {
        const rankDiff =
          COMPATIBILITY_RANK[a.evaluation.status] - COMPATIBILITY_RANK[b.evaluation.status];
        if (rankDiff !== 0) return rankDiff;
        return (
          getTrendingVelocity(b.repo, filters.trendingWindow) -
          getTrendingVelocity(a.repo, filters.trendingWindow)
        );
      }
      case 'trending':
      default:
        return (
          getTrendingVelocity(b.repo, filters.trendingWindow) -
          getTrendingVelocity(a.repo, filters.trendingWindow)
        );
    }
  });
}

export function formatCompactNumber(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}k`;
  return String(num);
}

export interface GitHubSearchRepoItem {
  id: number;
  full_name: string;
  name: string;
  owner?: { login?: string };
  description?: string | null;
  html_url: string;
  language?: string | null;
  topics?: string[];
  license?: { spdx_id?: string | null } | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  pushed_at?: string;
  archived?: boolean;
}

const FRAMEWORK_INFERENCE_RULES: Array<{ framework: string; keywords: string[] }> = [
  { framework: 'React', keywords: ['react', 'jsx', 'tsx', 'radix'] },
  { framework: 'Next.js', keywords: ['nextjs', 'next-js', 'next.js'] },
  { framework: 'Vite', keywords: ['vite', 'vitejs', 'vitest'] },
  { framework: 'Tailwind CSS', keywords: ['tailwind', 'tailwindcss'] },
  { framework: 'Vue', keywords: ['vue', 'vuejs', 'nuxt'] },
  { framework: 'Svelte', keywords: ['svelte', 'sveltekit'] },
  { framework: 'FastAPI', keywords: ['fastapi', 'starlette', 'pydantic'] },
  { framework: 'Django', keywords: ['django'] },
  { framework: 'Tokio', keywords: ['tokio', 'axum', 'tonic'] },
  { framework: 'Kubernetes', keywords: ['kubernetes', 'k8s', 'helm', 'cncf', 'terraform', 'docker'] },
  { framework: 'Database', keywords: ['database', 'sql', 'postgres', 'sqlite', 'redis', 'olap', 'duckdb', 'vector'] },
  { framework: 'AI/LLM', keywords: ['llm', 'ai', 'agent', 'rag', 'inference', 'transformer', 'machine-learning', 'mcp'] },
  { framework: 'Runtime', keywords: ['runtime', 'compiler', 'wasm', 'v8', 'interpreter'] },
  { framework: 'DevTools', keywords: ['cli', 'linter', 'formatter', 'bundler', 'editor', 'devtools', 'testing'] },
];

export function inferFrameworksFromMetadata(
  topics: string[],
  description: string,
  name: string
): string[] {
  const haystack = `${name} ${description} ${topics.join(' ')}`.toLowerCase();
  const matched: string[] = [];
  for (const rule of FRAMEWORK_INFERENCE_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      matched.push(rule.framework);
    }
  }
  return matched.length > 0 ? matched.slice(0, 3) : ['DevTools'];
}

export function mapGitHubApiRepo(item: GitHubSearchRepoItem, nowMs = Date.now()): Repository {
  const topics = Array.isArray(item.topics) ? item.topics : [];
  const description = item.description?.trim() || 'Open-source repository synced from GitHub.';
  const pushedMs = item.pushed_at ? Date.parse(item.pushed_at) : nowMs;
  const daysSinceLastCommit = Number.isFinite(pushedMs)
    ? Math.max(0, Math.floor((nowMs - pushedMs) / (1000 * 60 * 60 * 24)))
    : 1;
  const stars = item.stargazers_count || 0;
  const estMonthly = Math.max(45, Math.round(stars * 0.06));
  const estWeekly = Math.max(12, Math.round(estMonthly / 4));
  const estDaily = Math.max(2, Math.round(estWeekly / 7));

  return {
    id: item.full_name,
    fullName: item.full_name,
    owner: item.owner?.login || item.full_name.split('/')[0] || 'unknown',
    name: item.name,
    description,
    url: item.html_url,
    language: item.language || 'Unknown',
    frameworks: inferFrameworksFromMetadata(topics, description, item.name),
    topics: topics.slice(0, 6),
    licenseSpdx: normalizeSpdxId(item.license?.spdx_id),
    stars,
    forks: item.forks_count || 0,
    openIssues: item.open_issues_count || 0,
    starsDaily: estDaily,
    starsWeekly: estWeekly,
    starsMonthly: estMonthly,
    daysSinceLastCommit,
    hasSecurityPolicy: stars >= 2000,
    isArchived: Boolean(item.archived),
    maintainerOrg: item.owner?.login || 'Open Source Community',
    hubSearchQuery: `${item.owner?.login || item.name} software headquarters`,
    source: 'github-live',
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildComplianceCsv(
  rows: Array<{
    repo: Repository;
    evaluation: CompatibilityEvaluation;
    shortlist?: ShortlistEntry;
  }>
): string {
  const headers = [
    'Repository',
    'URL',
    'Language',
    'Frameworks',
    'License (SPDX)',
    'License Category',
    'Ecosystem Verdict',
    'Stars',
    'Weekly Growth',
    'Team Decision',
    'Notes',
  ];

  const lines = [headers.join(',')];
  for (const { repo, evaluation, shortlist } of rows) {
    lines.push(
      [
        repo.fullName,
        repo.url,
        repo.language,
        repo.frameworks.join(' | '),
        repo.licenseSpdx,
        LICENSE_CATEGORY_LABELS[evaluation.licenseCategory],
        evaluation.status.toUpperCase(),
        repo.stars,
        repo.starsWeekly,
        shortlist ? shortlist.decision.toUpperCase() : 'UNTRACKED',
        shortlist?.notes ?? '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return lines.join('\n');
}
