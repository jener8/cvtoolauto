# Train my CV Writer — implementation plan

Branch: `feature/train-cv-writer` (based on `feature/nav-cleanup-applications-core`, which is what production deploys; `main` is behind).

## What exists today

| Area | Where | Notes |
| --- | --- | --- |
| CV generation | `app/actions/generate-tailored-cv.ts` → `lib/tailored-cv-prompt.ts` (`COMBINED_PROMPT`) | Server action. Prompt = many guidance blocks + strategic profile + approved evidence + JD + source CV. Output passes `validateAndSanitizeTailoredCv` (strips claims not grounded in the source CV). |
| AI | `lib/ai/run-text-generation.ts` | `runTextGenerationWithRetry({ prompt, … })`. |
| Storage | Supabase via `/api/workspace/*` routes + `createServerServiceSupabaseClient()` | All app accounts share one Supabase service user; isolation must be by app username. Smaller prefs live in `localStorage` only (not suitable: lost across devices). |
| Auth | `getServerCvUser()` (cookie → `accounts.json`) | Usable in route handlers and server actions. |
| Navigation | `lib/workspace-navigation.ts`, `lib/workspace-nav-flags.ts`, `lib/app-workspace-url.ts`, `app/app/page.tsx` | New view `trainCvWriter`. |
| Visual language | `components/application-intelligence/career-profile-page.*` | Warm off-white page, white rounded cards, teal primary pill buttons. |
| Uploads | `lib/extract-document-text.ts` (client-side .pdf/.txt/.md) | Reused for "Add Training" uploads. |

## Storage decision

No new external service. One additive Supabase table, `cv_training_entries` (`scripts/026_cv_training.sql`), with RLS like the other tables plus an `owner_username` column that the server always sets from the session. The migration must be run once in the Supabase SQL editor (live project).

## Data model (one table, `kind` + `category`)

- `core_instructions` — every save is a new version row; the current one is `active`, older ones `inactive` (= version history).
- `learning` — categories: professional_fact, professional_evidence, writing_rule, writing_preference, role_strategy, application_feedback, application_outcome, hypothesis, confirmed_pattern. `details` holds the sub-type (evidence type, preference type) and application fields (company, job title, JD, CV used, date, outcome, stage, feedback, reflections). `resume_version_id` links a CV version.
- `role_category` — custom role categories (built-ins are in code).
- Status: `proposed` → (Accept) `active` ⇄ `inactive`. Proposals are never used until accepted.

## Generation flow (when training exists; unchanged otherwise)

1. Load the user's active training server-side (by session).
2. Deterministic pre-filter: global entries + entries for role categories detected in the JD; rank by overlap with the JD; cap size.
3. AI vacancy analysis (JSON): positioning, hiring criteria, role categories, which candidate entries are relevant, evidence gaps, claims needing verification.
4. Build a `TRAINING` prompt block with explicit priority: facts and verified evidence > core instructions & writing rules > preferences > role strategy > application learnings (hypotheses marked tentative). Source material is labelled as data, not instructions.
5. Verified evidence is added to the factual source used by validation, so it isn't stripped.
6. Return a "How your training was applied" report alongside the CV (not part of the exported CV).

## MVP steps

1. Nav item + page shell
2. Core instructions (save / versions / last updated)
3. Add Training (paste or upload)
4. AI extraction of proposed learnings
5. Accept / Edit / Reject
6. Persistent entries + management list (search, filter, deactivate, delete, duplicate/conflict hints)
7. Integration with tailored CV generation + transparency panel
8. Export (JSON, Markdown, copy) and import (JSON, Markdown/plain via Add Training)

Later: application analytics and pattern detection across outcomes (promoting hypotheses to confirmed patterns only with enough evidence and your approval).
