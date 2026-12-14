import {
  getLicenseMetadata,
  LICENSE_CATEGORY_LABELS,
  normalizeSpdxId,
} from '../data/licenses';
import type {
  EcosystemPolicy,
  LicenseCategory,
  LicenseMetadata,
  PolicyRuleAction,
  ShortlistEntry,
} from '../types/repo';
import type { EvaluatedRepository } from './ecosystem';

export type EnterprisePolicyProfileId =
  | 'internal-tooling'
  | 'commercial-saas'
  | 'commercial-onprem'
  | 'embedded-oem-sdk'
  | 'managed-cloud-service';

export type EnterprisePolicyDecision = 'approved' | 'guardrailed' | 'prohibited';

export type CopyleftMatrixFilter =
  | 'copyleft-and-restricted'
  | 'weak-copyleft'
  | 'strong-copyleft'
  | 'source-available'
  | 'all-with-permissive';

export interface EnterprisePolicyProfileMeta {
  id: EnterprisePolicyProfileId;
  label: string;
  shortLabel: string;
  distributionContext: string;
  counselSummary: string;
}

export const ENTERPRISE_POLICY_PROFILES: EnterprisePolicyProfileMeta[] = [
  {
    id: 'internal-tooling',
    label: 'Internal Enterprise Tooling',
    shortLabel: 'Internal Tooling',
    distributionContext: 'Non-distributed CI/CD, developer tools & internal back-office workloads',
    counselSummary:
      'No external binary conveyance or customer network exposure; reciprocal copyleft obligations generally remain dormant.',
  },
  {
    id: 'commercial-saas',
    label: 'Proprietary Cloud / Multi-Tenant SaaS',
    shortLabel: 'Commercial SaaS',
    distributionContext: 'Customer-facing cloud web application or API without binary distribution',
    counselSummary:
      'Blocks AGPL-3.0 network copyleft and SSPL-1.0 service-stack triggers; permits weak copyleft and server-isolated GPL with legal guardrails.',
  },
  {
    id: 'commercial-onprem',
    label: 'Commercial On-Prem / Shipped Binary',
    shortLabel: 'On-Prem / Binary',
    distributionContext: 'Closed-source enterprise binary, desktop/mobile client, or customer container',
    counselSummary:
      'External conveyance triggers GPL reciprocal disclosure; weak copyleft allowed only via MPL-2.0 file isolation or LGPL-3.0 dynamic linking.',
  },
  {
    id: 'embedded-oem-sdk',
    label: 'Embedded OEM / Client SDK',
    shortLabel: 'OEM / Client SDK',
    distributionContext: 'Statically linked commercial SDK, firmware appliance, or OEM partner bundle',
    counselSummary:
      'Strictest commercial boundary: blocks GPL, LGPL static linking without relinkable objects, anti-tivoization locks, and source-available licenses.',
  },
  {
    id: 'managed-cloud-service',
    label: 'Managed Cloud / DBaaS Offering',
    shortLabel: 'Managed Service',
    distributionContext: 'Commercializing upstream open-source infrastructure as a hosted cloud service',
    counselSummary:
      'Strictly blocks BSL-1.1, Elastic-2.0, SSPL-1.0, and AGPL-3.0 competing managed-service restrictions.',
  },
];

export const ENTERPRISE_MATRIX_SPDX_ORDER: string[] = [
  'MPL-2.0',
  'LGPL-3.0',
  'GPL-2.0',
  'GPL-3.0',
  'AGPL-3.0',
  'BSL-1.1',
  'Elastic-2.0',
  'SSPL-1.0',
  'Apache-2.0',
  'MIT',
];

export interface EnterpriseCellEvaluation {
  spdxId: string;
  policyProfileId: EnterprisePolicyProfileId;
  decision: EnterprisePolicyDecision;
  shortTag: string;
  copyleftConditionTrigger: string;
  enterprisePolicyRationale: string;
  architecturalGuardrail: string;
  remediationPath: string;
}

export interface EnterpriseSpdxMatrixRow {
  spdxId: string;
  license: LicenseMetadata;
  categoryLabel: string;
  primaryCopyleftClause: string;
  viralityScope: string;
  patentRetaliationClause: boolean;
  orgPolicyAction: PolicyRuleAction;
  evaluations: Record<EnterprisePolicyProfileId, EnterpriseCellEvaluation>;
  trackedRepos: EvaluatedRepository[];
  repoCount: number;
}

export interface CopyleftConditionDimensionRow {
  id: string;
  conditionTitle: string;
  clauseReference: string;
  triggeredBySpdx: string[];
  obligationMechanism: string;
  policyImpact: Record<
    EnterprisePolicyProfileId,
    {
      decision: EnterprisePolicyDecision;
      note: string;
    }
  >;
  enterpriseMitigation: string;
  affectedRepoCount: number;
  affectedRepos: EvaluatedRepository[];
}

