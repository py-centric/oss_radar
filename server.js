// server.ts
import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// src/data/aiPolicies.ts
var AI_POLICY_STATUSES = [
  "ai-friendly",
  "disclosure-required",
  "human-only",
  "no-training",
  "unspecified"
];

// src/data/licenses.ts
function normalizeSpdxId(raw) {
  if (!raw) return "NOASSERTION";
  const cleaned = raw.trim();
  if (!cleaned || cleaned.toUpperCase() === "NOASSERTION" || cleaned.toUpperCase() === "OTHER") {
    return "NOASSERTION";
  }
  const upper = cleaned.toUpperCase();
  if (upper === "MIT") return "MIT";
  if (upper === "APACHE-2.0" || upper === "APACHE 2.0") return "Apache-2.0";
  if (upper === "BSD-3-CLAUSE") return "BSD-3-Clause";
  if (upper === "BSD-2-CLAUSE") return "BSD-2-Clause";
  if (upper === "ISC") return "ISC";
  if (upper === "UNLICENSE") return "Unlicense";
  if (upper === "MPL-2.0") return "MPL-2.0";
  if (upper === "LGPL-3.0" || upper === "LGPL-3.0-ONLY" || upper === "LGPL-3.0-OR-LATER") return "LGPL-3.0";
  if (upper === "GPL-2.0" || upper === "GPL-2.0-ONLY" || upper === "GPL-2.0-OR-LATER") return "GPL-2.0";
  if (upper === "GPL-3.0" || upper === "GPL-3.0-ONLY" || upper === "GPL-3.0-OR-LATER") return "GPL-3.0";
  if (upper === "AGPL-3.0" || upper === "AGPL-3.0-ONLY" || upper === "AGPL-3.0-OR-LATER") return "AGPL-3.0";
  if (upper === "SSPL-1.0") return "SSPL-1.0";
  if (upper === "BSL-1.1" || upper === "BUSL-1.1") return "BSL-1.1";
  if (upper === "ELASTIC-2.0") return "Elastic-2.0";
  return cleaned;
}

// src/utils/platforms.ts
var PLATFORM_META = {
  github: {
    id: "github",
    label: "GitHub",
    shortLabel: "GitHub",
    host: "github.com",
    cliToolLabel: "GitHub CLI (gh)",
    cliCommandName: "gh",
    supportsCliFork: true,
    accentColor: "#0F172A",
    forkUrl: (owner, name) => `https://github.com/${owner}/${name}/fork`,
    webUrl: (owner, name) => `https://github.com/${owner}/${name}`
  },
  gitlab: {
    id: "gitlab",
    label: "GitLab",
    shortLabel: "GitLab",
    host: "gitlab.com",
    cliToolLabel: "GitLab CLI (glab)",
    cliCommandName: "glab",
    supportsCliFork: true,
    accentColor: "#EA580C",
    forkUrl: (owner, name) => `https://gitlab.com/${owner}/${name}/-/forks/new`,
    webUrl: (owner, name) => `https://gitlab.com/${owner}/${name}`
  },
  bitbucket: {
    id: "bitbucket",
    label: "Bitbucket",
    shortLabel: "Bitbucket",
    host: "bitbucket.org",
    cliToolLabel: "Git CLI (git)",
    cliCommandName: "git",
    supportsCliFork: false,
    accentColor: "#2563EB",
    forkUrl: (owner, name) => `https://bitbucket.org/${owner}/${name}/fork`,
    webUrl: (owner, name) => `https://bitbucket.org/${owner}/${name}`
  },
  codeberg: {
    id: "codeberg",
    label: "Codeberg",
    shortLabel: "Codeberg",
    host: "codeberg.org",
    cliToolLabel: "Git CLI (git)",
    cliCommandName: "git",
    supportsCliFork: false,
    accentColor: "#059669",
    forkUrl: (owner, name) => `https://codeberg.org/repo/fork/${owner}/${name}`,
    webUrl: (owner, name) => `https://codeberg.org/${owner}/${name}`
  }
};
function isValidPlatform(value) {
  return value === "github" || value === "gitlab" || value === "bitbucket" || value === "codeberg";
}
function sanitizeHttpsUrl(rawUrl, fallbackUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return fallbackUrl;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return fallbackUrl;
    return parsed.toString();
  } catch {
    return fallbackUrl;
  }
}
function mapGitLabProjectToRepo(item, nowMs = Date.now()) {
  const fullName = (item.path_with_namespace || `${item.namespace?.path || "gitlab"}/${item.name}`).trim();
  const segments = fullName.split("/").filter(Boolean);
  const owner = segments.length > 1 ? segments.slice(0, -1).join("/") : item.namespace?.path || "gitlab";
  const name = segments[segments.length - 1] || item.name || "project";
  const topics = Array.isArray(item.topics) ? item.topics : Array.isArray(item.tag_list) ? item.tag_list : [];
  const description = item.description?.trim() || "Open-source repository synced from GitLab.";
  const pushedMs = item.last_activity_at ? Date.parse(item.last_activity_at) : nowMs;
  const daysSinceLastCommit = Number.isFinite(pushedMs) ? Math.max(0, Math.floor((nowMs - pushedMs) / (1e3 * 60 * 60 * 24))) : 2;
  const stars = Math.max(0, item.star_count ?? 0);
  const estMonthly = Math.max(25, Math.round(stars * 0.05));
  const estWeekly = Math.max(6, Math.round(estMonthly / 4));
  const estDaily = Math.max(1, Math.round(estWeekly / 7));
  const fallbackUrl = PLATFORM_META.gitlab.webUrl(owner, name);
  const licenseRaw = item.license?.key || item.license?.nickname || item.license?.name || null;
  return {
    id: `gitlab:${fullName}`,
    fullName,
    owner,
    name,
    description,
    url: sanitizeHttpsUrl(item.web_url, fallbackUrl),
    platform: "gitlab",
    language: inferLanguageFromTopics(topics, description),
    frameworks: inferFrameworksFromMetadata(topics, description, name),
    topics: topics.slice(0, 6),
    licenseSpdx: normalizeSpdxId(licenseRaw),
    stars,
    forks: Math.max(0, item.forks_count ?? 0),
    openIssues: Math.max(0, item.open_issues_count ?? 0),
    starsDaily: estDaily,
    starsWeekly: estWeekly,
    starsMonthly: estMonthly,
    daysSinceLastCommit,
    hasSecurityPolicy: stars >= 1e3,
    isArchived: Boolean(item.archived),
    maintainerOrg: item.namespace?.name || owner,
    hubSearchQuery: `${item.namespace?.name || name} software headquarters`,
    source: "gitlab-live"
  };
}
function mapBitbucketRepoToRepo(item, nowMs = Date.now()) {
  const fullName = (item.full_name || `${item.workspace?.slug || "bitbucket"}/${item.slug || item.name}`).trim();
  const [owner = "bitbucket", name = item.name || "repo"] = fullName.split("/");
  const description = item.description?.trim() || "Open-source repository synced from Bitbucket.";
  const updatedMs = item.updated_on ? Date.parse(item.updated_on) : nowMs;
  const daysSinceLastCommit = Number.isFinite(updatedMs) ? Math.max(0, Math.floor((nowMs - updatedMs) / (1e3 * 60 * 60 * 24))) : 3;
  const fallbackUrl = PLATFORM_META.bitbucket.webUrl(owner, name);
  const rawLang = item.language?.trim();
  const language = rawLang ? rawLang.charAt(0).toUpperCase() + rawLang.slice(1) : "Unknown";
  return {
    id: `bitbucket:${fullName}`,
    fullName,
    owner,
    name,
    description,
    url: sanitizeHttpsUrl(item.links?.html?.href, fallbackUrl),
    platform: "bitbucket",
    language,
    frameworks: inferFrameworksFromMetadata([], description, name),
    topics: ["bitbucket"],
    licenseSpdx: "NOASSERTION",
    stars: 1200,
    forks: 180,
    openIssues: 24,
    starsDaily: 4,
    starsWeekly: 28,
    starsMonthly: 112,
    daysSinceLastCommit,
    hasSecurityPolicy: false,
    isArchived: false,
    maintainerOrg: item.workspace?.name || item.owner?.display_name || owner,
    hubSearchQuery: `${item.workspace?.name || owner} software`,
    source: "bitbucket-live"
  };
}
function mapCodebergRepoToRepo(item, nowMs = Date.now()) {
  const fullName = (item.full_name || `${item.owner?.login || "codeberg"}/${item.name}`).trim();
  const [owner = "codeberg", name = item.name || "repo"] = fullName.split("/");
  const description = item.description?.trim() || "Open-source repository synced from Codeberg.";
  const updatedMs = item.updated_at ? Date.parse(item.updated_at) : nowMs;
  const daysSinceLastCommit = Number.isFinite(updatedMs) ? Math.max(0, Math.floor((nowMs - updatedMs) / (1e3 * 60 * 60 * 24))) : 2;
  const stars = Math.max(0, item.stars_count ?? 0);
  const estMonthly = Math.max(20, Math.round(stars * 0.05));
  const estWeekly = Math.max(5, Math.round(estMonthly / 4));
  const estDaily = Math.max(1, Math.round(estWeekly / 7));
  const fallbackUrl = PLATFORM_META.codeberg.webUrl(owner, name);
  return {
    id: `codeberg:${fullName}`,
    fullName,
    owner,
    name,
    description,
    url: sanitizeHttpsUrl(item.html_url, fallbackUrl),
    platform: "codeberg",
    language: item.language?.trim() || "Unknown",
    frameworks: inferFrameworksFromMetadata([], description, name),
    topics: ["codeberg"],
    licenseSpdx: "NOASSERTION",
    stars,
    forks: Math.max(0, item.forks_count ?? 0),
    openIssues: Math.max(0, item.open_issues_count ?? 0),
    starsDaily: estDaily,
    starsWeekly: estWeekly,
    starsMonthly: estMonthly,
    daysSinceLastCommit,
    hasSecurityPolicy: stars >= 500,
    isArchived: Boolean(item.archived),
    maintainerOrg: item.owner?.full_name || item.owner?.login || owner,
    hubSearchQuery: `${owner} open source`,
    source: "codeberg-live"
  };
}
function inferLanguageFromTopics(topics, description) {
  const haystack = `${topics.join(" ")} ${description}`.toLowerCase();
  if (haystack.includes("rust")) return "Rust";
  if (haystack.includes("typescript")) return "TypeScript";
  if (haystack.includes("python")) return "Python";
  if (haystack.includes("golang") || haystack.includes(" go ")) return "Go";
  if (haystack.includes("ruby") || haystack.includes("rails")) return "Ruby";
  if (haystack.includes("c++") || haystack.includes("cpp")) return "C++";
  if (haystack.includes("javascript") || haystack.includes("vue") || haystack.includes("react")) {
    return "JavaScript";
  }
  return "Unknown";
}

