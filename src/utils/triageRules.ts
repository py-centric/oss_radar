import { LICENSE_CATEGORY_LABELS } from '../data/licenses';
import type {
  AutoTriageAction,
  AutoTriageRule,
  EcosystemPolicy,
  LicenseCategory,
  Repository,
  ShortlistDecision,
  ShortlistEntry,
  TriageStarMetric,
  TriageStarOperator,
} from '../types/repo';
import {
  evaluateRepoCompatibility,
  getStarGrowth30dPct,
  type EvaluatedRepository,
} from './ecosystem';

const VALID_LICENSE_CATEGORIES = new Set<LicenseCategory>([
  'permissive',
  'weak-copyleft',
  'strong-copyleft',
  'source-available',
  'unknown',
]);

export const DEFAULT_AUTO_TRIAGE_RULES: AutoTriageRule[] = [
  {
    id: 'triage-block-copyleft',
    name: 'Auto-Reject Strong Copyleft & Source-Available',
    enabled: true,
    action: 'reject',
    licenseCategories: ['strong-copyleft', 'source-available'],
    starGrowthMetric: 'starGrowth30dPct',
    starGrowthOperator: 'any',
    starGrowthThreshold: 0,
    noteTemplate: 'Auto-rejected by triage rule: license category is restricted for commercial distribution.',
  },
  {
    id: 'triage-fast-permissive',
    name: 'Auto-Shortlist High-Velocity Permissive Repos',
    enabled: true,
    action: 'shortlist',
    shortlistDecision: 'evaluating',
    licenseCategories: ['permissive'],
    starGrowthMetric: 'starGrowth30dPct',
    starGrowthOperator: 'gte',
    starGrowthThreshold: 6,
    noteTemplate: 'Auto-shortlisted by triage rule: permissive license with strong 30-day star growth.',
  },
];

export function sanitizeAutoTriageRules(raw: unknown): AutoTriageRule[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_AUTO_TRIAGE_RULES.map((r) => ({
      ...r,
      licenseCategories: [...r.licenseCategories],
    }));
  }

  const cleaned: AutoTriageRule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const action: AutoTriageAction = obj.action === 'reject' ? 'reject' : 'shortlist';
    const shortlistDecision: 'evaluating' | 'approved' =
      obj.shortlistDecision === 'approved' ? 'approved' : 'evaluating';
    const rawCats = Array.isArray(obj.licenseCategories) ? obj.licenseCategories : [];
    const licenseCategories = Array.from(
      new Set(
        rawCats.filter(
          (c): c is LicenseCategory =>
            typeof c === 'string' && VALID_LICENSE_CATEGORIES.has(c as LicenseCategory)
        )
      )
    );
    if (licenseCategories.length === 0) continue;

    const starGrowthMetric: TriageStarMetric =
      obj.starGrowthMetric === 'starsMonthly' ? 'starsMonthly' : 'starGrowth30dPct';
    const starGrowthOperator: TriageStarOperator =
      obj.starGrowthOperator === 'lte' || obj.starGrowthOperator === 'any'
        ? obj.starGrowthOperator
        : 'gte';
    const rawThreshold = Number(obj.starGrowthThreshold);
    const maxThreshold = starGrowthMetric === 'starGrowth30dPct' ? 500 : 250000;
    const starGrowthThreshold =
      Number.isFinite(rawThreshold) && rawThreshold >= 0
        ? Math.min(maxThreshold, Math.round(rawThreshold * 10) / 10)
        : 0;

    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim().slice(0, 64)
        : `triage-${action}-${cleaned.length + 1}`;
    const name =
      typeof obj.name === 'string' && obj.name.trim()
        ? obj.name.trim().slice(0, 100)
        : action === 'reject'
        ? 'Auto-Reject Rule'
        : 'Auto-Shortlist Rule';
    const noteTemplate =
      typeof obj.noteTemplate === 'string' && obj.noteTemplate.trim()
        ? obj.noteTemplate.trim().slice(0, 220)
        : action === 'reject'
        ? 'Auto-rejected by ecosystem triage rule.'
        : 'Auto-shortlisted by ecosystem triage rule.';

    cleaned.push({
      id,
      name,
      enabled: obj.enabled !== false,
      action,
      shortlistDecision: action === 'shortlist' ? shortlistDecision : undefined,
      licenseCategories,
      starGrowthMetric,
      starGrowthOperator,
      starGrowthThreshold,
      noteTemplate,
    });
  }

  return cleaned.slice(0, 16);
}

export function getPolicyTriageRules(policy: EcosystemPolicy): AutoTriageRule[] {
  if (Array.isArray(policy.autoTriageRules)) {
    return policy.autoTriageRules;
  }
  return DEFAULT_AUTO_TRIAGE_RULES;
}

export function formatTriageConditionSummary(rule: AutoTriageRule): string {
  const licenses = rule.licenseCategories.map((c) => LICENSE_CATEGORY_LABELS[c]).join(' or ');
  if (rule.starGrowthOperator === 'any') {
    return `${licenses} · Any 30d star growth`;
  }
  const op = rule.starGrowthOperator === 'gte' ? '>=' : '<=';
  const metricText =
    rule.starGrowthMetric === 'starGrowth30dPct'
      ? `30d star growth ${op} ${rule.starGrowthThreshold}%`
      : `30d new stars ${op} ${rule.starGrowthThreshold.toLocaleString()}`;
  return `${licenses} · ${metricText}`;
}

