/**
 * Evidence-to-Role auto-fill — decides when to generate pairs automatically and
 * validates generated pairs. Pure functions (no I/O).
 *
 * The ALIGNMENT dataset stays independent of TRACK timeline text.
 */

import { parseCareerEvolutionAlignmentText } from "@/lib/career-evolution/alignment-text"
import { isEvidenceNoteGrounded, vacancyKeyFor, type CareerEvolutionVacancy } from "@/lib/career-evolution/target-node"
import type { CareerEvolutionAlignment, CareerEvolutionConfig } from "@/lib/career-evolution/types"
import { parseResumeText } from "@/lib/parse-resume-text"
import { normalizeCvSectionKey } from "@/lib/import-cv-structure"
import { stripSectionColumnModifier } from "@/lib/section-column-modifier"

/** True when the Evidence-to-Role field holds no pairs (only the ALIGNMENT header counts as empty). */
export function isAlignmentContentEmpty(config: Pick<CareerEvolutionConfig, "alignments" | "alignmentSourceText">): boolean {
  const text = (config.alignmentSourceText || "").trim()
  if (text) {
    const parsed = parseCareerEvolutionAlignmentText(text, [])
    if (parsed.alignments.length > 0) return false
    // Any non-header, non-empty line the user typed counts as content (even if invalid).
    const meaningful = text
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !/^ALIGNMENT\s*:/i.test(l))
    if (meaningful.length > 0) return false
  }
  return (config.alignments || []).filter((a) => a.evidenceLabel?.trim() && a.requirementLabel?.trim()).length === 0
}

export type CvEvidenceLine = { role: string; text: string }

/** Verified achievements = bullet lines under EXPERIENCE (and PROJECTS) in the CV, with their role. */
export function collectCvEvidenceLines(resumeText: string, max = 40): CvEvidenceLine[] {
  const out: CvEvidenceLine[] = []
  for (const section of parseResumeText(resumeText || "")) {
    const key = normalizeCvSectionKey(stripSectionColumnModifier(section.title))
    if (key !== "EXPERIENCE" && key !== "PROJECTS" && key !== "PARALLEL_WORK") continue
    let role = ""
    let company = ""
    for (const raw of section.content) {
      const line = raw.trim()
      if (/^#\s+/.test(line)) {
        role = line.replace(/^#\s+/, "").trim()
        company = ""
      } else if (/^##\s+/.test(line)) {
        company = line.replace(/^##\s+/, "").trim()
      } else if (/^[-•*]\s+/.test(line)) {
        const text = line.replace(/^[-•*]\s+/, "").trim()
        if (text.length >= 12) out.push({ role: [role, company].filter(Boolean).join(" @ "), text })
      }
      if (out.length >= max) return out
    }
  }
  return out
}

export type AlignmentAutoState = NonNullable<CareerEvolutionConfig["alignmentAuto"]>

export type AlignmentAutoDecision =
  | { run: true; vacancyKey: string }
  | { run: false; reason: "has_content" | "user_cleared" | "no_vacancy" | "no_evidence" | "already_done" }

/**
 * Should Evidence-to-Role be generated automatically now?
 * - needs a linked vacancy and verified CV evidence
 * - only when the field is empty (header-only counts as empty), or still holds
 *   unedited auto-generated pairs for a different vacancy
 * - never after the user intentionally cleared it
 * - once per vacancy (persisted), so rerenders / refreshes do not regenerate
 */
export function decideAlignmentAutoFill(
  config: CareerEvolutionConfig,
  vacancy: CareerEvolutionVacancy,
  evidenceCount: number,
): AlignmentAutoDecision {
  if (config.alignmentUserCleared) return { run: false, reason: "user_cleared" }
  if (!vacancy.jobDescription?.trim()) return { run: false, reason: "no_vacancy" }
  if (evidenceCount === 0) return { run: false, reason: "no_evidence" }
  const key = vacancyKeyFor(vacancy)
  const auto = config.alignmentAuto
  const empty = isAlignmentContentEmpty(config)
  if (!empty) {
    // Unedited auto pairs from another vacancy are replaced; anything else is kept.
    const unedited =
      (auto?.status === "done" || auto?.status === "running") &&
      Boolean(auto.generatedText) &&
      (config.alignmentSourceText || "").trim() === (auto.generatedText || "").trim()
    // Also resume a run that was interrupted (e.g. page refresh while generating).
    if (unedited && (auto!.vacancyKey !== key || auto!.status === "running")) return { run: true, vacancyKey: key }
    return { run: false, reason: "has_content" }
  }
  if (auto && auto.vacancyKey === key && auto.status !== "running") return { run: false, reason: "already_done" }
  return { run: true, vacancyKey: key }
}

function stems(text: string): Set<string> {
  const out = new Set<string>()
  for (const w of text.toLowerCase().split(/[^a-zäöüß0-9]+/)) {
    if (w.length < 4) continue
    out.add(w.slice(0, 5))
  }
  return out
}

/** Requirement must come from the vacancy text (shares wording with it). */
export function isRequirementGrounded(requirement: string, jobDescription: string): boolean {
  const jd = stems(jobDescription)
  let shared = 0
  for (const s of stems(requirement)) if (jd.has(s)) shared += 1
  return shared >= 1
}

/** Keep only pairs whose achievement is backed by a CV line and whose requirement is in the vacancy. */
export function validateAlignmentPairs(
  pairs: Array<{ evidence: string; requirement: string; matchType?: string }>,
  evidence: CvEvidenceLine[],
  jobDescription: string,
): CareerEvolutionAlignment[] {
  const lines = evidence.map((e) => e.text)
  const seen = new Set<string>()
  const out: CareerEvolutionAlignment[] = []
  pairs.forEach((p, i) => {
    const ev = (p.evidence || "").replace(/\|/g, "/").replace(/\s+/g, " ").trim()
    const req = (p.requirement || "").replace(/\|/g, "/").replace(/\s+/g, " ").trim()
    if (!ev || !req || ev.length > 140 || req.length > 120) return
    if (!isEvidenceNoteGrounded(ev, lines)) return
    if (!isRequirementGrounded(req, jobDescription)) return
    const key = `${ev.toLowerCase()}→${req.toLowerCase()}`
    if (seen.has(key)) return
    seen.add(key)
    const source = evidence.find((e) => isEvidenceNoteGrounded(ev, [e.text]))
    out.push({
      id: `al-auto-${i + 1}`,
      evidenceLabel: ev,
      requirementLabel: req,
      evidenceRef: source ? `${source.role}: ${source.text}`.slice(0, 240) : undefined,
      matchType: p.matchType === "transferable" ? "transferable" : "direct",
      approved: true,
    })
  })
  return out.slice(0, 4)
}
