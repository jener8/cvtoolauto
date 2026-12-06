/** Import / export for training: JSON (structured backup) and Markdown (portable, e.g. ChatGPT). */

import {
  TRAINING_CATEGORIES,
  TRAINING_EXPORT_FORMAT,
  TRAINING_EXPORT_VERSION,
  trainingCategoryLabel,
  type TrainingEntry,
  type TrainingEntryInput,
  type TrainingExportFile,
} from "@/lib/cv-training/types"

export function buildTrainingJsonExport(entries: TrainingEntry[]): TrainingExportFile {
  return {
    format: TRAINING_EXPORT_FORMAT,
    version: TRAINING_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    entries,
  }
}

function roleLine(e: TrainingEntry, roleLabel: (id: string) => string): string {
  return e.scope === "roles" && e.roleCategories.length > 0
    ? ` _(only for: ${e.roleCategories.map(roleLabel).join(", ")})_`
    : ""
}

/** Readable Markdown of active training — paste into a ChatGPT project / custom instructions. */
export function buildTrainingMarkdown(
  entries: TrainingEntry[],
  options: { roleLabel?: (id: string) => string; includeInactive?: boolean } = {},
): string {
  const roleLabel = options.roleLabel ?? ((id: string) => id)
  const visible = entries.filter((e) => options.includeInactive || e.status === "active")
  const core = visible.find((e) => e.kind === "core_instructions" && e.status === "active")
  const lines: string[] = [
    "# My CV-writing training",
    "",
    `_Exported ${new Date().toISOString().slice(0, 10)}. Facts and evidence are verified by me; hypotheses are tentative. Facts always take priority over style._`,
    "",
  ]

  if (core) {
    lines.push("## Core CV-writing instructions", "", core.content.trim(), "")
  }

  for (const cat of TRAINING_CATEGORIES) {
    const items = visible.filter((e) => e.kind === "learning" && e.category === cat.id)
    if (items.length === 0) continue
    lines.push(`## ${cat.label}`, "")
    for (const e of items) {
      const app = e.details.application
      const appBits = app
        ? [app.company, app.jobTitle, app.applicationDate, app.outcome, app.interviewStage].filter(Boolean).join(" · ")
        : ""
      const sub = e.details.evidenceType || e.details.preferenceType
      lines.push(
        `### ${e.title}${sub ? ` — ${sub}` : ""}${roleLine(e, roleLabel)}`,
        ...(appBits ? [`_${appBits}_`] : []),
        "",
        e.content.trim(),
        "",
      )
    }
  }

  const roles = visible.filter((e) => e.kind === "role_category")
  if (roles.length > 0) {
    lines.push("## My custom role categories", "", ...roles.map((r) => `- ${r.title}`), "")
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n"
}

export type ParsedImport =
  | { ok: true; entries: TrainingEntryInput[] }
  | { ok: false; error: string }

/** Parse a JSON export. Imported entries keep their status except "proposed" stays proposed. */
export function parseTrainingJsonImport(text: string): ParsedImport {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, error: "This file is not valid JSON." }
  }
  const file = parsed as Partial<TrainingExportFile>
  if (file?.format !== TRAINING_EXPORT_FORMAT || !Array.isArray(file.entries)) {
    return { ok: false, error: "This is not a Train my CV Writer export file." }
  }
  const entries: TrainingEntryInput[] = []
  for (const raw of file.entries.slice(0, 2000)) {
    if (!raw || typeof raw !== "object") continue
    const e = raw as Partial<TrainingEntry>
    if (typeof e.content !== "string" && typeof e.title !== "string") continue
    entries.push({
      kind: e.kind === "core_instructions" || e.kind === "role_category" ? e.kind : "learning",
      category: typeof e.category === "string" ? e.category : "writing_preference",
      title: e.title ?? "",
      content: e.content ?? "",
      source: e.source ? `import: ${e.source}` : "import",
      sourceExcerpt: e.sourceExcerpt ?? null,
      rationale: e.rationale ?? null,
      effect: e.effect ?? null,
      scope: e.scope === "roles" ? "roles" : "global",
      roleCategories: Array.isArray(e.roleCategories) ? e.roleCategories : [],
      status: e.status === "active" || e.status === "inactive" || e.status === "proposed" ? e.status : "active",
      details: e.details && typeof e.details === "object" ? e.details : {},
      resumeVersionId: e.resumeVersionId ?? null,
    })
  }
  if (entries.length === 0) return { ok: false, error: "The file contains no training entries." }
  return { ok: true, entries }
}

export function summariseEntry(e: TrainingEntry): string {
  return `${trainingCategoryLabel(e.category)}: ${e.title}`
}

/** Normalised text key for duplicate detection. */
export function duplicateKey(e: Pick<TrainingEntry, "category" | "content">): string {
  return `${e.category}::${e.content.toLowerCase().replace(/[^a-z0-9äöüß]+/g, " ").trim().slice(0, 400)}`
}

/** Groups of active entries that look like duplicates of each other. */
export function findDuplicateGroups(entries: TrainingEntry[]): TrainingEntry[][] {
  const groups = new Map<string, TrainingEntry[]>()
  for (const e of entries) {
    if (e.kind !== "learning" || e.status === "proposed") continue
    const key = duplicateKey(e)
    if (!key.split("::")[1]) continue
    groups.set(key, [...(groups.get(key) ?? []), e])
  }
  return [...groups.values()].filter((g) => g.length > 1)
}
