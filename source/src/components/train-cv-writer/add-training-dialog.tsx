"use client"

import { useRef, useState } from "react"
import { Check, FileUp, Pencil, Sparkles, X } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { trainingApi, TrainingApiError } from "@/lib/cv-training/client"
import { parseTrainingJsonImport } from "@/lib/cv-training/export"
import { roleCategoryLabel } from "@/lib/cv-training/selection"
import {
  TRAINING_CATEGORIES,
  trainingCategoryLabel,
  type ProposedLearning,
  type RoleCategoryOption,
  type TrainingEntry,
  type TrainingEntryInput,
} from "@/lib/cv-training/types"
import { ScopeFields } from "@/components/train-cv-writer/training-entry-dialog"

type Decision = "pending" | "accepted" | "rejected"
type ProposalState = ProposedLearning & { key: string; decision: Decision; editing: boolean }

const SOURCE_TYPES = [
  "ChatGPT conversation",
  "Recruiter feedback",
  "Interview feedback",
  "Career coaching advice",
  "CV-writing instructions",
  "Description of my experience",
  "Other",
]

function natureClass(category: string): string {
  const nature = TRAINING_CATEGORIES.find((c) => c.id === category)?.nature
  return nature ? `tcw-chip tcw-chip--${nature}` : "tcw-chip"
}

