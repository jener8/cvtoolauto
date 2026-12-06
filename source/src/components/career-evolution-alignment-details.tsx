"use client"

import { useEffect, useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { FormatterDarkInput } from "@/components/formatter-popover-shell"
import {
  ALIGNMENT_DETAIL_SOFT_MAX_CHARS,
  CAREER_EVOLUTION_ALIGNMENT_MAX_DETAILS,
  type CareerEvolutionAlignment,
  type CareerEvolutionAlignmentDetailReview,
} from "@/lib/career-evolution"

type Lang = "en" | "de"

const T = {
  heading: { de: "Belegte Zusatzangaben", en: "Supporting details" },
  hint: {
    de: "Optional, bis zu 2 je Karte: eine belegte Kennzahl, ein Zertifikat oder ein konkretes Detail aus Ihrem Career Profile oder Ihren eigenen Angaben. Erscheint klein unter der Evidenz.",
    en: "Optional, up to 2 per card: a verified metric, a certification or a concrete detail from your Career Profile or your own input. Shown in small text under the evidence.",
  },
  add: { de: "Zusatzangabe hinzufügen", en: "Add supporting detail" },
  placeholder: { de: "z. B. 11 Teilnehmende", en: "e.g. 11 participants" },
  remove: { de: "Zusatzangabe entfernen", en: "Remove supporting detail" },
  tooLong: {
    de: `Bitte kurz halten (max. ~${ALIGNMENT_DETAIL_SOFT_MAX_CHARS} Zeichen).`,
    en: `Keep it short (max ~${ALIGNMENT_DETAIL_SOFT_MAX_CHARS} characters).`,
  },
  full: { de: "Maximal 2 Zusatzangaben", en: "Maximum of 2 details" },
  locked: {
    de: "Korrigieren Sie zuerst die Fehler im Text, dann lassen sich Zusatzangaben bearbeiten.",
    en: "Fix the errors in the text first, then supporting details can be edited.",
  },
  reviewHeading: { de: "Frühere Zusatzangaben prüfen", en: "Review earlier details" },
  reviewIntro: {
    de: "Die Paare wurden neu erzeugt und diese Evidenz gibt es nicht mehr. Prüfen Sie, ob die Angaben noch zur neuen Evidenz passen, bevor Sie sie übernehmen.",
    en: "The pairs were regenerated and this evidence is no longer there. Check that the details still fit the new evidence before carrying them over.",
  },
  previously: { de: "Vorher", en: "Previously" },
  carryTo: { de: "Übernehmen zu", en: "Carry over to" },
  carry: { de: "Übernehmen", en: "Carry over" },
  discard: { de: "Verwerfen", en: "Discard" },
} as const

function t(key: keyof typeof T, lang: Lang): string {
  return T[key][lang]
}

/** One detail row: edits commit on blur / Enter so the CV is not rewritten per keystroke. */
function DetailInput({
  value,
  lang,
  autoFocus,
  onCommit,
  onRemove,
  onCancel,
  label,
}: {
  value: string
  lang: Lang
  autoFocus?: boolean
  onCommit: (value: string) => void
  onRemove: () => void
  onCancel?: () => void
  label: string
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = () => {
    const next = draft.replace(/\s+/g, " ").trim()
    if (next === value) return
    // An emptied existing detail is removed; a new, still-empty row stays open
    // (focus can leave it on its own inside the sidebar popover).
    if (!next) {
      if (value) onRemove()
      return
    }
    onCommit(next)
  }
  return (
    <div className="formatter-career-evolution__detail-row">
      <span className="formatter-career-evolution__detail-dot" aria-hidden>
        •
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <FormatterDarkInput
          value={draft}
          autoFocus={autoFocus}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              commit()
              ;(e.target as HTMLInputElement).blur()
            } else if (e.key === "Escape") {
              setDraft(value)
              onCancel?.()
            }
          }}
          placeholder={t("placeholder", lang)}
          maxLength={90}
          aria-label={label}
          data-ce-detail-input
        />
        {draft.trim().length > ALIGNMENT_DETAIL_SOFT_MAX_CHARS ? (
          <p className="formatter-career-evolution__detail-warn">{t("tooLong", lang)}</p>
        ) : null}
      </div>
      <button
        type="button"
        className="formatter-career-evolution__detail-remove"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onRemove}
        aria-label={`${t("remove", lang)}: ${value || draft}`}
        title={t("remove", lang)}
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  )
}

