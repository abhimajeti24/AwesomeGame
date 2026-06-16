# Analytics Event Taxonomy

Human-authored taxonomy (PRD EPIC 7). Events are emitted **server-side** unless noted —
the server is authoritative for game/progress events. `distinct_id` is the **couple**
(`coupleLinkId`), since couple-level retention is the product's true-north metric (PRD §18).

> **PRIVACY (PRD §19):** events carry only metadata — ids, gameType, numeric scores,
> counts, durations, XP. NEVER intimate content (answers, guesses, quiz/draw text,
> prompts). The typed helpers in `apps/server/src/analytics/posthog.ts` are the only
> sanctioned event surface; do not call `client.capture` directly with raw content.

## Server events

| Event | When | Properties |
|-------|------|------------|
| `pairing_completed` | a `CoupleLink` becomes active | `coupleLinkId` |
| `session_created` | `POST /api/sessions` succeeds | `coupleLinkId`, `gameType`, `sessionId` |
| `session_started` | both partners `ready`, game begins | `coupleLinkId`, `gameType`, `sessionId` |
| `session_completed` | a game finishes (`finalizeGame`) | `coupleLinkId`, `gameType`, `sessionId`, `xpAwarded` |
| `streak_incremented` | streak grows on completion | `coupleLinkId`, `streakDays` |
| `streak_reset` | streak resets to 1 on completion | `coupleLinkId` |

**Derived metrics (computed in PostHog, no extra event needed):**
- *Game Completion Rate* = `session_completed` / `session_started`.
- *Abandonment* = `session_created` not followed by `session_started` (or started-not-completed).
- *Couple Retention* = couples with `session_completed` in the period.

## Client events (`posthog-js`, `apps/web/lib/posthog.tsx`)

| Event | When |
|-------|------|
| `$pageview` | route change |
| `identify` | sign-in (distinct = Clerk userId) / `reset` on sign-out |

## Not yet instrumented
- `subscription_started` / `subscription_cancelled` — **payments deferred**, add with billing.
- `session_abandoned` as an explicit event — currently derived (see above). Add an explicit
  emit if a dedicated abandonment funnel is needed.
