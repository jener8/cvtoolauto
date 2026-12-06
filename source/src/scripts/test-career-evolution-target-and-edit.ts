/**
 * Career Evolution: target node (advertised role) + Graph-text edit regression.
 * Run: npx tsx scripts/test-career-evolution-target-and-edit.ts
 */
import assert from "node:assert/strict"
import {
  buildCareerEvolutionSuggestion,
  emptyCareerEvolutionConfig,
  extractAdvertisedJobTitle,
  isEvidenceNoteGrounded,
  stabilizeParsedMilestoneIds,
  timelineStagesForTarget,
  mergeMilestoneDisplayLabels,
  parseCareerEvolutionText,
  renderCareerEvolutionSvgHtml,
  serializeCareerEvolutionText,
  syncCareerEvolutionTarget,
  type CareerEvolutionConfig,
} from "../lib/career-evolution"

let passed = 0
function test(name: string, fn: () => void) {
  fn()
  passed += 1
  console.log(`✓ ${name}`)
}

// ── Graph text edits must reach the graph ────────────────────────────────────
test("editing a stage in Graph text replaces its stale auto short label", () => {
  const base: CareerEvolutionConfig = emptyCareerEvolutionConfig({
    visible: true,
    tracks: [{ id: "track-employment", label: "Professional Experience" }],
    milestones: [
      { id: "m1", label: "UX research practice", displayLabel: "UX research", start: "2018-01", end: "2021-12", trackId: "track-employment", approved: true },
      // Legacy auto label with no recorded origin
      { id: "m2", label: "Design leadership", displayLabel: "Design lead", start: "2022-01", end: "present", trackId: "track-employment", approved: true },
    ],
  })
  const text = serializeCareerEvolutionText(base).replace("Design leadership", "Accessibility programme lead")
  const parsed = parseCareerEvolutionText(text, base)
  assert.equal(parsed.errors.length, 0, parsed.errors.join("; "))
  const merged = mergeMilestoneDisplayLabels(parsed.config.milestones, base.milestones)
  const edited = merged.find((m) => m.label === "Accessibility programme lead")
  assert.ok(edited, "edited milestone present")
  assert.equal(edited!.displayLabel, undefined, "stale short label dropped")
  const untouched = merged.find((m) => m.label === "UX research practice")
  assert.equal(untouched?.displayLabel, "UX research", "unchanged stage keeps its short label")
  const svg = renderCareerEvolutionSvgHtml({ ...base, milestones: merged }, { accentColor: "#0f7b6c" })
  assert.ok(svg.includes("Accessibility"), "graph shows the new text")
  assert.ok(!svg.includes(">Design lead<"), "graph no longer shows the old label")
})

test("hand-written short labels survive Graph-text edits", () => {
  const prev = [{ id: "m1", label: "Old", displayLabel: "Mine", displayLabelOrigin: "user" as const, approved: true }]
  const merged = mergeMilestoneDisplayLabels([{ id: "m1", label: "New", approved: true }], prev)
  assert.equal(merged[0]!.displayLabel, "Mine")
})

// ── Target node ─────────────────────────────────────────────────────────────
const CV = `# Alex Example

EXPERIENCE
# Senior User Experience Specialist
## Bundesdruckerei-Gruppe
### 2019 - Present
- Led UX for digital identity services across product teams
- Built a research practice with stakeholders and IT

# UX Designer
## Agentur Nord
### 2015 - 2019
- Designed search and discovery interfaces for publishers
`

const JD_A = `Staatsbibliothek zu Berlin
Wir suchen eine:n Sachgebietsleiter:in (w/d/m) für User-Experience-Design
Ihre Aufgaben: Rechercheangebote mit Bibliotheksfachleuten und IT weiterentwickeln.`

const JD_B = `Senior Product Designer (m/f/d) – Search
Acme Analytics GmbH, Berlin
You will shape the search experience for enterprise customers.`

test("advertised title is copied verbatim from the vacancy", () => {
  assert.equal(
    extractAdvertisedJobTitle({ jobDescription: JD_A }),
    "Sachgebietsleiter:in (w/d/m) für User-Experience-Design",
  )
  assert.equal(
    extractAdvertisedJobTitle({ jobDescription: JD_B }),
    "Senior Product Designer (m/f/d) – Search",
  )
  assert.equal(
    extractAdvertisedJobTitle({ targetRole: "Acme — Head of UX", targetCompany: "Acme" }),
    "Head of UX",
  )
})

