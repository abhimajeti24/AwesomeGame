# LinkUp

Real-time multiplayer gaming platform for **long-distance couples**. Two paired partners
enter a shared room and play synchronized games together — conversational (Would You
Rather, Guess My Answer, Couple Quiz) and casual (Drawing & Guessing) — with a shared
XP/level/streak system.

> **Status:** Phase 1 / MVP is code-complete. Payments are intentionally deferred (free
> while in development). See [`PLAN.md`](PLAN.md) for the build plan and
> [`CLAUDE.md`](CLAUDE.md) for the full architecture/agent guide.

---

## Tech stack

| Layer | Tech |
|-------|------|
| Web | Next.js 16 (App Router) + TypeScript + Tailwind 4 (PWA) |
| Realtime/API | Node + Express + **Socket.IO** (persistent server) |
| Database | PostgreSQL + Prisma |
| Cache / presence / game state | Redis |
| Auth | Clerk |
| Analytics | PostHog |
| Monorepo | Turborepo + npm workspaces |

---

## Repository layout

```
apps/
  web/        Next.js client (the PWA)
  server/     Express + Socket.IO backend (auth, REST, real-time games)
packages/
  db/         Prisma schema + client + seeds  (@linkup/db)
  types/      Shared Socket.IO contract        (@linkup/types)
  config/     Shared tsconfig
docs/         Analytics event taxonomy, etc.
```

Four games live in `apps/server/src/games/` (one module each) with matching UI in
`apps/web/components/games/`. To add a game, follow the pattern documented in
[`CLAUDE.md`](CLAUDE.md#game-module-pattern-how-to-add-a-game).

---

## Prerequisites

- **Node.js ≥ 20** (developed on 22) and npm 10.
- A **PostgreSQL** database.
- A **Redis** instance.
- A **Clerk** application (auth).
- *(Optional)* **PostHog** project (analytics) — the app runs fine without it.

The managed free tiers below are enough for local/dev:

| Service | Suggested provider |
|---------|--------------------|
| Postgres | Neon or Supabase |
| Redis | Upstash |
| Auth | Clerk |
| Analytics | PostHog |

---

## Setup

### 1. Install dependencies

```bash
npm install
```

This also generates the Prisma client (via the `@linkup/db` package).

### 2. Configure environment

Copy the example file and fill in your values:

```bash
cp .env.example .env
```

| Variable | Required | Notes |
|----------|----------|-------|
| `DATABASE_URL` | ✅ | Postgres connection string |
| `REDIS_URL` | ✅ | Redis connection string |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | ✅ | from Clerk dashboard |
| `CLERK_SECRET_KEY` | ✅ | from Clerk dashboard |
| `PORT` | – | backend port (default 4000) |
| `WEB_ORIGIN` | – | web origin for CORS (default `http://localhost:3000`) |
| `NEXT_PUBLIC_SOCKET_URL` / `NEXT_PUBLIC_API_URL` | – | backend URL the web app talks to (default `http://localhost:4000`) |
| `POSTHOG_KEY` / `NEXT_PUBLIC_POSTHOG_KEY` | optional | analytics; omit to disable |
| `ADMIN_EMAILS` | optional | comma-separated emails granted `/admin` access |

> Without `CLERK_SECRET_KEY` the backend uses a **dev-only** auth fallback (treats the
> token as a raw user id) — never enabled in production. Real auth needs the Clerk keys.

### 3. Database migrate + seed

Against your live Postgres:

```bash
npm run db:migrate      # apply schema (creates the migration on first run)
npm run db:seed         # game catalog + question banks (WYR / GMA / Quiz / Drawing)
```

### 4. Run

```bash
npm run dev             # turbo: web on :3000, server on :4000
```

Open two browsers (or a normal + incognito window), sign up as two users, pair them via
the invite link, then start a game from the lobby.

---

## Scripts

Run from the repo root:

| Script | What |
|--------|------|
| `npm run dev` | web + server in watch mode (Turborepo) |
| `npm run build` | build all workspaces |
| `npm run typecheck` | type-check all workspaces |
| `npm run test` | run tests (vitest in the server) |
| `npm run db:migrate` | Prisma migrate (dev) |
| `npm run db:seed` | seed game content |
| `npm run db:generate` | regenerate the Prisma client |

Per-workspace: append `-w @linkup/web` / `-w @linkup/server` / `-w @linkup/db`.

---

## Testing

```bash
npm run test -w @linkup/server
```

Covers the pure game logic (answer similarity/grading, quiz speed bonus, level curve,
streak rules). Real-time flows are verified manually with two clients (see step 4).

---

## Deployment

- **Web** → Vercel (native Next.js).
- **Server** → a container host with persistent processes (Railway / Render). Socket.IO
  needs long-lived connections, so it does **not** run on serverless functions.
- **Postgres / Redis** → managed providers; set the production `.env` accordingly.
- Set `WEB_ORIGIN` and `NEXT_PUBLIC_SOCKET_URL` / `NEXT_PUBLIC_API_URL` to the deployed URLs.

When scaling the backend beyond one instance, enable sticky sessions (Socket.IO already
uses the Redis adapter) and review the in-memory game timers noted in
[`CLAUDE.md`](CLAUDE.md#known-issues--tech-debt-flagged-not-yet-fixed).

---

## Documentation

- [`PRD_LongDistanceCouplesGamingPlatform.md`](PRD_LongDistanceCouplesGamingPlatform.md) — product requirements.
- [`PLAN.md`](PLAN.md) — implementation plan + build sequence.
- [`CLAUDE.md`](CLAUDE.md) — architecture, game-module pattern, **security invariants**, tech debt.
- [`docs/analytics-events.md`](docs/analytics-events.md) — analytics taxonomy + privacy rules.
