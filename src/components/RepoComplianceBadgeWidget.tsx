import { useMemo, useState } from 'react';
import { Award, Check, Copy } from 'lucide-react';
import type {
  CompatibilityEvaluation,
  Repository,
  ShortlistEntry,
} from '../types/repo';
import {
  buildComplianceBadge,
  type ComplianceBadgeFormat,
  type ComplianceBadgeStyle,
} from '../utils/complianceBadge';

interface RepoComplianceBadgeWidgetProps {
  repo: Repository;
  evaluation: CompatibilityEvaluation;
  shortlistEntry?: ShortlistEntry;
  organizationName?: string;
}

const STYLE_OPTIONS: Array<{ id: ComplianceBadgeStyle; label: string }> = [
  { id: 'flat', label: 'Flat' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'compact', label: 'Compact' },
];

const FORMAT_OPTIONS: Array<{ id: ComplianceBadgeFormat; label: string }> = [
  { id: 'markdown', label: 'Markdown' },
  { id: 'html', label: 'HTML' },
  { id: 'both', label: 'Both' },
];

export function RepoComplianceBadgeWidget({
  repo,
  evaluation,
  shortlistEntry,
  organizationName,
}: RepoComplianceBadgeWidgetProps) {
  const [badgeStyle, setBadgeStyle] = useState<ComplianceBadgeStyle>('flat');
  const [formatTab, setFormatTab] = useState<ComplianceBadgeFormat>('markdown');
  const [includeLicense, setIncludeLicense] = useState(true);
  const [includeShortlistDecision, setIncludeShortlistDecision] = useState(true);
  const [includeOrganization, setIncludeOrganization] = useState(false);
  const [copiedTarget, setCopiedTarget] = useState<'markdown' | 'html' | null>(null);

  const badge = useMemo(
    () =>
      buildComplianceBadge(
        repo,
        evaluation,
        {
          style: badgeStyle,
          includeLicense,
          includeShortlistDecision,
          includeOrganization,
          organizationName,
        },
        shortlistEntry
      ),
    [
      repo,
      evaluation,
      badgeStyle,
      includeLicense,
      includeShortlistDecision,
      includeOrganization,
      organizationName,
      shortlistEntry,
    ]
  );

  const activeSnippet = useMemo(() => {
    if (formatTab === 'markdown') return badge.markdownSnippet;
    if (formatTab === 'html') return badge.htmlSnippet;
    return `<!-- Markdown README -->\n${badge.markdownSnippet}\n\n<!-- HTML README -->\n${badge.htmlSnippet}`;
  }, [badge, formatTab]);

  const handleCopy = async (kind: 'markdown' | 'html') => {
    const text = kind === 'markdown' ? badge.markdownSnippet : badge.htmlSnippet;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('Clipboard API unavailable');
      }
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', 'true');
      textarea.className = 'sr-only';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(textarea);
      }
    }
    setCopiedTarget(kind);
    window.setTimeout(() => {
      setCopiedTarget((prev) => (prev === kind ? null : prev));
    }, 2400);
  };

  return (
    <section
      data-testid="repo-compliance-badge-widget"
      className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/[0.08] card-stagger-enter stagger-2"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Award className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
            README Compliance Badge Generator
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Generate copy-ready Markdown or HTML status shields reflecting active OSS Radar policy.
          </p>
        </div>

        <div
          role="group"
          aria-label="Badge shape style"
          className="inline-flex items-center p-0.5 liquid-glass-sub rounded-lg shrink-0"
        >
          {STYLE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setBadgeStyle(opt.id)}
              aria-pressed={badgeStyle === opt.id}
              data-testid={`badge-style-${opt.id}`}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                badgeStyle === opt.id
                  ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Live Visual Shield Preview */}
      <div className="liquid-glass-sub rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={badge.svgDataUri}
              alt={badge.altText}
              data-testid="badge-visual-preview"
              className="h-6 w-auto block shrink-0"
            />
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
            {badge.valueSegment}
          </span>
        </div>

        {/* Customization Checkboxes */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2.5 border-t border-slate-200/70 dark:border-white/[0.08] text-xs text-slate-700 dark:text-slate-300">
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeLicense}
              onChange={(e) => setIncludeLicense(e.target.checked)}
              data-testid="badge-opt-license"
              className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-blue-600 focus:ring-blue-600"
            />
            <span>Include SPDX ({repo.licenseSpdx})</span>
          </label>

          {shortlistEntry && (
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeShortlistDecision}
                onChange={(e) => setIncludeShortlistDecision(e.target.checked)}
                data-testid="badge-opt-decision"
                className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-blue-600 focus:ring-blue-600"
              />
              <span>Team decision ({shortlistEntry.decision})</span>
            </label>
          )}

          {organizationName && (
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeOrganization}
                onChange={(e) => setIncludeOrganization(e.target.checked)}
                data-testid="badge-opt-org"
                className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-blue-600 focus:ring-blue-600"
              />
              <span>Include org name</span>
            </label>
          )}
        </div>
      </div>

      {/* Format Tabs & Snippet Preview */}
      <div className="liquid-glass-sub rounded-lg overflow-hidden">
        <div className="px-3 py-2 bg-slate-100/55 dark:bg-white/[0.03] border-b border-slate-200/70 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="README snippet format"
            className="inline-flex items-center p-0.5 liquid-glass-sub rounded-md"
          >
            {FORMAT_OPTIONS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={formatTab === tab.id}
                onClick={() => setFormatTab(tab.id)}
                data-testid={`badge-format-tab-${tab.id}`}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  formatTab === tab.id
                    ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleCopy('markdown')}
              data-testid="badge-copy-markdown-btn"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 liquid-glass-btn rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {copiedTarget === 'markdown' ? (
                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="w-3 h-3 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              )}
              {copiedTarget === 'markdown' ? 'Copied MD' : 'Copy Markdown'}
            </button>

            <button
              type="button"
              onClick={() => handleCopy('html')}
              data-testid="badge-copy-html-btn"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white liquid-glass-primary rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {copiedTarget === 'html' ? (
                <Check className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Copy className="w-3 h-3" aria-hidden="true" />
              )}
              {copiedTarget === 'html' ? 'Copied HTML' : 'Copy HTML'}
            </button>
          </div>
        </div>

        <pre
          data-testid="badge-snippet-preview"
          className="p-3 text-[11px] leading-relaxed font-mono text-slate-800 dark:text-slate-200 bg-slate-50/40 dark:bg-black/25 overflow-x-auto whitespace-pre-wrap break-all select-all"
        >
          {activeSnippet}
        </pre>

        {copiedTarget && (
          <div
            role="status"
            data-testid="badge-copy-status"
            className="px-3 py-1.5 border-t border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/50 text-[11px] font-medium text-emerald-800 dark:text-emerald-300"
          >
            Copied {copiedTarget === 'markdown' ? 'Markdown' : 'HTML'} compliance badge snippet to clipboard.
          </div>
        )}
      </div>
    </section>
  );
}
