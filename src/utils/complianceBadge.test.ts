import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import { evaluateRepoCompatibility } from './ecosystem';
import { buildComplianceBadge } from './complianceBadge';

test('compliance badge maps adopt, review, and restricted verdicts to semantic colors and labels', () => {
  const adoptRepo = CURATED_REPOSITORIES.find((r) => r.licenseSpdx === 'MIT')!;
  const reviewRepo = CURATED_REPOSITORIES.find((r) => r.licenseSpdx === 'MPL-2.0')!;
  const restrictedRepo = CURATED_REPOSITORIES.find((r) => r.licenseSpdx === 'GPL-3.0')!;

  const adoptBadge = buildComplianceBadge(
    adoptRepo,
    evaluateRepoCompatibility(adoptRepo, DEFAULT_ECOSYSTEM_POLICY),
    {
      style: 'flat',
      includeLicense: true,
      includeShortlistDecision: false,
      includeOrganization: false,
    }
  );
  assert.equal(adoptBadge.statusLabel, 'Ready to Adopt');
  assert.equal(adoptBadge.statusColorHex, '#16A34A');
  assert.ok(adoptBadge.valueSegment.includes(adoptRepo.licenseSpdx));
  assert.ok(adoptBadge.markdownSnippet.startsWith('[!['));
  assert.ok(adoptBadge.htmlSnippet.includes('<img src='));
  assert.ok(adoptBadge.svgMarkup.includes(adoptBadge.statusColorHex));

  const reviewBadge = buildComplianceBadge(
    reviewRepo,
    evaluateRepoCompatibility(reviewRepo, DEFAULT_ECOSYSTEM_POLICY),
    {
      style: 'rounded',
      includeLicense: true,
      includeShortlistDecision: false,
      includeOrganization: true,
      organizationName: 'Acme Platform',
    }
  );
  assert.equal(reviewBadge.statusLabel, 'Legal Review');
  assert.equal(reviewBadge.statusColorHex, '#D97706');
  assert.equal(reviewBadge.labelSegment, 'OSS Radar · Acme Platform');
  assert.ok(reviewBadge.shieldsUrl.includes('style=for-the-badge'));

  const restrictedBadge = buildComplianceBadge(
    restrictedRepo,
    evaluateRepoCompatibility(restrictedRepo, DEFAULT_ECOSYSTEM_POLICY),
    {
      style: 'compact',
      includeLicense: false,
      includeShortlistDecision: true,
      includeOrganization: false,
    },
    {
      repoId: restrictedRepo.id,
      decision: 'rejected',
      notes: 'Blocked due to copyleft',
      addedAt: '2026-12-01T00:00:00Z',
    }
  );
  assert.equal(restrictedBadge.statusLabel, 'Restricted');
  assert.equal(restrictedBadge.statusColorHex, '#DC2626');
  assert.equal(restrictedBadge.valueSegment, 'Restricted · Rejected');
  assert.equal(restrictedBadge.labelSegment, 'OSS Radar');
  assert.ok(!restrictedBadge.valueSegment.includes('GPL-3.0'));
});

test('compliance badge escapes HTML and Markdown special characters safely', () => {
  const repo = {
    ...CURATED_REPOSITORIES[0],
    id: 'org/repo<script>',
    fullName: 'org/[weird]&"repo"',
    licenseSpdx: 'MIT',
    url: 'https://github.com/org/repo',
  };

  const badge = buildComplianceBadge(
    repo,
    evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
    {
      style: 'flat',
      includeLicense: true,
      includeShortlistDecision: false,
      includeOrganization: true,
      organizationName: 'R&D <Core>',
    }
  );

  assert.ok(!badge.svgMarkup.includes('<script>'));
  assert.ok(!badge.svgMarkup.includes('R&D <Core>'));
  assert.ok(badge.svgMarkup.includes('R&amp;D &lt;Core&gt;'));
  assert.ok(badge.markdownSnippet.includes('\\[weird\\]'));
  assert.ok(badge.htmlSnippet.includes('&quot;repo&quot;'));
});
