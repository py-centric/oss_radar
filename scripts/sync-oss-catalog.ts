/**
 * Deterministic, zero-AI public repository & AI-policy catalog sync for OSS Radar.
 * Usage: bun run sync:data
 */

import fs from 'node:fs';
import path from 'node:path';
import { CURATED_REPOSITORIES as BASE_CURATED_REPOSITORIES } from '../src/data/repositories';
import type { AiPolicyStatus, RepoAiPolicy, Repository } from '../src/types/repo';

interface SyncedRepoPatch {
  stars?: number;
  forks?: number;
  openIssues?: number;
  daysSinceLastCommit?: number;
  isArchived?: boolean;
  aiPolicy?: RepoAiPolicy;
  advisoryCount?: number;
  syncedAt: string;
}

interface SyncedCatalogSnapshot {
  syncedAt: string;
  totalCatalog: number;
  reposUpdated: number;
  repos: Record<string, SyncedRepoPatch>;
}

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const SNAPSHOT_PATH = path.join(ROOT_DIR, 'src', 'data', 'syncedCatalogSnapshot.json');
const USER_AGENT = 'OSSRadar-DeterministicSync/1.0 (+https://github.com/py-centric/oss_radar)';

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': USER_AGENT,
    Accept: 'application/vnd.github+json',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

function classifyAiPolicyText(
  text: string,
  policyUrl: string,
  today: string
): RepoAiPolicy | null {
  const lower = text.toLowerCase();
  const mentionsAi =
    /\b(ai[- ]assisted|llm|copilot|chatgpt|claude|generative ai|ai[- ]generated|machine learning training)\b/i.test(
      lower
    );
  if (!mentionsAi) return null;

  let status: AiPolicyStatus = 'disclosure-required';
  let allowsAiPrs: boolean | null = true;
  let allowsModelTraining: boolean | null = null;
  let summary = 'Repository guidelines reference AI contribution handling.';

  if (
    /\b(no ai[- ]generated|ai[- ]generated.*prohibited|strictly human|ban.*ai|do not submit.*ai|no llm)\b/i.test(
      lower
    )
  ) {
    status = 'human-only';
    allowsAiPrs = false;
    summary = 'Detected explicit ban or strict restriction on AI-generated contributions in upstream guidelines.';
  } else if (
    /\b(opt[- ]out.*training|prohibit.*training|no model training|do not train)\b/i.test(lower)
  ) {
    status = 'no-training';
    allowsModelTraining = false;
    summary = 'Upstream documentation specifies restrictions or opt-out clauses for model training.';
  } else if (/\b(disclos|must state|declare.*ai|tag.*ai[- ]assisted)\b/i.test(lower)) {
    status = 'disclosure-required';
    allowsAiPrs = true;
    summary = 'Maintainers allow AI-assisted pull requests when tools are disclosed and human-reviewed.';
  } else if (/\b(welcome ai|ai[- ]friendly|ai tools allowed)\b/i.test(lower)) {
    status = 'ai-friendly';
    allowsAiPrs = true;
    summary = 'Maintainers explicitly welcome AI-assisted contributions under standard review.';
  }

  return {
    status,
    summary,
    allowsAiPrs,
    allowsModelTraining,
    policyUrl,
    verifiedAt: today,
  };
}

