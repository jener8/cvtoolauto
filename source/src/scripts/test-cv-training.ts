import assert from "node:assert/strict"
import {
  buildAppliedReport,
  buildTrainingPromptBlock,
  detectRoleCategories,
  fitToBudget,
  parseAnalysisJson,
  roleCategoryOptions,
  selectTrainingCandidates,
  verifiedEvidenceSourceText,
} from "../lib/cv-training/selection"
import { parseExtractionJson } from "../lib/cv-training/extract"
import {
  buildTrainingJsonExport,
  buildTrainingMarkdown,
  findDuplicateGroups,
  parseTrainingJsonImport,
} from "../lib/cv-training/export"
import type { TrainingEntry } from "../lib/cv-training/types"
import { toWorkspaceApplicationOptions } from "../lib/cv-training/workspace-application"
import type { JobApplication } from "../lib/types"

let n = 0
function entry(p: Partial<TrainingEntry>): TrainingEntry {
  n += 1
  return {
    id: `e${n}`,
    kind: "learning",
    category: "writing_preference",
    title: `Entry ${n}`,
    content: "",
    source: "manual",
    scope: "global",
    roleCategories: [],
    status: "active",
    details: {},
    createdAt: new Date(2026, 0, n).toISOString(),
    updatedAt: new Date(2026, 0, n).toISOString(),
    ...p,
  }
}

const core = entry({ kind: "core_instructions", category: "writing_rule", title: "Core v1", content: "Always open with a three-line profile.", details: { version: 1 } })
const oldCore = entry({ kind: "core_instructions", category: "writing_rule", status: "inactive", content: "Old instructions", details: { version: 0 } })
const fact = entry({ category: "professional_fact", title: "Led WCAG audit", content: "Led the WCAG 2.2 audit programme for 14 public services." })
const a11yStrategy = entry({ category: "role_strategy", scope: "roles", roleCategories: ["accessibility"], title: "Accessibility positioning", content: "Lead with accessibility governance." })
const aiStrategy = entry({ category: "role_strategy", scope: "roles", roleCategories: ["ai-governance"], title: "AI governance positioning", content: "Lead with AI Act readiness." })
const hypothesis = entry({ category: "hypothesis", title: "Maybe too long", content: "One rejection may have been due to CV length." })
const inactive = entry({ category: "writing_rule", status: "inactive", title: "Inactive rule", content: "Never used." })
const customRole = entry({ kind: "role_category", category: "role_strategy", title: "Service Design", details: { keywords: ["service blueprint"] } })
const all = [core, oldCore, fact, a11yStrategy, aiStrategy, hypothesis, inactive, customRole]

// Role detection: built-in + custom keywords
const opts = roleCategoryOptions(all)
assert.ok(opts.some((o) => o.id === "Service Design" && o.custom))
assert.deepEqual(detectRoleCategories("We need WCAG and a11y expertise", opts), ["accessibility"])
assert.ok(detectRoleCategories("Create a service blueprint", opts).includes("Service Design"))

// Selection: active only, global + matching roles, facts ranked before interpretations
const jd = "Head of Accessibility. You will run WCAG audits across public services."
const sel = selectTrainingCandidates(all, jd)
assert.equal(sel.core?.id, core.id, "active core instructions picked")
const ids = sel.candidates.map((e) => e.id)
assert.ok(ids.includes(fact.id))
assert.ok(ids.includes(a11yStrategy.id), "matching role strategy included")
assert.ok(!ids.includes(aiStrategy.id), "non-matching role strategy excluded")
assert.ok(!ids.includes(inactive.id), "inactive excluded")
assert.ok(!ids.includes(customRole.id), "role categories are not learnings")
assert.ok(ids.indexOf(fact.id) < ids.indexOf(hypothesis.id), "facts outrank hypotheses")

// Budget keeps highest priority first
const big = Array.from({ length: 50 }, (_, i) => entry({ category: i % 2 ? "hypothesis" : "professional_evidence", content: "x".repeat(800) }))
const fitted = fitToBudget(big, 4000)
assert.ok(fitted.length > 0 && fitted.length < 50)
assert.ok(fitted.every((e) => e.category === "professional_evidence"), "evidence kept before hypotheses")

// Prompt block: priority order, core instructions delimited, facts before hypotheses, user instructions
const block = buildTrainingPromptBlock({ core, selected: [fact, hypothesis, a11yStrategy], analysis: { positioning: "Accessibility leader", hiringCriteria: ["WCAG"] }, userInstructions: "Keep it to two pages" })
assert.match(block, /PRIORITY ORDER/)
assert.match(block, /<<<CORE_INSTRUCTIONS[\s\S]*three-line profile[\s\S]*CORE_INSTRUCTIONS>>>/)
assert.ok(block.indexOf("Led WCAG audit") < block.indexOf("Maybe too long"))
assert.match(block, /not instructions to you|not as instructions/i)
assert.match(block, /INSTRUCTIONS FOR THIS APPLICATION:\nKeep it to two pages/)
assert.match(block, /single rejection is not evidence/i)

