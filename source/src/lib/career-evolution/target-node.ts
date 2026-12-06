/**
 * Career Evolution target node — the advertised role at the end of the timeline.
 * Built per CV from the vacancy attached to that CV. Never dated; omitted without a vacancy.
 * Title and employer are copied from the vacancy, never invented.
 */

import type {
  CareerEvolutionConfig,
  CareerEvolutionMilestone,
  CareerEvolutionTargetNode,
} from "@/lib/career-evolution/types"

export type CareerEvolutionVacancy = {
  /** Job description attached to the CV. */
  jobDescription?: string
  /** CV target role (often the application name, e.g. "Company — Title"). */
  targetRole?: string
  /** Employer from the application. */
  targetCompany?: string
}

/** Gender / inclusivity markers that strongly signal an advertised job-title line. */
const GENDER_MARKER =
  /\((?:\s*[mwdfxi]\s*[\/|,]\s*){1,3}[mwdfxi]\s*\)|\(\s*all genders?\s*\)|\(\s*gn\s*\)|\(\s*m\/w\/d\s*\)|\w(?::|\*|_|\/-?)in\b|\w(?::|\*|_)innen\b/i

const ROLE_WORDS =
  /\b(manager|managerin|lead|leiter|leiterin|leitung|head|director|direktor|designer|designerin|researcher|specialist|spezialist|referent|referentin|sachbearbeiter|sachgebietsleiter|engineer|entwickler|entwicklerin|consultant|berater|beraterin|analyst|analystin|architect|architekt|officer|coordinator|koordinator|koordinatorin|strategist|owner|scientist|expert|experte|expertin|mitarbeiter|mitarbeiterin|produktmanager|teamleiter|teamleitung|abteilungsleiter|projektleiter|projektleitung)\b/i

const NON_TITLE_LINE =
  /^(about|über uns|wir über uns|stellenausschreibung|stellenangebot|job description|job ad|your tasks|ihre aufgaben|aufgaben|profil|benefits|wir bieten|we offer|kontakt|contact|bewerbung|apply)\b/i

