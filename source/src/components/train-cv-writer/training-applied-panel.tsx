"use client"

import { useEffect, useState } from "react"
import { ChevronDown, GraduationCap } from "lucide-react"
import { loadTrainingReport } from "@/lib/cv-training/report-storage"
import type { TrainingAppliedReport } from "@/lib/cv-training/types"
import "./train-cv-writer.css"

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <div className="tcw-applied__group">
      <p className="tcw-applied__label">{title}</p>
      <ul>
        {items.map((item, i) => (
          <li key={`${title}-${i}`}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

/**
 * "How your training was applied" — shown in the editor for CVs generated with training.
 * Lives outside the CV document, so it never appears in exports.
 */
export function TrainingAppliedPanel({
  versionId,
  report: reportProp,
}: {
  versionId?: string | null
  report?: TrainingAppliedReport | null
}) {
  const [report, setReport] = useState<TrainingAppliedReport | null>(reportProp ?? null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (reportProp) {
      setReport(reportProp)
      return
    }
    setReport(loadTrainingReport(versionId))
  }, [versionId, reportProp])

  if (!report) return null

  return (
    <section className="tcw-applied" data-print-hidden="true" aria-label="How your training was applied">
      <button
        type="button"
        className="tcw-applied__toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <GraduationCap className="h-4 w-4 shrink-0" aria-hidden />
        <span>How your training was applied</span>
        <ChevronDown className={`h-4 w-4 shrink-0 tcw-applied__chev${open ? " is-open" : ""}`} aria-hidden />
      </button>
      {open ? (
        <div className="tcw-applied__body">
          {report.positioning ? (
            <div className="tcw-applied__group">
              <p className="tcw-applied__label">Selected professional positioning</p>
              <p>{report.positioning}</p>
            </div>
          ) : null}
          <List title="Most important hiring criteria" items={report.hiringCriteria} />
          <List title="Evidence selected" items={report.evidenceSelected.map((e) => e.title)} />
          <List title="Writing rules applied" items={report.writingRulesApplied.map((e) => e.title)} />
          <List
            title="Application learnings applied"
            items={report.applicationLearningsApplied.map((e) => e.title)}
          />
          <List title="Evidence gaps" items={report.evidenceGaps} />
          <List title="Claims requiring verification" items={report.claimsToVerify} />
          {report.fallbackSelection ? (
            <p className="tcw-applied__note">
              The vacancy analysis was unavailable, so training was matched by keywords instead.
            </p>
          ) : null}
          <p className="tcw-applied__note">This summary is not part of your exported CV.</p>
        </div>
      ) : null}
    </section>
  )
}
