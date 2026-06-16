import { prisma } from '@linkup/db';
import type { DrawGuessPayload, PlayerAction, StrokeEvent } from '@linkup/types';
import type { IO } from '../socket/index.js';
import { userRoom } from '../socket/rooms.js';
import type { GameContext, GameModule } from './types.js';
import { getGameState, setGameState, clearGameState } from '../redis/gameState.js';
import { gradeGuess } from './util/similarity.js';

const TOTAL_ROUNDS = 4; // 2 turns each
const ROUND_LIMIT_MS = 60_000;
const REVEAL_PAUSE_MS = 4_000;

interface DeckWord {
  id: string;
  word: string;
}

interface DrawState {
  deck: DeckWord[]; // word lives server-side ONLY — never serialized to a client payload
  roundIndex: number;
  drawerId: string;
  guesserId: string;
  roundStartMs: number;
  solved: boolean;
  guessCount: number;
  scores: Record<string, number>;
}

const timers = new Map<string, NodeJS.Timeout>();
function clearTimer(roomId: string) {
  const t = timers.get(roomId);
  if (t) {
    clearTimeout(t);
    timers.delete(roomId);
  }
}

function rolesFor(ctx: GameContext, roundIndex: number) {
  const drawerId = roundIndex % 2 === 0 ? ctx.userAId : ctx.userBId;
  const guesserId = drawerId === ctx.userAId ? ctx.userBId : ctx.userAId;
  return { drawerId, guesserId };
}

/**
 * Emit the per-role round view. CRITICAL (PRD §12.4): the secret word is sent ONLY
 * to the drawer's personal socket room — never to the shared game room, never to the
 * guesser, never embedded in any guesser-bound payload.
 */
async function emitRoundStart(io: IO, ctx: GameContext, state: DrawState, asGameStart: boolean) {
  const word = state.deck[state.roundIndex]!.word;
  const meta = { roundIndex: state.roundIndex, totalRounds: state.deck.length };
  const event = asGameStart ? 'game_start' : 'state_update';

  const drawerPayload = asGameStart
    ? { roomId: ctx.roomId, gameType: 'drawing' as const, initialState: { ...meta, phase: 'drawing', role: 'drawer', word } }
    : { roomId: ctx.roomId, state: { ...meta, phase: 'drawing', role: 'drawer', word } };
  const guesserPayload = asGameStart
    ? { roomId: ctx.roomId, gameType: 'drawing' as const, initialState: { ...meta, phase: 'drawing', role: 'guesser' } }
    : { roomId: ctx.roomId, state: { ...meta, phase: 'drawing', role: 'guesser' } };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  io.to(userRoom(state.drawerId)).emit(event as any, drawerPayload as any);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  io.to(userRoom(state.guesserId)).emit(event as any, guesserPayload as any);
}

async function startRound(io: IO, ctx: GameContext, state: DrawState, asGameStart = false) {
  clearTimer(ctx.roomId);
  const { drawerId, guesserId } = rolesFor(ctx, state.roundIndex);
  state.drawerId = drawerId;
  state.guesserId = guesserId;
  state.roundStartMs = Date.now();
  state.solved = false;
  state.guessCount = 0;
  await setGameState(ctx.roomId, state);

  await emitRoundStart(io, ctx, state, asGameStart);
  timers.set(ctx.roomId, setTimeout(() => void endRound(io, ctx, false), ROUND_LIMIT_MS));
}

