import type {
  FrameworkBreakdownDatum,
  LanguageDistributionDatum,
  LicenseDistributionDatum,
  StackLayerDistributionDatum,
  StarGrowthDatum,
  StarVelocityChartMetric,
} from '../utils/analytics';
import { formatCompactNumber } from '../utils/ecosystem';

interface TooltipPayloadEntry<T = Record<string, unknown>> {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
  payload?: T;
}

interface CustomTooltipProps<T = Record<string, unknown>> {
  active?: boolean;
  label?: string | number;
  payload?: Array<TooltipPayloadEntry<T>>;
}

const LICENSE_POLICY_HINTS: Record<string, string> = {
  permissive: 'Commercial-friendly · minimal attribution obligation',
  'weak-copyleft': 'File-level disclosure · legal review recommended',
  'strong-copyleft': 'Derivative disclosure · restricted for proprietary distribution',
  'source-available': 'Commercial restriction · verify vendor license terms',
  unknown: 'Unverified SPDX identifier · requires manual audit',
};

export function LicenseDistributionTooltip({
  active,
  payload,
}: CustomTooltipProps<LicenseDistributionDatum>) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div
      data-testid="analytics-chart-tooltip"
      className="liquid-glass-overlay rounded-lg px-3.5 py-2.5 text-xs space-y-1.5 max-w-[240px]"
    >
      <div className="flex items-center gap-2">
        <span
          className="w-2.5 h-2.5 rounded-xs shrink-0"
          style={{ backgroundColor: item.color }}
          aria-hidden="true"
        />
        <span className="font-semibold text-slate-900 dark:text-slate-100">{item.label}</span>
      </div>
      <div className="flex items-baseline justify-between gap-4 font-mono tabular-nums">
        <span className="text-slate-600 dark:text-slate-400">{item.count} repositories</span>
        <span className="font-semibold text-slate-900 dark:text-slate-100">{item.percentage}%</span>
      </div>
      <p className="pt-1 border-t border-slate-200/70 dark:border-white/[0.08] text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
        {LICENSE_POLICY_HINTS[item.category] ?? 'SPDX license class distribution'}
      </p>
    </div>
  );
}

export function FrameworkReadinessTooltip({
  active,
  label,
  payload,
}: CustomTooltipProps<FrameworkBreakdownDatum>) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload;
  if (!datum) return null;

  const readyPct = datum.total > 0 ? Math.round((datum.adopt / datum.total) * 100) : 0;

  return (
    <div
      data-testid="analytics-chart-tooltip"
      className="liquid-glass-overlay rounded-lg px-3.5 py-2.5 text-xs space-y-2 min-w-[205px]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-200/70 dark:border-white/[0.08] pb-1.5">
        <span className="font-semibold text-slate-900 dark:text-slate-100">{datum.framework || String(label)}</span>
        <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
          {datum.total} repos
        </span>
      </div>
      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 font-sans text-slate-700 dark:text-slate-300">
            <span className="w-2 h-2 rounded-xs bg-[#16A34A]" aria-hidden="true" />
            Ready to Adopt
          </span>
          <span className="font-semibold text-emerald-700 dark:text-emerald-400">{datum.adopt}</span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 font-sans text-slate-700 dark:text-slate-300">
            <span className="w-2 h-2 rounded-xs bg-[#D97706]" aria-hidden="true" />
            Needs Review
          </span>
          <span className="font-semibold text-amber-700 dark:text-amber-400">{datum.review}</span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 font-sans text-slate-700 dark:text-slate-300">
            <span className="w-2 h-2 rounded-xs bg-[#DC2626]" aria-hidden="true" />
            Restricted
          </span>
          <span className="font-semibold text-red-700 dark:text-red-400">{datum.restricted}</span>
        </div>
      </div>
      <div className="pt-1 border-t border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between text-[11px]">
        <span className="text-slate-500 dark:text-slate-400">Adoption readiness</span>
        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">{readyPct}%</span>
      </div>
    </div>
  );
}

