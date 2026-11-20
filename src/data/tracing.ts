import {
  mapPath,
  parsePath,
  samplePath,
  serializePath,
  type TracePoint,
} from '@/lib/tracePath';
import { colors } from '@/theme';

/**
 * Handwriting practice data for children below Class 1.
 *
 * Every character is drawn in one shared 100 × 100 box, so the dotted guide,
 * the numbered start dots, the direction arrows and the stroke checker all use
 * the same coordinates. The top line is y = 14, the middle line y = 50 and the
 * baseline y = 86; a descender sits at y = 98.
 *
 * Strokes follow the order a child is taught in a nursery workbook: top to
 * bottom, left to right, then the crossbars.
 */
export type TraceGroupId = 'uppercase' | 'lowercase' | 'numbers';

export type TraceStroke = {
  /** The guide as SVG path data in the 100 × 100 box. */
  d: string;
  /** The guide resampled every ~2 units, used to check the finger stroke. */
  points: TracePoint[];
  start: TracePoint;
  end: TracePoint;
};

export type TraceItem = {
  /** Stable key for saved progress: "A", "a" or "12". */
  id: string;
  group: TraceGroupId;
  /** The character as a child sees it. */
  label: string;
  /** Spoken-style name, read out by screen readers. */
  caption: string;
  /** Picture word the character is taught with, e.g. "Apple" for A. */
  word: string;
  /** Picture that goes with the word, shown beside the model. */
  emoji: string;
  /** Sentence the app reads out loud when the character is chosen. */
  voice: string;
  /** Writing lines to print behind this character. */
  guideLines: number[];
  strokes: TraceStroke[];
};

const UPPERCASE: Record<string, string[]> = {
  A: ['M 50 14 L 30 86', 'M 50 14 L 70 86', 'M 38 58 L 62 58'],
  B: [
    'M 30 14 L 30 86',
    'M 30 14 L 52 14 Q 66 14 66 30 Q 66 46 52 46 L 30 46',
    'M 30 46 L 54 46 Q 70 46 70 66 Q 70 86 54 86 L 30 86',
  ],
  C: ['M 72 28 Q 64 14 48 14 Q 26 14 26 50 Q 26 86 48 86 Q 64 86 72 72'],
  D: [
    'M 30 14 L 30 86',
    'M 30 14 L 46 14 Q 72 14 72 50 Q 72 86 46 86 L 30 86',
  ],
  E: ['M 30 14 L 30 86', 'M 30 14 L 68 14', 'M 30 50 L 60 50', 'M 30 86 L 68 86'],
  F: ['M 30 14 L 30 86', 'M 30 14 L 68 14', 'M 30 50 L 58 50'],
  G: [
    'M 72 28 Q 64 14 48 14 Q 26 14 26 50 Q 26 86 48 86 Q 68 86 68 62 L 68 54 L 50 54',
  ],
  H: ['M 30 14 L 30 86', 'M 70 14 L 70 86', 'M 30 50 L 70 50'],
  I: ['M 36 14 L 64 14', 'M 50 14 L 50 86', 'M 36 86 L 64 86'],
  J: ['M 58 14 L 58 68 Q 58 86 42 86 Q 28 86 28 70'],
  K: ['M 30 14 L 30 86', 'M 68 14 L 32 50', 'M 42 44 L 70 86'],
  L: ['M 32 14 L 32 86', 'M 32 86 L 68 86'],
  M: ['M 26 86 L 26 14 L 50 56 L 74 14 L 74 86'],
  N: ['M 26 86 L 26 14 L 74 86 L 74 14'],
  O: ['M 50 14 Q 26 14 26 50 Q 26 86 50 86 Q 74 86 74 50 Q 74 14 50 14'],
  P: [
    'M 30 14 L 30 86',
    'M 30 14 L 52 14 Q 68 14 68 32 Q 68 50 52 50 L 30 50',
  ],
  Q: [
    'M 50 14 Q 26 14 26 50 Q 26 86 50 86 Q 74 86 74 50 Q 74 14 50 14',
    'M 60 68 L 76 88',
  ],
  R: [
    'M 30 14 L 30 86',
    'M 30 14 L 52 14 Q 68 14 68 32 Q 68 50 52 50 L 30 50',
    'M 50 50 L 72 86',
  ],
  S: [
    'M 70 28 Q 62 14 48 14 Q 30 14 30 30 Q 30 46 50 50 Q 72 54 72 70 Q 72 86 52 86 Q 38 86 28 72',
  ],
  T: ['M 24 14 L 76 14', 'M 50 14 L 50 86'],
  U: ['M 28 14 L 28 64 Q 28 86 50 86 Q 72 86 72 64 L 72 14'],
  V: ['M 26 14 L 50 86 L 74 14'],
  W: ['M 22 14 L 35 86 L 50 32 L 65 86 L 78 14'],
  X: ['M 28 14 L 72 86', 'M 72 14 L 28 86'],
  Y: ['M 28 14 L 50 52', 'M 72 14 L 50 52', 'M 50 52 L 50 86'],
  Z: ['M 28 14 L 72 14', 'M 72 14 L 28 86', 'M 28 86 L 72 86'],
};

