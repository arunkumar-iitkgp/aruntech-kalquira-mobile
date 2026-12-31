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
  /**
   * Compare questions rendered as two separate values. Kept apart from
   * `display` so each side is its own layout box instead of relying on spaces
   * inside one text run (which can collapse or push the right value off-view).
   */
  compare?: { left: string; right: string };
  /**
   * Base-ten blocks drawn above the question: `tens` rods of ten and `ones`
   * loose cubes. The quiz screen draws these instead of flat text.
   */
  blocks?: { tens: number; ones: number };
  /**
   * Column arithmetic laid out in T (tens) and O (ones) columns, matching the
   * worksheet's T-O table instead of one flat `display` string.
   */
  columns?: {
    operator: '+' | '−';
    tensTop: string;
    onesTop: string;
    tensBottom: string;
    onesBottom: string;
  };
  /** Two named worked solutions for "Who solved it right?". */
  solutions?: { name: string; work: string; result: string }[];
};

/** Shuffles four choices, always keeping the answer among them. */
function choiceSet(answer: string, wrong: string[]): string[] {
  const extras = shuffleList([...new Set(wrong.filter((option) => option !== answer))]).slice(0, 3);
  return shuffleList([answer, ...extras]);
}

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
  let leftLabel: string;
  let rightLabel: string;

  if (grade === 1) {
    left = rand(1, 20);
    right = rand(1, 20);
    leftLabel = String(left);
    rightLabel = String(right);
  } else if (grade === 2) {
    left = rand(10, 99);
    right = rand(10, 99);
    leftLabel = String(left);
    rightLabel = String(right);
  } else if (grade === 3) {
    const a = rand(10, 90);
    const b = rand(5, 40);
    const c = rand(10, 90);
    const d = rand(5, 40);
    left = a + b;
    right = c + d;
    leftLabel = `${a} + ${b}`;
    rightLabel = `${c} + ${d}`;
  } else if (grade === 4) {
    const a = rand(4, 12);
    const b = rand(3, 9);
    const c = rand(4, 12);
    const d = rand(3, 9);
    left = a * b;
    right = c * d;
    leftLabel = `${a} × ${b}`;
    rightLabel = `${c} × ${d}`;
  } else {
    const a = rand(2, 9);
    const b = rand(2, 9);
    const c = rand(2, 9);
    const d = rand(2, 9);
    left = a * b + 3;
    right = c * d + 3;
    leftLabel = `${a} × ${b} + 3`;
    rightLabel = `${c} × ${d} + 3`;
  }

  const answer = left > right ? '>' : left < right ? '<' : '=';
  return {
    display: `${leftLabel}   ?   ${rightLabel}`,
    prompt: 'Choose the correct sign',
    answer,
    choices: shuffleList(['>', '<', '=']),
    compare: { left: leftLabel, right: rightLabel },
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

/* -------------------------- Class 1 number sense ------------------------ */

const NUMBER_NAMES: Record<number, string> = {
  0: 'zero',
  1: 'one',
  2: 'two',
  3: 'three',
  4: 'four',
  5: 'five',
  6: 'six',
  7: 'seven',
  8: 'eight',
  9: 'nine',
  10: 'ten',
  11: 'eleven',
  12: 'twelve',
  13: 'thirteen',
  14: 'fourteen',
  15: 'fifteen',
  16: 'sixteen',
  17: 'seventeen',
  18: 'eighteen',
  19: 'nineteen',
  20: 'twenty',
  30: 'thirty',
  40: 'forty',
  50: 'fifty',
  60: 'sixty',
  70: 'seventy',
  80: 'eighty',
  90: 'ninety',
  100: 'one hundred',
};

const NUMBER_NAME_VALUES = Object.keys(NUMBER_NAMES).map(Number);

/** Numbers a child should be reading and writing words for in each class. */
function numberNamePool(grade: Grade): number[] {
  return grade === 1
    ? NUMBER_NAME_VALUES.filter((value) => value <= 20 || value % 10 === 0)
    : NUMBER_NAME_VALUES;
}

function beforeAfter(grade: Grade): Question {
  const ceiling = grade === 1 ? 20 : grade === 2 ? 99 : grade === 3 ? 999 : 9999;
  const middle = rand(2, ceiling);
  const after = Math.random() < 0.5;
  const answer = after ? middle + 1 : middle - 1;
  return {
    display: after ? `${middle} \u2192 ?` : `? \u2190 ${middle}`,
    prompt: after
      ? `Which number comes just after ${middle}?`
      : `Which number comes just before ${middle}?`,
    answer: String(answer),
    choices: numericChoices(answer, 2),
  };
}

function zeroConcept(grade: Grade): Question {
  const kind = rand(1, 3);

  if (kind === 1) {
    const item = pickOne(COUNTING_ITEMS);
    const count = rand(3, grade === 1 ? 6 : 9);
    const name = pickOne(NAMES);
    return {
      display: `${Array.from({ length: count }, () => item.emoji).join(' ')} \u2192 \ud83c\udf7d\ufe0f`,
      prompt: `${name} took away all the ${item.name}. How many are left?`,
      answer: '0',
      choices: choiceSet('0', [String(count), '1', '2']),
    };
  }

  if (kind === 2) {
    const a = rand(1, 9);
    return numberQuestion(`${a} + 0 = ?`, 'Add the numbers', a, 2);
  }

  const a = rand(2, 9);
  return numberQuestion(`${a} \u2212 ${a} = ?`, 'Take them all away. What is left?', 0);
}

function numberNames(grade: Grade): Question {
  const pool = numberNamePool(grade);
  const value = pickOne(pool);
  const name = NUMBER_NAMES[value];

  if (Math.random() < 0.5) {
    const wrong = shuffleList(pool.filter((option) => option !== value))
      .slice(0, 3)
      .map((option) => NUMBER_NAMES[option]);
    return {
      display: String(value),
      prompt: 'Which number name is this?',
      answer: name,
      choices: choiceSet(name, wrong),
    };
  }

  const wrongNumbers = shuffleList(pool.filter((option) => option !== value))
    .slice(0, 3)
    .map(String);
  return {
    display: name,
    prompt: 'Which number is this?',
    answer: String(value),
    choices: choiceSet(String(value), wrongNumbers),
  };
}

function placeValue(grade: Grade): Question {
  const kind = rand(1, 3);

  if (kind === 1) {
    const tens = rand(1, grade === 1 ? 5 : 9);
    const ones = rand(0, 9);
    const total = tens * 10 + ones;
    return {
      display: `${tens} tens + ${ones} ones`,
      prompt: 'Count the tens and ones',
      answer: String(total),
      choices: numericChoices(total, 5),
      blocks: { tens, ones },
    };
  }

  if (kind === 2) {
    // No regrouping: Class 1 adds tens to tens and ones to ones.
    const tensTop = rand(1, 4);
    const tensBottom = rand(1, 4);
    const onesTop = rand(1, 4);
    const onesBottom = rand(1, 4);
    const first = tensTop * 10 + onesTop;
    const second = tensBottom * 10 + onesBottom;
    const total = first + second;
    return {
      display: `${first} + ${second} = ?`,
      prompt: 'Add the tens and ones',
      answer: String(total),
      choices: numericChoices(total, 5),
      columns: {
        operator: '+',
        tensTop: String(tensTop),
        onesTop: String(onesTop),
        tensBottom: String(tensBottom),
        onesBottom: String(onesBottom),
      },
    };
  }

  const tensBottom = rand(1, 3);
  const onesBottom = rand(1, 4);
  const tensTop = rand(tensBottom + 1, 8);
  const onesTop = rand(onesBottom, 9);
  const first = tensTop * 10 + onesTop;
  const second = tensBottom * 10 + onesBottom;
  return {
    display: `${first} \u2212 ${second} = ?`,
    prompt: 'Subtract the tens and ones',
    answer: String(first - second),
    choices: numericChoices(first - second, 5),
    columns: {
      operator: '\u2212',
      tensTop: String(tensTop),
      onesTop: String(onesTop),
      tensBottom: String(tensBottom),
      onesBottom: String(onesBottom),
    },
  };
}

function ordering(grade: Grade): Question {
  const count = grade === 1 ? 3 : 4;
  const ceiling = grade === 1 ? 20 : grade === 2 ? 99 : grade === 3 ? 999 : 9999;
  const picked = new Set<number>();
  while (picked.size < count) picked.add(rand(1, ceiling));
  const numbers = [...picked];
  const ascending = Math.random() < 0.5;
  const sorted = [...numbers].sort((a, b) => (ascending ? a - b : b - a));
  const answer = sorted.join(', ');

  const wrong = new Set<string>();
  const reversed = [...sorted].reverse().join(', ');
  if (reversed !== answer) wrong.add(reversed);
  for (let i = 0; i < sorted.length - 1 && wrong.size < 3; i++) {
    const swapped = [...sorted];
    [swapped[i], swapped[i + 1]] = [swapped[i + 1], swapped[i]];
    const text = swapped.join(', ');
    if (text !== answer) wrong.add(text);
  }
  let guard = 0;
  while (wrong.size < 3 && guard++ < 40) {
    const text = shuffleList(sorted).join(', ');
    if (text !== answer) wrong.add(text);
  }

  return {
    display: numbers.join(', '),
    prompt: ascending ? 'Arrange from smallest to biggest' : 'Arrange from biggest to smallest',
    answer,
    choices: choiceSet(answer, [...wrong]),
  };
}

function whoSolved(grade: Grade): Question {
  const tensTop = rand(2, grade === 1 ? 8 : 9);
  const onesTop = rand(3, 9);
  const tensBottom = rand(1, tensTop - 1);
  const onesBottom = rand(0, onesTop);
  const first = tensTop * 10 + onesTop;
  const second = tensBottom * 10 + onesBottom;
  const answer = first - second;

  const wrongResults = [answer + 10, answer - 10, answer + 1, answer - 1].filter(
    (value) => value > 0 && value !== answer,
  );
  const wrongResult = pickOne(wrongResults);
  const names = shuffleList(NAMES).slice(0, 2);
  const work = `${first} \u2212 ${second}`;
  const solutions = shuffleList([
    { name: names[0], work, result: String(answer) },
    { name: names[1], work, result: String(wrongResult) },
  ]);
  const correct = solutions.find((solution) => solution.result === String(answer))!.name;

  return {
    display: `${work} = ?`,
    prompt: 'Who got the correct difference?',
    answer: correct,
    choices: choiceSet(correct, solutions.map((solution) => solution.name)),
    solutions,
  };
}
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
    case 'before-after':
      return beforeAfter(grade);
    case 'zero':
      return zeroConcept(grade);
    case 'number-names':
      return numberNames(grade);
    case 'place-value':
      return placeValue(grade);
    case 'ordering':
      return ordering(grade);
    case 'who-solved':
      return whoSolved(grade);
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
