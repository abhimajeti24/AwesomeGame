import type { PrismaClient } from '@prisma/client';

type Q = { category: string; optionA: string; optionB: string };

// 50 Would You Rather dilemmas across 4 categories. Human-authored (not runtime-AI).
const QUESTIONS: Q[] = [
  // silly
  { category: 'silly', optionA: 'live without music', optionB: 'live without movies' },
  { category: 'silly', optionA: 'have fingers as long as legs', optionB: 'have legs as short as fingers' },
  { category: 'silly', optionA: 'always speak in rhymes', optionB: 'always sing instead of talk' },
  { category: 'silly', optionA: 'be able to fly', optionB: 'be invisible' },
  { category: 'silly', optionA: 'fight one horse-sized duck', optionB: 'fight 100 duck-sized horses' },
  { category: 'silly', optionA: 'have a pause button for life', optionB: 'have a rewind button' },
  { category: 'silly', optionA: 'only eat pizza forever', optionB: 'only eat tacos forever' },
  { category: 'silly', optionA: 'sneeze glitter', optionB: 'cry confetti' },
  { category: 'silly', optionA: 'have a personal theme song', optionB: 'have a personal narrator' },
  { category: 'silly', optionA: 'talk to animals', optionB: 'speak every human language' },
  { category: 'silly', optionA: 'be a famous singer', optionB: 'be a famous actor' },
  { category: 'silly', optionA: 'live in a treehouse', optionB: 'live in a houseboat' },
  // deep
  { category: 'deep', optionA: 'know how you die', optionB: 'know when you die' },
  { category: 'deep', optionA: 'be able to change the past', optionB: 'be able to see the future' },
  { category: 'deep', optionA: 'have more time', optionB: 'have more money' },
  { category: 'deep', optionA: 'be loved', optionB: 'be respected' },
  { category: 'deep', optionA: 'never feel physical pain', optionB: 'never feel emotional pain' },
  { category: 'deep', optionA: 'find your purpose', optionB: 'find your soulmate' },
  { category: 'deep', optionA: 'be forgotten after death', optionB: 'be remembered for something bad' },
  { category: 'deep', optionA: 'always tell the truth', optionB: 'always be lied to' },
  { category: 'deep', optionA: 'live a short happy life', optionB: 'live a long ordinary life' },
  { category: 'deep', optionA: 'have the power to heal', optionB: 'have the power to understand anyone' },
  { category: 'deep', optionA: 'relive your best memory forever', optionB: 'always make new ones' },
  { category: 'deep', optionA: 'be content but unambitious', optionB: 'be driven but restless' },
  // couple
  { category: 'couple', optionA: 'a partner who cooks', optionB: 'a partner who cleans' },
  { category: 'couple', optionA: 'travel the world together', optionB: 'build a dream home together' },
  { category: 'couple', optionA: 'always know what I am thinking', optionB: 'always know how I am feeling' },
  { category: 'couple', optionA: 'a quiet night in together', optionB: 'a big night out together' },
  { category: 'couple', optionA: 'spend every day together', optionB: 'miss each other sometimes' },
  { category: 'couple', optionA: 'win every argument', optionB: 'never argue at all' },
  { category: 'couple', optionA: 'a long video call', optionB: 'lots of short texts all day' },
  { category: 'couple', optionA: 'plan everything in advance', optionB: 'be spontaneous' },
  { category: 'couple', optionA: 'have matching tattoos', optionB: 'have a secret only we know' },
  { category: 'couple', optionA: 'be the funny one', optionB: 'be the romantic one' },
  { category: 'couple', optionA: 'first date again', optionB: 'fast-forward to growing old together' },
  { category: 'couple', optionA: 'a partner who surprises me', optionB: 'a partner who is totally predictable' },
  // spicy (mild — content tiers gated later per PRD §19)
  { category: 'spicy', optionA: 'a slow dance', optionB: 'a long kiss' },
  { category: 'spicy', optionA: 'flirt over text', optionB: 'flirt in person' },
  { category: 'spicy', optionA: 'a candlelit dinner', optionB: 'a midnight adventure' },
  { category: 'spicy', optionA: 'whisper a secret', optionB: 'leave a love note' },
  { category: 'spicy', optionA: 'a weekend getaway', optionB: 'a staycation in bed' },
  { category: 'spicy', optionA: 'be little spoon', optionB: 'be big spoon' },
  { category: 'spicy', optionA: 'a passionate reunion', optionB: 'a tearful goodbye that means more' },
  { category: 'spicy', optionA: 'hold hands all night', optionB: 'steal kisses all day' },
  { category: 'spicy', optionA: 'a love letter', optionB: 'a surprise visit' },
  { category: 'spicy', optionA: 'dance in the rain', optionB: 'cuddle by the fire' },
  { category: 'spicy', optionA: 'a playful tease', optionB: 'a sincere compliment' },
  { category: 'spicy', optionA: 'breakfast in bed', optionB: 'a sunset picnic' },
  { category: 'spicy', optionA: 'a deep conversation till 3am', optionB: 'comfortable silence together' },
  { category: 'spicy', optionA: 'a spontaneous road trip', optionB: 'a cozy movie marathon' },
];

export async function seedWyr(prisma: PrismaClient): Promise<void> {
  const gameType = await prisma.gameType.findUnique({ where: { name: 'wyr' } });
  if (!gameType) throw new Error('seed game types before WYR');
  const pack = await prisma.questionPack.findFirst({
    where: { gameTypeId: gameType.id, name: 'wyr_starter' },
  });

  const count = await prisma.wyrQuestion.count();
  if (count >= QUESTIONS.length) {
    console.log(`WYR: ${count} questions already present, skipping.`);
    return;
  }

  await prisma.wyrQuestion.createMany({
    data: QUESTIONS.map((q) => ({ ...q, packId: pack?.id ?? null })),
  });
  console.log(`WYR: seeded ${QUESTIONS.length} questions.`);
}
