/** Map EquitAI workspace applications into Application Learnings fields. */

import { getCurrentOutcome, getCurrentStage, isHired } from "@/lib/application-pipeline"
import type { JobApplication } from "@/lib/types"
import type { ApplicationDetails } from "@/lib/cv-training/types"

export type WorkspaceApplicationOption = {
  id: string
  label: string
  details: ApplicationDetails
  resumeVersionId: string | null
}

const STAGE_LABEL: Record<string, string> = {
  applied: "None",
  hr_screening: "Recruiter screen",
  hiring_manager_interview_1: "First interview",
  hiring_manager_interview_2: "Second interview",
  final_interview: "Final interview",
  offer: "Final interview",
  hired: "Final interview",
}

function outcomeLabel(job: JobApplication): string {
  if (isHired(job)) return "Accepted"
  const stage = getCurrentStage(job)
  const outcome = getCurrentOutcome(job)
  if (outcome === "withdrawn" || outcome === "declined") return "Withdrawn"
  if (outcome === "no_response") return "No response"
  if (outcome === "rejected") return stage === "applied" ? "Rejected before interview" : "Rejected after interview"
  if (stage === "offer") return "Offer"
  if (stage === "applied") return "Not yet known"
  return "Interview"
}

function isoDate(ms: number | undefined): string {
  if (!ms || !Number.isFinite(ms)) return ""
  const d = new Date(ms)
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10)
}

export function toWorkspaceApplicationOptions(
  jobs: JobApplication[],
  versions: Array<{ id: string; name: string }>,
): WorkspaceApplicationOption[] {
  const versionName = new Map(versions.map((v) => [v.id, v.name]))
  return [...jobs]
    .sort((a, b) => (b.appliedDate ?? 0) - (a.appliedDate ?? 0))
    .map((job) => {
      let stage = "None"
      let outcome = "Not yet known"
      try {
        stage = STAGE_LABEL[getCurrentStage(job)] ?? "None"
        outcome = outcomeLabel(job)
      } catch {
        // Malformed legacy pipeline — leave defaults for the user to fill in.
      }
      const resumeVersionId = job.resumeVersionId?.trim() || null
      const title = job.jobTitle?.trim() || "Untitled application"
      const company = job.company?.trim() || ""
      return {
        id: job.id,
        label: company && !title.includes(company) ? `${title} — ${company}` : title,
        resumeVersionId,
        details: {
          jobApplicationId: job.id,
          company,
          jobTitle: title,
          jobDescription: job.jobDescription ?? "",
          applicationDate: isoDate(job.appliedDate),
          cvUsed: resumeVersionId ? (versionName.get(resumeVersionId) ?? "") : "",
          outcome,
          interviewStage: stage,
        },
      }
    })
}
