import type { LicenseCategory, LicenseMetadata } from '../types/repo';

export const LICENSE_CATALOG: Record<string, LicenseMetadata> = {
  MIT: {
    spdxId: 'MIT',
    name: 'MIT License',
    category: 'permissive',
    summary: 'Short and permissive license requiring preservation of copyright and license notices.',
    commercialUse: true,
    modification: true,
    distribution: true,
    patentGrant: false,
    discloseSource: 'none',
    attributionRequired: true,
  },
  'Apache-2.0': {
    spdxId: 'Apache-2.0',
    name: 'Apache License 2.0',
    category: 'permissive',
    summary: 'Permissive enterprise-standard license with an explicit patent grant and state-change notice.',
    commercialUse: true,
    modification: true,
    distribution: true,
    patentGrant: true,
    discloseSource: 'none',
    attributionRequired: true,
  },
  'BSD-3-Clause': {
    spdxId: 'BSD-3-Clause',
    name: 'BSD 3-Clause License',
    category: 'permissive',
    summary: 'Permissive license prohibiting use of contributor names for endorsement without permission.',
    commercialUse: true,
    modification: true,
    distribution: true,
    patentGrant: false,
    discloseSource: 'none',
    attributionRequired: true,
  },
  'BSD-2-Clause': {
    spdxId: 'BSD-2-Clause',
    name: 'BSD 2-Clause License',
    category: 'permissive',
    summary: 'Minimal permissive license requiring copyright notice and disclaimer preservation.',
    commercialUse: true,
    modification: true,
    distribution: true,
    patentGrant: false,
    discloseSource: 'none',
    attributionRequired: true,
  },
  ISC: {
    spdxId: 'ISC',
    name: 'ISC License',
    category: 'permissive',
    summary: 'Functionally equivalent to MIT and simplified BSD, common in JavaScript and tooling ecosystems.',
    commercialUse: true,
    modification: true,
    distribution: true,
    patentGrant: false,
    discloseSource: 'none',
    attributionRequired: true,
  },
  Unlicense: {
    spdxId: 'Unlicense',
    name: 'The Unlicense',
    category: 'permissive',
    summary: 'Public domain dedication with no conditions or attribution requirements.',
    commercialUse: true,
    modification: true,
    distribution: true,
    patentGrant: false,
    discloseSource: 'none',
    attributionRequired: false,
  },
  'MPL-2.0': {
    spdxId: 'MPL-2.0',
    name: 'Mozilla Public License 2.0',
    category: 'weak-copyleft',
    summary: 'File-level weak copyleft: modifications to MPL files must be disclosed, while proprietary code can link alongside.',
    commercialUse: true,
    modification: true,
    distribution: true,
    patentGrant: true,
    discloseSource: 'file',
    attributionRequired: true,
  },
  'LGPL-3.0': {
    spdxId: 'LGPL-3.0',
    name: 'GNU Lesser GPL v3.0',
    category: 'weak-copyleft',
    summary: 'Library-level copyleft permitting dynamic linking from proprietary applications under relinking conditions.',
    commercialUse: true,
    modification: true,
    distribution: true,
    patentGrant: true,
    discloseSource: 'file',
    attributionRequired: true,
  },
  'GPL-2.0': {
    spdxId: 'GPL-2.0',
    name: 'GNU General Public License v2.0',
    category: 'strong-copyleft',
    summary: 'Strong copyleft license requiring distributed derivative works to be released under GPL-2.0 with full source.',
    commercialUse: true,
    modification: true,
    distribution: true,
    patentGrant: false,
    discloseSource: 'derivative',
    attributionRequired: true,
  },
  'GPL-3.0': {
    spdxId: 'GPL-3.0',
    name: 'GNU General Public License v3.0',
    category: 'strong-copyleft',
    summary: 'Strong copyleft requiring distributed derivative works to be released under GPL-3.0 with full source.',
    commercialUse: true,
    modification: true,
    distribution: true,
    patentGrant: true,
    discloseSource: 'derivative',
    attributionRequired: true,
  },
  'AGPL-3.0': {
    spdxId: 'AGPL-3.0',
    name: 'GNU Affero GPL v3.0',
    category: 'strong-copyleft',
    summary: 'Network copyleft: running modified software over a network/SaaS triggers source disclosure obligations.',
    commercialUse: true,
    modification: true,
    distribution: true,
    patentGrant: true,
    discloseSource: 'network',
    attributionRequired: true,
  },
  'SSPL-1.0': {
    spdxId: 'SSPL-1.0',
    name: 'Server Side Public License v1',
    category: 'source-available',
    summary: 'Source-available license requiring full service-stack source disclosure if offered as a managed service.',
    commercialUse: false,
    modification: true,
    distribution: true,
    patentGrant: false,
    discloseSource: 'network',
    attributionRequired: true,
  },
  'BSL-1.1': {
    spdxId: 'BSL-1.1',
    name: 'Business Source License 1.1',
    category: 'source-available',
    summary: 'Source-available license restricting competing production usage until a future change date.',
    commercialUse: false,
    modification: true,
    distribution: true,
    patentGrant: false,
    discloseSource: 'none',
    attributionRequired: true,
  },
  'Elastic-2.0': {
    spdxId: 'Elastic-2.0',
    name: 'Elastic License 2.0',
    category: 'source-available',
    summary: 'Source-available license allowing internal production use while restricting managed service offerings.',
    commercialUse: false,
    modification: true,
    distribution: true,
    patentGrant: false,
    discloseSource: 'none',
    attributionRequired: true,
  },
};

