import {
  COMPARE_PAIRS,
  buildCompareQuestions,
  compareItemCaption,
  evaluateCompare,
  itemTotal,
  unitValueOf,
  type CompareItem,
} from '@/data/compareScale';

const books = (count: number): CompareItem => ({
  label: 'book',
  plural: 'books',
  count,
  size: 'small',
  glyph: 'book',
});

const bungalow: CompareItem = { label: 'bungalow', count: 1, size: 'big', glyph: 'bungalow' };
const flat: CompareItem = { label: 'flat', count: 1, size: 'small', glyph: 'flat' };
const jug: CompareItem = { label: 'jug', count: 1, size: 'big', glyph: 'jug', unitValue: 3 };
const cup: CompareItem = { label: 'cup', count: 1, size: 'small', glyph: 'cup' };
const cups = (count: number): CompareItem => ({
  label: 'cup',
  plural: 'cups',
  count,
  size: 'small',
  glyph: 'cup',
});

describe('compare totals', () => {
  it('uses count * unitValue, with size defaults', () => {
    expect(unitValueOf(books(5))).toBe(1);
    expect(unitValueOf(bungalow)).toBe(2);
    expect(itemTotal(books(5))).toBe(5);
    expect(itemTotal(bungalow)).toBe(2);
    expect(itemTotal({ ...books(2), unitValue: 3 })).toBe(6);
  });

  it('uses a zero total for a pan with no items', () => {
    expect(itemTotal(books(0))).toBe(0);
  });
});

describe('evaluateCompare', () => {
  it('marks Side A as Big / Greater when A > B (5 books vs 2 books)', () => {
    expect(evaluateCompare(books(5), books(2))).toEqual({
      leftTotal: 5,
      rightTotal: 2,
      answer: 'Big',
      heavier: 'left',
    });
  });

  it('marks Side A as Small / Less when A < B (2 books vs 5 books)', () => {
    expect(evaluateCompare(books(2), books(5))).toEqual({
      leftTotal: 2,
      rightTotal: 5,
      answer: 'Small',
      heavier: 'right',
    });
  });

  it('marks Equal and level only when totals match (5 books vs 5 books)', () => {
    expect(evaluateCompare(books(5), books(5))).toEqual({
      leftTotal: 5,
      rightTotal: 5,
      answer: 'Equal',
      heavier: 'even',
    });
  });

  it('compares size through the same totals', () => {
    expect(evaluateCompare(bungalow, flat)).toMatchObject({
      answer: 'Big',
      heavier: 'left',
    });
    expect(evaluateCompare(flat, bungalow)).toMatchObject({
      answer: 'Small',
      heavier: 'right',
    });
  });

  it('marks equal size pairs as Equal', () => {
    const ball: CompareItem = { label: 'ball', count: 1, size: 'big', glyph: 'ball' };
    expect(evaluateCompare(ball, { ...ball })).toMatchObject({
      answer: 'Equal',
      heavier: 'even',
    });
  });

  it('swaps the answer when the sides are swapped', () => {
    const forward = evaluateCompare(books(6), books(3));
    const reverse = evaluateCompare(books(3), books(6));
    expect(forward.answer).toBe('Big');
    expect(reverse.answer).toBe('Small');
    expect(forward.heavier).toBe('left');
    expect(reverse.heavier).toBe('right');
  });

  it('handles 6 cups vs 2 cups as Big, 2 vs 6 as Small, 4 vs 4 as Equal', () => {
    expect(evaluateCompare(cups(6), cups(2))).toMatchObject({
      answer: 'Big',
      heavier: 'left',
      leftTotal: 6,
      rightTotal: 2,
    });
    expect(evaluateCompare(cups(2), cups(6))).toMatchObject({ answer: 'Small', heavier: 'right' });
    expect(evaluateCompare(cups(4), cups(4))).toMatchObject({ answer: 'Equal', heavier: 'even' });
  });

  it('handles a jug vs a small cup by capacity, and a jug vs a jug as Equal', () => {
    expect(unitValueOf(jug)).toBe(3);
    expect(evaluateCompare(jug, cup)).toMatchObject({
      answer: 'Big',
      heavier: 'left',
      leftTotal: 3,
      rightTotal: 1,
    });
    expect(evaluateCompare(cup, jug)).toMatchObject({ answer: 'Small', heavier: 'right' });
    expect(evaluateCompare(jug, { ...jug })).toMatchObject({
      answer: 'Equal',
      heavier: 'even',
    });
  });
});

