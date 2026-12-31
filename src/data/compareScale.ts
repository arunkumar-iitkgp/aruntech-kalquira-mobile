import { rand, shuffleList } from '@/lib/random';
import type { Grade } from '@/theme';

/** Relative size of an item as the child sees it on its pan. */
export type CompareSize = 'big' | 'small';

/** Correct word for how Side A compares with Side B. */
export type CompareAnswer = 'Big' | 'Small' | 'Equal';

/** Side of the scale. */
export type CompareSideKey = 'left' | 'right';
export type CompareHeavier = CompareSideKey | 'even';

/**
 * How a round compares the two sides:
 * - 'count': the same item with different counts on each side.
 * - 'size': two different objects with clearly different sizes or capacities.
 * Equal rounds use matching counts of the same item (or the same single item).
 */
export type CompareMode = 'count' | 'size';

/** Clean vector glyph drawn on the pan; no image files or remote URLs. */
export type CompareGlyphKind =
  | 'bungalow'
  | 'flat'
  | 'tree'
  | 'ball'
  | 'box'
  | 'cup'
  | 'jug'
  | 'bottle'
  | 'fruit'
  | 'car'
  | 'kite'
  | 'book'
  | 'bucket';

export type CompareItem = {
  /** Singular English name, e.g. "bungalow", "mango". */
  label: string;
  /** Plural caption used when count is more than one. */
  plural?: string;
  /** How many objects sit on this side. */
  count: number;
  size: CompareSize;
  glyph: CompareGlyphKind;
  /**
   * Weight or capacity of one object. Defaults from size: a big object is 2,
   * a small object is 1. Totals are always count * unitValue.
   */
  unitValue?: number;
};

export type CompareVerdict = {
  leftTotal: number;
  rightTotal: number;
  /** Relation of Side A (left) to Side B (right). */
  answer: CompareAnswer;
  /** Which pan tilts down after the answer. */
  heavier: CompareHeavier;
};

export type ComparePair = {
  id: string;
  grade: 1 | 2;
  mode: CompareMode;
  left: CompareItem;
  right: CompareItem;
  /** Computed totals: count * unitValue for each side. */
  leftTotal: number;
  rightTotal: number;
  /** Which side holds the bigger load. 'even' when both sides balance. */
  heavier: CompareHeavier;
  /** Question for the Big / Small / Equal choice. Side A is the left side. */
  prompt: string;
  /** Correct relation of Side A (left) to Side B (right). Computed, not stored. */
  answer: CompareAnswer;
  /** Short kid-friendly explanation shown after the answer. */
  explanation: string;
};

/* ------------------------------ Compare engine ---------------------------- */

/** Weight or capacity of one object on a pan. */
export function unitValueOf(item: CompareItem): number {
  if (typeof item.unitValue === 'number') return item.unitValue;
  return item.size === 'big' ? 2 : 1;
}

/** Total load of a side: count * unitValue. */
export function itemTotal(item: CompareItem): number {
  return Math.max(0, item.count) * unitValueOf(item);
}

/**
 * Compare Side A (left) with Side B (right) from their totals. This is the
 * only place that decides Big / Small / Equal, so answers are never tied to
 * a side position.
 */
export function evaluateCompare(left: CompareItem, right: CompareItem): CompareVerdict {
  const leftTotal = itemTotal(left);
  const rightTotal = itemTotal(right);

  if (leftTotal > rightTotal) {
    return { leftTotal, rightTotal, answer: 'Big', heavier: 'left' };
  }
  if (leftTotal < rightTotal) {
    return { leftTotal, rightTotal, answer: 'Small', heavier: 'right' };
  }
  return { leftTotal, rightTotal, answer: 'Equal', heavier: 'even' };
}

/** Plural word for an item, e.g. "book" -> "books", "mango" -> "mangoes". */
export function pluralOf(item: CompareItem): string {
  return item.plural ?? `${item.label}s`;
}

/** Caption under a pan, e.g. "5 books" or "a bungalow". */
export function compareItemCaption(item: CompareItem): string {
  if (item.count > 1) return `${item.count} ${pluralOf(item)}`;
  if (item.count === 0) return `no ${pluralOf(item)}`;
  return item.label;
}