async function fetchTextSafe(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchRepoMetadata(repo: Repository, today: string): Promise<SyncedRepoPatch | null> {
  const platform = repo.platform ?? 'github';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    if (platform === 'github') {
      const res = await fetch(`https://api.github.com/repos/${repo.fullName}`, {
        headers: githubHeaders(),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        stargazers_count?: number;
        forks_count?: number;
        open_issues_count?: number;
        pushed_at?: string;
        archived?: boolean;
        default_branch?: string;
      };
      const daysSinceLastCommit = data.pushed_at
        ? Math.max(0, Math.floor((Date.now() - new Date(data.pushed_at).getTime()) / 86400000))
        : repo.daysSinceLastCommit;

      const branch = data.default_branch ?? 'main';
      let aiPolicy: RepoAiPolicy | undefined;
      for (const relPath of ['AI_POLICY.md', 'CONTRIBUTING.md', '.github/CONTRIBUTING.md']) {
        const rawUrl = `https://raw.githubusercontent.com/${repo.fullName}/${branch}/${relPath}`;
        const raw = await fetchTextSafe(rawUrl);
        if (raw) {
          const parsed = classifyAiPolicyText(
            raw,
            `https://github.com/${repo.fullName}/blob/${branch}/${relPath}`,
            today
          );
          if (parsed) {
            aiPolicy = parsed;
            break;
          }
        }
      }

      return {
        stars: typeof data.stargazers_count === 'number' ? data.stargazers_count : repo.stars,
        forks: typeof data.forks_count === 'number' ? data.forks_count : repo.forks,
        openIssues:
          typeof data.open_issues_count === 'number' ? data.open_issues_count : repo.openIssues,
        daysSinceLastCommit,
        isArchived: typeof data.archived === 'boolean' ? data.archived : repo.isArchived,
        ...(aiPolicy ? { aiPolicy } : {}),
        syncedAt: new Date().toISOString(),
      };
    }

    if (platform === 'codeberg') {
      const res = await fetch(`https://codeberg.org/api/v1/repos/${repo.fullName}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        stars_count?: number;
        forks_count?: number;
        open_issues_count?: number;
        updated_at?: string;
        archived?: boolean;
      };
      const daysSinceLastCommit = data.updated_at
        ? Math.max(0, Math.floor((Date.now() - new Date(data.updated_at).getTime()) / 86400000))
        : repo.daysSinceLastCommit;
      return {
        stars: typeof data.stars_count === 'number' ? data.stars_count : repo.stars,
        forks: typeof data.forks_count === 'number' ? data.forks_count : repo.forks,
        openIssues:
          typeof data.open_issues_count === 'number' ? data.open_issues_count : repo.openIssues,
        daysSinceLastCommit,
        isArchived: typeof data.archived === 'boolean' ? data.archived : repo.isArchived,
        syncedAt: new Date().toISOString(),
      };
    }

    if (platform === 'gitlab') {
      const encoded = encodeURIComponent(repo.fullName);
      const res = await fetch(`https://gitlab.com/api/v4/projects/${encoded}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        star_count?: number;
        forks_count?: number;
        open_issues_count?: number;
        last_activity_at?: string;
        archived?: boolean;
      };
      const daysSinceLastCommit = data.last_activity_at
        ? Math.max(0, Math.floor((Date.now() - new Date(data.last_activity_at).getTime()) / 86400000))
        : repo.daysSinceLastCommit;
      return {
        stars: typeof data.star_count === 'number' ? data.star_count : repo.stars,
        forks: typeof data.forks_count === 'number' ? data.forks_count : repo.forks,
        openIssues:
          typeof data.open_issues_count === 'number' ? data.open_issues_count : repo.openIssues,
        daysSinceLastCommit,
        isArchived: typeof data.archived === 'boolean' ? data.archived : repo.isArchived,
        syncedAt: new Date().toISOString(),
      };
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function main(): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  let previous: Partial<SyncedCatalogSnapshot> = {};
  if (fs.existsSync(SNAPSHOT_PATH)) {
    try {
      previous = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
    } catch {
      previous = {};
    }
  }

  const nextRepos: Record<string, SyncedRepoPatch> = { ...(previous.repos ?? {}) };
  let updated = 0;

  for (const repo of BASE_CURATED_REPOSITORIES) {
    const patch = await fetchRepoMetadata(repo, today);
    if (patch) {
      nextRepos[repo.id] = patch;
      updated += 1;
    }
  }

  const snapshot: SyncedCatalogSnapshot = {
    syncedAt: new Date().toISOString(),
    totalCatalog: BASE_CURATED_REPOSITORIES.length,
    reposUpdated: updated,
    repos: nextRepos,
  };

  fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  console.log(
    `[oss-radar sync:data] complete: ${updated}/${BASE_CURATED_REPOSITORIES.length} upstream repos refreshed deterministically (zero AI calls).`
  );
}

void main();
