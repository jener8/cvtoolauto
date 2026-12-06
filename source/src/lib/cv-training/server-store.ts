import type { SupabaseClient } from "@supabase/supabase-js"
import { getServerCvUser } from "@/lib/cv-auth-session-server"
import { getSupabaseEnv } from "@/lib/supabase/config"
import { isSupabaseServerAuthConfigured } from "@/lib/supabase/server-auth-config"
import { createServerServiceSupabaseClient } from "@/lib/supabase/server-service-client"
import type {
  TrainingDetails,
  TrainingEntry,
  TrainingEntryInput,
  TrainingKind,
  TrainingScope,
  TrainingStatus,
} from "@/lib/cv-training/types"

const TABLE = "cv_training_entries"

export type TrainingStoreError = {
  status: number
  code: "unauthorized" | "not_configured" | "table_missing" | "not_found" | "db_error"
  message: string
}

export type TrainingStoreContext = { client: SupabaseClient; username: string }

type Row = {
  id: string
  kind: TrainingKind
  category: string
  title: string
  content: string
  source: string
  source_excerpt: string | null
  rationale: string | null
  effect: string | null
  scope: TrainingScope
  role_categories: string[] | null
  status: TrainingStatus
  details: TrainingDetails | null
  resume_version_id: string | null
  created_at: string
  updated_at: string
}

const SELECT_COLUMNS =
  "id, kind, category, title, content, source, source_excerpt, rationale, effect, scope, role_categories, status, details, resume_version_id, created_at, updated_at"

