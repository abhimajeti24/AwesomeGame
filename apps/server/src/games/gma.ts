import { prisma } from '@linkup/db';
import type { GmaTextPayload, PlayerAction } from '@linkup/types';
import type { IO } from '../socket/index.js';
import { userRoom } from '../socket/rooms.js';
import type { GameContext, GameModule } from './types.js';
import { getGameState, setGameState, clearGameState } from '../redis/gameState.js';
import { gradeGuess, pointsFor, type GuessResult } from './util/similarity.js';

const TOTAL_ROUNDS = 6; // 3 turns each
const REVEAL_PAUSE_MS = 4_000;

interface DeckQuestion {
  id: string;
  prompt: string;
}

interface GmaState {
  deck: DeckQuestion[];
  roundIndex: number;
  phase: 'answering' | 'guessing' | 'revealed';
  answer?: string;
  guess?: string;
  result?: GuessResult;
  scores: { [userId: string]: number };
}

const timers = new Map<string, NodeJS.Timeout>();
function clearTimer(roomId: string) {
  const t = timers.get(roomId);
  if (t) {
    clearTimeout(t);
    timers.delete(roomId);
  }
}

// Round assignment swaps each round; answerer is userA on even rounds.
function rolesFor(ctx: GameContext, roundIndex: number): { answererId: string; guesserId: string } {
  const answererId = roundIndex % 2 === 0 ? ctx.userAId : ctx.userBId;
  const guesserId = answererId === ctx.userAId ? ctx.userBId : ctx.userAId;
  return { answererId, guesserId };
}

async function startRound(io: IO, ctx: GameContext, state: GmaState): Promise<void> {
  clearTimer(ctx.roomId);
  state.phase = 'answering';
  state.answer = undefined;
  state.guess = undefined;
  state.result = undefined;
  await setGameState(ctx.roomId, state);

  const { answererId, guesserId } = rolesFor(ctx, state.roundIndex);
  const q = state.deck[state.roundIndex]!;
  const meta = { roundIndex: state.roundIndex, totalRounds: state.deck.length };

  // Answerer needs the prompt to answer. Guesser only waits — and critically does
  // NOT receive the answer (it doesn't exist yet) per PRD §12.2 anti-cheat.
  io.to(userRoom(answererId)).emit('state_update', {
    roomId: ctx.roomId,
    state: { ...meta, phase: 'answering', role: 'answerer', question: { id: q.id, prompt: q.prompt } },
  });
  io.to(userRoom(guesserId)).emit('state_update', {
    roomId: ctx.roomId,
    state: { ...meta, phase: 'waiting', role: 'guesser' },
  });
}

async function finish(io: IO, ctx: GameContext): Promise<void> {
  clearTimer(ctx.roomId);
  const state = await getGameState<GmaState>(ctx.roomId);
  const scores = state?.scores ?? {};
  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  const xpAwarded = 50 + total * 5;

  await prisma.gameResult.create({
    data: {
      gameSession: { connect: { id: ctx.roomId } },
      resultData: { gameType: 'guess_my_answer', scores },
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
    results: { gameType: 'guess_my_answer', scores },
    xpAwarded,
  });
}

function scheduleNext(io: IO, ctx: GameContext, state: GmaState) {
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

export const gmaModule: GameModule = {
  async onStart(io, ctx) {
    const all = await prisma.gmaQuestion.findMany({ select: { id: true, prompt: true } });
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j]!, all[i]!];
    }
    const deck = all.slice(0, Math.min(TOTAL_ROUNDS, all.length));

    const state: GmaState = {
      deck,
      roundIndex: 0,
      phase: 'answering',
      scores: { [ctx.userAId]: 0, [ctx.userBId]: 0 },
    };
    await setGameState(ctx.roomId, state);

    // game_start signals the room; the per-role question goes via startRound's emits.
    io.to(ctx.roomId).emit('game_start', {
      roomId: ctx.roomId,
      gameType: 'guess_my_answer',
      initialState: { phase: 'starting', totalRounds: deck.length },
    });
    await startRound(io, ctx, state);
  },

  async onAction(io, ctx, userId, action: PlayerAction) {
    const state = await getGameState<GmaState>(ctx.roomId);
    if (!state) return;
    const { answererId, guesserId } = rolesFor(ctx, state.roundIndex);
    const q = state.deck[state.roundIndex]!;
    const payload = action.payload as GmaTextPayload;

    if (action.actionType === 'guess_answer_submit') {
      // Only the answerer, only during 'answering'.
      if (userId !== answererId || state.phase !== 'answering') return;
      if (payload.questionId !== q.id) return;
      const text = (payload.text ?? '').trim();
      if (!text) return;

      state.answer = text;
      state.phase = 'guessing';
      await setGameState(ctx.roomId, state);

      const meta = { roundIndex: state.roundIndex, totalRounds: state.deck.length };
      // Guesser now gets the prompt (NOT the answer).
      io.to(userRoom(guesserId)).emit('state_update', {
        roomId: ctx.roomId,
        state: { ...meta, phase: 'guessing', role: 'guesser', question: { id: q.id, prompt: q.prompt } },
      });
      io.to(userRoom(answererId)).emit('state_update', {
        roomId: ctx.roomId,
        state: { ...meta, phase: 'waiting', role: 'answerer' },
      });
      return;
    }

    if (action.actionType === 'guess_guess_submit') {
      // Only the guesser, only during 'guessing'.
      if (userId !== guesserId || state.phase !== 'guessing') return;
      if (payload.questionId !== q.id || !state.answer) return;
      const guess = (payload.text ?? '').trim();
      if (!guess) return;

      const result = gradeGuess(state.answer, guess);
      state.guess = guess;
      state.result = result;
      state.phase = 'revealed';
      state.scores[guesserId] = (state.scores[guesserId] ?? 0) + pointsFor(result);
      await setGameState(ctx.roomId, state);

      await prisma.guessRound.create({
        data: {
          sessionId: ctx.roomId,
          questionId: q.id,
          answererId,
          answer: state.answer,
          guess,
          result,
          roundNumber: state.roundIndex + 1,
        },
      });

      // Reveal to both — now safe to expose the answer.
      io.to(ctx.roomId).emit('state_update', {
        roomId: ctx.roomId,
        state: {
          roundIndex: state.roundIndex,
          totalRounds: state.deck.length,
          phase: 'revealed',
          question: { id: q.id, prompt: q.prompt },
          answer: state.answer,
          guess,
          result,
          scores: state.scores,
        },
      });
      scheduleNext(io, ctx, state);
    }
  },
};
