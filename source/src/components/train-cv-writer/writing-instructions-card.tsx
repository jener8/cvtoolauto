"use client"

import { useCallback, useEffect, useState } from "react"
import { GraduationCap, ListChecks, Plus } from "lucide-react"
import { trainingApi, TrainingApiError } from "@/lib/cv-training/client"
import type { TrainingEntry } from "@/lib/cv-training/types"
import { AddTrainingDialog } from "@/components/train-cv-writer/add-training-dialog"
import { roleCategoryOptions } from "@/lib/cv-training/selection"
import "./train-cv-writer.css"

function formatSaved(iso?: string): string {
  if (!iso) return ""
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
}

/**
 * "Train my CV writer" card for Career Profile.
 * The saved text is the active core CV-writing instructions — baseline guidance for every new CV.
 */
export function WritingInstructionsCard({ onOpenTraining }: { onOpenTraining?: () => void }) {
  const [entries, setEntries] = useState<TrainingEntry[]>([])
  const [draft, setDraft] = useState("")
  const [dirty, setDirty] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<{ message: string; setup: boolean } | null>(null)
  const [addOpen, setAddOpen] = useState(false)

  const active = entries.find((e) => e.kind === "core_instructions" && e.status === "active") ?? null
  const learningCount = entries.filter((e) => e.kind === "learning" && e.status === "active").length

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const list = await trainingApi.list()
      setEntries(list)
      const core = list.find((e) => e.kind === "core_instructions" && e.status === "active")
      setDraft(core?.content ?? "")
      setDirty(false)
      setError(null)
    } catch (e) {
      setError({
        message: e instanceof Error ? e.message : "Could not load your training.",
        setup: e instanceof TrainingApiError && e.code === "table_missing",
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const save = async () => {
    setSaving(true)
    setStatus(null)
    try {
      await trainingApi.saveCore(draft.trim(), active ? "edited in Career Profile" : "Career Profile")
      await load()
      setStatus("Saved — used for every new CV from now on")
    } catch (e) {
      setError({
        message: e instanceof Error ? e.message : "Could not save.",
        setup: e instanceof TrainingApiError && e.code === "table_missing",
      })
    } finally {
      setSaving(false)
    }
  }

  const clear = async () => {
    if (
      !window.confirm(
        "Stop using these instructions for new CVs? They stay in version history on the Train my CV Writer page, where you can restore or delete them.",
      )
    )
      return
    setSaving(true)
    setStatus(null)
    try {
      await trainingApi.clearCore()
      await load()
      setStatus("Cleared — new CVs no longer use these instructions")
    } catch (e) {
      setError({
        message: e instanceof Error ? e.message : "Could not clear.",
        setup: e instanceof TrainingApiError && e.code === "table_missing",
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section
      className="career-profile-page__card tcw-instructions-card"
      aria-labelledby="train-cv-writer-heading"
      id="train-my-cv-writer"
    >
      <div className="tcw-card__head" style={{ marginBottom: "0.4rem" }}>
        <h2 id="train-cv-writer-heading" className="career-profile-page__card-title tcw-row">
          <GraduationCap className="h-4 w-4" aria-hidden />
          Train my CV writer
        </h2>
        <span className="tcw-meta" aria-live="polite">
          {loading
            ? "Loading…"
            : active
              ? `Saved ${formatSaved(active.updatedAt)} · v${active.details.version ?? 1}`
              : "Not saved yet"}
        </span>
      </div>
      <p className="career-profile-page__card-copy">
        Paste your full CV-writing instructions — for example your “CV Writer Training System”. They become the
        baseline guidance for every new CV. Each vacancy still decides which evidence is used, and factual claims stay
        grounded in your CV, Career Profile and approved evidence.
      </p>

      {error ? (
        <div className={`tcw-banner${error.setup ? "" : " tcw-banner--error"}`} role="alert">
          {error.setup ? (
            <>
              <strong>One-time setup needed.</strong> Run <code>scripts/026_cv_training.sql</code> in the Supabase
              SQL editor, then reload.
            </>
          ) : (
            error.message
          )}
        </div>
      ) : null}

      <label className="tcw-field">
        <span className="tcw-label">Writing instructions</span>
        <textarea
          className="tcw-textarea tcw-textarea--core"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
            setDirty(true)
            setStatus(null)
          }}
          placeholder="Paste your CV Writer Training System or any instructions your CV writer should always follow…"
          disabled={loading || Boolean(error?.setup)}
        />
      </label>

      <div className="tcw-row" style={{ marginTop: "0.75rem", justifyContent: "space-between" }}>
        <div className="tcw-row">
          <button
            type="button"
            className="tcw-btn"
            onClick={() => setAddOpen(true)}
            disabled={loading || Boolean(error)}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Add evidence or feedback
          </button>
          {onOpenTraining ? (
            <button type="button" className="tcw-btn tcw-btn--ghost" onClick={onOpenTraining}>
              <ListChecks className="h-4 w-4" aria-hidden />
              Review all training{learningCount ? ` (${learningCount})` : ""}
            </button>
          ) : null}
        </div>
        <div className="tcw-row">
          {status ? <span className="tcw-meta">{status}</span> : null}
          {dirty && active ? (
            <button
              type="button"
              className="tcw-btn"
              onClick={() => {
                setDraft(active.content)
                setDirty(false)
              }}
            >
              Discard
            </button>
          ) : null}
          {active && !dirty ? (
            <button
              type="button"
              className="tcw-btn tcw-btn--danger"
              onClick={() => void clear()}
              disabled={saving}
            >
              Clear instructions
            </button>
          ) : null}
          <button
            type="button"
            className="tcw-btn tcw-btn--primary"
            onClick={() => void save()}
            disabled={!dirty || !draft.trim() || saving}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>

      <AddTrainingDialog
        open={addOpen}
        onClose={() => {
          setAddOpen(false)
          void load()
        }}
        roleOptions={roleCategoryOptions(entries)}
        existing={entries}
        onAccepted={() => undefined}
        onImported={async (inputs) => {
          await trainingApi.create(inputs)
        }}
      />
    </section>
  )
}
