import type { Grade } from '@/theme';
import {
  ALL_HINDI_LETTERS,
  HINDI_JOIN_WORDS,
  HINDI_MATRAS,
  HINDI_SWAR,
  HINDI_VYANJAN,
  HINDI_WORDS,
  type HindiLetter,
} from '@/data/hindi';
import { pickOne, rand, shuffleList } from './random';

export type HindiQuestion = {
  display: string;
  prompt: string;
  answer: string;
  choices: string[];
  explanation: string;
};

const LETTERS = ALL_HINDI_LETTERS.map((entry) => entry.letter);
const SWAR_LETTERS = HINDI_SWAR.map((entry) => entry.letter);
const VYANJAN_LETTERS = HINDI_VYANJAN.map((entry) => entry.letter);

function withChoices(answer: string, wrong: readonly string[]): string[] {
  const unique: string[] = [answer];
  for (const option of shuffleList(wrong)) {
    if (unique.length >= 4) break;
    if (!unique.includes(option)) unique.push(option);
  }
  let fallback = 0;
  while (unique.length < 4 && fallback < LETTERS.length) {
    const option = LETTERS[fallback++];
    if (!unique.includes(option)) unique.push(option);
  }
  return shuffleList(unique);
}

/** Three nearby distractors from the same sequence, so they feel kid-friendly. */
function neighbourWrong(sequence: readonly string[], index: number, answer: string): string[] {
  const candidates: string[] = [];
  for (let offset = -3; offset <= 3; offset++) {
    if (offset === 0) continue;
    const option = sequence[index + offset];
    if (option && option !== answer) candidates.push(option);
  }
  return candidates.length >= 3 ? candidates : [...candidates, ...LETTERS];
}

function nextLetter(sequence: readonly string[]): HindiQuestion {
  const index = rand(0, sequence.length - 2);
  const letter = sequence[index];
  const answer = sequence[index + 1];
  const entry = ALL_HINDI_LETTERS.find((item) => item.letter === letter);
  const answerEntry = ALL_HINDI_LETTERS.find((item) => item.letter === answer);
  return {
    display: `${letter} → ?`,
    prompt: `Which letter comes after ${letter}?`,
    answer,
    choices: withChoices(answer, neighbourWrong(sequence, index + 1, answer)),
    explanation: `After ${letter} (${entry?.transliteration ?? ''}) comes ${answer} (${answerEntry?.transliteration ?? ''}).`,
  };
}

function previousLetter(sequence: readonly string[]): HindiQuestion {
  const index = rand(1, sequence.length - 1);
  const letter = sequence[index];
  const answer = sequence[index - 1];
  const entry = ALL_HINDI_LETTERS.find((item) => item.letter === letter);
  const answerEntry = ALL_HINDI_LETTERS.find((item) => item.letter === answer);
  return {
    display: `? ← ${letter}`,
    prompt: `Which letter comes before ${letter}?`,
    answer,
    choices: withChoices(answer, neighbourWrong(sequence, index - 1, answer)),
    explanation: `Before ${letter} (${entry?.transliteration ?? ''}) comes ${answer} (${answerEntry?.transliteration ?? ''}).`,
  };
}

function missingLetter(sequence: readonly string[]): HindiQuestion {
  const start = rand(0, sequence.length - 4);
  const window = sequence.slice(start, start + 3);
  const missingIndex = 1;
  const answer = window[missingIndex];
  const display = window.map((letter, index) => (index === missingIndex ? '__' : letter)).join(', ');
  return {
    display,
    prompt: 'Which letter is missing?',
    answer,
    choices: withChoices(answer, neighbourWrong(sequence, start + missingIndex, answer)),
    explanation: `${window.join(', ')} — the middle letter is ${answer}.`,
  };
}

function vowelOrConsonant(): HindiQuestion {
  const isVowel = Math.random() < 0.5;
  const pool = isVowel ? SWAR_LETTERS : VYANJAN_LETTERS;
  const answer = pickOne(pool);
  const entry = ALL_HINDI_LETTERS.find((item) => item.letter === answer)!;
  const correctWord = isVowel ? 'स्वर (vowel)' : 'व्यंजन (consonant)';
  return {
    display: answer,
    prompt: 'Is this letter a स्वर (vowel) or a व्यंजन (consonant)?',
    answer: correctWord,
    choices: shuffleList(['स्वर (vowel)', 'व्यंजन (consonant)']),
    explanation: `${answer} (${entry.transliteration}) is a ${correctWord}. ${entry.hint}`,
  };
}

function soundMatch(grade: Grade): HindiQuestion {
  const pool: HindiLetter[] = grade <= 2 ? HINDI_SWAR : ALL_HINDI_LETTERS;
  const entry = pickOne(pool);
  const wrong = shuffleList(
    LETTERS.filter((letter) => letter !== entry.letter),
  );
  return {
    display: `"${entry.transliteration}"`,
    prompt: 'Which Hindi letter makes this sound?',
    answer: entry.letter,
    choices: withChoices(entry.letter, wrong),
    explanation: `The sound "${entry.transliteration}" is written ${entry.letter}. Example: ${entry.example} (${entry.exampleMeaning}).`,
  };
}

