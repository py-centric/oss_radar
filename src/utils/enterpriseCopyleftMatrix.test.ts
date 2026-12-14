import test from 'node:test';
import assert from 'node:assert/strict';
import { CURATED_REPOSITORIES, DEFAULT_ECOSYSTEM_POLICY } from '../data/repositories';
import { evaluateRepoCompatibility } from './ecosystem';
import {
  buildCopyleftConditionMatrix,
  buildEnterprisePolicyLicenseMatrix,
  buildRepositoryEnterprisePolicyRows,
  evaluateSpdxAgainstEnterprisePolicy,
  summarizeEnterpriseCopyleftPosture,
} from './enterpriseCopyleftMatrix';

function getEvaluatedCatalog() {
  return CURATED_REPOSITORIES.map((repo) => ({
    repo,
    evaluation: evaluateRepoCompatibility(repo, DEFAULT_ECOSYSTEM_POLICY),
  }));
}

test('evaluateSpdxAgainstEnterprisePolicy maps SPDX copyleft conditions to commercial enterprise policies accurately', () => {
  // MPL-2.0: approved for SaaS, guardrailed (file boundary) for commercial on-prem & OEM SDK
  assert.equal(evaluateSpdxAgainstEnterprisePolicy('MPL-2.0', 'commercial-saas').decision, 'approved');
  assert.equal(evaluateSpdxAgainstEnterprisePolicy('MPL-2.0', 'commercial-onprem').decision, 'guardrailed');
  assert.equal(evaluateSpdxAgainstEnterprisePolicy('MPL-2.0', 'embedded-oem-sdk').decision, 'guardrailed');

  // LGPL-3.0: approved for SaaS, guardrailed (dynamic link) for on-prem, prohibited for embedded OEM static SDK
  assert.equal(evaluateSpdxAgainstEnterprisePolicy('LGPL-3.0', 'commercial-saas').decision, 'approved');
  assert.equal(evaluateSpdxAgainstEnterprisePolicy('LGPL-3.0', 'commercial-onprem').decision, 'guardrailed');
  assert.equal(evaluateSpdxAgainstEnterprisePolicy('LGPL-3.0', 'embedded-oem-sdk').decision, 'prohibited');

  // GPL-3.0: approved for internal tooling, guardrailed for backend-only SaaS, prohibited for shipped on-prem binary
  assert.equal(evaluateSpdxAgainstEnterprisePolicy('GPL-3.0', 'internal-tooling').decision, 'approved');
  assert.equal(evaluateSpdxAgainstEnterprisePolicy('GPL-3.0', 'commercial-saas').decision, 'guardrailed');
  assert.equal(evaluateSpdxAgainstEnterprisePolicy('GPL-3.0', 'commercial-onprem').decision, 'prohibited');

  // AGPL-3.0 & SSPL-1.0: prohibited across commercial SaaS, on-prem, OEM, and managed service
  assert.equal(evaluateSpdxAgainstEnterprisePolicy('AGPL-3.0', 'commercial-saas').decision, 'prohibited');
  assert.equal(evaluateSpdxAgainstEnterprisePolicy('SSPL-1.0', 'commercial-saas').decision, 'prohibited');
  assert.equal(evaluateSpdxAgainstEnterprisePolicy('BSL-1.1', 'managed-cloud-service').decision, 'prohibited');
});

test('buildEnterprisePolicyLicenseMatrix, buildCopyleftConditionMatrix, and repository rows aggregate tracked repos accurately', () => {
  const evaluated = getEvaluatedCatalog();
  const posture = summarizeEnterpriseCopyleftPosture(evaluated, DEFAULT_ECOSYSTEM_POLICY);

  assert.ok(posture.totalCopyleftAndRestrictedRepos > 0);
  assert.equal(
    posture.totalCopyleftAndRestrictedRepos,
    posture.weakCopyleftRepos + posture.strongCopyleftRepos + posture.sourceAvailableRepos
  );
  // Internal tooling clears at least as many copyleft/restricted repos as OEM SDKs
  assert.ok(posture.clearedInternalCount >= posture.clearedOemSdkCount);

  const copyleftRows = buildEnterprisePolicyLicenseMatrix(evaluated, DEFAULT_ECOSYSTEM_POLICY, {
    filter: 'copyleft-and-restricted',
  });
  assert.equal(copyleftRows.length, 8); // MPL-2.0, LGPL-3.0, GPL-2.0, GPL-3.0, AGPL-3.0, BSL-1.1, Elastic-2.0, SSPL-1.0

  const withPermissive = buildEnterprisePolicyLicenseMatrix(evaluated, DEFAULT_ECOSYSTEM_POLICY, {
    filter: 'all-with-permissive',
  });
  assert.equal(withPermissive.length, 10);

  const conditionRows = buildCopyleftConditionMatrix(evaluated);
  assert.equal(conditionRows.length, 8);
  const agplCondition = conditionRows.find((c) => c.id === 'network-saas-copyleft');
  assert.ok(agplCondition);
  assert.equal(agplCondition.policyImpact['commercial-saas'].decision, 'prohibited');

  const repoRows = buildRepositoryEnterprisePolicyRows(evaluated, {}, DEFAULT_ECOSYSTEM_POLICY, {
    filter: 'copyleft-and-restricted',
  });
  assert.equal(repoRows.length, posture.totalCopyleftAndRestrictedRepos);
});