function beWord(count: number): string {
  return count === 1 ? 'is' : 'are';
}

function buildPrompt(left: CompareItem, right: CompareItem): string {
  const bothSingle = left.count === 1 && right.count === 1;
  const sameKind = left.label === right.label;

  if (bothSingle && sameKind) {
    return `Compare the two ${pluralOf(left)}. Side A is ___.`;
  }
  if (bothSingle) {
    return `Side A has a ${left.label}. Side B has a ${right.label}. Side A is ___.`;
  }
  if (sameKind) {
    return `Count the ${pluralOf(left)}. Side A is ___.`;
  }
  return 'Compare both sides of the scale. Side A is ___.';
}

function buildExplanation(
  left: CompareItem,
  right: CompareItem,
  verdict: CompareVerdict,
): string {
  const { answer } = verdict;
  const leftPhrase = `${left.count} ${pluralOf(left)}`;
  const rightPhrase = `${right.count} ${pluralOf(right)}`;

  if (left.count !== right.count) {
    const sameUnit = unitValueOf(left) === unitValueOf(right);

    if (answer === 'Equal') {
      return `Side A has ${leftPhrase} and Side B has ${rightPhrase}. Both sides weigh the same, so they are equal.`;
    }

    const moreSide = answer === 'Big' ? 'Side A' : 'Side B';
    const bigPhrase = answer === 'Big' ? leftPhrase : rightPhrase;
    const smallPhrase = answer === 'Big' ? rightPhrase : leftPhrase;
    const bigCount = answer === 'Big' ? left.count : right.count;

    if (sameUnit) {
      return `${bigPhrase} ${beWord(bigCount)} more than ${smallPhrase}, so ${moreSide} is bigger.`;
    }

    const bigTotal = answer === 'Big' ? verdict.leftTotal : verdict.rightTotal;
    const smallTotal = answer === 'Big' ? verdict.rightTotal : verdict.leftTotal;
    return `${moreSide} weighs ${bigTotal}. The other side weighs ${smallTotal}. ${bigTotal} is more than ${smallTotal}, so ${moreSide} is bigger.`;
  }

  if (answer === 'Equal') {
    if (left.count === 1 && left.label === right.label) {
      return `Both ${pluralOf(left)} are ${left.size} and the same size. So they are equal.`;
    }
    if (left.count === 1) {
      return `Both the ${left.label} and the ${right.label} are ${left.size}. They are equal in size.`;
    }
    return `Both sides have ${leftPhrase}, and they are the same size. So they are equal.`;
  }

  const moreSide = answer === 'Big' ? 'Side A' : 'Side B';
  if (left.count === 1 && left.label === right.label) {
    return `The ${left.label} on Side A is ${left.size}. The ${left.label} on Side B is ${right.size}. So ${moreSide} is bigger.`;
  }
  if (left.count === 1) {
    const bigItem = answer === 'Big' ? left : right;
    const smallItem = answer === 'Big' ? right : left;
    return `The ${bigItem.label} is big. The ${smallItem.label} is small. So ${moreSide} is bigger.`;
  }
  return `Side A has ${leftPhrase} and Side B has ${rightPhrase}. ${moreSide} is bigger.`;
}

type CompareScenario = {
  id: string;
  grade: 1 | 2;
  mode: CompareMode;
  a: CompareItem;
  b: CompareItem;
};

/** Builds a full pair from a scenario, with all answers derived from totals. */
function buildPair(scenario: CompareScenario, swap = false): ComparePair {
  const left = swap ? scenario.b : scenario.a;
  const right = swap ? scenario.a : scenario.b;
  const verdict = evaluateCompare(left, right);

  return {
    id: `${scenario.id}${swap ? '-swapped' : ''}`,
    grade: scenario.grade,
    mode: scenario.mode,
    left,
    right,
    leftTotal: verdict.leftTotal,
    rightTotal: verdict.rightTotal,
    heavier: verdict.heavier,
    prompt: buildPrompt(left, right),
    answer: verdict.answer,
    explanation: buildExplanation(left, right, verdict),
  };
}

