import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import { filterAndSortRepos } from './ecosystem';
import {
  getRepoPlatform,
  mapBitbucketRepoToRepo,
  mapCodebergRepoToRepo,
  mapGitLabProjectToRepo,
  sanitizeHttpsUrl,
} from './platforms';
import { buildGitCloneCommands, buildGitForkCommands } from './repoWorkflow';
import { buildConfiguredForkWorkflow, DEFAULT_GITHUB_CONFIG } from './githubConfig';

test('platform filtering in filterAndSortRepos isolates GitLab, Bitbucket, and Codeberg repos', () => {
  const baseFilters = {
    search: '',
    platform: 'gitlab' as const,
    language: 'all',
    framework: 'all',
    licenseSpdx: 'all',
    licenseCategory: 'all' as const,
    compatibility: 'all' as const,
    trendingWindow: 'weekly' as const,
    sortBy: 'trending' as const,
    onlyEcosystemMatch: false,
    zeroOpenIssuesOnly: false,
    activePreset: null,
    customTags: [],
    minCommitVelocity: 0,
    minStarGrowth30dPct: 0,
  };

  const gitlabResults = filterAndSortRepos(CURATED_REPOSITORIES, baseFilters, DEFAULT_ECOSYSTEM_POLICY);
  assert.ok(gitlabResults.length >= 3);
  assert.ok(gitlabResults.every((r) => getRepoPlatform(r.repo) === 'gitlab'));

  const bitbucketResults = filterAndSortRepos(
    CURATED_REPOSITORIES,
    { ...baseFilters, platform: 'bitbucket' },
    DEFAULT_ECOSYSTEM_POLICY
  );
  assert.ok(bitbucketResults.length >= 2);
  assert.ok(bitbucketResults.every((r) => getRepoPlatform(r.repo) === 'bitbucket'));

  const codebergResults = filterAndSortRepos(
    CURATED_REPOSITORIES,
    { ...baseFilters, platform: 'codeberg' },
    DEFAULT_ECOSYSTEM_POLICY
  );
  assert.ok(codebergResults.length >= 1);
  assert.ok(codebergResults.every((r) => getRepoPlatform(r.repo) === 'codeberg'));
});

test('clone and fork commands adapt host, CLI tool, and fork URL for GitLab and Bitbucket', () => {
  const gitlabRepo = {
    owner: 'gitlab-org',
    name: 'gitlab',
    fullName: 'gitlab-org/gitlab',
    platform: 'gitlab' as const,
    url: 'https://gitlab.com/gitlab-org/gitlab',
  };
  const glClone = buildGitCloneCommands(gitlabRepo);
  assert.equal(glClone.host, 'gitlab.com');
  assert.equal(glClone.https, 'git clone https://gitlab.com/gitlab-org/gitlab.git');
  assert.equal(glClone.ssh, 'git clone git@gitlab.com:gitlab-org/gitlab.git');
  assert.equal(glClone.gh, 'glab repo clone gitlab-org/gitlab');

  const glFork = buildGitForkCommands(gitlabRepo, 'core-platform');
  assert.equal(glFork.forkUrl, 'https://gitlab.com/gitlab-org/gitlab/-/forks/new');
  assert.equal(glFork.ghForkCommand, 'glab repo fork gitlab-org/gitlab --org core-platform --clone');

  const bbRepo = {
    owner: 'atlassian',
    name: 'aui',
    fullName: 'atlassian/aui',
    platform: 'bitbucket' as const,
    url: 'https://bitbucket.org/atlassian/aui',
  };
  const bbClone = buildGitCloneCommands(bbRepo);
  assert.equal(bbClone.host, 'bitbucket.org');
  assert.equal(bbClone.https, 'git clone https://bitbucket.org/atlassian/aui.git');
  assert.equal(bbClone.ssh, 'git clone git@bitbucket.org:atlassian/aui.git');

  const bbWorkflow = buildConfiguredForkWorkflow(
    bbRepo,
    { ...DEFAULT_GITHUB_CONFIG, cliTool: 'git', gitProtocol: 'ssh' },
    'platform-eng'
  );
  assert.ok(bbWorkflow.primaryCommand.includes('git@bitbucket.org:platform-eng/aui.git'));
  assert.equal(bbWorkflow.forkUrl, 'https://bitbucket.org/atlassian/aui/fork');
});

test('multi-platform API mappers normalize payloads and reject non-https URLs', () => {
  assert.equal(
    sanitizeHttpsUrl('javascript:alert(1)', 'https://gitlab.com/org/repo'),
    'https://gitlab.com/org/repo'
  );
  assert.equal(
    sanitizeHttpsUrl('http://insecure.example/repo', 'https://bitbucket.org/org/repo'),
    'https://bitbucket.org/org/repo'
  );

  const gl = mapGitLabProjectToRepo({
    id: 101,
    name: 'mesa',
    path_with_namespace: 'mesa/mesa',
    description: 'Graphics driver stack in C++',
    web_url: 'javascript:evil()',
    star_count: 8400,
    forks_count: 2100,
    open_issues_count: 500,
    topics: ['vulkan', 'cpp'],
    license: { key: 'mit' },
  });
  assert.equal(gl.platform, 'gitlab');
  assert.equal(gl.url, 'https://gitlab.com/mesa/mesa');
  assert.equal(gl.licenseSpdx, 'MIT');

  const bb = mapBitbucketRepoToRepo({
    name: 'aui',
    full_name: 'atlassian/aui',
    description: 'UI components',
    language: 'typescript',
    links: { html: { href: 'https://bitbucket.org/atlassian/aui' } },
  });
  assert.equal(bb.platform, 'bitbucket');
  assert.equal(bb.language, 'Typescript');
  assert.equal(bb.url, 'https://bitbucket.org/atlassian/aui');

  const cb = mapCodebergRepoToRepo({
    id: 42,
    name: 'forgejo',
    full_name: 'forgejo/forgejo',
    language: 'Go',
    stars_count: 9000,
    html_url: 'https://codeberg.org/forgejo/forgejo',
  });
  assert.equal(cb.platform, 'codeberg');
  assert.equal(cb.stars, 9000);
});
