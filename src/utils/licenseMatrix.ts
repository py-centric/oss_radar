import {
  getLicenseMetadata,
  LICENSE_CATALOG,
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

export type DistributionScenarioId =
  | 'proprietary-saas'
  | 'proprietary-binary'
  | 'permissive-oss'
  | 'weak-copyleft-oss'
  | 'strong-copyleft-oss';

export type CompatibilityVerdict = 'compatible' | 'conditional' | 'incompatible';

export type MatrixClassFilter =
  | 'all'
  | 'permissive-vs-copyleft'
  | 'permissive'
  | 'copyleft'
  | 'source-available';

export type MatrixConstraintFilter =
  | 'all'
  | 'patent-grant'
  | 'no-disclosure'
  | 'network-copyleft'
  | 'compatible-only'
  | 'conflicts-only';

export type LinkingPermission = 'allowed' | 'conditional' | 'prohibited';

export interface DistributionScenarioMeta {
  id: DistributionScenarioId;
  label: string;
  shortLabel: string;
  outboundExample: string;
  description: string;
}

export const DISTRIBUTION_SCENARIOS: DistributionScenarioMeta[] = [
  {
    id: 'proprietary-saas',
    label: 'Proprietary Cloud / SaaS',
    shortLabel: 'Proprietary SaaS',
    outboundExample: 'Hosted Network Service',
    description:
      'Internal or customer-facing cloud service accessed over a network without shipping application binaries.',
  },
  {
    id: 'proprietary-binary',
    label: 'Proprietary Binary / SDK',
    shortLabel: 'Proprietary Binary',
    outboundExample: 'Closed-Source Commercial App',
    description:
      'Distributed commercial binary, desktop client, mobile app, or closed-source enterprise artifact.',
  },
  {
    id: 'permissive-oss',
    label: 'Permissive Open Source (MIT / Apache-2.0)',
    shortLabel: 'Permissive OSS',
    outboundExample: 'MIT / Apache-2.0 Outbound',
    description:
      'Open-source package distributed under MIT, Apache-2.0, or BSD without copyleft share-alike obligations.',
  },
  {
    id: 'weak-copyleft-oss',
    label: 'Weak Copyleft Library (MPL-2.0 / LGPL-3.0)',
    shortLabel: 'Weak Copyleft',
    outboundExample: 'MPL-2.0 / LGPL-3.0 Outbound',
    description:
      'Open-source module requiring file-level or library-level modifications to remain open while permitting larger works.',
  },
  {
    id: 'strong-copyleft-oss',
    label: 'Strong Copyleft Project (GPL-3.0 / AGPL-3.0)',
    shortLabel: 'Strong Copyleft',
    outboundExample: 'GPL-3.0 / AGPL-3.0 Outbound',
    description:
      'Reciprocal open-source project requiring combined derivative distributions to release complete corresponding source.',
  },
];

export type OutboundTargetId =
  | 'Proprietary'
  | 'MIT'
  | 'Apache-2.0'
  | 'MPL-2.0'
  | 'LGPL-3.0'
  | 'GPL-2.0'
  | 'GPL-3.0'
  | 'AGPL-3.0';

export const PAIRWISE_INBOUND_SPDX_LIST: string[] = [
  'Unlicense',
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  'MPL-2.0',
  'LGPL-3.0',
  'GPL-2.0',
  'GPL-3.0',
  'AGPL-3.0',
  'BSL-1.1',
  'Elastic-2.0',
  'SSPL-1.0',
];

export const PAIRWISE_OUTBOUND_TARGETS: Array<{
  id: OutboundTargetId;
  label: string;
  categoryLabel: string;
}> = [
  { id: 'Proprietary', label: 'Proprietary', categoryLabel: 'Closed Commercial' },
  { id: 'MIT', label: 'MIT', categoryLabel: 'Permissive' },
  { id: 'Apache-2.0', label: 'Apache-2.0', categoryLabel: 'Permissive + Patent' },
  { id: 'MPL-2.0', label: 'MPL-2.0', categoryLabel: 'Weak Copyleft' },
  { id: 'LGPL-3.0', label: 'LGPL-3.0', categoryLabel: 'Weak Copyleft' },
  { id: 'GPL-2.0', label: 'GPL-2.0', categoryLabel: 'Strong Copyleft' },
  { id: 'GPL-3.0', label: 'GPL-3.0', categoryLabel: 'Strong Copyleft' },
  { id: 'AGPL-3.0', label: 'AGPL-3.0', categoryLabel: 'Network Copyleft' },
];

export interface ScenarioCompatibilityEvaluation {
  verdict: CompatibilityVerdict;
  label: string;
  rationale: string;
  obligations: string[];
}

export interface LicenseConstraintProfile {
  spdxId: string;
  license: LicenseMetadata;
  categoryLabel: string;
  contrastGroup: 'permissive' | 'copyleft' | 'source-available' | 'unknown';
  staticLinkingProprietary: LinkingPermission;
  dynamicLinkingProprietary: LinkingPermission;
  saasNetworkRule: 'unrestricted' | 'attribution-only' | 'network-copyleft' | 'service-restricted';
  disclosureLabel: string;
  patentLabel: string;
  scenarioCompatibility: ScenarioCompatibilityEvaluation;
}

export interface SpdxLicenseMatrixRow extends LicenseConstraintProfile {
  policyAction: PolicyRuleAction;
  repoCount: number;
  adoptableRepoCount: number;
  repositories: EvaluatedRepository[];
}

export interface RepositoryConstraintRow {
  evaluated: EvaluatedRepository;
  shortlist?: ShortlistEntry;
  profile: LicenseConstraintProfile;
  policyAction: PolicyRuleAction;
}

export interface PairwiseCompatibilityCell {
  inboundSpdx: string;
  outboundTarget: OutboundTargetId;
  verdict: CompatibilityVerdict;
  shortRule: string;
  rationale: string;
}

export interface MatrixComparisonSummary {
  totalRepos: number;
  permissiveRepos: number;
  permissivePct: number;
  weakCopyleftRepos: number;
  strongCopyleftRepos: number;
  totalCopyleftRepos: number;
  copyleftPct: number;
  sourceAvailableRepos: number;
  unknownRepos: number;
  patentGrantRepos: number;
  networkDisclosureRepos: number;
  scenarioCompatibleRepos: number;
  scenarioConditionalRepos: number;
  scenarioIncompatibleRepos: number;
  permissiveToCopyleftRatioLabel: string;
}

export interface MatrixFilterOptions {
  search?: string;
  classFilter?: MatrixClassFilter;
  constraintFilter?: MatrixConstraintFilter;
  includeZeroRepoCatalogLicenses?: boolean;
  spdxFilter?: string | null;
}

export function getContrastGroup(
  category: LicenseCategory
): 'permissive' | 'copyleft' | 'source-available' | 'unknown' {
  if (category === 'permissive') return 'permissive';
  if (category === 'weak-copyleft' || category === 'strong-copyleft') return 'copyleft';
  if (category === 'source-available') return 'source-available';
  return 'unknown';
}

export function formatDiscloseSourceLabel(
  scope: LicenseMetadata['discloseSource']
): string {
  switch (scope) {
    case 'none':
      return 'None';
    case 'file':
      return 'Modified Files';
    case 'derivative':
      return 'Full Derivative';
    case 'network':
      return 'Network / SaaS';
  }
}

export function evaluateSpdxForScenario(
  rawSpdxId: string,
  scenario: DistributionScenarioId
): ScenarioCompatibilityEvaluation {
  const meta = getLicenseMetadata(rawSpdxId);
  const spdx = meta.spdxId;

  if (meta.category === 'unknown' || spdx === 'NOASSERTION') {
    return {
      verdict: 'incompatible',
      label: 'Unverified / Legal Hold',
      rationale:
        'Repository declares no verified SPDX license; default copyright prohibits redistribution or modification without explicit grant.',
      obligations: ['Obtain written maintainer license clarification before integration'],
    };
  }

  if (meta.category === 'permissive') {
    const obligations: string[] = [];
    if (meta.attributionRequired) {
      obligations.push('Preserve copyright and license notice in distributions');
    }
    if (spdx === 'Apache-2.0') {
      obligations.push('Include NOTICE file if upstream provides one & document modified files');
    }
    if (spdx === 'BSD-3-Clause') {
      obligations.push('Do not use contributor names for endorsement without permission');
    }
    return {
      verdict: 'compatible',
      label: 'Compatible',
      rationale: `${spdx} imposes no copyleft share-alike terms and safely supports ${
        scenario === 'proprietary-saas'
          ? 'proprietary SaaS hosting'
          : scenario === 'proprietary-binary'
          ? 'closed-source binary distribution'
          : 'open-source outbound distribution'
      }.`,
      obligations: obligations.length > 0 ? obligations : ['No attribution or source obligations'],
    };
  }

  if (meta.category === 'weak-copyleft') {
    if (scenario === 'strong-copyleft-oss' || scenario === 'weak-copyleft-oss') {
      return {
        verdict: 'compatible',
        label: 'Compatible',
        rationale: `${spdx} cleanly integrates into weak or strong copyleft open-source distributions when file/library notices remain intact.`,
        obligations: [
          `Retain ${spdx} headers on upstream files and publish any edits to those files`,
        ],
      };
    }
    if (scenario === 'permissive-oss') {
      return {
        verdict: 'conditional',
        label: 'Conditional (Sub-component)',
        rationale: `Outbound project can remain MIT/Apache-2.0 for original code, provided ${spdx} dependency files stay isolated and retain ${spdx} licensing.`,
        obligations: [
          `Do not relicense ${spdx} source files under MIT/Apache-2.0`,
          'Document mixed-license dependency notice in SBOM',
        ],
      };
    }
    if (scenario === 'proprietary-saas') {
      return {
        verdict: 'compatible',
        label: 'Compatible (SaaS)',
        rationale: `${spdx} has no network-use trigger; unmodified or internal server-side SaaS usage does not force proprietary source release.`,
        obligations: [
          `If distributing modified ${spdx} files externally, publish file-level changes`,
        ],
      };
    }
    // proprietary-binary
    if (spdx === 'LGPL-3.0') {
      return {
        verdict: 'conditional',
        label: 'Conditional (Dynamic Link)',
        rationale:
          'LGPL-3.0 permits proprietary binary distribution only if dynamically linked (or shipped with relinkable object files) so end users can replace the LGPL library.',
        obligations: [
          'Use dynamic linking (.so / .dll / .dylib) instead of static linking',
          'Provide LGPL-3.0 library source and allow reverse-engineering for debugging library edits',
        ],
      };
    }
    return {
      verdict: 'conditional',
      label: 'Conditional (File Isolation)',
      rationale:
        'MPL-2.0 allows static or dynamic linking with proprietary binaries, provided any modifications to MPL-covered files are made available in source form.',
      obligations: [
        'Keep MPL-2.0 code in separate source files',
        'Publish source for any modified MPL-2.0 files alongside binary notice',
      ],
    };
  }

  if (meta.category === 'strong-copyleft') {
    if (scenario === 'proprietary-binary') {
      return {
        verdict: 'incompatible',
        label: 'Incompatible (Reciprocal)',
        rationale: `${spdx} requires the complete combined binary work distributed to customers to be licensed under ${spdx} with full source code disclosure.`,
        obligations: ['Isolate via out-of-process CLI/IPC boundary or replace with permissive alternative'],
      };
    }
    if (scenario === 'proprietary-saas') {
      if (spdx === 'AGPL-3.0') {
        return {
          verdict: 'incompatible',
          label: 'Incompatible (Network Copyleft)',
          rationale:
            'AGPL-3.0 Section 13 triggers full source disclosure of the combined service when users interact with modified software over a network.',
          obligations: ['Prohibited in proprietary SaaS unless full service source is released under AGPL-3.0'],
        };
      }
      return {
        verdict: 'conditional',
        label: 'Conditional (Internal Server Only)',
        rationale: `${spdx} copyleft triggers upon binary/source distribution, not remote network interaction-safe only if software is never distributed to third parties or client browsers.`,
        obligations: [
          'Ensure zero client-side bundle inclusion or on-prem customer distribution',
          'Obtain OSPO sign-off for server-only isolation',
        ],
      };
    }
    if (scenario === 'permissive-oss' || scenario === 'weak-copyleft-oss') {
      return {
        verdict: 'incompatible',
        label: 'Incompatible (Copyleft Escalation)',
        rationale: `Linking ${spdx} code forces the combined work to adopt ${spdx} terms, preventing distribution under permissive or weak-copyleft outbound licenses.`,
        obligations: [`Relicense outbound project to ${spdx} or replace dependency`],
      };
    }
    // strong-copyleft-oss (GPL-3.0 / AGPL-3.0)
    if (spdx === 'GPL-2.0') {
      return {
        verdict: 'conditional',
        label: 'Conditional (v2-or-later check)',
        rationale:
          'GPL-2.0-only is incompatible with GPL-3.0/AGPL-3.0; verify upstream grants "GPL-2.0-or-later" upgrade rights before combining.',
        obligations: ['Audit LICENSE header for "or (at your option) any later version" clause'],
      };
    }
    return {
      verdict: 'compatible',
      label: 'Compatible (Copyleft Aligned)',
      rationale: `${spdx} aligns with strong-copyleft outbound distribution (note: combining AGPL-3.0 requires outbound AGPL-3.0 network notice).`,
      obligations: ['Provide complete corresponding source and preserve patent/attribution notices'],
    };
  }

  // source-available (SSPL-1.0, BSL-1.1, Elastic-2.0)
  if (scenario === 'permissive-oss' || scenario === 'weak-copyleft-oss' || scenario === 'strong-copyleft-oss') {
    return {
      verdict: 'incompatible',
      label: 'Incompatible (Non-OSI)',
      rationale: `${spdx} restricts commercial/managed-service usage and cannot be bundled inside an OSI-compliant open-source distribution.`,
      obligations: ['Replace with OSI-approved fork (e.g., OpenTofu, OpenSearch, Valkey)'],
    };
  }

  if (scenario === 'proprietary-saas') {
    if (spdx === 'SSPL-1.0') {
      return {
        verdict: 'incompatible',
        label: 'Incompatible (Service Stack Copyleft)',
        rationale:
          'SSPL-1.0 requires releasing the entire management, orchestration, and backup stack as open source if offered as a service.',
        obligations: ['Obtain commercial enterprise license or migrate to permissive alternative'],
      };
    }
    return {
      verdict: 'conditional',
      label: 'Conditional (No Managed Offering)',
      rationale: `${spdx} typically allows internal non-competing back-end use, but strictly prohibits offering the software to third parties as a hosted or managed service.`,
      obligations: [
        'Verify usage does not expose upstream product capabilities directly to customers',
        'Review production grant limits and change-date terms with legal counsel',
      ],
    };
  }

  return {
    verdict: 'incompatible',
    label: 'Incompatible (Commercial Restriction)',
    rationale: `${spdx} restricts commercial redistribution inside proprietary binaries or embedded customer-deployed appliances without a commercial OEM agreement.`,
    obligations: ['Negotiate commercial OEM license or replace dependency'],
  };
}

export function buildLicenseConstraintProfile(
  rawSpdxId: string,
  scenario: DistributionScenarioId
): LicenseConstraintProfile {
  const license = getLicenseMetadata(rawSpdxId);
  const spdxId = license.spdxId;
  const contrastGroup = getContrastGroup(license.category);

  let staticLinkingProprietary: LinkingPermission = 'prohibited';
  let dynamicLinkingProprietary: LinkingPermission = 'prohibited';
  let saasNetworkRule: LicenseConstraintProfile['saasNetworkRule'] = 'service-restricted';

  if (license.category === 'permissive') {
    staticLinkingProprietary = 'allowed';
    dynamicLinkingProprietary = 'allowed';
    saasNetworkRule = license.attributionRequired ? 'attribution-only' : 'unrestricted';
  } else if (spdxId === 'MPL-2.0') {
    staticLinkingProprietary = 'conditional';
    dynamicLinkingProprietary = 'allowed';
    saasNetworkRule = 'unrestricted';
  } else if (spdxId === 'LGPL-3.0') {
    staticLinkingProprietary = 'conditional';
    dynamicLinkingProprietary = 'conditional';
    saasNetworkRule = 'unrestricted';
  } else if (spdxId === 'GPL-2.0' || spdxId === 'GPL-3.0') {
    staticLinkingProprietary = 'prohibited';
    dynamicLinkingProprietary = 'prohibited';
    saasNetworkRule = 'unrestricted';
  } else if (spdxId === 'AGPL-3.0') {
    staticLinkingProprietary = 'prohibited';
    dynamicLinkingProprietary = 'prohibited';
    saasNetworkRule = 'network-copyleft';
  } else if (spdxId === 'SSPL-1.0') {
    staticLinkingProprietary = 'prohibited';
    dynamicLinkingProprietary = 'prohibited';
    saasNetworkRule = 'network-copyleft';
  } else if (license.category === 'source-available') {
    staticLinkingProprietary = 'prohibited';
    dynamicLinkingProprietary = 'prohibited';
    saasNetworkRule = 'service-restricted';
  }

  return {
    spdxId,
    license,
    categoryLabel: LICENSE_CATEGORY_LABELS[license.category],
    contrastGroup,
    staticLinkingProprietary,
    dynamicLinkingProprietary,
    saasNetworkRule,
    disclosureLabel: formatDiscloseSourceLabel(license.discloseSource),
    patentLabel: license.patentGrant ? 'Explicit Grant' : 'No Explicit Grant',
    scenarioCompatibility: evaluateSpdxForScenario(spdxId, scenario),
  };
}

export function evaluatePairwiseSpdxCompatibility(
  inboundRaw: string,
  outboundTarget: OutboundTargetId
): PairwiseCompatibilityCell {
  const inboundMeta = getLicenseMetadata(inboundRaw);
  const inboundSpdx = inboundMeta.spdxId;

  // 1. Source-available inbound
  if (inboundMeta.category === 'source-available') {
    if (outboundTarget === 'Proprietary') {
      if (inboundSpdx === 'SSPL-1.0') {
        return {
          inboundSpdx,
          outboundTarget,
          verdict: 'incompatible',
          shortRule: 'SaaS Stack Copyleft',
          rationale:
            'SSPL-1.0 mandates open-sourcing the full service infrastructure stack if offered as a hosted service, and blocks proprietary OEM bundling.',
        };
      }
      return {
        inboundSpdx,
        outboundTarget,
        verdict: 'conditional',
        shortRule: 'Internal Use Only',
        rationale: `${inboundSpdx} permits internal non-competing production deployments in some cases, but prohibits commercial redistribution or managed service offerings.`,
      };
    }
    return {
      inboundSpdx,
      outboundTarget,
      verdict: 'incompatible',
      shortRule: 'Non-OSI Conflict',
      rationale: `${inboundSpdx} imposes commercial field-of-use restrictions that conflict with ${outboundTarget} open-source redistribution terms.`,
    };
  }

  // 2. Permissive inbound
  if (inboundMeta.category === 'permissive') {
    if (inboundSpdx === 'Apache-2.0' && outboundTarget === 'GPL-2.0') {
      return {
        inboundSpdx,
        outboundTarget,
        verdict: 'incompatible',
        shortRule: 'Patent Termination Clash',
        rationale:
          'Apache-2.0 includes patent termination and indemnification terms treated as "further restrictions" prohibited by GPL-2.0 (resolved in GPL-3.0).',
      };
    }
    if (
      inboundSpdx === 'Apache-2.0' &&
      (outboundTarget === 'MIT' || outboundTarget === 'MPL-2.0' || outboundTarget === 'LGPL-3.0')
    ) {
      return {
        inboundSpdx,
        outboundTarget,
        verdict: 'conditional',
        shortRule: 'Preserve NOTICE + Patent',
        rationale: `Compatible when bundling Apache-2.0 dependencies inside an ${outboundTarget} project, provided Apache-2.0 NOTICE and license terms remain preserved on the dependency.`,
      };
    }
    return {
      inboundSpdx,
      outboundTarget,
      verdict: 'compatible',
      shortRule: inboundMeta.attributionRequired ? 'Keep Notice' : 'Public Domain',
      rationale: `${inboundSpdx} can be combined with ${outboundTarget} works cleanly${
        inboundMeta.attributionRequired
          ? ' as long as upstream copyright and license notices are retained.'
          : ' without attribution conditions.'
      }`,
    };
  }

  // 3. Weak copyleft inbound (MPL-2.0, LGPL-3.0)
  if (inboundSpdx === 'MPL-2.0') {
    if (
      outboundTarget === 'MPL-2.0' ||
      outboundTarget === 'LGPL-3.0' ||
      outboundTarget === 'GPL-3.0' ||
      outboundTarget === 'AGPL-3.0'
    ) {
      return {
        inboundSpdx,
        outboundTarget,
        verdict: 'compatible',
        shortRule: 'File-Level + GPL Bridge',
        rationale:
          'MPL-2.0 explicitly includes secondary license compatibility with LGPL-3.0, GPL-3.0, and AGPL-3.0 (unless marked "Incompatible With Secondary Licenses").',
      };
    }
    if (outboundTarget === 'GPL-2.0') {
      return {
        inboundSpdx,
        outboundTarget,
        verdict: 'conditional',
        shortRule: 'Check Secondary Clause',
        rationale:
          'MPL-2.0 is compatible with GPL-2.0 unless the upstream file header explicitly bears an "Incompatible With Secondary Licenses" notice.',
      };
    }
    return {
      inboundSpdx,
      outboundTarget,
      verdict: 'conditional',
      shortRule: 'Isolate MPL Files',
      rationale: `Larger work may be distributed under ${outboundTarget}, provided MPL-2.0 files stay separate and any modifications to those files are published under MPL-2.0.`,
    };
  }

  if (inboundSpdx === 'LGPL-3.0') {
    if (
      outboundTarget === 'LGPL-3.0' ||
      outboundTarget === 'GPL-3.0' ||
      outboundTarget === 'AGPL-3.0'
    ) {
      return {
        inboundSpdx,
        outboundTarget,
        verdict: 'compatible',
        shortRule: 'Direct GPLv3 Family',
        rationale:
          'LGPL-3.0 is built atop GPL-3.0 additional permissions and converts cleanly into LGPL-3.0, GPL-3.0, or AGPL-3.0 distributions.',
      };
    }
    if (outboundTarget === 'GPL-2.0') {
      return {
        inboundSpdx,
        outboundTarget,
        verdict: 'incompatible',
        shortRule: 'GPLv2 vs v3 Conflict',
        rationale:
          'LGPL-3.0 incorporates GPL-3.0 anti-tivoization and patent terms that conflict with strict GPL-2.0-only projects.',
      };
    }
    return {
      inboundSpdx,
      outboundTarget,
      verdict: 'conditional',
      shortRule: 'Dynamic Link Only',
      rationale: `Can be linked from ${outboundTarget} applications only via dynamic linking (or relinkable object files) while disclosing LGPL-3.0 library source.`,
    };
  }

  // 4. Strong copyleft inbound (GPL-2.0, GPL-3.0, AGPL-3.0)
  if (inboundSpdx === 'GPL-2.0') {
    if (outboundTarget === 'GPL-2.0') {
      return {
        inboundSpdx,
        outboundTarget,
        verdict: 'compatible',
        shortRule: 'Identical Copyleft',
        rationale: 'Direct GPL-2.0 to GPL-2.0 reciprocal compatibility.',
      };
    }
    if (outboundTarget === 'GPL-3.0' || outboundTarget === 'AGPL-3.0') {
      return {
        inboundSpdx,
        outboundTarget,
        verdict: 'conditional',
        shortRule: 'Requires "or-later"',
        rationale: `Compatible with ${outboundTarget} only if upstream specifies "GPL-2.0-or-later"; strict "GPL-2.0-only" code cannot be upgraded to GPLv3.`,
      };
    }
    return {
      inboundSpdx,
      outboundTarget,
      verdict: 'incompatible',
      shortRule: 'Reciprocal Copyleft',
      rationale: `GPL-2.0 requires derivative works to be licensed as a whole under GPL-2.0, conflicting with ${outboundTarget} outbound distribution.`,
    };
  }

  if (inboundSpdx === 'GPL-3.0') {
    if (outboundTarget === 'GPL-3.0' || outboundTarget === 'AGPL-3.0') {
      return {
        inboundSpdx,
        outboundTarget,
        verdict: 'compatible',
        shortRule: outboundTarget === 'AGPL-3.0' ? 'Section 13 Link OK' : 'Identical Copyleft',
        rationale:
          outboundTarget === 'AGPL-3.0'
            ? 'GPL-3.0 Section 13 explicitly permits linking GPL-3.0 modules with AGPL-3.0 code into an AGPL-3.0 combined work.'
            : 'Direct GPL-3.0 to GPL-3.0 reciprocal compatibility.',
      };
    }
    return {
      inboundSpdx,
      outboundTarget,
      verdict: 'incompatible',
      shortRule: 'Reciprocal Copyleft',
      rationale: `GPL-3.0 requires distributed combined works to be licensed under GPL-3.0, preventing ${outboundTarget} outbound licensing.`,
    };
  }

  if (inboundSpdx === 'AGPL-3.0') {
    if (outboundTarget === 'AGPL-3.0') {
      return {
        inboundSpdx,
        outboundTarget,
        verdict: 'compatible',
        shortRule: 'Identical Network GPL',
        rationale: 'Direct AGPL-3.0 to AGPL-3.0 compatibility preserving Section 13 network source disclosure.',
      };
    }
    return {
      inboundSpdx,
      outboundTarget,
      verdict: 'incompatible',
      shortRule: 'Network Clause Lock',
      rationale: `AGPL-3.0 requires preserving Section 13 remote network source disclosure across combined works, conflicting with ${outboundTarget}.`,
    };
  }

  return {
    inboundSpdx,
    outboundTarget,
    verdict: 'incompatible',
    shortRule: 'Unverified SPDX',
    rationale: 'Unverified license cannot be cleared for outbound distribution without manual legal review.',
  };
}

export function summarizePermissiveVsCopyleftMatrix(
  evaluatedRepos: EvaluatedRepository[],
  scenario: DistributionScenarioId
): MatrixComparisonSummary {
  let permissiveRepos = 0;
  let weakCopyleftRepos = 0;
  let strongCopyleftRepos = 0;
  let sourceAvailableRepos = 0;
  let unknownRepos = 0;
  let patentGrantRepos = 0;
  let networkDisclosureRepos = 0;
  let scenarioCompatibleRepos = 0;
  let scenarioConditionalRepos = 0;
  let scenarioIncompatibleRepos = 0;

  for (const item of evaluatedRepos) {
    const profile = buildLicenseConstraintProfile(item.repo.licenseSpdx, scenario);
    const cat = profile.license.category;

    if (cat === 'permissive') permissiveRepos += 1;
    else if (cat === 'weak-copyleft') weakCopyleftRepos += 1;
    else if (cat === 'strong-copyleft') strongCopyleftRepos += 1;
    else if (cat === 'source-available') sourceAvailableRepos += 1;
    else unknownRepos += 1;

    if (profile.license.patentGrant) patentGrantRepos += 1;
    if (profile.license.discloseSource === 'network') networkDisclosureRepos += 1;

    if (profile.scenarioCompatibility.verdict === 'compatible') {
      scenarioCompatibleRepos += 1;
    } else if (profile.scenarioCompatibility.verdict === 'conditional') {
      scenarioConditionalRepos += 1;
    } else {
      scenarioIncompatibleRepos += 1;
    }
  }

  const totalRepos = evaluatedRepos.length;
  const totalCopyleftRepos = weakCopyleftRepos + strongCopyleftRepos;
  const permissivePct = totalRepos > 0 ? Math.round((permissiveRepos / totalRepos) * 100) : 0;
  const copyleftPct = totalRepos > 0 ? Math.round((totalCopyleftRepos / totalRepos) * 100) : 0;

  let permissiveToCopyleftRatioLabel = '0 : 0';
  if (totalCopyleftRepos === 0 && permissiveRepos > 0) {
    permissiveToCopyleftRatioLabel = `${permissiveRepos} : 0 (100% Permissive)`;
  } else if (totalCopyleftRepos > 0) {
    const ratio = (permissiveRepos / totalCopyleftRepos).toFixed(1);
    permissiveToCopyleftRatioLabel = `${ratio} : 1`;
  }

  return {
    totalRepos,
    permissiveRepos,
    permissivePct,
    weakCopyleftRepos,
    strongCopyleftRepos,
    totalCopyleftRepos,
    copyleftPct,
    sourceAvailableRepos,
    unknownRepos,
    patentGrantRepos,
    networkDisclosureRepos,
    scenarioCompatibleRepos,
    scenarioConditionalRepos,
    scenarioIncompatibleRepos,
    permissiveToCopyleftRatioLabel,
  };
}

function matchesClassFilter(
  category: LicenseCategory,
  classFilter: MatrixClassFilter
): boolean {
  if (classFilter === 'all') return true;
  if (classFilter === 'permissive-vs-copyleft') {
    return (
      category === 'permissive' ||
      category === 'weak-copyleft' ||
      category === 'strong-copyleft'
    );
  }
  if (classFilter === 'permissive') return category === 'permissive';
  if (classFilter === 'copyleft') {
    return category === 'weak-copyleft' || category === 'strong-copyleft';
  }
  if (classFilter === 'source-available') return category === 'source-available';
  return true;
}

function matchesConstraintFilter(
  profile: LicenseConstraintProfile,
  constraintFilter: MatrixConstraintFilter
): boolean {
  if (constraintFilter === 'all') return true;
  if (constraintFilter === 'patent-grant') return profile.license.patentGrant;
  if (constraintFilter === 'no-disclosure') return profile.license.discloseSource === 'none';
  if (constraintFilter === 'network-copyleft') {
    return profile.license.discloseSource === 'network' || profile.saasNetworkRule !== 'unrestricted' && profile.saasNetworkRule !== 'attribution-only';
  }
  if (constraintFilter === 'compatible-only') {
    return profile.scenarioCompatibility.verdict === 'compatible';
  }
  if (constraintFilter === 'conflicts-only') {
    return profile.scenarioCompatibility.verdict !== 'compatible';
  }
  return true;
}

const CATEGORY_ORDER: Record<LicenseCategory, number> = {
  permissive: 1,
  'weak-copyleft': 2,
  'strong-copyleft': 3,
  'source-available': 4,
  unknown: 5,
};

export function buildSpdxLicenseMatrixRows(
  evaluatedRepos: EvaluatedRepository[],
  policy: EcosystemPolicy,
  scenario: DistributionScenarioId,
  options: MatrixFilterOptions = {}
): SpdxLicenseMatrixRow[] {
  const {
    search = '',
    classFilter = 'all',
    constraintFilter = 'all',
    includeZeroRepoCatalogLicenses = true,
  } = options;

  const grouped = new Map<string, EvaluatedRepository[]>();

  if (includeZeroRepoCatalogLicenses) {
    for (const spdx of Object.keys(LICENSE_CATALOG)) {
      grouped.set(spdx, []);
    }
  }

  for (const item of evaluatedRepos) {
    const normalized = normalizeSpdxId(item.repo.licenseSpdx);
    const list = grouped.get(normalized) ?? [];
    list.push(item);
    grouped.set(normalized, list);
  }

  const query = search.trim().toLowerCase();
  const rows: SpdxLicenseMatrixRow[] = [];

  for (const [spdxId, repositories] of grouped.entries()) {
    if (!includeZeroRepoCatalogLicenses && repositories.length === 0) continue;

    const profile = buildLicenseConstraintProfile(spdxId, scenario);
    if (!matchesClassFilter(profile.license.category, classFilter)) continue;
    if (!matchesConstraintFilter(profile, constraintFilter)) continue;

    if (query) {
      const repoMatch = repositories.some(
        (r) =>
          r.repo.fullName.toLowerCase().includes(query) ||
          r.repo.language.toLowerCase().includes(query)
      );
      const licenseMatch =
        profile.spdxId.toLowerCase().includes(query) ||
        profile.license.name.toLowerCase().includes(query) ||
        profile.categoryLabel.toLowerCase().includes(query);
      if (!repoMatch && !licenseMatch) continue;
    }

    const sortedRepos = [...repositories].sort((a, b) => b.repo.stars - a.repo.stars);
    const policyAction = policy.licenseRules[profile.license.category];
    const adoptableRepoCount = sortedRepos.filter(
      (r) => r.evaluation.status === 'adopt'
    ).length;

    rows.push({
      ...profile,
      policyAction,
      repoCount: sortedRepos.length,
      adoptableRepoCount,
      repositories: sortedRepos,
    });
  }

  return rows.sort((a, b) => {
    // Tracked licenses with repositories first within category, or category order -> repo count
    const catDiff = CATEGORY_ORDER[a.license.category] - CATEGORY_ORDER[b.license.category];
    if (catDiff !== 0) return catDiff;
    if (b.repoCount !== a.repoCount) return b.repoCount - a.repoCount;
    return a.spdxId.localeCompare(b.spdxId);
  });
}

export function buildRepositoryConstraintRows(
  evaluatedRepos: EvaluatedRepository[],
  shortlistMap: Record<string, ShortlistEntry>,
  policy: EcosystemPolicy,
  scenario: DistributionScenarioId,
  options: MatrixFilterOptions = {}
): RepositoryConstraintRow[] {
  const {
    search = '',
    classFilter = 'all',
    constraintFilter = 'all',
    spdxFilter = null,
  } = options;
  const query = search.trim().toLowerCase();

  const rows: RepositoryConstraintRow[] = [];

  for (const evaluated of evaluatedRepos) {
    const normalized = normalizeSpdxId(evaluated.repo.licenseSpdx);
    if (spdxFilter && normalized !== spdxFilter) continue;

    const profile = buildLicenseConstraintProfile(normalized, scenario);
    if (!matchesClassFilter(profile.license.category, classFilter)) continue;
    if (!matchesConstraintFilter(profile, constraintFilter)) continue;

    if (query) {
      const hay = `${evaluated.repo.fullName} ${evaluated.repo.language} ${evaluated.repo.frameworks.join(' ')} ${profile.spdxId} ${profile.license.name} ${profile.categoryLabel}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }

    rows.push({
      evaluated,
      shortlist: shortlistMap[evaluated.repo.id],
      profile,
      policyAction: policy.licenseRules[profile.license.category],
    });
  }

  return rows.sort((a, b) => {
    const catDiff =
      CATEGORY_ORDER[a.profile.license.category] -
      CATEGORY_ORDER[b.profile.license.category];
    if (catDiff !== 0) return catDiff;
    return b.evaluated.repo.stars - a.evaluated.repo.stars;
  });
}