export function StarGrowthMomentumTooltip({
  active,
  payload,
  windowLabel,
}: CustomTooltipProps<StarGrowthDatum> & { windowLabel: string }) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload;
  if (!datum) return null;

  const statusColor =
    datum.status === 'adopt'
      ? 'text-emerald-700 dark:text-emerald-400'
      : datum.status === 'review'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-red-700 dark:text-red-400';

  const statusText =
    datum.status === 'adopt'
      ? 'Ready to Adopt'
      : datum.status === 'review'
      ? 'Needs Review'
      : 'Restricted';

  return (
    <div
      data-testid="analytics-chart-tooltip"
      className="liquid-glass-overlay rounded-lg px-3.5 py-2.5 text-xs space-y-1.5 min-w-[210px]"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{datum.fullName}</span>
      </div>
      <div className="flex items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          {datum.language} · <span className="font-mono text-slate-700 dark:text-slate-300">{datum.licenseSpdx}</span>
        </span>
        <span className={`font-semibold ${statusColor}`}>{statusText}</span>
      </div>
      <div className="pt-1.5 border-t border-slate-200/70 dark:border-white/[0.08] flex items-baseline justify-between gap-4 font-mono tabular-nums">
        <span className="font-sans text-slate-500 dark:text-slate-400">{windowLabel} gain</span>
        <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
          +{datum.growth.toLocaleString()} ★
        </span>
      </div>
      <p className="text-[11px] text-slate-400 dark:text-slate-500">Click bar to open audit drawer</p>
    </div>
  );
}

export function RisingTrendsTooltip({
  active,
  label,
  payload,
}: CustomTooltipProps<{ week: string; commits: number; starsGained: number }>) {
  if (!active || !payload || payload.length === 0) return null;

  const commitsEntry = payload.find((p) => p.dataKey === 'commits');
  const starsEntry = payload.find((p) => p.dataKey === 'starsGained');
  const commits = Number(commitsEntry?.value ?? 0);
  const stars = Number(starsEntry?.value ?? 0);
  const starsPerCommit = commits > 0 ? (stars / commits).toFixed(1) : '0.0';

  return (
    <div
      data-testid="analytics-chart-tooltip"
      className="liquid-glass-overlay rounded-lg px-3.5 py-2.5 text-xs space-y-1.5 min-w-[195px]"
    >
      <p className="font-semibold text-slate-900 dark:text-slate-100 border-b border-slate-200/70 dark:border-white/[0.08] pb-1">
        {String(label)}
      </p>
      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 font-sans text-slate-600 dark:text-slate-300">
            <span className="w-2 h-2 rounded-xs bg-blue-600" aria-hidden="true" />
            Weekly Commits
          </span>
          <span className="font-semibold text-slate-900 dark:text-slate-100">{commits.toLocaleString()}</span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 font-sans text-slate-600 dark:text-slate-300">
            <span className="w-2 h-2 rounded-full bg-emerald-600" aria-hidden="true" />
            Star Growth
          </span>
          <span className="font-semibold text-emerald-700 dark:text-emerald-400">+{stars.toLocaleString()}</span>
        </div>
      </div>
      <div className="pt-1 border-t border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <span>Momentum ratio</span>
        <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">{starsPerCommit} ★/commit</span>
      </div>
    </div>
  );
}

export function ShortlistVelocityTooltip({
  active,
  label,
  payload,
  metric,
}: CustomTooltipProps & { metric: StarVelocityChartMetric }) {
  if (!active || !payload || payload.length === 0) return null;

  const sorted = [...payload].sort((a, b) => Number(b.value ?? 0) - Number(a.value ?? 0));
  const combined = sorted.reduce((sum, entry) => sum + Number(entry.value ?? 0), 0);

  const formatVal = (num: number): string => {
    if (metric === 'growth-index') {
      const diff = num - 100;
      return `${num} (${diff >= 0 ? '+' : ''}${diff}%)`;
    }
    if (metric === 'monthly-velocity') {
      return `+${num.toLocaleString()}/mo`;
    }
    return `${formatCompactNumber(num)} ★`;
  };

  return (
    <div
      data-testid="analytics-chart-tooltip"
      className="liquid-glass-overlay rounded-lg px-3.5 py-2.5 text-xs space-y-1.5 min-w-[220px]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-200/70 dark:border-white/[0.08] pb-1">
        <span className="font-semibold text-slate-900 dark:text-slate-100">{String(label)}</span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {metric === 'monthly-velocity'
            ? 'Monthly gain'
            : metric === 'growth-index'
            ? 'Index (M1=100)'
            : 'Cumulative'}
        </span>
      </div>
      <div className="space-y-1">
        {sorted.map((entry) => (
          <div
            key={String(entry.dataKey ?? entry.name)}
            className="flex items-center justify-between gap-4"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span
                className="w-2 h-2 rounded-xs shrink-0"
                style={{ backgroundColor: entry.color || '#2563EB' }}
                aria-hidden="true"
              />
              <span className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[135px]">
                {String(entry.name)}
              </span>
            </span>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">
              {formatVal(Number(entry.value ?? 0))}
            </span>
          </div>
        ))}
      </div>
      {metric === 'monthly-velocity' && sorted.length > 1 && (
        <div className="pt-1 border-t border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between text-[11px]">
          <span className="text-slate-500 dark:text-slate-400">Combined velocity</span>
          <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
            +{combined.toLocaleString()}/mo
          </span>
        </div>
      )}
    </div>
  );
}

