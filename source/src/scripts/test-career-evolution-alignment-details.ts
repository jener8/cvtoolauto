/**
 * Evidence-to-Role supporting details: text format, editing, persistence,
 * regeneration carry-over / review, and rendering.
 * Run: npx tsx scripts/test-career-evolution-alignment-details.ts
 */
import assert from "node:assert/strict"
import {
  carryOverAlignmentDetails,
  emptyCareerEvolutionConfig,
  mergeCareerEvolutionOnRegenerate,
  normalizeCareerEvolutionConfig,
  parseCareerEvolutionAlignmentText,
  renderCareerEvolutionSvgHtml,
  resolveAlignmentDetailReview,
  resolveAlignmentsFromConfig,
  serializeCareerEvolutionAlignmentText,
  withAlignmentDetails,
  type CareerEvolutionConfig,
} from "../lib/career-evolution"

let passed = 0
const test = (name: string, fn: () => void) => {
  fn()
  passed += 1
  console.log(`✓ ${name}`)
}

// Stabi test data
const STABI = `ALIGNMENT: Evidence-to-Role

- i-Kfz-Design geleitet | Fachliche Führung
  + Designsystem entwickelt
  + BITV-Zertifizierung
- Nutzertests für Leistungs-App | Nutzerbedürfnisse analysieren
  + 11 Teilnehmende
- Barrierefreie Formulare umgesetzt | Barrierefreiheit sicherstellen
`

const LEGACY = `ALIGNMENT: Evidence-to-Role

- i-Kfz-Design geleitet | Fachliche Führung
- Nutzertests für Leistungs-App | Nutzerbedürfnisse analysieren
`

function cfg(text: string): CareerEvolutionConfig {
  const parsed = parseCareerEvolutionAlignmentText(text, [])
  return normalizeCareerEvolutionConfig({
    ...emptyCareerEvolutionConfig(),
    layout: "alignment",
    visible: true,
    alignments: parsed.alignments,
    alignmentSourceText: text,
  })
}

test("existing ALIGNMENT text without details parses exactly as before", () => {
  const r = parseCareerEvolutionAlignmentText(LEGACY, [])
  assert.equal(r.errors.length, 0)
  assert.equal(r.alignments.length, 2)
  assert.ok(r.alignments.every((a) => a.details === undefined))
  assert.equal(serializeCareerEvolutionAlignmentText(r.alignments).trim(), LEGACY.trim())
})

test("details parse under their pair: two, one and zero", () => {
  const r = parseCareerEvolutionAlignmentText(STABI, [])
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.alignments.map((a) => a.details ?? []), [
    ["Designsystem entwickelt", "BITV-Zertifizierung"],
    ["11 Teilnehmende"],
    [],
  ])
  assert.equal(r.alignments[0]!.evidenceLabel, "i-Kfz-Design geleitet")
  assert.equal(r.alignments[0]!.requirementLabel, "Fachliche Führung")
})

test("serialize → parse round trip keeps details", () => {
  const r = parseCareerEvolutionAlignmentText(STABI, [])
  const text = serializeCareerEvolutionAlignmentText(r.alignments)
  assert.equal(text.trim(), STABI.trim())
})

test("more than two details: extra ignored with a warning; orphan detail is an error", () => {
  const r = parseCareerEvolutionAlignmentText(`ALIGNMENT: Evidence-to-Role\n- a evidence | b req\n  + one\n  + two\n  + three\n`, [])
  assert.deepEqual(r.alignments[0]!.details, ["one", "two"])
  assert.ok(r.warnings.some((w) => /only 2/i.test(w)))
  const orphan = parseCareerEvolutionAlignmentText(`ALIGNMENT: Evidence-to-Role\n  + lonely\n- a evidence | b req\n`, [])
  assert.ok(orphan.errors.some((e) => /must follow/.test(e)))
})

test("add, edit and remove details rewrites text and keeps other pairs", () => {
  let c = cfg(LEGACY)
  const [first, second] = c.alignments!
  c = withAlignmentDetails(c, first!.id, ["Designsystem entwickelt"])
  c = withAlignmentDetails(c, first!.id, ["Designsystem entwickelt", "BITV-Zertifizierung"])
  c = withAlignmentDetails(c, second!.id, ["11 Teilnehmende"])
  assert.match(c.alignmentSourceText!, /- i-Kfz-Design geleitet \| Fachliche Führung\n  \+ Designsystem entwickelt\n  \+ BITV-Zertifizierung\n/)
  c = withAlignmentDetails(c, first!.id, ["Designsystem für i-Kfz entwickelt", "BITV-Zertifizierung"])
  assert.deepEqual(c.alignments![0]!.details, ["Designsystem für i-Kfz entwickelt", "BITV-Zertifizierung"])
  c = withAlignmentDetails(c, second!.id, [])
  assert.equal(c.alignments![1]!.details, undefined)
  assert.ok(!/11 Teilnehmende/.test(c.alignmentSourceText!))
  // ids stay stable for the cards
  assert.equal(c.alignments![0]!.id, first!.id)
  // a third detail is never stored
  c = withAlignmentDetails(c, first!.id, ["a", "b", "c"])
  assert.equal(c.alignments![0]!.details!.length, 2)
})

test("save and reopen: details survive JSON persistence and normalisation", () => {
  const c = cfg(STABI)
  const reopened = normalizeCareerEvolutionConfig(JSON.parse(JSON.stringify(c)))
  assert.deepEqual(resolveAlignmentsFromConfig(reopened).map((a) => a.details ?? []), [
    ["Designsystem entwickelt", "BITV-Zertifizierung"],
    ["11 Teilnehmende"],
    [],
  ])
})

