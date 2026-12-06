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

test("without data points: no markers; connectors end in arrows at the target", () => {
  const svg = render(cfg())
  assert.ok(!/data-ce-data-point/.test(svg))
  assert.equal((svg.match(/<path d="M /g) || []).length, 4 + 1, "4 connectors + 1 arrowhead shape")
  assert.equal((svg.match(/marker-end="url\(#ce-arrow-/g) || []).length, 4)
})

type Box = { x: number; y: number; w: number; h: number }
function labelBoxes(svg: string): Array<{ id: string; label: string; ring: { x: number; y: number }; lines: Box[] }> {
  return [...svg.matchAll(/<g data-ce-data-point="([^"]+)"><title>([^<]+)<\/title><circle cx="([\d.]+)" cy="([\d.]+)"[\s\S]*?<\/g>/g)].map((m) => {
    const lines = [...m[0].matchAll(/<text data-ce-data-point-label="1" x="([\d.]+)" y="([\d.]+)"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)</g)].map((t) => {
      const size = Number(t[3])
      const w = t[4]!.length * size * 0.6
      return { x: Number(t[1]), y: Number(t[2]) - size, w, h: size * 1.2 }
    })
    return { id: m[1]!, label: m[2]!, ring: { x: Number(m[3]), y: Number(m[4]) }, lines }
  })
}

test("data points are round markers on the connectors, between roles and target, with labels", () => {
  const svg = render(cfg(["BITV-Zertifizierung", "Designsystem für i-Kfz entwickelt", "11 Teilnehmende in Nutzertests"]))
  const pts = labelBoxes(svg)
  assert.deepEqual(pts.map((p) => p.label), ["BITV-Zertifizierung", "Designsystem für i-Kfz entwickelt", "11 Teilnehmende in Nutzertests"])
  assert.equal((svg.match(/<rect[^>]*stroke-dasharray/g) || []).length, 0, "no extra boxes in the role column")
  const leftEdge = 168 - 16, rightEdge = 480 - (172 - 16)
  for (const p of pts) {
    assert.ok(p.ring.x > leftEdge && p.ring.x < rightEdge, `${p.label}: marker between roles and target`)
    for (const l of p.lines) assert.ok(l.x >= leftEdge && l.x + l.w <= rightEdge + 0.5, `${p.label}: label inside the middle band`)
  }
  // markers never sit on top of each other
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
    assert.ok(Math.hypot(pts[i]!.ring.x - pts[j]!.ring.x, pts[i]!.ring.y - pts[j]!.ring.y) > 10, "markers apart")
  }
  // labels never overlap each other
  const all = pts.flatMap((p) => p.lines.map((l) => ({ ...l, id: p.id })))
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i]!, b = all[j]!
    if (a.id === b.id) continue
    assert.ok(!(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h), `labels overlap: ${a.id} / ${b.id}`)
  }
  assert.equal((svg.match(/<path d="M /g) || []).length, 5, "no extra connectors")
})

test("empty labels are skipped; at most 3 data points", () => {
  const svg = render(cfg(["", "  ", "A", "B", "C", "D"]))
  // normalisation keeps the first 3 entries (two blank) → only "A" is drawn
  assert.equal((svg.match(/data-ce-data-point=/g) || []).length, 1)
})

test("6 roles + 3 data points stay inside the graph in both densities", () => {
  for (const density of ["compact", "standard"] as const) {
    const svg = render({ ...cfg(["BITV-Zertifizierung", "Designsystem für i-Kfz entwickelt", "11 Teilnehmende in Nutzertests"], 2), density })
    const h = vbH(svg)
    const bottoms = [...svg.matchAll(/<text[^>]* y="([\d.]+)"/g)].map((m) => Number(m[1]))
    assert.ok(Math.max(...bottoms) < h, `${density}: text ${Math.max(...bottoms)} inside ${h}`)
    assert.equal(labelBoxes(svg).length, 3)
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

test("a data point can be assigned to a specific line", () => {
  const base = cfg()
  const withLine = (points: Array<{ label: string; capabilityId?: string }>) =>
    normalizeCareerEvolutionConfig({ ...base, convergenceDataPoints: points.map((p, i) => ({ id: `dp-${i}`, ...p })) })
  // ring y stays close to the start of the assigned connector (markers sit early on the line)
  const svgFor = (capabilityId: string) => render(withLine([{ label: "BITV", capabilityId }]))
  const capY = (svg: string, id: string) => {
    const m = svg.match(new RegExp(`data-ce-capability="${id}"><title>[^<]*</title><rect x="[\\d.]+" y="([\\d.]+)" width="[\\d.]+" height="([\\d.]+)"`))!
    return Number(m[1]) + Number(m[2]) / 2
  }
  for (const id of ["cap-0", "cap-1", "cap-2", "cap-3"]) {
    const svg = svgFor(id)
    const ring = labelBoxes(svg)[0]!.ring
    const distances = ["cap-0", "cap-1", "cap-2", "cap-3"].map((c) => Math.abs(capY(svg, c) - ring.y))
    assert.equal(distances.indexOf(Math.min(...distances)), Number(id.slice(-1)), `${id}: marker on its line`)
  }
  // two on the same line: both drawn, apart
  const two = labelBoxes(render(withLine([{ label: "BITV", capabilityId: "cap-1" }, { label: "11 Teilnehmende", capabilityId: "cap-1" }])))
  assert.equal(two.length, 2)
  assert.ok(Math.hypot(two[0]!.ring.x - two[1]!.ring.x, two[0]!.ring.y - two[1]!.ring.y) > 10)
  // unknown line (role deleted) → automatic placement, still drawn
  assert.equal(labelBoxes(render(withLine([{ label: "BITV", capabilityId: "gone" }]))).length, 1)
  // the assignment is saved
  const reopened = normalizeCareerEvolutionConfig(JSON.parse(JSON.stringify(withLine([{ label: "BITV", capabilityId: "cap-2" }]))))
  assert.equal(reopened.convergenceDataPoints![0]!.capabilityId, "cap-2")
})

console.log(`\n${passed} passed`)
