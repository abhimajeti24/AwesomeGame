import type { PlayerAction } from '@linkup/types';
import type { IO } from '../socket/index.js';

// Resolved room context shared with every game module. userAId/userBId come from
// the CoupleLink so a module can map per-user actions to fixed slots (A/B).
export interface GameContext {
  roomId: string;
  coupleLinkId: string;
  userAId: string;
  userBId: string;
}

export interface GameModule {
  /** Called once when both partners are ready. Owns its own game_start emit. */
  onStart(io: IO, ctx: GameContext): Promise<void>;
  /** Called on each player_action for this room. `userId` is the actor. */
  onAction(io: IO, ctx: GameContext, userId: string, action: PlayerAction): Promise<void>;
}
