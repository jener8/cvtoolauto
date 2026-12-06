/**
 * Supporting details on Evidence-to-Role pairs (max 2 per pair, entered by the user).
 * Pure helpers: edit details, keep them across regeneration, and queue details whose
 * underlying evidence was replaced for the user's review (never carried over silently).
 */

import {
  alignmentHeaderTitle,
  cleanAlignmentDetail,
  parseCareerEvolutionAlignmentText,
  serializeCareerEvolutionAlignmentText,
} from "@/lib/career-evolution/alignment-text"
import {
  CAREER_EVOLUTION_ALIGNMENT_MAX_DETAILS,
  newCareerEvolutionId,
  type CareerEvolutionAlignment,
  type CareerEvolutionAlignmentDetailReview,
  type CareerEvolutionConfig,
} from "@/lib/career-evolution/types"

export function cleanAlignmentDetails(details: string[] | undefined): string[] {
  return (details || [])
    .map(cleanAlignmentDetail)
    .filter(Boolean)
    .slice(0, CAREER_EVOLUTION_ALIGNMENT_MAX_DETAILS)
}

/** Current pairs of a config, read from the ALIGNMENT text when it parses cleanly. */
export function currentAlignmentPairs(config: CareerEvolutionConfig): CareerEvolutionAlignment[] {
  const text = config.alignmentSourceText
  if (typeof text === "string" && text.trim()) {
    const parsed = parseCareerEvolutionAlignmentText(text, config.alignments)
    if (parsed.errors.length === 0) return parsed.alignments
  }
  return config.alignments || []
}

/**
 * Replace the details of one pair and rewrite the ALIGNMENT text.
 * Only used when the text parses without errors (card editing is disabled otherwise).
 */
export function withAlignmentDetails(
  config: CareerEvolutionConfig,
  alignmentId: string,
  details: string[],
): CareerEvolutionConfig {
  const pairs = currentAlignmentPairs(config).map((a) => {
    if (a.id !== alignmentId) return a
    const next = cleanAlignmentDetails(details)
    const { details: _old, ...rest } = a
    return next.length ? { ...rest, details: next } : rest
  })
  return {
    ...config,
    alignments: pairs,
    alignmentSourceText: serializeCareerEvolutionAlignmentText(
      pairs,
      { title: alignmentHeaderTitle(config.alignmentSourceText) },
    ),
  }
}

function norm(text: string): string {
  return text.toLowerCase().replace(/[^a-zäöüß0-9]+/g, " ").trim()
}

function stems(text: string): Set<string> {
  const out = new Set<string>()
  for (const w of norm(text).split(" ")) if (w.length >= 4) out.add(w.slice(0, 5))
  return out
}

function overlap(a: string, b: string): number {
  const sa = stems(a)
  let n = 0
  for (const s of stems(b)) if (sa.has(s)) n += 1
  return n
}

/** Same underlying evidence: identical label (ignoring case/punctuation) or same CV source line. */
function sameEvidence(a: CareerEvolutionAlignment, b: CareerEvolutionAlignment): boolean {
  if (norm(a.evidenceLabel) && norm(a.evidenceLabel) === norm(b.evidenceLabel)) return true
  return Boolean(a.evidenceRef && b.evidenceRef && a.evidenceRef.trim() === b.evidenceRef.trim())
}

/**
 * Keep supporting details when pairs are regenerated.
 * - Same evidence in the new set → details move along automatically.
 * - Evidence replaced → details go to `review` (with a suggested pair); never applied silently.
 * Existing review items are kept.
 */
export function carryOverAlignmentDetails(
  previous: CareerEvolutionAlignment[],
  next: CareerEvolutionAlignment[],
  existingReview?: CareerEvolutionAlignmentDetailReview[],
): { alignments: CareerEvolutionAlignment[]; review: CareerEvolutionAlignmentDetailReview[] } {
  const alignments = next.map((a) => ({ ...a, details: cleanAlignmentDetails(a.details) }))
  const review: CareerEvolutionAlignmentDetailReview[] = [...(existingReview || [])]
  for (const old of previous) {
    const details = cleanAlignmentDetails(old.details)
    if (details.length === 0) continue
    const match = alignments.find((a) => sameEvidence(old, a))
    if (match) {
      const merged = [...match.details!]
      for (const d of details) if (!merged.some((m) => norm(m) === norm(d))) merged.push(d)
      if (merged.length <= CAREER_EVOLUTION_ALIGNMENT_MAX_DETAILS) {
        match.details = merged
        continue
      }
      // Would exceed the limit → let the user choose.
    }
    let best: CareerEvolutionAlignment | undefined
    let bestScore = 0
    for (const a of alignments) {
      const score = overlap(old.evidenceLabel, a.evidenceLabel) * 2 + overlap(old.requirementLabel, a.requirementLabel)
      if (score > bestScore) {
        best = a
        bestScore = score
      }
    }
    const dupe = review.some(
      (r) => norm(r.fromEvidence) === norm(old.evidenceLabel) && r.details.join("|") === details.join("|"),
    )
    if (!dupe) {
      review.push({
        id: newCareerEvolutionId("adr"),
        details,
        fromEvidence: old.evidenceLabel,
        fromRequirement: old.requirementLabel,
        suggestedAlignmentId: best?.id,
      })
    }
  }
  return {
    alignments: alignments.map((a) => {
      if (a.details && a.details.length > 0) return a
      const { details: _d, ...rest } = a
      return rest
    }),
    review,
  }
}

/**
 * Resolve one review item: carry (some of) its details to a pair, or discard it.
 * Carrying respects the 2-detail limit; details that do not fit are reported back.
 */
export function resolveAlignmentDetailReview(
  config: CareerEvolutionConfig,
  reviewId: string,
  action: { carryTo: string; details?: string[] } | "discard",
): { config: CareerEvolutionConfig; skipped: string[] } {
  const item = (config.alignmentDetailReview || []).find((r) => r.id === reviewId)
  const remaining = (config.alignmentDetailReview || []).filter((r) => r.id !== reviewId)
  const base: CareerEvolutionConfig = {
    ...config,
    alignmentDetailReview: remaining.length ? remaining : undefined,
  }
  if (!item || action === "discard") return { config: base, skipped: [] }
  const target = currentAlignmentPairs(base).find((a) => a.id === action.carryTo)
  if (!target) return { config, skipped: item.details }
  const merged = [...cleanAlignmentDetails(target.details)]
  const skipped: string[] = []
  for (const d of cleanAlignmentDetails(action.details ?? item.details)) {
    if (merged.some((m) => norm(m) === norm(d))) continue
    if (merged.length >= CAREER_EVOLUTION_ALIGNMENT_MAX_DETAILS) skipped.push(d)
    else merged.push(d)
  }
  return { config: withAlignmentDetails(base, target.id, merged), skipped }
}

/** Serialize new pairs (with carried details) under the existing header title. */
export function serializeAlignmentsKeepingTitle(
  alignments: CareerEvolutionAlignment[],
  previousText: string | undefined,
): string {
  return serializeCareerEvolutionAlignmentText(alignments, { title: alignmentHeaderTitle(previousText) })
}
