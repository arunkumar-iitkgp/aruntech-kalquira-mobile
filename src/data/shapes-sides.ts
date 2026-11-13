import type { Grade } from '@/theme';
import { pickOne, shuffleList } from '@/lib/random';
import { SHAPES, type ShapeKind } from '@/data/shapes';

export type { ShapeKind };

/** A single question in the "Sides & Corners" game. */
export type SidesQuestion = {
  left: ShapeKind;
  right: ShapeKind | null;
  ask: 'sides' | 'corners';
  answer: number;
  choices: string[];
  prompt: string;
};

const SIMPLE: ShapeKind[] = ['square', 'rectangle', 'triangle', 'circle', 'oval', 'diamond'];
const EXTENDED: ShapeKind[] = [...SIMPLE, 'pentagon', 'hexagon', 'octagon'];

function numericChoices(answer: number): string[] {
  const set = new Set<number>([answer]);
  let next = 0;
  let guard = 0;
  while (set.size < 4 && guard++ < 60) {
    const delta = Math.floor(Math.random() * 3) + 1;
    const candidate = Math.random() < 0.5 ? answer - delta : answer + delta;
    if (candidate >= 0) set.add(candidate);
    else if (next <= 10) set.add(next++);
  }
  while (set.size < 4) set.add(next++);
  return shuffleList([...set]).map(String);
}

function makeSingle(grade: Grade, ask: 'sides' | 'corners'): SidesQuestion {
  const pool =
    grade === 1
      ? (['square', 'triangle', 'circle'] as ShapeKind[])
      : grade >= 3
        ? EXTENDED
        : SIMPLE;
  const kind = pickOne(pool);
  const shape = SHAPES[kind];
  return {
    left: kind,
    right: null,
    ask,
    answer: shape[ask],
    choices: numericChoices(shape[ask]),
    prompt: `How many ${ask} does a ${shape.name} have?`,
  };
}

function makePair(grade: Grade, ask: 'sides' | 'corners'): SidesQuestion {
  const pool = grade >= 3 ? EXTENDED : SIMPLE;
  const [left, right] = shuffleList(pool).slice(0, 2);
  const answer = SHAPES[left][ask] + SHAPES[right][ask];
  return {
    left,
    right,
    ask,
    answer,
    choices: numericChoices(answer),
    prompt: `Add the ${ask} of both shapes. How many ${ask} in all?`,
  };
}

/**
 * Builds a worksheet-style round: count the sides and corners of the given
 * shapes (one shape, or a pair like square + triangle).
 */
export function buildSidesQuestions(grade: Grade, count = 10): SidesQuestion[] {
  const questions: SidesQuestion[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < count * 8 && questions.length < count; i++) {
    const ask: 'sides' | 'corners' = questions.length % 2 === 0 ? 'sides' : 'corners';
    const usePair = grade >= 2 && (grade >= 3 || questions.length % 2 === 1);
    const question = usePair ? makePair(grade, ask) : makeSingle(grade, ask);
    const key = `${question.left}|${question.right}|${ask}`;
    if (seen.has(key)) continue;
    seen.add(key);
    questions.push(question);
  }

  while (questions.length < count) {
    questions.push(makePair(grade, questions.length % 2 === 0 ? 'sides' : 'corners'));
  }

  return questions;
}