export interface EnterpriseRepoReadinessRow {
  evaluated: EvaluatedRepository;
  shortlist?: ShortlistEntry;
  spdxId: string;
  categoryLabel: string;
  orgPolicyAction: PolicyRuleAction;
  primaryCondition: string;
  evaluations: Record<EnterprisePolicyProfileId, EnterpriseCellEvaluation>;
}

export interface EnterpriseCopyleftSummary {
  totalCatalogRepos: number;
  totalCopyleftAndRestrictedRepos: number;
  weakCopyleftRepos: number;
  strongCopyleftRepos: number;
  sourceAvailableRepos: number;
  clearedInternalCount: number;
  clearedSaasCount: number;
  clearedOnPremCount: number;
  clearedOemSdkCount: number;
  orgBlockedReposCount: number;
  orgReviewReposCount: number;
}

export function evaluateSpdxAgainstEnterprisePolicy(
  rawSpdx: string,
  profileId: EnterprisePolicyProfileId
): EnterpriseCellEvaluation {
  const meta = getLicenseMetadata(rawSpdx);
  const spdxId = meta.spdxId;

  // Permissive baseline (MIT, Apache-2.0, BSD, ISC, Unlicense)
  if (meta.category === 'permissive') {
    const isApache = spdxId === 'Apache-2.0';
    return {
      spdxId,
      policyProfileId: profileId,
      decision: 'approved',
      shortTag: isApache ? 'Approved + Patent' : 'Approved',
      copyleftConditionTrigger: isApache
        ? 'No copyleft; Apache-2.0 Sec. 3 explicit patent grant & Sec. 4 NOTICE preservation'
        : 'No copyleft; standard copyright and license notice preservation',
      enterprisePolicyRationale: `${spdxId} imposes zero reciprocal source-disclosure obligations across commercial SaaS, shipped binaries, OEM SDKs, or managed services.`,
      architecturalGuardrail: isApache
        ? 'Include upstream LICENSE and NOTICE in third-party attribution bundle; annotate modified Apache files.'
        : 'Include upstream copyright notice in commercial documentation or binary attribution manifest.',
      remediationPath: 'None required - enterprise baseline compliant.',
    };
  }

  // MPL-2.0 (Weak File-Level Copyleft)
  if (spdxId === 'MPL-2.0') {
    if (profileId === 'internal-tooling' || profileId === 'commercial-saas' || profileId === 'managed-cloud-service') {
      return {
        spdxId,
        policyProfileId: profileId,
        decision: 'approved',
        shortTag: 'Approved',
        copyleftConditionTrigger: 'MPL-2.0 Sec. 3.1 file-level copyleft triggers only on external distribution of modified MPL files',
        enterprisePolicyRationale:
          'MPL-2.0 contains no network/SaaS trigger and includes an explicit patent grant, making unmodified or server-hosted usage safe for commercial enterprise deployments.',
        architecturalGuardrail:
          'Track dependency in SBOM; if patching MPL-2.0 files and publishing images externally, publish modified MPL files.',
        remediationPath: 'Keep proprietary extensions in separate source files.',
      };
    }
    return {
      spdxId,
      policyProfileId: profileId,
      decision: 'guardrailed',
      shortTag: 'File Boundary',
      copyleftConditionTrigger: 'MPL-2.0 Sec. 1.10 & Sec. 3.1: Modifications to MPL-covered files must be disclosed in source form',
      enterprisePolicyRationale:
        'MPL-2.0 permits static and dynamic linking into proprietary binaries and OEM SDKs ("Larger Work" Sec. 3.3), provided MPL files remain isolated.',
      architecturalGuardrail:
        'Never paste proprietary source code directly inside MPL-2.0 files; ship third-party notice with link to any modified MPL file repository.',
      remediationPath: 'Maintain clean directory/module boundary between MPL-2.0 library and proprietary code.',
    };
  }

  // LGPL-3.0 (Weak Library-Level Copyleft)
  if (spdxId === 'LGPL-3.0') {
    if (profileId === 'internal-tooling' || profileId === 'commercial-saas' || profileId === 'managed-cloud-service') {
      return {
        spdxId,
        policyProfileId: profileId,
        decision: 'approved',
        shortTag: 'Approved (Server)',
        copyleftConditionTrigger: 'LGPL-3.0 Sec. 4 & GPL-3.0 Sec. 2: Obligations trigger only when conveying binaries externally',
        enterprisePolicyRationale:
          'Server-side SaaS, internal tooling, and managed services do not convey binaries to end users, leaving proprietary service code unaffected.',
        architecturalGuardrail:
          'Verify LGPL-3.0 package is not bundled into browser-delivered JavaScript/Wasm assets.',
        remediationPath: 'Keep LGPL-3.0 dependency strictly on backend runtime.',
      };
    }
    if (profileId === 'commercial-onprem') {
      return {
        spdxId,
        policyProfileId: profileId,
        decision: 'guardrailed',
        shortTag: 'Dynamic Link',
        copyleftConditionTrigger: 'LGPL-3.0 Sec. 4(d) Combined Work relinking & GPL-3.0 Sec. 6 installation info',
        enterprisePolicyRationale:
          'Permitted in commercial on-prem/desktop products only when dynamically linked so customers can swap or relink a modified version of the LGPL library.',
        architecturalGuardrail:
          'Link dynamically (.so / .dll / .dylib), supply complete source for the LGPL library, and permit reverse-engineering strictly for debugging library modifications.',
        remediationPath: 'Avoid static binary compilation or replace with MIT/Apache-2.0 alternative.',
      };
    }
    // embedded-oem-sdk
    return {
      spdxId,
      policyProfileId: profileId,
      decision: 'prohibited',
      shortTag: 'Anti-Tivoization',
      copyleftConditionTrigger: 'LGPL-3.0 + GPL-3.0 Sec. 6 User Product Installation Information & static SDK linking conflict',
      enterprisePolicyRationale:
        'Statically linked client SDKs and locked OEM consumer hardware cannot satisfy LGPL-3.0 relinking and signing-key installation requirements.',
      architecturalGuardrail:
        'Do not embed LGPL-3.0 inside closed iOS/embedded static SDKs or locked-bootloader hardware.',
      remediationPath: 'Procure commercial OEM license from maintainer or switch to BSD/MIT library.',
    };
  }

  // GPL-2.0 & GPL-3.0 (Strong Derivative Copyleft)
  if (spdxId === 'GPL-2.0' || spdxId === 'GPL-3.0') {
    if (profileId === 'internal-tooling') {
      return {
        spdxId,
        policyProfileId: profileId,
        decision: 'approved',
        shortTag: 'Internal OK',
        copyleftConditionTrigger: `${spdxId} reciprocal disclosure triggers only upon external distribution/conveyance`,
        enterprisePolicyRationale:
          'Private internal use within corporate entities (CI compilers, Linux OS utilities, dev editors) does not trigger source disclosure.',
        architecturalGuardrail:
          'Restrict deployment to internal employee workstations and private VPC infrastructure.',
        remediationPath: 'Ensure internal containers are not published to public registries.',
      };
    }
    if (profileId === 'commercial-saas' || profileId === 'managed-cloud-service') {
      return {
        spdxId,
        policyProfileId: profileId,
        decision: 'guardrailed',
        shortTag: 'Server-Only IPC',
        copyleftConditionTrigger: `${spdxId} lacks AGPL network trigger, but any client-side JS/Wasm/SDK delivery triggers viral copyleft`,
        enterprisePolicyRationale:
          'Backend SaaS execution does not constitute distribution under GPL-2.0/3.0, but requires strict OSPO guardrails to prevent accidental client bundle leakage.',
        architecturalGuardrail:
          'Isolate as standalone OS process/CLI invoked via IPC, REST, or gRPC; enforce CI check blocking frontend bundle imports.',
        remediationPath: 'Wrap behind network API boundary and obtain OSPO review sign-off.',
      };
    }
    // commercial-onprem & embedded-oem-sdk
    return {
      spdxId,
      policyProfileId: profileId,
      decision: 'prohibited',
      shortTag: 'Viral Disclosure',
      copyleftConditionTrigger:
        spdxId === 'GPL-3.0'
          ? 'GPL-3.0 Sec. 5-6 Complete Corresponding Source & Anti-Tivoization keys'
          : 'GPL-2.0 Sec. 2-3 Derivative Work Complete Source Disclosure',
      enterprisePolicyRationale: `Shipping ${spdxId} linked with proprietary enterprise software requires licensing the entire combined application under ${spdxId} at no charge.`,
      architecturalGuardrail:
        'Prohibited as an in-process linked library in commercial on-prem binaries, client apps, or OEM SDKs.',
      remediationPath: 'Negotiate commercial dual-license, replace with permissive alternative, or decouple as user-installed external OS tool.',
    };
  }

  // AGPL-3.0 (Strong Network Copyleft)
  if (spdxId === 'AGPL-3.0') {
    if (profileId === 'internal-tooling') {
      return {
        spdxId,
        policyProfileId: profileId,
        decision: 'guardrailed',
        shortTag: 'Internal Only',
        copyleftConditionTrigger: 'AGPL-3.0 Sec. 13 Remote Network Interaction triggers if modified and exposed to external users',
        enterprisePolicyRationale:
          'Unmodified internal employee use is low risk, but modifying AGPL-3.0 tools and exposing portals to contractors/customers triggers full source release.',
        architecturalGuardrail:
          'Deploy unmodified upstream releases behind corporate SSO/VPN with zero external customer network access.',
        remediationPath: 'Obtain OSPO exception before applying custom patches.',
      };
    }
    return {
      spdxId,
      policyProfileId: profileId,
      decision: 'prohibited',
      shortTag: 'Sec. 13 SaaS Ban',
      copyleftConditionTrigger: 'AGPL-3.0 Sec. 13 Remote Network Interaction + Combined Work Copyleft',
      enterprisePolicyRationale:
        'Interacting with an AGPL-3.0 component over a network in commercial SaaS or shipping it in binaries mandates releasing complete corresponding source.',
      architecturalGuardrail:
        'Strictly prohibited across commercial SaaS products, shipped enterprise binaries, OEM SDKs, and managed services.',
      remediationPath: 'Purchase commercial enterprise license from vendor or migrate to Apache-2.0/MIT alternative.',
    };
  }

  // Source-Available: SSPL-1.0, BSL-1.1, Elastic-2.0
  if (meta.category === 'source-available') {
    if (profileId === 'managed-cloud-service' || profileId === 'embedded-oem-sdk' || profileId === 'commercial-onprem') {
      return {
        spdxId,
        policyProfileId: profileId,
        decision: 'prohibited',
        shortTag: profileId === 'managed-cloud-service' ? 'Managed Ban' : 'Commercial Ban',
        copyleftConditionTrigger:
          spdxId === 'SSPL-1.0'
            ? 'SSPL-1.0 Sec. 13 Entire Service Management Stack Open-Sourcing Mandate'
            : `${spdxId} Commercial Redistribution & Managed Service Restriction`,
        enterprisePolicyRationale: `${spdxId} is not an OSI open-source license and prohibits commercial OEM redistribution or offering the software as a managed cloud service.`,
        architecturalGuardrail:
          'Block inclusion in customer-distributed installers, appliances, SDKs, and hosted DBaaS/PaaS offerings.',
        remediationPath:
          'Adopt OSI-compliant fork (e.g., OpenTofu, OpenSearch, Valkey) or sign commercial vendor agreement.',
      };
    }
    if (spdxId === 'SSPL-1.0' && profileId === 'commercial-saas') {
      return {
        spdxId,
        policyProfileId: profileId,
        decision: 'prohibited',
        shortTag: 'Service Stack Risk',
        copyleftConditionTrigger: 'SSPL-1.0 Sec. 13 broad definition of "offering functionality as a service"',
        enterprisePolicyRationale:
          'Enterprise counsel treats SSPL-1.0 as prohibitive in commercial SaaS due to broad claims requiring open-sourcing orchestration, billing, and backup layers.',
        architecturalGuardrail: 'Do not self-host SSPL-1.0 components in production SaaS.',
        remediationPath: 'Use licensed vendor cloud tier or migrate to permissive engine.',
      };
    }
    // BSL-1.1 / Elastic-2.0 in internal-tooling or non-competing commercial-saas, or SSPL-1.0 internal-tooling
    return {
      spdxId,
      policyProfileId: profileId,
      decision: 'guardrailed',
      shortTag: 'Field-of-Use Check',
      copyleftConditionTrigger: `${spdxId} Additional Use Grant / Non-Competing Production Clause`,
      enterprisePolicyRationale: `${spdxId} often allows internal tooling or non-competing backend storage, provided your SaaS does not expose the upstream product's core functionality directly to third parties.`,
      architecturalGuardrail:
        'Audit vendor Additional Use Grant limits (CPU/node caps, change date) and confirm non-competing usage with legal counsel.',
      remediationPath: 'Prefer open-governance fork (e.g. OpenTofu for BSL Terraform) to eliminate future license change risk.',
    };
  }

  return {
    spdxId,
    policyProfileId: profileId,
    decision: 'prohibited',
    shortTag: 'Unverified Hold',
    copyleftConditionTrigger: 'No verified SPDX license grant',
    enterprisePolicyRationale: 'All rights reserved under default copyright law until license is verified.',
    architecturalGuardrail: 'Place on legal hold prior to production merge.',
    remediationPath: 'Request SPDX LICENSE file from repository maintainers.',
  };
}

