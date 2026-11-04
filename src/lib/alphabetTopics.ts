import type { ActivityId } from '@/data/activities';
import type { Grade } from '@/theme';
import type { Question } from './questions';
import { pickOne, rand, shuffleList } from './random';

const ALPHABET = Array.from({ length: 26 }, (_, index) => String.fromCharCode(65 + index));
const VOWELS = ['A', 'E', 'I', 'O', 'U'];
const VOWEL_SET = new Set(VOWELS);
const CONSONANTS = ALPHABET.filter((letter) => !VOWEL_SET.has(letter));

function textQuestion(
  display: string,
  prompt: string,
  answer: string,
  wrong: string[],
): Question {
  const options = [answer, ...wrong.filter((option) => option !== answer)];
  return {
    display,
    prompt,
    answer,
    choices: shuffleList([...new Set(options)].slice(0, 4)),
  };
}

function numericChoices(answer: number, spread = 3): string[] {
  const set = new Set<number>([answer]);
  let guard = 0;
  while (set.size < 4 && guard++ < 60) {
    const candidate = answer + rand(1, spread) * (Math.random() < 0.5 ? -1 : 1);
    if (candidate >= 0) set.add(candidate);
  }
  let next = Math.max(0, answer - 2);
  let guard2 = 0;
  while (set.size < 4 && guard2++ < 20) set.add(next++);
  return shuffleList([...set]).map(String);
}

function numericQuestion(
  display: string,
  prompt: string,
  answer: number,
  spread = 3,
): Question {
  return { display, prompt, answer: String(answer), choices: numericChoices(answer, spread) };
}

function letterWrong(answer: string, pool: readonly string[] = ALPHABET): string[] {
  const wrong = new Set<string>();
  let guard = 0;
  while (wrong.size < 3 && guard++ < 100) {
    const candidate = pickOne(pool);
    if (candidate !== answer) wrong.add(candidate);
  }
  for (const candidate of pool) {
    if (wrong.size >= 3) break;
    if (candidate !== answer) wrong.add(candidate);
  }
  return [...wrong];
}

function countVowels(word: string): number {
  return [...word.toUpperCase()].filter((letter) => VOWEL_SET.has(letter)).length;
}

function countConsonants(word: string): number {
  return [...word.toUpperCase()].filter((letter) => /[A-Z]/.test(letter) && !VOWEL_SET.has(letter))
    .length;
}

function uniqueVowels(word: string): string[] {
  return [...new Set([...word.toUpperCase()].filter((letter) => VOWEL_SET.has(letter)))].sort();
}

/* ------------------------------- Alphabet ------------------------------ */

const FIRST_LETTER_WORDS = [
  { emoji: '🍎', word: 'apple' },
  { emoji: '🐕', word: 'dog' },
  { emoji: '🐘', word: 'elephant' },
  { emoji: '🐟', word: 'fish' },
  { emoji: '🍇', word: 'grapes' },
  { emoji: '🏠', word: 'house' },
  { emoji: '🍦', word: 'ice cream' },
  { emoji: '🥭', word: 'mango' },
  { emoji: '🐍', word: 'snake' },
  { emoji: '🌳', word: 'tree' },
  { emoji: '☂️', word: 'umbrella' },
  { emoji: '🍉', word: 'watermelon' },
];

function sequenceQuestion(start: number, step: number, missingIndex: number): Question {
  const terms = Array.from({ length: 5 }, (_, index) => start + index * step);
  const display = terms
    .map((value, index) => (index === missingIndex ? '__' : ALPHABET[value]))
    .join(', ');
  const answer = ALPHABET[terms[missingIndex]];
  return textQuestion(display, 'Which letter is missing?', answer, letterWrong(answer));
}

