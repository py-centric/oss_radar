import { useMemo, useState } from 'react';
import type { Repository } from '../types/repo';
import {
  computeEcosystemHealthScore,
  HEALTH_WEIGHT_PRESETS,
  type HealthStatusBand,
  type HealthWeightPresetId,
} from '../utils/analytics';
import type { EvaluatedRepository } from '../utils/ecosystem';

interface EcosystemHealthWidgetProps {
  allEvaluatedRepos: EvaluatedRepository[];
  onInspectRepo: (repo: Repository) => void;
}

const PRESET_ORDER: HealthWeightPresetId[] = [
  'balanced',
  'compliance',
  'velocity',
  'stability',
];

const BAND_STYLES: Record<
  HealthStatusBand,
  { stroke: string; text: string; bar: string; label: string }
> = {
  strong: {
    stroke: '#16A34A',
    text: 'text-emerald-700 dark:text-emerald-400',
    bar: 'bg-emerald-600',
    label: 'Healthy',
  },
  moderate: {
    stroke: '#D97706',
    text: 'text-amber-700 dark:text-amber-400',
    bar: 'bg-amber-500',
    label: 'Moderate',
  },
  attention: {
    stroke: '#DC2626',
    text: 'text-red-700 dark:text-red-400',
    bar: 'bg-red-600',
    label: 'Attention',
  },
};