function matchesCopyleftFilter(
  category: LicenseCategory,
  filter: CopyleftMatrixFilter
): boolean {
  if (filter === 'all-with-permissive') return true;
  if (filter === 'copyleft-and-restricted') {
    return (
      category === 'weak-copyleft' ||
      category === 'strong-copyleft' ||
      category === 'source-available'
    );
  }
  if (filter === 'weak-copyleft') return category === 'weak-copyleft';
  if (filter === 'strong-copyleft') return category === 'strong-copyleft';
  if (filter === 'source-available') return category === 'source-available';
  return true;
}

const PRIMARY_CLAUSE_META: Record<
  string,
  { clause: string; viralityScope: string; patentRetaliation: boolean }
> = {
  'MPL-2.0': {
    clause: 'MPL-2.0 §3.1 Covered File Source',
    viralityScope: 'Modified MPL Files Only',
    patentRetaliation: true,
  },
  'LGPL-3.0': {
    clause: 'LGPL-3.0 §4 Relinking + §6 Keys',
    viralityScope: 'Library Boundary (Dynamic Link)',
    patentRetaliation: true,
  },
  'GPL-2.0': {
    clause: 'GPL-2.0 §2 Derivative Binary Viral',
    viralityScope: 'Entire Linked Binary / Process',
    patentRetaliation: false,
  },
  'GPL-3.0': {
    clause: 'GPL-3.0 §5-6 Viral + Anti-Tivoization',
    viralityScope: 'Entire Linked Work + Install Keys',
    patentRetaliation: true,
  },
  'AGPL-3.0': {
    clause: 'AGPL-3.0 §13 Remote Network SaaS',
    viralityScope: 'Entire Service + Network Users',
    patentRetaliation: true,
  },
  'BSL-1.1': {
    clause: 'BSL-1.1 Additional Use Grant Cap',
    viralityScope: 'Commercial Production / Change Date',
    patentRetaliation: false,
  },
  'Elastic-2.0': {
    clause: 'Elastic-2.0 Managed Service Ban',
    viralityScope: 'Hosted / Managed Service Layer',
    patentRetaliation: false,
  },
  'SSPL-1.0': {
    clause: 'SSPL-1.0 §13 Full Service Stack',
    viralityScope: 'Entire Cloud Orchestration Stack',
    patentRetaliation: false,
  },
  'Apache-2.0': {
    clause: 'Apache-2.0 §3 Patent + §4 NOTICE',
    viralityScope: 'None (Permissive Baseline)',
    patentRetaliation: true,
  },
  MIT: {
    clause: 'MIT Copyright Notice Only',
    viralityScope: 'None (Permissive Baseline)',
    patentRetaliation: false,
  },
};

