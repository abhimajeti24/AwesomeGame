import { prisma } from '@linkup/db';
import type { PlayerAction, QuizAnswerPayload } from '@linkup/types';
import type { IO } from '../socket/index.js';
import type { GameContext, GameModule } from './types.js';
import { getGameState, setGameState, clearGameState } from '../redis/gameState.js';
import { quizPoints, speedBonus } from './util/scoring.js';

const TOTAL_ROUNDS = 10;
const ANSWER_LIMIT_MS = 15_000;
const REVEAL_PAUSE_MS = 4_000;

interface DeckQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
}

interface AnswerRecord {
  selectedOption: number;
  answeredAtMs: number; // server receipt time
  correct: boolean;
  bonus: number;
  points: number;
}

interface QuizState {
  deck: DeckQuestion[];
  roundIndex: number;
  questionStartMs: number;
  answers: Record<string, AnswerRecord>;
  scores: Record<string, number>;
  revealed: boolean;
}

const timers = new Map<string, NodeJS.Timeout>();
function clearTimer(roomId: string) {
  const t = timers.get(roomId);
  if (t) {
    clearTimeout(t);
    timers.delete(roomId);
  }
}

/** Public question — NEVER includes correctOptionIndex (anti-cheat §11/§12.3). */
function publicQuestion(state: QuizState) {
  const q = state.deck[state.roundIndex]!;
  return {
    roundIndex: state.roundIndex,
    totalRounds: state.deck.length,
    question: { id: q.id, prompt: q.prompt, options: q.options },
  };
}

async function startRound(io: IO, ctx: GameContext, state: QuizState): Promise<void> {
  clearTimer(ctx.roomId);
  state.questionStartMs = Date.now(); // server clock drives speed bonus
  state.answers = {};
  state.revealed = false;
  await setGameState(ctx.roomId, state);
  io.to(ctx.roomId).emit('state_update', {
    roomId: ctx.roomId,
    state: { phase: 'answering', ...publicQuestion(state) },
  });
}

async function reveal(io: IO, ctx: GameContext, state: QuizState): Promise<void> {
  if (state.revealed) return;
  clearTimer(ctx.roomId);
  state.revealed = true;
  const q = state.deck[state.roundIndex]!;

  // Persist per-user answers (server-recorded answeredAtMs as BigInt).
  await prisma.quizAnswer.createMany({
    data: Object.entries(state.answers).map(([userId, a]) => ({
      sessionId: ctx.roomId,
      questionId: q.id,
      userId,
      selectedOption: a.selectedOption,
      answeredAtMs: BigInt(a.answeredAtMs),
      correct: a.correct,
    })),
  });
  await setGameState(ctx.roomId, state);

  // Now safe to send the correct option + per-player breakdown.
  io.to(ctx.roomId).emit('state_update', {
    roomId: ctx.roomId,
    state: {
      phase: 'revealed',
      roundIndex: state.roundIndex,
      totalRounds: state.deck.length,
      question: { id: q.id, prompt: q.prompt, options: q.options },
      correctOptionIndex: q.correctOptionIndex,
      answers: state.answers,
      scores: state.scores,
    },
  });

  const isLast = state.roundIndex >= state.deck.length - 1;
  timers.set(
    ctx.roomId,
    setTimeout(() => {
      if (isLast) {
        void finish(io, ctx);
      } else {
        state.roundIndex += 1;
        void startRound(io, ctx, state);
      }
    }, REVEAL_PAUSE_MS),
  );
}

async function finish(io: IO, ctx: GameContext): Promise<void> {
  clearTimer(ctx.roomId);
  const state = await getGameState<QuizState>(ctx.roomId);
  const scores = state?.scores ?? {};
  const combined = Object.values(scores).reduce((a, b) => a + b, 0);
  const winner =
    Object.entries(scores).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const xpAwarded = 50 + Math.round(combined / 5);

  await prisma.gameResult.create({
    data: {
      gameSession: { connect: { id: ctx.roomId } },
      resultData: { gameType: 'couple_quiz', scores, combined, winner },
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
    results: { gameType: 'couple_quiz', scores, winner },
    xpAwarded,
  });
}

export const quizModule: GameModule = {
  async onStart(io, ctx) {
    const all = await prisma.quizQuestion.findMany({
      select: { id: true, prompt: true, options: true, correctOptionIndex: true },
    });
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j]!, all[i]!];
    }
    const deck = all.slice(0, Math.min(TOTAL_ROUNDS, all.length));

    const state: QuizState = {
      deck,
      roundIndex: 0,
      questionStartMs: Date.now(),
      answers: {},
      scores: { [ctx.userAId]: 0, [ctx.userBId]: 0 },
      revealed: false,
    };
    await setGameState(ctx.roomId, state);

    io.to(ctx.roomId).emit('game_start', {
      roomId: ctx.roomId,
      gameType: 'couple_quiz',
      initialState: { phase: 'answering', ...publicQuestion(state) },
    });
  },

  async onAction(io, ctx, userId, action: PlayerAction) {
    if (action.actionType !== 'quiz_answer_submit') return;
    const state = await getGameState<QuizState>(ctx.roomId);
    if (!state || state.revealed) return;

    const q = state.deck[state.roundIndex]!;
    const payload = action.payload as QuizAnswerPayload;
    if (payload.questionId !== q.id) {
      io.to(ctx.roomId).emit('action_rejected', { roomId: ctx.roomId, reason: 'stale_question' });
      return;
    }
    if (state.answers[userId]) return; // one answer per user per round
    if (
      typeof payload.selectedOption !== 'number' ||
      payload.selectedOption < 0 ||
      payload.selectedOption >= q.options.length
    ) {
      return;
    }

    const answeredAtMs = Date.now(); // SERVER timestamp (ignore any client value)
    const elapsed = answeredAtMs - state.questionStartMs;
    const correct = payload.selectedOption === q.correctOptionIndex;
    const bonus = speedBonus(elapsed, ANSWER_LIMIT_MS, correct);
    const points = quizPoints(correct, bonus);

    state.answers[userId] = { selectedOption: payload.selectedOption, answeredAtMs, correct, bonus, points };
    state.scores[userId] = (state.scores[userId] ?? 0) + points;

    const bothAnswered = !!state.answers[ctx.userAId] && !!state.answers[ctx.userBId];
    if (bothAnswered) {
      await reveal(io, ctx, state);
      return;
    }
    await setGameState(ctx.roomId, state);
    clearTimer(ctx.roomId);
    timers.set(ctx.roomId, setTimeout(() => void reveal(io, ctx, state), ANSWER_LIMIT_MS - elapsed));
  },
};
