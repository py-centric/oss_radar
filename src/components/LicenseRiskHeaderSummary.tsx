import { useMemo } from 'react';
import { AlertTriangle, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  computeLicenseRiskBreakdown,
  type LicenseRiskLevel,
} from '../utils/analytics';
import type { EvaluatedRepository } from '../utils/ecosystem';

interface LicenseRiskHeaderSummaryProps {
  allEvaluatedRepos: EvaluatedRepository[];
  className?: string;
}

const RISK_STYLES: Record<
  LicenseRiskLevel,
  { badgeClass: string; Icon: typeof ShieldCheck }
> = {
  low: {
    badgeClass:
      'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
    Icon: ShieldCheck,
  },
  moderate: {
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
    Icon: AlertTriangle,
  },
  elevated: {
    badgeClass:
      'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/70',
    Icon: ShieldAlert,
  },
};

export function LicenseRiskHeaderSummary({
  allEvaluatedRepos,
  className = '',
}: LicenseRiskHeaderSummaryProps) {
  const summary = useMemo(
    () => computeLicenseRiskBreakdown(allEvaluatedRepos),
    [allEvaluatedRepos]
  );

  const { badgeClass, Icon } = RISK_STYLES[summary.riskLevel];
  const total = Math.max(1, summary.total);

  const permissiveWidth = (summary.permissiveCount / total) * 100;
  const weakCopyleftWidth = (summary.weakCopyleftCount / total) * 100;
  const strongCopyleftWidth = (summary.strongCopyleftCount / total) * 100;
  const sourceAvailableWidth = (summary.sourceAvailableCount / total) * 100;
  const unknownWidth = (summary.unknownCount / total) * 100;

  return (
    <section
      aria-label="License risk ratio summary"
      className={`liquid-glass rounded-xl px-4 py-3 space-y-2.5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold border rounded-md ${badgeClass}`}
        >
          <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{summary.riskLabel}</span>
          {summary.exposedStrongCopyleftCount > 0 && (
            <span className="font-mono tabular-nums font-semibold">
              · {summary.exposedStrongCopyleftCount} strong exposed
            </span>
          )}
        </span>

        <div className="flex items-baseline gap-1.5 text-xs text-slate-600 dark:text-slate-400">
          <span className="font-medium text-slate-500 dark:text-slate-400">
            Permissive : Copyleft
          </span>
          <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {summary.ratioLabel}
          </span>
          {summary.copyleftCount > 0 && summary.permissiveCount > 0 && (
            <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              ({summary.permissiveShareOfOsiPct}% / {summary.copyleftShareOfOsiPct}%)
            </span>
          )}
        </div>
      </div>

      {/* Visual proportional breakdown bar */}
      <div
        role="img"
        aria-label={`License mix: ${summary.permissiveCount} permissive (${summary.permissivePct}%), ${summary.copyleftCount} copyleft (${summary.copyleftPct}%), ${summary.sourceAvailableCount} source-available (${summary.sourceAvailablePct}%)`}
        className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex gap-px"
      >
        {summary.permissiveCount > 0 && (
          <div
            style={{ width: `${permissiveWidth}%` }}
            title={`Permissive: ${summary.permissiveCount} repos (${summary.permissivePct}%)`}
            className="h-full bg-[#16A34A] transition-all duration-300"
          />
        )}
        {summary.weakCopyleftCount > 0 && (
          <div
            style={{ width: `${weakCopyleftWidth}%` }}
            title={`Weak Copyleft: ${summary.weakCopyleftCount} repos (${summary.weakCopyleftPct}%)`}
            className="h-full bg-[#D97706] transition-all duration-300"
          />
        )}
        {summary.strongCopyleftCount > 0 && (
          <div
            style={{ width: `${strongCopyleftWidth}%` }}
            title={`Strong Copyleft: ${summary.strongCopyleftCount} repos (${summary.strongCopyleftPct}%)`}
            className="h-full bg-[#DC2626] transition-all duration-300"
          />
        )}
        {summary.sourceAvailableCount > 0 && (
          <div
            style={{ width: `${sourceAvailableWidth}%` }}
            title={`Source-Available: ${summary.sourceAvailableCount} repos (${summary.sourceAvailablePct}%)`}
            className="h-full bg-[#7C3AED] transition-all duration-300"
          />
        )}
        {summary.unknownCount > 0 && (
          <div
            style={{ width: `${unknownWidth}%` }}
            title={`Unknown / Custom: ${summary.unknownCount} repos (${summary.unknownPct}%)`}
            className="h-full bg-slate-400 dark:bg-slate-600 transition-all duration-300"
          />
        )}
      </div>

      {/* Compact tabular breakdown readout */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-xs bg-[#16A34A] shrink-0" aria-hidden="true" />
          <span>
            Permissive{' '}
            <strong className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {summary.permissiveCount}
            </strong>{' '}
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              ({summary.permissivePct}%)
            </span>
          </span>
        </span>

        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-xs bg-[#DC2626] shrink-0" aria-hidden="true" />
          <span>
            Copyleft{' '}
            <strong className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {summary.copyleftCount}
            </strong>{' '}
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              ({summary.copyleftPct}%
              {summary.copyleftCount > 0
                ? `: ${summary.weakCopyleftCount}w / ${summary.strongCopyleftCount}s`
                : ''}
              )
            </span>
          </span>
        </span>

        {summary.sourceAvailableCount > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-[#7C3AED] shrink-0" aria-hidden="true" />
            <span>
              Source-Avail{' '}
              <strong className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {summary.sourceAvailableCount}
              </strong>{' '}
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                ({summary.sourceAvailablePct}%)
              </span>
            </span>
          </span>
        )}

        {summary.unknownCount > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-slate-400 dark:bg-slate-600 shrink-0" aria-hidden="true" />
            <span>
              Unknown{' '}
              <strong className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {summary.unknownCount}
              </strong>
            </span>
          </span>
        )}
      </div>
    </section>
  );
}