const big = (
  label: string,
  glyph: CompareGlyphKind,
  plural?: string,
  unitValue?: number,
): CompareItem => ({
  label,
  plural,
  count: 1,
  size: 'big',
  glyph,
  unitValue,
});

const small = (
  label: string,
  glyph: CompareGlyphKind,
  plural?: string,
  unitValue?: number,
): CompareItem => ({
  label,
  plural,
  count: 1,
  size: 'small',
  glyph,
  unitValue,
});

const group = (
  label: string,
  plural: string,
  count: number,
  glyph: CompareGlyphKind,
  size: CompareSize = 'small',
  unitValue?: number,
): CompareItem => ({
  label,
  plural,
  count,
  size,
  glyph,
  unitValue,
});

/** A big jug holds more, so its capacity value is 3. */
const JUG_CAPACITY = 3;

/**
 * Scenario pool. No answer, heavier side, or total is stored here: the engine
 * computes all of them from count * unitValue.
 *
 * Two clear modes:
 * - Count rounds use the same item with different counts (e.g., 6 cups vs 2 cups).
 * - Size rounds use two different objects with a clear big/small or capacity gap
 *   (e.g., a jug vs a small cup, or a large bungalow vs a small flat).
 * Equal rounds use matching counts of the same item, or the same single item.
 */
