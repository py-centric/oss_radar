import type {
  AiPolicyStatus,
  EcosystemPolicy,
  PolicyRuleAction,
  RepoAiPolicy,
  Repository,
} from '../types/repo';

export const AI_POLICY_STATUSES: AiPolicyStatus[] = [
  'ai-friendly',
  'disclosure-required',
  'human-only',
  'no-training',
  'unspecified',
];

export interface AiPolicyMeta {
  status: AiPolicyStatus;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
}

export const AI_POLICY_META: Record<AiPolicyStatus, AiPolicyMeta> = {
  'ai-friendly': {
    status: 'ai-friendly',
    label: 'AI-Friendly',
    shortLabel: 'AI-Friendly',
    description:
      'Maintainers welcome AI-assisted contributions with standard code review and test verification.',
    badgeClass:
      'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
  },
  'disclosure-required': {
    status: 'disclosure-required',
    label: 'Disclosure Required',
    shortLabel: 'Disclosure Req.',
    description:
      'AI-assisted PRs are permitted only when tools/models are disclosed and human-reviewed by the author.',
    badgeClass:
      'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70',
  },
  'human-only': {
    status: 'human-only',
    label: 'Human-Only / No AI PRs',
    shortLabel: 'No AI PRs',
    description:
      'Upstream maintainers prohibit or heavily restrict LLM-generated pull requests and automated patches.',
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
  },
  'no-training': {
    status: 'no-training',
    label: 'No AI Training / Restricted',
    shortLabel: 'No Training',
    description:
      'Repository terms or dual-licensing restrict commercial AI model training or synthetic redistribution.',
    badgeClass:
      'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70',
  },
  unspecified: {
    status: 'unspecified',
    label: 'Unspecified',
    shortLabel: 'Unspecified',
    description:
      'No formal AI contribution or model-training policy has been published in repository governance docs.',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700',
  },
};

export const DEFAULT_AI_POLICY_RULES: Record<AiPolicyStatus, PolicyRuleAction> = {
  'ai-friendly': 'allow',
  'disclosure-required': 'allow',
  'human-only': 'review',
  'no-training': 'review',
  unspecified: 'allow',
};

export const DEFAULT_AI_POLICY_STATEMENT =
  'PyCentric AI Policy: Upstream repository AI contribution rules are strictly respected. Every AI-assisted patch requires human review, test verification, and explicit disclosure when required; proprietary code and data are excluded from external free/open model routers.';

const FALLBACK_AI_POLICY: RepoAiPolicy = {
  status: 'unspecified',
  summary:
    'No formal upstream AI contribution or model-training policy recorded yet; inspect repository CONTRIBUTING.md before submitting AI-assisted changes.',
  allowsAiPrs: null,
  allowsModelTraining: null,
};

/**
 * Resolves the effective AI contribution and training policy metadata for a repository.
 */
export function getRepoAiPolicy(repo: Repository): RepoAiPolicy {
  return repo.aiPolicy ?? FALLBACK_AI_POLICY;
}

/**
 * Returns complete AI policy governance rules merged with defaults for legacy policies.
 */
export function getPolicyAiRules(
  policy: EcosystemPolicy
): Record<AiPolicyStatus, PolicyRuleAction> {
  return {
    ...DEFAULT_AI_POLICY_RULES,
    ...(policy.aiPolicyRules ?? {}),
  };
}
