/**
 * Evidence-to-Role auto-fill decisions + pair validation.
 * Run: npx tsx scripts/test-career-evolution-alignment-auto.ts
 */
import assert from "node:assert/strict"
import {
  collectCvEvidenceLines,
  decideAlignmentAutoFill,
  emptyCareerEvolutionConfig,
  isAlignmentContentEmpty,
  validateAlignmentPairs,
  vacancyKeyFor,
} from "../lib/career-evolution"

let passed = 0
const test = (name: string, fn: () => void) => { fn(); passed += 1; console.log(`✓ ${name}`) }

const CV = `EXPERIENCE
# Senior UX Specialist
## Bundesdruckerei
### 2019 - present
- Aufbau einer Research-Praxis gemeinsam mit Fachbereichen und IT
- Abbruchrate im Online-Antrag um 18 % gesenkt
`
const JD = "Sie verantworten Nutzerforschung und entwickeln Rechercheangebote mit der IT weiter."
const vacancy = { jobDescription: JD, targetRole: "SBB — UX", targetCompany: "SBB" }
const evidence = collectCvEvidenceLines(CV)

test("collects verified achievements with their role", () => {
  assert.equal(evidence.length, 2)
  assert.match(evidence[0]!.role, /Senior UX Specialist @ Bundesdruckerei/)
})

test("header-only Evidence-to-Role counts as empty; typed lines do not", () => {
  assert.ok(isAlignmentContentEmpty({ alignmentSourceText: "ALIGNMENT: Evidence-to-Role\n\n", alignments: [] }))
  assert.ok(isAlignmentContentEmpty({ alignmentSourceText: "", alignments: [] }))
  assert.ok(!isAlignmentContentEmpty({ alignmentSourceText: "ALIGNMENT: Evidence-to-Role\n- a | b\n", alignments: [] }))
  assert.ok(!isAlignmentContentEmpty({ alignmentSourceText: "ALIGNMENT: Evidence-to-Role\nhalf typed", alignments: [] }))
})

test("auto-fill runs for empty / header-only CVs with vacancy + evidence", () => {
  const d = decideAlignmentAutoFill(emptyCareerEvolutionConfig({ alignmentSourceText: "ALIGNMENT: Evidence-to-Role\n\n" }), vacancy, evidence.length)
  assert.deepEqual(d, { run: true, vacancyKey: vacancyKeyFor(vacancy) })
})

test("never over manual pairs, intentional clears, or without vacancy / evidence", () => {
  assert.equal((decideAlignmentAutoFill(emptyCareerEvolutionConfig({ alignmentSourceText: "ALIGNMENT: X\n- mine | theirs\n" }), vacancy, 2) as { reason: string }).reason, "has_content")
  assert.equal((decideAlignmentAutoFill(emptyCareerEvolutionConfig({ alignmentUserCleared: true }), vacancy, 2) as { reason: string }).reason, "user_cleared")
  assert.equal((decideAlignmentAutoFill(emptyCareerEvolutionConfig({}), { jobDescription: "" }, 2) as { reason: string }).reason, "no_vacancy")
  assert.equal((decideAlignmentAutoFill(emptyCareerEvolutionConfig({}), vacancy, 0) as { reason: string }).reason, "no_evidence")
})

test("once per vacancy: done / failed / empty do not regenerate on rerender or refresh", () => {
  const key = vacancyKeyFor(vacancy)
  for (const status of ["done", "failed", "empty"] as const) {
    const d = decideAlignmentAutoFill(emptyCareerEvolutionConfig({ alignmentAuto: { vacancyKey: key, status } }), vacancy, 2)
    assert.equal(d.run, false, status)
  }
  // interrupted run resumes
  assert.equal(decideAlignmentAutoFill(emptyCareerEvolutionConfig({ alignmentAuto: { vacancyKey: key, status: "running" } }), vacancy, 2).run, true)
})

test("unedited auto pairs are replaced for a new vacancy; edited ones are kept", () => {
  const text = "ALIGNMENT: Evidence-to-Role\n- x | y\n"
  const old = { vacancyKey: "old", status: "done" as const, generatedText: text }
  assert.equal(decideAlignmentAutoFill(emptyCareerEvolutionConfig({ alignmentSourceText: text, alignmentAuto: old }), vacancy, 2).run, true)
  assert.equal(decideAlignmentAutoFill(emptyCareerEvolutionConfig({ alignmentSourceText: `${text}- mine | edit\n`, alignmentAuto: old }), vacancy, 2).run, false)
})

test("pairs must be backed by a CV line and the vacancy text", () => {
  const out = validateAlignmentPairs(
    [
      { evidence: "Research-Praxis mit Fachbereichen und IT aufgebaut", requirement: "Nutzerforschung verantworten" },
      { evidence: "Abbruchrate um 30 % gesenkt", requirement: "Nutzerforschung verantworten" }, // invented number
      { evidence: "Budget von 2 Mio. verwaltet", requirement: "Rechercheangebote weiterentwickeln" }, // not in CV
      { evidence: "Abbruchrate im Online-Antrag um 18 % gesenkt", requirement: "Finanzplanung leiten" }, // not in JD
    ],
    evidence,
    JD,
  )
  assert.equal(out.length, 1)
  assert.equal(out[0]!.evidenceLabel, "Research-Praxis mit Fachbereichen und IT aufgebaut")
})

console.log(`\n${passed} passed`)