// src/utils/ecosystem.ts
function formatCompactNumber(num) {
  if (num >= 1e6) return `${(num / 1e6).toFixed(1)}M`;
  if (num >= 1e3) return `${(num / 1e3).toFixed(1)}k`;
  return String(num);
}
var FRAMEWORK_INFERENCE_RULES = [
  { framework: "React", keywords: ["react", "jsx", "tsx", "radix"] },
  { framework: "Next.js", keywords: ["nextjs", "next-js", "next.js"] },
  { framework: "Vite", keywords: ["vite", "vitejs", "vitest"] },
  { framework: "Tailwind CSS", keywords: ["tailwind", "tailwindcss"] },
  { framework: "Vue", keywords: ["vue", "vuejs", "nuxt"] },
  { framework: "Svelte", keywords: ["svelte", "sveltekit"] },
  { framework: "FastAPI", keywords: ["fastapi", "starlette", "pydantic"] },
  { framework: "Django", keywords: ["django"] },
  { framework: "Tokio", keywords: ["tokio", "axum", "tonic"] },
  { framework: "Kubernetes", keywords: ["kubernetes", "k8s", "helm", "cncf", "terraform", "docker"] },
  { framework: "Database", keywords: ["database", "sql", "postgres", "sqlite", "redis", "olap", "duckdb", "vector"] },
  { framework: "AI/LLM", keywords: ["llm", "ai", "agent", "rag", "inference", "transformer", "machine-learning", "mcp"] },
  { framework: "Runtime", keywords: ["runtime", "compiler", "wasm", "v8", "interpreter"] },
  { framework: "DevTools", keywords: ["cli", "linter", "formatter", "bundler", "editor", "devtools", "testing"] }
];
function inferFrameworksFromMetadata(topics, description, name) {
  const haystack = `${name} ${description} ${topics.join(" ")}`.toLowerCase();
  const matched = [];
  for (const rule of FRAMEWORK_INFERENCE_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      matched.push(rule.framework);
    }
  }
  return matched.length > 0 ? matched.slice(0, 3) : ["DevTools"];
}
function mapGitHubApiRepo(item, nowMs = Date.now()) {
  const topics = Array.isArray(item.topics) ? item.topics : [];
  const description = item.description?.trim() || "Open-source repository synced from GitHub.";
  const pushedMs = item.pushed_at ? Date.parse(item.pushed_at) : nowMs;
  const daysSinceLastCommit = Number.isFinite(pushedMs) ? Math.max(0, Math.floor((nowMs - pushedMs) / (1e3 * 60 * 60 * 24))) : 1;
  const stars = item.stargazers_count || 0;
  const estMonthly = Math.max(45, Math.round(stars * 0.06));
  const estWeekly = Math.max(12, Math.round(estMonthly / 4));
  const estDaily = Math.max(2, Math.round(estWeekly / 7));
  return {
    id: item.full_name,
    fullName: item.full_name,
    owner: item.owner?.login || item.full_name.split("/")[0] || "unknown",
    name: item.name,
    description,
    url: item.html_url,
    language: item.language || "Unknown",
    frameworks: inferFrameworksFromMetadata(topics, description, item.name),
    topics: topics.slice(0, 6),
    licenseSpdx: normalizeSpdxId(item.license?.spdx_id),
    stars,
    forks: item.forks_count || 0,
    openIssues: item.open_issues_count || 0,
    starsDaily: estDaily,
    starsWeekly: estWeekly,
    starsMonthly: estMonthly,
    daysSinceLastCommit,
    hasSecurityPolicy: stars >= 2e3,
    isArchived: Boolean(item.archived),
    maintainerOrg: item.owner?.login || "Open Source Community",
    hubSearchQuery: `${item.owner?.login || item.name} software headquarters`,
    source: "github-live"
  };
}

// src/utils/triageRules.ts
var VALID_LICENSE_CATEGORIES = /* @__PURE__ */ new Set([
  "permissive",
  "weak-copyleft",
  "strong-copyleft",
  "source-available",
  "unknown"
]);
var DEFAULT_AUTO_TRIAGE_RULES = [
  {
    id: "triage-block-copyleft",
    name: "Auto-Reject Strong Copyleft & Source-Available",
    enabled: true,
    action: "reject",
    licenseCategories: ["strong-copyleft", "source-available"],
    starGrowthMetric: "starGrowth30dPct",
    starGrowthOperator: "any",
    starGrowthThreshold: 0,
    noteTemplate: "Auto-rejected by triage rule: license category is restricted for commercial distribution."
  },
  {
    id: "triage-fast-permissive",
    name: "Auto-Shortlist High-Velocity Permissive Repos",
    enabled: true,
    action: "shortlist",
    shortlistDecision: "evaluating",
    licenseCategories: ["permissive"],
    starGrowthMetric: "starGrowth30dPct",
    starGrowthOperator: "gte",
    starGrowthThreshold: 6,
    noteTemplate: "Auto-shortlisted by triage rule: permissive license with strong 30-day star growth."
  }
];
function sanitizeAutoTriageRules(raw) {
  if (!Array.isArray(raw)) {
    return DEFAULT_AUTO_TRIAGE_RULES.map((r) => ({
      ...r,
      licenseCategories: [...r.licenseCategories]
    }));
  }
  const cleaned = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item;
    const action = obj.action === "reject" ? "reject" : "shortlist";
    const shortlistDecision = obj.shortlistDecision === "approved" ? "approved" : "evaluating";
    const rawCats = Array.isArray(obj.licenseCategories) ? obj.licenseCategories : [];
    const licenseCategories = Array.from(
      new Set(
        rawCats.filter(
          (c) => typeof c === "string" && VALID_LICENSE_CATEGORIES.has(c)
        )
      )
    );
    if (licenseCategories.length === 0) continue;
    const starGrowthMetric = obj.starGrowthMetric === "starsMonthly" ? "starsMonthly" : "starGrowth30dPct";
    const starGrowthOperator = obj.starGrowthOperator === "lte" || obj.starGrowthOperator === "any" ? obj.starGrowthOperator : "gte";
    const rawThreshold = Number(obj.starGrowthThreshold);
    const maxThreshold = starGrowthMetric === "starGrowth30dPct" ? 500 : 25e4;
    const starGrowthThreshold = Number.isFinite(rawThreshold) && rawThreshold >= 0 ? Math.min(maxThreshold, Math.round(rawThreshold * 10) / 10) : 0;
    const id = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim().slice(0, 64) : `triage-${action}-${cleaned.length + 1}`;
    const name = typeof obj.name === "string" && obj.name.trim() ? obj.name.trim().slice(0, 100) : action === "reject" ? "Auto-Reject Rule" : "Auto-Shortlist Rule";
    const noteTemplate = typeof obj.noteTemplate === "string" && obj.noteTemplate.trim() ? obj.noteTemplate.trim().slice(0, 220) : action === "reject" ? "Auto-rejected by ecosystem triage rule." : "Auto-shortlisted by ecosystem triage rule.";
    cleaned.push({
      id,
      name,
      enabled: obj.enabled !== false,
      action,
      shortlistDecision: action === "shortlist" ? shortlistDecision : void 0,
      licenseCategories,
      starGrowthMetric,
      starGrowthOperator,
      starGrowthThreshold,
      noteTemplate
    });
  }
  return cleaned.slice(0, 16);
}

// src/utils/policyJson.ts
var VALID_ACTIONS = /* @__PURE__ */ new Set(["allow", "review", "block"]);
var LICENSE_CATEGORIES = [
  "permissive",
  "weak-copyleft",
  "strong-copyleft",
  "source-available",
  "unknown"
];
function parseAndValidatePolicyJson(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: "Invalid JSON file. Please upload a properly formatted .json compliance policy."
    };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      error: "Policy JSON must be an object containing organization compliance rules."
    };
  }
  const root = parsed;
  const candidate = root.policy && typeof root.policy === "object" && !Array.isArray(root.policy) ? root.policy : root;
  if (typeof candidate.organizationName !== "string" || candidate.organizationName.trim().length === 0) {
    return {
      ok: false,
      error: 'Missing or invalid "organizationName" string in policy JSON.'
    };
  }
  if (!Array.isArray(candidate.preferredLanguages) || !candidate.preferredLanguages.every((v) => typeof v === "string" && v.trim().length > 0)) {
    return {
      ok: false,
      error: '"preferredLanguages" must be an array of language strings.'
    };
  }
  if (!Array.isArray(candidate.preferredFrameworks) || !candidate.preferredFrameworks.every((v) => typeof v === "string" && v.trim().length > 0)) {
    return {
      ok: false,
      error: '"preferredFrameworks" must be an array of framework strings.'
    };
  }
  if (!candidate.licenseRules || typeof candidate.licenseRules !== "object" || Array.isArray(candidate.licenseRules)) {
    return {
      ok: false,
      error: 'Missing "licenseRules" object defining allow, review, or block actions.'
    };
  }
  const rawRules = candidate.licenseRules;
  const validatedRules = {};
  for (const category of LICENSE_CATEGORIES) {
    const val = rawRules[category];
    if (typeof val !== "string" || !VALID_ACTIONS.has(val)) {
      return {
        ok: false,
        error: `Invalid or missing rule for license category "${category}". Expected "allow", "review", or "block".`
      };
    }
    validatedRules[category] = val;
  }
  if (typeof candidate.minStars !== "number" || !Number.isFinite(candidate.minStars) || candidate.minStars < 0) {
    return {
      ok: false,
      error: '"minStars" must be a non-negative number.'
    };
  }
  if (typeof candidate.maxDaysSinceCommit !== "number" || !Number.isFinite(candidate.maxDaysSinceCommit) || candidate.maxDaysSinceCommit < 1) {
    return {
      ok: false,
      error: '"maxDaysSinceCommit" must be a number greater than or equal to 1.'
    };
  }
  if (typeof candidate.requireSecurityPolicy !== "boolean") {
    return {
      ok: false,
      error: '"requireSecurityPolicy" must be a boolean.'
    };
  }
  const autoTriageRules = Array.isArray(candidate.autoTriageRules) ? sanitizeAutoTriageRules(candidate.autoTriageRules) : void 0;
  let aiPolicyRules;
  if (candidate.aiPolicyRules !== void 0) {
    if (!candidate.aiPolicyRules || typeof candidate.aiPolicyRules !== "object" || Array.isArray(candidate.aiPolicyRules)) {
      return {
        ok: false,
        error: '"aiPolicyRules" must be an object mapping AI policy statuses to allow, review, or block.'
      };
    }
    const rawAiRules = candidate.aiPolicyRules;
    const parsedAiRules = {};
    for (const status of AI_POLICY_STATUSES) {
      const val = rawAiRules[status];
      if (typeof val !== "string" || !VALID_ACTIONS.has(val)) {
        return {
          ok: false,
          error: `Invalid or missing rule for AI policy status "${status}". Expected "allow", "review", or "block".`
        };
      }
      parsedAiRules[status] = val;
    }
    aiPolicyRules = parsedAiRules;
  }
  let aiPolicyStatement;
  if (candidate.aiPolicyStatement !== void 0) {
    if (typeof candidate.aiPolicyStatement !== "string") {
      return {
        ok: false,
        error: '"aiPolicyStatement" must be a string when provided.'
      };
    }
    const trimmedStatement = candidate.aiPolicyStatement.trim();
    if (trimmedStatement.length > 0) {
      aiPolicyStatement = trimmedStatement;
    }
  }
  return {
    ok: true,
    policy: {
      organizationName: candidate.organizationName.trim(),
      preferredLanguages: Array.from(
        new Set(candidate.preferredLanguages.map((s) => s.trim()))
      ),
      preferredFrameworks: Array.from(
        new Set(candidate.preferredFrameworks.map((s) => s.trim()))
      ),
      licenseRules: validatedRules,
      minStars: Math.round(candidate.minStars),
      maxDaysSinceCommit: Math.round(candidate.maxDaysSinceCommit),
      requireSecurityPolicy: candidate.requireSecurityPolicy,
      ...aiPolicyRules ? { aiPolicyRules } : {},
      ...aiPolicyStatement ? { aiPolicyStatement } : {},
      ...autoTriageRules ? { autoTriageRules } : {}
    }
  };
}

