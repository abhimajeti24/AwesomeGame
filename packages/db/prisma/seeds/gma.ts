import type { PrismaClient } from '@prisma/client';

type Q = { category: string; prompt: string };

// Personal "how well do you know me" prompts. Answerer answers about themselves;
// partner guesses. Human-authored.
const QUESTIONS: Q[] = [
  { category: 'about_you', prompt: "What's my biggest pet peeve?" },
  { category: 'about_you', prompt: "What's my go-to comfort food?" },
  { category: 'about_you', prompt: "What's my dream vacation destination?" },
  { category: 'about_you', prompt: "What's my favorite way to relax after a long day?" },
  { category: 'about_you', prompt: "What's the song I'd never skip?" },
  { category: 'about_you', prompt: "What's my most-used app?" },
  { category: 'about_you', prompt: "What's my hidden talent?" },
  { category: 'about_you', prompt: "What's my favorite season?" },
  { category: 'about_you', prompt: "What's my coffee or tea order?" },
  { category: 'about_you', prompt: "What's the chore I hate the most?" },
  { category: 'preferences', prompt: "Beach or mountains?" },
  { category: 'preferences', prompt: "Early bird or night owl?" },
  { category: 'preferences', prompt: "Sweet or savory?" },
  { category: 'preferences', prompt: "Cats or dogs?" },
  { category: 'preferences', prompt: "Texting or calling?" },
  { category: 'about_us', prompt: "Where did we first meet?" },
  { category: 'about_us', prompt: "What's my favorite thing we've done together?" },
  { category: 'about_us', prompt: "What's our go-to date night?" },
  { category: 'about_us', prompt: "What's the nickname I love most?" },
  { category: 'about_us', prompt: "What's the first gift you gave me?" },
];

export async function seedGma(prisma: PrismaClient): Promise<void> {
  const count = await prisma.gmaQuestion.count();
  if (count >= QUESTIONS.length) {
    console.log(`GMA: ${count} questions already present, skipping.`);
    return;
  }
  await prisma.gmaQuestion.createMany({ data: QUESTIONS });
  console.log(`GMA: seeded ${QUESTIONS.length} questions.`);
}
