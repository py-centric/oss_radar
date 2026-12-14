import type {
  EcosystemPolicy,
  LicenseCategory,
  PolicyAuditReport,
  PolicyHardeningPatch,
  PolicyHardeningRecommendation,
  PolicyRuleAction,
  RiskToleranceLevel,
} from '../types/repo';

const VALID_ACTIONS = new Set<PolicyRuleAction>(['allow', 'review', 'block']);
const VALID_CATEGORIES = new Set<LicenseCategory>([
  'permissive',
  'weak-copyleft',
  'strong-copyleft',
  'source-available',
  'unknown',
]);
const VALID_RISK_LEVELS = new Set(['low', 'moderate', 'elevated', 'high']);
const VALID_FINDING_STATUS = new Set(['aligned', 'caution', 'exposure']);
const VALID_PRIORITIES = new Set(['high', 'medium', 'low']);
export const VALID_RISK_TOLERANCES = new Set<RiskToleranceLevel>([
  'conservative',
  'balanced',
  'permissive',
]);

export function sanitizeHardeningPatch(raw: unknown): PolicyHardeningPatch {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const obj = raw as Record<string, unknown>;
  const patch: PolicyHardeningPatch = {};

  if (obj.licenseRules && typeof obj.licenseRules === 'object' && !Array.isArray(obj.licenseRules)) {
    const cleanRules: Partial<Record<LicenseCategory, PolicyRuleAction>> = {};
    for (const [cat, action] of Object.entries(obj.licenseRules as Record<string, unknown>)) {
      if (
        VALID_CATEGORIES.has(cat as LicenseCategory) &&
        typeof action === 'string' &&
        VALID_ACTIONS.has(action as PolicyRuleAction)
      ) {
        cleanRules[cat as LicenseCategory] = action as PolicyRuleAction;
      }
    }
    if (Object.keys(cleanRules).length > 0) {
      patch.licenseRules = cleanRules;
    }
  }

  if (typeof obj.minStars === 'number' && Number.isFinite(obj.minStars) && obj.minStars >= 0) {
    patch.minStars = Math.min(250000, Math.round(obj.minStars));
  }

  if (
    typeof obj.maxDaysSinceCommit === 'number' &&
    Number.isFinite(obj.maxDaysSinceCommit) &&
    obj.maxDaysSinceCommit >= 1
  ) {
    patch.maxDaysSinceCommit = Math.min(365, Math.max(1, Math.round(obj.maxDaysSinceCommit)));
  }

  if (typeof obj.requireSecurityPolicy === 'boolean') {
    patch.requireSecurityPolicy = obj.requireSecurityPolicy;
  }

  return patch;
}

export function applyPolicyHardeningPatch(
  policy: EcosystemPolicy,
  patch: PolicyHardeningPatch
): EcosystemPolicy {
  const safePatch = sanitizeHardeningPatch(patch);
  return {
    ...policy,
    licenseRules: {
      ...policy.licenseRules,
      ...(safePatch.licenseRules ?? {}),
    },
    minStars: safePatch.minStars !== undefined ? safePatch.minStars : policy.minStars,
    maxDaysSinceCommit:
      safePatch.maxDaysSinceCommit !== undefined
        ? safePatch.maxDaysSinceCommit
        : policy.maxDaysSinceCommit,
    requireSecurityPolicy:
      safePatch.requireSecurityPolicy !== undefined
        ? safePatch.requireSecurityPolicy
        : policy.requireSecurityPolicy,
  };
}

