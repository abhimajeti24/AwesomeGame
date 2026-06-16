# LinkUp — Agent Guide

Real-time multiplayer gaming platform for **long-distance couples**. Two paired
partners enter a shared room and play synchronized games together.

This file is the living context for any AI coding session (Claude Code / Cursor).
Read it fully before writing code. Authoritative sources:
- **`PRD_LongDistanceCouplesGamingPlatform.md`** — product spec (market, games, monetization, scale).
- **`PLAN.md`** — the implementation plan we are executing, with the numbered build sequence.

> **Scope decision in effect: payments are DEFERRED.** No Stripe, no billing, no
> premium gating. All games/packs are free. Schema keeps `isPremium` flags +
> commented-out `Subscription`/`Purchase` models reserved so billing can be added
> later with no destructive migration. Do not build payment code unless asked.

---

## Current status (build sequence from PLAN.md §10)

| Step | Feature | State |
|------|---------|-------|
| 1 | Monorepo + tooling | ✅ done |
| 2 | DB foundation (Prisma schema, seed, client) | ✅ done |
| 3 | Auth (Clerk web + server token verify) | ✅ done |
| 4 | Onboarding + `POST /api/users/profile` | ✅ done |
| 5 | Couple pairing (invite/accept, race-safe) | ✅ done |
| 6 | Socket core (join_room, presence, ready) | ✅ done |
| 7 | Session lifecycle (`/api/sessions`, game_invite) | ✅ done |
| 8 | Game: Would You Rather | ✅ done |
| 9 | Game: Guess My Answer | ✅ done |
| 10 | Game: Couple Quiz | ✅ done |
| 11 | Game: Drawing & Guessing | ✅ done |
| 12 | Gamification (XP/levels/streaks → CoupleProgress) | ✅ done |
| 13 | Analytics (PostHog events) | ✅ done |
| 14 | Admin panel (role-gated, `/admin`) | ✅ done |

**🎉 Phase 1 / MVP code-complete (steps 1–14).** Remaining before launch: provision live
services + run the migration/seed (see below), then manual QA of the real-time flow.

