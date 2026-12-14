import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import type { RepoFilterState } from '../types/repo';
import { filterAndSortRepos } from './ecosystem';
import {
  addCustomTag,
  collectAllCustomTags,
  DEFAULT_CUSTOM_TAGS,
  normalizeCustomTag,
  removeCustomTag,
  sanitizeStoredTagMap,
} from './tags';

const BASE_FILTERS: RepoFilterState = {
  search: '',
  language: 'all',
  framework: 'all',
  licenseSpdx: 'all',
  licenseCategory: 'all',
  compatibility: 'all',
  trendingWindow: 'weekly',
  sortBy: 'trending',
  onlyEcosystemMatch: false,
  zeroOpenIssuesOnly: false,
  activePreset: null,
  customTags: [],
  minCommitVelocity: 0,
  minStarGrowth30dPct: 0,
};

test('normalizeCustomTag trims, lowercases, hyphenates, and rejects invalid inputs', () => {
  assert.equal(normalizeCustomTag('  Micro Service! '), 'micro-service');
  assert.equal(normalizeCustomTag('CLI'), 'cli');
  assert.equal(normalizeCustomTag('api_gateway__v2'), 'api-gateway-v2');
  assert.equal(normalizeCustomTag('   ---   '), null);
  assert.equal(normalizeCustomTag('!!!'), null);
  assert.equal(normalizeCustomTag('a-very-long-custom-label-exceeding-limit'), 'a-very-long-custom-label');
});

test('addCustomTag and removeCustomTag handle deduplication, limits, and cleanup', () => {
  let map: Record<string, string[]> = {};

  const first = addCustomTag(map, 'vitejs/vite', 'Frontend Build');
  assert.equal(first.addedTag, 'frontend-build');
  assert.equal(first.error, undefined);
  map = first.nextMap;
  assert.deepEqual(map['vitejs/vite'], ['frontend-build']);

  const duplicate = addCustomTag(map, 'vitejs/vite', 'FRONTEND_BUILD');
  assert.equal(duplicate.addedTag, null);
  assert.ok(duplicate.error?.includes('already assigned'));

  const invalid = addCustomTag(map, 'vitejs/vite', '   ');
  assert.equal(invalid.addedTag, null);
  assert.ok(invalid.error);

  const afterRemove = removeCustomTag(map, 'vitejs/vite', 'frontend-build');
  assert.equal(afterRemove['vitejs/vite'], undefined);
});

test('collectAllCustomTags aggregates counts sorted by frequency then name', () => {
  const summaries = collectAllCustomTags({
    'repo/a': ['security', 'cli'],
    'repo/b': ['microservice', 'cli'],
    'repo/c': ['cli'],
  });

  assert.deepEqual(summaries, [
    { tag: 'cli', count: 3 },
    { tag: 'microservice', count: 1 },
    { tag: 'security', count: 1 },
  ]);
});

test('sanitizeStoredTagMap normalizes valid entries and drops invalid data', () => {
  const cleaned = sanitizeStoredTagMap({
    'vitejs/vite': ['CLI', 'cli', '!!!', 'Build Tool'],
    'bad/entry': 'not-an-array',
  });

  assert.deepEqual(cleaned, {
    'vitejs/vite': ['cli', 'build-tool'],
  });
});

test('filterAndSortRepos filters accurately by single tag, multiple tags, and tag search query', () => {
  const microserviceOnly = filterAndSortRepos(
    CURATED_REPOSITORIES,
    { ...BASE_FILTERS, customTags: ['microservice'] },
    DEFAULT_ECOSYSTEM_POLICY,
    DEFAULT_CUSTOM_TAGS
  );
  assert.equal(microserviceOnly.length, 3);
  assert.ok(microserviceOnly.some((r) => r.repo.id === 'fastapi/fastapi'));
  assert.ok(microserviceOnly.some((r) => r.repo.id === 'tokio-rs/tokio'));
  assert.ok(microserviceOnly.some((r) => r.repo.id === 'kubernetes/kubernetes'));

  const microserviceAndSecurity = filterAndSortRepos(
    CURATED_REPOSITORIES,
    { ...BASE_FILTERS, customTags: ['microservice', 'security'] },
    DEFAULT_ECOSYSTEM_POLICY,
    DEFAULT_CUSTOM_TAGS
  );
  assert.equal(microserviceAndSecurity.length, 1);
  assert.equal(microserviceAndSecurity[0].repo.id, 'kubernetes/kubernetes');

  const customAddedMap = addCustomTag(DEFAULT_CUSTOM_TAGS, 'vitejs/vite', 'edge-bundler').nextMap;
  const searchMatch = filterAndSortRepos(
    CURATED_REPOSITORIES,
    { ...BASE_FILTERS, search: 'edge-bundler' },
    DEFAULT_ECOSYSTEM_POLICY,
    customAddedMap
  );
  assert.equal(searchMatch.length, 1);
  assert.equal(searchMatch[0].repo.id, 'vitejs/vite');
});