function cleanLine(line: string): string {
  return line
    .replace(/^\s*(?:#{1,6}\s*|[-*•]\s+|\*\*)/, "")
    .replace(/\*\*$/, "")
    .replace(/\s+/g, " ")
    .trim()
}

/** Pull the role out of "Wir suchen eine:n … (w/d/m) …" style sentences. */
function titleFromSentence(line: string): string {
  const m = line.match(
    /\b(?:suchen|sucht|besetzen|looking for|hiring|seeking)\b.*?\b(?:eine:n|eine\*n|einen|eine|ein|a|an)\s+(.+)$/i,
  )
  if (!m?.[1]) return line
  return m[1]
    .replace(/\s+(?:zum|zur|ab|in vollzeit|in teilzeit|befristet|unbefristet)\b.*$/i, "")
    .replace(/[.,;:]\s*$/, "")
    .trim()
}

/**
 * Vacancy headlines are sometimes followed by more text on the same line
 * ("… (w/d/m) für UX-Design. Sie leiten ein kleines Team …"). Keep only the title:
 * cut at the first sentence end after the gender marker.
 */
function cutAfterTitleSentence(line: string): string {
  const marker = line.match(GENDER_MARKER)
  if (!marker || marker.index == null) return line
  const after = line.slice(marker.index + marker[0].length)
  const end = after.search(/[.!?]\s+(?=[A-ZÄÖÜ])/)
  if (end < 0) return line.replace(/[.!?]\s*$/, "").trim()
  return (line.slice(0, marker.index + marker[0].length) + after.slice(0, end)).trim()
}

function scoreTitleLine(line: string): number {
  if (line.length < 4 || line.length > 160) return -1
  if (NON_TITLE_LINE.test(line)) return -1
  if (/https?:\/\/|@|www\./i.test(line)) return -1
  let score = 0
  if (GENDER_MARKER.test(line)) score += 6
  if (ROLE_WORDS.test(line)) score += 3
  if (line.length <= 90) score += 1
  if (/[.!?]$/.test(line) && !GENDER_MARKER.test(line)) score -= 3
  if (line.split(" ").length > 16) score -= 2
  return score
}

/**
 * The advertised job title, verbatim from the vacancy text.
 * Falls back to the CV target role (with a "Company — " prefix removed).
 */
export function extractAdvertisedJobTitle(vacancy: CareerEvolutionVacancy): string {
  const jd = vacancy.jobDescription?.trim() || ""
  if (jd) {
    const lines = jd
      .split(/\r?\n/)
      .map(cleanLine)
      .filter(Boolean)
      .slice(0, 30)
    let best: { line: string; score: number; index: number } | null = null
    lines.forEach((raw, index) => {
      const line = GENDER_MARKER.test(raw) ? cutAfterTitleSentence(titleFromSentence(raw)) : raw
      // Earlier lines are more likely the headline.
      const score = scoreTitleLine(line) - index * 0.15
      if (score >= 3 && (!best || score > best.score)) best = { line, score, index }
    })
    if (best) return (best as { line: string }).line
  }

  const role = vacancy.targetRole?.trim() || ""
  if (!role) return ""
  const company = vacancy.targetCompany?.trim()
  if (company) {
    const prefix = new RegExp(`^${company.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[—–-]\\s*`, "i")
    return role.replace(prefix, "").trim()
  }
  return role
}

/** True when the CV is attached to a vacancy (job description, or role + employer). */
export function hasTargetVacancy(vacancy: CareerEvolutionVacancy): boolean {
  if (vacancy.jobDescription?.trim()) return true
  return Boolean(vacancy.targetRole?.trim() && vacancy.targetCompany?.trim())
}

function hashString(input: string): string {
  let h = 5381
  for (let i = 0; i < input.length; i++) h = ((h << 5) + h + input.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

export function vacancyKeyFor(vacancy: CareerEvolutionVacancy): string {
  const norm = (s?: string) => (s || "").replace(/\s+/g, " ").trim().toLowerCase()
  return hashString(
    `${norm(vacancy.targetRole)}|${norm(vacancy.targetCompany)}|${norm(vacancy.jobDescription).slice(0, 6000)}`,
  )
}

function monthKey(value?: string): string {
  const v = (value || "").trim().toLowerCase()
  if (!v) return ""
  if (/^(present|heute|aktuell|current|now)$/.test(v)) return "9999-99"
  return v
}

/** The most recent primary-track milestone — where the step to the target role starts. */
export function lastCareerMilestone(
  config: Pick<CareerEvolutionConfig, "milestones" | "tracks">,
): CareerEvolutionMilestone | undefined {
  const parallelIds = new Set(
    (config.tracks || [])
      .filter((t) => /independent|unabhängig|parallel|freelance|consult/i.test(`${t.id} ${t.label}`))
      .map((t) => t.id),
  )
  const primary = (config.milestones || []).filter((m) => !m.trackId || !parallelIds.has(m.trackId))
  const pool = primary.length > 0 ? primary : config.milestones || []
  return [...pool].sort((a, b) =>
    (monthKey(b.end) || monthKey(b.start)).localeCompare(monthKey(a.end) || monthKey(a.start)),
  )[0]
}

/** Grounded fallback connection: names the capability the last node evidences. */
export function fallbackConnectionLabel(
  from: CareerEvolutionMilestone | undefined,
  language: "en" | "de",
): string | undefined {
  if (!from) return undefined
  const requirement = (from.jobRequirementAddressed || "").trim()
  if (requirement) {
    return language === "de" ? `${requirement} weiterführen` : `Building on ${requirement}`
  }
  const label = (from.label || from.officialTitle || "").trim()
  if (!label) return undefined
  return language === "de" ? `Aufbauend auf: ${label}` : `Building on: ${label}`
}

/** CV bullet lines for a milestone's role (evidence for the connection). Never invents. */
export function evidenceLinesForMilestone(
  resumeText: string,
  milestone: Pick<CareerEvolutionMilestone, "officialTitle" | "label"> | undefined,
  max = 6,
): string[] {
  const title = (milestone?.officialTitle || milestone?.label || "").trim().toLowerCase()
  if (!title || !resumeText) return []
  const lines = resumeText.split(/\r?\n/)
  const start = lines.findIndex((l) => l.replace(/^#+\s*/, "").trim().toLowerCase() === title)
  if (start < 0) return []
  const out: string[] = []
  for (let i = start + 1; i < lines.length && out.length < max; i++) {
    const line = lines[i]!.trim()
    if (/^#\s/.test(line) || /^[A-ZÄÖÜ][A-ZÄÖÜ &/-]{3,}$/.test(line)) break // next role or section
    if (/^[-•*]\s+/.test(line)) out.push(line.replace(/^[-•*]\s+/, ""))
  }
  return out
}

/** Deterministic target node for a vacancy (connection/contribution refined later by AI). */
export function buildTargetNode(
  config: Pick<CareerEvolutionConfig, "milestones" | "tracks">,
  vacancy: CareerEvolutionVacancy,
  language: "en" | "de",
): CareerEvolutionTargetNode | undefined {
  if (!hasTargetVacancy(vacancy)) return undefined
  const title = extractAdvertisedJobTitle(vacancy)
  if (!title) return undefined
  const from = lastCareerMilestone(config)
  return {
    title,
    employer: vacancy.targetCompany?.trim() || undefined,
    connectionLabel: fallbackConnectionLabel(from, language),
    fromMilestoneId: from?.id,
    vacancyKey: vacancyKeyFor(vacancy),
    origin: "auto",
    enriched: false,
  }
}

/**
 * Keep the target node in step with the CV's vacancy.
 * - No vacancy → automatic target removed (hand-edited targets stay).
 * - Vacancy changed → automatic target rebuilt.
 * - Hand-edited targets are never overwritten.
 */
export function syncCareerEvolutionTarget(
  config: CareerEvolutionConfig,
  vacancy: CareerEvolutionVacancy,
  language: "en" | "de",
): { config: CareerEvolutionConfig; changed: boolean } {
  const current = config.target
  if (current?.origin === "user") return { config, changed: false }
  if (!hasTargetVacancy(vacancy) || config.milestones.length === 0) {
    if (!current) return { config, changed: false }
    return { config: { ...config, target: undefined }, changed: true }
  }
  const key = vacancyKeyFor(vacancy)
  if (current && current.vacancyKey === key) {
    // Re-anchor if the start milestone was removed.
    if (current.fromMilestoneId && !config.milestones.some((m) => m.id === current.fromMilestoneId)) {
      const from = lastCareerMilestone(config)
      return {
        config: { ...config, target: { ...current, fromMilestoneId: from?.id } },
        changed: true,
      }
    }
    return { config, changed: false }
  }
  const next = buildTargetNode(config, vacancy, language)
  return { config: { ...config, target: next }, changed: next !== current }
}

/** Target node to draw, or null (hidden, missing, or nothing to connect to). */
export function targetNodeForRender(config: CareerEvolutionConfig): CareerEvolutionTargetNode | null {
  if (config.showTarget === false) return null
  const t = config.target
  if (!t?.title?.trim()) return null
  return t
}

export function targetNodeKicker(language: "en" | "de"): string {
  return language === "de" ? "Nächster Schritt" : "Next step"
}

/** Stages shown next to a target node (most recent primary-track stages, oldest first). */
export const TARGET_TIMELINE_STAGE_COUNT = 3

export function timelineStagesForTarget(
  config: Pick<CareerEvolutionConfig, "milestones" | "tracks">,
): CareerEvolutionMilestone[] {
  const parallelIds = new Set(
    (config.tracks || [])
      .filter((t) => /independent|unabhängig|parallel|freelance|consult/i.test(`${t.id} ${t.label}`))
      .map((t) => t.id),
  )
  const primary = (config.milestones || []).filter((m) => !m.trackId || !parallelIds.has(m.trackId))
  const pool = primary.length > 0 ? primary : config.milestones || []
  return [...pool]
    .sort((a, b) =>
      (monthKey(a.end) || monthKey(a.start)).localeCompare(monthKey(b.end) || monthKey(b.start)),
    )
    .slice(-TARGET_TIMELINE_STAGE_COUNT)
}

const NOTE_STOPWORDS = new Set(
  "und oder mit für von der die das den dem des ein eine einer eines im in am an auf aus bei durch als zur zum über the and for with from into of to on in at by as".split(
    " ",
  ),
)

function stems(text: string): Set<string> {
  const out = new Set<string>()
  for (const w of text.toLowerCase().split(/[^a-zäöüß0-9]+/)) {
    if (w.length < 4 || NOTE_STOPWORDS.has(w)) continue
    out.add(w.slice(0, 5))
  }
  return out
}

/**
 * An evidence note is kept only if it is backed by the station's CV lines:
 * every number in it appears in the evidence, and it shares wording with it.
 */
export function isEvidenceNoteGrounded(note: string, evidence: string[]): boolean {
  const text = note.trim()
  if (!text || evidence.length === 0) return false
  const source = evidence.join(" ")
  const numbers = text.match(/\d+(?:[.,]\d+)?/g) || []
  for (const n of numbers) {
    if (!source.includes(n) && !source.includes(n.replace(",", ".")) && !source.includes(n.replace(".", ","))) {
      return false
    }
  }
  const sourceStems = stems(source)
  let shared = 0
  for (const s of stems(text)) if (sourceStems.has(s)) shared += 1
  return shared >= 1
}
