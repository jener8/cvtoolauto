import { NextResponse } from "next/server"
import {
  activateCoreInstructions,
  clearCoreInstructions,
  deleteTraining,
  getTrainingContext,
  insertTraining,
  listTraining,
  saveCoreInstructions,
  updateTraining,
} from "@/lib/cv-training/server-store"
import type { TrainingEntryInput } from "@/lib/cv-training/types"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Train my CV Writer — private per signed-in account.
 * The owner is always taken from the session cookie, never from the request.
 */

function errorResponse(error: { status: number; code: string; message: string }) {
  return NextResponse.json({ error: error.message, code: error.code }, { status: error.status })
}

export async function GET() {
  const ctx = await getTrainingContext()
  if (!ctx.ok) return errorResponse(ctx.error)
  const result = await listTraining(ctx.ctx)
  if (!result.ok) return errorResponse(result.error)
  return NextResponse.json({ entries: result.entries }, { headers: { "Cache-Control": "no-store" } })
}

type PostBody =
  | { action: "create"; entries: TrainingEntryInput[] }
  | { action: "saveCore"; content: string; source?: string }
  | { action: "activateCore"; id: string }
  | { action: "clearCore" }

export async function POST(request: Request) {
  const ctx = await getTrainingContext()
  if (!ctx.ok) return errorResponse(ctx.error)

  let body: PostBody
  try {
    body = (await request.json()) as PostBody
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 })
  }

  if (body.action === "saveCore") {
    const content = typeof body.content === "string" ? body.content.trim() : ""
    if (!content) return NextResponse.json({ error: "Instructions are empty." }, { status: 400 })
    const result = await saveCoreInstructions(ctx.ctx, content, body.source ?? "manual")
    if (!result.ok) return errorResponse(result.error)
    return NextResponse.json({ entry: result.entry })
  }

  if (body.action === "activateCore") {
    if (typeof body.id !== "string") return NextResponse.json({ error: "Missing id." }, { status: 400 })
    const result = await activateCoreInstructions(ctx.ctx, body.id)
    if (!result.ok) return errorResponse(result.error)
    return NextResponse.json({ entry: result.entry })
  }

  if (body.action === "clearCore") {
    const result = await clearCoreInstructions(ctx.ctx)
    if (!result.ok) return errorResponse(result.error)
    return NextResponse.json({ ok: true })
  }

  if (body.action === "create") {
    const entries = Array.isArray(body.entries) ? body.entries.slice(0, 2000) : []
    if (entries.length === 0) return NextResponse.json({ error: "Nothing to save." }, { status: 400 })
    // Core instructions are only created through saveCore (keeps a single active version).
    const learnings = entries.filter((e) => e.kind !== "core_instructions")
    const cores = entries.filter((e) => e.kind === "core_instructions")
    const result = await insertTraining(ctx.ctx, learnings)
    if (!result.ok) return errorResponse(result.error)
    const created = [...result.entries]
    // Imported core instructions: save the active one as a new version, keep others as history.
    for (const core of cores) {
      if (core.status === "active" && core.content?.trim()) {
        const saved = await saveCoreInstructions(ctx.ctx, core.content, core.source ?? "import")
        if (!saved.ok) return errorResponse(saved.error)
        created.push(saved.entry)
      } else if (core.content?.trim()) {
        const saved = await insertTraining(ctx.ctx, [{ ...core, status: "inactive" }])
        if (!saved.ok) return errorResponse(saved.error)
        created.push(...saved.entries)
      }
    }
    return NextResponse.json({ entries: created })
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 })
}

export async function PATCH(request: Request) {
  const ctx = await getTrainingContext()
  if (!ctx.ok) return errorResponse(ctx.error)
  let body: { id?: string; patch?: TrainingEntryInput }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 })
  }
  if (typeof body.id !== "string" || !body.patch) {
    return NextResponse.json({ error: "Missing id or changes." }, { status: 400 })
  }
  // Core instruction versions change only via saveCore / activateCore.
  const { kind: _kind, ...patch } = body.patch
  const result = await updateTraining(ctx.ctx, body.id, patch)
  if (!result.ok) return errorResponse(result.error)
  return NextResponse.json({ entry: result.entry })
}

export async function DELETE(request: Request) {
  const ctx = await getTrainingContext()
  if (!ctx.ok) return errorResponse(ctx.error)
  const id = new URL(request.url).searchParams.get("id")?.trim()
  if (!id) return NextResponse.json({ error: "Missing id." }, { status: 400 })
  const result = await deleteTraining(ctx.ctx, id)
  if (!result.ok) return errorResponse(result.error)
  return NextResponse.json({ ok: true })
}
