import type { Repository } from '../types/repo';
import {
  buildGitCloneCommands,
  buildGitForkCommands,
  sanitizeGitHubSlug,
  type CloneProtocol,
} from './repoWorkflow';

export type GitHubCliTool = 'git' | 'gh';
export type GitTransportProtocol = 'https' | 'ssh';

/**
 * Non-sensitive GitHub workflow preferences persisted to localStorage.
 * Tokens are intentionally excluded from this structure and kept only in
 * React memory (or server-side process.env.GITHUB_TOKEN).
 */
export interface GitHubConfig {
  cliTool: GitHubCliTool;
  gitProtocol: GitTransportProtocol;
  defaultForkOrg: string;
}

export const GITHUB_CONFIG_STORAGE_KEY = 'oss_radar_github_config_v1';

export const DEFAULT_GITHUB_CONFIG: GitHubConfig = {
  cliTool: 'git',
  gitProtocol: 'https',
  defaultForkOrg: '',
};

export function sanitizeGitHubConfig(raw: unknown): GitHubConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_GITHUB_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const cliTool: GitHubCliTool = obj.cliTool === 'gh' ? 'gh' : 'git';
  const gitProtocol: GitTransportProtocol = obj.gitProtocol === 'ssh' ? 'ssh' : 'https';
  const defaultForkOrg =
    typeof obj.defaultForkOrg === 'string' && obj.defaultForkOrg.trim()
      ? sanitizeGitHubSlug(obj.defaultForkOrg, '')
      : '';

  return {
    cliTool,
    gitProtocol,
    defaultForkOrg,
  };
}

/**
 * Validates that a user-supplied GitHub token contains safe header characters
 * (no whitespace or control characters) and meets minimum length.
 */
export function isValidGitHubTokenFormat(token: string): boolean {
  const trimmed = token.trim();
  if (trimmed.length < 10 || trimmed.length > 255) return false;
  return /^[A-Za-z0-9_=-]+$/.test(trimmed);
}

export function resolvePreferredCloneProtocol(config: GitHubConfig): CloneProtocol {
  if (config.cliTool === 'gh') return 'gh';
  return config.gitProtocol === 'ssh' ? 'ssh' : 'https';
}

export interface ConfiguredForkWorkflow {
  primaryCommand: string;
  primaryLabel: string;
  secondaryCommand: string;
  forkUrl: string;
  targetFullName: string;
  cliTool: GitHubCliTool;
}

/**
 * Builds fork CLI commands adapted to the user's configured tool (`gh` vs `git`)
 * and git transport protocol (`https` vs `ssh`).
 */
export function buildConfiguredForkWorkflow(
  repo: Pick<Repository, 'owner' | 'name' | 'fullName'> & {
    platform?: Repository['platform'];
    url?: string;
  },
  config: GitHubConfig,
  orgOverride?: string
): ConfiguredForkWorkflow {
  const effectiveOrg =
    orgOverride !== undefined ? orgOverride : config.defaultForkOrg;
  const baseFork = buildGitForkCommands(repo, effectiveOrg);
  const cloneCmds = buildGitCloneCommands(repo);
  const targetSlug = baseFork.targetOrgSlug || '<your-user>';
  const repoName = repo.name || repo.fullName.split('/').pop() || 'repo';

  if (config.cliTool === 'gh' && (baseFork.platform === 'github' || baseFork.platform === 'gitlab')) {
    return {
      primaryCommand: baseFork.ghForkCommand,
      primaryLabel: baseFork.platform === 'gitlab' ? 'GitLab CLI (glab)' : 'GitHub CLI (gh)',
      secondaryCommand: baseFork.upstreamRemoteCommand,
      forkUrl: baseFork.forkUrl,
      targetFullName: baseFork.targetFullName,
      cliTool: 'gh',
    };
  }

  const forkRemoteUrl =
    config.gitProtocol === 'ssh'
      ? `git@${baseFork.host}:${targetSlug}/${repoName}.git`
      : `https://${baseFork.host}/${targetSlug}/${repoName}.git`;

  const upstreamUrl =
    config.gitProtocol === 'ssh' ? cloneCmds.sshUrl : cloneCmds.httpsUrl;

  return {
    primaryCommand: `git clone ${forkRemoteUrl} && cd ${repoName} && git remote add upstream ${upstreamUrl}`,
    primaryLabel: `Git CLI (${config.gitProtocol.toUpperCase()})`,
    secondaryCommand: baseFork.ghForkCommand,
    forkUrl: baseFork.forkUrl,
    targetFullName: baseFork.targetFullName,
    cliTool: 'git',
  };
}

export function buildTokenAuthSnippet(config: GitHubConfig): string {
  if (config.cliTool === 'gh') {
    return 'echo "$GITHUB_TOKEN" | gh auth login --with-token';
  }
  return 'git config --global credential.helper store # uses GITHUB_TOKEN via HTTPS';
}
