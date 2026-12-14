import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import { evaluateRepoCompatibility } from './ecosystem';
import { resolveSbomDatasetEntries, serializeSbomJson, type SbomShortlistItem } from './sbom';
import {
  buildSbomCompliancePdfModel,
  buildSbomPdfFilename,
  describeSpdxCopyleftAndCommercialImpact,
  generateSbomCompliancePdf,
} from './sbomPdf';

function buildMixedComplianceEntries(): SbomShortlistItem[] {
  const vite = CURATED_REPOSITORIES.find((r) => r.id === 'vitejs/vite') ?? CURATED_REPOSITORIES[0];
  const opentofu =
    CURATED_REPOSITORIES.find((r) => r.id === 'opentofu/opentofu') ?? CURATED_REPOSITORIES[1];
  const zed =
    CURATED_REPOSITORIES.find((r) => r.licenseSpdx === 'GPL-3.0') ?? CURATED_REPOSITORIES[3];

  return [
    {
      shortlist: {
        repoId: vite.id,
        decision: 'approved',
        notes: 'Cleared permissive build dependency.',
        addedAt: '2026-12-11',
      },
      evaluated: {
        repo: vite,
        evaluation: evaluateRepoCompatibility(vite, DEFAULT_ECOSYSTEM_POLICY),
      },
    },
    {
      shortlist: {
        repoId: opentofu.id,
        decision: 'evaluating',
        notes: 'MPL-2.0 file-level isolation verified.',
        addedAt: '2026-12-11',
      },
      evaluated: {
        repo: opentofu,
        evaluation: evaluateRepoCompatibility(opentofu, DEFAULT_ECOSYSTEM_POLICY),
      },
    },
    {
      shortlist: {
        repoId: zed.id,
        decision: 'rejected',
        notes: 'Strong copyleft blocked for binary bundling.',
        addedAt: '2026-12-11',
      },
      evaluated: {
        repo: zed,
        evaluation: evaluateRepoCompatibility(zed, DEFAULT_ECOSYSTEM_POLICY),
      },
    },
  ];
}

test('generateSbomCompliancePdf creates valid jsPDF binary document with %PDF header and accurate posture counts', () => {
  const entries = buildMixedComplianceEntries();
  const sbomJson = serializeSbomJson('cyclonedx', entries, {
    organizationName: 'Acme Enterprise Audit',
    policy: DEFAULT_ECOSYSTEM_POLICY,
    datasetSource: 'shortlist-all',
    generatedAt: '2026-12-11T12:00:00.000Z',
  });

  const result = generateSbomCompliancePdf(entries, sbomJson, {
    format: 'cyclonedx',
    datasetSource: 'shortlist-all',
    organizationName: 'Acme Enterprise Audit',
    policy: DEFAULT_ECOSYSTEM_POLICY,
    generatedAt: '2026-12-11T12:00:00.000Z',
  });

  assert.ok(result.pdfBytes instanceof Uint8Array);
  assert.ok(result.pdfBytes.byteLength > 1500);
  const magicHeader = new TextDecoder().decode(result.pdfBytes.slice(0, 5));
  assert.equal(magicHeader, '%PDF-');
  assert.equal(result.pageCount, 1);
  assert.equal(
    result.filename,
    'oss-radar-sbom-compliance-audit-acme-enterprise-audit-shortlist-cyclonedx-1.5-2026-12-11.pdf'
  );
  assert.equal(result.model.posture.totalComponents, 3);
  assert.equal(result.model.posture.permissiveCount, 1);
  assert.equal(result.model.posture.weakCopyleftCount, 1);
  assert.equal(result.model.posture.strongCopyleftCount, 1);
});

test('generateSbomCompliancePdf paginates full catalog SPDX 2.3 inventory across multiple PDF pages cleanly', () => {
  const allEvaluated = CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
  }));
  const fullEntries = resolveSbomDatasetEntries('catalog-all', [], allEvaluated, '2026-12-11');
  const spdxJson = serializeSbomJson('spdx', fullEntries, {
    organizationName: 'Global FinTech Corp',
    policy: DEFAULT_ECOSYSTEM_POLICY,
    datasetSource: 'catalog-all',
    generatedAt: '2026-12-11T12:00:00.000Z',
  });

  const result = generateSbomCompliancePdf(fullEntries, spdxJson, {
    format: 'spdx',
    datasetSource: 'catalog-all',
    organizationName: 'Global FinTech Corp',
    policy: DEFAULT_ECOSYSTEM_POLICY,
    generatedAt: '2026-12-11T12:00:00.000Z',
  });

  assert.ok(result.pageCount >= 2);
  const pdfText = new TextDecoder('latin1').decode(result.pdfBytes);
  assert.ok(pdfText.includes('Global FinTech Corp'));
  assert.ok(pdfText.includes('SPDX-2.3'));
});

test('describeSpdxCopyleftAndCommercialImpact and buildSbomPdfFilename map copyleft triggers accurately', () => {
  const agpl = describeSpdxCopyleftAndCommercialImpact('AGPL-3.0');
  assert.ok(agpl.copyleftCondition.includes('Network Copyleft'));
  assert.ok(agpl.commercialImpact.includes('Prohibited'));

  const lgpl = describeSpdxCopyleftAndCommercialImpact('LGPL-3.0');
  assert.ok(lgpl.commercialImpact.includes('dynamic linking'));

  const model = buildSbomCompliancePdfModel([], '{}', {
    format: 'spdx',
    datasetSource: 'shortlist-approved',
    organizationName: 'Core Platform',
    policy: DEFAULT_ECOSYSTEM_POLICY,
    generatedAt: '2026-12-11T10:00:00.000Z',
  });
  assert.equal(model.posture.totalComponents, 0);
  assert.equal(
    buildSbomPdfFilename('spdx', 'shortlist-approved', 'Core Platform', '2026-12-11'),
    'oss-radar-sbom-compliance-audit-core-platform-approved-spdx-2.3-2026-12-11.pdf'
  );
});
