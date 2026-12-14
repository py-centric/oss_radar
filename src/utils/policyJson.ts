import { AI_POLICY_STATUSES } from '../data/aiPolicies';
import type {
  AiPolicyStatus,
  EcosystemPolicy,
  LicenseCategory,
  PolicyRuleAction,
} from '../types/repo';
import { sanitizeAutoTriageRules } from './triageRules';

export interface PolicyExportEnvelope {
  schemaVersion: 1;
  exportedAt: string;
  policy: EcosystemPolicy;
}

const VALID_ACTIONS = new Set<PolicyRuleAction>(['allow', 'review', 'block']);
const LICENSE_CATEGORIES: LicenseCategory[] = [
  'permissive',
  'weak-copyleft',
  'strong-copyleft',
  'source-available',
  'unknown',
];

export function serializePolicyToJson(
  policy: EcosystemPolicy,
  exportedAt = new Date().toISOString()
): string {
  const envelope: PolicyExportEnvelope = {
    schemaVersion: 1,
    exportedAt,
    policy,
  };
  return JSON.stringify(envelope, null, 2);
}

export type PolicyImportResult =
  | { ok: true; policy: EcosystemPolicy }
  | { ok: false; error: string };

export function parseAndValidatePolicyJson(rawText: string): PolicyImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'Invalid JSON file. Please upload a properly formatted .json compliance policy.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'Policy JSON must be an object containing organization compliance rules.',
    };
  }

  const root = parsed as Record<string, unknown>;
  const candidate =
    root.policy && typeof root.policy === 'object' && !Array.isArray(root.policy)
      ? (root.policy as Record<string, unknown>)
      : root;

  if (
    typeof candidate.organizationName !== 'string' ||
    candidate.organizationName.trim().length === 0
  ) {
    return {
      ok: false,
      error: 'Missing or invalid "organizationName" string in policy JSON.',
    };
  }

  if (
    !Array.isArray(candidate.preferredLanguages) ||
    !candidate.preferredLanguages.every((v) => typeof v === 'string' && v.trim().length > 0)
  ) {
    return {
      ok: false,
      error: '"preferredLanguages" must be an array of language strings.',
    };
  }

  if (
    !Array.isArray(candidate.preferredFrameworks) ||
    !candidate.preferredFrameworks.every((v) => typeof v === 'string' && v.trim().length > 0)
  ) {
    return {
      ok: false,
      error: '"preferredFrameworks" must be an array of framework strings.',
    };
  }

  if (
    !candidate.licenseRules ||
    typeof candidate.licenseRules !== 'object' ||
    Array.isArray(candidate.licenseRules)
  ) {
    return {
      ok: false,
      error: 'Missing "licenseRules" object defining allow, review, or block actions.',
    };
  }

  const rawRules = candidate.licenseRules as Record<string, unknown>;
  const validatedRules = {} as Record<LicenseCategory, PolicyRuleAction>;

  for (const category of LICENSE_CATEGORIES) {
    const val = rawRules[category];
    if (typeof val !== 'string' || !VALID_ACTIONS.has(val as PolicyRuleAction)) {
      return {
        ok: false,
        error: `Invalid or missing rule for license category "${category}". Expected "allow", "review", or "block".`,
      };
    }
    validatedRules[category] = val as PolicyRuleAction;
  }

  if (
    typeof candidate.minStars !== 'number' ||
    !Number.isFinite(candidate.minStars) ||
    candidate.minStars < 0
  ) {
    return {
      ok: false,
      error: '"minStars" must be a non-negative number.',
    };
  }

  if (
    typeof candidate.maxDaysSinceCommit !== 'number' ||
    !Number.isFinite(candidate.maxDaysSinceCommit) ||
    candidate.maxDaysSinceCommit < 1
  ) {
    return {
      ok: false,
      error: '"maxDaysSinceCommit" must be a number greater than or equal to 1.',
    };
  }

  if (typeof candidate.requireSecurityPolicy !== 'boolean') {
    return {
      ok: false,
      error: '"requireSecurityPolicy" must be a boolean.',
    };
  }

  const autoTriageRules = Array.isArray(candidate.autoTriageRules)
    ? sanitizeAutoTriageRules(candidate.autoTriageRules)
    : undefined;

  let aiPolicyRules: Record<AiPolicyStatus, PolicyRuleAction> | undefined;
  if (candidate.aiPolicyRules !== undefined) {
    if (
      !candidate.aiPolicyRules ||
      typeof candidate.aiPolicyRules !== 'object' ||
      Array.isArray(candidate.aiPolicyRules)
    ) {
      return {
        ok: false,
        error: '"aiPolicyRules" must be an object mapping AI policy statuses to allow, review, or block.',
      };
    }
    const rawAiRules = candidate.aiPolicyRules as Record<string, unknown>;
    const parsedAiRules = {} as Record<AiPolicyStatus, PolicyRuleAction>;
    for (const status of AI_POLICY_STATUSES) {
      const val = rawAiRules[status];
      if (typeof val !== 'string' || !VALID_ACTIONS.has(val as PolicyRuleAction)) {
        return {
          ok: false,
          error: `Invalid or missing rule for AI policy status "${status}". Expected "allow", "review", or "block".`,
        };
      }
      parsedAiRules[status] = val as PolicyRuleAction;
    }
    aiPolicyRules = parsedAiRules;
  }

  let aiPolicyStatement: string | undefined;
  if (candidate.aiPolicyStatement !== undefined) {
    if (typeof candidate.aiPolicyStatement !== 'string') {
      return {
        ok: false,
        error: '"aiPolicyStatement" must be a string when provided.',
      };
    }
    const trimmedStatement = candidate.aiPolicyStatement.trim();
    if (trimmedStatement.length > 0) {
      aiPolicyStatement = trimmedStatement;
    }
  }

  return {
    ok: true,
    policy: {
      organizationName: candidate.organizationName.trim(),
      preferredLanguages: Array.from(
        new Set(candidate.preferredLanguages.map((s) => s.trim()))
      ),
      preferredFrameworks: Array.from(
        new Set(candidate.preferredFrameworks.map((s) => s.trim()))
      ),
      licenseRules: validatedRules,
      minStars: Math.round(candidate.minStars),
      maxDaysSinceCommit: Math.round(candidate.maxDaysSinceCommit),
      requireSecurityPolicy: candidate.requireSecurityPolicy,
      ...(aiPolicyRules ? { aiPolicyRules } : {}),
      ...(aiPolicyStatement ? { aiPolicyStatement } : {}),
      ...(autoTriageRules ? { autoTriageRules } : {}),
    },
  };
}
