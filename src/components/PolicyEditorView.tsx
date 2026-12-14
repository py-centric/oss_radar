import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  RotateCcw,
  Upload,
} from 'lucide-react';
import {
  AI_POLICY_META,
  AI_POLICY_STATUSES,
  DEFAULT_AI_POLICY_STATEMENT,
  getPolicyAiRules,
} from '../data/aiPolicies';
import { LICENSE_CATEGORY_LABELS } from '../data/licenses';
import { ALL_FRAMEWORKS, ALL_LANGUAGES } from '../data/repositories';
import type {
  AiPolicyStatus,
  EcosystemPolicy,
  LicenseCategory,
  PolicyRuleAction,
  ShortlistEntry,
} from '../types/repo';
import type { EvaluatedRepository } from '../utils/ecosystem';
import {
  parseAndValidatePolicyJson,
  serializePolicyToJson,
} from '../utils/policyJson';
import { getPolicyTriageRules } from '../utils/triageRules';
import { AutoTriageRulesPanel } from './AutoTriageRulesPanel';
import { PolicyAuditorPanel } from './PolicyAuditorPanel';

interface PolicyEditorViewProps {
  policy: EcosystemPolicy;
  onChangePolicy: (next: EcosystemPolicy) => void;
  onResetPolicy: () => void;
  allEvaluatedRepos: EvaluatedRepository[];
  shortlist: Record<string, ShortlistEntry>;
  onApplyTriageRules: () => { appliedShortlisted: number; appliedRejected: number };
}

const LICENSE_POLICY_DESCRIPTIONS: Record<LicenseCategory, string> = {
  permissive: 'MIT, Apache-2.0, BSD-3-Clause, BSD-2-Clause, ISC, Unlicense',
  'weak-copyleft': 'MPL-2.0, LGPL-3.0 (file or dynamic library disclosure scope)',
  'strong-copyleft': 'GPL-3.0, AGPL-3.0 (derivative or SaaS network source disclosure)',
  'source-available': 'BSL-1.1, SSPL-1.0, Elastic-2.0 (commercial usage restrictions)',
  unknown: 'Repositories without a recognized SPDX identifier',
};

const POLICY_ACTIONS: Array<{ value: PolicyRuleAction; label: string }> = [
  { value: 'allow', label: 'Allow' },
  { value: 'review', label: 'Review' },
  { value: 'block', label: 'Block' },
];

