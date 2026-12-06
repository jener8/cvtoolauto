/**
 * Skills Convergence: optional data-point boxes that also flow into the target.
 * Run: npx tsx scripts/test-career-evolution-convergence-data-points.ts
 */
import assert from "node:assert/strict"
import {
  acceptPendingCareerEvolution,
  careerEvolutionTextAlternative,
  emptyCareerEvolutionConfig,
  mergeCareerEvolutionOnRegenerate,
  normalizeCareerEvolutionConfig,
  renderCareerEvolutionSvgHtml,
  type CareerEvolutionConfig,
} from "../lib/career-evolution"

let passed = 0
const test = (name: string, fn: () => void) => {
  fn()
  passed += 1
  console.log(`✓ ${name}`)
}

const caps = [
  "Senior User Experience Specialist",
  "User Experience Designer",
  "Product Design Strategist",
  "Digital Concepter and Strategist",
].map((label, i) => ({ id: `cap-${i}`, label }))

function cfg(points?: string[], extraCaps = 0): CareerEvolutionConfig {
  return normalizeCareerEvolutionConfig({
    ...emptyCareerEvolutionConfig(),
    layout: "convergence",
    visible: true,
    capabilities: [...caps, ...Array.from({ length: extraCaps }, (_, i) => ({ id: `x${i}`, label: `Weitere Rolle ${i + 1}` }))],
    convergenceTarget: "Sachgebietsleiter:in (w/d/m) für User-Experience-Design",
    convergenceDataPoints: points?.map((label, i) => ({ id: `dp-${i}`, label })),
  })
}
const render = (c: CareerEvolutionConfig) =>
  renderCareerEvolutionSvgHtml(c, { accentColor: "#d4977a", language: "de" } as never)
const vbH = (svg: string) => Number(svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)![1])

test("without data points the graph is unchanged (no extra boxes or lines)", () => {
  const svg = render(cfg())
  assert.ok(!/data-ce-data-point/.test(svg))
  assert.equal((svg.match(/<path /g) || []).length, 4)
})

test("data points render as their own dashed boxes, each flowing into the target", () => {
  const svg = render(cfg(["BITV-Zertifizierung", "Designsystem für i-Kfz entwickelt", "11 Teilnehmende in Nutzertests"]))
  const boxes = [...svg.matchAll(/<g data-ce-data-point="[^"]+"><title>([^<]+)<\/title><rect[^>]*stroke-dasharray/g)].map((m) => m[1])
  assert.deepEqual(boxes, ["BITV-Zertifizierung", "Designsystem für i-Kfz entwickelt", "11 Teilnehmende in Nutzertests"])
  assert.equal((svg.match(/<path [^>]*stroke-dasharray/g) || []).length, 3, "one dashed line per data point")
  assert.equal((svg.match(/<path /g) || []).length, 7)
  assert.ok(vbH(svg) > vbH(render(cfg())), "graph grows to fit")
})

test("empty labels are skipped; at most 3 data points", () => {
  const svg = render(cfg(["", "  ", "A", "B", "C", "D"]))
  // normalisation keeps the first 3 entries (two blank) → only "A" is drawn
  assert.equal((svg.match(/data-ce-data-point=/g) || []).length, 1)
})

test("6 roles + 3 data points stay inside the graph in both densities", () => {
  for (const density of ["compact", "standard"] as const) {
    const svg = render({ ...cfg(["BITV-Zertifizierung", "Designsystem für i-Kfz entwickelt", "11 Teilnehmende"], 2), density })
    const h = vbH(svg)
    const bottoms = [...svg.matchAll(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)"/g)].map((m) => Number(m[1]) + Number(m[2]))
    assert.ok(Math.max(...bottoms) <= h, `${density}: boxes ${Math.max(...bottoms)} inside ${h}`)
  }
})

test("save and reopen keeps data points", () => {
  const c = cfg(["BITV-Zertifizierung"])
  const reopened = normalizeCareerEvolutionConfig(JSON.parse(JSON.stringify(c)))
  assert.deepEqual(reopened.convergenceDataPoints, [{ id: "dp-0", label: "BITV-Zertifizierung" }])
})

test("regenerating keeps the user's data points", () => {
  const prev = { ...cfg(["BITV-Zertifizierung"]), origin: "user" as const, userEditedAt: 1 }
  const fresh = cfg()
  const merged = mergeCareerEvolutionOnRegenerate(prev, fresh)
  const kept = merged.pendingSuggestion ? acceptPendingCareerEvolution(merged) : merged
  assert.deepEqual(kept.convergenceDataPoints?.map((p) => p.label), ["BITV-Zertifizierung"])
})

test("text alternative lists the data points", () => {
  const alt = careerEvolutionTextAlternative(cfg(["BITV-Zertifizierung"]), "de")
  assert.match(alt, /Weitere Belege:\n- BITV-Zertifizierung/)
})

console.log(`\n${passed} passed`)
