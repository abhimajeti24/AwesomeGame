import type { GameTypeName } from '@linkup/types';
import type { GameModule } from './types.js';
import { wyrModule } from './wyr.js';
import { gmaModule } from './gma.js';
import { quizModule } from './quiz.js';
import { drawingModule } from './drawing.js';

// Registry of playable game modules. Add new games here as they're built.
const modules: Partial<Record<GameTypeName, GameModule>> = {
  wyr: wyrModule,
  guess_my_answer: gmaModule,
  couple_quiz: quizModule,
  drawing: drawingModule,
};

export function getGameModule(name: GameTypeName): GameModule | undefined {
  return modules[name];
}

export type { GameContext, GameModule } from './types.js';