export function PolicyEditorView({
  policy,
  onChangePolicy,
  onResetPolicy,
  allEvaluatedRepos,
  shortlist,
  onApplyTriageRules,
}: PolicyEditorViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [transferFeedback, setTransferFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  const adoptCount = allEvaluatedRepos.filter((r) => r.evaluation.status === 'adopt').length;
  const reviewCount = allEvaluatedRepos.filter((r) => r.evaluation.status === 'review').length;
  const restrictedCount = allEvaluatedRepos.filter(
    (r) => r.evaluation.status === 'restricted'
  ).length;

  const handleExportPolicyJson = () => {
    const jsonText = serializePolicyToJson(policy);
    const slug =
      policy.organizationName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'ecosystem';
    const fileName = `oss-radar-policy-${slug}-${new Date().toISOString().slice(0, 10)}.json`;
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    setTransferFeedback({
      tone: 'success',
      message: `Exported compliance rules to ${fileName}.`,
    });
  };

  const handleImportFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset input value so the same file can be re-imported if needed
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const result = parseAndValidatePolicyJson(text);
      if (!result.ok) {
        setTransferFeedback({
          tone: 'error',
          message: result.error,
        });
        return;
      }

      onChangePolicy(result.policy);
      setTransferFeedback({
        tone: 'success',
        message: `Imported compliance policy "${result.policy.organizationName}" from ${file.name}.`,
      });
    } catch {
      setTransferFeedback({
        tone: 'error',
        message: 'Could not read the selected JSON file. Please verify file permissions and format.',
      });
    }
  };

  const toggleLanguage = (lang: string) => {
    const exists = policy.preferredLanguages.includes(lang);
    const next = exists
      ? policy.preferredLanguages.filter((l) => l !== lang)
      : [...policy.preferredLanguages, lang];
    onChangePolicy({ ...policy, preferredLanguages: next });
  };

  const toggleFramework = (fw: string) => {
    const exists = policy.preferredFrameworks.includes(fw);
    const next = exists
      ? policy.preferredFrameworks.filter((f) => f !== fw)
      : [...policy.preferredFrameworks, fw];
    onChangePolicy({ ...policy, preferredFrameworks: next });
  };

  const updateLicenseRule = (category: LicenseCategory, action: PolicyRuleAction) => {
    onChangePolicy({
      ...policy,
      licenseRules: {
        ...policy.licenseRules,
        [category]: action,
      },
    });
  };

  const updateAiPolicyRule = (status: AiPolicyStatus, action: PolicyRuleAction) => {
    onChangePolicy({
      ...policy,
      aiPolicyRules: {
        ...getPolicyAiRules(policy),
        [status]: action,
      },
    });
  };

  const effectiveAiRules = getPolicyAiRules(policy);

  return (
    <div className="space-y-6 w-full">
      {/* Live Policy Impact & JSON Portability Bar */}
      <section className="liquid-glass rounded-xl p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Live Compatibility Impact
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Every rule change immediately recalculates adoption verdicts across all tracked repositories.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 shrink-0">
            <div className="flex items-center gap-5">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Adopt</p>
                <p className="font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {adoptCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Review</p>
                <p className="font-mono text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  {reviewCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Restricted</p>
                <p className="font-mono text-lg font-semibold tabular-nums text-red-700 dark:text-red-400">
                  {restrictedCount}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                aria-label="Upload compliance policy JSON file"
                data-testid="policy-json-file-input"
                onChange={(e) => void handleImportFileChange(e)}
                className="sr-only"
              />
              <button
                type="button"
                onClick={handleExportPolicyJson}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white liquid-glass-primary rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn hover:text-slate-950 dark:hover:text-white rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Import JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetPolicy();
                  setTransferFeedback(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn hover:text-slate-950 dark:hover:text-white rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset defaults
              </button>
            </div>
          </div>
        </div>

        {transferFeedback && (
          <div
            role={transferFeedback.tone === 'error' ? 'alert' : 'status'}
            className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border text-xs ${
              transferFeedback.tone === 'error'
                ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800/70 text-red-800 dark:text-red-300'
                : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {transferFeedback.tone === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{transferFeedback.message}</span>
            </span>
            <button
              type="button"
              onClick={() => setTransferFeedback(null)}
              className="font-medium underline whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
      </section>

      {/* AI-Powered Compliance Auditor */}
      <PolicyAuditorPanel
        policy={policy}
        onChangePolicy={onChangePolicy}
        allEvaluatedRepos={allEvaluatedRepos}
      />

      {/* License Compliance Rules */}
      <section className="liquid-glass rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/[0.08]">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            SPDX License Policy Matrix
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Define whether each open-source license class is automatically approved, flagged for legal review, or blocked.
          </p>
        </div>

        <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08]">
          {(Object.keys(LICENSE_POLICY_DESCRIPTIONS) as LicenseCategory[]).map((cat) => {
            const currentRule = policy.licenseRules[cat];
            return (
              <div
                key={cat}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {LICENSE_CATEGORY_LABELS[cat]}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {LICENSE_POLICY_DESCRIPTIONS[cat]}
                  </p>
                </div>

                <div
                  role="group"
                  aria-label={`${LICENSE_CATEGORY_LABELS[cat]} policy rule`}
                  className="inline-flex items-center p-1 liquid-glass-sub rounded-lg shrink-0 self-start sm:self-center"
                >
                  {POLICY_ACTIONS.map((act) => {
                    const active = currentRule === act.value;
                    const activeColor =
                      act.value === 'allow'
                        ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-400 shadow-xs'
                        : act.value === 'review'
                        ? 'bg-white dark:bg-slate-700 text-amber-700 dark:text-amber-400 shadow-xs'
                        : 'bg-white dark:bg-slate-700 text-red-700 dark:text-red-400 shadow-xs';
                    return (
                      <button
                        key={act.value}
                        type="button"
                        onClick={() => updateLicenseRule(cat, act.value)}
                        aria-pressed={active}
                        className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          active ? activeColor : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {act.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* AI Contribution & Training Governance */}
      <section
        data-testid="ai-policy-editor-section"
        className="liquid-glass rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/[0.08]">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            AI Contribution &amp; Training Governance
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Publish your organization AI policy statement and configure how upstream repository AI contribution and training terms affect adoption verdicts.
          </p>
        </div>

        <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/[0.08] space-y-2">
          <label
            htmlFor="policy-ai-statement"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Organization AI Policy Statement
          </label>
          <textarea
            id="policy-ai-statement"
            rows={2}
            value={policy.aiPolicyStatement ?? DEFAULT_AI_POLICY_STATEMENT}
            onChange={(e) =>
              onChangePolicy({ ...policy, aiPolicyStatement: e.target.value })
            }
            className="w-full px-3 py-2 text-xs liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
          />
        </div>

        <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08]">
          {AI_POLICY_STATUSES.map((status) => {
            const meta = AI_POLICY_META[status];
            const currentRule = effectiveAiRules[status];
            return (
              <div
                key={status}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {meta.label}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {meta.description}
                  </p>
                </div>

                <div
                  role="group"
                  aria-label={`${meta.label} AI policy rule`}
                  className="inline-flex items-center p-1 liquid-glass-sub rounded-lg shrink-0 self-start sm:self-center"
                >
                  {POLICY_ACTIONS.map((act) => {
                    const active = currentRule === act.value;
                    const activeColor =
                      act.value === 'allow'
                        ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-400 shadow-xs'
                        : act.value === 'review'
                        ? 'bg-white dark:bg-slate-700 text-amber-700 dark:text-amber-400 shadow-xs'
                        : 'bg-white dark:bg-slate-700 text-red-700 dark:text-red-400 shadow-xs';
                    return (
                      <button
                        key={act.value}
                        type="button"
                        onClick={() => updateAiPolicyRule(status, act.value)}
                        aria-pressed={active}
                        className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          active
                            ? activeColor
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {act.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Automated Repository Triage Rules */}
      <AutoTriageRulesPanel
        rules={getPolicyTriageRules(policy)}
        allEvaluatedRepos={allEvaluatedRepos}
        shortlist={shortlist}
        onChangeRules={(nextRules) =>
          onChangePolicy({
            ...policy,
            autoTriageRules: nextRules,
          })
        }
        onApplyRulesToCatalog={onApplyTriageRules}
      />

      {/* Stack Alignment */}
      <section className="liquid-glass rounded-xl p-6 space-y-6">
        <div className="space-y-1">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Target Stack &amp; Ecosystem Alignment
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Select languages and frameworks actively supported in your organization. Repositories outside these selections are flagged for architecture review.
          </p>
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Preferred Languages</p>
          <div className="flex flex-wrap gap-2">
            {ALL_LANGUAGES.map((lang) => {
              const selected = policy.preferredLanguages.includes(lang);
              return (
                <button
                  key={lang}
                  type="button"
                  onClick={() => toggleLanguage(lang)}
                  aria-pressed={selected}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    selected
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {lang}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Target Frameworks &amp; Domains</p>
          <div className="flex flex-wrap gap-2">
            {ALL_FRAMEWORKS.map((fw) => {
              const selected = policy.preferredFrameworks.includes(fw);
              return (
                <button
                  key={fw}
                  type="button"
                  onClick={() => toggleFramework(fw)}
                  aria-pressed={selected}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    selected
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {fw}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Maintenance & Governance Thresholds */}
      <section className="liquid-glass rounded-xl p-6 space-y-5">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Maintenance &amp; Security Guardrails
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Minimum community maturity and commit recency thresholds required for automatic adoption approval.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label
              htmlFor="policy-org-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Ecosystem Profile Name
            </label>
            <input
              id="policy-org-name"
              type="text"
              value={policy.organizationName}
              onChange={(e) =>
                onChangePolicy({ ...policy, organizationName: e.target.value })
              }
              className="w-full h-10 px-3 text-sm liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          <div>
            <label
              htmlFor="policy-min-stars"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Minimum Stars Threshold
            </label>
            <input
              id="policy-min-stars"
              type="number"
              min={0}
              step={1000}
              value={policy.minStars}
              onChange={(e) =>
                onChangePolicy({
                  ...policy,
                  minStars: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-full h-10 px-3 font-mono text-sm tabular-nums liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          <div>
            <label
              htmlFor="policy-max-days"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Max Days Since Last Commit
            </label>
            <input
              id="policy-max-days"
              type="number"
              min={1}
              max={365}
              value={policy.maxDaysSinceCommit}
              onChange={(e) =>
                onChangePolicy({
                  ...policy,
                  maxDaysSinceCommit: Math.max(1, Number(e.target.value) || 1),
                })
              }
              className="w-full h-10 px-3 font-mono text-sm tabular-nums liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={policy.requireSecurityPolicy}
            onChange={(e) =>
              onChangePolicy({ ...policy, requireSecurityPolicy: e.target.checked })
            }
            className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
          />
          Require published SECURITY.md vulnerability disclosure policy
        </label>
      </section>
    </div>
  );
}
