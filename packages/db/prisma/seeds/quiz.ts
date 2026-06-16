import type { PrismaClient } from '@prisma/client';

type Q = { pack: string; prompt: string; options: string[]; correctOptionIndex: number };

const GENERAL = 'General Knowledge';
const COUPLES = 'Relationship Trivia';

// Objective trivia (correctOptionIndex is authoritative). Human-authored.
const QUESTIONS: Q[] = [
  // --- General Knowledge ---
  { pack: GENERAL, prompt: 'What is the capital of Japan?', options: ['Seoul', 'Tokyo', 'Beijing', 'Bangkok'], correctOptionIndex: 1 },
  { pack: GENERAL, prompt: 'How many continents are there?', options: ['5', '6', '7', '8'], correctOptionIndex: 2 },
  { pack: GENERAL, prompt: 'What is the largest planet in our solar system?', options: ['Saturn', 'Earth', 'Jupiter', 'Neptune'], correctOptionIndex: 2 },
  { pack: GENERAL, prompt: 'Which gas do plants primarily absorb?', options: ['Oxygen', 'Carbon dioxide', 'Nitrogen', 'Hydrogen'], correctOptionIndex: 1 },
  { pack: GENERAL, prompt: 'What is the hardest natural substance?', options: ['Gold', 'Iron', 'Diamond', 'Quartz'], correctOptionIndex: 2 },
  { pack: GENERAL, prompt: 'How many sides does a hexagon have?', options: ['5', '6', '7', '8'], correctOptionIndex: 1 },
  { pack: GENERAL, prompt: 'Who painted the Mona Lisa?', options: ['Van Gogh', 'Picasso', 'Da Vinci', 'Monet'], correctOptionIndex: 2 },
  { pack: GENERAL, prompt: 'What is the largest ocean?', options: ['Atlantic', 'Indian', 'Arctic', 'Pacific'], correctOptionIndex: 3 },
  { pack: GENERAL, prompt: 'What language has the most native speakers?', options: ['English', 'Mandarin', 'Spanish', 'Hindi'], correctOptionIndex: 1 },
  { pack: GENERAL, prompt: 'How many minutes are in a full day?', options: ['1200', '1440', '1600', '2400'], correctOptionIndex: 1 },
  { pack: GENERAL, prompt: 'Which metal is liquid at room temperature?', options: ['Mercury', 'Lead', 'Tin', 'Zinc'], correctOptionIndex: 0 },
  { pack: GENERAL, prompt: 'What is the smallest prime number?', options: ['0', '1', '2', '3'], correctOptionIndex: 2 },
  { pack: GENERAL, prompt: 'Which country has the most people?', options: ['USA', 'China', 'India', 'Indonesia'], correctOptionIndex: 2 },
  { pack: GENERAL, prompt: 'What does CPU stand for?', options: ['Central Processing Unit', 'Computer Power Unit', 'Central Print Unit', 'Core Processing Unit'], correctOptionIndex: 0 },
  { pack: GENERAL, prompt: 'How many bones in the adult human body?', options: ['186', '206', '226', '246'], correctOptionIndex: 1 },
  { pack: GENERAL, prompt: 'Which planet is known as the Red Planet?', options: ['Venus', 'Mars', 'Mercury', 'Jupiter'], correctOptionIndex: 1 },
  { pack: GENERAL, prompt: 'What is the freezing point of water in Celsius?', options: ['-10', '0', '10', '32'], correctOptionIndex: 1 },
  { pack: GENERAL, prompt: 'Who wrote "Romeo and Juliet"?', options: ['Dickens', 'Shakespeare', 'Tolstoy', 'Austen'], correctOptionIndex: 1 },
  { pack: GENERAL, prompt: 'What is the chemical symbol for gold?', options: ['Go', 'Gd', 'Au', 'Ag'], correctOptionIndex: 2 },
  { pack: GENERAL, prompt: 'How many colors in a rainbow?', options: ['5', '6', '7', '8'], correctOptionIndex: 2 },
  // --- Relationship Trivia (objective: famous couples & love facts) ---
  { pack: COUPLES, prompt: 'Which flower is the classic symbol of love?', options: ['Tulip', 'Rose', 'Daisy', 'Lily'], correctOptionIndex: 1 },
  { pack: COUPLES, prompt: 'What month is Valentine\'s Day in?', options: ['January', 'February', 'March', 'December'], correctOptionIndex: 1 },
  { pack: COUPLES, prompt: 'Traditional gift for a 25th wedding anniversary?', options: ['Gold', 'Silver', 'Pearl', 'Ruby'], correctOptionIndex: 1 },
  { pack: COUPLES, prompt: 'Which Roman god represents love?', options: ['Mars', 'Cupid', 'Jupiter', 'Apollo'], correctOptionIndex: 1 },
  { pack: COUPLES, prompt: 'On which finger is a wedding ring traditionally worn (Western)?', options: ['Right thumb', 'Left ring finger', 'Right index', 'Left pinky'], correctOptionIndex: 1 },
  { pack: COUPLES, prompt: 'Which city is known as the "City of Love"?', options: ['Rome', 'Venice', 'Paris', 'Vienna'], correctOptionIndex: 2 },
  { pack: COUPLES, prompt: 'Traditional gift for a 50th wedding anniversary?', options: ['Silver', 'Gold', 'Diamond', 'Platinum'], correctOptionIndex: 1 },
  { pack: COUPLES, prompt: 'What candy brand is famous for "Conversation Hearts"?', options: ['Skittles', 'Sweethearts', 'M&Ms', 'Starburst'], correctOptionIndex: 1 },
  { pack: COUPLES, prompt: 'Which fairy tale couple loses a glass slipper?', options: ['Cinderella', 'Snow White', 'Rapunzel', 'Belle'], correctOptionIndex: 0 },
  { pack: COUPLES, prompt: 'What color is most associated with romance?', options: ['Blue', 'Green', 'Red', 'Yellow'], correctOptionIndex: 2 },
  { pack: COUPLES, prompt: 'In "Titanic", what are the lovers\' names?', options: ['Jack & Rose', 'Noah & Allie', 'Romeo & Juliet', 'Tony & Maria'], correctOptionIndex: 0 },
  { pack: COUPLES, prompt: 'Which bird mates for life and symbolizes love?', options: ['Crow', 'Swan', 'Pigeon', 'Sparrow'], correctOptionIndex: 1 },
  { pack: COUPLES, prompt: 'What is the name for a trip taken after a wedding?', options: ['Honeymoon', 'Getaway', 'Retreat', 'Vacation'], correctOptionIndex: 0 },
  { pack: COUPLES, prompt: 'Which planet is named after the goddess of love?', options: ['Mars', 'Venus', 'Saturn', 'Mercury'], correctOptionIndex: 1 },
  { pack: COUPLES, prompt: 'What gemstone is the traditional engagement ring stone?', options: ['Ruby', 'Sapphire', 'Diamond', 'Emerald'], correctOptionIndex: 2 },
  { pack: COUPLES, prompt: 'Complete the phrase: "Love at first ___"', options: ['Sight', 'Touch', 'Word', 'Dance'], correctOptionIndex: 0 },
  { pack: COUPLES, prompt: 'Which knot symbolizes a lasting bond ("tying the ___")?', options: ['Rope', 'Knot', 'Bow', 'Ribbon'], correctOptionIndex: 1 },
  { pack: COUPLES, prompt: 'What shape is the universal symbol of love?', options: ['Star', 'Heart', 'Circle', 'Diamond'], correctOptionIndex: 1 },
  { pack: COUPLES, prompt: 'Which Shakespeare play features star-crossed lovers?', options: ['Hamlet', 'Macbeth', 'Romeo and Juliet', 'Othello'], correctOptionIndex: 2 },
  { pack: COUPLES, prompt: 'What sweet treat is traditionally given in a heart-shaped box?', options: ['Cookies', 'Chocolates', 'Cake', 'Candy canes'], correctOptionIndex: 1 },
];

export async function seedQuiz(prisma: PrismaClient): Promise<void> {
  const count = await prisma.quizQuestion.count();
  if (count >= QUESTIONS.length) {
    console.log(`Quiz: ${count} questions already present, skipping.`);
    return;
  }
  await prisma.quizQuestion.createMany({ data: QUESTIONS });
  console.log(`Quiz: seeded ${QUESTIONS.length} questions across 2 packs.`);
}
