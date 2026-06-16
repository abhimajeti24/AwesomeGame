/**
 * Shared real-time contract between web (Socket.IO client) and server.
 * Single source of truth for event names + payload shapes — keeps the two
 * apps from drifting, which is the #1 cause of multiplayer desync bugs.
 */

// ---- Game catalog ----
export type GameTypeName =
  | 'wyr'
  | 'guess_my_answer'
  | 'couple_quiz'
  | 'drawing';

export type SessionStatus =
  | 'waiting'
  | 'ready'
  | 'active'
  | 'completed'
  | 'abandoned';

// ---- Presence ----
export type PresenceState =
  | { kind: 'offline' }
  | { kind: 'online' }
  | { kind: 'in_room'; roomId: string }
  | { kind: 'in_game'; roomId: string; gameId: GameTypeName };

// ---- player_action envelope (client -> server) ----
export type PlayerActionType =
  | 'wyr_answer_submit'
  | 'guess_answer_submit' // Guess My Answer: answerer submits private answer
  | 'guess_guess_submit' // Guess My Answer: guesser submits guess
  | 'quiz_answer_submit'
  | 'draw_stroke'
  | 'draw_guess_submit';

export interface PlayerAction<P = unknown> {
  roomId: string;
  actionType: PlayerActionType;
  payload: P;
}

// ---- per-game payloads ----
export interface WyrAnswerPayload {
  questionId: string;
  choice: 'A' | 'B';
}

export interface QuizAnswerPayload {
  questionId: string;
  selectedOption: number;
}

// Guess My Answer: same shape for answerer's answer and guesser's guess.
export interface GmaTextPayload {
  questionId: string;
  text: string;
}

export interface StrokeEvent {
  x: number;
  y: number;
  color: string;
  brushSize: number;
  strokeId: string;
  // segment flag: true starts a new stroke (pen-down)
  start: boolean;
}

// Drawing & Guessing: guesser submits a text guess.
export interface DrawGuessPayload {
  text: string;
}

// Couple-level progression returned on game completion.
export interface CoupleProgressSummary {
  totalXp: number;
  level: number;
  leveledUp: boolean;
  streakDays: number;
  streakIncreased: boolean;
}

// ---- Client -> Server events ----
export interface ClientToServerEvents {
  join_room: (data: { roomId: string }) => void;
  ready: (data: { roomId: string }) => void;
  player_action: (data: PlayerAction) => void;
  presence_update: (data: { state: PresenceState }) => void;
}

// ---- Server -> Client events ----
export interface ServerToClientEvents {
  game_invite: (data: { roomId: string; gameType: GameTypeName; fromUserId: string }) => void;
  partner_joined: (data: { partnerId: string; joinedAt: string }) => void;
  game_start: (data: { roomId: string; gameType: GameTypeName; initialState: unknown }) => void;
  state_update: (data: { roomId: string; state: unknown; lastActionBy?: string }) => void;
  action_rejected: (data: { roomId: string; reason: string }) => void;
  game_over: (data: {
    roomId: string;
    results: unknown;
    xpAwarded: number;
    progress?: CoupleProgressSummary;
  }) => void;
  // Drawing & Guessing: server relays drawer strokes to the guesser only.
  draw_stroke: (data: { roomId: string; stroke: StrokeEvent }) => void;
  partner_presence: (data: { state: PresenceState; lastSeenAt: string }) => void;
  reconnect_state: (data: { roomId: string; fullState: unknown }) => void;
}

// socket.data shape (auth context attached after token verification)
export interface SocketData {
  userId: string;
  coupleLinkId: string | null;
}
