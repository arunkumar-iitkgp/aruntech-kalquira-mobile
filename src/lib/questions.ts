import type { Grade } from '@/theme';
import type { ActivityId } from '@/data/activities';
import { makeAlphabetQuestion } from './alphabetTopics';
import { makeTopicQuestion } from './extraTopics';
import { pickOne, rand, shuffleList } from './random';

export type Question = {
  display: string;
  prompt: string;
  answer: string;
  choices: string[];
  /** When set, the quiz screen draws an analog clock instead of the display text. */
  clock?: { hour: number; minute: number; minuteOnly?: boolean };
};

export type MatchPair = {
  id: string;
  left: string;
  right: string;
};

function numericChoices(answer: number, spread?: number): string[] {
  const set = new Set<number>([answer]);
  const range = spread ?? Math.min(60, Math.max(3, Math.round(Math.abs(answer) * 0.2)));
  let guard = 0;
  while (set.size < 4 && guard++ < 80) {
    const delta = rand(1, range) * (Math.random() < 0.5 ? -1 : 1);
    const candidate = answer + delta;
    if (candidate >= 0 && candidate !== answer) set.add(candidate);
  }
  let next = Math.max(0, answer - 2);
  while (set.size < 4) {
    set.add(next++);
  }
  return shuffleList([...set]).map(String);
}

function numberQuestion(
  display: string,
  prompt: string,
  answer: number,
  spread?: number,
): Question {
  return { display, prompt, answer: String(answer), choices: numericChoices(answer, spread) };
}

function addition(grade: Grade): Question {
  let a: number;
  let b: number;

  switch (grade) {
    case 1:
      a = rand(1, 9);
      b = rand(1, Math.min(9, 18 - a));
      break;
    case 2:
      a = rand(11, 79);
      b = rand(2, 9);
      break;
    case 3:
      a = rand(105, 649);
      b = rand(25, 199);
      break;
    case 4:
      a = rand(1250, 6499);
      b = rand(150, 999);
      break;
    default:
      a = rand(12500, 64999);
      b = rand(1500, 9999);
      break;
  }

  return numberQuestion(`${a} + ${b} = ?`, 'Add the numbers', a + b);
}

function subtraction(grade: Grade): Question {
  let a: number;
  let b: number;

  switch (grade) {
    case 1:
      a = rand(4, 18);
      b = rand(1, a - 2);
      break;
    case 2:
      a = rand(25, 99);
      b = rand(2, 9);
      break;
    case 3:
      a = rand(210, 949);
      b = rand(25, 199);
      break;
    case 4:
      a = rand(2100, 9499);
      b = rand(150, 999);
      break;
    default:
      a = rand(21000, 94999);
      b = rand(1500, 9999);
      break;
  }

  return numberQuestion(`${a} − ${b} = ?`, 'Subtract the numbers', a - b);
}

function multiplication(grade: Grade): Question {
  let a: number;
  let b: number;

  switch (grade) {
    case 2:
      a = pickOne([2, 3, 5, 10]);
      b = rand(2, 10);
      break;
    case 3:
      a = rand(2, 10);
      b = rand(2, 10);
      break;
    case 4:
      a = rand(11, 25);
      b = rand(2, 9);
      break;
    default:
      a = rand(12, 49);
      b = rand(11, 19);
      break;
  }

  return numberQuestion(`${a} × ${b} = ?`, 'Multiply the numbers', a * b);
}

function division(grade: Grade): Question {
  let divisor: number;
  let answer: number;

  switch (grade) {
    case 3:
      divisor = rand(2, 5);
      answer = rand(2, 10);
      break;
    case 4:
      divisor = rand(2, 10);
      answer = rand(3, 12);
      break;
    default:
      divisor = rand(3, 12);
      answer = rand(6, 20);
      break;
  }

  return numberQuestion(
    `${divisor * answer} ÷ ${divisor} = ?`,
    'Divide the numbers',
    answer,
    Math.max(3, Math.round(answer / 2)),
  );
}

function compare(grade: Grade): Question {
  let left: number;
  let right: number;
  let display: string;

  if (grade === 1) {
    left = rand(1, 20);
    right = rand(1, 20);
    display = `${left}   ?   ${right}`;
  } else if (grade === 2) {
    left = rand(10, 99);
    right = rand(10, 99);
    display = `${left}   ?   ${right}`;
  } else if (grade === 3) {
    const a = rand(10, 90);
    const b = rand(5, 40);
    const c = rand(10, 90);
    const d = rand(5, 40);
    left = a + b;
    right = c + d;
    display = `${a} + ${b}   ?   ${c} + ${d}`;
  } else if (grade === 4) {
    const a = rand(4, 12);
    const b = rand(3, 9);
    const c = rand(4, 12);
    const d = rand(3, 9);
    left = a * b;
    right = c * d;
    display = `${a} × ${b}   ?   ${c} × ${d}`;
  } else {
    const a = rand(2, 9);
    const b = rand(2, 9);
    const c = rand(2, 9);
    const d = rand(2, 9);
    left = a * b + 3;
    right = c * d + 3;
    display = `${a} × ${b} + 3   ?   ${c} × ${d} + 3`;
  }

  const answer = left > right ? '>' : left < right ? '<' : '=';
  return {
    display,
    prompt: 'Choose the correct sign',
    answer,
    choices: shuffleList(['>', '<', '=']),
  };
}

