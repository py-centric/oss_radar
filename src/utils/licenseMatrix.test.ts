import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import { evaluateRepoCompatibility } from './ecosystem';
import {
  buildLicenseConstraintProfile,
  buildRepositoryConstraintRows,
  buildSpdxLicenseMatrixRows,
  evaluatePairwiseSpdxCompatibility,
  evaluateSpdxForScenario,
  summarizePermissiveVsCopyleftMatrix,
} from './licenseMatrix';

function getEvaluatedCatalog() {
  return CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
  }));
}

test('evaluateSpdxForScenario distinguishes permissive, weak copyleft, strong copyleft, and source-available constraints', () => {
  // Permissive MIT is compatible everywhere
  assert.equal(evaluateSpdxForScenario('MIT', 'proprietary-binary').verdict, 'compatible');
  assert.equal(evaluateSpdxForScenario('Apache-2.0', 'proprietary-saas').verdict, 'compatible');

  // MPL-2.0 is conditional for proprietary binary (file isolation) and compatible for SaaS
  const mplBinary = evaluateSpdxForScenario('MPL-2.0', 'proprietary-binary');
  assert.equal(mplBinary.verdict, 'conditional');
  assert.equal(evaluateSpdxForScenario('MPL-2.0', 'proprietary-saas').verdict, 'compatible');

  // LGPL-3.0 requires dynamic linking for proprietary binary
  const lgplBinary = evaluateSpdxForScenario('LGPL-3.0', 'proprietary-binary');
  assert.equal(lgplBinary.verdict, 'conditional');
  assert.ok(lgplBinary.rationale.toLowerCase().includes('dynamic'));

  // GPL-3.0 vs AGPL-3.0 on proprietary binary vs SaaS
  assert.equal(evaluateSpdxForScenario('GPL-3.0', 'proprietary-binary').verdict, 'incompatible');
  assert.equal(evaluateSpdxForScenario('GPL-3.0', 'proprietary-saas').verdict, 'conditional');
  assert.equal(evaluateSpdxForScenario('AGPL-3.0', 'proprietary-saas').verdict, 'incompatible');

  // Source-available SSPL-1.0 vs BSL-1.1
  assert.equal(evaluateSpdxForScenario('SSPL-1.0', 'proprietary-saas').verdict, 'incompatible');
  assert.equal(evaluateSpdxForScenario('BSL-1.1', 'permissive-oss').verdict, 'incompatible');
});

test('evaluatePairwiseSpdxCompatibility enforces legal SPDX cross-compatibility rules', () => {
  // MIT -> Proprietary and MIT -> GPL-3.0 are compatible
  assert.equal(evaluatePairwiseSpdxCompatibility('MIT', 'Proprietary').verdict, 'compatible');
  assert.equal(evaluatePairwiseSpdxCompatibility('MIT', 'GPL-3.0').verdict, 'compatible');

  // Apache-2.0 -> GPL-2.0 is incompatible due to patent termination clause, but compatible with GPL-3.0
  const apacheToGpl2 = evaluatePairwiseSpdxCompatibility('Apache-2.0', 'GPL-2.0');
  assert.equal(apacheToGpl2.verdict, 'incompatible');
  assert.equal(evaluatePairwiseSpdxCompatibility('Apache-2.0', 'GPL-3.0').verdict, 'compatible');

  // GPL-3.0 -> AGPL-3.0 is compatible via Section 13, while AGPL-3.0 -> GPL-3.0 is incompatible
  assert.equal(evaluatePairwiseSpdxCompatibility('GPL-3.0', 'AGPL-3.0').verdict, 'compatible');
  assert.equal(evaluatePairwiseSpdxCompatibility('AGPL-3.0', 'GPL-3.0').verdict, 'incompatible');

  // MPL-2.0 -> Proprietary is conditional (file isolation)
  assert.equal(evaluatePairwiseSpdxCompatibility('MPL-2.0', 'Proprietary').verdict, 'conditional');
});

test('summarizePermissiveVsCopyleftMatrix and matrix row builders aggregate repositories accurately', () => {
  const evaluated = getEvaluatedCatalog();
  const summarySaas = summarizePermissiveVsCopyleftMatrix(evaluated, 'proprietary-saas');
  const summaryBinary = summarizePermissiveVsCopyleftMatrix(evaluated, 'proprietary-binary');

  assert.equal(summarySaas.totalRepos, evaluated.length);
  assert.ok(summarySaas.permissiveRepos > 0);
  assert.equal(
    summarySaas.totalCopyleftRepos,
    summarySaas.weakCopyleftRepos + summarySaas.strongCopyleftRepos
  );
  // Proprietary binary is stricter than SaaS, so compatible count on binary <= SaaS
  assert.ok(summaryBinary.scenarioCompatibleRepos <= summarySaas.scenarioCompatibleRepos);

  const copyleftOnlyRows = buildSpdxLicenseMatrixRows(
    evaluated,
    DEFAULT_ECOSYSTEM_POLICY,
    'proprietary-binary',
    { classFilter: 'copyleft', includeZeroRepoCatalogLicenses: true }
  );
  assert.ok(copyleftOnlyRows.length >= 5);
  assert.ok(
    copyleftOnlyRows.every(
      (r) =>
        r.license.category === 'weak-copyleft' ||
        r.license.category === 'strong-copyleft'
    )
  );

  const patentProfile = buildLicenseConstraintProfile('Apache-2.0', 'proprietary-binary');
  assert.equal(patentProfile.license.patentGrant, true);
  assert.equal(patentProfile.staticLinkingProprietary, 'allowed');

  const repoRows = buildRepositoryConstraintRows(
    evaluated,
    {},
    DEFAULT_ECOSYSTEM_POLICY,
    'proprietary-binary',
    { classFilter: 'permissive-vs-copyleft' }
  );
  assert.ok(repoRows.length > 0);
  assert.ok(
    repoRows.every(
      (r) =>
        r.profile.contrastGroup === 'permissive' ||
        r.profile.contrastGroup === 'copyleft'
    )
  );
});