export function buildEnterprisePolicyLicenseMatrix(
  evaluatedRepos: EvaluatedRepository[],
  policy: EcosystemPolicy,
  options: {
    filter?: CopyleftMatrixFilter;
    search?: string;
  } = {}
): EnterpriseSpdxMatrixRow[] {
  const { filter = 'copyleft-and-restricted', search = '' } = options;
  const query = search.trim().toLowerCase();

  const reposBySpdx = new Map<string, EvaluatedRepository[]>();
  for (const item of evaluatedRepos) {
    const spdx = normalizeSpdxId(item.repo.licenseSpdx);
    const list = reposBySpdx.get(spdx) ?? [];
    list.push(item);
    reposBySpdx.set(spdx, list);
  }

  const rows: EnterpriseSpdxMatrixRow[] = [];

  for (const spdxId of ENTERPRISE_MATRIX_SPDX_ORDER) {
    const license = getLicenseMetadata(spdxId);
    if (!matchesCopyleftFilter(license.category, filter)) continue;

    const trackedRepos = (reposBySpdx.get(spdxId) ?? []).sort(
      (a, b) => b.repo.stars - a.repo.stars
    );
    const clauseMeta = PRIMARY_CLAUSE_META[spdxId] ?? {
      clause: `${spdxId} Terms`,
      viralityScope: 'Review Required',
      patentRetaliation: license.patentGrant,
    };

    if (query) {
      const repoMatch = trackedRepos.some(
        (r) =>
          r.repo.fullName.toLowerCase().includes(query) ||
          r.repo.language.toLowerCase().includes(query)
      );
      const textMatch =
        spdxId.toLowerCase().includes(query) ||
        license.name.toLowerCase().includes(query) ||
        clauseMeta.clause.toLowerCase().includes(query) ||
        clauseMeta.viralityScope.toLowerCase().includes(query);
      if (!repoMatch && !textMatch) continue;
    }

    const evaluations = {} as Record<EnterprisePolicyProfileId, EnterpriseCellEvaluation>;
    for (const profile of ENTERPRISE_POLICY_PROFILES) {
      evaluations[profile.id] = evaluateSpdxAgainstEnterprisePolicy(spdxId, profile.id);
    }

    rows.push({
      spdxId,
      license,
      categoryLabel: LICENSE_CATEGORY_LABELS[license.category],
      primaryCopyleftClause: clauseMeta.clause,
      viralityScope: clauseMeta.viralityScope,
      patentRetaliationClause: clauseMeta.patentRetaliation,
      orgPolicyAction: policy.licenseRules[license.category],
      evaluations,
      trackedRepos,
      repoCount: trackedRepos.length,
    });
  }

  return rows;
}

