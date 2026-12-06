"use client"

import { useEffect, useRef } from "react"
import {
  collectCvEvidenceLines,
  decideAlignmentAutoFill,
  isAlignmentContentEmpty,
  normalizeCareerEvolutionConfig,
  resolveCareerEvolutionConfig,
  vacancyKeyFor,
  withCarriedAlignmentDetails,
  type CareerEvolutionConfig,
} from "@/lib/career-evolution"
import { generateAlignmentPairsForCv } from "@/components/career-evolution-alignment-generate"

type ContactInfoLike = {
  careerEvolution?: CareerEvolutionConfig
  targetRole?: string
  targetCompany?: string
  language?: "en" | "de"
}

/**
 * Auto-fill Evidence-to-Role for a tailored CV:
 * linked vacancy + verified CV achievements + empty field (header-only counts as empty).
 * Runs once per vacancy (state persisted on the CV), never over manual or intentionally
 * cleared content, and drops results when the vacancy changed while generating.
 */
export function useEvidenceToRoleAutoFill<T extends ContactInfoLike>(input: {
  contactInfo: T
  setContactInfo: (next: T) => void
  resumeText: string
  jobDescription?: string
  careerPositioning?: string
  /** Override generation (tests / previews). */
  generate?: typeof generateAlignmentPairsForCv
}) {
  const { contactInfo, resumeText, jobDescription } = input
  const latest = useRef(input)
  latest.current = input
  const runningKey = useRef<string | null>(null)
  const language: "en" | "de" = contactInfo.language === "de" ? "de" : "en"

  const config = contactInfo.careerEvolution
  const vacancy = {
    jobDescription,
    targetRole: contactInfo.targetRole,
    targetCompany: contactInfo.targetCompany,
  }
  const evidenceCount = collectCvEvidenceLines(resumeText).length
  const decision = decideAlignmentAutoFill(
    resolveCareerEvolutionConfig(config, resumeText),
    vacancy,
    evidenceCount,
  )
  const decisionKey = decision.run ? decision.vacancyKey : `skip:${decision.reason}`

  useEffect(() => {
    if (!decision.run) return
    const key = decision.vacancyKey
    if (runningKey.current === key) return
    runningKey.current = key

    const base = resolveCareerEvolutionConfig(latest.current.contactInfo.careerEvolution, resumeText)
    // Persist "running" so a refresh mid-run retries instead of thinking it finished.
    latest.current.setContactInfo({
      ...latest.current.contactInfo,
      careerEvolution: normalizeCareerEvolutionConfig({
        ...base,
        // Keep the record of the last auto-generated text so it can still be replaced.
        alignmentAuto: {
          vacancyKey: key,
          status: "running",
          generatedText: base.alignmentAuto?.generatedText,
          at: Date.now(),
        },
      }),
    })

    void (input.generate ?? generateAlignmentPairsForCv)({
      resumeText,
      jobDescription,
      targetRole: contactInfo.targetRole,
      targetCompany: contactInfo.targetCompany,
      careerPositioning: input.careerPositioning,
      language,
    })
      // A failed request (network, or a page left open across a deploy) becomes a
      // "failed" status with Retry instead of an uncaught error.
      .catch((err: unknown) => ({
        ok: false as const,
        reason: "failed" as const,
        message:
          language === "de"
            ? `Evidenz→Anforderungs-Paare konnten nicht erzeugt werden (${err instanceof Error ? err.message : "Anfrage fehlgeschlagen"}). Bitte Seite neu laden und erneut versuchen.`
            : `Could not generate evidence-to-requirement pairs (${err instanceof Error ? err.message : "request failed"}). Reload the page and try again.`,
      }))
      .then((result) => {
      runningKey.current = null
      const now = latest.current
      const currentKey = vacancyKeyFor({
        jobDescription: now.jobDescription,
        targetRole: now.contactInfo.targetRole,
        targetCompany: now.contactInfo.targetCompany,
      })
      // Vacancy changed while generating → never save the old result to the new vacancy.
      if (currentKey !== key) return
      const current = resolveCareerEvolutionConfig(now.contactInfo.careerEvolution, now.resumeText)
      // User typed or cleared in the meantime → keep their content.
      if (current.alignmentUserCleared) return
      const replaceable =
        isAlignmentContentEmpty(current) ||
        (current.alignmentAuto?.generatedText &&
          (current.alignmentSourceText || "").trim() === current.alignmentAuto.generatedText.trim())
      if (!replaceable) return

      const carried = result.ok
        ? withCarriedAlignmentDetails(current, {
            ...current,
            alignments: result.alignments,
            alignmentSourceText: result.text,
          })
        : current
      const next: CareerEvolutionConfig = result.ok
        ? {
            ...current,
            alignments: carried.alignments,
            alignmentSourceText: carried.alignmentSourceText,
            alignmentDetailReview: carried.alignmentDetailReview,
            alignmentAuto: {
              vacancyKey: key,
              status: "done",
              generatedText: carried.alignmentSourceText || result.text,
              source: result.source,
              at: Date.now(),
            },
          }
        : {
            ...current,
            alignmentAuto: {
              vacancyKey: key,
              status: result.reason === "failed" ? "failed" : "empty",
              message: result.message,
              at: Date.now(),
            },
          }
      now.setContactInfo({ ...now.contactInfo, careerEvolution: normalizeCareerEvolutionConfig(next) })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run only when the decision changes
  }, [decisionKey])
}