export function EcosystemHealthWidget({
  allEvaluatedRepos,
  onInspectRepo,
}: EcosystemHealthWidgetProps) {
  const [presetId, setPresetId] = useState<HealthWeightPresetId>('balanced');

  const activePreset = HEALTH_WEIGHT_PRESETS[presetId];
  const health = useMemo(
    () => computeEcosystemHealthScore(allEvaluatedRepos, activePreset.weights),
    [allEvaluatedRepos, activePreset.weights]
  );

  const overallBand = BAND_STYLES[health.status];

  // Radial gauge geometry
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (Math.max(0, Math.min(100, health.overallScore)) / 100) * circumference;

  const handleInspectById = (repoId: string) => {
    const found = allEvaluatedRepos.find((item) => item.repo.id === repoId);
    if (found) onInspectRepo(found.repo);
  };

  if (allEvaluatedRepos.length === 0) {
    return (
      <section
        aria-label="Ecosystem health score"
        className="liquid-glass rounded-xl p-6"
      >
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          Ecosystem Health Score
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Track repositories in the radar to compute an overall health index across commit velocity, license permissiveness, and open issue ratios.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="Ecosystem health score"
      data-testid="ecosystem-health-widget"
      className="liquid-glass rounded-xl overflow-hidden"
    >
      {/* Header Row with Weighting Preset Segmented Control */}
      <div className="px-6 py-5 border-b border-slate-200/70 dark:border-white/[0.08] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Ecosystem Health Score
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Composite score combining commit velocity, SPDX license permissiveness, and open issue ratio across {health.repoCount} tracked repositories.
          </p>
        </div>

        <div className="flex flex-col items-start md:items-end gap-1.5 shrink-0">
          <div
            role="group"
            aria-label="Health score weighting profile"
            className="inline-flex items-center p-1 liquid-glass-sub rounded-lg"
          >
            {PRESET_ORDER.map((id) => {
              const preset = HEALTH_WEIGHT_PRESETS[id];
              const isSelected = presetId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPresetId(id)}
                  aria-pressed={isSelected}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isSelected
                      ? 'bg-white/95 dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {activePreset.description}
          </span>
        </div>
      </div>

      {/* Main Split: Radial Gauge + 3 Weighted Pillars */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Composite Radial Gauge */}
        <div className="lg:col-span-4 p-6 border-b lg:border-b-0 lg:border-r border-slate-200/70 dark:border-white/[0.08] flex flex-col justify-between gap-5">
          <div className="flex items-center gap-6">
            <div className="relative w-32 h-32 shrink-0">
              <svg
                viewBox="0 0 128 128"
                className="w-full h-full -rotate-90"
                role="img"
                aria-label={`Overall ecosystem health score ${health.overallScore} out of 100, Grade ${health.grade} (${health.ratingLabel})`}
              >
                <circle
                  cx="64"
                  cy="64"
                  r={radius}
                  fill="none"
                  stroke="var(--chart-track)"
                  strokeWidth="10"
                />
                <circle
                  cx="64"
                  cy="64"
                  r={radius}
                  fill="none"
                  stroke={overallBand.stroke}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span
                  data-testid="ecosystem-health-overall-score"
                  className="font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-100 leading-none"
                >
                  {health.overallScore}
                </span>
                <span className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  / 100
                </span>
              </div>
            </div>

            <div className="min-w-0 space-y-1.5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Composite Rating</p>
              <div className="flex items-baseline gap-2">
                <span className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                  Grade {health.grade}
                </span>
                <span className={`text-sm font-semibold ${overallBand.text}`}>
                  {health.ratingLabel}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Weighted sum across {activePreset.label.toLowerCase()} engineering priorities.
              </p>
            </div>
          </div>

          {/* Formula Contribution Breakdown */}
          <div className="pt-4 border-t border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span>Weighted pts</span>
            <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
              {health.pillars
                .map((p) => `+${p.weightedContribution}`)
                .join(' · ')}{' '}
              = <strong className="text-slate-950 dark:text-white">{health.overallScore}</strong>
            </span>
          </div>
        </div>

        {/* Right: 3 Core Health Pillars */}
        <div className="lg:col-span-8 p-6 flex flex-col justify-between gap-6">
          <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08]">
            {health.pillars.map((pillar, idx) => {
              const style = BAND_STYLES[pillar.status];
              return (
                <div
                  key={pillar.key}
                  data-testid={`health-pillar-${pillar.key}`}
                  className={`${idx === 0 ? 'pb-4' : idx === health.pillars.length - 1 ? 'pt-4' : 'py-4'} space-y-2`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{pillar.label}</h3>
                      <span className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        Weight {pillar.weightPct}%
                      </span>
                    </div>

                    <div className="flex items-baseline gap-2.5 text-xs shrink-0">
                      <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                        {pillar.headlineValue}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                        ·
                      </span>
                      <span className={`font-semibold ${style.text}`}>{style.label}</span>
                      <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {pillar.score}/100
                      </span>
                    </div>
                  </div>

                  <div
                    className="h-2 w-full rounded-full bg-slate-200/65 dark:bg-white/[0.08] overflow-hidden"
                    role="progressbar"
                    aria-label={`${pillar.label} score`}
                    aria-valuenow={pillar.score}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className={`h-full rounded-full ${style.bar}`}
                      style={{ width: `${pillar.score}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{pillar.detail}</span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      +{pillar.weightedContribution} pts to total
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer Highlights: Top Health Leaders vs. Repos Dragging Score Down */}
      <div className="px-6 py-4 bg-slate-100/55 dark:bg-white/[0.025] border-t border-slate-200/70 dark:border-white/[0.08] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="space-y-2 min-w-0">
          <p className="font-medium text-slate-700 dark:text-slate-300">Highest Health Repositories</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {health.topHealthyRepos.map((repo) => (
              <button
                key={repo.id}
                type="button"
                onClick={() => handleInspectById(repo.id)}
                className="inline-flex items-center gap-1.5 text-left text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 focus-visible:outline-none focus-visible:underline whitespace-nowrap"
              >
                <span className="font-medium text-slate-900 dark:text-slate-100">{repo.repoName}</span>
                <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                  {repo.healthScore}
                </span>
                <span className="text-slate-400 dark:text-slate-500 font-mono">{repo.licenseSpdx}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 min-w-0 md:border-l md:border-slate-200/70 dark:md:border-white/[0.08] md:pl-5">
          <p className="font-medium text-slate-700 dark:text-slate-300">Needs Attention (Lowest Health Score)</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {health.attentionRepos.map((repo) => (
              <button
                key={repo.id}
                type="button"
                onClick={() => handleInspectById(repo.id)}
                className="inline-flex items-center gap-1.5 text-left text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 focus-visible:outline-none focus-visible:underline whitespace-nowrap"
              >
                <span className="font-medium text-slate-900 dark:text-slate-100">{repo.repoName}</span>
                <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 font-semibold">
                  {repo.healthScore}
                </span>
                <span className="text-slate-400 dark:text-slate-500 font-mono">
                  {repo.licenseSpdx} · {repo.issuesPer1kStars.toFixed(1)}/1k
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
