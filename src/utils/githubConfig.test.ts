import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_REPOSITORIES } from '../data/repositories';
import {
  buildConfiguredForkWorkflow,
  buildTokenAuthSnippet,
  DEFAULT_GITHUB_CONFIG,
  isValidGitHubTokenFormat,
  resolvePreferredCloneProtocol,
  sanitizeGitHubConfig,
} from './githubConfig';

test('sanitizeGitHubConfig validates fields and never retains token properties', () => {
  const sanitized = sanitizeGitHubConfig({
    cliTool: 'gh',
    gitProtocol: 'ssh',
    defaultForkOrg: 'Acme Platform!',
    token: 'ghp_should_never_be_persisted',
  });

  assert.equal(sanitized.cliTool, 'gh');
  assert.equal(sanitized.gitProtocol, 'ssh');
  assert.equal(sanitized.defaultForkOrg, 'acme-platform');
  assert.equal('token' in sanitized, false);

  const fallback = sanitizeGitHubConfig({ cliTool: 'invalid', gitProtocol: 'ftp' });
  assert.deepEqual(fallback, DEFAULT_GITHUB_CONFIG);
});

test('resolvePreferredCloneProtocol selects gh or git transport protocol accurately', () => {
  assert.equal(
    resolvePreferredCloneProtocol({ cliTool: 'gh', gitProtocol: 'https', defaultForkOrg: '' }),
    'gh'
  );
  assert.equal(
    resolvePreferredCloneProtocol({ cliTool: 'git', gitProtocol: 'https', defaultForkOrg: '' }),
    'https'
  );
  assert.equal(
    resolvePreferredCloneProtocol({ cliTool: 'git', gitProtocol: 'ssh', defaultForkOrg: '' }),
    'ssh'
  );
});

test('buildConfiguredForkWorkflow adapts fork command between gh CLI and git CLI', () => {
  const ollama = CURATED_REPOSITORIES.find((r) => r.id === 'ollama/ollama')!;

  const ghFlow = buildConfiguredForkWorkflow(ollama, {
    cliTool: 'gh',
    gitProtocol: 'https',
    defaultForkOrg: 'acme-org',
  });
  assert.equal(ghFlow.cliTool, 'gh');
  assert.equal(ghFlow.primaryCommand, 'gh repo fork ollama/ollama --org acme-org --clone');

  const gitSshFlow = buildConfiguredForkWorkflow(ollama, {
    cliTool: 'git',
    gitProtocol: 'ssh',
    defaultForkOrg: 'acme-org',
  });
  assert.equal(gitSshFlow.cliTool, 'git');
  assert.equal(
    gitSshFlow.primaryCommand,
    'git clone git@github.com:acme-org/ollama.git && cd ollama && git remote add upstream git@github.com:ollama/ollama.git'
  );
});

test('isValidGitHubTokenFormat accepts standard tokens and rejects whitespace or short values', () => {
  assert.equal(isValidGitHubTokenFormat('ghp_1234567890abcdef1234'), true);
  assert.equal(isValidGitHubTokenFormat('github_pat_11ABC_xyz987654321'), true);
  assert.equal(isValidGitHubTokenFormat('short'), false);
  assert.equal(isValidGitHubTokenFormat('ghp_bad\r\nheader_injection'), false);
  assert.equal(isValidGitHubTokenFormat('ghp_with spaces inside'), false);
});

test('buildTokenAuthSnippet outputs safe env-var snippet without embedded secrets', () => {
  const ghSnippet = buildTokenAuthSnippet({
    cliTool: 'gh',
    gitProtocol: 'https',
    defaultForkOrg: '',
  });
  assert.ok(ghSnippet.includes('gh auth login --with-token'));
  assert.ok(ghSnippet.includes('$GITHUB_TOKEN'));

  const gitSnippet = buildTokenAuthSnippet({
    cliTool: 'git',
    gitProtocol: 'https',
    defaultForkOrg: '',
  });
  assert.ok(gitSnippet.includes('git config'));
});
