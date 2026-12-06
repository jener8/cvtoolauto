/** Train my CV Writer — shared types (client + server). */

export type TrainingKind = "core_instructions" | "learning" | "role_category"

export type TrainingStatus = "proposed" | "active" | "inactive"

export type TrainingScope = "global" | "roles"

export type TrainingCategory =
  | "professional_fact"
  | "professional_evidence"
  | "writing_rule"
  | "writing_preference"
  | "role_strategy"
  | "application_feedback"
  | "application_outcome"
  | "hypothesis"
  | "confirmed_pattern"

export const TRAINING_CATEGORIES: Array<{
  id: TrainingCategory
  label: string
  hint: string
  /** Facts vs interpretations — kept visibly separate. */
  nature: "fact" | "rule" | "interpretation"
}> = [
  { id: "professional_fact", label: "Professional fact", hint: "Verifiable facts: roles, dates, qualifications.", nature: "fact" },
  { id: "professional_evidence", label: "Professional evidence", hint: "Achievements, projects, metrics and outcomes you can back up.", nature: "fact" },
  { id: "writing_rule", label: "Writing rule", hint: "Firm rules the writer must follow.", nature: "rule" },
  { id: "writing_preference", label: "Writing preference", hint: "Tone, length, structure and style choices.", nature: "rule" },
  { id: "role_strategy", label: "Role-specific strategy", hint: "How to position you for a type of role.", nature: "rule" },
  { id: "application_feedback", label: "Application feedback", hint: "What recruiters or interviewers said.", nature: "fact" },
  { id: "application_outcome", label: "Application outcome", hint: "What happened with an application.", nature: "fact" },
  { id: "hypothesis", label: "Hypothesis", hint: "A possible pattern — not yet confirmed.", nature: "interpretation" },
  { id: "confirmed_pattern", label: "Confirmed pattern", hint: "A pattern you have confirmed across several applications.", nature: "interpretation" },
]

export function trainingCategoryLabel(id: string): string {
  return TRAINING_CATEGORIES.find((c) => c.id === id)?.label ?? id
}

export function isTrainingCategory(value: unknown): value is TrainingCategory {
  return typeof value === "string" && TRAINING_CATEGORIES.some((c) => c.id === value)
}

export const EVIDENCE_TYPES = [
  "Project",
  "Achievement",
  "Responsibility",
  "Qualification",
  "Skill",
  "Metric",
  "Business outcome",
  "Stakeholder influence",
  "Leadership experience",
  "Strategic contribution",
] as const

export const PREFERENCE_TYPES = [
  "Tone of voice",
  "CV length",
  "Profile structure",
  "Bullet-point structure",
  "Level of detail",
  "Language preferences",
  "Words and phrases to avoid",
  "How to demonstrate seniority",
  "How to describe my AI experience",
  "Formatting preferences",
] as const

export const APPLICATION_OUTCOMES = [
  "Not yet known",
  "No response",
  "Rejected before interview",
  "Interview",
  "Rejected after interview",
  "Offer",
  "Accepted",
  "Withdrawn",
] as const

export const INTERVIEW_STAGES = [
  "None",
  "Recruiter screen",
  "First interview",
  "Second interview",
  "Case / task",
  "Final interview",
] as const

export const BUILT_IN_ROLE_CATEGORIES: Array<{ id: string; label: string; keywords: string[] }> = [
  { id: "ux-strategy", label: "UX Strategy", keywords: ["ux strategy", "experience strategy", "design strategy", "ux strategist"] },
  { id: "ux-research", label: "UX Research", keywords: ["ux research", "user research", "researcher", "usability"] },
  { id: "product-design", label: "Product Design", keywords: ["product design", "product designer", "interaction design", "ui design"] },
  { id: "design-leadership", label: "Design Leadership", keywords: ["head of design", "design director", "design lead", "design manager", "vp design", "design leadership"] },
  { id: "ai-adoption", label: "AI Adoption", keywords: ["ai adoption", "adopt ai", "ai literacy", "ai rollout"] },
  { id: "ai-enablement", label: "AI Enablement", keywords: ["ai enablement", "enablement", "ai champion", "copilot"] },
  { id: "ai-transformation", label: "AI Transformation", keywords: ["ai transformation", "digital transformation", "ai strategy", "transformation"] },
  { id: "responsible-ai", label: "Responsible AI", keywords: ["responsible ai", "ai ethics", "trustworthy ai", "fairness"] },
  { id: "ai-governance", label: "AI Governance", keywords: ["ai governance", "ai act", "governance", "risk management", "compliance"] },
  { id: "accessibility", label: "Accessibility", keywords: ["accessibility", "wcag", "a11y", "inclusive design", "barrierefrei"] },
  { id: "other", label: "Other / custom role", keywords: [] },
]

export type RoleCategoryOption = { id: string; label: string; keywords: string[]; custom?: boolean }

export type ApplicationDetails = {
  /** Linked EquitAI workspace application, when picked from the workspace. */
  jobApplicationId?: string
  company?: string
  jobTitle?: string
  jobDescription?: string
  cvUsed?: string
  applicationDate?: string
  outcome?: string
  interviewStage?: string
  recruiterFeedback?: string
  interviewFeedback?: string
  rejectionReason?: string
  reflections?: string
}

export type TrainingDetails = {
  evidenceType?: string
  preferenceType?: string
  application?: ApplicationDetails
  /** Role-category keywords (kind = role_category). */
  keywords?: string[]
  /** Core instructions version number. */
  version?: number
  /** Id of an active entry this proposal may duplicate or conflict with. */
  relatedEntryId?: string
  relation?: "duplicate" | "conflict" | "update"
}

export type TrainingEntry = {
  id: string
  kind: TrainingKind
  category: TrainingCategory | string
  title: string
  content: string
  source: string
  sourceExcerpt?: string | null
  rationale?: string | null
  effect?: string | null
  scope: TrainingScope
  roleCategories: string[]
  status: TrainingStatus
  details: TrainingDetails
  resumeVersionId?: string | null
  createdAt: string
  updatedAt: string
}

export type TrainingEntryInput = Partial<
  Omit<TrainingEntry, "id" | "createdAt" | "updatedAt">
> & { kind?: TrainingKind }

/** Report shown under "How your training was applied". Never part of the exported CV. */
export type TrainingAppliedReport = {
  positioning: string
  hiringCriteria: string[]
  roleCategories: string[]
  evidenceSelected: Array<{ id: string; title: string }>
  writingRulesApplied: Array<{ id: string; title: string }>
  applicationLearningsApplied: Array<{ id: string; title: string }>
  evidenceGaps: string[]
  claimsToVerify: string[]
  usedCoreInstructions: boolean
  /** True when the AI analysis step failed and keyword ranking was used instead. */
  fallbackSelection?: boolean
}

export type ProposedLearning = {
  title: string
  category: TrainingCategory
  content: string
  sourceExcerpt: string
  rationale: string
  effect: string
  scope: TrainingScope
  roleCategories: string[]
  details?: TrainingDetails
}

export const TRAINING_EXPORT_FORMAT = "equitai-cv-training"
export const TRAINING_EXPORT_VERSION = 1

export type TrainingExportFile = {
  format: typeof TRAINING_EXPORT_FORMAT
  version: number
  exportedAt: string
  entries: TrainingEntry[]
}