export const LICENSE_CATEGORY_LABELS: Record<LicenseCategory, string> = {
  permissive: 'Permissive',
  'weak-copyleft': 'Weak Copyleft',
  'strong-copyleft': 'Strong Copyleft',
  'source-available': 'Source-Available',
  unknown: 'Unverified',
};

export function getLicenseMetadata(spdxId: string): LicenseMetadata {
  const normalized = normalizeSpdxId(spdxId);
  if (LICENSE_CATALOG[normalized]) {
    return LICENSE_CATALOG[normalized];
  }
  return {
    spdxId: normalized || 'NOASSERTION',
    name: normalized ? `${normalized} (Unclassified)` : 'No License / Unverified',
    category: 'unknown',
    summary: 'License terms could not be automatically verified. Manual legal review is required before adoption.',
    commercialUse: false,
    modification: false,
    distribution: false,
    patentGrant: false,
    discloseSource: 'none',
    attributionRequired: true,
  };
}

export function normalizeSpdxId(raw: string | null | undefined): string {
  if (!raw) return 'NOASSERTION';
  const cleaned = raw.trim();
  if (!cleaned || cleaned.toUpperCase() === 'NOASSERTION' || cleaned.toUpperCase() === 'OTHER') {
    return 'NOASSERTION';
  }
  const upper = cleaned.toUpperCase();
  if (upper === 'MIT') return 'MIT';
  if (upper === 'APACHE-2.0' || upper === 'APACHE 2.0') return 'Apache-2.0';
  if (upper === 'BSD-3-CLAUSE') return 'BSD-3-Clause';
  if (upper === 'BSD-2-CLAUSE') return 'BSD-2-Clause';
  if (upper === 'ISC') return 'ISC';
  if (upper === 'UNLICENSE') return 'Unlicense';
  if (upper === 'MPL-2.0') return 'MPL-2.0';
  if (upper === 'LGPL-3.0' || upper === 'LGPL-3.0-ONLY' || upper === 'LGPL-3.0-OR-LATER') return 'LGPL-3.0';
  if (upper === 'GPL-2.0' || upper === 'GPL-2.0-ONLY' || upper === 'GPL-2.0-OR-LATER') return 'GPL-2.0';
  if (upper === 'GPL-3.0' || upper === 'GPL-3.0-ONLY' || upper === 'GPL-3.0-OR-LATER') return 'GPL-3.0';
  if (upper === 'AGPL-3.0' || upper === 'AGPL-3.0-ONLY' || upper === 'AGPL-3.0-OR-LATER') return 'AGPL-3.0';
  if (upper === 'SSPL-1.0') return 'SSPL-1.0';
  if (upper === 'BSL-1.1' || upper === 'BUSL-1.1') return 'BSL-1.1';
  if (upper === 'ELASTIC-2.0') return 'Elastic-2.0';
  return cleaned;
}
