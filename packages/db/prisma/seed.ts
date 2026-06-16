import { PrismaClient } from '@prisma/client';
import { seedWyr } from './seeds/wyr.js';
import { seedGma } from './seeds/gma.js';
import { seedQuiz } from './seeds/quiz.js';
import { seedDrawing } from './seeds/drawing.js';

const prisma = new PrismaClient();

const GAME_TYPES = [
  { name: 'wyr', category: 'conversational' },
  { name: 'guess_my_answer', category: 'conversational' },
  { name: 'couple_quiz', category: 'conversational' },
  { name: 'drawing', category: 'casual' },
];

async function main() {
  // Game catalog — all free (isPremium defaults false; payments deferred).
  for (const gt of GAME_TYPES) {
    await prisma.gameType.upsert({
      where: { name: gt.name },
      update: { category: gt.category },
      create: { name: gt.name, category: gt.category },
    });
  }

  // One default free question pack per game type.
  for (const gt of GAME_TYPES) {
    const gameType = await prisma.gameType.findUniqueOrThrow({ where: { name: gt.name } });
    const packName = `${gt.name}_starter`;
    const existing = await prisma.questionPack.findFirst({
      where: { gameTypeId: gameType.id, name: packName },
    });
    if (!existing) {
      await prisma.questionPack.create({
        data: { gameTypeId: gameType.id, name: packName },
      });
    }
  }

  await seedWyr(prisma);
  await seedGma(prisma);
  await seedQuiz(prisma);
  await seedDrawing(prisma);

  console.log('Seed complete: game types + starter packs + WYR + GMA + Quiz + Drawing.');
  // NOTE: per-game question content lives in prisma/seeds/*.ts, one per game,
  // so each game's spec session owns its content.
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