const SCENARIOS: CompareScenario[] = [
  /* ------------------------------- Class 1 ------------------------------ */
  /* Size and capacity: different objects */
  {
    id: 'c1-bungalow-flat',
    grade: 1,
    mode: 'size',
    a: big('bungalow', 'bungalow'),
    b: small('flat', 'flat'),
  },
  {
    id: 'c1-flat-bungalow',
    grade: 1,
    mode: 'size',
    a: small('flat', 'flat'),
    b: big('bungalow', 'bungalow'),
  },
  {
    id: 'c1-jug-cup',
    grade: 1,
    mode: 'size',
    a: big('jug', 'jug', undefined, JUG_CAPACITY),
    b: small('cup', 'cup'),
  },
  {
    id: 'c1-cup-jug',
    grade: 1,
    mode: 'size',
    a: small('cup', 'cup'),
    b: big('jug', 'jug', undefined, JUG_CAPACITY),
  },
  {
    id: 'c1-bucket-cup',
    grade: 1,
    mode: 'size',
    a: big('bucket', 'bucket'),
    b: small('cup', 'cup'),
  },
  {
    id: 'c1-bottle-cup',
    grade: 1,
    mode: 'size',
    a: big('bottle', 'bottle'),
    b: small('cup', 'cup'),
  },
  {
    id: 'c1-jug-bottle',
    grade: 1,
    mode: 'size',
    a: big('jug', 'jug', undefined, JUG_CAPACITY),
    b: small('bottle', 'bottle'),
  },
  {
    id: 'c1-car-kite',
    grade: 1,
    mode: 'size',
    a: big('car', 'car'),
    b: small('kite', 'kite'),
  },
  {
    id: 'c1-box-ball',
    grade: 1,
    mode: 'size',
    a: big('box', 'box', 'boxes'),
    b: small('ball', 'ball'),
  },
  {
    id: 'c1-kite-car',
    grade: 1,
    mode: 'size',
    a: small('kite', 'kite'),
    b: big('car', 'car'),
  },
  /* Counts: same item, different counts (1 to 6) */
  {
    id: 'c1-cups-6v2',
    grade: 1,
    mode: 'count',
    a: group('cup', 'cups', 6, 'cup'),
    b: group('cup', 'cups', 2, 'cup'),
  },
  {
    id: 'c1-cups-2v6',
    grade: 1,
    mode: 'count',
    a: group('cup', 'cups', 2, 'cup'),
    b: group('cup', 'cups', 6, 'cup'),
  },
  {
    id: 'c1-books-4v2',
    grade: 1,
    mode: 'count',
    a: group('book', 'books', 4, 'book'),
    b: group('book', 'books', 2, 'book'),
  },
  {
    id: 'c1-books-1v4',
    grade: 1,
    mode: 'count',
    a: group('book', 'books', 1, 'book'),
    b: group('book', 'books', 4, 'book'),
  },
  {
    id: 'c1-balls-5v3',
    grade: 1,
    mode: 'count',
    a: group('ball', 'balls', 5, 'ball'),
    b: group('ball', 'balls', 3, 'ball'),
  },
  {
    id: 'c1-apples-2v5',
    grade: 1,
    mode: 'count',
    a: group('apple', 'apples', 2, 'fruit'),
    b: group('apple', 'apples', 5, 'fruit'),
  },
  /* Equal: matching counts of the same item */
  {
    id: 'c1-balls-3v3',
    grade: 1,
    mode: 'count',
    a: group('ball', 'balls', 3, 'ball'),
    b: group('ball', 'balls', 3, 'ball'),
  },
  {
    id: 'c1-cups-4v4',
    grade: 1,
    mode: 'count',
    a: group('cup', 'cups', 4, 'cup'),
    b: group('cup', 'cups', 4, 'cup'),
  },

  /* ------------------------------- Class 2 ------------------------------ */
  /* Size and capacity: different objects */
  {
    id: 'c2-flat-bungalow',
    grade: 2,
    mode: 'size',
    a: small('flat', 'flat'),
    b: big('bungalow', 'bungalow'),
  },
  {
    id: 'c2-jug-cup',
    grade: 2,
    mode: 'size',
    a: big('jug', 'jug', undefined, JUG_CAPACITY),
    b: small('cup', 'cup'),
  },
  {
    id: 'c2-cup-jug',
    grade: 2,
    mode: 'size',
    a: small('cup', 'cup'),
    b: big('jug', 'jug', undefined, JUG_CAPACITY),
  },
  {
    id: 'c2-bottle-jug',
    grade: 2,
    mode: 'size',
    a: small('bottle', 'bottle'),
    b: big('jug', 'jug', undefined, JUG_CAPACITY),
  },
  {
    id: 'c2-bucket-bottle',
    grade: 2,
    mode: 'size',
    a: big('bucket', 'bucket'),
    b: small('bottle', 'bottle'),
  },
  {
    id: 'c2-car-box',
    grade: 2,
    mode: 'size',
    a: big('car', 'car'),
    b: small('box', 'box', 'boxes'),
  },
  {
    id: 'c2-box-car',
    grade: 2,
    mode: 'size',
    a: small('box', 'box', 'boxes'),
    b: big('car', 'car'),
  },
  {
    id: 'c2-jug-kite',
    grade: 2,
    mode: 'size',
    a: big('jug', 'jug', undefined, JUG_CAPACITY),
    b: small('kite', 'kite'),
  },
  /* Counts: same item, higher counts */
  {
    id: 'c2-cups-5v2',
    grade: 2,
    mode: 'count',
    a: group('cup', 'cups', 5, 'cup'),
    b: group('cup', 'cups', 2, 'cup'),
  },
  {
    id: 'c2-cups-2v5',
    grade: 2,
    mode: 'count',
    a: group('cup', 'cups', 2, 'cup'),
    b: group('cup', 'cups', 5, 'cup'),
  },
  {
    id: 'c2-books-5v2',
    grade: 2,
    mode: 'count',
    a: group('book', 'books', 5, 'book'),
    b: group('book', 'books', 2, 'book'),
  },
  {
    id: 'c2-books-2v5',
    grade: 2,
    mode: 'count',
    a: group('book', 'books', 2, 'book'),
    b: group('book', 'books', 5, 'book'),
  },
  {
    id: 'c2-books-6v8',
    grade: 2,
    mode: 'count',
    a: group('book', 'books', 6, 'book'),
    b: group('book', 'books', 8, 'book'),
  },
  {
    id: 'c2-mangoes-7v4',
    grade: 2,
    mode: 'count',
    a: group('mango', 'mangoes', 7, 'fruit'),
    b: group('mango', 'mangoes', 4, 'fruit'),
  },
  {
    id: 'c2-apples-8v5',
    grade: 2,
    mode: 'count',
    a: group('apple', 'apples', 8, 'fruit'),
    b: group('apple', 'apples', 5, 'fruit'),
  },
  {
    id: 'c2-kites-3v7',
    grade: 2,
    mode: 'count',
    a: group('kite', 'kites', 3, 'kite'),
    b: group('kite', 'kites', 7, 'kite'),
  },
  {
    id: 'c2-buckets-7v4',
    grade: 2,
    mode: 'count',
    a: group('bucket', 'buckets', 7, 'bucket'),
    b: group('bucket', 'buckets', 4, 'bucket'),
  },
  {
    id: 'c2-jugs-6v2',
    grade: 2,
    mode: 'count',
    a: group('jug', 'jugs', 6, 'jug', 'big', JUG_CAPACITY),
    b: group('jug', 'jugs', 2, 'jug', 'big', JUG_CAPACITY),
  },
  /* Equal: matching counts of the same item */
  {
    id: 'c2-books-5v5',
    grade: 2,
    mode: 'count',
    a: group('book', 'books', 5, 'book'),
    b: group('book', 'books', 5, 'book'),
  },
  {
    id: 'c2-apples-4v4',
    grade: 2,
    mode: 'count',
    a: group('apple', 'apples', 4, 'fruit'),
    b: group('apple', 'apples', 4, 'fruit'),
  },
  {
    id: 'c2-cups-6v6',
    grade: 2,
    mode: 'count',
    a: group('cup', 'cups', 6, 'cup'),
    b: group('cup', 'cups', 6, 'cup'),
  },
  {
    id: 'c2-jugs-4v4',
    grade: 2,
    mode: 'count',
    a: group('jug', 'jugs', 4, 'jug', 'big', JUG_CAPACITY),
    b: group('jug', 'jugs', 4, 'jug', 'big', JUG_CAPACITY),
  },
];