function letters(grade: Grade): Question {
  if (grade === 1) {
    switch (rand(1, 6)) {
      case 1: {
        const index = rand(0, 24);
        const answer = ALPHABET[index + 1];
        return textQuestion(
          `What letter comes after ${ALPHABET[index]}?`,
          'Choose the next letter',
          answer,
          letterWrong(answer),
        );
      }
      case 2: {
        const index = rand(1, 25);
        const answer = ALPHABET[index - 1];
        return textQuestion(
          `What letter comes before ${ALPHABET[index]}?`,
          'Choose the letter before',
          answer,
          letterWrong(answer),
        );
      }
      case 3: {
        const start = rand(0, 21);
        return sequenceQuestion(start, 1, 2);
      }
      case 4: {
        const letter = pickOne(ALPHABET);
        return textQuestion(
          letter.toLowerCase(),
          'Which is the capital letter?',
          letter,
          letterWrong(letter),
        );
      }
      case 5: {
        const letter = pickOne(ALPHABET);
        return textQuestion(
          letter,
          'Which is the small letter?',
          letter.toLowerCase(),
          letterWrong(letter.toLowerCase(), ALPHABET.map((item) => item.toLowerCase())),
        );
      }
      default: {
        const item = pickOne(FIRST_LETTER_WORDS);
        const answer = item.word[0].toUpperCase();
        return textQuestion(
          item.emoji,
          `Which letter does "${item.word}" start with?`,
          answer,
          letterWrong(answer),
        );
      }
    }
  }

  if (grade === 2) {
    switch (rand(1, 7)) {
      case 1: {
        const index = rand(0, 22);
        const answer = ALPHABET[index + 2];
        return textQuestion(
          `What comes 2 letters after ${ALPHABET[index]}?`,
          'Jump two letters forward',
          answer,
          letterWrong(answer),
        );
      }
      case 2: {
        const index = rand(2, 25);
        const answer = ALPHABET[index - 2];
        return textQuestion(
          `What comes 2 letters before ${ALPHABET[index]}?`,
          'Jump two letters back',
          answer,
          letterWrong(answer),
        );
      }
      case 3: {
        const start = rand(0, 15);
        return sequenceQuestion(start, 2, 3);
      }
      case 4: {
        const position = rand(1, 26);
        return textQuestion(
          `Letter number ${position}`,
          'Which letter is it?',
          ALPHABET[position - 1],
          letterWrong(ALPHABET[position - 1]),
        );
      }
      case 5: {
        const start = rand(0, 22);
        const answer = ALPHABET[start + 3];
        return textQuestion(
          `How many letters are between ${ALPHABET[start]} and ${answer}?`,
          'Count the letters in between',
          '2',
          ['1', '3', '4'],
        );
      }
      case 6: {
        const letter = pickOne(ALPHABET);
        return textQuestion(
          letter.toLowerCase(),
          'Which capital letter matches?',
          letter,
          letterWrong(letter),
        );
      }
      default: {
        const item = pickOne(FIRST_LETTER_WORDS);
        const answer = item.word[0].toUpperCase();
        return textQuestion(
          item.emoji,
          `Which letter does "${item.word}" begin with?`,
          answer,
          letterWrong(answer),
        );
      }
    }
  }

  if (grade === 3) {
    switch (rand(1, 6)) {
      case 1: {
        const position = pickOne([3, 5, 8, 10, 12, 15, 20]);
        return textQuestion(
          `Letter ${position} of the alphabet`,
          'Which letter is it?',
          ALPHABET[position - 1],
          letterWrong(ALPHABET[position - 1]),
        );
      }
      case 2: {
        const index = rand(0, 22);
        const answer = ALPHABET[index + 3];
        return textQuestion(
          `3 places after ${ALPHABET[index]}`,
          'Which letter is it?',
          answer,
          letterWrong(answer),
        );
      }
      case 3: {
        const position = rand(3, 26);
        const answer = ALPHABET[26 - position];
        return textQuestion(
          `${position}${ordinal(position)} from the end`,
          'Which letter is it?',
          answer,
          letterWrong(answer),
        );
      }
      case 4: {
        const start = rand(0, 10);
        return sequenceQuestion(start, 3, 2);
      }
      case 5: {
        const start = rand(0, 20);
        const gap = rand(3, 4);
        const end = start + gap + 1;
        return textQuestion(
          `${ALPHABET[start]} and ${ALPHABET[end]}`,
          'How many letters are between them?',
          String(gap),
          [String(gap + 1), String(gap - 1), String(gap + 2)],
        );
      }
      default: {
        const words = shuffleList(ORDER_WORDS).slice(0, 4);
        const sorted = [...words].sort();
        return textQuestion(
          words.join(', '),
          'Which word comes first alphabetically?',
          sorted[0],
          words.filter((word) => word !== sorted[0]),
        );
      }
    }
  }

  if (grade === 4) {
    switch (rand(1, 6)) {
      case 1: {
        const position = rand(4, 26);
        const answer = ALPHABET[26 - position];
        return textQuestion(
          `${position}${ordinal(position)} from the right`,
          'Which letter is it?',
          answer,
          letterWrong(answer),
        );
      }
      case 2: {
        const index = rand(0, 21);
        const answer = ALPHABET[index + 4];
        return textQuestion(
          `4 places after ${ALPHABET[index]}`,
          'Which letter is it?',
          answer,
          letterWrong(answer),
        );
      }
      case 3: {
        const index = rand(4, 25);
        const answer = ALPHABET[index - 4];
        return textQuestion(
          `4 places before ${ALPHABET[index]}`,
          'Which letter is it?',
          answer,
          letterWrong(answer),
        );
      }
      case 4: {
        const start = rand(0, 8);
        return sequenceQuestion(start, 4, 3);
      }
      default: {
        const words = shuffleList(ORDER_WORDS).slice(0, 4);
        const sorted = [...words].sort();
        const askSecond = rand(1, 2) === 1;
        return textQuestion(
          words.join(', '),
          askSecond
            ? 'Which word comes second alphabetically?'
            : 'Which word comes last alphabetically?',
          askSecond ? sorted[1] : sorted[3],
          words.filter((word) => word !== (askSecond ? sorted[1] : sorted[3])),
        );
      }
    }
  }

  switch (rand(1, 5)) {
    case 1: {
      const position = rand(5, 26);
      const answer = ALPHABET[26 - position];
      return textQuestion(
        `${position}${ordinal(position)} from the right`,
        'Which letter is it?',
        answer,
        letterWrong(answer),
      );
    }
    case 2: {
      const index = rand(5, 25);
      const answer = ALPHABET[index - 5];
      return textQuestion(
        `5 places before ${ALPHABET[index]}`,
        'Which letter is it?',
        answer,
        letterWrong(answer),
      );
    }
    case 3: {
      const words = shuffleList(ORDER_WORDS).slice(0, 4);
      const sorted = [...words].sort();
      return textQuestion(
        words.join(', '),
        'Which word comes third alphabetically?',
        sorted[2],
        words.filter((word) => word !== sorted[2]),
      );
    }
    case 4: {
      const start = rand(0, 5);
      return sequenceQuestion(start, 5, 3);
    }
    default: {
      const start = rand(0, 16);
      const gap = rand(4, 5);
      const end = start + gap + 1;
      return textQuestion(
        `${ALPHABET[start]} and ${ALPHABET[end]}`,
        'How many letters are between them?',
        String(gap),
        [String(gap + 1), String(gap - 1), String(gap + 2)],
      );
    }
  }
}

