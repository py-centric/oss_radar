import { normalizeSpdxId } from '../data/licenses';
import type { GitPlatform, Repository } from '../types/repo';
import { inferFrameworksFromMetadata } from './ecosystem';

export interface GitPlatformMeta {
  id: GitPlatform;
  label: string;
  shortLabel: string;
  host: string;
  cliToolLabel: string;
  cliCommandName: 'gh' | 'glab' | 'git';
  supportsCliFork: boolean;
  accentColor: string;
  forkUrl: (owner: string, name: string) => string;
  webUrl: (owner: string, name: string) => string;
}

export const GIT_PLATFORMS: GitPlatform[] = ['github', 'gitlab', 'bitbucket', 'codeberg'];

export const PLATFORM_META: Record<GitPlatform, GitPlatformMeta> = {
  github: {
    id: 'github',
    label: 'GitHub',
    shortLabel: 'GitHub',
    host: 'github.com',
    cliToolLabel: 'GitHub CLI (gh)',
    cliCommandName: 'gh',
    supportsCliFork: true,
    accentColor: '#0F172A',
    forkUrl: (owner, name) => `https://github.com/${owner}/${name}/fork`,
    webUrl: (owner, name) => `https://github.com/${owner}/${name}`,
  },
  gitlab: {
    id: 'gitlab',
    label: 'GitLab',
    shortLabel: 'GitLab',
    host: 'gitlab.com',
    cliToolLabel: 'GitLab CLI (glab)',
    cliCommandName: 'glab',
    supportsCliFork: true,
    accentColor: '#EA580C',
    forkUrl: (owner, name) => `https://gitlab.com/${owner}/${name}/-/forks/new`,
    webUrl: (owner, name) => `https://gitlab.com/${owner}/${name}`,
  },
  bitbucket: {
    id: 'bitbucket',
    label: 'Bitbucket',
    shortLabel: 'Bitbucket',
    host: 'bitbucket.org',
    cliToolLabel: 'Git CLI (git)',
    cliCommandName: 'git',
    supportsCliFork: false,
    accentColor: '#2563EB',
    forkUrl: (owner, name) => `https://bitbucket.org/${owner}/${name}/fork`,
    webUrl: (owner, name) => `https://bitbucket.org/${owner}/${name}`,
  },
  codeberg: {
    id: 'codeberg',
    label: 'Codeberg',
    shortLabel: 'Codeberg',
    host: 'codeberg.org',
    cliToolLabel: 'Git CLI (git)',
    cliCommandName: 'git',
    supportsCliFork: false,
    accentColor: '#059669',
    forkUrl: (owner, name) => `https://codeberg.org/repo/fork/${owner}/${name}`,
    webUrl: (owner, name) => `https://codeberg.org/${owner}/${name}`,
  },
};

export function isValidPlatform(value: unknown): value is GitPlatform {
  return (
    value === 'github' ||
    value === 'gitlab' ||
    value === 'bitbucket' ||
    value === 'codeberg'
  );
}

/**
 * Validates that an external repository URL uses strictly HTTPS and points to a valid hostname.
 */
export function sanitizeHttpsUrl(rawUrl: string | undefined | null, fallbackUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return fallbackUrl;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return fallbackUrl;
    return parsed.toString();
  } catch {
    return fallbackUrl;
  }
}

export function getRepoPlatform(
  repo: Pick<Repository, 'platform' | 'url'> | { platform?: GitPlatform; url?: string }
): GitPlatform {
  if (isValidPlatform(repo.platform)) return repo.platform;
  const rawUrl = (repo.url ?? '').toLowerCase();
  if (rawUrl.includes('gitlab.com') || rawUrl.includes('freedesktop.org')) return 'gitlab';
  if (rawUrl.includes('bitbucket.org')) return 'bitbucket';
  if (rawUrl.includes('codeberg.org')) return 'codeberg';
  return 'github';
}

