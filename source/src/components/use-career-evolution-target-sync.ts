"use client";

import { useEffect, useRef } from "react";
import { enrichCareerEvolutionTarget } from "@/app/actions/career-evolution-target";
import {
  evidenceLinesForMilestone,
  normalizeCareerEvolutionConfig,
  timelineStagesForTarget,
  resolveCareerEvolutionConfig,
  syncCareerEvolutionTarget,
  type CareerEvolutionConfig,
} from "@/lib/career-evolution";

type ContactInfoLike = {
  careerEvolution?: CareerEvolutionConfig;
  targetRole?: string;
  targetCompany?: string;
  language?: "en" | "de";
};

/**
 * Keeps the Career Evolution target node in step with the vacancy attached to this CV.
 * - Vacancy changes → title / employer rebuilt immediately (deterministic, verbatim).
 * - Then the connection + contribution are written once per vacancy from the CV's evidence.
 * - No vacancy → node removed. Hand-edited targets are left alone.
 */
export function useCareerEvolutionTargetSync<T extends ContactInfoLike>(input: {
  contactInfo: T;
  setContactInfo: (next: T) => void;
  resumeText: string;
  jobDescription?: string;
  /** Override the AI step (tests / previews). Defaults to the server action. */
  enrich?: typeof enrichCareerEvolutionTarget;
}) {
  const { contactInfo, setContactInfo, resumeText, jobDescription } = input;
  const enrich = input.enrich ?? enrichCareerEvolutionTarget;
  const latest = useRef(input);
  latest.current = input;
  const enrichingKey = useRef<string | null>(null);
  const language: "en" | "de" = contactInfo.language === "de" ? "de" : "en";

  // 1) Deterministic sync (title, employer, anchor).
  useEffect(() => {
    if (contactInfo.careerEvolution == null) return;
    const config = resolveCareerEvolutionConfig(
      contactInfo.careerEvolution,
      resumeText,
    );
    const { config: next, changed } = syncCareerEvolutionTarget(
      config,
      {
        jobDescription,
        targetRole: contactInfo.targetRole,
        targetCompany: contactInfo.targetCompany,
      },
      language,
    );
    if (!changed) return;
    setContactInfo({
      ...contactInfo,
      careerEvolution: normalizeCareerEvolutionConfig(next),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run only when the vacancy or graph changes
  }, [
    contactInfo.careerEvolution,
    contactInfo.targetRole,
    contactInfo.targetCompany,
    jobDescription,
    language,
  ]);

  // 2) Evidence notes, connection + contribution (once per vacancy and set of shown stations).
  const target = contactInfo.careerEvolution?.target;
  const stageIds = contactInfo.careerEvolution
    ? timelineStagesForTarget(contactInfo.careerEvolution)
        .map((m) => m.id)
        .join(",")
    : "";
  useEffect(() => {
    if (!target || target.origin !== "auto") return;
    if (!jobDescription?.trim()) return;
    const notedIds = (target.notedMilestoneIds || []).join(",");
    if (target.enriched && notedIds === stageIds) return;
    const runKey = `${target.vacancyKey}|${stageIds}`;
    if (enrichingKey.current === runKey) return;
    // Debounce: wait until the timeline stops changing (e.g. while typing Graph text).
    const timer = window.setTimeout(() => {
      enrichingKey.current = runKey;
      const stages = timelineStagesForTarget(
        latest.current.contactInfo.careerEvolution!,
      );
      void enrich({
        language,
        title: target.title,
        employer: target.employer,
        jobDescription,
        fromNodeId: target.fromMilestoneId,
        nodes: stages.map((m) => ({
          id: m.id,
          title: m.officialTitle || m.label,
          employer: m.description?.split(" · ")[1],
          evidence: evidenceLinesForMilestone(resumeText, m),
        })),
      })
        // A failed request (network, or a page left open across a deploy) must never
        // take the page down: fall back to the grounded text already on the node.
        .catch((err: unknown) => ({
          ok: false as const,
          error: err instanceof Error ? err.message : "Request failed",
        }))
        .then((result) => {
        const now = latest.current.contactInfo;
        const current = now.careerEvolution;
        // Vacancy or timeline may have changed while waiting — only apply to the same run.
        if (!current?.target || current.target.vacancyKey !== target.vacancyKey)
          return;
        if (current.target.origin !== "auto") return;
        const currentStageIds = timelineStagesForTarget(current)
          .map((m) => m.id)
          .join(",");
        if (currentStageIds !== stageIds) return;
        const notes = result.ok ? result.notes : {};
        const milestones = current.milestones.map((m) => {
          if (
            !stages.some((s) => s.id === m.id) ||
            m.evidenceNoteOrigin === "user"
          )
            return m;
          const note = notes[m.id];
          return note
            ? { ...m, evidenceNote: note, evidenceNoteOrigin: "auto" as const }
            : { ...m, evidenceNote: undefined, evidenceNoteOrigin: undefined };
        });
        const nextTarget = {
          ...current.target,
          ...(result.ok
            ? {
                connectionLabel:
                  result.connectionLabel || current.target.connectionLabel,
                contribution:
                  result.contribution || current.target.contribution,
              }
            : {}),
          // Done for this vacancy + stations (failures keep the grounded fallback; no retry loop).
          enriched: true,
          notedMilestoneIds: stages.map((m) => m.id),
        };
        latest.current.setContactInfo({
          ...now,
          careerEvolution: normalizeCareerEvolutionConfig({
            ...current,
            milestones,
            target: nextTarget,
          }),
        });
      });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    target?.vacancyKey,
    target?.enriched,
    target?.origin,
    stageIds,
    jobDescription,
    language,
  ]);
}
