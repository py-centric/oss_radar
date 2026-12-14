export const CUSTOM_TAGS_STORAGE_KEY = 'oss_radar_custom_tags_v1';
export const MAX_TAGS_PER_REPO = 8;
export const MAX_TAG_LENGTH = 24;

export const SUGGESTED_CUSTOM_TAGS: string[] = [
  'microservice',
  'cli',
  'security',
  'frontend',
  'observability',
  'data-pipeline',
  'ai-infra',
];

export const DEFAULT_CUSTOM_TAGS: Record<string, string[]> = {
  'ollama/ollama': ['cli', 'ai-infra'],
  'astral-sh/ruff': ['cli', 'security'],
  'fastapi/fastapi': ['microservice'],
  'tokio-rs/tokio': ['microservice'],
  'kubernetes/kubernetes': ['microservice', 'security'],
  'opentofu/opentofu': ['cli', 'security'],
  'denoland/deno': ['cli', 'security'],
  'oven-sh/bun': ['cli'],
};

export interface CustomTagSummary {
  tag: string;
  count: number;
}

export function normalizeCustomTag(raw: string): string | null {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, MAX_TAG_LENGTH)
    .replace(/-$/g, '');

  return cleaned.length > 0 ? cleaned : null;
}

export function getRepoCustomTags(
  tagMap: Record<string, string[]>,
  repoId: string
): string[] {
  return tagMap[repoId] ?? [];
}

export function addCustomTag(
  tagMap: Record<string, string[]>,
  repoId: string,
  rawTag: string
): { nextMap: Record<string, string[]>; addedTag: string | null; error?: string } {
  const normalized = normalizeCustomTag(rawTag);
  if (!normalized) {
    return {
      nextMap: tagMap,
      addedTag: null,
      error: 'Enter a valid label using letters, numbers, or hyphens.',
    };
  }

  const existing = tagMap[repoId] ?? [];
  if (existing.includes(normalized)) {
    return {
      nextMap: tagMap,
      addedTag: null,
      error: `Label "${normalized}" is already assigned to this repository.`,
    };
  }

  if (existing.length >= MAX_TAGS_PER_REPO) {
    return {
      nextMap: tagMap,
      addedTag: null,
      error: `Maximum of ${MAX_TAGS_PER_REPO} custom labels per repository reached.`,
    };
  }

  return {
    nextMap: {
      ...tagMap,
      [repoId]: [...existing, normalized],
    },
    addedTag: normalized,
  };
}

export function removeCustomTag(
  tagMap: Record<string, string[]>,
  repoId: string,
  tagToRemove: string
): Record<string, string[]> {
  const existing = tagMap[repoId];
  if (!existing || !existing.includes(tagToRemove)) {
    return tagMap;
  }

  const updated = existing.filter((tag) => tag !== tagToRemove);
  const nextMap = { ...tagMap };
  if (updated.length === 0) {
    delete nextMap[repoId];
  } else {
    nextMap[repoId] = updated;
  }
  return nextMap;
}

export function collectAllCustomTags(
  tagMap: Record<string, string[]>,
  activeRepoIds?: Set<string>
): CustomTagSummary[] {
  const counts = new Map<string, number>();

  for (const [repoId, tags] of Object.entries(tagMap)) {
    if (activeRepoIds && !activeRepoIds.has(repoId)) continue;
    for (const tag of tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export function sanitizeStoredTagMap(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_CUSTOM_TAGS };
  }

  const sanitized: Record<string, string[]> = {};
  for (const [repoId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!repoId || !Array.isArray(value)) continue;
    const unique: string[] = [];
    for (const item of value) {
      if (typeof item !== 'string') continue;
      const normalized = normalizeCustomTag(item);
      if (normalized && !unique.includes(normalized) && unique.length < MAX_TAGS_PER_REPO) {
        unique.push(normalized);
      }
    }
    if (unique.length > 0) {
      sanitized[repoId] = unique;
    }
  }
  return sanitized;
}