export function buildCopyleftConditionMatrix(
  evaluatedRepos: EvaluatedRepository[],
  search = ''
): CopyleftConditionDimensionRow[] {
  const findReposFor = (spdxList: string[]) => {
    const upper = new Set(spdxList.map((s) => s.toUpperCase()));
    return evaluatedRepos
      .filter((r) => upper.has(normalizeSpdxId(r.repo.licenseSpdx).toUpperCase()))
      .sort((a, b) => b.repo.stars - a.repo.stars);
  };

  const dimensions: Omit<
    CopyleftConditionDimensionRow,
    'affectedRepoCount' | 'affectedRepos'
  >[] = [
    {
      id: 'file-level-reciprocity',
      conditionTitle: 'File-Level Source Reciprocity',
      clauseReference: 'MPL-2.0 Sec. 1.10 & 3.1',
      triggeredBySpdx: ['MPL-2.0'],
      obligationMechanism:
        'Edits to existing MPL-covered files must be published under MPL-2.0; new proprietary files in the same binary stay closed.',
      policyImpact: {
        'internal-tooling': { decision: 'approved', note: 'No distribution' },
        'commercial-saas': { decision: 'approved', note: 'No network trigger' },
        'commercial-onprem': { decision: 'guardrailed', note: 'Isolate MPL files' },
        'embedded-oem-sdk': { decision: 'guardrailed', note: 'Disclose MPL edits' },
        'managed-cloud-service': { decision: 'approved', note: 'Managed SaaS OK' },
      },
      enterpriseMitigation:
        'Keep MPL-2.0 code in unmodified upstream packages or dedicated adapter modules.',
    },
    {
      id: 'dynamic-relinking-mandate',
      conditionTitle: 'Library Relinking & Reverse-Engineering Right',
      clauseReference: 'LGPL-3.0 Sec. 4(d)',
      triggeredBySpdx: ['LGPL-3.0'],
      obligationMechanism:
        'Proprietary applications must allow end users to modify the LGPL library and relink it into the executable.',
      policyImpact: {
        'internal-tooling': { decision: 'approved', note: 'Internal use OK' },
        'commercial-saas': { decision: 'approved', note: 'Backend-only OK' },
        'commercial-onprem': { decision: 'guardrailed', note: 'Dynamic .so/.dll' },
        'embedded-oem-sdk': { decision: 'prohibited', note: 'Static SDK clash' },
        'managed-cloud-service': { decision: 'approved', note: 'Managed SaaS OK' },
      },
      enterpriseMitigation:
        'Enforce shared-library dynamic linking (.so/.dll/.dylib) and ban static single-binary bundling.',
    },
    {
      id: 'derivative-binary-virality',
      conditionTitle: 'Derivative Binary Reciprocal Copyleft',
      clauseReference: 'GPL-2.0 Sec. 2 / GPL-3.0 Sec. 5',
      triggeredBySpdx: ['GPL-2.0', 'GPL-3.0', 'AGPL-3.0'],
      obligationMechanism:
        'Distributing a binary that links GPL code requires licensing the entire combined program under GPL with complete source.',
      policyImpact: {
        'internal-tooling': { decision: 'approved', note: 'Dormant internally' },
        'commercial-saas': { decision: 'guardrailed', note: 'GPL server IPC only' },
        'commercial-onprem': { decision: 'prohibited', note: 'Viral source release' },
        'embedded-oem-sdk': { decision: 'prohibited', note: 'Viral SDK contamination' },
        'managed-cloud-service': { decision: 'guardrailed', note: 'Blocks AGPL; GPL IPC' },
      },
      enterpriseMitigation:
        'Never link in-process into shipped proprietary artifacts; isolate behind CLI/REST boundary or dual-license.',
    },
    {
      id: 'network-saas-copyleft',
      conditionTitle: 'Remote Network / SaaS Source Disclosure',
      clauseReference: 'AGPL-3.0 Sec. 13',
      triggeredBySpdx: ['AGPL-3.0'],
      obligationMechanism:
        'Closes the SaaS loophole: allowing users to interact with modified software over a network triggers full source disclosure.',
      policyImpact: {
        'internal-tooling': { decision: 'guardrailed', note: 'Unmodified VPN only' },
        'commercial-saas': { decision: 'prohibited', note: 'Exposes SaaS source' },
        'commercial-onprem': { decision: 'prohibited', note: 'Full viral GPL+Net' },
        'embedded-oem-sdk': { decision: 'prohibited', note: 'Blocked in OEM' },
        'managed-cloud-service': { decision: 'prohibited', note: 'Managed SaaS blocked' },
      },
      enterpriseMitigation:
        'Block AGPL-3.0 in production SaaS via automated policy triage or procure commercial license.',
    },
    {
      id: 'anti-tivoization-keys',
      conditionTitle: 'Anti-Tivoization & Cryptographic Install Keys',
      clauseReference: 'GPL-3.0 Sec. 6 / LGPL-3.0',
      triggeredBySpdx: ['GPL-3.0', 'LGPL-3.0', 'AGPL-3.0'],
      obligationMechanism:
        'Consumer/User Hardware products must provide signing keys and installation instructions to run modified binaries.',
      policyImpact: {
        'internal-tooling': { decision: 'approved', note: 'N/A internally' },
        'commercial-saas': { decision: 'approved', note: 'No hardware shipped' },
        'commercial-onprem': { decision: 'guardrailed', note: 'Enterprise B2B check' },
        'embedded-oem-sdk': { decision: 'prohibited', note: 'Breaks Secure Boot' },
        'managed-cloud-service': { decision: 'approved', note: 'Cloud-hosted only' },
      },
      enterpriseMitigation:
        'Prohibit GPLv3-family code on Secure-Boot locked consumer IoT, automotive, or mobile devices.',
    },
    {
      id: 'patent-retaliation-termination',
      conditionTitle: 'Explicit Patent Grant & Litigation Termination',
      clauseReference: 'Apache-2.0 §3 / MPL-2.0 §2.1 / GPL-3.0 §11',
      triggeredBySpdx: ['Apache-2.0', 'MPL-2.0', 'LGPL-3.0', 'GPL-3.0', 'AGPL-3.0'],
      obligationMechanism:
        'Grants contributor patent rights to adopters, but automatically terminates patent/license rights if adopter initiates patent litigation.',
      policyImpact: {
        'internal-tooling': { decision: 'approved', note: 'Protects adopter' },
        'commercial-saas': { decision: 'approved', note: 'Defensive shield' },
        'commercial-onprem': { decision: 'approved', note: 'Note GPLv2 clash' },
        'embedded-oem-sdk': { decision: 'approved', note: 'IP counsel review' },
        'managed-cloud-service': { decision: 'approved', note: 'Defensive shield' },
      },
      enterpriseMitigation:
        'Beneficial defensive protection for enterprise adopters; review with IP portfolio counsel if asserting patents.',
    },
    {
      id: 'service-stack-disclosure',
      conditionTitle: 'Full Managed-Service Stack Open-Sourcing',
      clauseReference: 'SSPL-1.0 Sec. 13',
      triggeredBySpdx: ['SSPL-1.0'],
      obligationMechanism:
        'Offering the program as a service requires open-sourcing all management, orchestration, monitoring, and backup software under SSPL.',
      policyImpact: {
        'internal-tooling': { decision: 'guardrailed', note: 'Strict internal check' },
        'commercial-saas': { decision: 'prohibited', note: 'Contaminates cloud stack' },
        'commercial-onprem': { decision: 'prohibited', note: 'Blocks OEM bundling' },
        'embedded-oem-sdk': { decision: 'prohibited', note: 'Blocks OEM SDK' },
        'managed-cloud-service': { decision: 'prohibited', note: 'Blocks DBaaS hosting' },
      },
      enterpriseMitigation:
        'Migrate to permissive community fork or purchase official vendor cloud subscription.',
    },
    {
      id: 'competing-commercial-use-cap',
      conditionTitle: 'Commercial Production & Managed SaaS Prohibition',
      clauseReference: 'BSL-1.1 / Elastic-2.0',
      triggeredBySpdx: ['BSL-1.1', 'Elastic-2.0'],
      obligationMechanism:
        'Source-available non-OSI terms prohibiting third-party hosted offerings or competing commercial production use.',
      policyImpact: {
        'internal-tooling': { decision: 'guardrailed', note: 'Verify grant limits' },
        'commercial-saas': { decision: 'guardrailed', note: 'Non-competing only' },
        'commercial-onprem': { decision: 'prohibited', note: 'No OEM redistribution' },
        'embedded-oem-sdk': { decision: 'prohibited', note: 'No SDK embedding' },
        'managed-cloud-service': { decision: 'prohibited', note: 'Direct SaaS ban' },
      },
      enterpriseMitigation:
        'Verify non-competing internal status with legal counsel or standardize on Linux Foundation / CNCF forks (e.g., OpenTofu).',
    },
  ];

  const query = search.trim().toLowerCase();

  return dimensions
    .map((dim) => {
      const affectedRepos = findReposFor(dim.triggeredBySpdx);
      return {
        ...dim,
        affectedRepoCount: affectedRepos.length,
        affectedRepos,
      };
    })
    .filter((row) => {
      if (!query) return true;
      return (
        row.conditionTitle.toLowerCase().includes(query) ||
        row.clauseReference.toLowerCase().includes(query) ||
        row.triggeredBySpdx.some((s) => s.toLowerCase().includes(query)) ||
        row.affectedRepos.some((r) => r.repo.fullName.toLowerCase().includes(query))
      );
    });
}