function ordinal(value: number): string {
  if (value % 10 === 1 && value !== 11) return 'st';
  if (value % 10 === 2 && value !== 12) return 'nd';
  if (value % 10 === 3 && value !== 13) return 'rd';
  return 'th';
}

/* ------------------------------- Vowels -------------------------------- */

const WORD_BANK = [
  'cat',
  'dog',
  'sun',
  'hat',
  'pen',
  'milk',
  'fish',
  'star',
  'tree',
  'book',
  'apple',
  'orange',
  'rabbit',
  'flower',
  'train',
  'elephant',
  'computer',
  'birthday',
  'beautiful',
  'chocolate',
  'mountain',
  'library',
  'friend',
  'education',
  'sequoia',
  'audio',
  'idea',
  'area',
  'onion',
];

function vowelCombos(size: number): string[] {
  const combos: string[][] = [];
  const build = (start: number, current: string[]) => {
    if (current.length === size) {
      combos.push([...current]);
      return;
    }
    for (let index = start; index < VOWELS.length; index++) {
      current.push(VOWELS[index]);
      build(index + 1, current);
      current.pop();
    }
  };
  build(0, []);
  return combos.map((combo) => combo.join(', '));
}

function vowelWords(grade: Grade): Question {
  const shortWords = WORD_BANK.filter((word) => word.length <= 5);
  const mediumWords = WORD_BANK.filter((word) => word.length >= 4 && word.length <= 8);
  const longWords = WORD_BANK.filter((word) => word.length >= 7);

  switch (grade) {
    case 1: {
      switch (rand(1, 4)) {
        case 1:
          return numericQuestion('Vowels', 'How many vowels are in the alphabet?', 5, 3);
        case 2: {
          const answer = pickOne(VOWELS);
          return textQuestion(
            'Vowel hunt',
            'Which of these letters is a vowel?',
            answer,
            letterWrong(answer, CONSONANTS),
          );
        }
        case 3: {
          const answer = pickOne(CONSONANTS);
          return textQuestion(
            'Consonant hunt',
            'Which of these letters is NOT a vowel?',
            answer,
            letterWrong(answer, VOWELS),
          );
        }
        default: {
          const word = pickOne(shortWords);
          return numericQuestion(
            word.toUpperCase(),
            'How many vowels are in this word?',
            countVowels(word),
            2,
          );
        }
      }
    }
    case 2: {
      switch (rand(1, 4)) {
        case 1: {
          const word = pickOne(mediumWords);
          return numericQuestion(
            word.toUpperCase(),
            'How many vowels are in this word?',
            countVowels(word),
            2,
          );
        }
        case 2: {
          const word = pickOne(mediumWords);
          return numericQuestion(
            word.toUpperCase(),
            'How many consonants are in this word?',
            countConsonants(word),
            2,
          );
        }
        case 3: {
          const candidates = mediumWords.filter((word) => uniqueVowels(word).length === 2);
          const word = pickOne(candidates.length ? candidates : mediumWords);
          const answer = uniqueVowels(word).join(', ');
          const wrong = shuffleList(vowelCombos(uniqueVowels(word).length)).filter(
            (combo) => combo !== answer,
          );
          return textQuestion(
            word.toUpperCase(),
            'Which vowels are in this word?',
            answer,
            wrong.slice(0, 3),
          );
        }
        default: {
          const starting = WORD_BANK.filter((word) => VOWEL_SET.has(word[0].toUpperCase()));
          const others = WORD_BANK.filter((word) => !VOWEL_SET.has(word[0].toUpperCase()));
          return textQuestion(
            'Starts with a vowel',
            'Which word begins with a vowel?',
            pickOne(starting).toUpperCase(),
            shuffleList(others)
              .slice(0, 3)
              .map((word) => word.toUpperCase()),
          );
        }
      }
    }
    case 3: {
      switch (rand(1, 4)) {
        case 1: {
          const word = pickOne(longWords);
          return numericQuestion(
            word.toUpperCase(),
            'How many vowels are in this word?',
            countVowels(word),
            2,
          );
        }
        case 2: {
          const word = pickOne(longWords);
          return numericQuestion(
            word.toUpperCase(),
            'How many consonants are in this word?',
            countConsonants(word),
            2,
          );
        }
        case 3: {
          const starting = WORD_BANK.filter((word) => VOWEL_SET.has(word[0].toUpperCase()));
          const others = WORD_BANK.filter((word) => !VOWEL_SET.has(word[0].toUpperCase()));
          return textQuestion(
            'Starts with a vowel',
            'Which word begins with a vowel?',
            pickOne(starting).toUpperCase(),
            shuffleList(others)
              .slice(0, 3)
              .map((word) => word.toUpperCase()),
          );
        }
        default: {
          const candidates = WORD_BANK.filter(
            (word) => VOWEL_SET.has(word[0].toUpperCase()) && VOWEL_SET.has(word.slice(-1).toUpperCase()),
          );
          const others = WORD_BANK.filter(
            (word) => !(VOWEL_SET.has(word[0].toUpperCase()) && VOWEL_SET.has(word.slice(-1).toUpperCase())),
          );
          return textQuestion(
            'Vowel ends',
            'Which word starts and ends with a vowel?',
            pickOne(candidates).toUpperCase(),
            shuffleList(others)
              .slice(0, 3)
              .map((word) => word.toUpperCase()),
          );
        }
      }
    }
    case 4: {
      switch (rand(1, 4)) {
        case 1: {
          const word = pickOne(longWords);
          return numericQuestion(
            word.toUpperCase(),
            'How many consonants are in this word?',
            countConsonants(word),
            2,
          );
        }
        case 2: {
          const candidates = WORD_BANK.filter(
            (word) => countVowels(word) > countConsonants(word),
          );
          const others = WORD_BANK.filter((word) => countVowels(word) <= countConsonants(word));
          return textQuestion(
            'Vowel power',
            'Which word has more vowels than consonants?',
            pickOne(candidates).toUpperCase(),
            shuffleList(others)
              .slice(0, 3)
              .map((word) => word.toUpperCase()),
          );
        }
        case 3: {
          const allFive = WORD_BANK.filter((word) => uniqueVowels(word).length === 5);
          const others = WORD_BANK.filter((word) => uniqueVowels(word).length < 5);
          return textQuestion(
            'All five vowels',
            'Which word contains all five vowels?',
            pickOne(allFive).toUpperCase(),
            shuffleList(others)
              .slice(0, 3)
              .map((word) => word.toUpperCase()),
          );
        }
        default: {
          const word = pickOne(longWords);
          return numericQuestion(
            word.toUpperCase(),
            'How many vowels are in this word?',
            countVowels(word),
            2,
          );
        }
      }
    }
    default: {
      switch (rand(1, 4)) {
        case 1: {
          const candidates = WORD_BANK.filter((word) => uniqueVowels(word).length === 5);
          const others = WORD_BANK.filter((word) => uniqueVowels(word).length < 5);
          return textQuestion(
            'All five vowels',
            'Which word contains all five vowels?',
            pickOne(candidates).toUpperCase(),
            shuffleList(others)
              .slice(0, 3)
              .map((word) => word.toUpperCase()),
          );
        }
        case 2: {
          const word = pickOne(longWords);
          return numericQuestion(
            word.toUpperCase(),
            'How many consonants are in this word?',
            countConsonants(word),
            2,
          );
        }
        case 3: {
          const word = pickOne(longWords);
          return numericQuestion(
            word.toUpperCase(),
            'How many vowels are in this word?',
            countVowels(word),
            2,
          );
        }
        default: {
          const candidates = longWords.filter((word) => {
            const count = uniqueVowels(word).length;
            return count >= 2 && count <= 4;
          });
          const word = pickOne(candidates);
          const answer = uniqueVowels(word).join(', ');
          const wrong = shuffleList(vowelCombos(uniqueVowels(word).length)).filter(
            (combo) => combo !== answer,
          );
          return textQuestion(
            word.toUpperCase(),
            'Which vowels are in this word?',
            answer,
            wrong.slice(0, 3),
          );
        }
      }
    }
  }
}

