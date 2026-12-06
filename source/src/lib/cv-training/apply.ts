/**
 * Server-side: prepare the signed-in user's training for one CV generation.
 * Never throws — returns null when there is no training or storage is unavailable,
 * so CV generation behaves exactly as before for users without training.
 */

import { runTextGenerationWithRetry } from "@/lib/ai/run-text-generation"
import { loadActiveTrainingForCurrentUser } from "@/lib/cv-training/server-store"
import {
  buildAnalysisPrompt,
  buildAppliedReport,
  buildTrainingPromptBlock,
  fitToBudget,
  formatCandidatesForAnalysis,
  parseAnalysisJson,
  roleCategoryOptions,
  selectTrainingCandidates,
  verifiedEvidenceSourceText,
} from "@/lib/cv-training/selection"
import type { TrainingAppliedReport, TrainingEntry } from "@/lib/cv-training/types"

export type PreparedTraining = {
  promptBlock: string
  /** Appended to the factual source for validation (verified evidence only). */
  evidenceSourceText: string
  report: TrainingAppliedReport
}

export async function prepareTrainingForGeneration(input: {
  jobDescription: string
  cvContent: string
  userInstructions?: string
  /** For tests: skip loading from storage. */
  entries?: TrainingEntry[]
}): Promise<PreparedTraining | null> {
  try {
    const entries = input.entries ?? (await loadActiveTrainingForCurrentUser())
    if (entries.length === 0 && !input.userInstructions?.trim()) return null

    const { core, candidates, detectedRoles } = selectTrainingCandidates(entries, input.jobDescription)
    if (!core && candidates.length === 0 && !input.userInstructions?.trim()) return null

    // Analyse the vacancy first, then pick relevant entries (keeps the prompt small).
    let analysis: ReturnType<typeof parseAnalysisJson> = null
    const analysisRun = await runTextGenerationWithRetry({
      prompt: buildAnalysisPrompt({
        jobDescription: input.jobDescription,
        cvContent: input.cvContent,
        candidatesText: formatCandidatesForAnalysis(candidates),
        roleOptions: roleCategoryOptions(entries),
        userInstructions: input.userInstructions,
      }),
      maxOutputTokens: 1500,
      temperature: 0.1,
      timeoutMs: 45_000,
      maxAttempts: 1,
      logTag: "cv-training-analysis",
    })
    if (analysisRun.ok) analysis = parseAnalysisJson(analysisRun.text)

    let selected: TrainingEntry[]
    let fallbackSelection = false
    if (analysis && analysis.relevantIds.length > 0) {
      const wanted = new Set(analysis.relevantIds)
      // Facts and firm rules that apply globally are always kept — style never outranks facts.
      selected = candidates.filter(
        (e) =>
          wanted.has(e.id) ||
          (e.scope === "global" && (e.category === "writing_rule" || e.category === "professional_fact")),
      )
    } else {
      fallbackSelection = !analysis
      selected = candidates
    }
    selected = fitToBudget(selected)

    return {
      promptBlock: buildTrainingPromptBlock({
        core,
        selected,
        analysis,
        userInstructions: input.userInstructions,
      }),
      evidenceSourceText: verifiedEvidenceSourceText(selected),
      report: buildAppliedReport({ core, selected, analysis, detectedRoles, fallbackSelection }),
    }
  } catch (error) {
    console.warn("[cv-training] prepare failed — generating without training", {
      message: error instanceof Error ? error.name : "unknown",
    })
    return null
  }
}