// src/utils/policyAudit.ts
var VALID_ACTIONS2 = /* @__PURE__ */ new Set(["allow", "review", "block"]);
var VALID_CATEGORIES = /* @__PURE__ */ new Set([
  "permissive",
  "weak-copyleft",
  "strong-copyleft",
  "source-available",
  "unknown"
]);
var VALID_RISK_LEVELS = /* @__PURE__ */ new Set(["low", "moderate", "elevated", "high"]);
var VALID_FINDING_STATUS = /* @__PURE__ */ new Set(["aligned", "caution", "exposure"]);
var VALID_PRIORITIES = /* @__PURE__ */ new Set(["high", "medium", "low"]);
var VALID_RISK_TOLERANCES = /* @__PURE__ */ new Set([
  "conservative",
  "balanced",
  "permissive"
]);
function sanitizeHardeningPatch(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const obj = raw;
  const patch = {};
  if (obj.licenseRules && typeof obj.licenseRules === "object" && !Array.isArray(obj.licenseRules)) {
    const cleanRules = {};
    for (const [cat, action] of Object.entries(obj.licenseRules)) {
      if (VALID_CATEGORIES.has(cat) && typeof action === "string" && VALID_ACTIONS2.has(action)) {
        cleanRules[cat] = action;
      }
    }
    if (Object.keys(cleanRules).length > 0) {
      patch.licenseRules = cleanRules;
    }
  }
  if (typeof obj.minStars === "number" && Number.isFinite(obj.minStars) && obj.minStars >= 0) {
    patch.minStars = Math.min(25e4, Math.round(obj.minStars));
  }
  if (typeof obj.maxDaysSinceCommit === "number" && Number.isFinite(obj.maxDaysSinceCommit) && obj.maxDaysSinceCommit >= 1) {
    patch.maxDaysSinceCommit = Math.min(365, Math.max(1, Math.round(obj.maxDaysSinceCommit)));
  }
  if (typeof obj.requireSecurityPolicy === "boolean") {
    patch.requireSecurityPolicy = obj.requireSecurityPolicy;
  }
  return patch;
}
function normalizeAuditReportPayload(raw, policy, modelName) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const data = raw;
  const overallRiskLevel = typeof data.overallRiskLevel === "string" && VALID_RISK_LEVELS.has(data.overallRiskLevel) ? data.overallRiskLevel : "moderate";
  const rawScore = typeof data.hardeningScore === "number" ? data.hardeningScore : 65;
  const hardeningScore = Math.max(0, Math.min(100, Math.round(rawScore)));
  const executiveSummary = typeof data.executiveSummary === "string" && data.executiveSummary.trim().length > 0 ? data.executiveSummary.trim() : "Compliance audit completed against the selected organization risk tolerance.";
  const rawFindings = Array.isArray(data.licenseFindings) ? data.licenseFindings : [];
  const licenseFindings = [];
  const seenCategories = /* @__PURE__ */ new Set();
  for (const item of rawFindings) {
    if (!item || typeof item !== "object") continue;
    const entry = item;
    const cat = entry.category;
    if (!VALID_CATEGORIES.has(cat) || seenCategories.has(cat)) continue;
    seenCategories.add(cat);
    const status = typeof entry.status === "string" && VALID_FINDING_STATUS.has(entry.status) ? entry.status : "caution";
    const assessment = typeof entry.assessment === "string" && entry.assessment.trim().length > 0 ? entry.assessment.trim() : "Review license obligation scope before commercial deployment.";
    licenseFindings.push({
      category: cat,
      currentAction: policy.licenseRules[cat],
      status,
      assessment
    });
  }
  const rawRecs = Array.isArray(data.recommendations) ? data.recommendations : [];
  const recommendations = [];
  rawRecs.forEach((item, idx) => {
    if (!item || typeof item !== "object") return;
    const rec = item;
    const title = typeof rec.title === "string" && rec.title.trim().length > 0 ? rec.title.trim() : `Policy hardening rule #${idx + 1}`;
    const priority = typeof rec.priority === "string" && VALID_PRIORITIES.has(rec.priority) ? rec.priority : "medium";
    const rationale = typeof rec.rationale === "string" && rec.rationale.trim().length > 0 ? rec.rationale.trim() : "Tightens compliance enforcement across tracked repositories.";
    const impactSummary = typeof rec.impactSummary === "string" && rec.impactSummary.trim().length > 0 ? rec.impactSummary.trim() : "Updates active ecosystem rules immediately.";
    const patch = sanitizeHardeningPatch(rec.patch);
    recommendations.push({
      id: typeof rec.id === "string" && rec.id.trim().length > 0 ? rec.id.trim() : `rec-${idx + 1}`,
      title,
      priority,
      rationale,
      impactSummary,
      patch
    });
  });
  return {
    overallRiskLevel,
    hardeningScore,
    executiveSummary,
    licenseFindings,
    recommendations,
    auditedAt: (/* @__PURE__ */ new Date()).toISOString(),
    model: modelName
  };
}

// src/utils/webhooks.ts
var SLACK_ALLOWED_HOSTS = /* @__PURE__ */ new Set(["hooks.slack.com", "hooks.slack-gov.com"]);
var TEAMS_ALLOWED_HOST_SUFFIXES = [
  ".webhook.office.com",
  ".logic.azure.com",
  ".api.powerplatform.com"
];
var PRIVATE_OR_LOOPBACK_HOST_PATTERN = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.|0\.0\.0\.0|\[::1\]|::1)/i;
function validateWebhookUrl(rawUrl, provider) {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: "Webhook URL is required." };
  }
  if (trimmed.length > 512) {
    return { valid: false, error: "Webhook URL exceeds maximum allowed length (512 chars)." };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: "Enter a valid HTTPS webhook URL." };
  }
  if (parsed.protocol !== "https:") {
    return { valid: false, error: "Webhook URL must use HTTPS." };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: "Webhook URL must not include embedded credentials." };
  }
  if (parsed.port && parsed.port !== "443") {
    return { valid: false, error: "Webhook URL must use the standard HTTPS port (443)." };
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || PRIVATE_OR_LOOPBACK_HOST_PATTERN.test(host)) {
    return { valid: false, error: "Local or private network addresses are not permitted." };
  }
  if (provider === "slack") {
    if (!SLACK_ALLOWED_HOSTS.has(host)) {
      return {
        valid: false,
        error: "Slack webhooks must point to https://hooks.slack.com/services/..."
      };
    }
    if (!parsed.pathname.startsWith("/services/") || parsed.pathname.length < 20) {
      return {
        valid: false,
        error: "Slack webhook path must start with /services/ and include a valid workspace path."
      };
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  }
  const matchesTeamsSuffix = TEAMS_ALLOWED_HOST_SUFFIXES.some(
    (suffix) => host.endsWith(suffix) && host.length > suffix.length + 1
  );
  if (!matchesTeamsSuffix) {
    return {
      valid: false,
      error: "Microsoft Teams webhooks must use an official *.webhook.office.com, *.logic.azure.com, or *.api.powerplatform.com HTTPS endpoint."
    };
  }
  if (parsed.pathname.length < 10) {
    return { valid: false, error: "Microsoft Teams webhook URL path is incomplete." };
  }
  return { valid: true, normalizedUrl: parsed.toString() };
}
function buildSlackAlertPayload(params) {
  const headline = params.trigger === "test" ? `OSS Radar Test Alert \xB7 ${params.organizationName}` : `OSS Radar: ${params.repositories.length} new policy-matching ${params.repositories.length === 1 ? "repository" : "repositories"} discovered`;
  const blocks = [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: headline.slice(0, 150),
        emoji: false
      }
    },
    {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `*Organization:* ${params.organizationName}  |  *Target:* ${params.channelLabel}`
        }
      ]
    }
  ];
  for (const repo of params.repositories.slice(0, 8)) {
    const riskSuffix = params.includeRiskScores ? ` \xB7 Bus Factor ${repo.busFactor} \xB7 Risk ${repo.maintainerRiskScore}/100${repo.bdflName ? ` \xB7 BDFL: ${repo.bdflName}` : ""}` : "";
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*<${repo.url}|${repo.fullName}>* (${repo.platformLabel})
\`${repo.licenseSpdx}\` \xB7 ${repo.language} \xB7 *${repo.complianceStatus.toUpperCase()}* \xB7 ${formatCompactNumber(repo.stars)} stars \xB7 ${repo.weeklyCommits} commits/wk${riskSuffix}`
      }
    });
  }
  return {
    text: headline,
    blocks
  };
}
function buildTeamsAlertPayload(params) {
  const headline = params.trigger === "test" ? `OSS Radar Test Alert - ${params.organizationName}` : `OSS Radar: ${params.repositories.length} new policy-matching ${params.repositories.length === 1 ? "repository" : "repositories"} discovered`;
  const factSets = params.repositories.slice(0, 8).map((repo) => {
    const facts = [
      { title: "Repository", value: `${repo.fullName} (${repo.platformLabel})` },
      { title: "Compliance", value: `${repo.complianceStatus.toUpperCase()} \xB7 ${repo.licenseSpdx}` },
      {
        title: "Adoption",
        value: `${formatCompactNumber(repo.stars)} stars \xB7 ${repo.weeklyCommits} commits/wk \xB7 ${repo.language}`
      }
    ];
    if (params.includeRiskScores) {
      facts.push({
        title: "Governance Risk",
        value: `Risk ${repo.maintainerRiskScore}/100 \xB7 Bus Factor ${repo.busFactor}${repo.bdflName ? ` \xB7 BDFL: ${repo.bdflName}` : ""}`
      });
    }
    return {
      type: "FactSet",
      separator: true,
      facts
    };
  });
  return {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          body: [
            {
              type: "TextBlock",
              size: "Medium",
              weight: "Bolder",
              text: headline,
              wrap: true
            },
            {
              type: "TextBlock",
              isSubtle: true,
              spacing: "None",
              text: `${params.organizationName} \xB7 ${params.channelLabel}`,
              wrap: true
            },
            ...factSets
          ]
        }
      }
    ]
  };
}

