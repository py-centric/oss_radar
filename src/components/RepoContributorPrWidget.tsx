import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Crown, GitPullRequest, ShieldAlert, Users } from 'lucide-react';
import type { Repository } from '../types/repo';
import {
  computeContributorAndPrMetrics,
  GOVERNANCE_MODEL_LONG_LABELS,
} from '../utils/contributorMetrics';

interface RepoContributorPrWidgetProps {
  repo: Repository;
}

export function RepoContributorPrWidget({ repo }: RepoContributorPrWidgetProps) {
  const metrics = useMemo(() => computeContributorAndPrMetrics(repo), [repo]);
  const { governance } = metrics;

  const riskTextClass =
    metrics.riskLevel === 'high'
      ? 'text-red-700 dark:text-red-400'
      : metrics.riskLevel === 'moderate'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-emerald-700 dark:text-emerald-400';

  const riskBarClass =
    metrics.riskLevel === 'high'
      ? 'bg-red-600'
      : metrics.riskLevel === 'moderate'
      ? 'bg-amber-500'
      : 'bg-emerald-600';

  return (
    <div className="space-y-6 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
      {/* Governance & BDFL Status */}
      <section aria-label="Governance and BDFL status" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Crown className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            Governance &amp; BDFL Status
          </h3>
          <span className={`text-xs font-semibold whitespace-nowrap ${riskTextClass}`}>
            Bus Factor {governance.busFactor} · {metrics.riskLabel}
          </span>
        </div>

        <div className="liquid-glass-sub rounded-lg divide-y divide-slate-200/70 dark:divide-white/[0.08]">
          <div className="px-4 py-3 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Governance Model</p>
              <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {GOVERNANCE_MODEL_LONG_LABELS[governance.model]}
              </p>
              {governance.summary && (
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {governance.summary}
                </p>
              )}
            </div>
            <div className="text-right shrink-0">
              <p className="text-xs text-slate-500 dark:text-slate-400">Dependency Risk</p>
              <p className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${riskTextClass}`}>
                {metrics.riskScore}/100
              </p>
            </div>
          </div>

          {governance.bdfl ? (
            <div className="px-4 py-3 bg-slate-100/55 dark:bg-white/[0.025] space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {governance.bdfl.name}
                  {governance.bdfl.handle ? (
                    <span className="ml-1.5 font-mono font-normal text-slate-500 dark:text-slate-400">
                      @{governance.bdfl.handle}
                    </span>
                  ) : null}
                </span>
                <span
                  className={`text-xs font-semibold whitespace-nowrap ${
                    governance.bdfl.status === 'active'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {governance.bdfl.status === 'active'
                    ? `BDFL Active${governance.bdfl.sinceYear ? ` · Since ${governance.bdfl.sinceYear}` : ''}`
                    : 'BDFL Emeritus'}
                </span>
              </div>
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">{governance.bdfl.role}</p>
              {governance.bdfl.note && (
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{governance.bdfl.note}</p>
              )}
            </div>
          ) : (
            <div className="px-4 py-2.5 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>Benevolent Dictator (BDFL)</span>
              <span className="font-medium text-slate-800 dark:text-slate-200">Not applicable · Distributed stewardship</span>
            </div>
          )}

          {/* Maintainer Commit Concentration Breakdown */}
          <div className="px-4 py-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                Top Maintainer Commit Share
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {governance.topMaintainerSharePct}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full overflow-hidden bg-slate-200/65 dark:bg-white/[0.08] flex">
              <div
                className={riskBarClass}
                style={{ width: `${metrics.contributorTiers[0].sharePct}%` }}
                title={`${metrics.contributorTiers[0].label}: ${metrics.contributorTiers[0].sharePct}%`}
              />
              <div
                className="bg-blue-600"
                style={{ width: `${metrics.contributorTiers[1].sharePct}%` }}
                title={`${metrics.contributorTiers[1].label}: ${metrics.contributorTiers[1].sharePct}%`}
              />
              <div
                className="bg-slate-300 dark:bg-slate-600"
                style={{ width: `${metrics.contributorTiers[2].sharePct}%` }}
                title={`${metrics.contributorTiers[2].label}: ${metrics.contributorTiers[2].sharePct}%`}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
              {metrics.contributorTiers.map((tier, idx) => (
                <span key={tier.label} className="inline-flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-xs shrink-0 ${
                      idx === 0 ? riskBarClass : idx === 1 ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate max-w-[130px]">{tier.label}</span>
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {tier.sharePct}%
                  </strong>
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Contributor Activity & PR Velocity Breakdown */}
      <section aria-label="Contributor activity and pull request velocity" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <GitPullRequest className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            Contributor Activity &amp; PR Velocity
          </h3>
          <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
            <Users className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
            {metrics.activeContributors90d.toLocaleString()} active (90d)
          </span>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 liquid-glass-sub rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200/70 dark:divide-white/[0.08]">
          <div className="px-3 py-2.5">
            <dt className="text-[11px] text-slate-500 dark:text-slate-400">PRs Merged / Wk</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {metrics.prsMergedPerWeek}
            </dd>
            <dd className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {metrics.prsOpenedPerWeek} opened
            </dd>
          </div>
          <div className="px-3 py-2.5">
            <dt className="text-[11px] text-slate-500 dark:text-slate-400">Merge Rate</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {metrics.prMergeRatePct}%
            </dd>
            <dd className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {metrics.reviewParticipationPct}% reviewed
            </dd>
          </div>
          <div className="px-3 py-2.5">
            <dt className="text-[11px] text-slate-500 dark:text-slate-400">Median Merge</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {metrics.medianTimeToMergeHours}h
            </dd>
            <dd className="text-[11px] text-slate-500 dark:text-slate-400">time to merge</dd>
          </div>
          <div className="px-3 py-2.5">
            <dt className="text-[11px] text-slate-500 dark:text-slate-400">Core / New</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {metrics.coreMaintainers} core
            </dd>
            <dd className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
              +{metrics.newContributors30d} new (30d)
            </dd>
          </div>
        </dl>

        <div
          data-testid="drawer-pr-velocity-chart"
          className="liquid-glass-sub rounded-lg p-3.5 space-y-2"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-700 dark:text-slate-300">6-Week PR Throughput</span>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-slate-300 dark:bg-slate-500" aria-hidden="true" />
                Opened
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-blue-600 dark:bg-blue-500" aria-hidden="true" />
                Merged
              </span>
            </div>
          </div>

          <div className="h-[140px] w-full">
            <ResponsiveContainer width="100%" height={140}>
              <BarChart
                data={metrics.weeklyPrSeries}
                margin={{ top: 4, right: 6, left: -16, bottom: 0 }}
                barGap={2}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis
                  dataKey="week"
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                  axisLine={{ stroke: 'var(--chart-axis)' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'var(--chart-track)', fillOpacity: 0.45 }}
                  contentStyle={{
                    backgroundColor: 'var(--tooltip-bg)',
                    borderColor: 'var(--tooltip-border)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: 'var(--tooltip-text)',
                  }}
                  itemStyle={{ color: 'var(--tooltip-text)' }}
                  labelStyle={{ color: 'var(--chart-tick)', marginBottom: '2px' }}
                />
                <Bar
                  dataKey="opened"
                  name="PRs Opened"
                  fill="var(--chart-bar-muted)"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="merged"
                  name="PRs Merged"
                  fill="#3B82F6"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>
    </div>
  );
}