export function describePolicyPatchChanges(
  policy: EcosystemPolicy,
  patch: PolicyHardeningPatch,
  categoryLabels: Record<LicenseCategory, string>
): string[] {
  const changes: string[] = [];
  const safePatch = sanitizeHardeningPatch(patch);

  if (safePatch.licenseRules) {
    for (const [cat, nextAction] of Object.entries(safePatch.licenseRules) as Array<
      [LicenseCategory, PolicyRuleAction]
    >) {
      const current = policy.licenseRules[cat];
      if (current !== nextAction) {
        changes.push(`${categoryLabels[cat]}: ${current} → ${nextAction}`);
      }
    }
  }

  if (safePatch.minStars !== undefined && safePatch.minStars !== policy.minStars) {
    changes.push(
      `Min stars: ${policy.minStars.toLocaleString('en-US')} → ${safePatch.minStars.toLocaleString('en-US')}`
    );
  }

  if (
    safePatch.maxDaysSinceCommit !== undefined &&
    safePatch.maxDaysSinceCommit !== policy.maxDaysSinceCommit
  ) {
    changes.push(`Max commit age: ${policy.maxDaysSinceCommit}d → ${safePatch.maxDaysSinceCommit}d`);
  }

  if (
    safePatch.requireSecurityPolicy !== undefined &&
    safePatch.requireSecurityPolicy !== policy.requireSecurityPolicy
  ) {
    changes.push(
      `SECURITY.md required: ${policy.requireSecurityPolicy ? 'Yes' : 'No'} → ${
        safePatch.requireSecurityPolicy ? 'Yes' : 'No'
      }`
    );
  }

  return changes;
}

export function normalizeAuditReportPayload(
  raw: unknown,
  policy: EcosystemPolicy,
  modelName: string
): PolicyAuditReport | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const data = raw as Record<string, unknown>;

  const overallRiskLevel =
    typeof data.overallRiskLevel === 'string' && VALID_RISK_LEVELS.has(data.overallRiskLevel)
      ? (data.overallRiskLevel as PolicyAuditReport['overallRiskLevel'])
      : 'moderate';

  const rawScore = typeof data.hardeningScore === 'number' ? data.hardeningScore : 65;
  const hardeningScore = Math.max(0, Math.min(100, Math.round(rawScore)));

  const executiveSummary =
    typeof data.executiveSummary === 'string' && data.executiveSummary.trim().length > 0
      ? data.executiveSummary.trim()
      : 'Compliance audit completed against the selected organization risk tolerance.';

  const rawFindings = Array.isArray(data.licenseFindings) ? data.licenseFindings : [];
  const licenseFindings: PolicyAuditReport['licenseFindings'] = [];
  const seenCategories = new Set<LicenseCategory>();

  for (const item of rawFindings) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const cat = entry.category as LicenseCategory;
    if (!VALID_CATEGORIES.has(cat) || seenCategories.has(cat)) continue;
    seenCategories.add(cat);
    const status =
      typeof entry.status === 'string' && VALID_FINDING_STATUS.has(entry.status)
        ? (entry.status as 'aligned' | 'caution' | 'exposure')
        : 'caution';
    const assessment =
      typeof entry.assessment === 'string' && entry.assessment.trim().length > 0
        ? entry.assessment.trim()
        : 'Review license obligation scope before commercial deployment.';
    licenseFindings.push({
      category: cat,
      currentAction: policy.licenseRules[cat],
      status,
      assessment,
    });
  }

  const rawRecs = Array.isArray(data.recommendations) ? data.recommendations : [];
  const recommendations: PolicyHardeningRecommendation[] = [];

  rawRecs.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    const title =
      typeof rec.title === 'string' && rec.title.trim().length > 0
        ? rec.title.trim()
        : `Policy hardening rule #${idx + 1}`;
    const priority =
      typeof rec.priority === 'string' && VALID_PRIORITIES.has(rec.priority)
        ? (rec.priority as 'high' | 'medium' | 'low')
        : 'medium';
    const rationale =
      typeof rec.rationale === 'string' && rec.rationale.trim().length > 0
        ? rec.rationale.trim()
        : 'Tightens compliance enforcement across tracked repositories.';
    const impactSummary =
      typeof rec.impactSummary === 'string' && rec.impactSummary.trim().length > 0
        ? rec.impactSummary.trim()
        : 'Updates active ecosystem rules immediately.';
    const patch = sanitizeHardeningPatch(rec.patch);

    recommendations.push({
      id:
        typeof rec.id === 'string' && rec.id.trim().length > 0
          ? rec.id.trim()
          : `rec-${idx + 1}`,
      title,
      priority,
      rationale,
      impactSummary,
      patch,
    });
  });

  return {
    overallRiskLevel,
    hardeningScore,
    executiveSummary,
    licenseFindings,
    recommendations,
    auditedAt: new Date().toISOString(),
    model: modelName,
  };
}
