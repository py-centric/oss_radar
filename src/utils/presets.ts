import type { QuickFilterPresetId, RepoFilterState } from '../types/repo';
import type { EvaluatedRepository } from './ecosystem';

export const FRONTEND_FRAMEWORKS = new Set([
  'React',
  'Next.js',
  'Vite',
  'Tailwind CSS',
  'Vue',
  'Svelte',
]);

export const BACKEND_FRAMEWORKS = new Set([
  'FastAPI',
  'Django',
  'Tokio',
  'Kubernetes',
  'Database',
  'Runtime',
]);

export interface QuickFilterPreset {
  id: QuickFilterPresetId;
  label: string;
  description: string;
  buildFilters: (base: RepoFilterState) => RepoFilterState;
  matchesRepo: (item: EvaluatedRepository) => boolean;
}

export const QUICK_FILTER_PRESETS: QuickFilterPreset[] = [
  {
    id: 'prod-frontend',
    label: 'Production Ready Frontend',
    description: 'Adoptable, permissive UI & web build tools with 50k+ stars and SECURITY.md',
    buildFilters: (base) => ({
      ...base,
      search: '',
      language: 'all',
      framework: 'all',
      licenseSpdx: 'all',
      licenseCategory: 'permissive',
      compatibility: 'adopt',
      sortBy: 'trending',
      onlyEcosystemMatch: false,
      zeroOpenIssuesOnly: false,
      activePreset: 'prod-frontend',
      customTags: [],
      minCommitVelocity: 0,
      minStarGrowth30dPct: 0,
    }),
    matchesRepo: ({ repo, evaluation }) =>
      evaluation.status === 'adopt' &&
      evaluation.licenseCategory === 'permissive' &&
      repo.stars >= 50000 &&
      repo.hasSecurityPolicy &&
      repo.frameworks.some((fw) => FRONTEND_FRAMEWORKS.has(fw)),
  },
  {
    id: 'permissive-backend',
    label: 'Permissive Backend',
    description: 'MIT, Apache-2.0, and BSD backend, API, runtime, and database infrastructure',
    buildFilters: (base) => ({
      ...base,
      search: '',
      language: 'all',
      framework: 'all',
      licenseSpdx: 'all',
      licenseCategory: 'permissive',
      compatibility: 'all',
      sortBy: 'stars',
      onlyEcosystemMatch: false,
      zeroOpenIssuesOnly: false,
      activePreset: 'permissive-backend',
      customTags: [],
      minCommitVelocity: 0,
      minStarGrowth30dPct: 0,
    }),
    matchesRepo: ({ repo, evaluation }) =>
      evaluation.licenseCategory === 'permissive' &&
      repo.frameworks.some((fw) => BACKEND_FRAMEWORKS.has(fw)),
  },
  {
    id: 'zero-open-issues',
    label: 'Zero Open Issues',
    description: 'Repositories with 0 open GitHub issues tracked in the catalog',
    buildFilters: (base) => ({
      ...base,
      search: '',
      language: 'all',
      framework: 'all',
      licenseSpdx: 'all',
      licenseCategory: 'all',
      compatibility: 'all',
      sortBy: 'stars',
      onlyEcosystemMatch: false,
      zeroOpenIssuesOnly: true,
      activePreset: 'zero-open-issues',
      customTags: [],
      minCommitVelocity: 0,
      minStarGrowth30dPct: 0,
    }),
    matchesRepo: ({ repo }) => repo.openIssues === 0,
  },
  {
    id: 'ai-llm',
    label: 'Permissive AI / LLM',
    description: 'Fast-growing AI and LLM tooling under permissive open-source licenses',
    buildFilters: (base) => ({
      ...base,
      search: '',
      language: 'all',
      framework: 'AI/LLM',
      licenseSpdx: 'all',
      licenseCategory: 'permissive',
      compatibility: 'all',
      sortBy: 'trending',
      onlyEcosystemMatch: false,
      zeroOpenIssuesOnly: false,
      activePreset: 'ai-llm',
      customTags: [],
      minCommitVelocity: 0,
      minStarGrowth30dPct: 0,
    }),
    matchesRepo: ({ repo, evaluation }) =>
      evaluation.licenseCategory === 'permissive' &&
      repo.frameworks.includes('AI/LLM'),
  },
  {
    id: 'license-risk',
    label: 'License Risk Watch',
    description: 'Copyleft or source-available projects restricted by active organization policy',
    buildFilters: (base) => ({
      ...base,
      search: '',
      language: 'all',
      framework: 'all',
      licenseSpdx: 'all',
      licenseCategory: 'all',
      compatibility: 'restricted',
      sortBy: 'trending',
      onlyEcosystemMatch: false,
      zeroOpenIssuesOnly: false,
      activePreset: 'license-risk',
      customTags: [],
      minCommitVelocity: 0,
      minStarGrowth30dPct: 0,
    }),
    matchesRepo: ({ evaluation }) => evaluation.status === 'restricted',
  },
];

export function getQuickFilterPreset(
  presetId: QuickFilterPresetId | null
): QuickFilterPreset | undefined {
  if (!presetId) return undefined;
  return QUICK_FILTER_PRESETS.find((preset) => preset.id === presetId);
}
