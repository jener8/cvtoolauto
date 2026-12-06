/** Per-CV "How your training was applied" reports (browser storage, keyed by resume version id). */

import type { TrainingAppliedReport } from "@/lib/cv-training/types"

const PREFIX = "cv-training-report:"
const MAX_REPORTS = 60

type StoredReport = TrainingAppliedReport & { savedAt: number }

export function saveTrainingReport(versionId: string, report: TrainingAppliedReport): void {
  if (typeof window === "undefined" || !versionId) return
  try {
    localStorage.setItem(`${PREFIX}${versionId}`, JSON.stringify({ ...report, savedAt: Date.now() }))
    // Keep storage bounded: drop the oldest reports.
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX))
    if (keys.length > MAX_REPORTS) {
      const aged = keys
        .map((k) => {
          try {
            return { k, t: (JSON.parse(localStorage.getItem(k) ?? "{}") as StoredReport).savedAt ?? 0 }
          } catch {
            return { k, t: 0 }
          }
        })
        .sort((a, b) => a.t - b.t)
      for (const { k } of aged.slice(0, keys.length - MAX_REPORTS)) localStorage.removeItem(k)
    }
  } catch {
    // Storage full or unavailable — the report is optional.
  }
}

export function loadTrainingReport(versionId: string | null | undefined): StoredReport | null {
  if (typeof window === "undefined" || !versionId) return null
  try {
    const raw = localStorage.getItem(`${PREFIX}${versionId}`)
    return raw ? (JSON.parse(raw) as StoredReport) : null
  } catch {
    return null
  }
}