function startWord(grade: Grade): HindiQuestion {
  const pool = grade <= 2 ? HINDI_WORDS.filter((entry) => entry.simple) : HINDI_WORDS;
  const target = pickOne(pool);
  const wrong = shuffleList(
    pool.filter((entry) => entry.word !== target.word && entry.first !== target.first),
  )
    .slice(0, 3)
    .map((entry) => entry.word);
  return {
    display: target.first,
    prompt: `Which word starts with ${target.first}?`,
    answer: target.word,
    choices: withChoices(target.word, wrong),
    explanation: `${target.word} (${target.meaning}) starts with ${target.first}.`,
  };
}

function beginningSound(grade: Grade): HindiQuestion {
  const pool = grade <= 3 ? HINDI_WORDS.filter((entry) => entry.simple) : HINDI_WORDS;
  const target = pickOne(pool);
  return {
    display: target.word,
    prompt: 'Which letter does this word start with?',
    answer: target.first,
    choices: withChoices(target.first, LETTERS),
    explanation: `${target.word} (${target.meaning}) starts with ${target.first}.`,
  };
}

function endingSound(): HindiQuestion {
  const pool = HINDI_WORDS.filter((entry) => entry.last);
  const target = pickOne(pool);
  const consonants = VYANJAN_LETTERS.filter((letter) => letter !== target.last);
  return {
    display: target.word,
    prompt: 'Which letter does this word end with?',
    answer: target.last,
    choices: withChoices(target.last, consonants),
    explanation: `${target.word} (${target.meaning}) ends with the sound ${target.last}.`,
  };
}

function wordMatra(): HindiQuestion {
  const pool = HINDI_WORDS.filter((entry) => entry.matra);
  const target = pickOne(pool);
  const answer = target.matra!;
  const matraInfo = HINDI_MATRAS.find((item) => item.matra === answer);
  const wrong = HINDI_MATRAS.map((item) => item.matra).filter((matra) => matra !== answer);
  return {
    display: target.word,
    prompt: 'Which matra is used in this word?',
    answer,
    choices: withChoices(answer, wrong),
    explanation: `${target.word} uses ${matraInfo?.name ?? answer} (${answer}), as in ${matraInfo?.example ?? ''}.`,
  };
}

function matraSound(): HindiQuestion {
  const target = pickOne(HINDI_MATRAS);
  const wrong = HINDI_MATRAS.map((item) => item.matra).filter((matra) => matra !== target.matra);
  return {
    display: `${target.example} (${target.sound})`,
    prompt: 'Which matra makes this sound?',
    answer: target.matra,
    choices: withChoices(target.matra, wrong),
    explanation: `The sound "${target.sound}" uses ${target.name} (${target.matra}), as in ${target.example}.`,
  };
}

function joinWord(): HindiQuestion {
  const target = pickOne(HINDI_JOIN_WORDS);
  const wrong = shuffleList(
    HINDI_JOIN_WORDS.filter((entry) => entry.word !== target.word),
  )
    .slice(0, 3)
    .map((entry) => entry.word);
  return {
    display: `${target.parts} = ?`,
    prompt: 'Join the sounds. Which word do they make?',
    answer: target.word,
    choices: withChoices(target.word, wrong),
    explanation: `${target.parts} together make ${target.word} (${target.meaning}).`,
  };
}

function makeQuestion(grade: Grade): HindiQuestion {
  const rolls: (() => HindiQuestion)[] = [];

  rolls.push(() => nextLetter(SWAR_LETTERS));
  rolls.push(() => nextLetter(VYANJAN_LETTERS));
  rolls.push(() => previousLetter(SWAR_LETTERS));
  rolls.push(() => previousLetter(VYANJAN_LETTERS));
  rolls.push(() => missingLetter(SWAR_LETTERS));
  rolls.push(() => missingLetter(VYANJAN_LETTERS));
  rolls.push(() => vowelOrConsonant());
  rolls.push(() => soundMatch(grade));
  rolls.push(() => startWord(grade));

  if (grade >= 2) {
    rolls.push(() => vowelOrConsonant());
    rolls.push(() => soundMatch(grade));
  }
  if (grade >= 3) {
    rolls.push(() => wordMatra());
    rolls.push(() => beginningSound(grade));
    rolls.push(() => matraSound());
  }
  if (grade >= 4) {
    rolls.push(() => endingSound());
    rolls.push(() => joinWord());
    rolls.push(() => wordMatra());
  }
  if (grade >= 5) {
    rolls.push(() => joinWord());
    rolls.push(() => endingSound());
  }

  return pickOne(rolls)();
}

export function buildHindiQuestions(grade: Grade, count: number): HindiQuestion[] {
  const questions: HindiQuestion[] = [];
  const seen = new Set<string>();

  for (let attempt = 0; attempt < count * 12 && questions.length < count; attempt++) {
    const question = makeQuestion(grade);
    const key = `${question.display}|${question.prompt}`;
    if (seen.has(key)) continue;
    seen.add(key);
    questions.push(question);
  }

  while (questions.length < count) {
    questions.push(makeQuestion(grade));
  }

  return questions;
}