/** Full pair list, built with computed answers from the scenario pool. */
export const COMPARE_PAIRS: ComparePair[] = SCENARIOS.map((scenario) =>
  buildPair(scenario, false),
);

export const COMPARE_QUESTION_COUNT = 10;

const ANSWER_CHOICES: CompareAnswer[] = ['Big', 'Small', 'Equal'];

export type CompareChooseQuestion = {
  kind: 'choose';
  pair: ComparePair;
  prompt: string;
  choices: CompareAnswer[];
  answer: CompareAnswer;
  explanation: string;
};

export type CompareTapQuestion = {
  kind: 'tap';
  pair: ComparePair;
  prompt: string;
  /** Which pan the child must tap: the bigger (heavier) side. */
  answer: CompareSideKey;
  explanation: string;
};

export type CompareQuestion = CompareChooseQuestion | CompareTapQuestion;

function compareScenariosForGrade(grade: Grade): CompareScenario[] {
  return SCENARIOS.filter((scenario) => scenario.grade === grade);
}

export function comparePairsForGrade(grade: Grade): ComparePair[] {
  return COMPARE_PAIRS.filter((pair) => pair.grade === grade);
}

/**
 * Builds one fresh Compare set for Class 1 or 2. Each attempt shuffles the
 * scenario order and the choice order, and swaps sides at random for unequal
 * pairs (answers follow the totals). It mixes in "tap the bigger side"
 * matching questions; equal pairs use the Big / Small / Equal choice only.
 */
export function buildCompareQuestions(grade: Grade, count = COMPARE_QUESTION_COUNT): CompareQuestion[] {
  const pool = shuffleList(compareScenariosForGrade(grade));
  if (pool.length === 0) return [];
  const questions: CompareQuestion[] = [];

  for (let index = 0; index < count; index++) {
    const scenario = pool[index % pool.length];
    const verdict = evaluateCompare(scenario.a, scenario.b);
    const swap = verdict.heavier !== 'even' && rand(0, 1) === 1;
    const pair = buildPair(scenario, swap);

    if (pair.heavier !== 'even' && index % 3 === 1) {
      questions.push({
        kind: 'tap',
        pair,
        prompt: 'Tap the side that matches BIG.',
        answer: pair.heavier,
        explanation: pair.explanation,
      });
    } else {
      questions.push({
        kind: 'choose',
        pair,
        prompt: pair.prompt,
        choices: shuffleList(ANSWER_CHOICES),
        answer: pair.answer,
        explanation: pair.explanation,
      });
    }
  }

  return questions;
}
