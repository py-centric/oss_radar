import type { CompatibilityStatus, EcosystemPolicy, Repository } from '../types/repo';
import { computeContributorAndPrMetrics } from './contributorMetrics';
import {
  evaluateRepoCompatibility,
  formatCompactNumber,
  getCommitVelocity,
  type EvaluatedRepository,
} from './ecosystem';
import { getRepoPlatform, PLATFORM_META } from './platforms';

export type WebhookProvider = 'slack' | 'teams';
export type WebhookMatchPolicy = 'adopt-only' | 'adopt-and-review';

/**
 * Non-sensitive webhook subscription rule persisted to localStorage.
 * Secret webhook URLs are strictly excluded from persisted configuration
 * and kept only in React session memory or server-side environment variables.
 */
export interface WebhookSubscription {
  id: string;
  name: string;
  provider: WebhookProvider;
  channelLabel: string;
  enabled: boolean;
  matchPolicy: WebhookMatchPolicy;
  minStars: number;
  notifyOnSync: boolean;
  includeRiskScores: boolean;
  useServerSecret: boolean;
  createdAt: string;
}

export interface WebhookAlertRepoPayload {
  id: string;
  fullName: string;
  url: string;
  platformLabel: string;
  language: string;
  licenseSpdx: string;
  complianceStatus: CompatibilityStatus;
  stars: number;
  weeklyCommits: number;
  busFactor: number;
  maintainerRiskScore: number;
  bdflName: string | null;
}

export interface WebhookDeliveryLogEntry {
  id: string;
  subscriptionId: string;
  subscriptionName: string;
  provider: WebhookProvider;
  trigger: 'sync-discovery' | 'test';
  status: 'delivered' | 'simulated' | 'failed';
  matchedCount: number;
  detail: string;
  timestamp: string;
}

export const WEBHOOKS_STORAGE_KEY = 'oss_radar_webhooks_v1';

export const DEFAULT_WEBHOOK_SUBSCRIPTIONS: WebhookSubscription[] = [
  {
    id: 'wh-slack-ospo',
    name: 'OSPO Discovery Feed',
    provider: 'slack',
    channelLabel: '#oss-compliance-alerts',
    enabled: true,
    matchPolicy: 'adopt-only',
    minStars: 5000,
    notifyOnSync: true,
    includeRiskScores: true,
    useServerSecret: false,
    createdAt: '2026-12-01',
  },
  {
    id: 'wh-teams-arch',
    name: 'Architecture Review Channel',
    provider: 'teams',
    channelLabel: 'Platform Architecture · Teams',
    enabled: false,
    matchPolicy: 'adopt-and-review',
    minStars: 10000,
    notifyOnSync: true,
    includeRiskScores: true,
    useServerSecret: false,
    createdAt: '2026-12-01',
  },
];

const SLACK_ALLOWED_HOSTS = new Set(['hooks.slack.com', 'hooks.slack-gov.com']);
const TEAMS_ALLOWED_HOST_SUFFIXES = [
  '.webhook.office.com',
  '.logic.azure.com',
  '.api.powerplatform.com',
];

const PRIVATE_OR_LOOPBACK_HOST_PATTERN =
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.|0\.0\.0\.0|\[::1\]|::1)/i;

export interface WebhookUrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  error?: string;
}

/**
 * Strictly validates Slack or Microsoft Teams incoming webhook URLs against an
 * explicit HTTPS domain allowlist, blocking loopback, private networks, credentials,
 * non-standard ports, and arbitrary hosts.
 */