describe('stored pairs follow the engine', () => {
  it('never hardcode an answer that differs from the totals', () => {
    for (const pair of COMPARE_PAIRS) {
      const verdict = evaluateCompare(pair.left, pair.right);
      expect({ id: pair.id, ...verdict }).toEqual({
        id: pair.id,
        leftTotal: pair.leftTotal,
        rightTotal: pair.rightTotal,
        answer: pair.answer,
        heavier: pair.heavier,
      });
    }
  });

  it('builds the 5 books vs 2 books explanation', () => {
    const pair = COMPARE_PAIRS.find((item) => item.id === 'c2-books-5v2');
    expect(pair).toBeDefined();
    expect(pair?.answer).toBe('Big');
    expect(pair?.heavier).toBe('left');
    expect(pair?.explanation).toBe('5 books are more than 2 books, so Side A is bigger.');
  });

  it('keeps Class 1 counts between 1 and 6', () => {
    for (const pair of COMPARE_PAIRS.filter((item) => item.grade === 1)) {
      expect(pair.left.count).toBeGreaterThanOrEqual(1);
      expect(pair.left.count).toBeLessThanOrEqual(6);
      expect(pair.right.count).toBeGreaterThanOrEqual(1);
      expect(pair.right.count).toBeLessThanOrEqual(6);
    }
  });

  it('gives Class 2 higher counts and Equal checks', () => {
    const grade2 = COMPARE_PAIRS.filter((item) => item.grade === 2);
    expect(Math.max(...grade2.map((pair) => pair.left.count))).toBeGreaterThan(6);
    expect(grade2.some((pair) => pair.answer === 'Equal')).toBe(true);
  });

  it('has no ambiguous non-equal rounds', () => {
    for (const pair of COMPARE_PAIRS) {
      const sameLabel = pair.left.label === pair.right.label;
      const sameCount = pair.left.count === pair.right.count;
      const sameSize = pair.left.size === pair.right.size;

      if (pair.answer === 'Equal') {
        // Equal only when both sides truly match.
        expect({ id: pair.id, sameLabel, sameCount, sameSize }).toEqual({
          id: pair.id,
          sameLabel: true,
          sameCount: true,
          sameSize: true,
        });
        continue;
      }

      if (pair.mode === 'count') {
        // Same item, different counts.
        expect({ id: pair.id, sameLabel, sameCount }).toEqual({
          id: pair.id,
          sameLabel: true,
          sameCount: false,
        });
      } else {
        // Two different objects with a clear size or capacity gap.
        expect({ id: pair.id, sameLabel, sameSize }).toEqual({
          id: pair.id,
          sameLabel: false,
          sameSize: false,
        });
      }
    }
  });

  it('includes both clear comparison modes in each class', () => {
    for (const grade of [1, 2] as const) {
      const pairs = COMPARE_PAIRS.filter((item) => item.grade === grade);
      expect(pairs.some((pair) => pair.mode === 'count' && pair.answer !== 'Equal')).toBe(true);
      expect(pairs.some((pair) => pair.mode === 'size')).toBe(true);
    }
  });

  it('covers 6 cups vs 2 cups and 5 cups vs 2 cups', () => {
    const sixTwo = COMPARE_PAIRS.find((pair) => pair.id === 'c1-cups-6v2');
    expect(sixTwo).toMatchObject({ mode: 'count', answer: 'Big', heavier: 'left' });
    expect(sixTwo?.explanation).toBe('6 cups are more than 2 cups, so Side A is bigger.');

    const fiveTwo = COMPARE_PAIRS.find((pair) => pair.id === 'c2-cups-5v2');
    expect(fiveTwo).toMatchObject({ mode: 'count', answer: 'Big', heavier: 'left' });
    expect(fiveTwo?.explanation).toBe('5 cups are more than 2 cups, so Side A is bigger.');
  });

  it('covers jug vs small cup in both directions', () => {
    const jugVsCup = COMPARE_PAIRS.find((pair) => pair.id === 'c1-jug-cup');
    expect(jugVsCup).toMatchObject({ mode: 'size', answer: 'Big', heavier: 'left' });
    expect(jugVsCup?.explanation).toBe('The jug is big. The cup is small. So Side A is bigger.');

    const cupVsJug = COMPARE_PAIRS.find((pair) => pair.id === 'c1-cup-jug');
    expect(cupVsJug).toMatchObject({ mode: 'size', answer: 'Small', heavier: 'right' });
  });

  it('writes readable captions for single, multiple and empty pans', () => {
    expect(compareItemCaption(books(1))).toBe('book');
    expect(compareItemCaption(books(5))).toBe('5 books');
    expect(compareItemCaption(books(0))).toBe('no books');
  });
});

describe('buildCompareQuestions', () => {
  it('builds a full set with matching answers for grades 1 and 2', () => {
    for (const grade of [1, 2] as const) {
      const questions = buildCompareQuestions(grade, 10);
      expect(questions).toHaveLength(10);

      for (const question of questions) {
        if (question.kind === 'tap') {
          expect(question.pair.heavier).not.toBe('even');
          expect(question.answer).toBe(question.pair.heavier);
        } else {
          expect(question.choices).toHaveLength(3);
          expect(question.choices).toContain(question.answer);
          expect(question.answer).toBe(question.pair.answer);
        }
      }
    }
  });
});
