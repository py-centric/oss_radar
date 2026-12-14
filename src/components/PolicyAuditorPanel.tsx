import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { LICENSE_CATEGORY_LABELS } from '../data/licenses';
import type {
  EcosystemPolicy,
  PolicyAuditReport,
  PolicyHardeningRecommendation,
  RiskToleranceLevel,
} from '../types/repo';
import type { EvaluatedRepository } from '../utils/ecosystem';
import {
  applyPolicyHardeningPatch,
  describePolicyPatchChanges,
} from '../utils/policyAudit';
import { apiFetch } from '../utils/apiBridge';

interface PolicyAuditorPanelProps {
  policy: EcosystemPolicy;
  onChangePolicy: (next: EcosystemPolicy) => void;
  allEvaluatedRepos: EvaluatedRepository[];
}

const RISK_TOLERANCE_OPTIONS: Array<{
  value: RiskToleranceLevel;
  label: string;
  subtitle: string;
}> = [
  {
    value: 'conservative',
    label: 'Conservative · Regulated',
    subtitle: 'FinTech, Healthcare, distributed SDKs - strict copyleft avoidance & SECURITY.md enforcement.',
  },
  {
    value: 'balanced',
    label: 'Balanced · Commercial SaaS',
    subtitle: 'Cloud B2B products - permissive default, legal review on weak copyleft, block AGPL/BSL.',
  },
  {
    value: 'permissive',
    label: 'Permissive · Internal R&D',
    subtitle: 'Internal tooling & experimentation - maximize engineering velocity with baseline safety checks.',
  },
];

const RISK_LEVEL_STYLES: Record<
  PolicyAuditReport['overallRiskLevel'],
  { label: string; textClass: string; bgClass: string; borderClass: string }
> = {
  low: {
    label: 'Low Risk',
    textClass: 'text-emerald-700 dark:text-emerald-300',
    bgClass: 'bg-emerald-50 dark:bg-emerald-950/50',
    borderClass: 'border-emerald-200 dark:border-emerald-800/70',
  },
  moderate: {
    label: 'Moderate Risk',
    textClass: 'text-blue-700 dark:text-blue-300',
    bgClass: 'bg-blue-50 dark:bg-blue-950/50',
    borderClass: 'border-blue-200 dark:border-blue-800/70',
  },
  elevated: {
    label: 'Elevated Risk',
    textClass: 'text-amber-700 dark:text-amber-300',
    bgClass: 'bg-amber-50 dark:bg-amber-950/50',
    borderClass: 'border-amber-200 dark:border-amber-800/70',
  },
  high: {
    label: 'High Risk',
    textClass: 'text-red-700 dark:text-red-300',
    bgClass: 'bg-red-50 dark:bg-red-950/50',
    borderClass: 'border-red-200 dark:border-red-800/70',
  },
};

const FINDING_STATUS_META: Record<
  'aligned' | 'caution' | 'exposure',
  { label: string; textClass: string; Icon: typeof CheckCircle2 }
> = {
  aligned: {
    label: 'Aligned',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    Icon: CheckCircle2,
  },
  caution: {
    label: 'Caution',
    textClass: 'text-amber-700 dark:text-amber-400',
    Icon: AlertTriangle,
  },
  exposure: {
    label: 'Exposure',
    textClass: 'text-red-700 dark:text-red-400',
    Icon: ShieldAlert,
  },
};

const PRIORITY_STYLES: Record<'high' | 'medium' | 'low', string> = {
  high: 'text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800/70',
  medium: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70',
  low: 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
};

