"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Copy, Download, Plus, Upload } from "lucide-react"
import { usePageTitle } from "@/hooks/use-page-title"
import { pageTitleForSection } from "@/lib/workspace-shell-copy"
import { downloadTextFile, trainingApi, TrainingApiError } from "@/lib/cv-training/client"
import {
  buildTrainingJsonExport,
  buildTrainingMarkdown,
  findDuplicateGroups,
  parseTrainingJsonImport,
} from "@/lib/cv-training/export"
import { roleCategoryLabel, roleCategoryOptions } from "@/lib/cv-training/selection"
import {
  EVIDENCE_TYPES,
  PREFERENCE_TYPES,
  TRAINING_CATEGORIES,
  trainingCategoryLabel,
  type TrainingEntry,
  type TrainingEntryInput,
} from "@/lib/cv-training/types"
import { AddTrainingDialog } from "@/components/train-cv-writer/add-training-dialog"
import {
  TrainingEntryDialog,
  type EntryDraft,
  type ResumeOption,
} from "@/components/train-cv-writer/training-entry-dialog"
import { toWorkspaceApplicationOptions } from "@/lib/cv-training/workspace-application"
import type { JobApplication } from "@/lib/types"
import "./train-cv-writer.css"

type TabId = "overview" | "evidence" | "preferences" | "applications" | "all"

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "evidence", label: "My Professional Evidence" },
  { id: "preferences", label: "Writing Preferences" },
  { id: "applications", label: "Application Learnings" },
  { id: "all", label: "All training" },
]

const APPLICATION_CATEGORIES = ["application_feedback", "application_outcome"]
const EVIDENCE_CATEGORIES = ["professional_evidence", "professional_fact"]

function formatDate(iso?: string | null): string {
  if (!iso) return "—"
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
}

function natureClass(category: string): string {
  const nature = TRAINING_CATEGORIES.find((c) => c.id === category)?.nature
  return nature ? `tcw-chip tcw-chip--${nature}` : "tcw-chip"
}

