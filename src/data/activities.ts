import type { Grade } from '@/theme';

export type ActivityId =
  | 'addition'
  | 'subtraction'
  | 'multiplication'
  | 'division'
  | 'counting'
  | 'compare'
  | 'pattern'
  | 'word'
  | 'shapes'
  | 'time'
  | 'money'
  | 'fractions'
  | 'letters'
  | 'vowels'
  | 'spelling'
  | 'wordplay'
  | 'pictures'
  | 'match'
  | 'sides-corners'
  | 'shape-picker';

export const ACTIVITIES: Record<
  ActivityId,
  { title: string; emoji: string; description: string; color: string; soft: string }
> = {
  addition: {
    title: 'Addition',
    emoji: '➕',
    description: 'Add the numbers',
    color: '#FF6B6B',
    soft: '#FFE3E3',
  },
  subtraction: {
    title: 'Subtraction',
    emoji: '➖',
    description: 'Take away and find what is left',
    color: '#F59F00',
    soft: '#FFF3D6',
  },
  multiplication: {
    title: 'Multiplication',
    emoji: '✖️',
    description: 'Times tables and groups',
    color: '#2F9E44',
    soft: '#E3F7E8',
  },
  division: {
    title: 'Division',
    emoji: '➗',
    description: 'Share equally into groups',
    color: '#1C7ED6',
    soft: '#E3F0FF',
  },
  counting: {
    title: 'Counting',
    emoji: '🔢',
    description: 'Count the things you see',
    color: '#7048E8',
    soft: '#EDE7FF',
  },
  compare: {
    title: 'Compare',
    emoji: '⚖️',
    description: 'Bigger, smaller or equal?',
    color: '#0CA678',
    soft: '#E3FAF3',
  },
  pattern: {
    title: 'Number Patterns',
    emoji: '🧩',
    description: 'Find the missing number',
    color: '#E8590C',
    soft: '#FFEDE3',
  },
  word: {
    title: 'Word Problems',
    emoji: '📖',
    description: 'Solve little maths stories',
    color: '#9C36B5',
    soft: '#F8E8FF',
  },
  shapes: {
    title: 'Shapes',
    emoji: '🔷',
    description: 'Sides, corners and solid shapes',
    color: '#3B5BDB',
    soft: '#E8ECFF',
  },
  time: {
    title: 'Time',
    emoji: '⏰',
    description: 'Clocks, calendars and durations',
    color: '#C2255C',
    soft: '#FFE3EF',
  },
  money: {
    title: 'Money',
    emoji: '💰',
    description: 'Rupees, totals and change',
    color: '#2B8A3E',
    soft: '#E6F7EA',
  },
  fractions: {
    title: 'Fractions',
    emoji: '🍕',
    description: 'Halves, quarters and parts of a whole',
    color: '#AE3EC9',
    soft: '#F9E9FF',
  },
  match: {
    title: 'Match the Following',
    emoji: '🔗',
    description: 'Join each sum to its answer',
    color: '#1971C2',
    soft: '#E7F1FF',
  },
  letters: {
    title: 'Alphabet',
    emoji: '🔤',
    description: 'Letter order, matching and missing letters',
    color: '#E8590C',
    soft: '#FFEDE3',
  },
  vowels: {
    title: 'Vowels & Consonants',
    emoji: '🅰️',
    description: 'Find vowels and count them in words',
    color: '#0CA678',
    soft: '#E3FAF3',
  },
  spelling: {
    title: 'Spelling',
    emoji: '✏️',
    description: 'Missing letters and correct spellings',
    color: '#1C7ED6',
    soft: '#E7F1FF',
  },
  wordplay: {
    title: 'Word Games',
    emoji: '🧠',
    description: 'Dictionary order and letter puzzles',
    color: '#5F3DC4',
    soft: '#EDE7FF',
  },
  pictures: {
    title: 'Picture Match',
    emoji: '🖼️',
    description: 'Match each picture to its first letter',
    color: '#0B7285',
    soft: '#E3F8FA',
  },
  'sides-corners': {
    title: 'Sides & Corners',
    emoji: '📐',
    description: 'Count the sides and corners of shapes',
    color: '#3B5BDB',
    soft: '#E8ECFF',
  },
  'shape-picker': {
    title: 'Find the Shape',
    emoji: '🔍',
    description: 'Pick the shape with the right sides or corners',
    color: '#0CA678',
    soft: '#E3FAF3',
  },
};

export const CLASS_ACTIVITIES: Record<Grade, ActivityId[]> = {
  1: [
    'counting',
    'addition',
    'subtraction',
    'shapes',
    'time',
    'money',
    'compare',
    'match',
    'letters',
    'vowels',
    'spelling',
    'pictures',
    'sides-corners',
    'shape-picker',
  ],
  2: [
    'addition',
    'subtraction',
    'multiplication',
    'shapes',
    'time',
    'money',
    'fractions',
    'compare',
    'pattern',
    'match',
    'letters',
    'vowels',
    'spelling',
    'pictures',
    'sides-corners',
    'shape-picker',
  ],
  3: [
    'addition',
    'subtraction',
    'multiplication',
    'division',
    'fractions',
    'shapes',
    'time',
    'money',
    'pattern',
    'word',
    'match',
    'letters',
    'vowels',
    'spelling',
    'pictures',
    'wordplay',
    'sides-corners',
    'shape-picker',
  ],
  4: [
    'addition',
    'subtraction',
    'multiplication',
    'division',
    'fractions',
    'shapes',
    'time',
    'money',
    'compare',
    'pattern',
    'word',
    'match',
    'letters',
    'vowels',
    'spelling',
    'pictures',
    'wordplay',
    'sides-corners',
    'shape-picker',
  ],
  5: [
    'addition',
    'subtraction',
    'multiplication',
    'division',
    'fractions',
    'shapes',
    'time',
    'money',
    'compare',
    'pattern',
    'word',
    'match',
    'letters',
    'vowels',
    'spelling',
    'pictures',
    'wordplay',
    'sides-corners',
    'shape-picker',
  ],
};

export const ALPHABET_ACTIVITIES: ActivityId[] = [
  'letters',
  'vowels',
  'spelling',
  'pictures',
  'wordplay',
];

export const isAlphabetActivity = (activity: ActivityId): boolean =>
  ALPHABET_ACTIVITIES.includes(activity);

export const isActivityId = (value: string): value is ActivityId =>
  Object.prototype.hasOwnProperty.call(ACTIVITIES, value);
