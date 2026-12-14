import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import { evaluateRepoCompatibility } from './ecosystem';
import {
  buildGitCloneCommands,
  buildGitForkCommands,
  compareEvaluatedRepositories,
  recordRepoClone,
  recordRepoFork,
  removeRepoFork,
  sanitizeGitHubSlug,
  sanitizeWorkflowState,
  searchEvaluatedCatalog,
} from './repoWorkflow';

test('buildGitCloneCommands generates HTTPS, SSH, and GitHub CLI commands accurately', () => {
  const ollama = CURATED_REPOSITORIES.find((r) => r.id === 'ollama/ollama')!;
  const cmds = buildGitCloneCommands(ollama);

  assert.equal(cmds.https, 'git clone https://github.com/ollama/ollama.git');
  assert.equal(cmds.ssh, 'git clone git@github.com:ollama/ollama.git');
  assert.equal(cmds.gh, 'gh repo clone ollama/ollama');
});

test('buildGitForkCommands sanitizes organization slug and formats fork URL and gh CLI command', () => {
  const vite = CURATED_REPOSITORIES.find((r) => r.id === 'vitejs/vite')!;

  const withOrg = buildGitForkCommands(vite, 'Core Platform Engineering!');
  assert.equal(withOrg.forkUrl, 'https://github.com/vitejs/vite/fork');
  assert.equal(withOrg.targetOrgSlug, 'core-platform-engineering');
  assert.equal(withOrg.targetFullName, 'core-platform-engineering/vite');
  assert.equal(
    withOrg.ghForkCommand,
    'gh repo fork vitejs/vite --org core-platform-engineering --clone'
  );

  const personal = buildGitForkCommands(vite, '');
  assert.equal(personal.ghForkCommand, 'gh repo fork vitejs/vite --clone');
  assert.equal(personal.targetFullName, 'your-account/vite');
  assert.equal(sanitizeGitHubSlug('  ---  ', 'fallback-org'), 'fallback-org');
});

test('workflow state records clones, forks, removals, and sanitizes stored JSON safely', () => {
  const ollama = CURATED_REPOSITORIES.find((r) => r.id === 'ollama/ollama')!;
  let state = sanitizeWorkflowState(null);
  assert.deepEqual(state, { clonedRepoIds: [], forks: {} });

  state = recordRepoClone(state, ollama.id);
  state = recordRepoClone(state, ollama.id); // deduplicates
  assert.deepEqual(state.clonedRepoIds, ['ollama/ollama']);

  state = recordRepoFork(state, ollama, 'Acme Platform', '2026-12-11');
  assert.equal(state.forks['ollama/ollama']?.targetFullName, 'acme-platform/ollama');
  assert.equal(state.forks['ollama/ollama']?.forkedAt, '2026-12-11');

  const roundTripped = sanitizeWorkflowState(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(roundTripped, state);

  state = removeRepoFork(state, ollama.id);
  assert.equal(state.forks['ollama/ollama'], undefined);
});

test('compareEvaluatedRepositories accurately compares stars, license compatibility, commit velocity, and open issues', () => {
  const ollamaRepo = CURATED_REPOSITORIES.find((r) => r.id === 'ollama/ollama')!;
  const zedRepo = CURATED_REPOSITORIES.find((r) => r.id === 'zed-industries/zed')!;

  const ollamaEval = {
    repo: ollamaRepo,
    evaluation: evaluateRepoCompatibility(ollamaRepo, DEFAULT_ECOSYSTEM_POLICY),
  };
  const zedEval = {
    repo: zedRepo,
    evaluation: evaluateRepoCompatibility(zedRepo, DEFAULT_ECOSYSTEM_POLICY),
  };

  const result = compareEvaluatedRepositories(ollamaEval, zedEval);

  assert.equal(result.starsWinner, 'left');
  assert.equal(result.licenseWinner, 'left'); // MIT Adopt beats GPL-3.0 Restricted
  assert.equal(result.commitVelocityWinner, 'left'); // 173 > 118
  assert.equal(result.openIssuesWinner, 'left'); // fewer open issues
  assert.equal(result.recommendedSide, 'left');
  assert.ok(result.recommendationHeadline.includes('ollama/ollama'));
});

test('searchEvaluatedCatalog prioritizes exact matches and multi-token queries', () => {
  const evaluated = CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
  }));

  const exactMatch = searchEvaluatedCatalog('fastapi', evaluated);
  assert.ok(exactMatch.length >= 1);
  assert.equal(exactMatch[0].repo.id, 'fastapi/fastapi');

  const multiToken = searchEvaluatedCatalog('rust linter', evaluated);
  assert.ok(multiToken.some((item) => item.repo.id === 'astral-sh/ruff'));
});