export function buildRepositoryEnterprisePolicyRows(
  evaluatedRepos: EvaluatedRepository[],
  shortlistMap: Record<string, ShortlistEntry>,
  policy: EcosystemPolicy,
  options: {
    filter?: CopyleftMatrixFilter;
    search?: string;
  } = {}
): EnterpriseRepoReadinessRow[] {
  const { filter = 'copyleft-and-restricted', search = '' } = options;
  const query = search.trim().toLowerCase();

  const rows: EnterpriseRepoReadinessRow[] = [];

  for (const evaluated of evaluatedRepos) {
    const spdxId = normalizeSpdxId(evaluated.repo.licenseSpdx);
    const license = getLicenseMetadata(spdxId);
    if (!matchesCopyleftFilter(license.category, filter)) continue;

    const clauseMeta = PRIMARY_CLAUSE_META[spdxId] ?? {
      clause: `${spdxId} Terms`,
      viralityScope: 'Manual Review',
      patentRetaliation: license.patentGrant,
    };

    if (query) {
      const hay = `${evaluated.repo.fullName} ${evaluated.repo.language} ${spdxId} ${clauseMeta.clause}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }

    const evaluations = {} as Record<EnterprisePolicyProfileId, EnterpriseCellEvaluation>;
    for (const profile of ENTERPRISE_POLICY_PROFILES) {
      evaluations[profile.id] = evaluateSpdxAgainstEnterprisePolicy(spdxId, profile.id);
    }

    rows.push({
      evaluated,
      shortlist: shortlistMap[evaluated.repo.id],
      spdxId,
      categoryLabel: LICENSE_CATEGORY_LABELS[license.category],
      orgPolicyAction: policy.licenseRules[license.category],
      primaryCondition: clauseMeta.clause,
      evaluations,
    });
  }

  return rows.sort((a, b) => b.evaluated.repo.stars - a.evaluated.repo.stars);
}

export function summarizeEnterpriseCopyleftPosture(
  evaluatedRepos: EvaluatedRepository[],
  policy: EcosystemPolicy
): EnterpriseCopyleftSummary {
  let weakCopyleftRepos = 0;
  let strongCopyleftRepos = 0;
  let sourceAvailableRepos = 0;
  let clearedInternalCount = 0;
  let clearedSaasCount = 0;
  let clearedOnPremCount = 0;
  let clearedOemSdkCount = 0;
  let orgBlockedReposCount = 0;
  let orgReviewReposCount = 0;

  for (const item of evaluatedRepos) {
    const spdx = normalizeSpdxId(item.repo.licenseSpdx);
    const meta = getLicenseMetadata(spdx);
    const cat = meta.category;

    const isTarget =
      cat === 'weak-copyleft' || cat === 'strong-copyleft' || cat === 'source-available';
    if (!isTarget) continue;

    if (cat === 'weak-copyleft') weakCopyleftRepos += 1;
    else if (cat === 'strong-copyleft') strongCopyleftRepos += 1;
    else if (cat === 'source-available') sourceAvailableRepos += 1;

    const orgRule = policy.licenseRules[cat];
    if (orgRule === 'block') orgBlockedReposCount += 1;
    else if (orgRule === 'review') orgReviewReposCount += 1;

    if (evaluateSpdxAgainstEnterprisePolicy(spdx, 'internal-tooling').decision !== 'prohibited') {
      clearedInternalCount += 1;
    }
    if (evaluateSpdxAgainstEnterprisePolicy(spdx, 'commercial-saas').decision !== 'prohibited') {
      clearedSaasCount += 1;
    }
    if (evaluateSpdxAgainstEnterprisePolicy(spdx, 'commercial-onprem').decision !== 'prohibited') {
      clearedOnPremCount += 1;
    }
    if (evaluateSpdxAgainstEnterprisePolicy(spdx, 'embedded-oem-sdk').decision !== 'prohibited') {
      clearedOemSdkCount += 1;
    }
  }

  return {
    totalCatalogRepos: evaluatedRepos.length,
    totalCopyleftAndRestrictedRepos:
      weakCopyleftRepos + strongCopyleftRepos + sourceAvailableRepos,
    weakCopyleftRepos,
    strongCopyleftRepos,
    sourceAvailableRepos,
    clearedInternalCount,
    clearedSaasCount,
    clearedOnPremCount,
    clearedOemSdkCount,
    orgBlockedReposCount,
    orgReviewReposCount,
  };
}