const COUNTING_ITEMS = [
  { emoji: '🍎', name: 'apples' },
  { emoji: '⭐', name: 'stars' },
  { emoji: '🐟', name: 'fish' },
  { emoji: '🎈', name: 'balloons' },
  { emoji: '🍌', name: 'bananas' },
  { emoji: '🚗', name: 'cars' },
  { emoji: '🐥', name: 'chicks' },
  { emoji: '🌸', name: 'flowers' },
];

function counting(): Question {
  const item = pickOne(COUNTING_ITEMS);
  const count = rand(3, 10);
  return numberQuestion(
    Array.from({ length: count }, () => item.emoji).join(' '),
    `How many ${item.name}?`,
    count,
    3,
  );
}

function pattern(grade: Grade): Question {
  let terms: number[] = [];
  let step = 1;

  if (grade === 2) {
    step = pickOne([2, 5, 10]);
    terms = Array.from({ length: 5 }, (_, i) => 2 + i * step);
  } else if (grade === 3) {
    step = rand(3, 9);
    terms = Array.from({ length: 5 }, (_, i) => rand(1, 9) + i * step);
  } else if (grade === 4) {
    step = rand(4, 12);
    terms = Array.from({ length: 5 }, (_, i) => rand(2, 12) + i * step);
  } else {
    step = rand(6, 15);
    terms = Array.from({ length: 5 }, (_, i) => rand(3, 15) + i * step);
  }

  const missingIndex = rand(2, 4);
  const answer = terms[missingIndex];
  const display = terms.map((term, index) => (index === missingIndex ? '__' : term)).join(', ');
  return numberQuestion(display, 'Which number is missing?', answer, Math.max(4, step));
}

const NAMES = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Sara', 'Ishaan', 'Anaya'];
const WORD_ITEMS = [
  { singular: 'mango', plural: 'mangoes' },
  { singular: 'pencil', plural: 'pencils' },
  { singular: 'marble', plural: 'marbles' },
  { singular: 'sticker', plural: 'stickers' },
  { singular: 'cookie', plural: 'cookies' },
  { singular: 'flower', plural: 'flowers' },
];

function wordProblem(grade: Grade): Question {
  const name = pickOne(NAMES);
  let friend = pickOne(NAMES);
  while (friend === name) friend = pickOne(NAMES);
  const item = pickOne(WORD_ITEMS);

  const kinds =
    grade === 3 ? ['total', 'left', 'groups'] : ['total', 'left', 'groups', 'share', 'totalMulti'];
  const kind = pickOne(kinds);

  if (kind === 'total') {
    const a = grade === 3 ? rand(12, 60) : rand(120, 850);
    const b = grade === 3 ? rand(5, 35) : rand(40, 320);
    return numberQuestion(
      `${name} has ${a} ${item.plural}.\n${friend} gives ${b} more.\nHow many does ${name} have now?`,
      'Read the story and answer',
      a + b,
      Math.max(5, Math.round((a + b) * 0.2)),
    );
  }

  if (kind === 'left') {
    const a = grade === 3 ? rand(30, 95) : rand(200, 950);
    const b = grade === 3 ? rand(5, 25) : rand(35, 180);
    return numberQuestion(
      `${name} has ${a} ${item.plural} and gives ${b} to a friend.\nHow many ${item.plural} are left?`,
      'Read the story and answer',
      a - b,
      Math.max(5, Math.round((a - b) * 0.2)),
    );
  }

  if (kind === 'groups') {
    const boxes = grade === 3 ? rand(2, 6) : rand(4, 12);
    const each = grade === 3 ? rand(2, 9) : rand(6, 15);
    return numberQuestion(
      `There are ${boxes} boxes.\nEach box has ${each} ${item.plural}.\nHow many ${item.plural} in all?`,
      'Read the story and answer',
      boxes * each,
      Math.max(5, Math.round((boxes * each) * 0.25)),
    );
  }

  if (kind === 'share') {
    const friends = rand(3, 8);
    const each = rand(4, 12);
    return numberQuestion(
      `${name} shares ${friends * each} ${item.plural}\nequally among ${friends} friends.\nHow many does each friend get?`,
      'Read the story and answer',
      each,
      Math.max(3, Math.round(each / 2)),
    );
  }

  const a = rand(6, 12);
  const b = rand(3, 9);
  const c = rand(2, 5);
  return numberQuestion(
    `${name} buys ${a} packs of ${item.plural}.\nEach pack has ${b}. ${name} gives ${c} away.\nHow many ${item.plural} are left?`,
    'Read the story and answer',
    a * b - c,
    Math.max(5, Math.round((a * b) / 4)),
  );
}