// src/utils/securityAdvisories.ts
var REPO_FULLNAME_REGEX = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,120}$/;
var SEVERITY_RANK = {
  critical: 4,
  high: 3,
  moderate: 2,
  low: 1
};
var KNOWN_OSV_PACKAGE_MAP = {
  "vitejs/vite": { ecosystem: "npm", name: "vite" },
  "vercel/next.js": { ecosystem: "npm", name: "next" },
  "facebook/react": { ecosystem: "npm", name: "react" },
  "tailwindlabs/tailwindcss": { ecosystem: "npm", name: "tailwindcss" },
  "sveltejs/svelte": { ecosystem: "npm", name: "svelte" },
  "vuejs/core": { ecosystem: "npm", name: "vue" },
  "supabase/supabase": { ecosystem: "npm", name: "@supabase/supabase-js" },
  "shadcn-ui/ui": { ecosystem: "npm", name: "shadcn" },
  "fastapi/fastapi": { ecosystem: "PyPI", name: "fastapi" },
  "django/django": { ecosystem: "PyPI", name: "Django" },
  "langchain-ai/langchain": { ecosystem: "PyPI", name: "langchain" },
  "openpyxl/openpyxl": { ecosystem: "PyPI", name: "openpyxl" },
  "tokio-rs/tokio": { ecosystem: "crates.io", name: "tokio" },
  "astral-sh/ruff": { ecosystem: "PyPI", name: "ruff" },
  "ollama/ollama": { ecosystem: "Go", name: "github.com/ollama/ollama" },
  "kubernetes/kubernetes": { ecosystem: "Go", name: "k8s.io/kubernetes" },
  "opentofu/opentofu": { ecosystem: "Go", name: "github.com/opentofu/opentofu" },
  "hashicorp/terraform": { ecosystem: "Go", name: "github.com/hashicorp/terraform" },
  "prometheus/prometheus": { ecosystem: "Go", name: "github.com/prometheus/prometheus" },
  "grafana/grafana": { ecosystem: "Go", name: "github.com/grafana/grafana" },
  "forgejo/forgejo": { ecosystem: "Go", name: "codeberg.org/forgejo/forgejo" },
  "torvalds/linux": { ecosystem: "Linux", name: "Kernel" },
  "gitlab-org/gitlab": { ecosystem: "RubyGems", name: "gitlab" },
  "atlassian/aui": { ecosystem: "npm", name: "@atlassian/aui" },
  "apache/arrow": { ecosystem: "PyPI", name: "pyarrow" },
  "duckdb/duckdb": { ecosystem: "PyPI", name: "duckdb" },
  "postgres/postgres": { ecosystem: "Debian", name: "postgresql-16" },
  "sqlite/sqlite": { ecosystem: "Debian", name: "sqlite3" }
};
function isValidRepoFullName(value) {
  if (!REPO_FULLNAME_REGEX.test(value)) return false;
  if (value.includes("..")) return false;
  return true;
}
function normalizeSeverity(raw, cvssScore) {
  if (typeof raw === "string") {
    const lower = raw.trim().toLowerCase();
    if (lower === "critical") return "critical";
    if (lower === "high") return "high";
    if (lower === "moderate" || lower === "medium") return "moderate";
    if (lower === "low") return "low";
  }
  if (typeof cvssScore === "number" && Number.isFinite(cvssScore)) {
    if (cvssScore >= 9) return "critical";
    if (cvssScore >= 7) return "high";
    if (cvssScore >= 4) return "moderate";
    return "low";
  }
  return "moderate";
}
function parseCvssScore(raw) {
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0 && raw <= 10) {
    return Math.round(raw * 10) / 10;
  }
  if (typeof raw === "string") {
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 10) {
      return Math.round(parsed * 10) / 10;
    }
  }
  return null;
}
function resolvePackageTargetForOsv(repoFullName, language) {
  const key = repoFullName.trim().toLowerCase();
  if (KNOWN_OSV_PACKAGE_MAP[key]) {
    return KNOWN_OSV_PACKAGE_MAP[key];
  }
  const parts = repoFullName.split("/");
  if (parts.length !== 2) return null;
  const repoName = parts[1].trim();
  if (!repoName) return null;
  const lang = (language ?? "").trim().toLowerCase();
  if (lang === "typescript" || lang === "javascript") {
    return { ecosystem: "npm", name: repoName.toLowerCase() };
  }
  if (lang === "python") {
    return { ecosystem: "PyPI", name: repoName.toLowerCase() };
  }
  if (lang === "rust") {
    return { ecosystem: "crates.io", name: repoName.toLowerCase() };
  }
  if (lang === "go") {
    return { ecosystem: "Go", name: `github.com/${repoFullName}` };
  }
  if (lang === "ruby") {
    return { ecosystem: "RubyGems", name: repoName.toLowerCase() };
  }
  return null;
}
function normalizeGitHubAdvisories(raw, repoFullName) {
  if (!Array.isArray(raw)) return [];
  const results = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== "object") continue;
    const adv = item;
    const ghsaId = typeof adv.ghsa_id === "string" && adv.ghsa_id.trim() ? adv.ghsa_id.trim().slice(0, 64) : "";
    const cveId = typeof adv.cve_id === "string" && adv.cve_id.trim() ? adv.cve_id.trim().slice(0, 64) : null;
    const id = ghsaId || cveId;
    if (!id) continue;
    const cvssScore = parseCvssScore(adv.cvss?.score);
    const severity = normalizeSeverity(adv.severity, cvssScore);
    const summary = typeof adv.summary === "string" && adv.summary.trim() ? adv.summary.trim().slice(0, 260) : `Published security advisory for ${repoFullName}.`;
    const publishedAt = typeof adv.published_at === "string" && adv.published_at.length >= 10 ? adv.published_at.slice(0, 10) : (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const firstVuln = Array.isArray(adv.vulnerabilities) ? adv.vulnerabilities[0] : void 0;
    const patchedRaw = firstVuln?.first_patched_version ?? firstVuln?.patched_versions;
    const patchedVersion = typeof patchedRaw === "string" && patchedRaw.trim() ? patchedRaw.trim().slice(0, 48) : null;
    const affectedPackage = typeof firstVuln?.package?.name === "string" && firstVuln.package.name.trim() ? firstVuln.package.name.trim().slice(0, 80) : repoFullName.split("/")[1] || repoFullName;
    const fallbackUrl = ghsaId ? `https://github.com/advisories/${encodeURIComponent(ghsaId)}` : `https://github.com/${repoFullName}/security/advisories`;
    const url = sanitizeHttpsUrl(typeof adv.html_url === "string" ? adv.html_url : "", fallbackUrl);
    results.push({
      id,
      cveId,
      summary,
      severity,
      cvssScore,
      publishedAt,
      patchedVersion,
      affectedPackage,
      source: "github",
      url
    });
  }
  return results;
}
function normalizeOsvAdvisories(raw, fallbackPackage) {
  const vulns = raw && typeof raw === "object" && Array.isArray(raw.vulns) ? raw.vulns : [];
  const results = [];
  for (const vuln of vulns.slice(0, 20)) {
    if (!vuln || typeof vuln !== "object") continue;
    const id = typeof vuln.id === "string" && vuln.id.trim() ? vuln.id.trim().slice(0, 64) : "";
    if (!id) continue;
    const aliases = Array.isArray(vuln.aliases) ? vuln.aliases.filter((a) => typeof a === "string") : [];
    const cveId = (id.startsWith("CVE-") ? id : aliases.find((a) => a.startsWith("CVE-"))) ?? null;
    const cvssScore = parseCvssScore(vuln.database_specific?.cvss_score);
    const severity = normalizeSeverity(vuln.database_specific?.severity, cvssScore);
    const rawSummary = typeof vuln.summary === "string" && vuln.summary.trim() ? vuln.summary.trim() : typeof vuln.details === "string" && vuln.details.trim() ? vuln.details.trim().split("\n")[0] : `Advisory ${id} affecting ${fallbackPackage}.`;
    const summary = rawSummary.slice(0, 260);
    const publishedAt = typeof vuln.published === "string" && vuln.published.length >= 10 ? vuln.published.slice(0, 10) : (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    let patchedVersion = null;
    let affectedPackage = fallbackPackage;
    if (Array.isArray(vuln.affected)) {
      for (const aff of vuln.affected) {
        if (typeof aff.package?.name === "string" && aff.package.name.trim()) {
          affectedPackage = aff.package.name.trim().slice(0, 80);
        }
        if (Array.isArray(aff.ranges)) {
          for (const range of aff.ranges) {
            if (!Array.isArray(range.events)) continue;
            for (const ev of range.events) {
              if (typeof ev.fixed === "string" && ev.fixed.trim()) {
                patchedVersion = ev.fixed.trim().slice(0, 48);
              }
            }
          }
        }
      }
    }
    const advisoryRef = Array.isArray(vuln.references) ? vuln.references.find(
      (r) => typeof r.url === "string" && (r.type === "ADVISORY" || r.url.startsWith("https://github.com/advisories/"))
    )?.url : void 0;
    const fallbackUrl = `https://osv.dev/vulnerability/${encodeURIComponent(id)}`;
    const url = sanitizeHttpsUrl(typeof advisoryRef === "string" ? advisoryRef : "", fallbackUrl);
    results.push({
      id,
      cveId,
      summary,
      severity,
      cvssScore,
      publishedAt,
      patchedVersion,
      affectedPackage,
      source: "osv",
      url
    });
  }
  return results;
}
function dedupeAndSortAdvisories(advisories) {
  const byKey = /* @__PURE__ */ new Map();
  for (const adv of advisories) {
    const dedupeKey = (adv.cveId || adv.id).toUpperCase();
    const existing = byKey.get(dedupeKey);
    if (!existing) {
      byKey.set(dedupeKey, adv);
      continue;
    }
    const existingScore = (existing.cvssScore !== null ? 2 : 0) + (existing.patchedVersion ? 1 : 0) + (existing.source === "github" ? 1 : 0);
    const candidateScore = (adv.cvssScore !== null ? 2 : 0) + (adv.patchedVersion ? 1 : 0) + (adv.source === "github" ? 1 : 0);
    if (SEVERITY_RANK[adv.severity] > SEVERITY_RANK[existing.severity] || candidateScore > existingScore) {
      byKey.set(dedupeKey, {
        ...existing,
        ...adv,
        cveId: adv.cveId ?? existing.cveId,
        cvssScore: adv.cvssScore ?? existing.cvssScore,
        patchedVersion: adv.patchedVersion ?? existing.patchedVersion
      });
    }
  }
  return Array.from(byKey.values()).sort((a, b) => {
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    return b.publishedAt.localeCompare(a.publishedAt);
  });
}
var CURATED_BASELINE_ADVISORIES = {
  "vitejs/vite": [
    {
      id: "GHSA-356w-63v5-8wf4",
      cveId: "CVE-2025-30208",
      summary: "Vite dev server @fs access bypass via ?raw?? and ?import&raw?? query suffixes.",
      severity: "high",
      cvssScore: 7.5,
      publishedAt: "2025-03-24",
      patchedVersion: "6.2.3",
      affectedPackage: "vite",
      source: "baseline",
      url: "https://github.com/advisories/GHSA-356w-63v5-8wf4"
    },
    {
      id: "GHSA-vg6x-rcgg-rjx6",
      cveId: "CVE-2025-24010",
      summary: "Vite server.fs.deny bypass when serving files over WebSocket origin checks in dev mode.",
      severity: "moderate",
      cvssScore: 6.5,
      publishedAt: "2025-01-20",
      patchedVersion: "6.0.9",
      affectedPackage: "vite",
      source: "baseline",
      url: "https://github.com/advisories/GHSA-vg6x-rcgg-rjx6"
    }
  ],
  "vercel/next.js": [
    {
      id: "GHSA-f82v-jwr5-mffw",
      cveId: "CVE-2025-29927",
      summary: "Authorization bypass in Next.js middleware via crafted x-middleware-subrequest header.",
      severity: "critical",
      cvssScore: 9.1,
      publishedAt: "2025-03-21",
      patchedVersion: "15.2.3",
      affectedPackage: "next",
      source: "baseline",
      url: "https://github.com/advisories/GHSA-f82v-jwr5-mffw"
    },
    {
      id: "GHSA-gp8f-8m3g-qvj9",
      cveId: "CVE-2024-46982",
      summary: "Cache poisoning vulnerability in Next.js Pages Router static/SSR response caching.",
      severity: "high",
      cvssScore: 7.5,
      publishedAt: "2024-09-18",
      patchedVersion: "14.2.10",
      affectedPackage: "next",
      source: "baseline",
      url: "https://github.com/advisories/GHSA-gp8f-8m3g-qvj9"
    }
  ],
  "ollama/ollama": [
    {
      id: "GHSA-4p32-m77q-576f",
      cveId: "CVE-2024-37032",
      summary: "Path traversal during model manifest pull allowing arbitrary file read/overwrite (Probllama).",
      severity: "high",
      cvssScore: 8.6,
      publishedAt: "2024-06-24",
      patchedVersion: "0.1.34",
      affectedPackage: "ollama",
      source: "baseline",
      url: "https://github.com/advisories/GHSA-4p32-m77q-576f"
    },
    {
      id: "GHSA-9927-46p5-6gpx",
      cveId: "CVE-2024-45436",
      summary: "ZipSlip archive extraction flaw when unpacking custom GGUF model bundles.",
      severity: "moderate",
      cvssScore: 6.2,
      publishedAt: "2024-09-12",
      patchedVersion: "0.3.10",
      affectedPackage: "ollama",
      source: "baseline",
      url: "https://github.com/advisories/GHSA-9927-46p5-6gpx"
    }
  ],
  "torvalds/linux": [
    {
      id: "CVE-2025-21756",
      cveId: "CVE-2025-21756",
      summary: "Use-after-free in vsock transport reassignment enabling local privilege escalation.",
      severity: "high",
      cvssScore: 7.8,
      publishedAt: "2025-02-27",
      patchedVersion: "6.13.4",
      affectedPackage: "linux-kernel",
      source: "baseline",
      url: "https://nvd.nist.gov/vuln/detail/CVE-2025-21756"
    },
    {
      id: "CVE-2024-53104",
      cveId: "CVE-2024-53104",
      summary: "Out-of-bounds write in USB Video Class (UVC) driver frame parsing.",
      severity: "high",
      cvssScore: 7.8,
      publishedAt: "2024-12-02",
      patchedVersion: "6.12.2",
      affectedPackage: "linux-kernel",
      source: "baseline",
      url: "https://nvd.nist.gov/vuln/detail/CVE-2024-53104"
    }
  ],
  "gitlab-org/gitlab": [
    {
      id: "CVE-2025-0555",
      cveId: "CVE-2025-0555",
      summary: "Improper access control on CI pipeline artifact download endpoint for guest roles.",
      severity: "high",
      cvssScore: 7.7,
      publishedAt: "2025-02-12",
      patchedVersion: "17.8.2",
      affectedPackage: "gitlab",
      source: "baseline",
      url: "https://nvd.nist.gov/vuln/detail/CVE-2025-0555"
    }
  ],
  "fastapi/fastapi": [
    {
      id: "GHSA-qf9m-vfgh-m389",
      cveId: "CVE-2024-24762",
      summary: "ReDoS via malformed Content-Type header in transitive python-multipart parser.",
      severity: "high",
      cvssScore: 7.5,
      publishedAt: "2024-02-05",
      patchedVersion: "0.109.1",
      affectedPackage: "fastapi",
      source: "baseline",
      url: "https://github.com/advisories/GHSA-qf9m-vfgh-m389"
    }
  ]
};
function getBaselineSecurityAdvisories(repoFullName) {
  const key = repoFullName.trim().toLowerCase();
  const known = CURATED_BASELINE_ADVISORIES[key];
  if (known) {
    return known.map((adv) => ({ ...adv }));
  }
  return [];
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT) || 3e3;
var SOVEREIGN_AI_GATEWAY_DEFAULT_URL = "http://127.0.0.1:8173";
var SOVEREIGN_AUDIT_DEFAULT_MODEL = "qwen3-4b-instruct";
var ADMIN_TOKEN_ENV_NAMES = ["OSS_RADAR_ADMIN_TOKEN", "API_BEARER_TOKEN"];
function adminBearerToken() {
  for (const name of ADMIN_TOKEN_ENV_NAMES) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return null;
}
var MUTATING_ADMIN_PATHS = ["/api/webhooks/dispatch", "/api/policy-audit", "/api/github/verify"];
function isMutatingAdminPath(path2) {
  return MUTATING_ADMIN_PATHS.some(
    (pattern) => path2 === pattern || path2.startsWith(`${pattern}/`)
  );
}
function clientIp(req) {
  const headers = req.headers;
  let forwarded;
  if (headers) {
    const raw = headers["x-forwarded-for"];
    forwarded = typeof raw === "string" ? raw : Array.isArray(raw) ? raw[0] : void 0;
  }
  if (!forwarded && typeof req.header === "function") {
    const raw = req.header("x-forwarded-for");
    forwarded = typeof raw === "string" ? raw : Array.isArray(raw) ? raw[0] : void 0;
  }
  const first = forwarded ? forwarded.split(",")[0]?.trim() : void 0;
  return first ?? req.socket?.remoteAddress ?? null;
}
function isLoopbackIp(ip) {
  if (!ip) return false;
  if (ip === "localhost" || ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1") {
    return true;
  }
  return ip.startsWith("127.");
}
var adminAuditLog = [];
var MAX_ADMIN_AUDIT_ENTRIES = 1e3;
function pushAdminAuditEntry(entry) {
  adminAuditLog.push(entry);
  if (adminAuditLog.length > MAX_ADMIN_AUDIT_ENTRIES) {
    adminAuditLog.shift();
  }
  console.log(
    `[oss-radar audit] ${entry.ts} ${entry.method} ${entry.path} ip=${entry.ip ?? "-"} auth=${entry.auth} allowed=${entry.allowed}`
  );
}
var RATE_LIMIT_WINDOW_MS = 60 * 1e3;
var RATE_LIMIT_MAX_REQUESTS = 60;
var rateLimitWindows = /* @__PURE__ */ new Map();
function rateLimitCheck(ip) {
  const now = Date.now();
  const current = rateLimitWindows.get(ip);
  if (!current || now - current.windowStart >= RATE_LIMIT_WINDOW_MS) {
    rateLimitWindows.set(ip, { count: 1, windowStart: now });
    return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - 1 };
  }
  current.count += 1;
  return {
    allowed: current.count <= RATE_LIMIT_MAX_REQUESTS,
    remaining: Math.max(0, RATE_LIMIT_MAX_REQUESTS - current.count)
  };
}
function adminAuthKind(req) {
  const token = adminBearerToken();
  const authorization = req.header("authorization");
  if (token && authorization === `Bearer ${token}`) {
    return "bearer";
  }
  if (isLoopbackIp(clientIp(req))) {
    return "loopback";
  }
  return "none";
}
function adminGuard(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    next();
    return;
  }
  if (!isMutatingAdminPath(req.path)) {
    next();
    return;
  }
  const token = adminBearerToken();
  const kind = adminAuthKind(req);
  const allowed = !token || kind === "bearer" || kind === "loopback";
  const ip = clientIp(req);
  pushAdminAuditEntry({
    ts: (/* @__PURE__ */ new Date()).toISOString(),
    method: req.method,
    path: req.path,
    ip,
    auth: kind,
    allowed
  });
  if (!allowed) {
    metrics.rateLimitBlocks.inc({});
    res.status(401).json({
      error: "Admin endpoint requires Authorization: Bearer <token> or a loopback client."
    });
    return;
  }
  const limit = rateLimitCheck(ip ?? "unknown");
  if (!limit.allowed) {
    metrics.rateLimitBlocks.inc({});
    res.status(429).json({
      error: "Too many requests to this endpoint. Please retry shortly."
    });
    return;
  }
  next();
}
var RISK_TOLERANCE_PROFILES = {
  conservative: "Conservative / Regulated (FinTech, Healthcare, Defense, Enterprise SaaS distributing binaries/SDKs): strictly avoid copyleft disclosure obligations, block unverified/unknown licenses, enforce SECURITY.md, require mature maintenance.",
  balanced: "Balanced / Commercial SaaS (Cloud web applications & B2B services): pre-approve permissive licenses, require legal sign-off on weak-copyleft, block strong-copyleft/AGPL and restrictive source-available licenses, maintain strong freshness and community maturity thresholds.",
  permissive: "Permissive / Internal Tooling & R&D (Internal developer tools, prototypes, non-distributed services): maximize engineering velocity with permissive and weak-copyleft libraries while still flagging strong network copyleft or unmaintained projects."
};
var Counter = class {
  constructor(name, help, labelNames = []) {
    this.name = name;
    this.help = help;
    this.labelNames = labelNames;
    this.values = /* @__PURE__ */ new Map();
  }
  key(labels) {
    return this.labelNames.map((k) => labels[k] ?? "").join("");
  }
  inc(labels, amount = 1) {
    const k = this.key(labels);
    this.values.set(k, (this.values.get(k) ?? 0) + amount);
  }
  get(labels) {
    return this.values.get(this.key(labels)) ?? 0;
  }
  all() {
    return Array.from(this.values.entries()).map(([k, v]) => ({
      labels: Object.fromEntries(this.labelNames.map((name, i) => [name, k.split("")[i] ?? ""])),
      value: v
    }));
  }
};
var Gauge = class {
  constructor(name, help, labelNames = []) {
    this.name = name;
    this.help = help;
    this.labelNames = labelNames;
    this.values = /* @__PURE__ */ new Map();
  }
  key(labels) {
    return this.labelNames.map((k) => labels[k] ?? "").join("");
  }
  set(labels, value) {
    this.values.set(this.key(labels), value);
  }
  all() {
    return Array.from(this.values.entries()).map(([k, v]) => ({
      labels: Object.fromEntries(this.labelNames.map((name, i) => [name, k.split("")[i] ?? ""])),
      value: v
    }));
  }
};
var Histogram = class {
  constructor(name, help, labelNames = [], buckets = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]) {
    this.name = name;
    this.help = help;
    this.labelNames = labelNames;
    this.counts = /* @__PURE__ */ new Map();
    this.sum = 0;
    this.count = 0;
    this.buckets = buckets;
  }
  key(labels) {
    return this.labelNames.map((k) => labels[k] ?? "").join("");
  }
  observe(labels, value) {
    const k = this.key(labels);
    this.count += 1;
    this.sum += value;
    let le = this.buckets[this.buckets.length - 1];
    for (const b of this.buckets) {
      if (value <= b) {
        le = b;
        break;
      }
    }
    const bucketKey = `${k}le=${String(le)}`;
    this.counts.set(bucketKey, (this.counts.get(bucketKey) ?? 0) + 1);
    for (const b of this.buckets) {
      if (value <= b) {
        const bk = `${k}le=${String(b)}`;
        this.counts.set(bk, (this.counts.get(bk) ?? 0) + 1);
      }
    }
    const countKey = `${k}le=+Inf`;
    this.counts.set(countKey, (this.counts.get(countKey) ?? 0) + 1);
  }
  all() {
    const out = [];
    for (const [k, v] of this.counts) {
      const parts = k.split("");
      const le = parts[parts.length - 1];
      const labelParts = parts.slice(0, parts.length - 1);
      const labels = Object.fromEntries(this.labelNames.map((name, i) => [name, labelParts[i] ?? ""]));
      out.push({ labels, value: v, suffix: le === "+Inf" ? "" : `le=${le}` });
    }
    out.push({ labels: {}, value: this.count, suffix: "" });
    out.push({ labels: {}, value: this.sum, suffix: "" });
    return out;
  }
};
function escapeLabel(value) {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}
function renderCounter(c) {
  let out = `# HELP ${c.name} ${c.help}
# TYPE ${c.name} counter
`;
  for (const { labels, value } of c.all()) {
    const labelStr = c.labelNames.map((k) => `${k}="${escapeLabel(labels[k] ?? "")}"`).join(",");
    out += `${c.name}{${labelStr}} ${value}
`;
  }
  return out;
}
function renderGauge(g) {
  let out = `# HELP ${g.name} ${g.help}
# TYPE ${g.name} gauge
`;
  for (const { labels, value } of g.all()) {
    const labelStr = g.labelNames.map((k) => `${k}="${escapeLabel(labels[k] ?? "")}"`).join(",");
    out += `${g.name}{${labelStr}} ${value}
`;
  }
  return out;
}
function renderHistogram(h) {
  let out = `# HELP ${h.name} ${h.help}
# TYPE ${h.name} histogram
`;
  for (const { labels, value, suffix } of h.all()) {
    const base = h.labelNames.map((k) => `${k}="${escapeLabel(labels[k] ?? "")}"`).join(",");
    const extra = suffix ? `,${suffix}` : "";
    out += `${h.name}{${base}${extra}} ${value}
`;
  }
  out += `# HELP ${h.name}_sum Sum of observed values
# TYPE ${h.name}_sum counter
`;
  out += `${h.name}_sum ${h.sum}
`;
  out += `# HELP ${h.name}_count Count of observed values
# TYPE ${h.name}_count counter
`;
  out += `${h.name}_count ${h.count}
`;
  return out;
}
var metrics = {
  httpRequests: new Counter("oss_radar_http_requests_total", "Total HTTP requests handled by OSS Radar", ["route", "status"]),
  rateLimitBlocks: new Counter("oss_radar_rate_limit_blocks_total", "Total rate-limit blocks applied by OSS Radar"),
  upstreamLatency: new Histogram("oss_radar_upstream_latency_seconds", "Upstream API request latency in seconds", ["platform"]),
  webhookDeliveries: new Counter("oss_radar_webhook_deliveries_total", "Total webhook delivery attempts", ["provider", "status"]),
  policyAudits: new Counter("oss_radar_policy_audit_total", "Total policy audit outcomes", ["status"]),
  sbomExports: new Counter("oss_radar_sbom_exports_total", "Total SBOM exports by format", ["format"]),
  shortlist: new Counter("oss_radar_shortlist_total", "Total shortlist entries by decision", ["decision"]),
  advisoryRequests: new Counter("oss_radar_advisory_requests_total", "Total security advisory lookups", ["source", "status"]),
  healthReady: new Gauge("oss_radar_health_ready", "Readiness gauge (1 = ready, 0 = not ready)")
};
function metricsText() {
  const parts = [];
  parts.push(renderCounter(metrics.httpRequests));
  parts.push(renderCounter(metrics.rateLimitBlocks));
  parts.push(renderHistogram(metrics.upstreamLatency));
  parts.push(renderCounter(metrics.webhookDeliveries));
  parts.push(renderCounter(metrics.policyAudits));
  parts.push(renderCounter(metrics.sbomExports));
  parts.push(renderCounter(metrics.shortlist));
  parts.push(renderCounter(metrics.advisoryRequests));
  parts.push(renderGauge(metrics.healthReady));
  return parts.join("\n") + "\n";
}
function normalizeRoute(req) {
  const route = req.route?.path;
  if (route) return route;
  return req.path;
}
function statusClass(status) {
  if (status >= 500) return "5xx";
  if (status >= 400) return "4xx";
  if (status >= 300) return "3xx";
  if (status >= 200) return "2xx";
  return String(status);
}
function createAuditClient() {
  const rawUrl = process.env.SOVEREIGN_AI_GATEWAY_URL?.trim() || SOVEREIGN_AI_GATEWAY_DEFAULT_URL;
  let baseUrl;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    baseUrl = `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
  const model = process.env.SOVEREIGN_AUDIT_MODEL?.trim() || SOVEREIGN_AUDIT_DEFAULT_MODEL;
  return { baseUrl, model };
}
async function generateAuditWithRetry(ai, policy, riskTolerance, industryContext, ecosystemSummary) {
  const prompt = [
    "You are an expert Open Source Program Office (OSPO) compliance and application security auditor.",
    "Review the organization ecosystem policy below against the stated company risk tolerance and context.",
    "",
    `Organization: ${policy.organizationName}`,
    `Company Risk Tolerance: ${riskTolerance.toUpperCase()} - ${RISK_TOLERANCE_PROFILES[riskTolerance]}`,
    `Additional Organization Context: ${industryContext || "Standard commercial software engineering team."}`,
    "",
    "Current Policy Rules:",
    `- License Rules: ${JSON.stringify(policy.licenseRules)}`,
    `- Preferred Languages: ${policy.preferredLanguages.join(", ") || "None specified"}`,
    `- Preferred Frameworks: ${policy.preferredFrameworks.join(", ") || "None specified"}`,
    `- Minimum Stars Threshold: ${policy.minStars}`,
    `- Max Days Since Last Commit: ${policy.maxDaysSinceCommit}`,
    `- Require SECURITY.md Policy: ${policy.requireSecurityPolicy}`,
    "",
    `Current Tracked Ecosystem Impact (${ecosystemSummary.total} repositories):`,
    `- Ready to Adopt: ${ecosystemSummary.adopt}`,
    `- Needs Review: ${ecosystemSummary.review}`,
    `- Restricted: ${ecosystemSummary.restricted}`,
    "",
    "Instructions:",
    "1. Evaluate every one of the 5 SPDX license categories (permissive, weak-copyleft, strong-copyleft, source-available, unknown) relative to the selected risk tolerance.",
    "2. Provide 3 to 4 concrete, actionable policy hardening recommendations tailored to close gaps or right-size overly loose/strict rules for this risk tolerance.",
    '3. Each recommendation MUST include a valid "patch" object specifying the exact rule changes (at least one field among licenseRules, minStars, maxDaysSinceCommit, or requireSecurityPolicy) that differs from the current policy whenever hardening is warranted.',
    "4. Keep executiveSummary to 2-3 concise sentences and each assessment/rationale to 1-2 crisp sentences."
  ].join("\n");
  const responseSchema = {
    type: "object",
    properties: {
      overallRiskLevel: {
        type: "string",
        description: "Overall compliance risk posture: low, moderate, elevated, or high."
      },
      hardeningScore: {
        type: "integer",
        description: "Compliance hardening score from 0 to 100."
      },
      executiveSummary: {
        type: "string",
        description: "2-3 sentence executive summary of policy alignment against risk tolerance."
      },
      licenseFindings: {
        type: "array",
        items: {
          type: "object",
          properties: {
            category: {
              type: "string",
              description: "One of: permissive, weak-copyleft, strong-copyleft, source-available, unknown."
            },
            status: {
              type: "string",
              description: "One of: aligned, caution, exposure."
            },
            assessment: {
              type: "string",
              description: "Concise compliance review for this SPDX license class."
            }
          },
          required: ["category", "status", "assessment"]
        }
      },
      recommendations: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            priority: {
              type: "string",
              description: "One of: high, medium, low."
            },
            rationale: { type: "string" },
            impactSummary: { type: "string" },
            patch: {
              type: "object",
              properties: {
                licenseRules: {
                  type: "object",
                  properties: {
                    permissive: { type: "string" },
                    "weak-copyleft": { type: "string" },
                    "strong-copyleft": { type: "string" },
                    "source-available": { type: "string" },
                    unknown: { type: "string" }
                  }
                },
                minStars: { type: "integer" },
                maxDaysSinceCommit: { type: "integer" },
                requireSecurityPolicy: { type: "boolean" }
              }
            }
          },
          required: ["id", "title", "priority", "rationale", "impactSummary", "patch"]
        }
      }
    },
    required: [
      "overallRiskLevel",
      "hardeningScore",
      "executiveSummary",
      "licenseFindings",
      "recommendations"
    ]
  };
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let response;
      try {
        response = await fetch(`${ai.baseUrl}/v1/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: ai.model,
            messages: [
              {
                role: "system",
                content: "You are a precise enterprise Open Source Program Office (OSPO) compliance auditor. Return strictly valid JSON matching the requested schema."
              },
              { role: "user", content: prompt }
            ],
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "policy_audit_report",
                strict: true,
                schema: responseSchema
              }
            }
          })
        });
      } catch (err) {
        const cause = err instanceof Error ? err.message : String(err);
        throw new Error(
          `Unable to reach the Sovereign AI Gateway at ${ai.baseUrl} (${cause}). Verify SOVEREIGN_AI_GATEWAY_URL.`
        );
      }
      if (!response.ok) {
        const err = new Error(
          `Sovereign AI Gateway request failed with HTTP ${response.status}.`
        );
        err.status = response.status;
        throw err;
      }
      const payload = await response.json();
      const rawText = (payload.choices?.[0]?.message?.content ?? "").trim();
      if (!rawText) {
        throw new Error("Empty response received from the Sovereign AI Gateway compliance auditor.");
      }
      return JSON.parse(rawText);
    } catch (err) {
      lastError = err;
      const status = err?.status;
      if (attempt === 0 && (status === 503 || status === 504 || status === 500)) {
        await new Promise((resolve) => setTimeout(resolve, 700));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}
async function createApp() {
  const app = express();
  app.use(express.json({ limit: "64kb" }));
  app.use(adminGuard);
  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.on("finish", () => {
      const status = res.statusCode ?? 0;
      metrics.httpRequests.inc({ route: normalizeRoute(req), status: statusClass(status) });
      const end = process.hrtime.bigint();
      const seconds = Number(end - start) / 1e9;
      if (req.path.startsWith("/api/")) {
        metrics.upstreamLatency.observe({ platform: "local" }, seconds);
      }
    });
    next();
  });
  app.get("/metrics", (_req, res) => {
    res.set("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    res.send(metricsText());
  });
  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "oss-radar" });
  });
  app.get("/health/readiness", (_req, res) => {
    metrics.healthReady.set({}, 1);
    res.json({ status: "ready", service: "oss-radar" });
  });
  app.post("/api/policy-audit", async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== "object") {
      res.status(400).json({ error: "Invalid JSON request payload." });
      return;
    }
    const policyCheck = parseAndValidatePolicyJson(JSON.stringify(body.policy ?? null));
    if (!policyCheck.ok) {
      res.status(400).json({ error: `Invalid policy payload: ${policyCheck.error}` });
      return;
    }
    const riskTolerance = body.riskTolerance;
    if (typeof riskTolerance !== "string" || !VALID_RISK_TOLERANCES.has(riskTolerance)) {
      res.status(400).json({
        error: 'Invalid "riskTolerance". Expected conservative, balanced, or permissive.'
      });
      return;
    }
    const rawContext = typeof body.industryContext === "string" ? body.industryContext.trim() : "";
    const industryContext = rawContext.slice(0, 300);
    const rawStats = body.ecosystemStats && typeof body.ecosystemStats === "object" ? body.ecosystemStats : {};
    const clampCount = (val) => typeof val === "number" && Number.isFinite(val) ? Math.max(0, Math.min(1e4, Math.round(val))) : 0;
    const ecosystemSummary = {
      total: clampCount(rawStats.total),
      adopt: clampCount(rawStats.adopt),
      review: clampCount(rawStats.review),
      restricted: clampCount(rawStats.restricted)
    };
    const ai = createAuditClient();
    if (!ai) {
      res.status(503).json({
        error: "Sovereign AI Gateway is not configured on the server. Configure SOVEREIGN_AI_GATEWAY_URL (defaults to http://127.0.0.1:8173) in Settings > Secrets to run AI compliance audits."
      });
      return;
    }
    try {
      const parsedJson = await generateAuditWithRetry(
        ai,
        policyCheck.policy,
        riskTolerance,
        industryContext,
        ecosystemSummary
      );
      const report = normalizeAuditReportPayload(parsedJson, policyCheck.policy, ai.model);
      if (!report) {
        metrics.policyAudits.inc({ status: "error" });
        res.status(502).json({
          error: "The AI auditor returned an unexpected format. Please try running the audit again."
        });
        return;
      }
      metrics.policyAudits.inc({ status: "ok" });
      res.json(report);
    } catch (err) {
      metrics.policyAudits.inc({ status: "error" });
      const status = err?.status;
      const message = err instanceof Error ? err.message : "Unexpected Sovereign AI Gateway error.";
      if (status === 401 || status === 403) {
        res.status(403).json({
          error: "Sovereign AI Gateway authentication failed. Please verify the gateway access credentials and SOVEREIGN_AI_GATEWAY_URL in the Settings > Secrets panel."
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error: "Sovereign AI Gateway rate limit reached. Please retry shortly or scale the gateway configured via SOVEREIGN_AI_GATEWAY_URL."
        });
        return;
      }
      res.status(502).json({
        error: `AI compliance audit failed: ${message}`
      });
    }
  });
  const GITHUB_TOKEN_REGEX = /^[A-Za-z0-9_=-]{10,255}$/;
  const ALLOWED_GH_SORTS = /* @__PURE__ */ new Set(["stars", "updated", "forks"]);
  const ALLOWED_GH_ORDERS = /* @__PURE__ */ new Set(["desc", "asc"]);
  const resolveServerGitHubToken = (req) => {
    const headerVal = req.header("x-github-token")?.trim() ?? "";
    if (headerVal && GITHUB_TOKEN_REGEX.test(headerVal)) {
      return { token: headerVal, source: "session-token" };
    }
    const envToken = process.env.GITHUB_TOKEN?.trim() ?? "";
    if (envToken && envToken !== "MY_GITHUB_TOKEN" && GITHUB_TOKEN_REGEX.test(envToken)) {
      return { token: envToken, source: "server-env" };
    }
    return { token: null, source: "none" };
  };
  app.get("/api/github/status", (req, res) => {
    const envToken = process.env.GITHUB_TOKEN?.trim() ?? "";
    const serverTokenConfigured = Boolean(envToken) && envToken !== "MY_GITHUB_TOKEN" && GITHUB_TOKEN_REGEX.test(envToken);
    const resolved = resolveServerGitHubToken(req);
    res.json({
      serverTokenConfigured,
      authSource: resolved.source
    });
  });
  app.post("/api/github/verify", async (req, res) => {
    const resolved = resolveServerGitHubToken(req);
    const headers = {
      Accept: "application/vnd.github+json",
      "User-Agent": "oss-radar-app"
    };
    if (resolved.token) {
      headers.Authorization = `Bearer ${resolved.token}`;
    }
    try {
      const rateRes = await fetch("https://api.github.com/rate_limit", { headers });
      if (rateRes.status === 401 || rateRes.status === 403) {
        res.status(401).json({
          authenticated: false,
          authSource: resolved.source,
          error: "GitHub rejected the token. Check token scopes or expiration."
        });
        return;
      }
      if (!rateRes.ok) {
        res.status(502).json({
          authenticated: false,
          authSource: resolved.source,
          error: `GitHub API returned status ${rateRes.status}.`
        });
        return;
      }
      const rateData = await rateRes.json();
      let login;
      if (resolved.token) {
        try {
          const userRes = await fetch("https://api.github.com/user", { headers });
          if (userRes.ok) {
            const userData = await userRes.json();
            if (typeof userData.login === "string") {
              login = userData.login;
            }
          }
        } catch {
        }
      }
      const core = rateData.resources?.core;
      const search = rateData.resources?.search;
      res.json({
        authenticated: Boolean(resolved.token),
        authSource: resolved.source,
        login,
        coreLimit: core?.limit ?? (resolved.token ? 5e3 : 60),
        coreRemaining: core?.remaining ?? 0,
        searchLimit: search?.limit ?? (resolved.token ? 30 : 10),
        searchRemaining: search?.remaining ?? 0,
        resetAt: core?.reset ? new Date(core.reset * 1e3).toISOString() : null
      });
    } catch {
      res.status(503).json({
        authenticated: false,
        authSource: resolved.source,
        error: "Unable to reach api.github.com from this environment."
      });
    }
  });
  app.get("/api/github/search", async (req, res) => {
    const rawQ = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!rawQ || rawQ.length > 200) {
      res.status(400).json({ error: 'Query parameter "q" must be between 1 and 200 characters.' });
      return;
    }
    const rawSort = typeof req.query.sort === "string" ? req.query.sort : "stars";
    const sort = ALLOWED_GH_SORTS.has(rawSort) ? rawSort : "stars";
    const rawOrder = typeof req.query.order === "string" ? req.query.order : "desc";
    const order = ALLOWED_GH_ORDERS.has(rawOrder) ? rawOrder : "desc";
    const rawPerPage = Number(req.query.per_page);
    const perPage = Number.isFinite(rawPerPage) && rawPerPage >= 1 ? Math.min(20, Math.round(rawPerPage)) : 10;
    const resolved = resolveServerGitHubToken(req);
    const headers = {
      Accept: "application/vnd.github+json",
      "User-Agent": "oss-radar-app"
    };
    if (resolved.token) {
      headers.Authorization = `Bearer ${resolved.token}`;
    }
    const params = new URLSearchParams({
      q: rawQ,
      sort,
      order,
      per_page: String(perPage)
    });
    try {
      const ghRes = await fetch(`https://api.github.com/search/repositories?${params.toString()}`, {
        headers
      });
      if (!ghRes.ok) {
        const status = ghRes.status === 401 ? 401 : ghRes.status === 403 ? 429 : 502;
        if (status === 429) metrics.rateLimitBlocks.inc({});
        res.status(status).json({
          error: ghRes.status === 401 ? "GitHub token was rejected. Update your token in GitHub Config." : ghRes.status === 403 ? "GitHub API rate limit reached. Add a GitHub token in GitHub Config for 5,000 req/hr." : `GitHub search failed with status ${ghRes.status}.`,
          authSource: resolved.source
        });
        return;
      }
      const payload = await ghRes.json();
      res.json({
        items: Array.isArray(payload.items) ? payload.items : [],
        total_count: typeof payload.total_count === "number" ? payload.total_count : 0,
        authSource: resolved.source
      });
    } catch {
      res.status(503).json({
        error: "Unable to reach GitHub API from this environment.",
        authSource: resolved.source
      });
    }
  });
  app.get("/api/platforms/search", async (req, res) => {
    const rawPlatform = typeof req.query.platform === "string" ? req.query.platform.trim().toLowerCase() : "github";
    if (!isValidPlatform(rawPlatform)) {
      res.status(400).json({
        error: 'Invalid "platform". Expected one of: github, gitlab, bitbucket, codeberg.'
      });
      return;
    }
    const rawQ = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!rawQ || rawQ.length > 200) {
      res.status(400).json({ error: 'Query parameter "q" must be between 1 and 200 characters.' });
      return;
    }
    const rawPerPage = Number(req.query.per_page);
    const perPage = Number.isFinite(rawPerPage) && rawPerPage >= 1 ? Math.min(20, Math.round(rawPerPage)) : 10;
    try {
      if (rawPlatform === "github") {
        const resolved = resolveServerGitHubToken(req);
        const headers = {
          Accept: "application/vnd.github+json",
          "User-Agent": "oss-radar-app"
        };
        if (resolved.token) {
          headers.Authorization = `Bearer ${resolved.token}`;
        }
        const params = new URLSearchParams({
          q: rawQ,
          sort: "stars",
          order: "desc",
          per_page: String(perPage)
        });
        const ghRes = await fetch(`https://api.github.com/search/repositories?${params.toString()}`, {
          headers
        });
        if (!ghRes.ok) {
          const status = ghRes.status === 401 ? 401 : ghRes.status === 403 ? 429 : 502;
          res.status(status).json({
            error: ghRes.status === 403 ? "GitHub API rate limit reached. Add a GitHub token in GitHub Config for 5,000 req/hr." : `GitHub search failed with status ${ghRes.status}.`,
            platform: rawPlatform
          });
          return;
        }
        const payload2 = await ghRes.json();
        const items2 = Array.isArray(payload2.items) ? payload2.items : [];
        res.json({
          platform: rawPlatform,
          repos: items2.map((item) => mapGitHubApiRepo(item)),
          authSource: resolved.source
        });
        return;
      }
      if (rawPlatform === "gitlab") {
        const envGitLabToken = process.env.GITLAB_TOKEN?.trim() ?? "";
        const headers = {
          Accept: "application/json",
          "User-Agent": "oss-radar-app"
        };
        if (envGitLabToken && GITHUB_TOKEN_REGEX.test(envGitLabToken)) {
          headers["PRIVATE-TOKEN"] = envGitLabToken;
        }
        const params = new URLSearchParams({
          search: rawQ,
          order_by: "star_count",
          sort: "desc",
          per_page: String(perPage),
          visibility: "public"
        });
        const glRes = await fetch(`https://gitlab.com/api/v4/projects?${params.toString()}`, {
          headers
        });
        if (!glRes.ok) {
          if (glRes.status === 429) metrics.rateLimitBlocks.inc({});
          res.status(glRes.status === 429 ? 429 : 502).json({
            error: `GitLab public search failed with status ${glRes.status}.`,
            platform: rawPlatform
          });
          return;
        }
        const payload2 = await glRes.json();
        const items2 = Array.isArray(payload2) ? payload2 : [];
        res.json({
          platform: rawPlatform,
          repos: items2.map((item) => mapGitLabProjectToRepo(item))
        });
        return;
      }
      if (rawPlatform === "bitbucket") {
        const safeTerm = rawQ.replace(/["\\]/g, "").slice(0, 80);
        const bbQuery = `name ~ "${safeTerm}"`;
        const params = new URLSearchParams({
          q: bbQuery,
          pagelen: String(perPage),
          sort: "-updated_on"
        });
        const bbRes = await fetch(`https://api.bitbucket.org/2.0/repositories?${params.toString()}`, {
          headers: {
            Accept: "application/json",
            "User-Agent": "oss-radar-app"
          }
        });
        if (!bbRes.ok) {
          if (bbRes.status === 429) metrics.rateLimitBlocks.inc({});
          res.status(bbRes.status === 429 ? 429 : 502).json({
            error: `Bitbucket public search failed with status ${bbRes.status}.`,
            platform: rawPlatform
          });
          return;
        }
        const payload2 = await bbRes.json();
        const items2 = Array.isArray(payload2.values) ? payload2.values : [];
        res.json({
          platform: rawPlatform,
          repos: items2.map((item) => mapBitbucketRepoToRepo(item))
        });
        return;
      }
      const cbParams = new URLSearchParams({
        q: rawQ,
        sort: "stars",
        order: "desc",
        limit: String(perPage)
      });
      const cbRes = await fetch(`https://codeberg.org/api/v1/repos/search?${cbParams.toString()}`, {
        headers: {
          Accept: "application/json",
          "User-Agent": "oss-radar-app"
        }
      });
      if (!cbRes.ok) {
        if (cbRes.status === 429) metrics.rateLimitBlocks.inc({});
        res.status(cbRes.status === 429 ? 429 : 502).json({
          error: `Codeberg public search failed with status ${cbRes.status}.`,
          platform: rawPlatform
        });
        return;
      }
      const payload = await cbRes.json();
      const items = Array.isArray(payload.data) ? payload.data : [];
      res.json({
        platform: rawPlatform,
        repos: items.map((item) => mapCodebergRepoToRepo(item))
      });
    } catch {
      res.status(503).json({
        error: `Unable to reach ${rawPlatform} API from this environment.`,
        platform: rawPlatform
      });
    }
  });
  app.get("/api/webhooks/status", (_req, res) => {
    const rawSlack = process.env.SLACK_WEBHOOK_URL?.trim() ?? "";
    const rawTeams = process.env.TEAMS_WEBHOOK_URL?.trim() ?? "";
    const slackEnvConfigured = Boolean(rawSlack) && validateWebhookUrl(rawSlack, "slack").valid;
    const teamsEnvConfigured = Boolean(rawTeams) && validateWebhookUrl(rawTeams, "teams").valid;
    res.json({
      slackEnvConfigured,
      teamsEnvConfigured
    });
  });
  app.post("/api/webhooks/dispatch", async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== "object") {
      res.status(400).json({ ok: false, error: "Invalid JSON request payload." });
      return;
    }
    const rawProvider = body.provider;
    if (rawProvider !== "slack" && rawProvider !== "teams") {
      res.status(400).json({ ok: false, error: 'Invalid "provider". Expected "slack" or "teams".' });
      return;
    }
    const provider = rawProvider;
    const trigger = body.trigger === "sync-discovery" ? "sync-discovery" : "test";
    const organizationName = typeof body.organizationName === "string" && body.organizationName.trim() ? body.organizationName.trim().slice(0, 120) : "Engineering Organization";
    const channelLabel = typeof body.channelLabel === "string" && body.channelLabel.trim() ? body.channelLabel.trim().slice(0, 80) : provider === "slack" ? "#oss-alerts" : "Engineering Channel";
    const includeRiskScores = body.includeRiskScores !== false;
    const useServerSecret = Boolean(body.useServerSecret);
    const dryRun = Boolean(body.dryRun);
    const rawRepos = Array.isArray(body.repositories) ? body.repositories : [];
    const safeRepos = [];
    const clampInt = (val, min, max, fallback) => {
      const n = Number(val);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(min, Math.min(max, Math.round(n)));
    };
    for (const item of rawRepos.slice(0, 10)) {
      if (!item || typeof item !== "object") continue;
      const r = item;
      const fullName = typeof r.fullName === "string" && r.fullName.trim() ? r.fullName.trim().slice(0, 140) : "";
      if (!fullName) continue;
      const complianceStatus = r.complianceStatus === "adopt" || r.complianceStatus === "review" || r.complianceStatus === "restricted" ? r.complianceStatus : "adopt";
      safeRepos.push({
        id: typeof r.id === "string" && r.id.trim() ? r.id.trim().slice(0, 140) : fullName,
        fullName,
        url: sanitizeHttpsUrl(typeof r.url === "string" ? r.url : "", "https://github.com"),
        platformLabel: typeof r.platformLabel === "string" && r.platformLabel.trim() ? r.platformLabel.trim().slice(0, 32) : "GitHub",
        language: typeof r.language === "string" && r.language.trim() ? r.language.trim().slice(0, 40) : "Unknown",
        licenseSpdx: typeof r.licenseSpdx === "string" && r.licenseSpdx.trim() ? r.licenseSpdx.trim().slice(0, 48) : "NOASSERTION",
        complianceStatus,
        stars: clampInt(r.stars, 0, 5e6, 0),
        weeklyCommits: clampInt(r.weeklyCommits, 0, 1e5, 0),
        busFactor: clampInt(r.busFactor, 1, 50, 2),
        maintainerRiskScore: clampInt(r.maintainerRiskScore, 0, 100, 35),
        bdflName: typeof r.bdflName === "string" && r.bdflName.trim() ? r.bdflName.trim().slice(0, 80) : null
      });
    }
    if (safeRepos.length === 0) {
      res.status(400).json({
        ok: false,
        error: "At least one valid repository entry is required to dispatch a webhook alert."
      });
      return;
    }
    const payload = provider === "slack" ? buildSlackAlertPayload({
      organizationName,
      channelLabel,
      trigger,
      repositories: safeRepos,
      includeRiskScores
    }) : buildTeamsAlertPayload({
      organizationName,
      channelLabel,
      trigger,
      repositories: safeRepos,
      includeRiskScores
    });
    if (dryRun) {
      metrics.webhookDeliveries.inc({ provider, status: "simulated" });
      res.json({
        ok: true,
        status: "simulated",
        provider,
        matchedCount: safeRepos.length,
        payload
      });
      return;
    }
    const targetUrl = useServerSecret ? (provider === "slack" ? process.env.SLACK_WEBHOOK_URL?.trim() : process.env.TEAMS_WEBHOOK_URL?.trim()) ?? "" : typeof body.webhookUrl === "string" ? body.webhookUrl.trim() : "";
    if (!targetUrl) {
      res.status(400).json({
        ok: false,
        error: useServerSecret ? `Server secret ${provider === "slack" ? "SLACK_WEBHOOK_URL" : "TEAMS_WEBHOOK_URL"} is not configured in Settings > Secrets.` : "A valid HTTPS webhook URL is required for live dispatch."
      });
      return;
    }
    const validation = validateWebhookUrl(targetUrl, provider);
    if (!validation.valid || !validation.normalizedUrl) {
      res.status(400).json({
        ok: false,
        error: validation.error || "Webhook URL is not permitted."
      });
      return;
    }
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8e3);
    try {
      const upstreamRes = await fetch(validation.normalizedUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "oss-radar-webhook-dispatcher"
        },
        body: JSON.stringify(payload),
        redirect: "manual",
        signal: controller.signal
      });
      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        metrics.webhookDeliveries.inc({ provider, status: "failed" });
        res.status(502).json({
          ok: false,
          status: "failed",
          provider,
          error: "Webhook endpoint attempted a redirect, which is blocked for security."
        });
        return;
      }
      if (!upstreamRes.ok) {
        metrics.webhookDeliveries.inc({ provider, status: "failed" });
        res.status(502).json({
          ok: false,
          status: "failed",
          provider,
          httpStatus: upstreamRes.status,
          error: `${provider === "slack" ? "Slack" : "Microsoft Teams"} rejected the webhook request with HTTP ${upstreamRes.status}.`
        });
        return;
      }
      metrics.webhookDeliveries.inc({ provider, status: "delivered" });
      res.json({
        ok: true,
        status: "delivered",
        provider,
        httpStatus: upstreamRes.status,
        matchedCount: safeRepos.length
      });
    } catch (err) {
      metrics.webhookDeliveries.inc({ provider, status: "failed" });
      const isTimeout = err instanceof Error && err.name === "AbortError";
      res.status(isTimeout ? 504 : 503).json({
        ok: false,
        status: "failed",
        provider,
        error: isTimeout ? "Webhook dispatch timed out after 8 seconds." : `Unable to reach ${provider === "slack" ? "Slack" : "Microsoft Teams"} webhook endpoint from this environment.`
      });
    } finally {
      clearTimeout(timeoutId);
    }
  });
  app.get("/api/security/advisories", async (req, res) => {
    const rawRepo = typeof req.query.repo === "string" ? req.query.repo.trim() : "";
    if (!isValidRepoFullName(rawRepo)) {
      res.status(400).json({
        error: 'Invalid "repo" query parameter. Expected strict "owner/name" format.'
      });
      return;
    }
    const rawPlatform = typeof req.query.platform === "string" ? req.query.platform.trim().toLowerCase() : "github";
    const platform = isValidPlatform(rawPlatform) ? rawPlatform : "github";
    const rawLanguage = typeof req.query.language === "string" ? req.query.language.trim().slice(0, 40) : "";
    const [owner, repoName] = rawRepo.split("/");
    const resolvedToken = resolveServerGitHubToken(req);
    const fetchWithTimeout = async (url, init) => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7e3);
      try {
        return await fetch(url, { ...init, redirect: "manual", signal: controller.signal });
      } finally {
        clearTimeout(timeoutId);
      }
    };
    const sourcesQueried = [];
    const collected = [];
    let anyLiveSuccess = false;
    const warnings = [];
    const tasks = [];
    if (platform === "github") {
      tasks.push(
        (async () => {
          const headers = {
            Accept: "application/vnd.github+json",
            "User-Agent": "oss-radar-app"
          };
          if (resolvedToken.token) {
            headers.Authorization = `Bearer ${resolvedToken.token}`;
          }
          const ghUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
            repoName
          )}/security-advisories?per_page=15`;
          try {
            const ghRes = await fetchWithTimeout(ghUrl, { method: "GET", headers });
            if (ghRes.ok) {
              const payload = await ghRes.json();
              collected.push(...normalizeGitHubAdvisories(payload, rawRepo));
              sourcesQueried.push("GitHub Advisory DB");
              anyLiveSuccess = true;
            } else if (ghRes.status === 404) {
              sourcesQueried.push("GitHub Advisory DB");
              anyLiveSuccess = true;
            } else if (ghRes.status === 403 || ghRes.status === 429) {
              warnings.push("GitHub Advisory API rate-limited");
            }
          } catch {
            warnings.push("GitHub Advisory API unreachable");
          }
        })()
      );
    }
    const osvTarget = resolvePackageTargetForOsv(rawRepo, rawLanguage);
    if (osvTarget) {
      tasks.push(
        (async () => {
          try {
            const osvRes = await fetchWithTimeout("https://api.osv.dev/v1/query", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "User-Agent": "oss-radar-app"
              },
              body: JSON.stringify({
                package: {
                  ecosystem: osvTarget.ecosystem,
                  name: osvTarget.name
                }
              })
            });
            if (osvRes.ok) {
              const payload = await osvRes.json();
              collected.push(...normalizeOsvAdvisories(payload, osvTarget.name));
              sourcesQueried.push(`OSV.dev (${osvTarget.ecosystem})`);
              anyLiveSuccess = true;
            } else {
              warnings.push(`OSV.dev responded with HTTP ${osvRes.status}`);
            }
          } catch {
            warnings.push("OSV.dev API unreachable");
          }
        })()
      );
    }
    await Promise.all(tasks);
    if (anyLiveSuccess) {
      const advisories = dedupeAndSortAdvisories(collected).slice(0, 15);
      for (const source of sourcesQueried) {
        metrics.advisoryRequests.inc({ source, status: "ok" });
      }
      res.json({
        repoFullName: rawRepo,
        platform,
        scannedAt: (/* @__PURE__ */ new Date()).toISOString(),
        live: true,
        sourcesQueried,
        sourceLabel: sourcesQueried.length > 0 ? `Live \xB7 ${sourcesQueried.join(" + ")}` : "Live Advisory Scan",
        warning: warnings.length > 0 ? warnings.join("; ") : void 0,
        advisories
      });
      return;
    }
    const baseline = getBaselineSecurityAdvisories(rawRepo);
    metrics.advisoryRequests.inc({ source: "baseline", status: "baseline" });
    res.json({
      repoFullName: rawRepo,
      platform,
      scannedAt: (/* @__PURE__ */ new Date()).toISOString(),
      live: false,
      sourcesQueried: ["Baseline Advisory Feed"],
      sourceLabel: "Cached Baseline Feed",
      warning: warnings.length > 0 ? `${warnings.join("; ")}. Showing baseline vulnerability intelligence.` : "Live advisory feeds unavailable. Showing baseline vulnerability intelligence.",
      advisories: baseline
    });
  });
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false
      },
      appType: "spa"
    });
    const noopViteClient = [
      "const sheetsMap = new Map();",
      "export function updateStyle(id, content) {",
      "  let style = sheetsMap.get(id);",
      "  if (!style) {",
      '    style = document.createElement("style");',
      '    style.setAttribute("type", "text/css");',
      '    style.setAttribute("data-vite-dev-id", id);',
      "    style.textContent = content;",
      "    document.head.appendChild(style);",
      "    sheetsMap.set(id, style);",
      "  } else {",
      "    style.textContent = content;",
      "  }",
      "}",
      "export function removeStyle(id) {",
      "  const style = sheetsMap.get(id);",
      "  if (style) {",
      "    style.remove();",
      "    sheetsMap.delete(id);",
      "  }",
      "}",
      "export function createHotContext() {",
      "  return {",
      "    data: {},",
      "    accept() {},",
      "    acceptExports() {},",
      "    dispose() {},",
      "    prune() {},",
      "    invalidate() {},",
      "    on() {},",
      "    off() {},",
      "    send() {},",
      "  };",
      "}",
      "export function injectQuery(url) { return url; }",
      "export class ErrorOverlay {}"
    ].join("\n");
    app.get("/@vite/client", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.type("application/javascript").send(noopViteClient);
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      const indexHtml = path.join(distDir, "index.html");
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Build output not found.");
      }
    });
  }
  return app;
}
async function startServer() {
  const app = await createApp();
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`OSS Radar server running on http://0.0.0.0:${PORT}`);
  });
}
if (import.meta.main) {
  void startServer();
}
export {
  ADMIN_TOKEN_ENV_NAMES,
  MUTATING_ADMIN_PATHS,
  SOVEREIGN_AI_GATEWAY_DEFAULT_URL,
  SOVEREIGN_AUDIT_DEFAULT_MODEL,
  adminAuditLog,
  adminAuthKind,
  adminBearerToken,
  adminGuard,
  clientIp,
  createApp,
  createAuditClient,
  generateAuditWithRetry,
  isLoopbackIp,
  isMutatingAdminPath,
  rateLimitCheck
};