function mapRow(row: Row): TrainingEntry {
  return {
    id: row.id,
    kind: row.kind,
    category: row.category,
    title: row.title,
    content: row.content,
    source: row.source,
    sourceExcerpt: row.source_excerpt,
    rationale: row.rationale,
    effect: row.effect,
    scope: row.scope === "roles" ? "roles" : "global",
    roleCategories: Array.isArray(row.role_categories) ? row.role_categories : [],
    status: row.status,
    details: row.details && typeof row.details === "object" ? row.details : {},
    resumeVersionId: row.resume_version_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const MAX_TEXT = 60_000

function clip(value: unknown, max = MAX_TEXT): string | undefined {
  if (typeof value !== "string") return undefined
  return value.length > max ? value.slice(0, max) : value
}

/** Whitelist + normalise client input. Never accepts owner/user ids from the client. */
export function toRowPatch(input: TrainingEntryInput): Record<string, unknown> {
  const patch: Record<string, unknown> = {}
  if (input.kind === "core_instructions" || input.kind === "learning" || input.kind === "role_category") {
    patch.kind = input.kind
  }
  if (typeof input.category === "string") patch.category = input.category.slice(0, 64)
  const title = clip(input.title, 300)
  if (title !== undefined) patch.title = title
  const content = clip(input.content)
  if (content !== undefined) patch.content = content
  const source = clip(input.source, 300)
  if (source !== undefined) patch.source = source
  if (input.sourceExcerpt !== undefined) patch.source_excerpt = clip(input.sourceExcerpt, 4000) ?? null
  if (input.rationale !== undefined) patch.rationale = clip(input.rationale, 4000) ?? null
  if (input.effect !== undefined) patch.effect = clip(input.effect, 4000) ?? null
  if (input.scope === "global" || input.scope === "roles") patch.scope = input.scope
  if (Array.isArray(input.roleCategories)) {
    patch.role_categories = input.roleCategories
      .filter((r): r is string => typeof r === "string" && r.trim().length > 0)
      .map((r) => r.slice(0, 80))
      .slice(0, 30)
  }
  if (input.status === "proposed" || input.status === "active" || input.status === "inactive") {
    patch.status = input.status
  }
  if (input.details && typeof input.details === "object") patch.details = input.details
  if (input.resumeVersionId !== undefined) {
    patch.resume_version_id = typeof input.resumeVersionId === "string" ? input.resumeVersionId.slice(0, 120) : null
  }
  return patch
}

function classifyDbError(error: { code?: string; message?: string }): TrainingStoreError {
  const msg = error.message ?? ""
  if (error.code === "42P01" || error.code === "PGRST205" || /cv_training_entries/.test(msg)) {
    return {
      status: 503,
      code: "table_missing",
      message:
        "Training storage is not set up yet. Run scripts/026_cv_training.sql in the Supabase SQL editor.",
    }
  }
  // Do not echo DB messages to the client (may contain content); log a code only.
  console.error("[cv-training] database error", { code: error.code })
  return { status: 500, code: "db_error", message: "Could not access your training. Please try again." }
}

export async function getTrainingContext(): Promise<
  { ok: true; ctx: TrainingStoreContext } | { ok: false; error: TrainingStoreError }
> {
  const user = await getServerCvUser()
  if (!user) {
    return { ok: false, error: { status: 401, code: "unauthorized", message: "Please sign in." } }
  }
  if (!getSupabaseEnv() || !isSupabaseServerAuthConfigured()) {
    return {
      ok: false,
      error: { status: 503, code: "not_configured", message: "Cloud storage is not configured." },
    }
  }
  const client = await createServerServiceSupabaseClient()
  if (!client) {
    return {
      ok: false,
      error: { status: 503, code: "not_configured", message: "Could not connect to cloud storage." },
    }
  }
  return { ok: true, ctx: { client, username: user.username.trim().toLowerCase() } }
}

export async function listTraining(
  ctx: TrainingStoreContext,
  filter?: { kind?: TrainingKind; status?: TrainingStatus },
): Promise<{ ok: true; entries: TrainingEntry[] } | { ok: false; error: TrainingStoreError }> {
  let query = ctx.client
    .from(TABLE)
    .select(SELECT_COLUMNS)
    .eq("owner_username", ctx.username)
    .order("created_at", { ascending: false })
    .limit(2000)
  if (filter?.kind) query = query.eq("kind", filter.kind)
  if (filter?.status) query = query.eq("status", filter.status)
  const { data, error } = await query
  if (error) return { ok: false, error: classifyDbError(error) }
  return { ok: true, entries: ((data ?? []) as Row[]).map(mapRow) }
}

export async function insertTraining(
  ctx: TrainingStoreContext,
  inputs: TrainingEntryInput[],
): Promise<{ ok: true; entries: TrainingEntry[] } | { ok: false; error: TrainingStoreError }> {
  if (inputs.length === 0) return { ok: true, entries: [] }
  const rows = inputs.map((input) => ({ ...toRowPatch(input), owner_username: ctx.username }))
  const { data, error } = await ctx.client.from(TABLE).insert(rows).select(SELECT_COLUMNS)
  if (error) return { ok: false, error: classifyDbError(error) }
  return { ok: true, entries: ((data ?? []) as Row[]).map(mapRow) }
}

export async function updateTraining(
  ctx: TrainingStoreContext,
  id: string,
  input: TrainingEntryInput,
): Promise<{ ok: true; entry: TrainingEntry } | { ok: false; error: TrainingStoreError }> {
  const patch = { ...toRowPatch(input), updated_at: new Date().toISOString() }
  const { data, error } = await ctx.client
    .from(TABLE)
    .update(patch)
    .eq("id", id)
    .eq("owner_username", ctx.username)
    .select(SELECT_COLUMNS)
    .maybeSingle()
  if (error) return { ok: false, error: classifyDbError(error) }
  if (!data) return { ok: false, error: { status: 404, code: "not_found", message: "Entry not found." } }
  return { ok: true, entry: mapRow(data as Row) }
}

export async function deleteTraining(
  ctx: TrainingStoreContext,
  id: string,
): Promise<{ ok: true } | { ok: false; error: TrainingStoreError }> {
  const { error } = await ctx.client
    .from(TABLE)
    .delete()
    .eq("id", id)
    .eq("owner_username", ctx.username)
  if (error) return { ok: false, error: classifyDbError(error) }
  return { ok: true }
}

/** Save new core instructions as a new version; previous active version becomes inactive. */
export async function saveCoreInstructions(
  ctx: TrainingStoreContext,
  content: string,
  source: string,
): Promise<{ ok: true; entry: TrainingEntry } | { ok: false; error: TrainingStoreError }> {
  const existing = await listTraining(ctx, { kind: "core_instructions" })
  if (!existing.ok) return existing
  const version = existing.entries.reduce((max, e) => Math.max(max, e.details.version ?? 0), 0) + 1

  const inserted = await insertTraining(ctx, [
    {
      kind: "core_instructions",
      category: "writing_rule",
      title: `Core CV-writing instructions v${version}`,
      content,
      source: source || "manual",
      scope: "global",
      status: "active",
      details: { version },
    },
  ])
  if (!inserted.ok) return inserted
  const entry = inserted.entries[0]!

  const { error } = await ctx.client
    .from(TABLE)
    .update({ status: "inactive", updated_at: new Date().toISOString() })
    .eq("owner_username", ctx.username)
    .eq("kind", "core_instructions")
    .eq("status", "active")
    .neq("id", entry.id)
  if (error) return { ok: false, error: classifyDbError(error) }
  return { ok: true, entry }
}

/** Restore an older core-instructions version as the active one. */
export async function activateCoreInstructions(
  ctx: TrainingStoreContext,
  id: string,
): Promise<{ ok: true; entry: TrainingEntry } | { ok: false; error: TrainingStoreError }> {
  const now = new Date().toISOString()
  const { error } = await ctx.client
    .from(TABLE)
    .update({ status: "inactive", updated_at: now })
    .eq("owner_username", ctx.username)
    .eq("kind", "core_instructions")
    .neq("id", id)
  if (error) return { ok: false, error: classifyDbError(error) }
  return updateTraining(ctx, id, { status: "active" })
}

/** Stop using saved core instructions. Versions stay in history (inactive) unless deleted. */
export async function clearCoreInstructions(
  ctx: TrainingStoreContext,
): Promise<{ ok: true } | { ok: false; error: TrainingStoreError }> {
  const { error } = await ctx.client
    .from(TABLE)
    .update({ status: "inactive", updated_at: new Date().toISOString() })
    .eq("owner_username", ctx.username)
    .eq("kind", "core_instructions")
    .eq("status", "active")
  if (error) return { ok: false, error: classifyDbError(error) }
  return { ok: true }
}

/** Active training for prompt building. Returns [] (never throws) when unavailable. */
export async function loadActiveTrainingForCurrentUser(): Promise<TrainingEntry[]> {
  try {
    const ctx = await getTrainingContext()
    if (!ctx.ok) return []
    const result = await listTraining(ctx.ctx, { status: "active" })
    return result.ok ? result.entries : []
  } catch {
    return []
  }
}