function makeQuestion(grade: Grade, activity: ActivityId): Question {
  const topicQuestion = makeTopicQuestion(grade, activity);
  if (topicQuestion) return topicQuestion;

  const alphabetQuestion = makeAlphabetQuestion(grade, activity);
  if (alphabetQuestion) return alphabetQuestion;

  switch (activity) {
    case 'subtraction':
      return subtraction(grade);
    case 'multiplication':
      return multiplication(grade);
    case 'division':
      return division(grade);
    case 'counting':
      return counting();
    case 'compare':
      return compare(grade);
    case 'pattern':
      return pattern(grade);
    case 'word':
      return wordProblem(grade);
    case 'addition':
    case 'match':
    default:
      return addition(grade);
  }
}

export function buildQuiz(grade: Grade, activity: ActivityId, count = 10): Question[] {
  const questions: Question[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < count * 6 && questions.length < count; i++) {
    const question = makeQuestion(grade, activity);
    if (seen.has(question.display)) continue;
    seen.add(question.display);
    questions.push(question);
  }

  while (questions.length < count) {
    questions.push(makeQuestion(grade, activity));
  }

  return questions;
}

export function starsForScore(correct: number, total: number): number {
  const percent = total === 0 ? 0 : correct / total;
  if (percent >= 0.9) return 3;
  if (percent >= 0.7) return 2;
  return 1;
}

export function starsForMistakes(mistakes: number): number {
  if (mistakes === 0) return 3;
  if (mistakes <= 2) return 2;
  return 1;
}

export function buildMatch(grade: Grade): MatchPair[] {
  const pairs: MatchPair[] = [];
  const usedRight = new Set<number>();
  let guard = 0;

  while (pairs.length < 5 && guard++ < 200) {
    const pair = makePair(grade);
    if (usedRight.has(Number(pair.right))) continue;
    usedRight.add(Number(pair.right));
    pairs.push({ id: `p${pairs.length}-${pair.left}`, left: pair.left, right: String(pair.right) });
  }

  return pairs;
}

function makePair(grade: Grade): { left: string; right: number } {
  const roll = rand(1, 3);

  if (grade === 1) {
    if (roll === 1) {
      const a = rand(1, 9);
      const b = rand(1, 9);
      return { left: `${a} + ${b}`, right: a + b };
    }
    const a = rand(5, 18);
    const b = rand(1, a - 1);
    return { left: `${a} − ${b}`, right: a - b };
  }

  if (grade === 2) {
    if (roll === 1) {
      const a = rand(12, 60);
      const b = rand(5, 39);
      return { left: `${a} + ${b}`, right: a + b };
    }
    if (roll === 2) {
      const a = rand(20, 90);
      const b = rand(2, 19);
      return { left: `${a} − ${b}`, right: a - b };
    }
    const a = pickOne([2, 3, 5, 10]);
    const b = rand(2, 10);
    return { left: `${a} × ${b}`, right: a * b };
  }

  if (grade === 3) {
    if (roll === 1) {
      const a = rand(100, 400);
      const b = rand(20, 190);
      return { left: `${a} + ${b}`, right: a + b };
    }
    if (roll === 2) {
      const a = rand(200, 700);
      const b = rand(20, 190);
      return { left: `${a} − ${b}`, right: a - b };
    }
    const a = rand(2, 10);
    const b = rand(2, 10);
    return { left: `${a} × ${b}`, right: a * b };
  }

  if (grade === 4) {
    if (roll === 1) {
      const a = rand(500, 4000);
      const b = rand(100, 900);
      return { left: `${a} + ${b}`, right: a + b };
    }
    if (roll === 2) {
      const a = rand(100, 1200);
      const b = rand(2, 9);
      return { left: `${a} × ${b}`, right: a * b };
    }
    const divisor = rand(2, 9);
    const answer = rand(3, 12);
    return { left: `${divisor * answer} ÷ ${divisor}`, right: answer };
  }

  if (roll === 1) {
    const a = rand(1200, 9000);
    const b = rand(150, 900);
    return { left: `${a} + ${b}`, right: a + b };
  }
  if (roll === 2) {
    const a = rand(20, 60);
    const b = rand(11, 19);
    return { left: `${a} × ${b}`, right: a * b };
  }
  const divisor = rand(4, 12);
  const answer = rand(5, 18);
  return { left: `${divisor * answer} ÷ ${divisor}`, right: answer };
}