export function CumulativeTimelineTooltip({ active, label, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const sorted = [...payload].sort((a, b) => Number(b.value ?? 0) - Number(a.value ?? 0));

  return (
    <div
      data-testid="analytics-chart-tooltip"
      className="liquid-glass-overlay rounded-lg px-3.5 py-2.5 text-xs space-y-1.5 min-w-[215px]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-200/70 dark:border-white/[0.08] pb-1">
        <span className="font-semibold text-slate-900 dark:text-slate-100">{String(label)}</span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">Cumulative stars</span>
      </div>
      <div className="space-y-1">
        {sorted.map((entry) => (
          <div
            key={String(entry.dataKey ?? entry.name)}
            className="flex items-center justify-between gap-4"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span
                className="w-2 h-2 rounded-xs shrink-0"
                style={{ backgroundColor: entry.color || '#2563EB' }}
                aria-hidden="true"
              />
              <span className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[130px]">
                {String(entry.name)}
              </span>
            </span>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">
              {Number(entry.value ?? 0).toLocaleString()}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function LanguageDistributionTooltip({
  active,
  payload,
}: CustomTooltipProps<LanguageDistributionDatum>) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div
      data-testid="analytics-chart-tooltip"
      className="liquid-glass-overlay rounded-lg px-3.5 py-2.5 text-xs space-y-1.5 min-w-[215px]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-200/70 dark:border-white/[0.08] pb-1">
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
          <span
            className="w-2.5 h-2.5 rounded-xs shrink-0"
            style={{ backgroundColor: item.color }}
            aria-hidden="true"
          />
          {item.language}
        </span>
        <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
          {item.repoSharePct}% catalog
        </span>
      </div>
      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-600 dark:text-slate-400">Tracked repos</span>
          <span className="font-semibold text-slate-900 dark:text-slate-100">{item.count}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-600 dark:text-slate-400">Combined stars</span>
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {formatCompactNumber(item.totalStars)} ({item.starSharePct}%)
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-600 dark:text-slate-400">Avg weekly commits</span>
          <span className="font-semibold text-slate-900 dark:text-slate-100">{item.avgCommitVelocity}/wk</span>
        </div>
      </div>
      <div className="pt-1 border-t border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between text-[11px] font-mono tabular-nums">
        <span className="text-emerald-700 dark:text-emerald-400">{item.adopt} adopt</span>
        <span className="text-amber-700 dark:text-amber-400">{item.review} review</span>
        <span className="text-red-700 dark:text-red-400">{item.restricted} restricted</span>
      </div>
    </div>
  );
}

export function StackDistributionTooltip({
  active,
  payload,
}: CustomTooltipProps<StackLayerDistributionDatum>) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div
      data-testid="analytics-chart-tooltip"
      className="liquid-glass-overlay rounded-lg px-3.5 py-2.5 text-xs space-y-1.5 min-w-[230px] max-w-[270px]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-200/70 dark:border-white/[0.08] pb-1">
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
          <span
            className="w-2.5 h-2.5 rounded-xs shrink-0"
            style={{ backgroundColor: item.color }}
            aria-hidden="true"
          />
          {item.layerLabel}
        </span>
        <span className="font-mono tabular-nums text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
          {item.readinessPct}% ready
        </span>
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{item.description}</p>
      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-600 dark:text-slate-400">Deduplicated repos</span>
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {item.count} ({item.repoSharePct}%)
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-600 dark:text-slate-400">Total layer stars</span>
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {formatCompactNumber(item.totalStars)} ({item.starSharePct}%)
          </span>
        </div>
      </div>
      <div className="pt-1 border-t border-slate-200/70 dark:border-white/[0.08] text-[11px] text-slate-600 dark:text-slate-400">
        Top tags: {item.frameworks.slice(0, 4).map((f) => `${f.name} (${f.count})`).join(' · ')}
      </div>
    </div>
  );
}

