/**
 * Pure data and helpers for the Nursery drag-and-drop matching game.
 *
 * Numbers 1–20 and both uppercase (A–Z) and lowercase (a–z) alphabets are
 * supported. Only 1–3, A–C and a–c are free; the rest need Nursery access. All
 * state stays on the device; these helpers carry no PII and make no network
 * calls.
 */

export type NurseryMatchMode = 'numbers' | 'uppercase' | 'lowercase';

export const NURSERY_MATCH_MODES: { id: NurseryMatchMode; label: string; emoji: string }[] = [
  { id: 'numbers', label: 'Numbers', emoji: '🔢' },
  { id: 'uppercase', label: 'Big letters', emoji: '🅰️' },
  { id: 'lowercase', label: 'Small letters', emoji: '🔡' },
];

export const NURSERY_NUMBERS: string[] = Array.from({ length: 20 }, (_, index) =>
  String(index + 1),
);

/** Lowercase English spellings for numbers 1–20 (index 0 is "zero"). */
export const NURSERY_NUMBER_WORDS: string[] = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
  'twenty',
];

export function nurseryNumberWord(value: string | number): string {
  const index = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(index) || index < 0 || index > 20) return String(value);
  return NURSERY_NUMBER_WORDS[index] ?? String(value);
}

export const NURSERY_UPPERCASE: string[] = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export const NURSERY_LOWERCASE: string[] = 'abcdefghijklmnopqrstuvwxyz'.split('');

/**
 * The tiles every child can play without a plan: numbers 1–3, capital A–C and
 * small a–c. Everything else is part of Nursery Trace & Write, the Family Pass
 * or Lifetime, and opens the unlock flow.
 */
export const FREE_NURSERY_TARGETS: string[] = ['1', '2', '3', 'A', 'B', 'C', 'a', 'b', 'c'];

export const isFreeNurseryTarget = (value: string): boolean =>
  FREE_NURSERY_TARGETS.includes(value);

export function getNurseryTargets(mode: NurseryMatchMode): string[] {
  if (mode === 'numbers') return [...NURSERY_NUMBERS];
  if (mode === 'uppercase') return [...NURSERY_UPPERCASE];
  return [...NURSERY_LOWERCASE];
}

/** The targets a child can actually play: all of them once Nursery is unlocked. */
export function getPlayableNurseryTargets(mode: NurseryMatchMode, unlocked: boolean): string[] {
  const targets = getNurseryTargets(mode);
  return unlocked ? targets : targets.filter(isFreeNurseryTarget);
}

export function isNurseryMatch(tile: string, target: string): boolean {
  return tile === target;
}

export type TargetLayout = {
  value: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type Point = { x: number; y: number };

export function centerOf(layout: TargetLayout): Point {
  return {
    x: layout.x + layout.width / 2,
    y: layout.y + layout.height / 2,
  };
}

/**
 * Returns the value of the nearest target slot within `threshold` pixels of
 * `point`, or null when nothing is close enough.
 */
export function findNearestTarget(
  point: Point,
  layouts: readonly TargetLayout[],
  threshold: number,
): string | null {
  let bestValue: string | null = null;
  let bestDistance = Infinity;

  for (const layout of layouts) {
    const center = centerOf(layout);
    const distance = Math.hypot(point.x - center.x, point.y - center.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestValue = layout.value;
    }
  }

  if (bestValue !== null && bestDistance <= threshold) return bestValue;
  return null;
}