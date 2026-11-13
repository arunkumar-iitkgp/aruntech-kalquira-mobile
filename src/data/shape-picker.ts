import type { Grade } from '@/theme';
import { pickOne, shuffleList } from '@/lib/random';
import { SHAPES, type ShapeKind } from '@/data/shapes';

export type ShapePickerQuestion = {
  ask: 'sides' | 'corners';
  answer: number;
  options: ShapeKind[];
  prompt: string;
};

const GRADE_ONE: ShapeKind[] = ['square', 'rectangle', 'triangle', 'circle'];
const LOWER: ShapeKind[] = ['square', 'rectangle', 'triangle', 'circle', 'oval', 'diamond'];
const ALL: ShapeKind[] = [...LOWER, 'pentagon', 'hexagon'];

function poolFor(grade: Grade): ShapeKind[] {
  if (grade === 1) return GRADE_ONE;
  if (grade <= 3) return LOWER;
  return ALL;
}

function buildOne(grade: Grade, ask: 'sides' | 'corners'): ShapePickerQuestion | null {
  const pool = poolFor(grade);
  // Skip shapes with zero sides/corners so every question has a countable answer.
  const candidates = pool.filter((kind) => SHAPES[kind][ask] > 0);
  if (candidates.length === 0) return null;

  const target = pickOne(candidates);
  const answer = SHAPES[target][ask];
  // Distractors must not share the answer's count, so exactly one option is right.
  const wrong = shuffleList(pool.filter((kind) => kind !== target && SHAPES[kind][ask] !== answer));
  const options = shuffleList([target, ...wrong.slice(0, 3)]);

  return {
    ask,
    answer,
    options,
    prompt: `Which shape has ${answer} ${ask}?`,
  };
}

export function buildShapePickerQuestions(grade: Grade, count = 10): ShapePickerQuestion[] {
  const questions: ShapePickerQuestion[] = [];
  const seen = new Set<string>();
  let guard = 0;

  while (questions.length < count && guard++ < count * 40) {
    const ask: 'sides' | 'corners' = questions.length % 2 === 0 ? 'sides' : 'corners';
    const question = buildOne(grade, ask);
    if (!question) break;
    const key = `${question.ask}|${question.options.join(',')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    questions.push(question);
  }

  while (questions.length < count) {
    const ask: 'sides' | 'corners' = questions.length % 2 === 0 ? 'sides' : 'corners';
    const question = buildOne(grade, ask);
    if (!question) break;
    questions.push(question);
  }

  return questions;
}