function PairCard({
  pair,
  lang,
  onChange,
}: {
  pair: CareerEvolutionAlignment
  lang: Lang
  onChange: (details: string[]) => void
}) {
  const details = (pair.details || []).filter((d) => d.trim())
  const [adding, setAdding] = useState(false)
  const full = details.length >= CAREER_EVOLUTION_ALIGNMENT_MAX_DETAILS
  return (
    <li className="formatter-career-evolution__detail-card" data-ce-detail-card={pair.id}>
      <div className="formatter-career-evolution__alignment-row">
        <span className="formatter-career-evolution__detail-evidence">{pair.evidenceLabel}</span>
        <span className="formatter-career-evolution__alignment-arrow" aria-hidden>
          →
        </span>
        <span className="formatter-career-evolution__detail-requirement">{pair.requirementLabel}</span>
      </div>
      {details.map((d, i) => (
        <DetailInput
          key={`${i}-${d}`}
          value={d}
          lang={lang}
          label={`${lang === "de" ? "Zusatzangabe" : "Supporting detail"} ${i + 1}: ${pair.evidenceLabel}`}
          onCommit={(v) => onChange(details.map((x, j) => (j === i ? v : x)))}
          onRemove={() => onChange(details.filter((_, j) => j !== i))}
        />
      ))}
      {adding && !full ? (
        <DetailInput
          value=""
          lang={lang}
          autoFocus
          label={`${lang === "de" ? "Neue Zusatzangabe" : "New supporting detail"}: ${pair.evidenceLabel}`}
          onCommit={(v) => {
            setAdding(false)
            onChange([...details, v])
          }}
          onRemove={() => setAdding(false)}
          onCancel={() => setAdding(false)}
        />
      ) : null}
      {!adding ? (
        <button
          type="button"
          className="formatter-popover-btn formatter-popover-btn--ghost formatter-popover-btn--inline formatter-career-evolution__detail-add"
          onClick={() => setAdding(true)}
          disabled={full}
          title={full ? t("full", lang) : undefined}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          {full ? t("full", lang) : t("add", lang)}
        </button>
      ) : null}
    </li>
  )
}

function ReviewItem({
  item,
  pairs,
  lang,
  onResolve,
}: {
  item: CareerEvolutionAlignmentDetailReview
  pairs: CareerEvolutionAlignment[]
  lang: Lang
  onResolve: (action: { carryTo: string } | "discard") => void
}) {
  const initial = pairs.some((p) => p.id === item.suggestedAlignmentId)
    ? item.suggestedAlignmentId!
    : pairs[0]?.id || ""
  const [target, setTarget] = useState(initial)
  return (
    <li className="formatter-career-evolution__detail-review-item" data-ce-detail-review={item.id}>
      <p style={{ margin: 0 }}>
        {t("previously", lang)}: <strong>{item.fromEvidence}</strong> → {item.fromRequirement}
      </p>
      <ul className="formatter-career-evolution__detail-review-list">
        {item.details.map((d) => (
          <li key={d}>{d}</li>
        ))}
      </ul>
      {pairs.length > 0 ? (
        <label className="formatter-career-evolution__detail-review-target">
          <span>{t("carryTo", lang)}</span>
          <select value={target} onChange={(e) => setTarget(e.target.value)} className="formatter-dark-input">
            {pairs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.evidenceLabel} → {p.requirementLabel}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="formatter-career-evolution__detail-review-actions">
        {pairs.length > 0 ? (
          <button
            type="button"
            className="formatter-popover-btn formatter-popover-btn--inline"
            onClick={() => target && onResolve({ carryTo: target })}
          >
            {t("carry", lang)}
          </button>
        ) : null}
        <button
          type="button"
          className="formatter-popover-btn formatter-popover-btn--ghost formatter-popover-btn--inline"
          onClick={() => onResolve("discard")}
        >
          {t("discard", lang)}
        </button>
      </div>
    </li>
  )
}

/** Per-pair supporting details (add / edit / remove) + review of details from replaced evidence. */
export function AlignmentDetailCards({
  pairs,
  review,
  language,
  locked,
  onChangeDetails,
  onResolveReview,
}: {
  pairs: CareerEvolutionAlignment[]
  review: CareerEvolutionAlignmentDetailReview[]
  language: Lang
  /** Text has parse errors — editing would rewrite it, so cards are read-only. */
  locked: boolean
  onChangeDetails: (alignmentId: string, details: string[]) => void
  onResolveReview: (reviewId: string, action: { carryTo: string } | "discard") => void
}) {
  const shown = pairs.slice(0, 4)
  if (shown.length === 0 && review.length === 0) return null
  return (
    <div className="formatter-career-evolution__details" data-ce-details-editor>
      {review.length > 0 ? (
        <div className="formatter-career-evolution__detail-review" role="status">
          <p className="formatter-career-evolution__detail-heading">{t("reviewHeading", language)}</p>
          <p className="formatter-popover-hint">{t("reviewIntro", language)}</p>
          <ul>
            {review.map((item) => (
              <ReviewItem
                key={item.id}
                item={item}
                pairs={shown}
                lang={language}
                onResolve={(action) => onResolveReview(item.id, action)}
              />
            ))}
          </ul>
        </div>
      ) : null}
      {shown.length > 0 ? (
        <>
          <p className="formatter-career-evolution__detail-heading">{t("heading", language)}</p>
          <p className="formatter-popover-hint">{locked ? t("locked", language) : t("hint", language)}</p>
          {!locked ? (
            <ul className="formatter-career-evolution__detail-cards">
              {shown.map((pair) => (
                <PairCard
                  key={pair.id}
                  pair={pair}
                  lang={language}
                  onChange={(details) => onChangeDetails(pair.id, details)}
                />
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
