import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import { evaluateRepoCompatibility } from './ecosystem';
import {
  buildCycloneDxSbom,
  buildSbomFilename,
  buildSpdxSbom,
  serializeSbomJson,
  summarizeSbomCoverage,
  type SbomShortlistItem,
} from './sbom';

function buildSampleShortlist(): SbomShortlistItem[] {
  const vite = CURATED_REPOSITORIES.find((r) => r.id === 'vitejs/vite') ?? CURATED_REPOSITORIES[0];
  const opentofu =
    CURATED_REPOSITORIES.find((r) => r.id === 'opentofu/opentofu') ?? CURATED_REPOSITORIES[1];
  const unverified = {
    ...CURATED_REPOSITORIES[2],
    id: 'custom/unlicensed-tool',
    fullName: 'custom/unlicensed-tool',
    owner: 'custom',
    name: 'unlicensed-tool',
    licenseSpdx: 'NOASSERTION',
  };

  return [
    {
      shortlist: {
        repoId: vite.id,
        decision: 'approved',
        notes: 'Approved for web platform build pipeline.',
        addedAt: '2026-12-10',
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
        notes: 'Legal reviewing MPL-2.0 file-level obligations.',
        addedAt: '2026-12-10',
      },
      evaluated: {
        repo: opentofu,
        evaluation: evaluateRepoCompatibility(opentofu, DEFAULT_ECOSYSTEM_POLICY),
      },
    },
    {
      shortlist: {
        repoId: unverified.id,
        decision: 'rejected',
        notes: 'Missing SPDX license header.',
        addedAt: '2026-12-11',
      },
      evaluated: {
        repo: unverified,
        evaluation: evaluateRepoCompatibility(unverified, DEFAULT_ECOSYSTEM_POLICY),
      },
    },
  ];
}

test('CycloneDX 1.5 SBOM builder generates valid schema with purl, licenses, and compliance properties', () => {
  const entries = buildSampleShortlist();
  const doc = buildCycloneDxSbom(entries, {
    organizationName: 'Acme Platform Engineering',
    policy: DEFAULT_ECOSYSTEM_POLICY,
    scope: 'all',
    generatedAt: '2026-12-11T10:00:00.000Z',
  });

  assert.equal(doc.bomFormat, 'CycloneDX');
  assert.equal(doc.specVersion, '1.5');
  assert.match(doc.serialNumber, /^urn:uuid:[0-9a-f-]{36}$/);
  assert.equal(doc.components.length, 3);
  assert.equal(doc.dependencies[0].dependsOn.length, 3);

  const viteComponent = doc.components[0];
  assert.equal(viteComponent.purl, 'pkg:github/vitejs/vite');
  assert.deepEqual(viteComponent.licenses, [{ license: { id: 'MIT' } }]);
  assert.ok(
    viteComponent.properties.some(
      (p) => p.name === 'oss-radar:team-decision' && p.value === 'approved'
    )
  );
  assert.ok(
    viteComponent.properties.some(
      (p) =>
        p.name === 'oss-radar:review-notes' &&
        p.value === 'Approved for web platform build pipeline.'
    )
  );

  // Unverified license uses { name: 'NOASSERTION' } rather than invalid SPDX id
  const unverifiedComponent = doc.components[2];
  assert.deepEqual(unverifiedComponent.licenses, [{ license: { name: 'NOASSERTION' } }]);
});

test('SPDX 2.3 SBOM builder generates unique SPDXIDs, relationships, and respects approved-only scope', () => {
  const entries = buildSampleShortlist();
  const fullSpdx = buildSpdxSbom(entries, {
    organizationName: 'Acme Platform Engineering',
    scope: 'all',
    generatedAt: '2026-12-11T10:00:00.000Z',
  });

  assert.equal(fullSpdx.spdxVersion, 'SPDX-2.3');
  assert.equal(fullSpdx.dataLicense, 'CC0-1.0');
  assert.equal(fullSpdx.SPDXID, 'SPDXRef-DOCUMENT');
  assert.equal(fullSpdx.packages.length, 3);
  assert.equal(fullSpdx.documentDescribes.length, 3);
  assert.equal(fullSpdx.relationships.length, 3);

  const spdxIds = new Set(fullSpdx.packages.map((p) => p.SPDXID));
  assert.equal(spdxIds.size, 3);
  for (const pkg of fullSpdx.packages) {
    assert.match(pkg.SPDXID, /^SPDXRef-Package-[A-Za-z0-9.-]+$/);
    assert.equal(pkg.externalRefs[0].referenceType, 'purl');
    assert.ok(pkg.externalRefs[0].referenceLocator.startsWith('pkg:github/'));
  }

  // Approved-only scope narrows export to approved shortlist items only
  const approvedOnly = buildSpdxSbom(entries, {
    organizationName: 'Acme Platform Engineering',
    scope: 'approved-only',
    generatedAt: '2026-12-11T10:00:00.000Z',
  });
  assert.equal(approvedOnly.packages.length, 1);
  assert.equal(approvedOnly.packages[0].name, 'vitejs/vite');
  assert.equal(approvedOnly.packages[0].licenseConcluded, 'MIT');
});