export function TrainCvWriterPage({
  versions = [],
  jobApplications = [],
}: {
  versions?: Array<{ id: string; name: string }>
  jobApplications?: JobApplication[]
}) {
  usePageTitle(pageTitleForSection("trainCvWriter"))

  const [entries, setEntries] = useState<TrainingEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<{ message: string; code?: string } | null>(null)
  const [tab, setTab] = useState<TabId>("overview")
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | null>(null)

  const [coreDraft, setCoreDraft] = useState("")
  const [coreDirty, setCoreDirty] = useState(false)
  const [savingCore, setSavingCore] = useState(false)
  const [showVersions, setShowVersions] = useState(false)

  const [addOpen, setAddOpen] = useState(false)
  const [editDraft, setEditDraft] = useState<EntryDraft | null>(null)
  const [editTitle, setEditTitle] = useState("")
  const [savingEntry, setSavingEntry] = useState(false)
  const [newRole, setNewRole] = useState("")

  const [query, setQuery] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [roleFilter, setRoleFilter] = useState("")
  const importRef = useRef<HTMLInputElement>(null)

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 3000)
  }, [])

  const reportError = useCallback(
    (e: unknown) => {
      if (e instanceof TrainingApiError && (e.code === "table_missing" || e.code === "not_configured")) {
        setLoadError({ message: e.message, code: e.code })
        return
      }
      showToast(e instanceof Error ? e.message : "Something went wrong.")
    },
    [showToast],
  )

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const list = await trainingApi.list()
      setEntries(list)
      setLoadError(null)
      const core = list.find((e) => e.kind === "core_instructions" && e.status === "active")
      setCoreDraft(core?.content ?? "")
      setCoreDirty(false)
    } catch (e) {
      setLoadError({
        message: e instanceof Error ? e.message : "Could not load your training.",
        code: e instanceof TrainingApiError ? e.code : undefined,
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current)
    }
  }, [load])

  const roleOptions = useMemo(() => roleCategoryOptions(entries), [entries])
  const roleLabel = useCallback((id: string) => roleCategoryLabel(id, roleOptions), [roleOptions])
  const resumes: ResumeOption[] = useMemo(
    () => versions.map((v) => ({ id: v.id, name: v.name || "Untitled CV" })),
    [versions],
  )

  const applicationOptions = useMemo(
    () => toWorkspaceApplicationOptions(jobApplications, versions),
    [jobApplications, versions],
  )

  const coreVersions = useMemo(
    () =>
      entries
        .filter((e) => e.kind === "core_instructions")
        .sort((a, b) => (b.details.version ?? 0) - (a.details.version ?? 0)),
    [entries],
  )
  const activeCore = coreVersions.find((e) => e.status === "active") ?? null
  const learnings = useMemo(() => entries.filter((e) => e.kind === "learning"), [entries])
  const customRoles = useMemo(() => entries.filter((e) => e.kind === "role_category"), [entries])
  const duplicateGroups = useMemo(() => findDuplicateGroups(learnings), [learnings])
  const duplicateIds = useMemo(() => new Set(duplicateGroups.flat().map((e) => e.id)), [duplicateGroups])

  const upsertLocal = (list: TrainingEntry[]) =>
    setEntries((prev) => {
      const map = new Map(prev.map((e) => [e.id, e]))
      for (const e of list) map.set(e.id, e)
      return [...map.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    })

  // ── Core instructions ────────────────────────────────────────────────
  const saveCore = async () => {
    setSavingCore(true)
    try {
      await trainingApi.saveCore(coreDraft, activeCore ? "edited in app" : "pasted")
      await load()
      showToast("Core instructions saved as a new version")
    } catch (e) {
      reportError(e)
    } finally {
      setSavingCore(false)
    }
  }

  const restoreCore = async (id: string) => {
    if (coreDirty && !window.confirm("Discard your unsaved changes and restore this version?")) return
    try {
      await trainingApi.activateCore(id)
      await load()
      showToast("Version restored as active instructions")
    } catch (e) {
      reportError(e)
    }
  }

  const clearCore = async () => {
    if (
      !window.confirm(
        "Stop using these instructions for new CVs? They stay in version history, where you can restore or delete them.",
      )
    )
      return
    try {
      await trainingApi.clearCore()
      await load()
      setShowVersions(true)
      showToast("Instructions cleared — new CVs no longer use them")
    } catch (e) {
      reportError(e)
    }
  }

  const deleteCoreVersion = async (version: TrainingEntry) => {
    if (
      !window.confirm(
        `Permanently delete version v${version.details.version ?? "?"}? This cannot be undone.${
          version.status === "active" ? " It is the active version, so new CVs will stop using it." : ""
        }`,
      )
    )
      return
    try {
      await trainingApi.remove(version.id)
      await load()
      showToast(`Version v${version.details.version ?? "?"} deleted`)
    } catch (e) {
      reportError(e)
    }
  }

  // ── Entries ──────────────────────────────────────────────────────────
  const openNew = (category: string, details: EntryDraft["details"] = {}, title = "Add training") => {
    setEditTitle(title)
    setEditDraft({
      kind: "learning",
      category,
      title: "",
      content: "",
      source: "manual",
      scope: "global",
      roleCategories: [],
      status: "active",
      details,
    })
  }

  const openEdit = (entry: TrainingEntry) => {
    setEditTitle("Edit training")
    setEditDraft({ ...entry })
  }

  const saveEntry = async (draft: EntryDraft) => {
    const existing = draft.id ? entries.find((e) => e.id === draft.id) : undefined
    if (
      existing &&
      existing.category === "professional_fact" &&
      existing.content.trim() !== (draft.content ?? "").trim() &&
      !window.confirm("You are changing a professional fact. Replace the stored fact with your edit?")
    ) {
      return
    }
    setSavingEntry(true)
    try {
      const app = draft.details?.application
      const title =
        draft.title?.trim() ||
        (app ? [app.jobTitle, app.company].filter(Boolean).join(" — ") : "") ||
        (draft.content ?? "").trim().slice(0, 70)
      const payload: TrainingEntryInput = {
        category: draft.category,
        title,
        content: draft.content ?? "",
        scope: draft.scope,
        roleCategories: draft.scope === "roles" ? draft.roleCategories : [],
        status: draft.status,
        details: draft.details,
        resumeVersionId: draft.resumeVersionId ?? null,
      }
      if (draft.id) {
        upsertLocal([await trainingApi.update(draft.id, payload)])
      } else {
        upsertLocal(await trainingApi.create([{ ...payload, kind: "learning", source: "manual" }]))
      }
      setEditDraft(null)
      showToast("Training saved")
    } catch (e) {
      reportError(e)
    } finally {
      setSavingEntry(false)
    }
  }

  const toggleActive = async (entry: TrainingEntry) => {
    try {
      upsertLocal([
        await trainingApi.update(entry.id, { status: entry.status === "active" ? "inactive" : "active" }),
      ])
    } catch (e) {
      reportError(e)
    }
  }

  const removeEntry = async (entry: TrainingEntry) => {
    if (!window.confirm(`Delete "${entry.title || "this entry"}"? This cannot be undone.`)) return
    try {
      await trainingApi.remove(entry.id)
      setEntries((prev) => prev.filter((e) => e.id !== entry.id))
      showToast("Deleted")
    } catch (e) {
      reportError(e)
    }
  }

  const addRole = async () => {
    const name = newRole.trim()
    if (!name) return
    if (roleOptions.some((r) => r.label.toLowerCase() === name.toLowerCase())) {
      showToast("That role category already exists")
      return
    }
    try {
      upsertLocal(
        await trainingApi.create([
          { kind: "role_category", category: "role_strategy", title: name, content: "", status: "active" },
        ]),
      )
      setNewRole("")
    } catch (e) {
      reportError(e)
    }
  }

  // ── Import / export ─────────────────────────────────────────────────
  const stamp = () => new Date().toISOString().slice(0, 10)
  const exportJson = () =>
    downloadTextFile(
      `cv-training-${stamp()}.json`,
      JSON.stringify(buildTrainingJsonExport(entries), null, 2),
      "application/json",
    )
  const exportMarkdown = () =>
    downloadTextFile(`cv-training-${stamp()}.md`, buildTrainingMarkdown(entries, { roleLabel }), "text/markdown")
  const copyActive = async () => {
    try {
      await navigator.clipboard.writeText(buildTrainingMarkdown(entries, { roleLabel }))
      showToast("Active training copied — paste it into ChatGPT or another tool")
    } catch {
      showToast("Could not copy — use Export Markdown instead")
    }
  }

  const importInputs = async (inputs: TrainingEntryInput[]) => {
    await trainingApi.create(inputs)
    await load()
  }

  const importFile = async (file: File) => {
    const parsed = parseTrainingJsonImport(await file.text())
    if (!parsed.ok) {
      showToast(parsed.error)
      return
    }
    if (
      !window.confirm(
        `Import ${parsed.entries.length} entries? They are added next to your current training — nothing is overwritten.`,
      )
    )
      return
    try {
      await importInputs(parsed.entries)
      showToast(`Imported ${parsed.entries.length} entries`)
    } catch (e) {
      reportError(e)
    }
  }

  // ── Filtering ───────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return learnings.filter((e) => {
      if (categoryFilter && e.category !== categoryFilter) return false
      if (statusFilter && e.status !== statusFilter) return false
      if (roleFilter === "global" && e.scope !== "global") return false
      if (roleFilter && roleFilter !== "global" && !e.roleCategories.includes(roleFilter)) return false
      if (!q) return true
      return `${e.title} ${e.content} ${e.source} ${JSON.stringify(e.details.application ?? {})}`
        .toLowerCase()
        .includes(q)
    })
  }, [learnings, query, categoryFilter, statusFilter, roleFilter])

  const count = (cats: string[]) => learnings.filter((e) => cats.includes(e.category) && e.status === "active").length

  // ── Rendering helpers ───────────────────────────────────────────────
  const renderEntryItem = (entry: TrainingEntry) => {
    const app = entry.details.application
    const related = entry.details.relatedEntryId
      ? entries.find((e) => e.id === entry.details.relatedEntryId)
      : null
    return (
      <li key={entry.id} className="tcw-item" data-status={entry.status}>
        <div className="tcw-item__head">
          <div>
            <p className="tcw-item__title">{entry.title || trainingCategoryLabel(entry.category)}</p>
            {app ? (
              <p className="tcw-meta">
                {[app.company, app.jobTitle, app.applicationDate, app.outcome, app.interviewStage]
                  .filter(Boolean)
                  .join(" · ")}
                {app.cvUsed ? ` · CV: ${app.cvUsed}` : ""}
              </p>
            ) : null}
          </div>
          <div className="tcw-item__actions">
            <button type="button" className="tcw-btn tcw-btn--small" onClick={() => openEdit(entry)}>
              Edit
            </button>
            <button type="button" className="tcw-btn tcw-btn--small" onClick={() => void toggleActive(entry)}>
              {entry.status === "active" ? "Deactivate" : "Activate"}
            </button>
            <button
              type="button"
              className="tcw-btn tcw-btn--small tcw-btn--danger"
              onClick={() => void removeEntry(entry)}
            >
              Delete
            </button>
          </div>
        </div>
        {entry.content ? <p className="tcw-item__content">{entry.content}</p> : null}
        <div className="tcw-chips">
          <span className={natureClass(entry.category)}>{trainingCategoryLabel(entry.category)}</span>
          {entry.details.evidenceType ? <span className="tcw-chip">{entry.details.evidenceType}</span> : null}
          {entry.details.preferenceType ? <span className="tcw-chip">{entry.details.preferenceType}</span> : null}
          <span className="tcw-chip">
            {entry.scope === "roles" && entry.roleCategories.length
              ? entry.roleCategories.map(roleLabel).join(", ")
              : "All CVs"}
          </span>
          {entry.status !== "active" ? (
            <span className={`tcw-chip tcw-chip--status-${entry.status}`}>
              {entry.status === "inactive" ? "Inactive" : "Proposed"}
            </span>
          ) : null}
          {duplicateIds.has(entry.id) ? <span className="tcw-chip tcw-chip--warn">Possible duplicate</span> : null}
          {related && entry.details.relation === "conflict" ? (
            <span className="tcw-chip tcw-chip--warn">Conflicts with: {related.title}</span>
          ) : null}
          <span className="tcw-chip">Source: {entry.source}</span>
          <span className="tcw-chip">Added {formatDate(entry.createdAt)}</span>
        </div>
      </li>
    )
  }

  const renderEntryList = (list: TrainingEntry[], empty: string) =>
    list.length === 0 ? (
      empty ? <div className="tcw-empty">{empty}</div> : null
    ) : (
      <ul className="tcw-list">{list.map((e) => renderEntryItem(e))}</ul>
    )

  const tableMissing = loadError?.code === "table_missing"

  return (
    <div className="tcw-page">
      <header className="tcw-page__header">
        <div>
          <h1 className="tcw-page__title">Train my CV Writer</h1>
          <p className="tcw-page__subtitle">
            Teach your CV writer about your experience, how you like to write and what you learn from applications.
            Approved training is applied to every new CV — facts always come first.
          </p>
        </div>
        <div className="tcw-page__header-actions">
          <button
            type="button"
            className="tcw-btn tcw-btn--primary"
            onClick={() => setAddOpen(true)}
            disabled={Boolean(loadError)}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Add Training
          </button>
        </div>
      </header>

      {loadError ? (
        <div className={`tcw-banner${tableMissing ? "" : " tcw-banner--error"}`} role="alert">
          {tableMissing ? (
            <>
              <strong>Training storage needs a one-time setup.</strong> Run{" "}
              <code>scripts/026_cv_training.sql</code> in the Supabase SQL editor, then reload this page. Your
              existing CVs are not affected.
            </>
          ) : (
            loadError.message
          )}
        </div>
      ) : null}

      <div className="tcw-tabs" role="tablist" aria-label="Training sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            className="tcw-tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? <p className="tcw-meta">Loading your training…</p> : null}

      {!loading && tab === "overview" ? (
        <>
          <div className="tcw-stats">
            <button type="button" className="tcw-stat" onClick={() => setTab("evidence")}>
              <span className="tcw-stat__value">{count(EVIDENCE_CATEGORIES)}</span>
              <span className="tcw-stat__label">Evidence & facts</span>
            </button>
            <button type="button" className="tcw-stat" onClick={() => setTab("preferences")}>
              <span className="tcw-stat__value">{count(["writing_preference", "writing_rule"])}</span>
              <span className="tcw-stat__label">Writing rules & preferences</span>
            </button>
            <button type="button" className="tcw-stat" onClick={() => setTab("applications")}>
              <span className="tcw-stat__value">{count(APPLICATION_CATEGORIES)}</span>
              <span className="tcw-stat__label">Application learnings</span>
            </button>
            <button type="button" className="tcw-stat" onClick={() => setTab("all")}>
              <span className="tcw-stat__value">{learnings.length}</span>
              <span className="tcw-stat__label">All training entries</span>
            </button>
          </div>

          <div className="tcw-stack">
            <section className="tcw-card" aria-labelledby="core-heading">
              <div className="tcw-card__head">
                <div>
                  <h2 id="core-heading" className="tcw-card__title">
                    Core CV Writing Instructions
                  </h2>
                  <p className="tcw-card__copy">
                    Paste comprehensive instructions from ChatGPT or a career coach. The active version is applied to
                    every future CV.
                  </p>
                </div>
                <p className="tcw-meta">
                  {activeCore
                    ? `v${activeCore.details.version ?? 1} · last updated ${formatDate(activeCore.updatedAt)}`
                    : "Not set yet"}
                </p>
              </div>
              <textarea
                className="tcw-textarea tcw-textarea--core"
                aria-label="Core CV writing instructions"
                value={coreDraft}
                onChange={(e) => {
                  setCoreDraft(e.target.value)
                  setCoreDirty(true)
                }}
                placeholder="e.g. Always open with a three-line profile that names my specialism…"
                disabled={Boolean(loadError)}
              />
              <div className="tcw-row" style={{ marginTop: "0.75rem", justifyContent: "space-between" }}>
                <button
                  type="button"
                  className="tcw-btn tcw-btn--small tcw-btn--ghost"
                  onClick={() => setShowVersions((v) => !v)}
                  disabled={coreVersions.length === 0}
                >
                  Version history ({coreVersions.length})
                </button>
                <div className="tcw-row">
                  {activeCore && !coreDirty ? (
                    <button type="button" className="tcw-btn tcw-btn--danger" onClick={() => void clearCore()}>
                      Clear instructions
                    </button>
                  ) : null}
                  {coreDirty ? (
                    <button
                      type="button"
                      className="tcw-btn"
                      onClick={() => {
                        setCoreDraft(activeCore?.content ?? "")
                        setCoreDirty(false)
                      }}
                    >
                      Discard changes
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="tcw-btn tcw-btn--primary"
                    disabled={!coreDirty || !coreDraft.trim() || savingCore}
                    onClick={() => void saveCore()}
                  >
                    {savingCore ? "Saving…" : activeCore ? "Save as new version" : "Save instructions"}
                  </button>
                </div>
              </div>
              {showVersions ? (
                <ul className="tcw-versions">
                  {coreVersions.map((v) => (
                    <li key={v.id}>
                      <span>
                        <strong>v{v.details.version ?? "?"}</strong> · {formatDate(v.createdAt)} ·{" "}
                        {v.content.trim().slice(0, 90)}
                        {v.content.length > 90 ? "…" : ""}
                      </span>
                      <span className="tcw-row">
                        {v.status === "active" ? (
                          <span className="tcw-chip tcw-chip--fact">Active</span>
                        ) : (
                          <button
                            type="button"
                            className="tcw-btn tcw-btn--small"
                            onClick={() => void restoreCore(v.id)}
                          >
                            Restore
                          </button>
                        )}
                        <button
                          type="button"
                          className="tcw-btn tcw-btn--small tcw-btn--danger"
                          onClick={() => void deleteCoreVersion(v)}
                        >
                          Delete
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>

            <div className="tcw-grid tcw-grid--2">
              <section className="tcw-card" aria-labelledby="roles-heading">
                <h2 id="roles-heading" className="tcw-card__title">
                  Role categories
                </h2>
                <p className="tcw-card__copy">
                  Training can apply to all CVs or only to some role types. Relevant role training is picked up from
                  the job description.
                </p>
                <div className="tcw-chips">
                  {roleOptions.map((r) => {
                    const custom = customRoles.find((c) => c.title === r.id)
                    return (
                      <span key={r.id} className="tcw-chip">
                        {r.label}
                        {custom ? (
                          <button
                            type="button"
                            className="tcw-btn--ghost"
                            aria-label={`Remove ${r.label}`}
                            style={{ border: 0, background: "none", cursor: "pointer", padding: 0 }}
                            onClick={() => void removeEntry(custom)}
                          >
                            ×
                          </button>
                        ) : null}
                      </span>
                    )
                  })}
                </div>
                <div className="tcw-row" style={{ marginTop: "0.75rem" }}>
                  <input
                    className="tcw-input"
                    style={{ flex: 1, minWidth: "10rem" }}
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value)}
                    placeholder="Add a role category, e.g. Service Design"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void addRole()
                    }}
                  />
                  <button type="button" className="tcw-btn" onClick={() => void addRole()} disabled={!newRole.trim()}>
                    Add
                  </button>
                </div>
              </section>

              <section className="tcw-card" aria-labelledby="backup-heading">
                <h2 id="backup-heading" className="tcw-card__title">
                  Import, export & backup
                </h2>
                <p className="tcw-card__copy">
                  JSON is a full backup you can import again. Markdown is readable and works in your ChatGPT CV Space.
                </p>
                <div className="tcw-row" style={{ marginTop: "0.75rem" }}>
                  <button type="button" className="tcw-btn" onClick={exportJson} disabled={entries.length === 0}>
                    <Download className="h-4 w-4" aria-hidden />
                    Export JSON
                  </button>
                  <button type="button" className="tcw-btn" onClick={exportMarkdown} disabled={entries.length === 0}>
                    <Download className="h-4 w-4" aria-hidden />
                    Export Markdown
                  </button>
                  <button type="button" className="tcw-btn" onClick={() => void copyActive()} disabled={entries.length === 0}>
                    <Copy className="h-4 w-4" aria-hidden />
                    Copy active training
                  </button>
                  <button
                    type="button"
                    className="tcw-btn"
                    onClick={() => importRef.current?.click()}
                    disabled={Boolean(loadError)}
                  >
                    <Upload className="h-4 w-4" aria-hidden />
                    Import JSON
                  </button>
                  <input
                    ref={importRef}
                    type="file"
                    hidden
                    accept=".json,application/json"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void importFile(f)
                      e.target.value = ""
                    }}
                  />
                </div>
                <p className="tcw-hint" style={{ marginTop: "0.6rem" }}>
                  To bring in instructions from ChatGPT, use Add Training and paste them — you review each learning
                  first.
                </p>
              </section>
            </div>
          </div>
        </>
      ) : null}

      {!loading && tab === "evidence" ? (
        <section className="tcw-card tcw-stack" aria-labelledby="evidence-heading">
          <div className="tcw-card__head">
            <div>
              <h2 id="evidence-heading" className="tcw-card__title">
                My Professional Evidence
              </h2>
              <p className="tcw-card__copy">
                Projects, achievements, metrics and outcomes you can back up. Verified evidence can be used in CVs even
                if it is not in the CV you start from.
              </p>
            </div>
            <div className="tcw-row">
              <button
                type="button"
                className="tcw-btn"
                onClick={() => openNew("professional_fact", {}, "Add professional fact")}
              >
                Add fact
              </button>
              <button
                type="button"
                className="tcw-btn tcw-btn--primary"
                onClick={() => openNew("professional_evidence", { evidenceType: EVIDENCE_TYPES[1] }, "Add evidence")}
              >
                <Plus className="h-4 w-4" aria-hidden />
                Add evidence
              </button>
            </div>
          </div>
          {[...EVIDENCE_TYPES, "Other"].map((type) => {
            const list = learnings.filter(
              (e) =>
                e.category === "professional_evidence" &&
                (type === "Other"
                  ? !EVIDENCE_TYPES.includes((e.details.evidenceType ?? "") as (typeof EVIDENCE_TYPES)[number])
                  : e.details.evidenceType === type),
            )
            if (list.length === 0) return null
            return (
              <div key={type}>
                <p className="tcw-label" style={{ marginBottom: "0.4rem" }}>
                  {type}
                </p>
                {renderEntryList(list, "")}
              </div>
            )
          })}
          <div>
            <p className="tcw-label" style={{ marginBottom: "0.4rem" }}>
              Professional facts
            </p>
            {renderEntryList(learnings.filter((e) => e.category === "professional_fact"), "No facts yet. Facts are verifiable details such as roles, dates and qualifications.")}
          </div>
          {learnings.every((e) => e.category !== "professional_evidence") ? (
            <div className="tcw-empty">No evidence yet. Add it here or through Add Training.</div>
          ) : null}
        </section>
      ) : null}

      {!loading && tab === "preferences" ? (
        <section className="tcw-card tcw-stack" aria-labelledby="prefs-heading">
          <div className="tcw-card__head">
            <div>
              <h2 id="prefs-heading" className="tcw-card__title">
                Writing Preferences
              </h2>
              <p className="tcw-card__copy">
                How you want your CVs to read. Rules are firm; preferences guide style and never override facts.
              </p>
            </div>
            <button type="button" className="tcw-btn" onClick={() => openNew("writing_rule", {}, "Add writing rule")}>
              Add rule
            </button>
          </div>
          {PREFERENCE_TYPES.map((type) => {
            const list = learnings.filter(
              (e) => e.category === "writing_preference" && e.details.preferenceType === type,
            )
            return (
              <div key={type}>
                <div className="tcw-row" style={{ justifyContent: "space-between", marginBottom: "0.4rem" }}>
                  <p className="tcw-label">{type}</p>
                  <button
                    type="button"
                    className="tcw-btn tcw-btn--small tcw-btn--ghost"
                    onClick={() => openNew("writing_preference", { preferenceType: type }, `Add: ${type}`)}
                  >
                    <Plus className="h-4 w-4" aria-hidden />
                    Add
                  </button>
                </div>
                {renderEntryList(list, "")}
              </div>
            )
          })}
          <div>
            <p className="tcw-label" style={{ marginBottom: "0.4rem" }}>
              Writing rules and other preferences
            </p>
            {renderEntryList(learnings.filter(
                (e) =>
                  e.category === "writing_rule" ||
                  e.category === "role_strategy" ||
                  (e.category === "writing_preference" &&
                    !PREFERENCE_TYPES.includes((e.details.preferenceType ?? "") as (typeof PREFERENCE_TYPES)[number])),
              ), "No other rules yet.")}
          </div>
        </section>
      ) : null}

      {!loading && tab === "applications" ? (
        <section className="tcw-card tcw-stack" aria-labelledby="apps-heading">
          <div className="tcw-card__head">
            <div>
              <h2 id="apps-heading" className="tcw-card__title">
                Application Learnings
              </h2>
              <p className="tcw-card__copy">
                Record what happened and what you heard. Single outcomes stay as context — patterns only become rules
                when you confirm them.
              </p>
            </div>
            <button
              type="button"
              className="tcw-btn tcw-btn--primary"
              onClick={() =>
                openNew("application_outcome", { application: { outcome: "Not yet known" } }, "Record an application")
              }
            >
              <Plus className="h-4 w-4" aria-hidden />
              Record application
            </button>
          </div>
          {renderEntryList(learnings.filter((e) => APPLICATION_CATEGORIES.includes(e.category)), "No applications recorded yet.")}
          <div>
            <p className="tcw-label" style={{ marginBottom: "0.4rem" }}>
              Hypotheses and confirmed patterns
            </p>
            {renderEntryList(learnings.filter((e) => e.category === "hypothesis" || e.category === "confirmed_pattern"), "None yet.")}
          </div>
        </section>
      ) : null}

      {!loading && tab === "all" ? (
        <section className="tcw-card" aria-labelledby="all-heading">
          <div className="tcw-card__head">
            <div>
              <h2 id="all-heading" className="tcw-card__title">
                All training
              </h2>
              <p className="tcw-card__copy">
                Search, filter and tidy up. {duplicateGroups.length > 0
                  ? `${duplicateGroups.length} possible duplicate group${duplicateGroups.length === 1 ? "" : "s"} found.`
                  : ""}
              </p>
            </div>
          </div>
          <div className="tcw-filters">
            <input
              className="tcw-input"
              placeholder="Search training…"
              aria-label="Search training"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="tcw-select"
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">All categories</option>
              {TRAINING_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              className="tcw-select"
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">Any status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="proposed">Proposed</option>
            </select>
            <select
              className="tcw-select"
              aria-label="Filter by role category"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="">Any role</option>
              <option value="global">All CVs (global)</option>
              {roleOptions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          {renderEntryList(filtered, "No training matches these filters.")}
        </section>
      ) : null}

      <AddTrainingDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        roleOptions={roleOptions}
        existing={entries}
        onAccepted={(list) => upsertLocal(list)}
        onImported={importInputs}
      />

      <TrainingEntryDialog
        open={Boolean(editDraft)}
        draft={editDraft}
        title={editTitle}
        roleOptions={roleOptions}
        resumes={resumes}
        applications={applicationOptions}
        saving={savingEntry}
        onClose={() => setEditDraft(null)}
        onSave={(d) => void saveEntry(d)}
      />

      {toast ? (
        <div className="tcw-toast" role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}
    </div>
  )
}