export function validateWebhookUrl(
  rawUrl: string,
  provider: WebhookProvider
): WebhookUrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Webhook URL is required.' };
  }
  if (trimmed.length > 512) {
    return { valid: false, error: 'Webhook URL exceeds maximum allowed length (512 chars).' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Enter a valid HTTPS webhook URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Webhook URL must use HTTPS.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Webhook URL must not include embedded credentials.' };
  }

  if (parsed.port && parsed.port !== '443') {
    return { valid: false, error: 'Webhook URL must use the standard HTTPS port (443).' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || PRIVATE_OR_LOOPBACK_HOST_PATTERN.test(host)) {
    return { valid: false, error: 'Local or private network addresses are not permitted.' };
  }

  if (provider === 'slack') {
    if (!SLACK_ALLOWED_HOSTS.has(host)) {
      return {
        valid: false,
        error: 'Slack webhooks must point to https://hooks.slack.com/services/...',
      };
    }
    if (!parsed.pathname.startsWith('/services/') || parsed.pathname.length < 20) {
      return {
        valid: false,
        error: 'Slack webhook path must start with /services/ and include a valid workspace path.',
      };
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  }

  // Microsoft Teams (Classic Incoming Webhooks or Power Automate Workflows)
  const matchesTeamsSuffix = TEAMS_ALLOWED_HOST_SUFFIXES.some(
    (suffix) => host.endsWith(suffix) && host.length > suffix.length + 1
  );
  if (!matchesTeamsSuffix) {
    return {
      valid: false,
      error:
        'Microsoft Teams webhooks must use an official *.webhook.office.com, *.logic.azure.com, or *.api.powerplatform.com HTTPS endpoint.',
    };
  }
  if (parsed.pathname.length < 10) {
    return { valid: false, error: 'Microsoft Teams webhook URL path is incomplete.' };
  }
  return { valid: true, normalizedUrl: parsed.toString() };
}

export function maskWebhookUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const firstSegment = segments[0] ?? '';
    return `https://${parsed.hostname}/${firstSegment}/••••••••`;
  } catch {
    return '••••••••';
  }
}

export function sanitizeWebhookSubscriptions(raw: unknown): WebhookSubscription[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_WEBHOOK_SUBSCRIPTIONS.map((item) => ({ ...item }));
  }

  const cleaned: WebhookSubscription[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const provider: WebhookProvider = obj.provider === 'teams' ? 'teams' : 'slack';
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim().slice(0, 64)
        : `wh-${provider}-${cleaned.length + 1}`;
    const name =
      typeof obj.name === 'string' && obj.name.trim()
        ? obj.name.trim().slice(0, 80)
        : `${provider === 'slack' ? 'Slack' : 'Teams'} Alert`;
    const channelLabel =
      typeof obj.channelLabel === 'string' && obj.channelLabel.trim()
        ? obj.channelLabel.trim().slice(0, 80)
        : provider === 'slack'
        ? '#oss-alerts'
        : 'Engineering Channel';
    const matchPolicy: WebhookMatchPolicy =
      obj.matchPolicy === 'adopt-and-review' ? 'adopt-and-review' : 'adopt-only';
    const rawMinStars = Number(obj.minStars);
    const minStars =
      Number.isFinite(rawMinStars) && rawMinStars >= 0
        ? Math.min(250000, Math.round(rawMinStars))
        : 0;

    cleaned.push({
      id,
      name,
      provider,
      channelLabel,
      enabled: Boolean(obj.enabled),
      matchPolicy,
      minStars,
      notifyOnSync: obj.notifyOnSync !== false,
      includeRiskScores: obj.includeRiskScores !== false,
      useServerSecret: Boolean(obj.useServerSecret),
      createdAt:
        typeof obj.createdAt === 'string' && obj.createdAt
          ? obj.createdAt.slice(0, 20)
          : new Date().toISOString().slice(0, 10),
    });
  }

  return cleaned.slice(0, 12);
}

/**
 * Evaluates newly discovered repositories against both the active EcosystemPolicy
 * and a specific webhook subscription's match criteria.
 */
export function selectWebhookMatchingRepos(
  discoveredRepos: Repository[],
  policy: EcosystemPolicy,
  subscription: WebhookSubscription
): WebhookAlertRepoPayload[] {
  const matched: WebhookAlertRepoPayload[] = [];

  for (const repo of discoveredRepos) {
    if (repo.stars < subscription.minStars) continue;
    const evaluation = evaluateRepoCompatibility(repo, policy);
    const statusMatches =
      subscription.matchPolicy === 'adopt-only'
        ? evaluation.status === 'adopt'
        : evaluation.status === 'adopt' || evaluation.status === 'review';

    if (!statusMatches) continue;

    const contrib = computeContributorAndPrMetrics(repo);
    matched.push({
      id: repo.id,
      fullName: repo.fullName,
      url: repo.url,
      platformLabel: PLATFORM_META[getRepoPlatform(repo)].label,
      language: repo.language,
      licenseSpdx: repo.licenseSpdx,
      complianceStatus: evaluation.status,
      stars: repo.stars,
      weeklyCommits: getCommitVelocity(repo),
      busFactor: contrib.governance.busFactor,
      maintainerRiskScore: contrib.riskScore,
      bdflName:
        contrib.governance.bdfl?.status === 'active'
          ? contrib.governance.bdfl.name
          : null,
    });
  }

  return matched.slice(0, 10);
}