export function PolicyAuditorPanel({
  policy,
  onChangePolicy,
  allEvaluatedRepos,
}: PolicyAuditorPanelProps) {
  const [riskTolerance, setRiskTolerance] = useState<RiskToleranceLevel>('conservative');
  const [industryContext, setIndustryContext] = useState(
    'B2B cloud platform distributing commercial SDKs with SOC 2 compliance goals'
  );
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [report, setReport] = useState<PolicyAuditReport | null>(null);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);

  const ecosystemStats = useMemo(
    () => ({
      total: allEvaluatedRepos.length,
      adopt: allEvaluatedRepos.filter((r) => r.evaluation.status === 'adopt').length,
      review: allEvaluatedRepos.filter((r) => r.evaluation.status === 'review').length,
      restricted: allEvaluatedRepos.filter((r) => r.evaluation.status === 'restricted').length,
    }),
    [allEvaluatedRepos]
  );

  const selectedProfile =
    RISK_TOLERANCE_OPTIONS.find((opt) => opt.value === riskTolerance) ??
    RISK_TOLERANCE_OPTIONS[0];

  const handleRunAudit = async () => {
    setIsAuditing(true);
    setAuditError(null);
    setAppliedNotice(null);

    try {
      const response = await apiFetch('/api/policy-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          policy,
          riskTolerance,
          industryContext,
          ecosystemStats,
        }),
      });

      const payload = (await response.json()) as PolicyAuditReport & { error?: string };

      if (!response.ok) {
        throw new Error(
          payload.error || `Compliance audit service responded with HTTP ${response.status}.`
        );
      }

      setReport(payload);
    } catch (err) {
      setAuditError(
        err instanceof Error
          ? err.message
          : 'Unable to complete the AI compliance audit. Please try again.'
      );
    } finally {
      setIsAuditing(false);
    }
  };

  const handleApplyRecommendation = (rec: PolicyHardeningRecommendation) => {
    const nextPolicy = applyPolicyHardeningPatch(policy, rec.patch);
    onChangePolicy(nextPolicy);
    setAppliedNotice(`Applied hardening rule "${rec.title}" to active ecosystem policy.`);
  };

  const handleApplyAllRecommendations = () => {
    if (!report) return;
    let nextPolicy = policy;
    let appliedCount = 0;

    for (const rec of report.recommendations) {
      const diffs = describePolicyPatchChanges(nextPolicy, rec.patch, LICENSE_CATEGORY_LABELS);
      if (diffs.length > 0) {
        nextPolicy = applyPolicyHardeningPatch(nextPolicy, rec.patch);
        appliedCount += 1;
      }
    }

    if (appliedCount > 0) {
      onChangePolicy(nextPolicy);
      setAppliedNotice(
        `Applied ${appliedCount} policy hardening rule${appliedCount === 1 ? '' : 's'} to active ecosystem policy.`
      );
    }
  };

  const pendingRecommendationsCount = useMemo(() => {
    if (!report) return 0;
    return report.recommendations.filter(
      (rec) => describePolicyPatchChanges(policy, rec.patch, LICENSE_CATEGORY_LABELS).length > 0
    ).length;
  }, [report, policy]);

  return (
    <section
      aria-label="AI Compliance Auditor"
      data-testid="ai-compliance-auditor"
      className="liquid-glass rounded-xl overflow-hidden"
    >
      {/* Header & Controls */}
      <div className="px-6 py-5 border-b border-slate-200/70 dark:border-white/[0.08] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                AI Compliance Auditor
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
              Review your allowed SPDX license rules and maintenance thresholds against company risk
              tolerance, and generate one-click policy hardening rules.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleRunAudit()}
            disabled={isAuditing}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white liquid-glass-primary disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {isAuditing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Auditing Policy...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                {report ? 'Re-run Compliance Audit' : 'Run Compliance Audit'}
              </>
            )}
          </button>
        </div>

        {/* Risk Tolerance & Context Configuration */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
          <div className="lg:col-span-7 space-y-2">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Company Risk Tolerance
            </span>
            <div
              role="group"
              aria-label="Company risk tolerance"
              className="flex flex-wrap items-center gap-2"
            >
              {RISK_TOLERANCE_OPTIONS.map((opt) => {
                const active = riskTolerance === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setRiskTolerance(opt.value)}
                    aria-pressed={active}
                    className={`px-3 py-2 text-left text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-600 dark:border-blue-500 text-blue-800 dark:text-blue-300'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{selectedProfile.subtitle}</p>
          </div>

          <div className="lg:col-span-5 space-y-2">
            <label
              htmlFor="auditor-industry-context"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Distribution &amp; Compliance Context (Optional)
            </label>
            <input
              id="auditor-industry-context"
              type="text"
              maxLength={300}
              value={industryContext}
              onChange={(e) => setIndustryContext(e.target.value)}
              placeholder="e.g. HIPAA SaaS, on-prem appliances, internal CLI tools..."
              className="w-full h-9 px-3 text-xs sm:text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
          </div>
        </div>

        {auditError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 px-3.5 py-2.5 rounded-lg border bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800/70 text-red-800 dark:text-red-300 text-xs"
          >
            <span className="inline-flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{auditError}</span>
            </span>
            <button
              type="button"
              onClick={() => setAuditError(null)}
              className="font-medium underline whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {appliedNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 text-xs"
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{appliedNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setAppliedNotice(null)}
              className="font-medium underline whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Loading Skeleton */}
      {isAuditing && !report && (
        <div className="p-6 space-y-4 animate-pulse">
          <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-56" />
          <div className="h-3 bg-slate-100 dark:bg-slate-800/80 rounded w-full max-w-2xl" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            <div className="h-24 bg-slate-100 dark:bg-slate-800/70 rounded-lg" />
            <div className="h-24 bg-slate-100 dark:bg-slate-800/70 rounded-lg" />
          </div>
        </div>
      )}

      {/* Structured Audit Results */}
      {report && (
        <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08]">
          {/* Executive Posture Strip */}
          <div className="px-6 py-5 bg-slate-100/50 dark:bg-white/[0.025] flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 text-xs font-semibold rounded-md border ${
                    RISK_LEVEL_STYLES[report.overallRiskLevel].bgClass
                  } ${RISK_LEVEL_STYLES[report.overallRiskLevel].borderClass} ${
                    RISK_LEVEL_STYLES[report.overallRiskLevel].textClass
                  }`}
                >
                  {RISK_LEVEL_STYLES[report.overallRiskLevel].label}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Evaluated against <strong className="font-medium text-slate-700 dark:text-slate-200">{selectedProfile.label}</strong>
                </span>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{report.executiveSummary}</p>
            </div>

            <div className="flex items-center gap-4 shrink-0 border-t md:border-t-0 md:border-l border-slate-200 dark:border-slate-800 pt-3 md:pt-0 md:pl-5">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  Hardening Score
                </p>
                <p className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {report.hardeningScore}
                  <span className="text-sm font-normal text-slate-400 dark:text-slate-500">/100</span>
                </p>
              </div>
            </div>
          </div>

          {/* License Class Exposure Review */}
          {report.licenseFindings.length > 0 && (
            <div className="px-6 py-5 space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                SPDX License Risk Review
              </h4>
              <div className="divide-y divide-slate-200/60 dark:divide-white/[0.06] border border-slate-200/70 dark:border-white/[0.08] rounded-lg overflow-hidden">
                {report.licenseFindings.map((finding) => {
                  const statusMeta = FINDING_STATUS_META[finding.status];
                  const StatusIcon = statusMeta.Icon;
                  const liveRule = policy.licenseRules[finding.category];
                  return (
                    <div
                      key={finding.category}
                      className="px-4 py-3 bg-white/45 dark:bg-white/[0.02] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {LICENSE_CATEGORY_LABELS[finding.category]}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 uppercase">
                            Rule: {liveRule}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{finding.assessment}</p>
                      </div>
                      <div
                        className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap shrink-0 ${statusMeta.textClass}`}
                      >
                        <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{statusMeta.label}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Custom Policy Hardening Recommendations */}
          {report.recommendations.length > 0 && (
            <div className="px-6 py-5 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Suggested Policy Hardening Rules ({report.recommendations.length})
                </h4>
                {pendingRecommendationsCount > 0 && (
                  <button
                    type="button"
                    onClick={handleApplyAllRecommendations}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800/70 rounded-lg transition-colors whitespace-nowrap self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    Apply All ({pendingRecommendationsCount})
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {report.recommendations.map((rec) => {
                  const changes = describePolicyPatchChanges(
                    policy,
                    rec.patch,
                    LICENSE_CATEGORY_LABELS
                  );
                  const hasPatchFields =
                    (rec.patch.licenseRules && Object.keys(rec.patch.licenseRules).length > 0) ||
                    rec.patch.minStars !== undefined ||
                    rec.patch.maxDaysSinceCommit !== undefined ||
                    rec.patch.requireSecurityPolicy !== undefined;
                  const isAlreadyApplied = hasPatchFields && changes.length === 0;

                  return (
                    <div
                      key={rec.id}
                      className="p-4 rounded-lg liquid-glass-sub flex flex-col md:flex-row md:items-start justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide rounded border ${
                              PRIORITY_STYLES[rec.priority]
                            }`}
                          >
                            {rec.priority}
                          </span>
                          <h5 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{rec.title}</h5>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{rec.rationale}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-medium text-slate-700 dark:text-slate-300">Impact:</span>{' '}
                          {rec.impactSummary}
                        </p>
                        {changes.length > 0 && (
                          <div className="pt-1 flex flex-wrap gap-2">
                            {changes.map((diff) => (
                              <span
                                key={diff}
                                className="inline-flex items-center px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                              >
                                {diff}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {hasPatchFields && (
                        <button
                          type="button"
                          onClick={() => handleApplyRecommendation(rec)}
                          disabled={isAlreadyApplied}
                          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                            isAlreadyApplied
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 cursor-default'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-blue-600 hover:border-blue-600 hover:text-white dark:hover:bg-blue-600 dark:hover:border-blue-600'
                          }`}
                        >
                          {isAlreadyApplied ? (
                            <>
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              Applied
                            </>
                          ) : (
                            'Apply Rule'
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
