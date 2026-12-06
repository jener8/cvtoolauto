import { NextResponse } from "next/server"
import { getMissingAiKeyError, runTextGenerationWithRetry } from "@/lib/ai/run-text-generation"
import { buildExtractionPrompt, EXTRACT_INPUT_MAX_CHARS, parseExtractionJson } from "@/lib/cv-training/extract"
import { roleCategoryOptions } from "@/lib/cv-training/selection"
import { getTrainingContext, listTraining } from "@/lib/cv-training/server-store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Analyse pasted text / an uploaded document and return PROPOSED learnings.
 * Nothing is stored here — the user accepts, edits or rejects each proposal in the UI.
 */
export async function POST(request: Request) {
  const ctx = await getTrainingContext()
  if (!ctx.ok) {
    return NextResponse.json({ error: ctx.error.message, code: ctx.error.code }, { status: ctx.error.status })
  }

  let body: { text?: string; sourceLabel?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 })
  }
  const text = typeof body.text === "string" ? body.text.trim() : ""
  if (text.length < 20) {
    return NextResponse.json({ error: "Paste a bit more text so there is something to learn from." }, { status: 400 })
  }

  const missing = getMissingAiKeyError()
  if (missing) return NextResponse.json({ error: missing.message, code: missing.code }, { status: 503 })

  const existing = await listTraining(ctx.ctx)
  const entries = existing.ok ? existing.entries : []

  const sourceLabel = (body.sourceLabel ?? "Pasted text").slice(0, 200)
  const prompt = buildExtractionPrompt({
    text,
    sourceLabel,
    roleOptions: roleCategoryOptions(entries),
    existing: entries,
  })

  const result = await runTextGenerationWithRetry({
    prompt,
    maxOutputTokens: 6000,
    temperature: 0.2,
    timeoutMs: 120_000,
    maxAttempts: 2,
    logTag: "cv-training-extract",
  })
  if (!result.ok) {
    return NextResponse.json({ error: result.error.message, code: result.error.code }, { status: 502 })
  }

  const learnings = parseExtractionJson(result.text, new Set(entries.map((e) => e.id)))
  return NextResponse.json({
    learnings,
    truncated: text.length > EXTRACT_INPUT_MAX_CHARS,
    sourceLabel,
  })
}