test('SBOM coverage summary, JSON serialization, and filename conventions behave accurately', () => {
  const entries = buildSampleShortlist();
  const allSummary = summarizeSbomCoverage(entries, 'all');
  assert.equal(allSummary.totalShortlisted, 3);
  assert.equal(allSummary.includedCount, 3);
  assert.equal(allSummary.approvedCount, 1);
  assert.equal(allSummary.evaluatingCount, 1);
  assert.equal(allSummary.rejectedCount, 1);
  assert.equal(allSummary.permissiveCount, 1);
  assert.equal(allSummary.nonPermissiveCount, 2);
  assert.equal(allSummary.unverifiedLicenseCount, 1);

  const approvedSummary = summarizeSbomCoverage(entries, 'approved-only');
  assert.equal(approvedSummary.includedCount, 1);
  assert.equal(approvedSummary.permissiveCount, 1);
  assert.equal(approvedSummary.nonPermissiveCount, 0);

  const rawJson = serializeSbomJson('cyclonedx', entries, {
    organizationName: 'Acme Platform',
    scope: 'approved-only',
    generatedAt: '2026-12-11T10:00:00.000Z',
  });
  const parsed = JSON.parse(rawJson);
  assert.equal(parsed.bomFormat, 'CycloneDX');
  assert.equal(parsed.components.length, 1);

  assert.equal(
    buildSbomFilename('cyclonedx', 'all', '2026-12-11'),
    'oss-radar-sbom-cyclonedx-1.5-2026-12-11.cdx.json'
  );
  assert.equal(
    buildSbomFilename('spdx', 'approved-only', '2026-12-11'),
    'oss-radar-sbom-approved-spdx-2.3-2026-12-11.spdx.json'
  );
});

test('SBOM dataset scopes, platform-aware PURLs, and preview generation options work accurately', async () => {
  const {
    buildDatasetSbomFilename,
    buildRepoPurl,
    computeSbomPreviewDiagnostics,
    resolveSbomDatasetEntries,
  } = await import('./sbom');

  assert.equal(
    buildRepoPurl({ owner: ' Inkscape ', name: 'inkscape', platform: 'gitlab', url: 'https://gitlab.com/inkscape/inkscape' }).replace(/\s+/g, ''),
    'pkg:gitlab/inkscape/inkscape'
  );
  assert.equal(
    buildRepoPurl({ owner: 'forgejo', name: 'forgejo', platform: 'codeberg', url: 'https://codeberg.org/forgejo/forgejo' }),
    'pkg:generic/codeberg.org/forgejo/forgejo'
  );

  const shortlist = buildSampleShortlist();
  const allEvaluated = CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
  }));

  const adoptableDataset = resolveSbomDatasetEntries(
    'catalog-adoptable',
    shortlist,
    allEvaluated,
    '2026-12-11'
  );
  assert.ok(adoptableDataset.length > 0);
  assert.ok(adoptableDataset.every((item) => item.evaluated.evaluation.status === 'adopt'));

  const minifiedJson = serializeSbomJson('cyclonedx', shortlist, {
    organizationName: 'Acme Platform',
    prettyPrint: false,
    includeComplianceProperties: false,
    includeReviewNotes: false,
    generatedAt: '2026-12-11T10:00:00.000Z',
  });
  assert.equal(minifiedJson.split('\n').length, 1);
  const parsedMin = JSON.parse(minifiedJson);
  assert.ok(
    !parsedMin.components[0].properties.some(
      (p: { name: string }) => p.name === 'oss-radar:review-notes'
    )
  );

  const diag = computeSbomPreviewDiagnostics('spdx', minifiedJson, shortlist, {
    organizationName: 'Acme Platform',
    generatedAt: '2026-12-11T10:00:00.000Z',
  });
  assert.equal(diag.specVersion, 'SPDX-2.3 (ISO/IEC 5962)');
  assert.equal(diag.lineCount, 1);
  assert.ok(diag.byteSize > 100);

  assert.equal(
    buildDatasetSbomFilename('cyclonedx', 'catalog-adoptable', '2026-12-11'),
    'oss-radar-sbom-adoptable-catalog-cyclonedx-1.5-2026-12-11.cdx.json'
  );
});