export function doesRepoMatchTriageRule(
  repo: Repository,
  licenseCategory: LicenseCategory,
  rule: AutoTriageRule
): boolean {
  if (!rule.enabled) return false;
  if (!rule.licenseCategories.includes(licenseCategory)) return false;

  if (rule.starGrowthOperator === 'any') return true;

  const observed =
    rule.starGrowthMetric === 'starGrowth30dPct'
      ? getStarGrowth30dPct(repo)
      : repo.starsMonthly;

  if (rule.starGrowthOperator === 'gte') {
    return observed >= rule.starGrowthThreshold;
  }
  return observed <= rule.starGrowthThreshold;
}

export interface TriageRuleMatch {
  repo: Repository;
  rule: AutoTriageRule;
  targetDecision: ShortlistDecision;
  observedStarGrowth30dPct: number;
  observedStarsMonthly: number;
  generatedNote: string;
  alreadyInShortlist: boolean;
}

export interface TriageEvaluationResult {
  matches: TriageRuleMatch[];
  newShortlistCount: number;
  newRejectCount: number;
  skippedExistingCount: number;
}

/**
 * Evaluates a list of incoming or catalog repositories against active automated
 * triage rules. Rules are checked in priority order (first matching enabled rule wins).
 */
export function evaluateTriageRulesForRepos(
  evaluatedRepos: EvaluatedRepository[],
  rules: AutoTriageRule[],
  existingShortlist: Record<string, ShortlistEntry>,
  options: { onlyUnshortlisted?: boolean } = {}
): TriageEvaluationResult {
  const activeRules = rules.filter((r) => r.enabled);
  const onlyUnshortlisted = options.onlyUnshortlisted !== false;

  const matches: TriageRuleMatch[] = [];
  let newShortlistCount = 0;
  let newRejectCount = 0;
  let skippedExistingCount = 0;

  for (const { repo, evaluation } of evaluatedRepos) {
    const alreadyInShortlist = Boolean(existingShortlist[repo.id]);
    if (onlyUnshortlisted && alreadyInShortlist) {
      skippedExistingCount += 1;
      continue;
    }

    const matchedRule = activeRules.find((rule) =>
      doesRepoMatchTriageRule(repo, evaluation.licenseCategory, rule)
    );
    if (!matchedRule) continue;

    const observedStarGrowth30dPct = getStarGrowth30dPct(repo);
    const observedStarsMonthly = repo.starsMonthly;
    const targetDecision: ShortlistDecision =
      matchedRule.action === 'reject'
        ? 'rejected'
        : matchedRule.shortlistDecision === 'approved'
        ? 'approved'
        : 'evaluating';

    const generatedNote = `${matchedRule.noteTemplate} [${matchedRule.name}: ${repo.licenseSpdx}, +${observedStarGrowth30dPct.toFixed(1)}% 30d / +${observedStarsMonthly.toLocaleString()} stars]`;

    matches.push({
      repo,
      rule: matchedRule,
      targetDecision,
      observedStarGrowth30dPct,
      observedStarsMonthly,
      generatedNote,
      alreadyInShortlist,
    });

    if (matchedRule.action === 'reject') {
      newRejectCount += 1;
    } else {
      newShortlistCount += 1;
    }
  }

  return {
    matches,
    newShortlistCount,
    newRejectCount,
    skippedExistingCount,
  };
}

/**
 * Convenience helper to evaluate raw incoming Repository objects against a policy's
 * active automated triage rules.
 */
export function evaluateIncomingReposWithPolicyTriage(
  incomingRepos: Repository[],
  policy: EcosystemPolicy,
  existingShortlist: Record<string, ShortlistEntry>
): TriageEvaluationResult {
  const evaluated: EvaluatedRepository[] = incomingRepos.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, policy),
  }));
  return evaluateTriageRulesForRepos(
    evaluated,
    getPolicyTriageRules(policy),
    existingShortlist,
    { onlyUnshortlisted: true }
  );
}

/**
 * Applies triage matches to the shortlist map without overwriting manually curated
 * entries unless overwriteExisting is true.
 */
export function applyTriageMatchesToShortlist(
  currentShortlist: Record<string, ShortlistEntry>,
  matches: TriageRuleMatch[],
  options: { overwriteExisting?: boolean; dateStr?: string } = {}
): {
  nextShortlist: Record<string, ShortlistEntry>;
  appliedShortlisted: number;
  appliedRejected: number;
} {
  const dateStr = options.dateStr ?? new Date().toISOString().slice(0, 10);
  const overwrite = Boolean(options.overwriteExisting);
  const next: Record<string, ShortlistEntry> = { ...currentShortlist };

  let appliedShortlisted = 0;
  let appliedRejected = 0;

  for (const match of matches) {
    if (!overwrite && next[match.repo.id]) continue;
    next[match.repo.id] = {
      repoId: match.repo.id,
      decision: match.targetDecision,
      notes: match.generatedNote,
      addedAt: next[match.repo.id]?.addedAt ?? dateStr,
    };
    if (match.targetDecision === 'rejected') {
      appliedRejected += 1;
    } else {
      appliedShortlisted += 1;
    }
  }

  return {
    nextShortlist: next,
    appliedShortlisted,
    appliedRejected,
  };
}
