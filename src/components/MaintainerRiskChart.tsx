import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Crown, ShieldAlert } from 'lucide-react';
import type { GovernanceModel, Repository } from '../types/repo';
import {
  computeMaintainerRiskProfile,
  GOVERNANCE_MODEL_LABELS,
  type MaintainerRiskDatum,
} from '../utils/contributorMetrics';
import type { EvaluatedRepository } from '../utils/ecosystem';
import { ANALYTICS_CHART_MOTION, prefersReducedMotion } from '../utils/chartMotion';

interface MaintainerRiskChartProps {
  allEvaluatedRepos: EvaluatedRepository[];
  onInspectRepo: (repo: Repository) => void;
}

const GOVERNANCE_FILTER_OPTIONS: Array<{ value: GovernanceModel | 'all'; label: string }> = [
  { value: 'all', label: 'All Models' },
  { value: 'bdfl', label: 'BDFL' },
  { value: 'single-maintainer', label: 'Single Maintainer' },
  { value: 'corporate', label: 'Corporate' },
  { value: 'committee', label: 'Committee' },
  { value: 'foundation', label: 'Foundation' },
];

export function MaintainerRiskChart({
  allEvaluatedRepos,
  onInspectRepo,
}: MaintainerRiskChartProps) {
  const [modelFilter, setModelFilter] = useState<GovernanceModel | 'all'>('all');

  const profile = useMemo(
    () => computeMaintainerRiskProfile(allEvaluatedRepos),
    [allEvaluatedRepos]
  );

  const visibleItems = useMemo(() => {
    if (modelFilter === 'all') return profile.items;
    return profile.items.filter((item) => item.governanceModel === modelFilter);
  }, [profile.items, modelFilter]);

  const handleInspectById = (repoId: string) => {
    const match = allEvaluatedRepos.find((item) => item.repo.id === repoId);
    if (match) onInspectRepo(match.repo);
  };

  const animateCharts = !prefersReducedMotion();

  return (
    <section
      aria-label="Contributor and maintainer dependency risk chart"
      className="liquid-glass rounded-xl p-6 space-y-5 analytics-enter"
      style={{ animationDelay: '150ms' }}
    >
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Contributor &amp; Maintainer Risk Dependency Matrix
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Plots repository bus factor (x-axis) against top-maintainer commit share (y-axis) to expose single-author bottlenecks and BDFL governance concentration. Click any point or watchlist row to audit governance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600" aria-hidden="true" />
            High Risk ({profile.summary.highRiskCount})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-600" aria-hidden="true" />
            Moderate ({profile.summary.moderateRiskCount})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
            Low Risk ({profile.summary.lowRiskCount})
          </span>
        </div>
      </div>

      {/* Summary KPI Row + Governance Filter */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span>
            Avg Bus Factor:{' '}
            <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {profile.summary.avgBusFactor}
            </strong>
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
          <span>
            Avg Top-Maintainer Share:{' '}
            <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {profile.summary.avgTopMaintainerSharePct}%
            </strong>
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
          <span>
            Active BDFL Projects:{' '}
            <strong className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
              {profile.summary.activeBdflCount}
            </strong>
          </span>
        </div>

        <div
          role="group"
          aria-label="Filter maintainer risk chart by governance model"
          className="inline-flex flex-wrap items-center gap-1.5"
        >
          {GOVERNANCE_FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setModelFilter(opt.value)}
              aria-pressed={modelFilter === opt.value}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                modelFilter === opt.value
                  ? 'liquid-glass-primary text-white'
                  : 'liquid-glass-btn text-slate-700 dark:text-slate-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Scatter Plot */}
        <div className="lg:col-span-7 space-y-2">
          <div data-testid="chart-maintainer-risk" className="h-[310px] w-full">
            <ResponsiveContainer width="100%" height={310}>
              <ScatterChart margin={{ top: 14, right: 20, left: 0, bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis
                  type="number"
                  dataKey="busFactor"
                  name="Bus Factor"
                  allowDecimals={false}
                  domain={[0, 'dataMax + 2']}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={{ stroke: 'var(--chart-axis)' }}
                  tickLine={false}
                  label={{
                    value: 'Bus Factor (Core Maintainers)',
                    position: 'insideBottom',
                    offset: -10,
                    fill: 'var(--chart-tick)',
                    fontSize: 11,
                  }}
                />
                <YAxis
                  type="number"
                  dataKey="topMaintainerSharePct"
                  name="Top Maintainer Share"
                  unit="%"
                  domain={[0, 100]}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <ZAxis type="number" dataKey="activeContributors90d" range={[60, 260]} />
                <ReferenceLine
                  x={2}
                  stroke="#dc2626"
                  strokeDasharray="4 4"
                  strokeOpacity={0.45}
                />
                <ReferenceLine
                  y={50}
                  stroke="#d97706"
                  strokeDasharray="4 4"
                  strokeOpacity={0.45}
                />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3', stroke: 'var(--chart-axis)' }}
                  wrapperStyle={{ zIndex: 20, outline: 'none' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const d = payload[0].payload as MaintainerRiskDatum;
                    return (
                      <div
                        data-testid="analytics-chart-tooltip"
                        className="liquid-glass-overlay rounded-lg px-3.5 py-2.5 text-xs space-y-1"
                      >
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{d.fullName}</p>
                        <p className="text-slate-600 dark:text-slate-400">
                          {d.governanceLabel}
                          {d.bdflName ? ` · BDFL: ${d.bdflName}` : ''}
                        </p>
                        <div className="pt-1 border-t border-slate-200/70 dark:border-white/[0.08] font-mono tabular-nums space-y-0.5 text-slate-700 dark:text-slate-300">
                          <p>Bus Factor: {d.busFactor}</p>
                          <p>Top Maintainer Share: {d.topMaintainerSharePct}%</p>
                          <p>90d Contributors: {d.activeContributors90d}</p>
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            Dependency Risk: {d.riskScore}/100 ({d.riskLabel})
                          </p>
                        </div>
                      </div>
                    );
                  }}
                />
                <Scatter
                  name="Repositories"
                  data={visibleItems}
                  isAnimationActive={animateCharts}
                  animationBegin={ANALYTICS_CHART_MOTION.scatter.begin}
                  animationDuration={ANALYTICS_CHART_MOTION.scatter.duration}
                  animationEasing={ANALYTICS_CHART_MOTION.scatter.easing}
                  className="cursor-pointer"
                  onClick={(pointData) => {
                    const datum = pointData as unknown as MaintainerRiskDatum | undefined;
                    if (datum?.id) handleInspectById(datum.id);
                  }}
                >
                  {visibleItems.map((entry) => (
                    <Cell
                      key={entry.id}
                      fill={entry.fill}
                      fillOpacity={0.85}
                      stroke="var(--chart-dot-stroke)"
                      strokeWidth={1.5}
                    />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Dashed lines indicate high-concentration thresholds (Bus Factor ≤ 2 or Top Maintainer Share ≥ 50%). Bubble size reflects 90-day active contributor count.
          </p>
        </div>

        {/* Right Rail: High Dependency & Active BDFL Watchlist */}
        <div className="lg:col-span-5 space-y-4">
          <div className="space-y-2">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <ShieldAlert className="w-3.5 h-3.5 text-red-600 dark:text-red-400" aria-hidden="true" />
              Highest Bus-Factor Dependency
            </h3>
            <div className="liquid-glass-sub rounded-lg divide-y divide-slate-200/70 dark:divide-white/[0.08]">
              {profile.items.slice(0, 4).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleInspectById(item.id)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/45 dark:hover:bg-white/[0.04] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {item.fullName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {GOVERNANCE_MODEL_LABELS[item.governanceModel]}
                      {item.bdflName ? ` · ${item.bdflName}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <p
                      className={`text-xs font-semibold ${
                        item.riskLevel === 'high'
                          ? 'text-red-700 dark:text-red-400'
                          : item.riskLevel === 'moderate'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      BF {item.busFactor} · {item.topMaintainerSharePct}%
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Risk {item.riskScore}/100</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <Crown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              Active BDFL-Governed Projects
            </h3>
            <div className="liquid-glass-sub rounded-lg divide-y divide-slate-200/70 dark:divide-white/[0.08]">
              {profile.bdflRepos.slice(0, 4).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleInspectById(item.id)}
                  className="w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left hover:bg-white/45 dark:hover:bg-white/[0.04] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {item.fullName}
                    </p>
                    <p className="text-[11px] text-amber-800 dark:text-amber-300 truncate">
                      BDFL: {item.bdflName}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap shrink-0">
                    BF {item.busFactor} · {item.activeContributors90d} contrib
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
