import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Code2, Layers } from 'lucide-react';
import type { Repository } from '../types/repo';
import {
  computeLanguageDistribution,
  computeStackDistribution,
} from '../utils/analytics';
import { formatCompactNumber, type EvaluatedRepository } from '../utils/ecosystem';
import { ANALYTICS_CHART_MOTION, prefersReducedMotion } from '../utils/chartMotion';
import { LanguageDistributionTooltip, StackDistributionTooltip } from './AnalyticsTooltips';

interface LanguageStackDistributionWidgetProps {
  evaluatedRepos: EvaluatedRepository[];
  onInspectRepo: (repo: Repository) => void;
}

type DistributionMode = 'languages' | 'stacks';
type DistributionMetric = 'count' | 'totalStars';

export function LanguageStackDistributionWidget({
  evaluatedRepos,
  onInspectRepo,
}: LanguageStackDistributionWidgetProps) {
  const [mode, setMode] = useState<DistributionMode>('languages');
  const [metric, setMetric] = useState<DistributionMetric>('count');
  const animateCharts = !prefersReducedMotion();

  const languageSummary = useMemo(
    () => computeLanguageDistribution(evaluatedRepos),
    [evaluatedRepos]
  );

  const stackSummary = useMemo(
    () => computeStackDistribution(evaluatedRepos),
    [evaluatedRepos]
  );

  const handleInspectById = (repoId: string) => {
    const match = evaluatedRepos.find((item) => item.repo.id === repoId);
    if (match) {
      onInspectRepo(match.repo);
    }
  };

  if (evaluatedRepos.length === 0) {
    return (
      <section
        data-testid="language-stack-distribution"
        aria-label="Language and stack distribution"
        className="liquid-glass rounded-xl p-6 text-center space-y-2 card-stagger-enter stagger-1"
      >
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          Language &amp; Stack Distribution
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          No repositories are available in this platform scope to summarize languages or stack layers.
        </p>
      </section>
    );
  }

  const maxLanguageVal = Math.max(
    1,
    ...languageSummary.items.map((item) => (metric === 'count' ? item.count : item.totalStars))
  );
  const maxStackVal = Math.max(
    1,
    ...stackSummary.layers.map((layer) => (metric === 'count' ? layer.count : layer.totalStars))
  );

  return (
    <section
      data-testid="language-stack-distribution"
      aria-label="Language and stack distribution"
      className="liquid-glass rounded-xl p-6 space-y-5 card-stagger-enter stagger-1"
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Language &amp; Engineering Stack Distribution
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Primary runtime languages ({languageSummary.uniqueLanguages}) and stack architecture layers ({stackSummary.uniqueFrameworks} framework tags) weighted by repositories or star reach.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            role="group"
            aria-label="Distribution view mode"
            className="inline-flex items-center p-1 liquid-glass-sub rounded-lg"
          >
            <button
              type="button"
              onClick={() => setMode('languages')}
              aria-pressed={mode === 'languages'}
              data-testid="dist-mode-languages"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                mode === 'languages'
                  ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
              Languages ({languageSummary.uniqueLanguages})
            </button>
            <button
              type="button"
              onClick={() => setMode('stacks')}
              aria-pressed={mode === 'stacks'}
              data-testid="dist-mode-stacks"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                mode === 'stacks'
                  ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              Stack Layers ({stackSummary.layers.length})
            </button>
          </div>

          <div
            role="group"
            aria-label="Distribution weight metric"
            className="inline-flex items-center p-1 liquid-glass-sub rounded-lg"
          >
            <button
              type="button"
              onClick={() => setMetric('count')}
              aria-pressed={metric === 'count'}
              data-testid="dist-metric-repos"
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                metric === 'count'
                  ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              By Repos
            </button>
            <button
              type="button"
              onClick={() => setMetric('totalStars')}
              aria-pressed={metric === 'totalStars'}
              data-testid="dist-metric-stars"
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                metric === 'totalStars'
                  ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              By Stars
            </button>
          </div>
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 liquid-glass-sub rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200/70 dark:divide-white/[0.08]">
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Top Language by Count</p>
          <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-baseline justify-between gap-2">
            <span>{languageSummary.topLanguage?.language ?? '-'}</span>
            {languageSummary.topLanguage && (
              <span className="font-mono text-xs tabular-nums text-blue-700 dark:text-blue-400">
                {languageSummary.topLanguage.count} repos ({languageSummary.topLanguage.repoSharePct}%)
              </span>
            )}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Leading Stack Layer</p>
          <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-baseline justify-between gap-2">
            <span>{stackSummary.topLayer?.layerLabel ?? '-'}</span>
            {stackSummary.topLayer && (
              <span className="font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                {stackSummary.topLayer.count} repos ({stackSummary.topLayer.readinessPct}% ready)
              </span>
            )}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Tracked Footprint</p>
          <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-baseline justify-between gap-2">
            <span className="font-mono tabular-nums">
              {languageSummary.uniqueLanguages} langs · {stackSummary.uniqueFrameworks} stack tags
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
              {formatCompactNumber(languageSummary.totalStars)} ★
            </span>
          </p>
        </div>
      </div>

      {/* Chart + Breakdown Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Recharts Horizontal Bar Visualization */}
        <div className="lg:col-span-6 space-y-4">
          <div data-testid="chart-language-stack" className="h-[380px] w-full">
            <ResponsiveContainer width="100%" height={380}>
              {mode === 'languages' ? (
                <BarChart
                  key={`lang-${metric}-${evaluatedRepos.length}`}
                  data={languageSummary.items}
                  layout="vertical"
                  margin={{ top: 6, right: 20, left: 4, bottom: 4 }}
                  barSize={20}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tickFormatter={(val: number) =>
                      metric === 'totalStars' ? formatCompactNumber(val) : String(val)
                    }
                    tick={{ fill: 'var(--chart-tick)', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    axisLine={{ stroke: 'var(--chart-axis)' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="language"
                    width={92}
                    tick={{ fill: 'var(--chart-tick-strong)', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--chart-cursor)', fillOpacity: 0.7 }}
                    content={<LanguageDistributionTooltip />}
                    wrapperStyle={{ zIndex: 20, outline: 'none' }}
                  />
                  <Bar
                    dataKey={metric}
                    name={metric === 'count' ? 'Repositories' : 'Total Stars'}
                    radius={[0, 4, 4, 0]}
                    isAnimationActive={animateCharts}
                    animationBegin={ANALYTICS_CHART_MOTION.stackedBarBase.begin}
                    animationDuration={ANALYTICS_CHART_MOTION.stackedBarBase.duration}
                    animationEasing={ANALYTICS_CHART_MOTION.stackedBarBase.easing}
                  >
                    {languageSummary.items.map((item) => (
                      <Cell key={item.language} fill={item.color} />
                    ))}
                  </Bar>
                </BarChart>
              ) : (
                <BarChart
                  key={`stack-${metric}-${evaluatedRepos.length}`}
                  data={stackSummary.layers}
                  layout="vertical"
                  margin={{ top: 6, right: 20, left: 4, bottom: 4 }}
                  barSize={22}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tickFormatter={(val: number) =>
                      metric === 'totalStars' ? formatCompactNumber(val) : String(val)
                    }
                    tick={{ fill: 'var(--chart-tick)', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    axisLine={{ stroke: 'var(--chart-axis)' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="layerLabel"
                    width={126}
                    tick={{ fill: 'var(--chart-tick-strong)', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--chart-cursor)', fillOpacity: 0.7 }}
                    content={<StackDistributionTooltip />}
                    wrapperStyle={{ zIndex: 20, outline: 'none' }}
                  />
                  <Bar
                    dataKey={metric}
                    name={metric === 'count' ? 'Repositories' : 'Total Stars'}
                    radius={[0, 4, 4, 0]}
                    isAnimationActive={animateCharts}
                    animationBegin={ANALYTICS_CHART_MOTION.stackedBarBase.begin}
                    animationDuration={ANALYTICS_CHART_MOTION.stackedBarBase.duration}
                    animationEasing={ANALYTICS_CHART_MOTION.stackedBarBase.easing}
                  >
                    {stackSummary.layers.map((layer) => (
                      <Cell key={layer.layerId} fill={layer.color} />
                    ))}
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>

          <div className="liquid-glass-sub rounded-lg p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {mode === 'languages'
                  ? 'Top Language Concentration (Top 3)'
                  : 'Highest Readiness Stack Layers'}
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {evaluatedRepos.length} scoped repos
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2.5 text-xs">
              {(mode === 'languages'
                ? languageSummary.items.slice(0, 3).map((item) => ({
                    key: item.language,
                    title: item.language,
                    sub: `${item.count} repos · ${item.repoSharePct}%`,
                    color: item.color,
                  }))
                : [...stackSummary.layers]
                    .sort((a, b) => b.readinessPct - a.readinessPct || b.count - a.count)
                    .slice(0, 3)
                    .map((layer) => ({
                      key: layer.layerId,
                      title: layer.layerLabel,
                      sub: `${layer.readinessPct}% ready · ${layer.count}`,
                      color: layer.color,
                    }))
              ).map((entry) => (
                <div
                  key={entry.key}
                  className="bg-white/75 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.08] rounded-md px-3 py-2 min-w-0"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{ backgroundColor: entry.color }}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">{entry.title}</span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 truncate">
                    {entry.sub}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Structured Tabular Breakdown */}
        <div className="lg:col-span-6 liquid-glass-sub rounded-lg divide-y divide-slate-200/70 dark:divide-white/[0.08] overflow-hidden">
          {mode === 'languages'
            ? languageSummary.items.map((item, idx) => {
                const value = metric === 'count' ? item.count : item.totalStars;
                const sharePct = metric === 'count' ? item.repoSharePct : item.starSharePct;
                const barWidthPct = Math.max(4, Math.round((value / maxLanguageVal) * 100));
                const staggerClass = `stagger-${Math.min(idx, 14)}`;

                return (
                  <div
                    key={item.language}
                    className={`px-4 py-2.5 space-y-1.5 hover:bg-white/45 dark:hover:bg-white/[0.04] transition-colors row-stagger-enter ${staggerClass}`}
                  >
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="inline-flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: item.color }}
                          aria-hidden="true"
                        />
                        {item.language}
                      </span>
                      <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] shrink-0">
                        <span className="text-slate-600 dark:text-slate-400">
                          {item.count} repos · {formatCompactNumber(item.totalStars)} ★
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 w-9 text-right">
                          {sharePct}%
                        </span>
                      </div>
                    </div>

                    <div className="h-1.5 w-full bg-slate-200/65 dark:bg-white/[0.08] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${barWidthPct}%`, backgroundColor: item.color }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">
                        {item.adopt} adopt / {item.review} review / {item.restricted} restricted
                      </span>
                      {item.topRepos[0] && (
                        <button
                          type="button"
                          onClick={() => handleInspectById(item.topRepos[0].id)}
                          className="font-mono text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300 hover:underline truncate max-w-[175px]"
                        >
                          {item.topRepos[0].fullName}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            : stackSummary.layers.map((layer, idx) => {
                const value = metric === 'count' ? layer.count : layer.totalStars;
                const sharePct = metric === 'count' ? layer.repoSharePct : layer.starSharePct;
                const barWidthPct = Math.max(4, Math.round((value / maxStackVal) * 100));
                const staggerClass = `stagger-${Math.min(idx, 14)}`;

                return (
                  <div
                    key={layer.layerId}
                    className={`px-4 py-2.5 space-y-1.5 hover:bg-white/45 dark:hover:bg-white/[0.04] transition-colors row-stagger-enter ${staggerClass}`}
                  >
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="inline-flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: layer.color }}
                          aria-hidden="true"
                        />
                        {layer.layerLabel}
                      </span>
                      <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] shrink-0">
                        <span className="text-slate-600 dark:text-slate-400">
                          {layer.count} repos · {formatCompactNumber(layer.totalStars)} ★
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 w-9 text-right">
                          {sharePct}%
                        </span>
                      </div>
                    </div>

                    <div className="h-1.5 w-full bg-slate-200/65 dark:bg-white/[0.08] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${barWidthPct}%`, backgroundColor: layer.color }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="truncate max-w-[275px]">
                        {layer.frameworks.map((f) => `${f.name} (${f.count})`).join(' · ')}
                      </span>
                      {layer.topRepos[0] && (
                        <button
                          type="button"
                          onClick={() => handleInspectById(layer.topRepos[0].id)}
                          className="font-mono text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300 hover:underline truncate max-w-[165px]"
                        >
                          {layer.topRepos[0].fullName}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
        </div>
      </div>
    </section>
  );
}