/* ------------------------------- Spelling ------------------------------ */

const SPELLING_BANK: Record<Grade, { word: string; emoji: string }[]> = {
  1: [
    { word: 'CAT', emoji: '🐱' },
    { word: 'DOG', emoji: '🐕' },
    { word: 'SUN', emoji: '☀️' },
    { word: 'BUS', emoji: '🚌' },
    { word: 'HAT', emoji: '🎩' },
    { word: 'PEN', emoji: '🖊️' },
    { word: 'CUP', emoji: '☕' },
    { word: 'BOX', emoji: '📦' },
    { word: 'FISH', emoji: '🐟' },
    { word: 'STAR', emoji: '⭐' },
  ],
  2: [
    { word: 'APPLE', emoji: '🍎' },
    { word: 'MANGO', emoji: '🥭' },
    { word: 'CHAIR', emoji: '🪑' },
    { word: 'WATER', emoji: '💧' },
    { word: 'PLANT', emoji: '🌱' },
    { word: 'HOUSE', emoji: '🏠' },
    { word: 'SNAKE', emoji: '🐍' },
    { word: 'TRAIN', emoji: '🚂' },
    { word: 'GRAPE', emoji: '🍇' },
    { word: 'MOUSE', emoji: '🐭' },
  ],
  3: [
    { word: 'ELEPHANT', emoji: '🐘' },
    { word: 'BIRTHDAY', emoji: '🎂' },
    { word: 'COMPUTER', emoji: '💻' },
    { word: 'TRIANGLE', emoji: '🔺' },
    { word: 'MORNING', emoji: '🌅' },
    { word: 'GARDEN', emoji: '🌷' },
    { word: 'PICTURE', emoji: '🖼️' },
    { word: 'TEACHER', emoji: '👩‍🏫' },
    { word: 'RAINBOW', emoji: '🌈' },
    { word: 'BICYCLE', emoji: '🚲' },
  ],
  4: [
    { word: 'BEAUTIFUL', emoji: '🌸' },
    { word: 'FRIEND', emoji: '🤝' },
    { word: 'SCHOOL', emoji: '🏫' },
    { word: 'LIBRARY', emoji: '📚' },
    { word: 'MOUNTAIN', emoji: '⛰️' },
    { word: 'CHOCOLATE', emoji: '🍫' },
    { word: 'DANGEROUS', emoji: '⚠️' },
    { word: 'IMPORTANT', emoji: '💡' },
    { word: 'HOSPITAL', emoji: '🏥' },
    { word: 'ADVENTURE', emoji: '🗺️' },
  ],
  5: [
    { word: 'CELEBRATION', emoji: '🎉' },
    { word: 'KNOWLEDGE', emoji: '🧠' },
    { word: 'DIFFERENT', emoji: '🔀' },
    { word: 'NECESSARY', emoji: '✅' },
    { word: 'ENVIRONMENT', emoji: '🌍' },
    { word: 'IMAGINATION', emoji: '💭' },
    { word: 'EXPERIENCE', emoji: '🎓' },
    { word: 'RESTAURANT', emoji: '🍽️' },
    { word: 'GOVERNMENT', emoji: '🏛️' },
    { word: 'TEMPERATURE', emoji: '🌡️' },
  ],
};