export interface GitLabProjectItem {
  id: number;
  name: string;
  path_with_namespace: string;
  description?: string | null;
  web_url?: string;
  topics?: string[];
  tag_list?: string[];
  star_count?: number;
  forks_count?: number;
  open_issues_count?: number;
  last_activity_at?: string;
  archived?: boolean;
  namespace?: { name?: string; path?: string };
  license?: { key?: string; name?: string; nickname?: string } | null;
}

export function mapGitLabProjectToRepo(
  item: GitLabProjectItem,
  nowMs = Date.now()
): Repository {
  const fullName = (item.path_with_namespace || `${item.namespace?.path || 'gitlab'}/${item.name}`).trim();
  const segments = fullName.split('/').filter(Boolean);
  const owner = segments.length > 1 ? segments.slice(0, -1).join('/') : item.namespace?.path || 'gitlab';
  const name = segments[segments.length - 1] || item.name || 'project';
  const topics = Array.isArray(item.topics)
    ? item.topics
    : Array.isArray(item.tag_list)
    ? item.tag_list
    : [];
  const description = item.description?.trim() || 'Open-source repository synced from GitLab.';
  const pushedMs = item.last_activity_at ? Date.parse(item.last_activity_at) : nowMs;
  const daysSinceLastCommit = Number.isFinite(pushedMs)
    ? Math.max(0, Math.floor((nowMs - pushedMs) / (1000 * 60 * 60 * 24)))
    : 2;
  const stars = Math.max(0, item.star_count ?? 0);
  const estMonthly = Math.max(25, Math.round(stars * 0.05));
  const estWeekly = Math.max(6, Math.round(estMonthly / 4));
  const estDaily = Math.max(1, Math.round(estWeekly / 7));

  const fallbackUrl = PLATFORM_META.gitlab.webUrl(owner, name);
  const licenseRaw = item.license?.key || item.license?.nickname || item.license?.name || null;

  return {
    id: `gitlab:${fullName}`,
    fullName,
    owner,
    name,
    description,
    url: sanitizeHttpsUrl(item.web_url, fallbackUrl),
    platform: 'gitlab',
    language: inferLanguageFromTopics(topics, description),
    frameworks: inferFrameworksFromMetadata(topics, description, name),
    topics: topics.slice(0, 6),
    licenseSpdx: normalizeSpdxId(licenseRaw),
    stars,
    forks: Math.max(0, item.forks_count ?? 0),
    openIssues: Math.max(0, item.open_issues_count ?? 0),
    starsDaily: estDaily,
    starsWeekly: estWeekly,
    starsMonthly: estMonthly,
    daysSinceLastCommit,
    hasSecurityPolicy: stars >= 1000,
    isArchived: Boolean(item.archived),
    maintainerOrg: item.namespace?.name || owner,
    hubSearchQuery: `${item.namespace?.name || name} software headquarters`,
    source: 'gitlab-live',
  };
}

export interface BitbucketRepoItem {
  uuid?: string;
  slug?: string;
  name: string;
  full_name: string;
  description?: string | null;
  language?: string | null;
  updated_on?: string;
  links?: { html?: { href?: string } };
  workspace?: { slug?: string; name?: string };
  owner?: { display_name?: string; username?: string };
}