const LOWERCASE: Record<string, string[]> = {
  a: [
    'M 64 54 Q 52 50 42 50 Q 30 50 30 68 Q 30 86 42 86 Q 52 86 64 82',
    'M 64 50 L 64 86',
  ],
  b: ['M 30 14 L 30 86', 'M 30 58 Q 40 50 50 50 Q 68 50 68 68 Q 68 86 50 86 Q 40 86 30 78'],
  c: ['M 66 56 Q 58 50 48 50 Q 30 50 30 68 Q 30 86 48 86 Q 58 86 66 80'],
  d: [
    'M 68 54 Q 56 50 46 50 Q 30 50 30 68 Q 30 86 46 86 Q 56 86 68 82',
    'M 68 14 L 68 86',
  ],
  e: ['M 32 68 L 66 68 Q 66 50 48 50 Q 30 50 30 68 Q 30 86 48 86 Q 58 86 66 79'],
  f: ['M 56 86 L 56 28 Q 56 14 70 14', 'M 40 50 L 68 50'],
  g: [
    'M 66 54 Q 54 50 44 50 Q 28 50 28 66 Q 28 82 44 82 Q 54 82 66 78',
    'M 66 50 L 66 88 Q 66 98 44 98',
  ],
  h: ['M 30 14 L 30 86', 'M 30 60 Q 40 50 50 50 Q 66 50 66 64 L 66 86'],
  i: ['M 50 50 L 50 86', 'M 50 30 L 50 34'],
  j: ['M 56 50 L 56 88 Q 56 98 38 98', 'M 56 30 L 56 34'],
  k: ['M 30 14 L 30 86', 'M 62 50 L 32 72', 'M 42 64 L 64 86'],
  l: ['M 50 14 L 50 86'],
  m: [
    'M 28 50 L 28 86',
    'M 28 60 Q 36 50 44 50 Q 54 50 54 60 L 54 86',
    'M 54 60 Q 62 50 70 50 Q 80 50 80 60 L 80 86',
  ],
  n: ['M 30 50 L 30 86', 'M 30 60 Q 40 50 50 50 Q 66 50 66 64 L 66 86'],
  o: ['M 50 50 Q 30 50 30 68 Q 30 86 50 86 Q 70 86 70 68 Q 70 50 50 50'],
  p: ['M 30 50 L 30 98', 'M 30 58 Q 40 50 50 50 Q 68 50 68 68 Q 68 86 50 86 Q 40 86 30 78'],
  q: [
    'M 68 54 Q 56 50 46 50 Q 30 50 30 68 Q 30 86 46 86 Q 56 86 68 82',
    'M 68 50 L 68 98',
  ],
  r: ['M 34 50 L 34 86', 'M 34 62 Q 42 50 58 50'],
  s: [
    'M 64 57 Q 58 50 47 50 Q 34 50 34 60 Q 34 68 50 70 Q 66 72 66 80 Q 66 86 52 86 Q 40 86 34 79',
  ],
  t: ['M 48 30 L 48 76 Q 48 86 62 86', 'M 36 50 L 66 50'],
  u: ['M 30 50 L 30 70 Q 30 86 48 86 Q 66 86 66 70 L 66 50'],
  v: ['M 30 50 L 50 86 L 70 50'],
  w: ['M 26 50 L 38 86 L 50 58 L 62 86 L 74 50'],
  x: ['M 32 50 L 68 86', 'M 68 50 L 32 86'],
  y: ['M 30 50 L 50 84', 'M 70 50 L 52 84 Q 46 96 30 96'],
  z: ['M 32 50 L 68 50', 'M 68 50 L 32 86', 'M 32 86 L 68 86'],
};