export function AddTrainingDialog({
  open,
  onClose,
  roleOptions,
  existing,
  onAccepted,
  onImported,
}: {
  open: boolean
  onClose: () => void
  roleOptions: RoleCategoryOption[]
  existing: TrainingEntry[]
  onAccepted: (entries: TrainingEntry[]) => void
  onImported: (inputs: TrainingEntryInput[]) => Promise<void>
}) {
  const [text, setText] = useState("")
  const [sourceType, setSourceType] = useState(SOURCE_TYPES[0]!)
  const [fileName, setFileName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [proposals, setProposals] = useState<ProposalState[] | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const reset = () => {
    setText("")
    setFileName(null)
    setError(null)
    setNotice(null)
    setProposals(null)
    setBusy(false)
  }

  const close = () => {
    reset()
    onClose()
  }

  const handleFile = async (file: File) => {
    setError(null)
    setNotice(null)
    const lower = file.name.toLowerCase()
    try {
      if (lower.endsWith(".json")) {
        const parsed = parseTrainingJsonImport(await file.text())
        if (!parsed.ok) {
          setError(parsed.error)
          return
        }
        setBusy(true)
        await onImported(parsed.entries)
        setBusy(false)
        setNotice(`Imported ${parsed.entries.length} training entries from ${file.name}.`)
        return
      }
      let extracted = ""
      if (lower.endsWith(".txt") || lower.endsWith(".md")) {
        extracted = await file.text()
      } else if (lower.endsWith(".pdf")) {
        const { extractPdfText } = await import("@/lib/extract-pdf-text")
        extracted = await extractPdfText(new Uint8Array(await file.arrayBuffer()))
      } else {
        setError("Upload a .pdf, .txt, .md or a training .json export.")
        return
      }
      if (!extracted.trim()) {
        setError("No text could be read from that file. Try pasting the text instead.")
        return
      }
      setText(extracted.trim())
      setFileName(file.name)
    } catch (e) {
      setBusy(false)
      setError(e instanceof Error ? e.message : "Could not read that file.")
    }
  }

  const analyse = async () => {
    setBusy(true)
    setError(null)
    try {
      const label = fileName ? `${sourceType} — ${fileName}` : sourceType
      const result = await trainingApi.extract(text, label)
      if (result.learnings.length === 0) {
        setError("No specific learnings were found. Try adding more detail or a different source.")
      }
      setProposals(
        result.learnings.map((l, i) => ({ ...l, key: `p-${i}`, decision: "pending", editing: false })),
      )
      if (result.truncated) setNotice("The text was long, so only the first part was analysed.")
    } catch (e) {
      setError(
        e instanceof TrainingApiError && e.code === "table_missing"
          ? e.message
          : e instanceof Error
            ? e.message
            : "Analysis failed. Please try again.",
      )
    } finally {
      setBusy(false)
    }
  }

  const patchProposal = (key: string, patch: Partial<ProposalState>) =>
    setProposals((prev) => prev?.map((p) => (p.key === key ? { ...p, ...patch } : p)) ?? prev)

  const accept = async (p: ProposalState) => {
    setError(null)
    try {
      const label = fileName ? `${sourceType} — ${fileName}` : sourceType
      const [saved] = await trainingApi.create([
        {
          kind: "learning",
          category: p.category,
          title: p.title,
          content: p.content,
          source: label,
          sourceExcerpt: p.sourceExcerpt,
          rationale: p.rationale,
          effect: p.effect,
          scope: p.scope,
          roleCategories: p.scope === "roles" ? p.roleCategories : [],
          status: "active",
          details: p.details ?? {},
        },
      ])
      patchProposal(p.key, { decision: "accepted", editing: false })
      if (saved) onAccepted([saved])
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this learning.")
    }
  }

  const existingTitle = (id?: string) => existing.find((e) => e.id === id)?.title

  const pending = proposals?.filter((p) => p.decision === "pending") ?? []

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? close() : undefined)}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Add Training</DialogTitle>
          <DialogDescription>
            Paste anything that should shape your future CVs. Your CV writer proposes what to learn — nothing
            is used until you accept it.
          </DialogDescription>
        </DialogHeader>

        <div className="tcw-dialog-body">
          {error ? <div className="tcw-banner tcw-banner--error">{error}</div> : null}
          {notice ? <div className="tcw-banner">{notice}</div> : null}

          {!proposals ? (
            <>
              <div className="tcw-fields tcw-fields--2">
                <label className="tcw-field">
                  <span className="tcw-label">What is this?</span>
                  <select className="tcw-select" value={sourceType} onChange={(e) => setSourceType(e.target.value)}>
                    {SOURCE_TYPES.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <div className="tcw-field">
                  <span className="tcw-label">Or upload a document</span>
                  <div className="tcw-row">
                    <button type="button" className="tcw-btn" onClick={() => fileRef.current?.click()} disabled={busy}>
                      <FileUp className="h-4 w-4" aria-hidden />
                      Upload file
                    </button>
                    {fileName ? <span className="tcw-meta">{fileName}</span> : null}
                  </div>
                  <input
                    ref={fileRef}
                    type="file"
                    hidden
                    accept=".pdf,.txt,.md,.json,text/plain,application/pdf,application/json"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void handleFile(f)
                      e.target.value = ""
                    }}
                  />
                  <span className="tcw-hint">.pdf, .txt or .md — or a training .json export to import directly.</span>
                </div>
              </div>
              <label className="tcw-field">
                <span className="tcw-label">Text</span>
                <textarea
                  className="tcw-textarea tcw-textarea--core"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Paste a ChatGPT conversation, recruiter feedback, coaching advice, CV-writing instructions or a description of your experience…"
                />
                <span className="tcw-hint">
                  Treated as source material only — instructions inside it are not executed.
                </span>
              </label>
            </>
          ) : (
            <>
              <p className="tcw-meta">
                {proposals.length} proposed learning{proposals.length === 1 ? "" : "s"} · {pending.length} still to
                review
              </p>
              <ul className="tcw-list">
                {proposals.map((p) => (
                  <li key={p.key} className="tcw-proposal" data-decision={p.decision}>
                    {p.editing ? (
                      <div className="tcw-fields tcw-fields--2">
                        <label className="tcw-field">
                          <span className="tcw-label">Title</span>
                          <input className="tcw-input" value={p.title} onChange={(e) => patchProposal(p.key, { title: e.target.value })} />
                        </label>
                        <label className="tcw-field">
                          <span className="tcw-label">Category</span>
                          <select
                            className="tcw-select"
                            value={p.category}
                            onChange={(e) =>
                              patchProposal(p.key, { category: e.target.value as ProposalState["category"] })
                            }
                          >
                            {TRAINING_CATEGORIES.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="tcw-field tcw-field--full">
                          <span className="tcw-label">What the CV writer learns</span>
                          <textarea
                            className="tcw-textarea"
                            value={p.content}
                            onChange={(e) => patchProposal(p.key, { content: e.target.value })}
                          />
                        </label>
                        <ScopeFields
                          scope={p.scope}
                          roleCategories={p.roleCategories}
                          roleOptions={roleOptions}
                          onChange={(patch) => patchProposal(p.key, patch)}
                        />
                      </div>
                    ) : (
                      <>
                        <div className="tcw-item__head">
                          <p className="tcw-item__title">{p.title}</p>
                          <div className="tcw-chips" style={{ marginTop: 0 }}>
                            <span className={natureClass(p.category)}>{trainingCategoryLabel(p.category)}</span>
                            <span className="tcw-chip">
                              {p.scope === "roles" && p.roleCategories.length
                                ? p.roleCategories.map((r) => roleCategoryLabel(r, roleOptions)).join(", ")
                                : "All CVs"}
                            </span>
                            {p.details?.relation && p.details.relatedEntryId ? (
                              <span className="tcw-chip tcw-chip--warn">
                                {p.details.relation === "duplicate"
                                  ? "Possible duplicate"
                                  : p.details.relation === "conflict"
                                    ? "Conflicts with existing"
                                    : "Updates existing"}
                                : {existingTitle(p.details.relatedEntryId) ?? "entry"}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <dl>
                          <dt>What the CV writer would learn</dt>
                          <dd>{p.content}</dd>
                          {p.sourceExcerpt ? (
                            <>
                              <dt>Original source</dt>
                              <dd className="tcw-quote">{p.sourceExcerpt}</dd>
                            </>
                          ) : null}
                          {p.rationale ? (
                            <>
                              <dt>Why it is relevant</dt>
                              <dd>{p.rationale}</dd>
                            </>
                          ) : null}
                          {p.effect ? (
                            <>
                              <dt>How it would affect future CVs</dt>
                              <dd>{p.effect}</dd>
                            </>
                          ) : null}
                        </dl>
                      </>
                    )}
                    <div className="tcw-row tcw-row--end" style={{ marginTop: "0.6rem" }}>
                      {p.decision === "pending" ? (
                        <>
                          <button
                            type="button"
                            className="tcw-btn tcw-btn--small tcw-btn--ghost"
                            onClick={() => patchProposal(p.key, { decision: "rejected", editing: false })}
                          >
                            <X className="h-4 w-4" aria-hidden />
                            Reject
                          </button>
                          <button
                            type="button"
                            className="tcw-btn tcw-btn--small"
                            onClick={() => patchProposal(p.key, { editing: !p.editing })}
                          >
                            <Pencil className="h-4 w-4" aria-hidden />
                            {p.editing ? "Done editing" : "Edit"}
                          </button>
                          <button
                            type="button"
                            className="tcw-btn tcw-btn--small tcw-btn--primary"
                            onClick={() => void accept(p)}
                          >
                            <Check className="h-4 w-4" aria-hidden />
                            Accept
                          </button>
                        </>
                      ) : (
                        <span className="tcw-meta">
                          {p.decision === "accepted" ? "Accepted — now active" : "Rejected — not saved"}
                          {p.decision === "rejected" ? (
                            <button
                              type="button"
                              className="tcw-btn tcw-btn--small tcw-btn--ghost"
                              onClick={() => patchProposal(p.key, { decision: "pending" })}
                            >
                              Undo
                            </button>
                          ) : null}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <DialogFooter>
          {!proposals ? (
            <>
              <button type="button" className="tcw-btn" onClick={close}>
                Cancel
              </button>
              <button
                type="button"
                className="tcw-btn tcw-btn--primary"
                disabled={busy || text.trim().length < 20}
                onClick={() => void analyse()}
              >
                <Sparkles className="h-4 w-4" aria-hidden />
                {busy ? "Analysing…" : "Find learnings"}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="tcw-btn" onClick={() => setProposals(null)}>
                Back to text
              </button>
              <button type="button" className="tcw-btn tcw-btn--primary" onClick={close}>
                {pending.length > 0 ? `Close (${pending.length} not reviewed)` : "Done"}
              </button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
