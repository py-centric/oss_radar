import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Play,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { LICENSE_CATEGORY_LABELS } from '../data/licenses';
import type {
  AutoTriageAction,
  AutoTriageRule,
  LicenseCategory,
  ShortlistEntry,
  TriageStarMetric,
  TriageStarOperator,
} from '../types/repo';
import type { EvaluatedRepository } from '../utils/ecosystem';
import {
  doesRepoMatchTriageRule,
  evaluateTriageRulesForRepos,
  formatTriageConditionSummary,
} from '../utils/triageRules';

interface AutoTriageRulesPanelProps {
  rules: AutoTriageRule[];
  allEvaluatedRepos: EvaluatedRepository[];
  shortlist: Record<string, ShortlistEntry>;
  onChangeRules: (nextRules: AutoTriageRule[]) => void;
  onApplyRulesToCatalog: () => { appliedShortlisted: number; appliedRejected: number };
}

const ALL_LICENSE_CATEGORIES: LicenseCategory[] = [
  'permissive',
  'weak-copyleft',
  'strong-copyleft',
  'source-available',
  'unknown',
];

export function AutoTriageRulesPanel({
  rules,
  allEvaluatedRepos,
  shortlist,
  onChangeRules,
  onApplyRulesToCatalog,
}: AutoTriageRulesPanelProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAction, setNewAction] = useState<AutoTriageAction>('shortlist');
  const [newShortlistDecision, setNewShortlistDecision] = useState<'evaluating' | 'approved'>(
    'evaluating'
  );
  const [newLicenses, setNewLicenses] = useState<LicenseCategory[]>(['permissive']);
  const [newMetric, setNewMetric] = useState<TriageStarMetric>('starGrowth30dPct');
  const [newOperator, setNewOperator] = useState<TriageStarOperator>('gte');
  const [newThreshold, setNewThreshold] = useState('8');
  const [newNoteTemplate, setNewNoteTemplate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [runNotice, setRunNotice] = useState<string | null>(null);

  const previewEval = useMemo(
    () =>
      evaluateTriageRulesForRepos(allEvaluatedRepos, rules, shortlist, {
        onlyUnshortlisted: true,
      }),
    [allEvaluatedRepos, rules, shortlist]
  );

  const activeRuleCount = rules.filter((r) => r.enabled).length;

  const toggleNewLicense = (cat: LicenseCategory) => {
    setNewLicenses((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
    setFormError(null);
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (newLicenses.length === 0) {
      setFormError('Select at least one SPDX license category for this triage rule.');
      return;
    }

    const thresholdNum = Math.max(0, Number(newThreshold) || 0);
    const created: AutoTriageRule = {
      id: `triage-${newAction}-${Date.now().toString(36)}`,
      name:
        newName.trim() ||
        (newAction === 'reject'
          ? 'Auto-Reject License & Growth Rule'
          : 'Auto-Shortlist Star Growth Rule'),
      enabled: true,
      action: newAction,
      shortlistDecision: newAction === 'shortlist' ? newShortlistDecision : undefined,
      licenseCategories: [...newLicenses],
      starGrowthMetric: newMetric,
      starGrowthOperator: newOperator,
      starGrowthThreshold: newOperator === 'any' ? 0 : thresholdNum,
      noteTemplate:
        newNoteTemplate.trim() ||
        (newAction === 'reject'
          ? 'Auto-rejected by ecosystem triage rule.'
          : 'Auto-shortlisted by ecosystem triage rule.'),
    };

    onChangeRules([...rules, created]);
    setNewName('');
    setNewNoteTemplate('');
    setFormError(null);
    setShowAddForm(false);
    setRunNotice(null);
  };

  const updateRule = (id: string, patch: Partial<AutoTriageRule>) => {
    onChangeRules(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setRunNotice(null);
  };

  const toggleRuleLicense = (rule: AutoTriageRule, cat: LicenseCategory) => {
    const exists = rule.licenseCategories.includes(cat);
    if (exists && rule.licenseCategories.length === 1) return;
    const next = exists
      ? rule.licenseCategories.filter((c) => c !== cat)
      : [...rule.licenseCategories, cat];
    updateRule(rule.id, { licenseCategories: next });
  };

  const deleteRule = (id: string) => {
    onChangeRules(rules.filter((r) => r.id !== id));
    setRunNotice(null);
  };

  const handleRunNow = () => {
    const result = onApplyRulesToCatalog();
    const total = result.appliedShortlisted + result.appliedRejected;
    if (total === 0) {
      setRunNotice('All matching repositories are already triaged in your Adoption Shortlist.');
      return;
    }
    setRunNotice(
      `Triaged ${total} incoming ${total === 1 ? 'repository' : 'repositories'}: ${result.appliedShortlisted} auto-shortlisted, ${result.appliedRejected} auto-rejected.`
    );
  };

  return (
    <section
      aria-label="Automated repository triage rules"
      data-testid="auto-triage-rules-section"
      className="liquid-glass rounded-xl overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-200/70 dark:border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Automated Repository Triage Rules
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Automatically shortlist or reject incoming repositories discovered during sync or tracked from search based on 30-day star growth thresholds and SPDX license category.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRunNow}
            disabled={activeRuleCount === 0}
            data-testid="run-triage-rules-btn"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Play className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            Apply to Unshortlisted ({previewEval.matches.length})
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            data-testid="add-triage-rule-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white liquid-glass-primary rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Add Triage Rule
          </button>
        </div>
      </div>

      {/* Live Preview Summary Strip */}
      <div className="px-6 py-3 bg-slate-100/50 dark:bg-white/[0.025] border-b border-slate-200/70 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 dark:text-slate-400">
          <span>
            Active rules:{' '}
            <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {activeRuleCount} / {rules.length}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
          <span>
            Pending auto-shortlist:{' '}
            <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {previewEval.newShortlistCount}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
          <span>
            Pending auto-reject:{' '}
            <strong className="font-mono tabular-nums text-red-700 dark:text-red-400">
              {previewEval.newRejectCount}
            </strong>
          </span>
        </div>
        <span className="text-slate-500 dark:text-slate-400">
          Evaluated top-to-bottom on incoming sync &amp; newly tracked repos
        </span>
      </div>

      {runNotice && (
        <div
          role="status"
          data-testid="triage-run-status"
          className="mx-6 mt-4 px-3.5 py-2.5 text-xs bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 rounded-lg text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-3"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{runNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setRunNotice(null)}
            className="font-medium underline whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Create New Rule Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddRule}
          data-testid="create-triage-rule-form"
          className="mx-6 mt-4 p-4 liquid-glass-sub border-blue-300/70 dark:border-blue-500/35 rounded-lg space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label htmlFor="triage-new-name" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Rule Name
              </label>
              <input
                id="triage-new-name"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Fast-Growing Apache/MIT Repos"
                className="w-full h-9 px-3 text-xs liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="triage-new-action" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Automated Outcome
              </label>
              <select
                id="triage-new-action"
                value={
                  newAction === 'reject'
                    ? 'reject'
                    : newShortlistDecision === 'approved'
                    ? 'shortlist-approved'
                    : 'shortlist-evaluating'
                }
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'reject') {
                    setNewAction('reject');
                  } else if (v === 'shortlist-approved') {
                    setNewAction('shortlist');
                    setNewShortlistDecision('approved');
                  } else {
                    setNewAction('shortlist');
                    setNewShortlistDecision('evaluating');
                  }
                }}
                className="w-full h-9 px-2.5 text-xs font-medium liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600"
              >
                <option value="shortlist-evaluating">Auto-Shortlist (Evaluating)</option>
                <option value="shortlist-approved">Auto-Shortlist (Approved)</option>
                <option value="reject">Auto-Reject</option>
              </select>
            </div>

            <div>
              <label htmlFor="triage-new-metric" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Star Growth Threshold
              </label>
              <div className="flex items-center gap-1.5">
                <select
                  id="triage-new-metric"
                  aria-label="Star growth metric"
                  value={newMetric}
                  onChange={(e) => setNewMetric(e.target.value as TriageStarMetric)}
                  className="h-9 px-2 text-xs liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                >
                  <option value="starGrowth30dPct">30d %</option>
                  <option value="starsMonthly">30d stars</option>
                </select>
                <select
                  aria-label="Star growth comparison operator"
                  value={newOperator}
                  onChange={(e) => setNewOperator(e.target.value as TriageStarOperator)}
                  className="h-9 px-2 text-xs liquid-glass-sub rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                >
                  <option value="gte">&gt;=</option>
                  <option value="lte">&lt;=</option>
                  <option value="any">Any</option>
                </select>
                {newOperator !== 'any' && (
                  <input
                    type="number"
                    min={0}
                    step={newMetric === 'starGrowth30dPct' ? 1 : 250}
                    aria-label="Star growth threshold value"
                    value={newThreshold}
                    onChange={(e) => setNewThreshold(e.target.value)}
                    className="w-20 h-9 px-2 font-mono text-xs liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                )}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Matching SPDX License Categories
            </span>
            <div className="flex flex-wrap gap-2">
              {ALL_LICENSE_CATEGORIES.map((cat) => {
                const selected = newLicenses.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleNewLicense(cat)}
                    aria-pressed={selected}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      selected
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {LICENSE_CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="triage-new-note" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Auto-Recorded Audit Note (optional)
            </label>
            <input
              id="triage-new-note"
              type="text"
              value={newNoteTemplate}
              onChange={(e) => setNewNoteTemplate(e.target.value)}
              placeholder="Reason attached to shortlist entry when this rule fires"
              className="w-full h-9 px-3 text-xs liquid-glass-sub rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
            />
          </div>

          {formError && (
            <p role="alert" className="text-xs text-red-700 dark:text-red-400">
              {formError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false);
                setFormError(null);
              }}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="save-triage-rule-btn"
              className="px-3.5 py-1.5 text-xs font-medium text-white liquid-glass-primary rounded-lg"
            >
              Save Triage Rule
            </button>
          </div>
        </form>
      )}

      {/* Rules List */}
      <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08]">
        {rules.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No automated triage rules configured. Click <strong>Add Triage Rule</strong> to automatically shortlist high-velocity permissive repositories or reject restricted licenses.
          </div>
        ) : (
          rules.map((rule, idx) => {
            const catalogMatches = allEvaluatedRepos.filter(({ repo, evaluation }) =>
              doesRepoMatchTriageRule(repo, evaluation.licenseCategory, rule)
            ).length;
            const isReject = rule.action === 'reject';

            return (
              <div
                key={rule.id}
                data-testid={`triage-rule-${rule.id}`}
                className="px-6 py-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-slate-400 dark:text-slate-500">#{idx + 1}</span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold uppercase ${
                          isReject ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isReject ? (
                          <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {isReject
                          ? 'Auto-Reject'
                          : rule.shortlistDecision === 'approved'
                          ? 'Auto-Shortlist (Approved)'
                          : 'Auto-Shortlist (Evaluating)'}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {catalogMatches} catalog matches
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{rule.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatTriageConditionSummary(rule)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateRule(rule.id, { enabled: !rule.enabled })}
                      aria-pressed={rule.enabled}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                        rule.enabled
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {rule.enabled ? 'Enabled' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteRule(rule.id)}
                      aria-label={`Delete triage rule ${rule.name}`}
                      className="p-2 text-slate-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Inline Condition Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ALL_LICENSE_CATEGORIES.map((cat) => {
                      const active = rule.licenseCategories.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => toggleRuleLicense(rule, cat)}
                          aria-pressed={active}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-slate-900 dark:bg-blue-600 border-slate-900 dark:border-blue-500 text-white'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                          }`}
                        >
                          {LICENSE_CATEGORY_LABELS[cat]}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select
                      aria-label={`Star growth metric for ${rule.name}`}
                      value={rule.starGrowthMetric}
                      onChange={(e) =>
                        updateRule(rule.id, {
                          starGrowthMetric: e.target.value as TriageStarMetric,
                        })
                      }
                      className="h-8 px-2 text-xs liquid-glass-sub rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                    >
                      <option value="starGrowth30dPct">30d Star Growth (%)</option>
                      <option value="starsMonthly">30d New Stars</option>
                    </select>
                    <select
                      aria-label={`Star growth operator for ${rule.name}`}
                      value={rule.starGrowthOperator}
                      onChange={(e) =>
                        updateRule(rule.id, {
                          starGrowthOperator: e.target.value as TriageStarOperator,
                        })
                      }
                      className="h-8 px-2 text-xs liquid-glass-sub rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                    >
                      <option value="gte">&gt;=</option>
                      <option value="lte">&lt;=</option>
                      <option value="any">Any</option>
                    </select>
                    {rule.starGrowthOperator !== 'any' && (
                      <input
                        type="number"
                        min={0}
                        step={rule.starGrowthMetric === 'starGrowth30dPct' ? 1 : 250}
                        aria-label={`Star growth threshold for ${rule.name}`}
                        value={rule.starGrowthThreshold}
                        onChange={(e) =>
                          updateRule(rule.id, {
                            starGrowthThreshold: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-20 h-8 px-2 font-mono text-xs tabular-nums liquid-glass-sub rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