function suggestFor(jd: string, company: string) {
  return buildCareerEvolutionSuggestion({
    resumeText: CV,
    jobDescription: jd,
    targetRole: `${company} — role`,
    targetCompany: company,
    language: "de",
  }).config
}

test("suggestion adds an undated target node connected to the latest role", () => {
  const cfg = suggestFor(JD_A, "Staatsbibliothek zu Berlin")
  assert.ok(cfg.target, "target exists")
  assert.equal(cfg.target!.title, "Sachgebietsleiter:in (w/d/m) für User-Experience-Design")
  assert.equal(cfg.target!.employer, "Staatsbibliothek zu Berlin")
  const from = cfg.milestones.find((m) => m.id === cfg.target!.fromMilestoneId)
  assert.ok(from && /present/i.test(from.end || ""), "connects from the most recent role")
})

test("no vacancy → no target node", () => {
  const cfg = buildCareerEvolutionSuggestion({ resumeText: CV, language: "en" }).config
  assert.equal(cfg.target, undefined)
})

function renderWithTarget(cfg: CareerEvolutionConfig, layout: CareerEvolutionConfig["layout"]) {
  return renderCareerEvolutionSvgHtml(
    {
      ...cfg,
      visible: true,
      layout,
      target: cfg.target && {
        ...cfg.target,
        connectionLabel: "Fachliche UX-Führung auf digitale Rechercheangebote übertragen",
        contribution:
          "Gemeinsam mit Bibliotheksfachleuten und IT Rechercheangebote so weiterentwickeln, dass Forschende Informationen leichter finden und nutzen können.",
      },
    },
    { accentColor: "#0f7b6c", language: "de", width: 480 },
  )
}

for (const layout of ["progression", "parallel"] as const) {
  test(`${layout}: full title, employer + kicker, connection and contribution are drawn`, () => {
    const svg = renderWithTarget(suggestFor(JD_A, "Staatsbibliothek zu Berlin"), layout)
    const textOnly = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]).join(" ")
    for (const word of ["Sachgebietsleiter:in", "(w/d/m)", "User-Experience-Design"]) {
      assert.ok(textOnly.includes(word), `title word drawn: ${word}`)
    }
    assert.ok(!textOnly.includes("…"), "nothing truncated with an ellipsis")
    assert.ok(/Staatsbibliothek zu Berlin( ·)?\s+Nächster Schritt/.test(textOnly), "employer + kicker")
    for (const word of "Fachliche UX-Führung auf digitale Rechercheangebote übertragen".split(" ")) {
      assert.ok(textOnly.includes(word), `connection word drawn: ${word}`)
    }
    for (const word of "Gemeinsam mit Bibliotheksfachleuten und IT Rechercheangebote so weiterentwickeln, dass Forschende Informationen leichter finden und nutzen können.".split(" ")) {
      assert.ok(textOnly.includes(word), `contribution word drawn: ${word}`)
    }
    assert.ok(textOnly.includes("Forschende"), "contribution drawn")
    assert.ok(svg.includes('data-ce-target="1"'))
    // Viewbox height must hold every text baseline (no clipping).
    const vb = svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)!
    const maxY = Math.max(...[...svg.matchAll(/<text[^>]* y="([\d.]+)"/g)].map((m) => Number(m[1])))
    assert.ok(maxY <= Number(vb[1]), `text (y=${maxY}) inside viewBox (h=${vb[1]})`)
  })
}

test("changing the vacancy updates title, employer and resets the connection", () => {
  const cfg = suggestFor(JD_A, "Staatsbibliothek zu Berlin")
  const enriched: CareerEvolutionConfig = {
    ...cfg,
    target: { ...cfg.target!, contribution: "old sentence", enriched: true },
  }
  const synced = syncCareerEvolutionTarget(
    enriched,
    { jobDescription: JD_B, targetRole: "Acme — role", targetCompany: "Acme Analytics GmbH" },
    "en",
  )
  assert.ok(synced.changed)
  assert.equal(synced.config.target!.title, "Senior Product Designer (m/f/d) – Search")
  assert.equal(synced.config.target!.employer, "Acme Analytics GmbH")
  assert.equal(synced.config.target!.contribution, undefined, "old contribution cleared")
  assert.equal(synced.config.target!.enriched, false, "queued for a fresh connection + contribution")
  const unchanged = syncCareerEvolutionTarget(
    synced.config,
    { jobDescription: JD_B, targetRole: "Acme — role", targetCompany: "Acme Analytics GmbH" },
    "en",
  )
  assert.equal(unchanged.changed, false, "same vacancy → stable")
  const removed = syncCareerEvolutionTarget(synced.config, {}, "en")
  assert.equal(removed.config.target, undefined, "vacancy removed → node omitted")
})