export function evaluatedReposToAlertPayloads(
  evaluatedRepos: EvaluatedRepository[],
  limit = 3
): WebhookAlertRepoPayload[] {
  return evaluatedRepos.slice(0, limit).map(({ repo, evaluation }) => {
    const contrib = computeContributorAndPrMetrics(repo);
    return {
      id: repo.id,
      fullName: repo.fullName,
      url: repo.url,
      platformLabel: PLATFORM_META[getRepoPlatform(repo)].label,
      language: repo.language,
      licenseSpdx: repo.licenseSpdx,
      complianceStatus: evaluation.status,
      stars: repo.stars,
      weeklyCommits: getCommitVelocity(repo),
      busFactor: contrib.governance.busFactor,
      maintainerRiskScore: contrib.riskScore,
      bdflName:
        contrib.governance.bdfl?.status === 'active'
          ? contrib.governance.bdfl.name
          : null,
    };
  });
}

/**
 * Formats a Slack Incoming Webhook Block Kit payload.
 */
export function buildSlackAlertPayload(params: {
  organizationName: string;
  channelLabel: string;
  trigger: 'sync-discovery' | 'test';
  repositories: WebhookAlertRepoPayload[];
  includeRiskScores: boolean;
}): Record<string, unknown> {
  const headline =
    params.trigger === 'test'
      ? `OSS Radar Test Alert · ${params.organizationName}`
      : `OSS Radar: ${params.repositories.length} new policy-matching ${
          params.repositories.length === 1 ? 'repository' : 'repositories'
        } discovered`;

  const blocks: Array<Record<string, unknown>> = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: headline.slice(0, 150),
        emoji: false,
      },
    },
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `*Organization:* ${params.organizationName}  |  *Target:* ${params.channelLabel}`,
        },
      ],
    },
  ];

  for (const repo of params.repositories.slice(0, 8)) {
    const riskSuffix = params.includeRiskScores
      ? ` · Bus Factor ${repo.busFactor} · Risk ${repo.maintainerRiskScore}/100${
          repo.bdflName ? ` · BDFL: ${repo.bdflName}` : ''
        }`
      : '';
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*<${repo.url}|${repo.fullName}>* (${repo.platformLabel})\n\`${repo.licenseSpdx}\` · ${repo.language} · *${repo.complianceStatus.toUpperCase()}* · ${formatCompactNumber(repo.stars)} stars · ${repo.weeklyCommits} commits/wk${riskSuffix}`,
      },
    });
  }

  return {
    text: headline,
    blocks,
  };
}

/**
 * Formats a Microsoft Teams Adaptive Card webhook payload (compatible with
 * Power Automate Workflows and Teams Incoming Webhooks).
 */
export function buildTeamsAlertPayload(params: {
  organizationName: string;
  channelLabel: string;
  trigger: 'sync-discovery' | 'test';
  repositories: WebhookAlertRepoPayload[];
  includeRiskScores: boolean;
}): Record<string, unknown> {
  const headline =
    params.trigger === 'test'
      ? `OSS Radar Test Alert - ${params.organizationName}`
      : `OSS Radar: ${params.repositories.length} new policy-matching ${
          params.repositories.length === 1 ? 'repository' : 'repositories'
        } discovered`;

  const factSets = params.repositories.slice(0, 8).map((repo) => {
    const facts: Array<{ title: string; value: string }> = [
      { title: 'Repository', value: `${repo.fullName} (${repo.platformLabel})` },
      { title: 'Compliance', value: `${repo.complianceStatus.toUpperCase()} · ${repo.licenseSpdx}` },
      {
        title: 'Adoption',
        value: `${formatCompactNumber(repo.stars)} stars · ${repo.weeklyCommits} commits/wk · ${repo.language}`,
      },
    ];
    if (params.includeRiskScores) {
      facts.push({
        title: 'Governance Risk',
        value: `Risk ${repo.maintainerRiskScore}/100 · Bus Factor ${repo.busFactor}${
          repo.bdflName ? ` · BDFL: ${repo.bdflName}` : ''
        }`,
      });
    }
    return {
      type: 'FactSet',
      separator: true,
      facts,
    };
  });

  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          body: [
            {
              type: 'TextBlock',
              size: 'Medium',
              weight: 'Bolder',
              text: headline,
              wrap: true,
            },
            {
              type: 'TextBlock',
              isSubtle: true,
              spacing: 'None',
              text: `${params.organizationName} · ${params.channelLabel}`,
              wrap: true,
            },
            ...factSets,
          ],
        },
      },
    ],
  };
}
