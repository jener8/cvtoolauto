"use client"

import type { ProposedLearning, TrainingEntry, TrainingEntryInput } from "@/lib/cv-training/types"

export class TrainingApiError extends Error {
  code?: string
  status: number
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function call<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const res = await fetch(input, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    credentials: "same-origin",
    cache: "no-store",
  })
  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    body = null
  }
  if (!res.ok) {
    const b = (body ?? {}) as { error?: string; code?: string }
    throw new TrainingApiError(b.error ?? `Request failed (${res.status})`, res.status, b.code)
  }
  return body as T
}

export const trainingApi = {
  list: () => call<{ entries: TrainingEntry[] }>("/api/cv-training").then((r) => r.entries),
  create: (entries: TrainingEntryInput[]) =>
    call<{ entries: TrainingEntry[] }>("/api/cv-training", {
      method: "POST",
      body: JSON.stringify({ action: "create", entries }),
    }).then((r) => r.entries),
  saveCore: (content: string, source = "manual") =>
    call<{ entry: TrainingEntry }>("/api/cv-training", {
      method: "POST",
      body: JSON.stringify({ action: "saveCore", content, source }),
    }).then((r) => r.entry),
  activateCore: (id: string) =>
    call<{ entry: TrainingEntry }>("/api/cv-training", {
      method: "POST",
      body: JSON.stringify({ action: "activateCore", id }),
    }).then((r) => r.entry),
  clearCore: () =>
    call<{ ok: true }>("/api/cv-training", {
      method: "POST",
      body: JSON.stringify({ action: "clearCore" }),
    }),
  update: (id: string, patch: TrainingEntryInput) =>
    call<{ entry: TrainingEntry }>("/api/cv-training", {
      method: "PATCH",
      body: JSON.stringify({ id, patch }),
    }).then((r) => r.entry),
  remove: (id: string) =>
    call<{ ok: true }>(`/api/cv-training?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
  extract: (text: string, sourceLabel: string) =>
    call<{ learnings: ProposedLearning[]; truncated: boolean; sourceLabel: string }>(
      "/api/cv-training/extract",
      { method: "POST", body: JSON.stringify({ text, sourceLabel }) },
    ),
}

export function downloadTextFile(filename: string, text: string, type: string): void {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