test("hand-edited target is never overwritten by a vacancy change", () => {
  const cfg = suggestFor(JD_A, "Staatsbibliothek zu Berlin")
  const mine = { ...cfg, target: { ...cfg.target!, origin: "user" as const, title: "My title" } }
  const synced = syncCareerEvolutionTarget(mine, { jobDescription: JD_B, targetCompany: "Acme" }, "en")
  assert.equal(synced.config.target!.title, "My title")
})

// ── Evidence notes ──────────────────────────────────────────────────────────
test("evidence notes must be grounded in the station's CV lines", () => {
  const ev = ["Aufbau einer Research-Praxis gemeinsam mit Fachbereichen und IT", "NPS um 12 Punkte gesteigert"]
  assert.ok(isEvidenceNoteGrounded("Research-Praxis mit Fachbereichen aufgebaut", ev))
  assert.ok(isEvidenceNoteGrounded("NPS um 12 Punkte gesteigert", ev))
  assert.ok(!isEvidenceNoteGrounded("NPS um 30 Punkte gesteigert", ev), "invented number rejected")
  assert.ok(!isEvidenceNoteGrounded("Budgetverantwortung übernommen", ev), "unrelated claim rejected")
})

test("notes render under the shown stations (progression + parallel), complete and inside the graph", () => {
  const cfg = suggestFor(JD_A, "Staatsbibliothek zu Berlin")
  const stages = timelineStagesForTarget(cfg)
  const notes = ["Such- und Rechercheoberflächen für Verlage gestaltet", "Research-Praxis mit Fachbereichen und IT aufgebaut"]
  const withNotes: CareerEvolutionConfig = {
    ...cfg,
    milestones: cfg.milestones.map((m) => {
      const i = stages.findIndex((s) => s.id === m.id)
      return i >= 0 && notes[i] ? { ...m, evidenceNote: notes[i], evidenceNoteOrigin: "auto" as const } : m
    }),
  }
  for (const layout of ["progression", "parallel"] as const) {
    const svg = renderWithTarget(withNotes, layout)
    const noteText = [...svg.matchAll(/<text data-ce-evidence-note="1"[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]).join(" ")
    for (const n of notes.slice(0, stages.length)) {
      for (const word of n.split(" ")) assert.ok(noteText.includes(word), `${layout}: note word drawn: ${word}`)
    }
    const vb = Number(svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)![1])
    const maxY = Math.max(...[...svg.matchAll(/<text[^>]* y="([\d.]+)"/g)].map((m) => Number(m[1])))
    assert.ok(maxY <= vb, `${layout}: text inside viewBox`)
  }
  // Without a vacancy (no target) the notes are not drawn.
  const svgNoTarget = renderCareerEvolutionSvgHtml({ ...withNotes, target: undefined, visible: true, layout: "progression" }, { accentColor: "#0f7b6c" })
  assert.ok(!svgNoTarget.includes("data-ce-evidence-note"))
})

test("re-parsing Graph text keeps station ids stable (no regeneration on every keystroke)", () => {
  const cfg = suggestFor(JD_A, "Staatsbibliothek zu Berlin")
  const text = serializeCareerEvolutionText(cfg)
  const reparsed = parseCareerEvolutionText(text, cfg)
  const stable = stabilizeParsedMilestoneIds(reparsed.config, cfg.milestones)
  assert.deepEqual(stable.milestones.map((m) => m.id).sort(), cfg.milestones.map((m) => m.id).sort())
  const firstLabel = cfg.milestones[0]!.label
  const edited = parseCareerEvolutionText(text.replace(firstLabel, `${firstLabel} (bearbeitet)`), cfg)
  const stable2 = stabilizeParsedMilestoneIds(edited.config, cfg.milestones)
  assert.deepEqual(stable2.milestones.map((m) => m.id).sort(), cfg.milestones.map((m) => m.id).sort(), "label edit keeps id")
})

console.log(`\n${passed} passed`)