const DIGITS: Record<string, string[]> = {
  '0': ['M 50 14 Q 28 14 28 50 Q 28 86 50 86 Q 72 86 72 50 Q 72 14 50 14'],
  '1': ['M 38 28 L 52 14 L 52 86'],
  '2': ['M 28 30 Q 30 14 50 14 Q 70 14 70 33 Q 70 46 52 60 L 28 86 L 72 86'],
  '3': [
    'M 30 24 Q 36 14 50 14 Q 70 14 70 30 Q 70 46 50 49 Q 70 52 70 69 Q 70 86 50 86 Q 36 86 28 76',
  ],
  '4': ['M 58 86 L 58 14 L 28 62 L 74 62'],
  '5': [
    'M 68 14 L 34 14 L 32 47 Q 42 43 50 45 Q 70 49 70 67 Q 70 86 48 86 Q 36 86 28 76',
  ],
  '6': [
    'M 64 20 Q 56 14 46 14 Q 28 22 28 52 Q 28 86 50 86 Q 70 86 70 68 Q 70 50 50 50 Q 34 50 28 60',
  ],
  '7': ['M 28 14 L 72 14 L 44 86'],
  '8': [
    'M 50 49 Q 33 49 33 32 Q 33 14 50 14 Q 67 14 67 32 Q 67 49 50 49',
    'M 50 49 Q 28 49 28 68 Q 28 86 50 86 Q 72 86 72 68 Q 72 49 50 49',
  ],
  '9': [
    'M 50 14 Q 30 14 30 32 Q 30 50 50 50 Q 70 50 70 32 Q 70 14 50 14',
    'M 70 30 L 70 60 Q 70 86 46 86',
  ],
};

/**
 * Picture word for every letter, the way a nursery workbook introduces it.
 * Small letters share the picture of their capital.
 */
const WORDS: Record<string, { word: string; emoji: string }> = {
  a: { word: 'Apple', emoji: '🍎' },
  b: { word: 'Ball', emoji: '⚽' },
  c: { word: 'Cat', emoji: '🐱' },
  d: { word: 'Dog', emoji: '🐶' },
  e: { word: 'Elephant', emoji: '🐘' },
  f: { word: 'Fish', emoji: '🐟' },
  g: { word: 'Grapes', emoji: '🍇' },
  h: { word: 'House', emoji: '🏠' },
  i: { word: 'Ice cream', emoji: '🍦' },
  j: { word: 'Jug', emoji: '🥛' },
  k: { word: 'Kite', emoji: '🪁' },
  l: { word: 'Lion', emoji: '🦁' },
  m: { word: 'Moon', emoji: '🌙' },
  n: { word: 'Nest', emoji: '🪺' },
  o: { word: 'Orange', emoji: '🍊' },
  p: { word: 'Pencil', emoji: '✏️' },
  q: { word: 'Queen', emoji: '👑' },
  r: { word: 'Rabbit', emoji: '🐰' },
  s: { word: 'Sun', emoji: '☀️' },
  t: { word: 'Tree', emoji: '🌳' },
  u: { word: 'Umbrella', emoji: '☂️' },
  v: { word: 'Van', emoji: '🚐' },
  w: { word: 'Watch', emoji: '⌚' },
  x: { word: 'Xylophone', emoji: '🎹' },
  y: { word: 'Yak', emoji: '🐃' },
  z: { word: 'Zebra', emoji: '🦓' },
};