test('SBOM risk level and language filters narrow inventory, risk counts, metadata, and filenames accurately', async () => {
  const {
    buildDatasetSbomFilename,
    extractSbomAvailableLanguages,
    filterSbomComponents,
    summarizeSbomRiskBuckets,
  } = await import('./sbom');

  const allEvaluated = CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
  }));
  const fullInventory: SbomShortlistItem[] = allEvaluated.map((evaluated) => ({
    shortlist: {
      repoId: evaluated.repo.id,
      decision: evaluated.evaluation.status === 'adopt' ? 'approved' : 'evaluating',
      notes: '',
      addedAt: '2026-12-11',
    },
    evaluated,
  }));

  const riskCounts = summarizeSbomRiskBuckets(fullInventory);
  assert.equal(riskCounts.all, fullInventory.length);
  assert.equal(riskCounts.lowPermissive, 24);
  assert.equal(riskCounts.moderateWeakCopyleft, 1);
  assert.equal(riskCounts.strongCopyleft, 5);
  assert.equal(riskCounts.sourceAvailable, 3);
  assert.equal(riskCounts.highCopyleftRestricted, 8);

  const languages = extractSbomAvailableLanguages(fullInventory);
  assert.ok(languages.some((l) => l.language === 'TypeScript' && l.count >= 5));
  assert.equal(
    languages.reduce((sum, l) => sum + l.count, 0),
    fullInventory.length
  );

  // Filter by high risk (Strong Copyleft & Source-Available) + Rust
  const highRiskRust = filterSbomComponents(fullInventory, {
    licenseRisk: 'high-copyleft-restricted',
    language: 'Rust',
  });
  assert.ok(highRiskRust.length >= 1);
  assert.ok(
    highRiskRust.every(
      (item) =>
        item.evaluated.repo.language === 'Rust' &&
        (item.evaluated.evaluation.licenseCategory === 'strong-copyleft' ||
          item.evaluated.evaluation.licenseCategory === 'source-available')
    )
  );

  // Filter by Low Risk (Permissive) + Python
  const lowRiskPython = filterSbomComponents(fullInventory, {
    licenseRisk: 'low-permissive',
    language: 'Python',
  });
  assert.ok(lowRiskPython.length >= 2);
  assert.ok(
    lowRiskPython.every(
      (item) =>
        item.evaluated.repo.language === 'Python' &&
        item.evaluated.evaluation.licenseCategory === 'permissive'
    )
  );

  const filteredJson = serializeSbomJson('cyclonedx', lowRiskPython, {
    organizationName: 'Acme Platform',
    datasetSource: 'catalog-all',
    appliedFilters: { licenseRisk: 'low-permissive', language: 'Python' },
    generatedAt: '2026-12-11T10:00:00.000Z',
  });
  const parsedFiltered = JSON.parse(filteredJson);
  assert.equal(parsedFiltered.components.length, lowRiskPython.length);
  assert.ok(
    parsedFiltered.metadata.properties.some(
      (p: { name: string; value: string }) =>
        p.name === 'oss-radar:filter-license-risk' && p.value === 'low-permissive'
    )
  );
  assert.ok(
    parsedFiltered.metadata.properties.some(
      (p: { name: string; value: string }) =>
        p.name === 'oss-radar:filter-language' && p.value === 'Python'
    )
  );

  assert.equal(
    buildDatasetSbomFilename('spdx', 'catalog-all', '2026-12-11', {
      licenseRisk: 'low-permissive',
      language: 'Python',
    }),
    'oss-radar-sbom-full-catalog-low-permissive-python-spdx-2.3-2026-12-11.spdx.json'
  );
});