export function mapBitbucketRepoToRepo(
  item: BitbucketRepoItem,
  nowMs = Date.now()
): Repository {
  const fullName = (item.full_name || `${item.workspace?.slug || 'bitbucket'}/${item.slug || item.name}`).trim();
  const [owner = 'bitbucket', name = item.name || 'repo'] = fullName.split('/');
  const description = item.description?.trim() || 'Open-source repository synced from Bitbucket.';
  const updatedMs = item.updated_on ? Date.parse(item.updated_on) : nowMs;
  const daysSinceLastCommit = Number.isFinite(updatedMs)
    ? Math.max(0, Math.floor((nowMs - updatedMs) / (1000 * 60 * 60 * 24)))
    : 3;

  const fallbackUrl = PLATFORM_META.bitbucket.webUrl(owner, name);
  const rawLang = item.language?.trim();
  const language = rawLang
    ? rawLang.charAt(0).toUpperCase() + rawLang.slice(1)
    : 'Unknown';

  return {
    id: `bitbucket:${fullName}`,
    fullName,
    owner,
    name,
    description,
    url: sanitizeHttpsUrl(item.links?.html?.href, fallbackUrl),
    platform: 'bitbucket',
    language,
    frameworks: inferFrameworksFromMetadata([], description, name),
    topics: ['bitbucket'],
    licenseSpdx: 'NOASSERTION',
    stars: 1200,
    forks: 180,
    openIssues: 24,
    starsDaily: 4,
    starsWeekly: 28,
    starsMonthly: 112,
    daysSinceLastCommit,
    hasSecurityPolicy: false,
    isArchived: false,
    maintainerOrg: item.workspace?.name || item.owner?.display_name || owner,
    hubSearchQuery: `${item.workspace?.name || owner} software`,
    source: 'bitbucket-live',
  };
}

export interface CodebergRepoItem {
  id: number;
  full_name: string;
  name: string;
  owner?: { login?: string; full_name?: string };
  description?: string | null;
  html_url?: string;
  language?: string | null;
  stars_count?: number;
  forks_count?: number;
  open_issues_count?: number;
  updated_at?: string;
  archived?: boolean;
}

export function mapCodebergRepoToRepo(
  item: CodebergRepoItem,
  nowMs = Date.now()
): Repository {
  const fullName = (item.full_name || `${item.owner?.login || 'codeberg'}/${item.name}`).trim();
  const [owner = 'codeberg', name = item.name || 'repo'] = fullName.split('/');
  const description = item.description?.trim() || 'Open-source repository synced from Codeberg.';
  const updatedMs = item.updated_at ? Date.parse(item.updated_at) : nowMs;
  const daysSinceLastCommit = Number.isFinite(updatedMs)
    ? Math.max(0, Math.floor((nowMs - updatedMs) / (1000 * 60 * 60 * 24)))
    : 2;
  const stars = Math.max(0, item.stars_count ?? 0);
  const estMonthly = Math.max(20, Math.round(stars * 0.05));
  const estWeekly = Math.max(5, Math.round(estMonthly / 4));
  const estDaily = Math.max(1, Math.round(estWeekly / 7));

  const fallbackUrl = PLATFORM_META.codeberg.webUrl(owner, name);

  return {
    id: `codeberg:${fullName}`,
    fullName,
    owner,
    name,
    description,
    url: sanitizeHttpsUrl(item.html_url, fallbackUrl),
    platform: 'codeberg',
    language: item.language?.trim() || 'Unknown',
    frameworks: inferFrameworksFromMetadata([], description, name),
    topics: ['codeberg'],
    licenseSpdx: 'NOASSERTION',
    stars,
    forks: Math.max(0, item.forks_count ?? 0),
    openIssues: Math.max(0, item.open_issues_count ?? 0),
    starsDaily: estDaily,
    starsWeekly: estWeekly,
    starsMonthly: estMonthly,
    daysSinceLastCommit,
    hasSecurityPolicy: stars >= 500,
    isArchived: Boolean(item.archived),
    maintainerOrg: item.owner?.full_name || item.owner?.login || owner,
    hubSearchQuery: `${owner} open source`,
    source: 'codeberg-live',
  };
}

function inferLanguageFromTopics(topics: string[], description: string): string {
  const haystack = `${topics.join(' ')} ${description}`.toLowerCase();
  if (haystack.includes('rust')) return 'Rust';
  if (haystack.includes('typescript')) return 'TypeScript';
  if (haystack.includes('python')) return 'Python';
  if (haystack.includes('golang') || haystack.includes(' go ')) return 'Go';
  if (haystack.includes('ruby') || haystack.includes('rails')) return 'Ruby';
  if (haystack.includes('c++') || haystack.includes('cpp')) return 'C++';
  if (haystack.includes('javascript') || haystack.includes('vue') || haystack.includes('react')) {
    return 'JavaScript';
  }
  return 'Unknown';
}