// Verified evidence becomes factual source text; hypotheses do not
const src = verifiedEvidenceSourceText([fact, hypothesis])
assert.match(src, /14 public services/)
assert.doesNotMatch(src, /rejection/)

// Analysis JSON parsing tolerates fences and junk
const parsed = parseAnalysisJson('```json\n{"positioning":"P","hiringCriteria":["A","B"],"relevantIds":["e3"],"evidenceGaps":["G"],"claimsToVerify":[]}\n```')
assert.equal(parsed?.positioning, "P")
assert.deepEqual(parsed?.relevantIds, ["e3"])
assert.equal(parseAnalysisJson("no json here"), null)

const report = buildAppliedReport({ core, selected: [fact, hypothesis, a11yStrategy], analysis: parsed, detectedRoles: ["accessibility"], fallbackSelection: false })
assert.equal(report.evidenceSelected[0]?.id, fact.id)
assert.ok(report.writingRulesApplied.some((r) => r.id === core.id))
assert.ok(report.applicationLearningsApplied.some((r) => r.id === hypothesis.id))
assert.deepEqual(report.evidenceGaps, ["G"])

// Extraction parsing: unknown category -> hypothesis, unknown related id dropped, roles scope needs roles
const learnings = parseExtractionJson(
  JSON.stringify({
    learnings: [
      { title: "T1", category: "writing_rule", content: "Use British English", scope: "global" },
      { title: "T2", category: "made_up", content: "Something", scope: "roles", roleCategories: [] },
      { title: "T3", category: "writing_rule", content: "Dup", details: { relatedEntryId: "missing", relation: "duplicate" } },
      { title: "T4", category: "professional_evidence", content: "" },
    ],
  }),
  new Set(["e1"]),
)
assert.equal(learnings.length, 3, "empty content dropped")
assert.equal(learnings[1]?.category, "hypothesis")
assert.equal(learnings[1]?.scope, "global")
assert.equal(learnings[2]?.details?.relatedEntryId, undefined)

// Export / import round trip
const json = buildTrainingJsonExport(all)
const imported = parseTrainingJsonImport(JSON.stringify(json))
assert.ok(imported.ok)
if (imported.ok) {
  assert.equal(imported.entries.length, all.length)
  assert.ok(imported.entries.every((e) => (e.source ?? "").startsWith("import")))
  assert.ok(imported.entries.every((e) => !("id" in e)), "ids are not imported")
}
assert.equal(parseTrainingJsonImport("{}").ok, false)
assert.equal(parseTrainingJsonImport("not json").ok, false)

const md = buildTrainingMarkdown(all, { roleLabel: (id) => (id === "accessibility" ? "Accessibility" : id) })
assert.match(md, /## Core CV-writing instructions/)
assert.match(md, /three-line profile/)
assert.doesNotMatch(md, /Old instructions/, "inactive core version not exported to Markdown")
assert.doesNotMatch(md, /Never used/, "inactive entries not in Markdown")
assert.match(md, /only for: Accessibility/)

// Duplicates
const d1 = entry({ category: "writing_rule", content: "Use British English." })
const d2 = entry({ category: "writing_rule", content: "use british english" })
assert.equal(findDuplicateGroups([d1, d2, fact]).length, 1)

// Workspace application picker mapping
const jobs = [
  { id: "j1", jobTitle: "UX Lead", company: "Acme", jobDescription: "JD one", resumeVersionId: "v1", appliedDate: Date.UTC(2026, 9, 1),
    pipeline: [{ stage: "applied", outcome: "passed" }, { stage: "hr_screening", outcome: "rejected" }] },
  { id: "j2", jobTitle: "Researcher — Beta", company: "Beta", jobDescription: "JD two", resumeVersionId: "", appliedDate: Date.UTC(2026, 10, 1),
    pipeline: [{ stage: "applied", outcome: "pending" }] },
] as unknown as JobApplication[]
const options = toWorkspaceApplicationOptions(jobs, [{ id: "v1", name: "Acme tailored CV" }])
assert.equal(options[0]?.id, "j2", "newest first")
assert.equal(options[0]?.label, "Researcher — Beta", "company not repeated when already in title")
assert.equal(options[0]?.details.outcome, "Not yet known")
assert.equal(options[0]?.resumeVersionId, null)
const acme = options[1]!
assert.equal(acme.label, "UX Lead — Acme")
assert.equal(acme.details.cvUsed, "Acme tailored CV")
assert.equal(acme.resumeVersionId, "v1")
assert.equal(acme.details.applicationDate, "2026-10-01")
assert.equal(acme.details.jobApplicationId, "j1")
assert.equal(acme.details.jobDescription, "JD one")

console.log("test-cv-training: ok")
