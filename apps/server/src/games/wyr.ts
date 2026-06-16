import { prisma } from '@linkup/db';
import type { PlayerAction, WyrAnswerPayload } from '@linkup/types';
import type { IO } from '../socket/index.js';
import type { GameContext, GameModule } from './types.js';
import { getGameState, setGameState, clearGameState } from '../redis/gameState.js';

const TOTAL_ROUNDS = 5;
const ANSWER_WINDOW_MS = 15_000;
const REVEAL_PAUSE_MS = 4_000;

type Choice = 'A' | 'B';

interface DeckQuestion {
  id: string;
  optionA: string;
  optionB: string;
}

interface WyrState {
  deck: DeckQuestion[];
  roundIndex: number;
  answers: { A?: Choice; B?: Choice };
  answeredAt: { A?: number; B?: number };
  revealed: boolean;
  syncPoints: number;
}

// In-memory timers (reveal deadline + inter-round pause). Ephemeral, per instance.
// Single-instance assumption for timers is fine at MVP; flagged for review when
// the backend scales horizontally (a timer must fire on the owning instance).
const timers = new Map<string, NodeJS.Timeout>();

function clearTimer(roomId: string) {
  const t = timers.get(roomId);
  if (t) {
    clearTimeout(t);
    timers.delete(roomId);
  }
}

function slotFor(ctx: GameContext, userId: string): 'A' | 'B' {
  return userId === ctx.userAId ? 'A' : 'B';
}

/** Public question payload — NEVER includes any answer data (anti-cheat §11/§12.1). */
function questionPayload(state: WyrState) {
  const q = state.deck[state.roundIndex]!;
  return {
    roundIndex: state.roundIndex,
    totalRounds: state.deck.length,
    question: { id: q.id, optionA: q.optionA, optionB: q.optionB },
  };
}

async function startRound(io: IO, ctx: GameContext, state: WyrState): Promise<void> {
  clearTimer(ctx.roomId);
  await setGameState(ctx.roomId, state);
  io.to(ctx.roomId).emit('state_update', {
    roomId: ctx.roomId,
    state: { phase: 'answering', ...questionPayload(state) },
  });
}

async function reveal(io: IO, ctx: GameContext, state: WyrState): Promise<void> {
  if (state.revealed) return;
  clearTimer(ctx.roomId);
  state.revealed = true;

  const matched = !!state.answers.A && state.answers.A === state.answers.B;
  if (matched) state.syncPoints += 1;

  const q = state.deck[state.roundIndex]!;
  await prisma.wyrRound.create({
    data: {
      sessionId: ctx.roomId,
      questionId: q.id,
      answerA: state.answers.A ?? null,
      answerB: state.answers.B ?? null,
      matched,
      timestampA: state.answeredAt.A ? new Date(state.answeredAt.A) : null,
      timestampB: state.answeredAt.B ? new Date(state.answeredAt.B) : null,
    },
  });

  // Now safe to broadcast both answers — both are locked in.
  io.to(ctx.roomId).emit('state_update', {
    roomId: ctx.roomId,
    state: {
      phase: 'revealed',
      roundIndex: state.roundIndex,
      totalRounds: state.deck.length,
      question: { id: q.id, optionA: q.optionA, optionB: q.optionB },
      answers: { A: state.answers.A ?? null, B: state.answers.B ?? null },
      matched,
      syncPoints: state.syncPoints,
    },
  });

  await setGameState(ctx.roomId, state);

  const isLast = state.roundIndex >= state.deck.length - 1;
  if (isLast) {
    timers.set(ctx.roomId, setTimeout(() => void finish(io, ctx), REVEAL_PAUSE_MS));
  } else {
    timers.set(
      ctx.roomId,
      setTimeout(() => {
        state.roundIndex += 1;
        state.answers = {};
        state.answeredAt = {};
        state.revealed = false;
        void startRound(io, ctx, state);
      }, REVEAL_PAUSE_MS),
    );
  }
}

async function finish(io: IO, ctx: GameContext): Promise<void> {
  clearTimer(ctx.roomId);
  const state = await getGameState<WyrState>(ctx.roomId);
  const syncPoints = state?.syncPoints ?? 0;
  const xpAwarded = 50 + syncPoints * 10; // step 12 centralizes XP + CoupleProgress update

  await prisma.gameResult.create({
    data: {
      gameSession: { connect: { id: ctx.roomId } },
      resultData: { gameType: 'wyr', syncPoints, rounds: state?.deck.length ?? 0 },
      xpAwarded,
    },
  });
  await prisma.gameSession.update({
    where: { id: ctx.roomId },
    data: { status: 'completed', endedAt: new Date() },
  });
  await clearGameState(ctx.roomId);

  io.to(ctx.roomId).emit('game_over', {
    roomId: ctx.roomId,
    results: { gameType: 'wyr', syncPoints },
    xpAwarded,
  });
}

export const wyrModule: GameModule = {
  async onStart(io, ctx) {
    const all = await prisma.wyrQuestion.findMany({ select: { id: true, optionA: true, optionB: true } });
    // Fisher–Yates shuffle, take TOTAL_ROUNDS.
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j]!, all[i]!];
    }
    const deck = all.slice(0, Math.min(TOTAL_ROUNDS, all.length));

    const state: WyrState = {
      deck,
      roundIndex: 0,
      answers: {},
      answeredAt: {},
      revealed: false,
      syncPoints: 0,
    };
    await setGameState(ctx.roomId, state);

    io.to(ctx.roomId).emit('game_start', {
      roomId: ctx.roomId,
      gameType: 'wyr',
      initialState: { phase: 'answering', ...questionPayload(state) },
    });
  },

  async onAction(io, ctx, userId, action: PlayerAction) {
    if (action.actionType !== 'wyr_answer_submit') return;
    const payload = action.payload as WyrAnswerPayload;

    const state = await getGameState<WyrState>(ctx.roomId);
    if (!state || state.revealed) return;

    const current = state.deck[state.roundIndex]!;
    if (payload.questionId !== current.id) {
      io.to(ctx.roomId).emit('action_rejected', { roomId: ctx.roomId, reason: 'stale_question' });
      return;
    }
    if (payload.choice !== 'A' && payload.choice !== 'B') return;

    const slot = slotFor(ctx, userId);
    if (state.answers[slot]) return; // ignore double-submit

    state.answers[slot] = payload.choice;
    state.answeredAt[slot] = Date.now(); // server-side timestamp (anti-cheat §11)

    if (state.answers.A && state.answers.B) {
      await reveal(io, ctx, state);
      return;
    }

    // First answer in — persist and start the 15s window.
    await setGameState(ctx.roomId, state);
    clearTimer(ctx.roomId);
    timers.set(ctx.roomId, setTimeout(() => void reveal(io, ctx, state), ANSWER_WINDOW_MS));
  },
};