async function endRound(io: IO, ctx: GameContext, solved: boolean, solverElapsedMs?: number) {
  clearTimer(ctx.roomId);
  const state = await getGameState<DrawState>(ctx.roomId);
  if (!state) return;
  const q = state.deck[state.roundIndex]!;

  await prisma.drawRound.create({
    data: {
      sessionId: ctx.roomId,
      prompt: q.word,
      drawerId: state.drawerId,
      solved,
      solvedAtMs: solved && solverElapsedMs != null ? BigInt(Date.now()) : null,
      roundDurationMs: Date.now() - state.roundStartMs,
      guessCount: state.guessCount,
      roundNumber: state.roundIndex + 1,
    },
  });

  // Reveal the word to BOTH now that the round is over (safe to disclose).
  io.to(ctx.roomId).emit('state_update', {
    roomId: ctx.roomId,
    state: {
      roundIndex: state.roundIndex,
      totalRounds: state.deck.length,
      phase: solved ? 'solved' : 'timeout',
      word: q.word,
      scores: state.scores,
    },
  });

  const isLast = state.roundIndex >= state.deck.length - 1;
  timers.set(
    ctx.roomId,
    setTimeout(() => {
      if (isLast) void finish(io, ctx);
      else {
        state.roundIndex += 1;
        void startRound(io, ctx, state);
      }
    }, REVEAL_PAUSE_MS),
  );
}

async function finish(io: IO, ctx: GameContext) {
  clearTimer(ctx.roomId);
  const state = await getGameState<DrawState>(ctx.roomId);
  const scores = state?.scores ?? {};
  const combined = Object.values(scores).reduce((a, b) => a + b, 0);
  const xpAwarded = 50 + Math.round(combined / 5);

  await prisma.gameResult.create({
    data: {
      gameSession: { connect: { id: ctx.roomId } },
      resultData: { gameType: 'drawing', scores, combined },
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
    results: { gameType: 'drawing', scores },
    xpAwarded,
  });
}

export const drawingModule: GameModule = {
  async onStart(io, ctx) {
    const all = await prisma.drawingPrompt.findMany({ select: { id: true, word: true } });
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j]!, all[i]!];
    }
    const deck = all.slice(0, Math.min(TOTAL_ROUNDS, all.length));
    const { drawerId, guesserId } = rolesFor(ctx, 0);

    const state: DrawState = {
      deck,
      roundIndex: 0,
      drawerId,
      guesserId,
      roundStartMs: Date.now(),
      solved: false,
      guessCount: 0,
      scores: { [ctx.userAId]: 0, [ctx.userBId]: 0 },
    };
    await setGameState(ctx.roomId, state);
    await startRound(io, ctx, state, true);
  },

  async onAction(io, ctx, userId, action: PlayerAction) {
    const state = await getGameState<DrawState>(ctx.roomId);
    if (!state || state.solved) return;

    if (action.actionType === 'draw_stroke') {
      // Only the drawer streams strokes; relay to the guesser ONLY (not echoed back).
      if (userId !== state.drawerId) return;
      io.to(userRoom(state.guesserId)).emit('draw_stroke', {
        roomId: ctx.roomId,
        stroke: action.payload as StrokeEvent,
      });
      return;
    }

    if (action.actionType === 'draw_guess_submit') {
      if (userId !== state.guesserId) return;
      const text = ((action.payload as DrawGuessPayload).text ?? '').trim();
      if (!text) return;

      state.guessCount += 1;
      const word = state.deck[state.roundIndex]!.word;
      const result = gradeGuess(word, text);

      if (result === 'exact' || result === 'close') {
        state.solved = true;
        const elapsed = Date.now() - state.roundStartMs;
        const guesserPts = Math.max(2, Math.round(10 * (1 - elapsed / ROUND_LIMIT_MS)));
        state.scores[state.guesserId] = (state.scores[state.guesserId] ?? 0) + guesserPts;
        state.scores[state.drawerId] = (state.scores[state.drawerId] ?? 0) + 3; // flat draw bonus
        await setGameState(ctx.roomId, state);
        await endRound(io, ctx, true, elapsed);
        return;
      }

      // Wrong guess — show it to both (drawer sees attempts). Word NOT included.
      await setGameState(ctx.roomId, state);
      io.to(ctx.roomId).emit('state_update', {
        roomId: ctx.roomId,
        state: {
          roundIndex: state.roundIndex,
          totalRounds: state.deck.length,
          phase: 'drawing',
          lastGuess: { text, correct: false },
        },
      });
    }
  },
};