test("regeneration: same evidence keeps details; replaced evidence goes to review", () => {
  const prev = cfg(STABI).alignments!
  const next = parseCareerEvolutionAlignmentText(
    `ALIGNMENT: Evidence-to-Role\n- I-KFZ-Design geleitet | Fachliche Führung im Team\n- Usability-Tests für Antragsstrecke | Nutzerbedürfnisse analysieren\n`,
    [],
  ).alignments
  const { alignments, review } = carryOverAlignmentDetails(prev, next)
  assert.deepEqual(alignments[0]!.details, ["Designsystem entwickelt", "BITV-Zertifizierung"])
  assert.equal(alignments[1]!.details, undefined, "never carried over silently")
  assert.equal(review.length, 1)
  assert.deepEqual(review[0]!.details, ["11 Teilnehmende"])
  assert.equal(review[0]!.fromEvidence, "Nutzertests für Leistungs-App")
  assert.equal(review[0]!.suggestedAlignmentId, alignments[1]!.id, "suggests the pair with the same requirement")
})

test("review: carry over, discard, and the 2-detail limit", () => {
  const prevCfg = cfg(STABI)
  const regenerated = cfg(`ALIGNMENT: Evidence-to-Role\n- i-Kfz-Design geleitet | Fachliche Führung\n- Usability-Tests für Antragsstrecke | Nutzerbedürfnisse analysieren\n`)
  const merged = mergeCareerEvolutionOnRegenerate(prevCfg, regenerated)
  const pairs = resolveAlignmentsFromConfig(merged)
  assert.deepEqual(pairs[0]!.details, ["Designsystem entwickelt", "BITV-Zertifizierung"])
  assert.equal(merged.alignmentDetailReview?.length, 1)
  const item = merged.alignmentDetailReview![0]!

  const carried = resolveAlignmentDetailReview(merged, item.id, { carryTo: pairs[1]!.id })
  assert.deepEqual(resolveAlignmentsFromConfig(carried.config)[1]!.details, ["11 Teilnehmende"])
  assert.equal(carried.config.alignmentDetailReview, undefined)
  assert.match(carried.config.alignmentSourceText!, /\n  \+ 11 Teilnehmende/)

  const discarded = resolveAlignmentDetailReview(merged, item.id, "discard")
  assert.equal(discarded.config.alignmentDetailReview, undefined)
  assert.ok(!/11 Teilnehmende/.test(discarded.config.alignmentSourceText!))

  const full = resolveAlignmentDetailReview(merged, item.id, { carryTo: pairs[0]!.id })
  assert.deepEqual(full.skipped, ["11 Teilnehmende"])
  assert.equal(resolveAlignmentsFromConfig(full.config)[0]!.details!.length, 2)
})

function render(c: CareerEvolutionConfig): string {
  return renderCareerEvolutionSvgHtml(c, { accentColor: "#0f7b6c", language: "de" } as never)
}

test("render: compact layout without details, smaller detail text with details", () => {
  const none = render(cfg(LEGACY))
  assert.ok(!/data-ce-alignment-detail/.test(none))
  assert.ok(!/data-ce-has-details/.test(none))
  const withDetails = render(cfg(STABI))
  const details = [...withDetails.matchAll(/data-ce-alignment-detail="\d"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)</g)]
  assert.deepEqual(details.map((m) => m[2]), ["Designsystem entwickelt", "BITV-Zertifizierung", "11 Teilnehmende"])
  const labelSize = Number(withDetails.match(/font-size="([\d.]+)" fill="#1a1a1a"/)![1])
  assert.ok(details.every((m) => Number(m[1]) < labelSize), "details are smaller than the evidence label")
  const h = (svg: string) => Number(svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)![1])
  assert.ok(h(withDetails) > h(none), "cards grow to fit details")
  // still paired: every evidence row has its requirement and arrow
  assert.equal((withDetails.match(/>→</g) || []).length, 3)
})

test("render: four pairs with two details each stay within the graph height", () => {
  const four = cfg(`ALIGNMENT: Evidence-to-Role
- i-Kfz-Design geleitet | Fachliche Führung
  + Designsystem entwickelt
  + BITV-Zertifizierung
- Nutzertests für Leistungs-App | Nutzerbedürfnisse analysieren
  + 11 Teilnehmende
  + Remote und vor Ort
- Barrierefreie Formulare umgesetzt | Barrierefreiheit sicherstellen
  + BITV 2.0 / WCAG 2.1 AA
  + 14 Formulare
- Research-Praxis aufgebaut | Nutzerforschung verantworten
  + 3 Fachbereiche
  + Methodenhandbuch
`)
  for (const density of ["compact", "standard"] as const) {
    const svg = render({ ...four, density })
    const vbH = Number(svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)![1])
    const ys = [...svg.matchAll(/<text[^>]* y="([\d.]+)"/g)].map((m) => Number(m[1]))
    assert.ok(Math.max(...ys) < vbH, `${density}: last text line ${Math.max(...ys)} inside height ${vbH}`)
    const rects = [...svg.matchAll(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)"/g)].map((m) => Number(m[1]) + Number(m[2]))
    assert.ok(Math.max(...rects) <= vbH, `${density}: cards inside height`)
  }
})

console.log(`\n${passed} passed`)
