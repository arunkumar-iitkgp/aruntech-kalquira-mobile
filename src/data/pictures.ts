import { shuffleList } from '@/lib/random';
import type { Grade } from '@/theme';

export type PictureCard = {
  id: string;
  emoji: string;
  word: string;
  letter: string;
};

type PictureEntry = {
  emoji: string;
  word: string;
  simple?: boolean;
};

const PICTURES: PictureEntry[] = [
  { emoji: '🍎', word: 'apple', simple: true },
  { emoji: '🐻', word: 'bear', simple: true },
  { emoji: '🐱', word: 'cat', simple: true },
  { emoji: '🐕', word: 'dog', simple: true },
  { emoji: '🐘', word: 'elephant', simple: true },
  { emoji: '🐟', word: 'fish', simple: true },
  { emoji: '🍇', word: 'grapes', simple: true },
  { emoji: '🏠', word: 'house', simple: true },
  { emoji: '🍦', word: 'ice cream', simple: true },
  { emoji: '🧃', word: 'juice', simple: true },
  { emoji: '🔑', word: 'key', simple: true },
  { emoji: '🦁', word: 'lion', simple: true },
  { emoji: '🥭', word: 'mango', simple: true },
  { emoji: '🎵', word: 'note', simple: true },
  { emoji: '🍊', word: 'orange', simple: true },
  { emoji: '☀️', word: 'sun', simple: true },
  { emoji: '🐯', word: 'tiger', simple: true },
  { emoji: '☂️', word: 'umbrella', simple: true },
  { emoji: '🐧', word: 'penguin' },
  { emoji: '👑', word: 'queen' },
  { emoji: '🌈', word: 'rainbow' },
  { emoji: '🎻', word: 'violin' },
  { emoji: '🍉', word: 'watermelon' },
  { emoji: '🪀', word: 'yo-yo' },
  { emoji: '🦓', word: 'zebra' },
  { emoji: '🍫', word: 'chocolate' },
  { emoji: '🦒', word: 'giraffe' },
  { emoji: '🚀', word: 'rocket' },
  { emoji: '🥁', word: 'drum' },
  { emoji: '🐙', word: 'octopus' },
  { emoji: '✏️', word: 'pencil' },
];

export function buildPictureMatch(grade: Grade): PictureCard[] {
  const target = grade === 1 ? 4 : grade <= 3 ? 5 : 6;
  const pool = shuffleList(PICTURES.filter((entry) => (grade === 1 ? entry.simple : true)));
  const usedLetters = new Set<string>();
  const usedWords = new Set<string>();
  const cards: PictureCard[] = [];

  for (const entry of pool) {
    const letter = entry.word[0].toUpperCase();
    if (usedLetters.has(letter) || usedWords.has(entry.word)) continue;
    usedLetters.add(letter);
    usedWords.add(entry.word);
    cards.push({
      id: `picture-${cards.length}-${letter}`,
      emoji: entry.emoji,
      word: entry.word,
      letter,
    });
    if (cards.length === target) break;
  }

  return cards;
}
