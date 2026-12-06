"use client"

import { useEffect, useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  APPLICATION_OUTCOMES,
  EVIDENCE_TYPES,
  INTERVIEW_STAGES,
  PREFERENCE_TYPES,
  TRAINING_CATEGORIES,
  type ApplicationDetails,
  type RoleCategoryOption,
  type TrainingEntryInput,
} from "@/lib/cv-training/types"
import type { WorkspaceApplicationOption } from "@/lib/cv-training/workspace-application"

export type EntryDraft = TrainingEntryInput & { id?: string }

export type ResumeOption = { id: string; name: string }

const APPLICATION_CATEGORIES = new Set(["application_feedback", "application_outcome"])

export function RoleChips({
  options,
  value,
  onChange,
}: {
  options: RoleCategoryOption[]
  value: string[]
  onChange: (next: string[]) => void
}) {
  return (
    <div className="tcw-roles">
      {options.map((o) => {
        const on = value.includes(o.id)
        return (
          <button
            key={o.id}
            type="button"
            className="tcw-chip tcw-chip-toggle"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== o.id) : [...value, o.id])}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function ScopeFields({
  scope,
  roleCategories,
  roleOptions,
  onChange,
}: {
  scope: "global" | "roles"
  roleCategories: string[]
  roleOptions: RoleCategoryOption[]
  onChange: (patch: { scope: "global" | "roles"; roleCategories: string[] }) => void
}) {
  return (
    <div className="tcw-field tcw-field--full">
      <span className="tcw-label">Applies to</span>
      <div className="tcw-row">
        <label className="tcw-row">
          <input
            type="radio"
            checked={scope === "global"}
            onChange={() => onChange({ scope: "global", roleCategories: [] })}
          />
          <span>All CVs</span>
        </label>
        <label className="tcw-row">
          <input
            type="radio"
            checked={scope === "roles"}
            onChange={() => onChange({ scope: "roles", roleCategories })}
          />
          <span>Only particular role types</span>
        </label>
      </div>
      {scope === "roles" ? (
        <RoleChips
          options={roleOptions}
          value={roleCategories}
          onChange={(next) => onChange({ scope: "roles", roleCategories: next })}
        />
      ) : null}
    </div>
  )
}

export function TrainingEntryDialog({
  open,
  draft,
  title,
  roleOptions,
  resumes,
  applications = [],
  saving,
  onClose,
  onSave,
}: {
  open: boolean
  draft: EntryDraft | null
  title: string
  roleOptions: RoleCategoryOption[]
  resumes: ResumeOption[]
  applications?: WorkspaceApplicationOption[]
  saving: boolean
  onClose: () => void
  onSave: (draft: EntryDraft) => void
}) {
  const [form, setForm] = useState<EntryDraft | null>(draft)

  useEffect(() => {
    setForm(draft)
  }, [draft])

  if (!form) return null

  const patch = (p: Partial<EntryDraft>) => setForm((prev) => (prev ? { ...prev, ...p } : prev))
  const app: ApplicationDetails = form.details?.application ?? {}
  const patchApp = (p: Partial<ApplicationDetails>) =>
    patch({ details: { ...(form.details ?? {}), application: { ...app, ...p } } })
  const category = String(form.category ?? "writing_preference")
  const isApplication = APPLICATION_CATEGORIES.has(category)
  const canSave = Boolean((form.content ?? "").trim() || (isApplication && (app.company || app.jobTitle)))

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Saved training is private to your account and used for future CVs while it is active.
          </DialogDescription>
        </DialogHeader>
        <div className="tcw-dialog-body">
          <div className="tcw-fields tcw-fields--2">
            <label className="tcw-field">
              <span className="tcw-label">Title</span>
              <input
                className="tcw-input"
                value={form.title ?? ""}
                onChange={(e) => patch({ title: e.target.value })}
                placeholder="Short name for this entry"
              />
            </label>
            <label className="tcw-field">
              <span className="tcw-label">Category</span>
              <select
                className="tcw-select"
                value={category}
                onChange={(e) => patch({ category: e.target.value })}
              >
                {TRAINING_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            {category === "professional_evidence" ? (
              <label className="tcw-field">
                <span className="tcw-label">Evidence type</span>
                <select
                  className="tcw-select"
                  value={form.details?.evidenceType ?? ""}
                  onChange={(e) => patch({ details: { ...(form.details ?? {}), evidenceType: e.target.value } })}
                >
                  <option value="">Choose…</option>
                  {EVIDENCE_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
            ) : null}

            {category === "writing_preference" ? (
              <label className="tcw-field">
                <span className="tcw-label">Preference type</span>
                <select
                  className="tcw-select"
                  value={form.details?.preferenceType ?? ""}
                  onChange={(e) =>
                    patch({ details: { ...(form.details ?? {}), preferenceType: e.target.value } })
                  }
                >
                  <option value="">Choose…</option>
                  {PREFERENCE_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
            ) : null}

            <label className="tcw-field">
              <span className="tcw-label">Status</span>
              <select
                className="tcw-select"
                value={form.status ?? "active"}
                onChange={(e) => patch({ status: e.target.value as EntryDraft["status"] })}
              >
                <option value="active">Active — used for future CVs</option>
                <option value="inactive">Inactive — kept but not used</option>
              </select>
            </label>

            {isApplication ? (
              <>
                <label className="tcw-field tcw-field--full">
                  <span className="tcw-label">Pick from your workspace</span>
                  <select
                    className="tcw-select"
                    value={app.jobApplicationId ?? ""}
                    onChange={(e) => {
                      const picked = applications.find((a) => a.id === e.target.value)
                      if (!picked) {
                        patchApp({ jobApplicationId: undefined })
                        return
                      }
                      setForm((prev) => {
                        if (!prev) return prev
                        const prevApp = prev.details?.application ?? {}
                        // Workspace values fill the vacancy fields; feedback you already typed is kept.
                        return {
                          ...prev,
                          title: prev.title?.trim() ? prev.title : picked.label,
                          resumeVersionId: picked.resumeVersionId,
                          details: {
                            ...(prev.details ?? {}),
                            application: {
                              ...prevApp,
                              ...picked.details,
                              recruiterFeedback: prevApp.recruiterFeedback,
                              interviewFeedback: prevApp.interviewFeedback,
                              rejectionReason: prevApp.rejectionReason,
                              reflections: prevApp.reflections,
                            },
                          },
                        }
                      })
                    }}
                  >
                    <option value="">
                      {applications.length ? "Choose an application…" : "No applications in this workspace yet"}
                    </option>
                    {applications.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                        {a.details.applicationDate ? ` (${a.details.applicationDate})` : ""}
                      </option>
                    ))}
                  </select>
                  <span className="tcw-hint">
                    Fills in the vacancy, company, date, tailored CV and current stage. You can still change anything
                    and add feedback below.
                  </span>
                </label>
                <label className="tcw-field">
                  <span className="tcw-label">Company</span>
                  <input className="tcw-input" value={app.company ?? ""} onChange={(e) => patchApp({ company: e.target.value })} />
                </label>
                <label className="tcw-field">
                  <span className="tcw-label">Job title</span>
                  <input className="tcw-input" value={app.jobTitle ?? ""} onChange={(e) => patchApp({ jobTitle: e.target.value })} />
                </label>
                <label className="tcw-field">
                  <span className="tcw-label">Application date</span>
                  <input
                    type="date"
                    className="tcw-input"
                    value={app.applicationDate ?? ""}
                    onChange={(e) => patchApp({ applicationDate: e.target.value })}
                  />
                </label>
                <label className="tcw-field">
                  <span className="tcw-label">CV used</span>
                  <select
                    className="tcw-select"
                    value={form.resumeVersionId ?? ""}
                    onChange={(e) => {
                      const id = e.target.value || null
                      const name = resumes.find((r) => r.id === id)?.name
                      setForm((prev) =>
                        prev
                          ? {
                              ...prev,
                              resumeVersionId: id,
                              details: {
                                ...(prev.details ?? {}),
                                application: { ...app, cvUsed: name ?? app.cvUsed ?? "" },
                              },
                            }
                          : prev,
                      )
                    }}
                  >
                    <option value="">Not linked</option>
                    {resumes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="tcw-field">
                  <span className="tcw-label">Outcome</span>
                  <select className="tcw-select" value={app.outcome ?? ""} onChange={(e) => patchApp({ outcome: e.target.value })}>
                    <option value="">Choose…</option>
                    {APPLICATION_OUTCOMES.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </label>
                <label className="tcw-field">
                  <span className="tcw-label">Interview stage reached</span>
                  <select
                    className="tcw-select"
                    value={app.interviewStage ?? ""}
                    onChange={(e) => patchApp({ interviewStage: e.target.value })}
                  >
                    <option value="">Choose…</option>
                    {INTERVIEW_STAGES.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </label>
                <label className="tcw-field tcw-field--full">
                  <span className="tcw-label">Job description</span>
                  <textarea className="tcw-textarea" value={app.jobDescription ?? ""} onChange={(e) => patchApp({ jobDescription: e.target.value })} />
                </label>
                <label className="tcw-field tcw-field--full">
                  <span className="tcw-label">Recruiter feedback</span>
                  <textarea className="tcw-textarea" value={app.recruiterFeedback ?? ""} onChange={(e) => patchApp({ recruiterFeedback: e.target.value })} />
                </label>
                <label className="tcw-field tcw-field--full">
                  <span className="tcw-label">Interview feedback</span>
                  <textarea className="tcw-textarea" value={app.interviewFeedback ?? ""} onChange={(e) => patchApp({ interviewFeedback: e.target.value })} />
                </label>
                <label className="tcw-field tcw-field--full">
                  <span className="tcw-label">Rejection reason, if known</span>
                  <input className="tcw-input" value={app.rejectionReason ?? ""} onChange={(e) => patchApp({ rejectionReason: e.target.value })} />
                </label>
                <label className="tcw-field tcw-field--full">
                  <span className="tcw-label">My reflections</span>
                  <textarea className="tcw-textarea" value={app.reflections ?? ""} onChange={(e) => patchApp({ reflections: e.target.value })} />
                </label>
              </>
            ) : null}

            <label className="tcw-field tcw-field--full">
              <span className="tcw-label">{isApplication ? "Summary / what to learn from it" : "Content"}</span>
              <textarea
                className="tcw-textarea"
                value={form.content ?? ""}
                onChange={(e) => patch({ content: e.target.value })}
                placeholder={
                  category === "professional_evidence"
                    ? "What you did, the context, and the measurable outcome."
                    : "Write it the way you would explain it to a CV writer."
                }
              />
              {isApplication ? (
                <span className="tcw-hint">
                  One application outcome is recorded as context — it does not become a writing rule.
                </span>
              ) : null}
            </label>

            <ScopeFields
              scope={form.scope === "roles" ? "roles" : "global"}
              roleCategories={form.roleCategories ?? []}
              roleOptions={roleOptions}
              onChange={(p) => patch(p)}
            />
          </div>
        </div>
        <DialogFooter>
          <button type="button" className="tcw-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="tcw-btn tcw-btn--primary"
            disabled={!canSave || saving}
            onClick={() => onSave(form)}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