**Not yet provisioned (deferred to end):** live Postgres, Redis, Clerk keys, PostHog keys,
`ADMIN_EMAILS`. All code typechecks and tests pass without them. See [Running locally](#running-locally).

---

## Architecture

Turborepo monorepo, npm workspaces.

```
apps/
  web/      Next.js 16 (App Router) + Tailwind 4 + Clerk. The PWA client.
  server/   Express + Socket.IO (persistent process). Auth, REST, real-time games.
packages/
  db/       Prisma schema + generated client + seeds. Exported as @linkup/db.
  types/    Shared Socket.IO contract (events + payloads). @linkup/types. SINGLE
            SOURCE OF TRUTH for web↔server messages — change here, both sides follow.
  config/   Shared tsconfig.base.json.
```

**Why a separate server (not Vercel serverless):** Socket.IO needs sticky persistent
connections. Web → Vercel; server → Railway/Render container. (Vercel Fluid Compute runs
Node, but persistent websockets still want a long-lived process.)

**State split (PRD §11):** hot in-flight game state lives in **Redis** keyed by room id
(`game:{roomId}`); on completion a summary is written to **Postgres** (`GameResult`).
Presence lives in Redis (`presence:{userId}`).

**Data model is couple-scoped:** XP, streaks, sessions, (future) subscription all hang
off `CoupleLink` (one row per couple). See `packages/db/prisma/schema.prisma`.

---

## The real-time flow (end to end)

```
signup → /onboarding (POST /api/users/profile creates User)
       → /pair (POST /api/couples/invite) → partner opens /pair/accept/[code]
         (POST /api/couples/accept, race-safe) → CoupleLink active
       → /lobby (GET /api/game-types; POST /api/sessions creates room +
         emits game_invite to partner's personal socket room)
       → /room/[id]: both emit join_room → both emit ready →
         server fires the game module's onStart → game_start → gameplay
```

Socket contract lives in `packages/types/src/index.ts`. Key events:
`join_room`, `ready`, `player_action` (C→S generic envelope), `state_update`,
`game_start`, `game_over`, `action_rejected`, `draw_stroke`, presence events.

`player_action` envelope: `{ roomId, actionType, payload }`. `actionType` namespaces
per game (e.g. `wyr_answer_submit`, `quiz_answer_submit`, `draw_stroke`).

---

## Game module pattern (how to add a game)

Every game is a `GameModule` (`apps/server/src/games/types.ts`):

```ts
interface GameModule {
  onStart(io, ctx): Promise<void>;                       // owns its game_start emit
  onAction(io, ctx, userId, action): Promise<void>;      // one player_action
}
// ctx = { roomId, coupleLinkId, userAId, userBId }
```

Existing modules: `wyr.ts`, `gma.ts`, `quiz.ts`, `drawing.ts`. Register in
`games/index.ts`. The socket layer (`socket/index.ts`) dispatches `ready`→`onStart`
and `player_action`→`onAction` after validating room membership.

**To add a game:**
1. Prisma models for its content + per-round records → `npx prisma generate`.
2. Seed file in `packages/db/prisma/seeds/<game>.ts`, wired into `seed.ts`.
3. Add `actionType`s + payload types to `@linkup/types`.
4. Server module in `apps/server/src/games/<game>.ts`; register it.
5. Web component in `apps/web/components/games/<Game>Game.tsx`; mount in
   `apps/web/app/room/[id]/page.tsx` (switch on `gameType`).
6. Add the row to the `GameType` seed in `seed.ts`.
7. Pure scoring/matching logic → a `util/` file **with a vitest test** (see
   `games/util/similarity.ts` + `.test.ts`).

State lives in Redis via `redis/gameState.ts` (`getGameState`/`setGameState`/`clearGameState`).

---

## NON-NEGOTIABLE security invariants

The server is the single source of truth. **Clients never trust each other.** Per PRD
§11 and the per-game specs, these checks must never regress:

1. **Never leak hidden info before it's resolved.**
   - WYR: a partner's answer is never in any payload until *both* submitted (reveal).
   - Guess My Answer: strictly sequential; the guesser receives only the prompt, never
     the answer, until grading completes.
   - Couple Quiz: `correctOptionIndex` is never sent until the reveal `state_update`.
   - **Drawing: the secret word goes ONLY to the drawer's personal socket room
     (`userRoom(drawerId)`), never the shared room, never the guesser, never persisted
     in a guesser-readable payload.** This is the single critical boundary of that game.
     Verify via browser network tab when touching `drawing.ts`.
2. **Server-side timestamps only.** Speed/time scoring uses `Date.now()` on receipt
   (`quiz.ts`, WYR `answeredAt`). Any client-sent timestamp is ignored.
3. **Per-socket emits for per-recipient data.** Use `io.to(userRoom(userId)).emit(...)`,
   never a room-wide broadcast, when the payload differs by recipient.
4. **Room/role/phase validation on every action.** Reject wrong-room, wrong-role,
   wrong-phase, and stale-question actions (emit `action_rejected` or silently drop).
5. **Auth:** identity is established once — Clerk token → `authenticate()` →
   `req.auth` / `socket.data`. Pairing endpoints are race-guarded (conditional
   `updateMany` with `status: pending`). Anything touching auth/pairing/payments is a
   human-review gate (PRD §10).

---

## Known issues / tech debt (flagged, not yet fixed)

- **In-memory game timers.** `wyr/gma/quiz/drawing` keep round timers in a module-level
  `Map`. Works single-instance only. Horizontal scaling needs the timer to fire on the
  owning instance (sticky sessions) or a Redis-backed scheduler. Flagged in each module.
- **Streak timezone is UTC** (`progress.ts` `todayDateOnly`). PRD §13 wants the couple's
  primary timezone — follow-up to key `streakDate`/day-rollover off the couple's tz.
- **Daily missions + achievements** are modeled in the schema but not implemented
  (Should/Nice-to-have, Phase 2).
- **`prisma migrate` not yet run** (no live DB). Schema changed several times; only
  `prisma generate` has run. First real DB needs `npm run db:migrate && npm run db:seed`.
- **"One active CoupleLink per user"** is enforced in an app-layer transaction, not a DB
  constraint. PRD task 1.2.3 wants a partial unique index (raw SQL migration) for a hard
  guarantee — still open.
- **Drawing module** uses a couple of `as any` casts in `emitRoundStart` because
  `game_start` and `state_update` have different payload shapes emitted dynamically.

---

## Conventions

- **TypeScript strict everywhere** (`noUncheckedIndexedAccess` on). Keep it green.
- **Server is ESM + NodeNext** → relative imports MUST end in `.js` (e.g.
  `import { x } from './foo.js'`) even though the source is `.ts`.
- **Type-only imports** (`import type`) for cross-module types to avoid runtime cycles
  (that's why `userRoom` lives in `socket/rooms.ts`, not `socket/index.ts`).
- Web: client components need `"use client"`. File refs in chat use markdown links.
- Match surrounding style; don't introduce new patterns without reason.

---

## Running locally

Needs Postgres + Redis + Clerk keys. Copy `.env.example` → `.env`, fill in:
`DATABASE_URL`, `REDIS_URL`, Clerk keys, `NEXT_PUBLIC_*`.

```bash
npm install
npm run db:migrate      # first time, against a live Postgres
npm run db:seed         # game types + question banks
npm run dev             # turbo: web (:3000) + server (:4000)
```

Verify without services:
```bash
npm run typecheck       # all workspaces
npm run test -w @linkup/server   # vitest (scoring/similarity units)
```

---

## Commit / branch etiquette

The repo owner handles commits. Keep changes scoped to one feature/step per the PLAN.md
sequence. Don't commit secrets — `.env` is gitignored; only `.env.example` is tracked.
```
