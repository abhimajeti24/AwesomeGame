import type { PrismaClient } from '@prisma/client';

type W = { word: string; category: string };

const WORDS: W[] = [
  // easy
  { word: 'sun', category: 'easy' }, { word: 'cat', category: 'easy' },
  { word: 'house', category: 'easy' }, { word: 'tree', category: 'easy' },
  { word: 'star', category: 'easy' }, { word: 'fish', category: 'easy' },
  { word: 'car', category: 'easy' }, { word: 'flower', category: 'easy' },
  { word: 'moon', category: 'easy' }, { word: 'apple', category: 'easy' },
  // medium
  { word: 'rainbow', category: 'medium' }, { word: 'umbrella', category: 'medium' },
  { word: 'guitar', category: 'medium' }, { word: 'airplane', category: 'medium' },
  { word: 'birthday cake', category: 'medium' }, { word: 'snowman', category: 'medium' },
  { word: 'lighthouse', category: 'medium' }, { word: 'butterfly', category: 'medium' },
  { word: 'octopus', category: 'medium' }, { word: 'volcano', category: 'medium' },
  // couple
  { word: 'first date', category: 'couple' }, { word: 'hug', category: 'couple' },
  { word: 'love letter', category: 'couple' }, { word: 'wedding ring', category: 'couple' },
  { word: 'heart', category: 'couple' }, { word: 'slow dance', category: 'couple' },
  { word: 'candlelight dinner', category: 'couple' }, { word: 'long distance', category: 'couple' },
  { word: 'video call', category: 'couple' }, { word: 'sunset walk', category: 'couple' },
];

export async function seedDrawing(prisma: PrismaClient): Promise<void> {
  const count = await prisma.drawingPrompt.count();
  if (count >= WORDS.length) {
    console.log(`Drawing: ${count} prompts already present, skipping.`);
    return;
  }
  await prisma.drawingPrompt.createMany({ data: WORDS });
  console.log(`Drawing: seeded ${WORDS.length} prompts.`);
}
