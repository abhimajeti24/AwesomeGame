# LinkUp — Implementation Plan

A real-time multiplayer gaming platform for long-distance couples.
Derived from `PRD_LongDistanceCouplesGamingPlatform.md`.

> **Scope note:** Payment integration (Stripe, subscriptions, billing, paywall) is
> **deferred** in this plan. All games and features are built fully unlocked. The data
> model still reserves space for `Subscription` / `Purchase` so payments can be added
> later without a migration rewrite, but no billing code, no premium gating, and no
> upgrade screens are built now. See [Section 9 — Deferred](#9-deferred-not-in-this-plan).

---

## 1. Goal

Prove the core loop: two paired partners enter a shared room, play a synchronized
game in real time, and come back the next day. Everything in this plan serves that loop.

Success = couple-level retention (both partners active), sub-3s room join/game-start
on 4G, and a foundation that scales without rewrites.

---

## 2. Tech Stack

| Layer | Choice | Notes |
|---|---|---|
| Frontend | Next.js (App Router) + TypeScript | PWA, file-based routing for room/game pages |
| Styling | Tailwind CSS + shadcn/ui | accessible primitives, consistent generation |
| Backend | Node.js + TypeScript, Express + Socket.IO | persistent process (sockets need sticky connections) |
| Real-time | Socket.IO (WebSocket + polling fallback) | built-in reconnection/backoff for flaky mobile |
| Database | PostgreSQL (managed: Neon/Supabase) | relational fit for couples/rooms/sessions |
| ORM | Prisma | schema = living docs; reliable migrations |
| Cache / ephemeral | Redis (Upstash) | presence + hot game state + Socket.IO pub/sub adapter |
| Auth | Clerk | OAuth + sessions managed; least room for auth security bugs |
| Voice (Should-have) | Daily.co or LiveKit (hosted WebRTC) | never hand-roll signaling/SFU |
| Analytics | PostHog | events + session replay + flags, one SDK |
| Deploy | Vercel (web) + Railway/Render (socket backend) | Vercel for Next.js; container host for persistent sockets |
| Monitoring | Sentry (errors) | wire error boundaries + source maps |

**Avoided at MVP:** Kubernetes, microservices, custom WebRTC, GraphQL, native apps,
NoSQL primary store, self-hosted queues. **Also deferred:** Stripe / all payments.

---

## 3. Repository Structure (Turborepo monorepo)

```
linkup/
├── apps/
│   ├── web/                 # Next.js App Router frontend (PWA)
│   │   ├── app/
│   │   │   ├── (auth)/signup, login
│   │   │   ├── onboarding/
│   │   │   ├── pair/        # invite + accept
│   │   │   ├── lobby/       # game menu, presence
│   │   │   ├── room/[id]/   # active session shell
│   │   │   └── admin/       # internal-only panel
│   │   ├── components/      # shadcn/ui + game UIs
│   │   └── lib/             # socket client, hooks, posthog
│   └── server/              # Node + Express + Socket.IO
│       ├── src/
│       │   ├── http/        # REST routes (couples, sessions, progress)
│       │   ├── socket/      # io setup, room handlers, presence
│       │   ├── games/       # one module per game (state machine + handlers)
│       │   ├── redis/       # presence + game-state stores
│       │   └── auth/        # Clerk token verification middleware
│       └── index.ts
├── packages/
│   ├── db/                  # Prisma schema + client + seed scripts
│   ├── types/               # shared TS types (events, payloads, game state)
│   └── config/              # shared tsconfig, eslint
├── turbo.json
└── package.json
```

Shared `packages/types` is critical: socket event names + payload shapes live there so
web and server never drift (typed multiplayer = fewer desync bugs).

---

## 4. Data Model (Prisma)

Couple-scoped, not user-scoped — XP, streaks, sessions all hang off `CoupleLink`.

```prisma
model User {
  id             String   @id @default(uuid())
  email          String   @unique
  displayName    String
  authProviderId String   @unique          // Clerk user id
  dateOfBirth    DateTime
  createdAt      DateTime @default(now())
  couplesAsA     CoupleLink[] @relation("UserA")
  couplesAsB     CoupleLink[] @relation("UserB")
}

model CoupleLink {
  id         String   @id @default(uuid())
  userAId    String
  userBId    String?                       // null until invite accepted
  inviteCode String   @unique
  status     String   @default("pending")  // pending | active | dissolved
  pairedAt   DateTime?
  createdAt  DateTime @default(now())
  userA      User     @relation("UserA", fields: [userAId], references: [id])
  userB      User?    @relation("UserB", fields: [userBId], references: [id])
  progress   CoupleProgress?
  sessions   GameSession[]
  streaks    Streak[]
  missions   DailyMissionProgress[]
  unlocks    AchievementUnlock[]
  @@index([userAId])
  @@index([userBId])
}

model CoupleProgress {
  coupleLinkId      String   @id
  totalXp           Int      @default(0)
  level             Int      @default(1)
  currentStreakDays Int      @default(0)
  streakFreezeTokens Int     @default(0)
  lastActiveDate    DateTime?
  coupleLink        CoupleLink @relation(fields: [coupleLinkId], references: [id])
}

model GameType {
  id        String  @id @default(uuid())
  name      String  @unique     // wyr | guess_my_answer | couple_quiz | drawing
  category  String
  isPremium Boolean @default(false)   // reserved; ignored while payments deferred
  sessions  GameSession[]
  packs     QuestionPack[]
}

model GameSession {
  id           String   @id @default(uuid())
  coupleLinkId String
  gameTypeId   String
  status       String   @default("waiting")  // waiting | ready | active | completed | abandoned
  startedAt    DateTime @default(now())
  endedAt      DateTime?
  coupleLink   CoupleLink @relation(fields: [coupleLinkId], references: [id])
  gameType     GameType   @relation(fields: [gameTypeId], references: [id])
  results      GameResult[]
  @@index([coupleLinkId, startedAt])
}

model GameResult {
  id            String   @id @default(uuid())
  gameSessionId String
  resultData    Json                  // game-specific shape (scores, distance, winner...)
  xpAwarded     Int
  createdAt     DateTime @default(now())
  gameSession   GameSession @relation(fields: [gameSessionId], references: [id])
  @@index([gameSessionId])
}

model QuestionPack {
  id         String  @id @default(uuid())
  gameTypeId String
  name       String
  isPremium  Boolean @default(false)  // reserved; all packs free while payments deferred
  gameType   GameType @relation(fields: [gameTypeId], references: [id])
}

model Streak {
  id           String   @id @default(uuid())
  coupleLinkId String
  streakDate   DateTime @db.Date
  completed    Boolean  @default(false)
  coupleLink   CoupleLink @relation(fields: [coupleLinkId], references: [id])
  @@unique([coupleLinkId, streakDate])
}

model Achievement {
  id          String @id @default(uuid())
  name        String @unique
  description String
  iconUrl     String?
  unlocks     AchievementUnlock[]
}

model AchievementUnlock {
  id            String   @id @default(uuid())
  coupleLinkId  String
  achievementId String
  unlockedAt    DateTime @default(now())
  coupleLink    CoupleLink @relation(fields: [coupleLinkId], references: [id])
  achievement   Achievement @relation(fields: [achievementId], references: [id])
}

model DailyMissionProgress {
  id           String   @id @default(uuid())
  coupleLinkId String
  missionDate  DateTime @db.Date
  missionsData Json
  coupleLink   CoupleLink @relation(fields: [coupleLinkId], references: [id])
}

// --- Reserved for future payments (NOT used while deferred) ---
// model Subscription { ... coupleLinkId, stripeSubscriptionId, tier, status, currentPeriodEnd }
// model Purchase     { ... userId, questionPackId, stripePaymentIntentId, amount, purchasedAt }
```

**Indexes** (per PRD §16): `CoupleLink(userAId)`, `CoupleLink(userBId)`,
`GameSession(coupleLinkId, startedAt)`, `Streak(coupleLinkId, streakDate)` unique,
`GameResult(gameSessionId)`.

**Constraint:** a user may belong to at most one `active` CoupleLink — enforced at app
layer (transaction + check) plus a partial unique index on active links.

---

## 5. Real-Time Architecture

### Room lifecycle
1. Couple starts session → `POST /api/sessions` → `GameSession` row `status: waiting` →
   returns room id (= Socket.IO room name = sessionId).
2. Server emits `game_invite` to partner socket (or push/email if offline — push deferred to P2).
3. Partner emits `join_room` → **server validates joiner is the paired partner** for that
   session before joining the room. This single check replaces public-matchmaking access control.
4. Both emit `ready` (after asset/question preload) → server emits `game_start` to both.

### Presence (Redis)
- Key `presence:{userId}` ∈ `offline | online | in_room:{roomId} | in_game:{roomId}:{gameId}`.
- `connect` sets `online` with TTL refreshed on heartbeat; `disconnect` sets `offline`
  after a **10s grace** (avoid flicker on brief mobile drops).
- Presence changes fan out **only to the paired partner** — never global. Fan-out always = 1.

### Sync models
- **Event-driven / turn-based** (WYR, Guess My Answer, Couple Quiz): server is single
  source of truth. Client action → validate against state → persist → broadcast. Clients
  never trust each other.
- **Hybrid stream** (Drawing & Guessing): stroke segments are frequent discrete events,
  client-throttled to ~40ms batches; relayed Drawer→Guesser without content validation.
  Guesses are event-driven.

### State management
- Hot in-flight state → Redis keyed by room id.
- On game completion → write summary (scores, XP, duration) to Postgres `GameResult`.

### Latency / resilience
- Socket.IO reconnection w/ exponential backoff; on reconnect client requests full
  `reconnect_state` resync (no assumed continuity).
- Configurable **grace period** (e.g. 30s) keeps session alive on one-partner drop,
  showing "reconnecting…" to the other.
- Game-start gated on **both** clients confirming `ready` — avoids one-screen-ahead desync.

### Anti-cheat (server-authoritative)
- All scoring/correctness server-side only; correct answer never sent before both submit.
- Time-based scoring timestamps recorded **server-side on receipt**, never client-reported.
- Hidden-info games use **per-socket filtered state**, never whole-state broadcast.
- Rate-limit game-action events.

---

## 6. Games (MVP — all free)

Build in this order — each reuses the prior pattern.

### 6.1 Would You Rather (Low complexity — template)
- Both get same dilemma, pick privately, reveal simultaneously. Bonus when answers match
  ("sync points"). Cooperative framing, no losing.
- Models: `Question{category, optionA, optionB, packId}`, `WYRRound{sessionId, questionId,
  answerA, answerB, matched, timestampA, timestampB}`.
- Server holds question + `revealed` flag; reveal only when both answered or 15s timer expires.
- **Guard:** partner answer never in any payload before both submit (verify via network tab).

### 6.2 Guess My Answer (Low–Medium)
- Answerer answers personal question privately; Guesser guesses. Roles swap each round.
- Strictly sequential server-side: Answerer must submit before Guesser sees question.
- Fuzzy match for free text (Levenshtein lib), >80% similarity = "close" (+1), exact (+2).
- **Guard:** never transmit Answerer's submission to Guesser client until grading done.

### 6.3 Couple Quiz (Low–Medium)
- 10 questions, both answer in time limit, points + speed bonus.
- `answeredAtMs` recorded server-side on receipt (ignore any client-sent timestamp).
- Speed bonus 0–5 linear on server-recorded response time. Per-player + combined couple score.

### 6.4 Drawing & Guessing (Medium)
- Drawer draws prompt on canvas; strokes stream live to Guesser who types guesses.
- Canvas captures pointer/touch → emit `draw_stroke` throttled ≤40ms.
- Server relays strokes Drawer→Guesser only (not echoed to Drawer).
- **Critical guard:** secret prompt sent to **Drawer socket only** via per-socket emit,
  never room broadcast. Prompt text must never appear in any payload the Guesser receives.

---

## 7. Gamification

- **XP:** shared couple pool. 50–150 per session by length, bonus for daily-first + streak
  milestones. Level formula `XP_required = 100 × level^1.5`.
- **Streaks:** counts consecutive days where **both** partners completed ≥1 session same
  calendar day (room primary timezone). Streak-freeze tokens allow one missed day.
- **Daily missions:** 2–3 rotating per couple, refresh midnight local. (Should-have.)
- **Achievements:** milestone badges. (Nice-to-have.)
- All recalculated on `game_over`.

---

## 8. API & Socket Contract

### REST (selected)
| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/users/profile` | save displayName + DOB post-signup |
| POST | `/api/couples/invite` | generate time-limited (24h) invite code |
| POST | `/api/couples/accept` | accept code → create active CoupleLink |
| GET  | `/api/couples/me` | current couple info, progress, streak |
| POST | `/api/sessions` | create GameSession for a gameTypeId |
| GET  | `/api/sessions/:id` | session details/status |
| GET  | `/api/game-types` | list games (all unlocked while payments deferred) |
| GET  | `/api/progress/me` | XP, level, streak, achievements |
| GET  | `/api/missions/today` | today's missions + progress |

### Socket events (Socket.IO)
| Dir | Event | Purpose |
|---|---|---|
| C→S | `join_room` | join session room (validated as paired partner) |
| S→C | `partner_joined` | presence change |
| C→S | `ready` | client preloaded, ready to start |
| S→C | `game_start` | both ready, begin (initialState; per-socket for hidden info) |
| C→S | `player_action` | generic envelope: answer / stroke / guess |
| S→C | `state_update` | authoritative state after validation |
| S→C | `action_rejected` | move failed validation |
| S→C | `game_over` | results + xpAwarded |
| C→S | `presence_update` | manual presence change |
| S→C | `partner_presence` | relay partner presence |
| S→C | `reconnect_state` | full resync after reconnect |

`player_action` envelope: `{ roomId, actionType, payload }` — `actionType` ∈
`wyr_answer_submit | guess_submit | quiz_answer_submit | draw_stroke | ...`.

---

## 9. Deferred (not in this plan)

Built later, explicitly out of scope now:
- **All payments:** Stripe Checkout/Billing, webhooks, `Subscription`/`Purchase` tables,
  premium gating (`usePremiumGate`), upgrade screens, question-pack purchases, cosmetics,
  Forever tier, gifting.
- Premium-tier games (UNO, Ludo, Truth or Dare) — Phase 2.
- Tick-based games (Endless Runner, Obstacle Race, Car Racing) — Phase 3/4.
- Couple-vs-couple, seasonal events, leaderboards — Phase 3.
- Voice chat (Should-have) — can slot in after core loop if time allows.
- Push/email notifications — Phase 2.

Because `isPremium` flags and reserved tables stay in the schema, adding payments later
needs no destructive migration.

---

## 10. Build Sequence (MVP)

| # | Milestone | Output | Human-review gate |
|---|---|---|---|
| 1 | Monorepo + tooling | Turborepo, tsconfig, eslint, CI (lint/type/test) | — |
| 2 | DB foundation | Prisma schema + migrations + GameType seed | migrations reviewed |
| 3 | Auth | Clerk in web; token-verify middleware in server | **auth security** |
| 4 | Onboarding + profile | `/onboarding`, `POST /api/users/profile` | — |
| 5 | Couple pairing | invite + accept endpoints | **race conditions / locks** |
| 6 | Socket core | io setup, `join_room` validation, Redis presence | — |
| 7 | Room lifecycle | `POST /api/sessions`, invite/ready/start flow | — |
| 8 | Would You Rather | models + socket handlers + UI | answer-leak audit |
| 9 | Guess My Answer | sequential roles + fuzzy match | answer-leak audit |
| 10 | Couple Quiz | server timestamping + speed bonus | timestamp-spoof test |
| 11 | Drawing & Guessing | canvas stream + relay | **prompt-leak audit** |
| 12 | Gamification | XP/level/streak on game_over | streak same-day rule test |
| 13 | Analytics | PostHog events (session_*, streak_*) | event-fires-once QA |
| 14 | Admin panel | internal-only sessions/couples list | role gate |

Workflow: spec → AI scaffold (multi-file) → tests in same session → CI gate → human review
on flagged items → merge. One feature, one branch.

---

## 11. Risk Register

| Risk | Mitigation |
|---|---|
| Pairing race (two accepts on one code) | DB unique constraint + transaction lock; 409 on already-paired |
| Hidden-info leak (WYR answer, draw prompt) | per-socket emit; network-tab audit before merge |
| Client clock manipulation | server-side receipt timestamps only |
| Multi-instance socket scaling | Redis pub/sub adapter from day one; flag for human review when touched |
| Auth/session bugs | delegate to Clerk; review any custom pairing-token logic |
| Intimate-content privacy | content never in analytics payloads; encrypted at rest |

---

## 12. Infra Staging (no rewrites between tiers)

- **100 users:** single instance everything, free tiers. $0–50/mo.
- **1k:** upgraded managed tiers. $150–400/mo.
- **10k:** 2–4 backend instances behind LB + Redis pub/sub adapter. $1–2.5k/mo.
- **100k+:** autoscaling, Postgres read replicas + PgBouncer, Redis cluster.

Each tier is a strict superset — swap managed-service tiers, add replicas/instances only.
Defer Kubernetes/microservices until 1M tier and only with a platform engineer on staff.
