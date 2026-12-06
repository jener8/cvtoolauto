/**
 * Shared Evidence-to-Role generation for the manual button and automatic population.
 * 1) AI pairs: concrete, verified CV achievements ↔ requirements from the linked vacancy
 *    (every pair is checked against the CV lines and the vacancy text).
 * 2) Fallback: the existing rule-based pairs from buildCareerEvolutionSuggestion.
 */

import { generateEvidenceAlignments } from "@/app/actions/career-evolution-alignment"
import {
  buildCareerEvolutionSuggestion,
  collectCvEvidenceLines,
  serializeCareerEvolutionAlignmentText,
  type CareerEvolutionAlignment,
} from "@/lib/career-evolution"

export type AlignmentGenerateInput = {
  resumeText: string
  jobDescription?: string
  targetRole?: string
  targetCompany?: string
  careerPositioning?: string
  language: "en" | "de"
  /** Override the AI step (tests / previews). */
  ai?: typeof generateEvidenceAlignments
}

export type AlignmentGenerateResult =
  | { ok: true; alignments: CareerEvolutionAlignment[]; text: string; source: "ai" | "rules" }
  | { ok: false; reason: "no_vacancy" | "no_evidence" | "no_pairs" | "failed"; message: string }

export function alignmentNeedsMessage(
  reason: "no_vacancy" | "no_evidence",
  language: "en" | "de",
): string {
  if (reason === "no_vacancy") {
    return language === "de"
      ? "Verknüpfen Sie eine Stellenanzeige mit diesem CV, damit Evidenz→Anforderungs-Paare erzeugt werden können."
      : "Link a vacancy (job description) to this CV to generate evidence-to-requirement pairs."
  }
  return language === "de"
    ? "Keine belegten Erfolge gefunden. Ergänzen Sie unter Berufserfahrung konkrete Aufzählungspunkte (Ergebnisse, Zahlen oder Handlungen)."
    : "No verified achievements found. Add concrete bullet points (results, numbers or actions) under Experience."
}

export async function generateAlignmentPairsForCv(
  input: AlignmentGenerateInput,
): Promise<AlignmentGenerateResult> {
  const jd = input.jobDescription?.trim() || ""
  if (!jd) return { ok: false, reason: "no_vacancy", message: alignmentNeedsMessage("no_vacancy", input.language) }
  const evidence = collectCvEvidenceLines(input.resumeText)
  if (evidence.length === 0) {
    return { ok: false, reason: "no_evidence", message: alignmentNeedsMessage("no_evidence", input.language) }
  }

  let aiError: string | null = null
  try {
    const ai = await (input.ai ?? generateEvidenceAlignments)({
      language: input.language,
      jobDescription: jd,
      evidence,
      careerPositioning: input.careerPositioning,
    })
    if (ai.ok && ai.alignments.length > 0) {
      return {
        ok: true,
        alignments: ai.alignments,
        text: serializeCareerEvolutionAlignmentText(ai.alignments),
        source: "ai",
      }
    }
    if (!ai.ok) aiError = ai.error
  } catch (err) {
    aiError = err instanceof Error ? err.message : "AI generation failed."
  }

  // Fallback: existing rule-based flow (same as the original manual button).
  try {
    const suggestion = buildCareerEvolutionSuggestion({
      resumeText: input.resumeText,
      targetRole: input.targetRole,
      targetCompany: input.targetCompany,
      jobDescription: jd,
      careerPositioning: input.careerPositioning,
      language: input.language,
    })
    const rules = suggestion.config.alignments || []
    if (rules.length > 0) {
      return {
        ok: true,
        alignments: rules,
        text: suggestion.config.alignmentSourceText?.trim() || serializeCareerEvolutionAlignmentText(rules),
        source: "rules",
      }
    }
  } catch {
    // fall through to the status below
  }

  if (aiError) {
    return {
      ok: false,
      reason: "failed",
      message:
        input.language === "de"
          ? `Evidenz→Anforderungs-Paare konnten nicht erzeugt werden (${aiError}). Bitte erneut versuchen.`
          : `Could not generate evidence-to-requirement pairs (${aiError}). Please try again.`,
    }
  }
  return {
    ok: false,
    reason: "no_pairs",
    message:
      input.language === "de"
        ? "Keine belegten Erfolge passen zu Anforderungen dieser Stellenanzeige. Ergänzen Sie konkrete Erfolge im CV oder versuchen Sie es erneut."
        : "No verified achievements matched requirements in this vacancy. Add concrete achievements to the CV or try again.",
  }
}