function scramble(word: string): string {
  let result = shuffleList(word.split('')).join('');
  let guard = 0;
  while (result === word && guard++ < 20) {
    result = shuffleList(word.split('')).join('');
  }
  return result;
}

function misspellings(word: string): string[] {
  const variants = new Set<string>();
  let guard = 0;
  while (variants.size < 3 && guard++ < 80) {
    const kind = rand(1, 3);
    let candidate = word;
    if (kind === 1) {
      const index = rand(0, word.length - 1);
      candidate = word.slice(0, index + 1) + word[index] + word.slice(index + 1);
    } else if (kind === 2) {
      const index = rand(1, word.length - 2);
      candidate = word.slice(0, index) + word.slice(index + 1);
    } else {
      const index = rand(0, word.length - 2);
      candidate = word.slice(0, index) + word[index + 1] + word[index] + word.slice(index + 2);
    }
    if (candidate !== word) variants.add(candidate);
  }
  let extra = 1;
  while (variants.size < 3) {
    variants.add(`${word}${'X'.repeat(extra)}`);
    extra++;
  }
  return [...variants];
}

function spelling(grade: Grade): Question {
  const bank = SPELLING_BANK[grade];
  const entry = pickOne(bank);

  if (grade <= 2) {
    const kind = rand(1, 4);
    if (kind === 1) {
      const blankIndex = rand(0, entry.word.length - 1);
      const blanked = [...entry.word]
        .map((letter, index) => (index === blankIndex ? '_' : letter))
        .join(' ');
      return textQuestion(
        `${entry.emoji}  ${blanked}`,
        'Which letter is missing?',
        entry.word[blankIndex],
        letterWrong(entry.word[blankIndex]),
      );
    }
    if (kind === 2) {
      return textQuestion(
        entry.emoji,
        'Which spelling is correct?',
        entry.word,
        misspellings(entry.word),
      );
    }
    if (kind === 3) {
      return numericQuestion(
        `${entry.emoji}  ${entry.word}`,
        'How many letters are in this word?',
        entry.word.length,
        2,
      );
    }
    const first = rand(1, 2) === 1;
    const answer = first ? entry.word[0] : entry.word[entry.word.length - 1];
    return textQuestion(
      `${entry.emoji}  ${entry.word}`,
      `Which letter is the ${first ? 'first' : 'last'} letter?`,
      answer,
      letterWrong(answer),
    );
  }

  const kind = grade === 3 ? rand(1, 4) : rand(1, 3);
  if (kind === 1) {
    const blankIndex = rand(0, entry.word.length - 1);
    const blanked = [...entry.word]
      .map((letter, index) => (index === blankIndex ? '_' : letter))
      .join(' ');
    return textQuestion(
      `${entry.emoji}  ${blanked}`,
      'Which letter is missing?',
      entry.word[blankIndex],
      letterWrong(entry.word[blankIndex]),
    );
  }
  if (kind === 2) {
    return textQuestion(
      entry.emoji,
      'Which spelling is correct?',
      entry.word,
      misspellings(entry.word),
    );
  }
  if (kind === 3) {
    const wrong = shuffleList(bank.filter((item) => item.word !== entry.word))
      .slice(0, 3)
      .map((item) => item.word);
    return textQuestion(
      `${entry.emoji}  ${scramble(entry.word).split('').join(' ')}`,
      'Unscramble the letters to name the picture',
      entry.word,
      wrong,
    );
  }
  const answer = entry.word[entry.word.length - 1];
  return textQuestion(
    `${entry.emoji}  ${entry.word}`,
    'Which letter is the last letter?',
    answer,
    letterWrong(answer),
  );
}