const NUMBER_WORDS = [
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

/** Picture word for a letter; falls back to a star for anything unexpected. */
function wordFor(letter: string) {
  return WORDS[letter.toLowerCase()] ?? { word: letter, emoji: '⭐' };
}

const UPPERCASE_GUIDES = [14, 50, 86];
const LOWERCASE_GUIDES = [14, 50, 86];
const DESCENDER_GUIDES = [14, 50, 86, 98];
const NUMBER_GUIDES = [14, 86];

const parsed = new Map<string, ReturnType<typeof parsePath>>();

function parse(d: string) {
  const cached = parsed.get(d);
  if (cached) return cached;
  const commands = parsePath(d);
  parsed.set(d, commands);
  return commands;
}

/** Builds the sampled stroke the canvas draws and checks against. */
function toStroke(d: string): TraceStroke {
  const points = samplePath(parse(d));
  return { d, points, start: points[0], end: points[points.length - 1] };
}

/** Two-digit numbers squeeze each digit into half the box, full height. */
function digitStrokes(digit: string, centerX: number): string[] {
  return DIGITS[digit].map((d) =>
    serializePath(mapPath(parse(d), (x, y) => ({ x: (x - 50) * 0.48 + centerX, y }))),
  );
}

function letterItem(letter: string, group: 'uppercase' | 'lowercase'): TraceItem {
  const guides =
    group === 'uppercase'
      ? UPPERCASE_GUIDES
      : 'gjpqy'.includes(letter)
        ? DESCENDER_GUIDES
        : LOWERCASE_GUIDES;

  return {
    id: letter,
    group,
    label: letter,
    caption:
      group === 'uppercase' ? `Capital letter ${letter}` : `Small letter ${letter}`,
    guideLines: guides,
    word: wordFor(letter).word,
    emoji: wordFor(letter).emoji,
    voice: `${letter} for ${wordFor(letter).word}`,
    strokes: (group === 'uppercase' ? UPPERCASE : LOWERCASE)[letter].map(toStroke),
  };
}

function numberItem(value: number): TraceItem {
  const text = String(value);
  const digits = [...text];
  const centers = digits.length === 1 ? [50] : [30, 70];

  return {
    id: text,
    group: 'numbers',
    label: text,
    caption: `Number ${text}`,
    guideLines: NUMBER_GUIDES,
    word: NUMBER_WORDS[value] ?? text,
    emoji: '🔢',
    voice: `Number ${NUMBER_WORDS[value] ?? text}`,
    strokes: digits
      .flatMap((digit, index) => digitStrokes(digit, centers[index] ?? 50))
      .map(toStroke),
  };
}

const uppercaseItems = Object.keys(UPPERCASE).map((letter) =>
  letterItem(letter, 'uppercase'),
);
const lowercaseItems = Object.keys(LOWERCASE).map((letter) =>
  letterItem(letter, 'lowercase'),
);
const numberItems = Array.from({ length: 20 }, (_, index) => numberItem(index + 1));

export type TraceGroup = {
  id: TraceGroupId;
  /** Tab label, kept short for small screens. */
  tab: string;
  title: string;
  subtitle: string;
  accent: string;
  soft: string;
  items: TraceItem[];
};

/**
 * Nursery tracing keeps uppercase and lowercase A–C and numbers 1–3 free.
 * Every other character opens with paid class access or full access.
 */
export const FREE_TRACE_IDS: string[] = ['A', 'B', 'C', 'a', 'b', 'c', '1', '2', '3'];

export const isFreeTraceItem = (id: string): boolean => FREE_TRACE_IDS.includes(id);

export const TRACE_GROUPS: TraceGroup[] = [
  {
    id: 'uppercase',
    tab: 'ABC',
    title: 'Capital letters',
    subtitle: '26 letters · start at 1 and follow the arrow',
    accent: '#FF6B6B',
    soft: colors.badSoft,
    items: uppercaseItems,
  },
  {
    id: 'lowercase',
    tab: 'abc',
    title: 'Small letters',
    subtitle: '26 letters · stay between the lines',
    accent: colors.clay,
    soft: colors.primarySoft,
    items: lowercaseItems,
  },
  {
    id: 'numbers',
    tab: '123',
    title: 'Numbers',
    subtitle: 'Count and write 1 to 20',
    accent: colors.good,
    soft: colors.goodSoft,
    items: numberItems,
  },
];