/* ------------------------------- Wordplay ------------------------------ */

const ORDER_WORDS = [
  'apple',
  'ball',
  'cat',
  'dog',
  'egg',
  'fish',
  'goat',
  'hat',
  'ice',
  'jug',
  'kite',
  'lion',
  'moon',
  'nest',
  'orange',
  'pen',
  'queen',
  'rat',
  'sun',
  'tree',
  'umbrella',
  'van',
  'water',
  'yak',
  'zebra',
];

function sortedListQuestion(): Question {
  const words = shuffleList(ORDER_WORDS).slice(0, 4);
  const sorted = [...words].sort();
  const answer = sorted.join(', ');
  const wrong = new Set<string>();
  let guard = 0;
  while (wrong.size < 3 && guard++ < 40) {
    const candidate = shuffleList(sorted).join(', ');
    if (candidate !== answer) wrong.add(candidate);
  }
  return textQuestion(
    'Which list is in alphabetical order?',
    'Pick the sorted list',
    answer,
    [...wrong],
  );
}

function wordplay(grade: Grade): Question {
  if (grade === 3) {
    switch (rand(1, 4)) {
      case 1: {
        const words = shuffleList(ORDER_WORDS).slice(0, 4);
        const sorted = [...words].sort();
        return textQuestion(
          words.join(', '),
          'Which word comes first alphabetically?',
          sorted[0],
          words.filter((word) => word !== sorted[0]),
        );
      }
      case 2: {
        const words = shuffleList(ORDER_WORDS).slice(0, 4);
        const sorted = [...words].sort();
        return textQuestion(
          words.join(', '),
          'Which word comes last alphabetically?',
          sorted[3],
          words.filter((word) => word !== sorted[3]),
        );
      }
      case 3:
        return sortedListQuestion();
      default: {
        const start = rand(0, 20);
        const answer = ALPHABET[start + 2];
        return textQuestion(
          `2 places after ${ALPHABET[start]}`,
          'Which letter is it?',
          answer,
          letterWrong(answer),
        );
      }
    }
  }

  if (grade === 4) {
    switch (rand(1, 4)) {
      case 1: {
        const words = shuffleList(ORDER_WORDS).slice(0, 4);
        const sorted = [...words].sort();
        return textQuestion(
          words.join(', '),
          'Which word comes second alphabetically?',
          sorted[1],
          words.filter((word) => word !== sorted[1]),
        );
      }
      case 2:
        return sortedListQuestion();        case 3: {
          const position = rand(4, 20);
          const answer = ALPHABET[26 - position];
          return textQuestion(
            `${position}${ordinal(position)} from the end`,
            'Which letter is it?',
            answer,
            letterWrong(answer),
          );
        }
      default: {
        const start = rand(0, 21);
        return textQuestion(
          `3 places after ${ALPHABET[start]}`,
          'Which letter is it?',
          ALPHABET[start + 3],
          letterWrong(ALPHABET[start + 3]),
        );
      }
    }
  }

  switch (rand(1, 4)) {
    case 1: {
      const words = shuffleList(ORDER_WORDS).slice(0, 4);
      const sorted = [...words].sort();
      return textQuestion(
        words.join(', '),
        'Which word comes second alphabetically?',
        sorted[1],
        words.filter((word) => word !== sorted[1]),
      );
    }
    case 2: {
      const words = shuffleList(ORDER_WORDS).slice(0, 4);
      const sorted = [...words].sort();
      return textQuestion(
        words.join(', '),
        'Which word comes third alphabetically?',
        sorted[2],
        words.filter((word) => word !== sorted[2]),
      );
    }
    case 3:
      return sortedListQuestion();
    default: {
      const position = rand(5, 22);
      const answer = ALPHABET[26 - position];
      return textQuestion(
        `${position}${ordinal(position)} from the right`,
        'Which letter is it?',
        answer,
        letterWrong(answer),
      );
    }
  }
}

/* ------------------------------ Dispatcher ----------------------------- */

export function makeAlphabetQuestion(grade: Grade, activity: ActivityId): Question | null {
  switch (activity) {
    case 'letters':
      return letters(grade);
    case 'vowels':
      return vowelWords(grade);
    case 'spelling':
      return spelling(grade);
    case 'wordplay':
      return wordplay(grade);
    default:
      return null;
  }
}
