import { shuffleList } from '@/lib/random';
import type { Grade } from '@/theme';

/**
 * How a picture is drawn. `emoji` uses the same verified emoji set the app
 * already renders in picture-match; `vector` is a clean SVG fallback for words
 * that have no safe, widely-supported emoji (jaggery, lotus). No remote images
 * are used, so no picture path can break.
 */
export type HindiVisual =
  | { kind: 'emoji'; value: string }
  | { kind: 'vector'; shape: 'jaggery' | 'lotus' };

export type HindiPictureEntry = {
  id: string;
  grade: Grade;
  /** Hindi word in Devanagari. */
  word: string;
  /** Simple English transliteration, e.g. "sher". */
  transliteration: string;
  /** English meaning, e.g. "lion". */
  meaning: string;
  /** Starting letter/sound of the word. */
  letter: string;
  /** Transliteration of that starting sound, e.g. "sha". */
  sound: string;
  visual: HindiVisual;
  /** Four Hindi letter options; `answer` is always one of them. */
  options: string[];
  /** Correct starting letter; equals `letter`. */
  answer: string;
  /** Short kid-friendly explanation shown after an answer. */
  explanation: string;
};

/**
 * Class 1 uses everyday nouns (sher, kutta, aam, gur, seb) with far-apart
 * distractors. Each higher class adds less familiar words, and Class 4–5 use
 * closer sounds (त/ट, श/ष/स, न/ण, प/फ/ब) so the child must listen carefully.
 */
export const HINDI_PICTURE_WORDS: HindiPictureEntry[] = [
  /* ------------------------------- Class 1 ------------------------------ */
  {
    id: 'g1-sher',
    grade: 1,
    word: 'शेर',
    transliteration: 'sher',
    meaning: 'lion',
    letter: 'श',
    sound: 'sha',
    visual: { kind: 'emoji', value: '🦁' },
    options: ['श', 'स', 'क', 'म'],
    answer: 'श',
    explanation: 'शेर (sher) means lion. It starts with the sound श (sha).',
  },
  {
    id: 'g1-kutta',
    grade: 1,
    word: 'कुत्ता',
    transliteration: 'kutta',
    meaning: 'dog',
    letter: 'क',
    sound: 'ka',
    visual: { kind: 'emoji', value: '🐕' },
    options: ['क', 'ख', 'त', 'म'],
    answer: 'क',
    explanation: 'कुत्ता (kutta) means dog. It starts with the sound क (ka).',
  },
  {
    id: 'g1-aam',
    grade: 1,
    word: 'आम',
    transliteration: 'aam',
    meaning: 'mango',
    letter: 'आ',
    sound: 'aa',
    visual: { kind: 'emoji', value: '🥭' },
    options: ['आ', 'अ', 'ई', 'उ'],
    answer: 'आ',
    explanation: 'आम (aam) means mango. It starts with the long sound आ (aa).',
  },
  {
    id: 'g1-gur',
    grade: 1,
    word: 'गुड़',
    transliteration: 'gur',
    meaning: 'jaggery',
    letter: 'ग',
    sound: 'ga',
    visual: { kind: 'vector', shape: 'jaggery' },
    options: ['ग', 'क', 'घ', 'द'],
    answer: 'ग',
    explanation: 'गुड़ (gur) means jaggery. It starts with the sound ग (ga).',
  },
  {
    id: 'g1-seb',
    grade: 1,
    word: 'सेब',
    transliteration: 'seb',
    meaning: 'apple',
    letter: 'स',
    sound: 'sa',
    visual: { kind: 'emoji', value: '🍎' },
    options: ['स', 'आ', 'ई', 'उ'],
    answer: 'स',
    explanation: 'सेब (seb) means apple. It starts with the sound स (sa).',
  },
  {
    id: 'g1-ghoda',
    grade: 1,
    word: 'घोड़ा',
    transliteration: 'ghoda',
    meaning: 'horse',
    letter: 'घ',
    sound: 'gha',
    visual: { kind: 'emoji', value: '🐎' },
    options: ['घ', 'ग', 'ध', 'ह'],
    answer: 'घ',
    explanation: 'घोड़ा (ghoda) means horse. It starts with the sound घ (gha).',
  },
  {
    id: 'g1-haathi',
    grade: 1,
    word: 'हाथी',
    transliteration: 'haathi',
    meaning: 'elephant',
    letter: 'ह',
    sound: 'ha',
    visual: { kind: 'emoji', value: '🐘' },
    options: ['ह', 'म', 'न', 'प'],
    answer: 'ह',
    explanation: 'हाथी (haathi) means elephant. It starts with the sound ह (ha).',
  },
  {
    id: 'g1-machhli',
    grade: 1,
    word: 'मछली',
    transliteration: 'machhli',
    meaning: 'fish',
    letter: 'म',
    sound: 'ma',
    visual: { kind: 'emoji', value: '🐟' },
    options: ['म', 'भ', 'न', 'प'],
    answer: 'म',
    explanation: 'मछली (machhli) means fish. It starts with the sound म (ma).',
  },

  /* ------------------------------- Class 2 ------------------------------ */
  {
    id: 'g2-bakri',
    grade: 2,
    word: 'बकरी',
    transliteration: 'bakri',
    meaning: 'goat',
    letter: 'ब',
    sound: 'ba',
    visual: { kind: 'emoji', value: '🐐' },
    options: ['ब', 'भ', 'व', 'ग'],
    answer: 'ब',
    explanation: 'बकरी (bakri) means goat. It starts with the sound ब (ba).',
  },
  {
    id: 'g2-suraj',
    grade: 2,
    word: 'सूरज',
    transliteration: 'suraj',
    meaning: 'sun',
    letter: 'स',
    sound: 'sa',
    visual: { kind: 'emoji', value: '☀️' },
    options: ['स', 'श', 'ष', 'म'],
    answer: 'स',
    explanation: 'सूरज (suraj) means sun. It starts with the sound स (sa).',
  },
  {
    id: 'g2-phool',
    grade: 2,
    word: 'फूल',
    transliteration: 'phool',
    meaning: 'flower',
    letter: 'फ',
    sound: 'pha',
    visual: { kind: 'emoji', value: '🌸' },
    options: ['फ', 'प', 'ब', 'भ'],
    answer: 'फ',
    explanation: 'फूल (phool) means flower. It starts with the sound फ (pha).',
  },
  {
    id: 'g2-nadi',
    grade: 2,
    word: 'नदी',
    transliteration: 'nadi',
    meaning: 'river',
    letter: 'न',
    sound: 'na',
    visual: { kind: 'emoji', value: '🌊' },
    options: ['न', 'ण', 'म', 'त'],
    answer: 'न',
    explanation: 'नदी (nadi) means river. It starts with the sound न (na).',
  },
  {
    id: 'g2-gaay',
    grade: 2,
    word: 'गाय',
    transliteration: 'gaay',
    meaning: 'cow',
    letter: 'ग',
    sound: 'ga',
    visual: { kind: 'emoji', value: '🐄' },
    options: ['ग', 'घ', 'क', 'ब'],
    answer: 'ग',
    explanation: 'गाय (gaay) means cow. It starts with the sound ग (ga).',
  },
  {
    id: 'g2-kela',
    grade: 2,
    word: 'केला',
    transliteration: 'kela',
    meaning: 'banana',
    letter: 'क',
    sound: 'ka',
    visual: { kind: 'emoji', value: '🍌' },
    options: ['क', 'ख', 'ग', 'ल'],
    answer: 'क',
    explanation: 'केला (kela) means banana. It starts with the sound क (ka).',
  },
  {
    id: 'g2-bandar',
    grade: 2,
    word: 'बंदर',
    transliteration: 'bandar',
    meaning: 'monkey',
    letter: 'ब',
    sound: 'ba',
    visual: { kind: 'emoji', value: '🐒' },
    options: ['ब', 'भ', 'व', 'म'],
    answer: 'ब',
    explanation: 'बंदर (bandar) means monkey. It starts with the sound ब (ba).',
  },
  {
    id: 'g2-ped',
    grade: 2,
    word: 'पेड़',
    transliteration: 'ped',
    meaning: 'tree',
    letter: 'प',
    sound: 'pa',
    visual: { kind: 'emoji', value: '🌳' },
    options: ['प', 'फ', 'ब', 'त'],
    answer: 'प',
    explanation: 'पेड़ (ped) means tree. It starts with the sound प (pa).',
  },

  /* ------------------------------- Class 3 ------------------------------ */
  {
    id: 'g3-kitaab',
    grade: 3,
    word: 'किताब',
    transliteration: 'kitaab',
    meaning: 'book',
    letter: 'क',
    sound: 'ka',
    visual: { kind: 'emoji', value: '📖' },
    options: ['क', 'ख', 'ग', 'त'],
    answer: 'क',
    explanation: 'किताब (kitaab) means book. It starts with the sound क (ka).',
  },
  {
    id: 'g3-kachhua',
    grade: 3,
    word: 'कछुआ',
    transliteration: 'kachhua',
    meaning: 'tortoise',
    letter: 'क',
    sound: 'ka',
    visual: { kind: 'emoji', value: '🐢' },
    options: ['क', 'छ', 'ख', 'घ'],
    answer: 'क',
    explanation: 'कछुआ (kachhua) means tortoise. It starts with the sound क (ka).',
  },
  {
    id: 'g3-titli',
    grade: 3,
    word: 'तितली',
    transliteration: 'titli',
    meaning: 'butterfly',
    letter: 'त',
    sound: 'ta',
    visual: { kind: 'emoji', value: '🦋' },
    options: ['त', 'ट', 'थ', 'द'],
    answer: 'त',
    explanation: 'तितली (titli) means butterfly. It starts with the soft sound त (ta).',
  },
  {
    id: 'g3-saanp',
    grade: 3,
    word: 'साँप',
    transliteration: 'saanp',
    meaning: 'snake',
    letter: 'स',
    sound: 'sa',
    visual: { kind: 'emoji', value: '🐍' },
    options: ['स', 'श', 'ष', 'न'],
    answer: 'स',
    explanation: 'साँप (saanp) means snake. It starts with the sound स (sa).',
  },
  {
    id: 'g3-jhanda',
    grade: 3,
    word: 'झंडा',
    transliteration: 'jhanda',
    meaning: 'flag',
    letter: 'झ',
    sound: 'jha',
    visual: { kind: 'emoji', value: '🚩' },
    options: ['झ', 'ज', 'छ', 'च'],
    answer: 'झ',
    explanation: 'झंडा (jhanda) means flag. It starts with the strong sound झ (jha).',
  },
  {
    id: 'g3-chhata',
    grade: 3,
    word: 'छाता',
    transliteration: 'chhata',
    meaning: 'umbrella',
    letter: 'छ',
    sound: 'chha',
    visual: { kind: 'emoji', value: '☂️' },
    options: ['छ', 'च', 'झ', 'ट'],
    answer: 'छ',
    explanation: 'छाता (chhata) means umbrella. It starts with the strong sound छ (chha).',
  },
  {
    id: 'g3-aaloo',
    grade: 3,
    word: 'आलू',
    transliteration: 'aaloo',
    meaning: 'potato',
    letter: 'आ',
    sound: 'aa',
    visual: { kind: 'emoji', value: '🥔' },
    options: ['आ', 'अ', 'ओ', 'उ'],
    answer: 'आ',
    explanation: 'आलू (aaloo) means potato. It starts with the long sound आ (aa).',
  },
  {
    id: 'g3-baadal',
    grade: 3,
    word: 'बादल',
    transliteration: 'baadal',
    meaning: 'cloud',
    letter: 'ब',
    sound: 'ba',
    visual: { kind: 'emoji', value: '☁️' },
    options: ['ब', 'भ', 'व', 'म'],
    answer: 'ब',
    explanation: 'बादल (baadal) means cloud. It starts with the sound ब (ba).',
  },

  /* ------------------------------- Class 4 ------------------------------ */
  {
    id: 'g4-khargosh',
    grade: 4,
    word: 'खरगोश',
    transliteration: 'khargosh',
    meaning: 'rabbit',
    letter: 'ख',
    sound: 'kha',
    visual: { kind: 'emoji', value: '🐰' },
    options: ['ख', 'क', 'ग', 'घ'],
    answer: 'ख',
    explanation: 'खरगोश (khargosh) means rabbit. It starts with the strong sound ख (kha).',
  },
  {
    id: 'g4-gaajar',
    grade: 4,
    word: 'गाजर',
    transliteration: 'gaajar',
    meaning: 'carrot',
    letter: 'ग',
    sound: 'ga',
    visual: { kind: 'emoji', value: '🥕' },
    options: ['ग', 'क', 'घ', 'ज'],
    answer: 'ग',
    explanation: 'गाजर (gaajar) means carrot. It starts with the sound ग (ga).',
  },
  {
    id: 'g4-tamaatar',
    grade: 4,
    word: 'टमाटर',
    transliteration: 'tamaatar',
    meaning: 'tomato',
    letter: 'ट',
    sound: 'ta',
    visual: { kind: 'emoji', value: '🍅' },
    options: ['ट', 'त', 'ठ', 'ड'],
    answer: 'ट',
    explanation: 'टमाटर (tamaatar) means tomato. It starts with the hard sound ट (ta), with the tongue curled back.',
  },
  {
    id: 'g4-chidiya',
    grade: 4,
    word: 'चिड़िया',
    transliteration: 'chidiya',
    meaning: 'bird',
    letter: 'च',
    sound: 'cha',
    visual: { kind: 'emoji', value: '🐦' },
    options: ['च', 'छ', 'ज', 'ट'],
    answer: 'च',
    explanation: 'चिड़िया (chidiya) means bird. It starts with the sound च (cha).',
  },
  {
    id: 'g4-tarbooj',
    grade: 4,
    word: 'तरबूज',
    transliteration: 'tarbooj',
    meaning: 'watermelon',
    letter: 'त',
    sound: 'ta',
    visual: { kind: 'emoji', value: '🍉' },
    options: ['त', 'ट', 'थ', 'द'],
    answer: 'त',
    explanation: 'तरबूज (tarbooj) means watermelon. It starts with the soft sound त (ta), with the tongue at the teeth.',
  },
  {
    id: 'g4-hiran',
    grade: 4,
    word: 'हिरण',
    transliteration: 'hiran',
    meaning: 'deer',
    letter: 'ह',
    sound: 'ha',
    visual: { kind: 'emoji', value: '🦌' },
    options: ['ह', 'स', 'म', 'न'],
    answer: 'ह',
    explanation: 'हिरण (hiran) means deer. It starts with the sound ह (ha).',
  },
  {
    id: 'g4-pahaad',
    grade: 4,
    word: 'पहाड़',
    transliteration: 'pahaad',
    meaning: 'mountain',
    letter: 'प',
    sound: 'pa',
    visual: { kind: 'emoji', value: '⛰️' },
    options: ['प', 'फ', 'ब', 'भ'],
    answer: 'प',
    explanation: 'पहाड़ (pahaad) means mountain. It starts with the sound प (pa).',
  },
  {
    id: 'g4-kamal',
    grade: 4,
    word: 'कमल',
    transliteration: 'kamal',
    meaning: 'lotus',
    letter: 'क',
    sound: 'ka',
    visual: { kind: 'vector', shape: 'lotus' },
    options: ['क', 'ख', 'ग', 'च'],
    answer: 'क',
    explanation: 'कमल (kamal) means lotus. It starts with the sound क (ka).',
  },
  {
    id: 'g4-jahaaz',
    grade: 4,
    word: 'जहाज़',
    transliteration: 'jahaaz',
    meaning: 'ship',
    letter: 'ज',
    sound: 'ja',
    visual: { kind: 'emoji', value: '🚢' },
    options: ['ज', 'झ', 'च', 'य'],
    answer: 'ज',
    explanation: 'जहाज़ (jahaaz) means ship. It starts with the sound ज (ja).',
  },

  /* ------------------------------- Class 5 ------------------------------ */
  {
    id: 'g5-murga',
    grade: 5,
    word: 'मुर्गा',
    transliteration: 'murga',
    meaning: 'rooster',
    letter: 'म',
    sound: 'ma',
    visual: { kind: 'emoji', value: '🐓' },
    options: ['म', 'ब', 'भ', 'न'],
    answer: 'म',
    explanation: 'मुर्गा (murga) means rooster. It starts with the sound म (ma), not ब or भ.',
  },
  {
    id: 'g5-naav',
    grade: 5,
    word: 'नाव',
    transliteration: 'naav',
    meaning: 'boat',
    letter: 'न',
    sound: 'na',
    visual: { kind: 'emoji', value: '⛵' },
    options: ['न', 'ण', 'म', 'ल'],
    answer: 'न',
    explanation: 'नाव (naav) means boat. It starts with the soft sound न (na), with the tongue at the teeth.',
  },
  {
    id: 'g5-chaand',
    grade: 5,
    word: 'चाँद',
    transliteration: 'chaand',
    meaning: 'moon',
    letter: 'च',
    sound: 'cha',
    visual: { kind: 'emoji', value: '🌙' },
    options: ['च', 'छ', 'ज', 'श'],
    answer: 'च',
    explanation: 'चाँद (chaand) means moon. It starts with the sound च (cha), not छ.',
  },
  {
    id: 'g5-van',
    grade: 5,
    word: 'वन',
    transliteration: 'van',
    meaning: 'forest',
    letter: 'व',
    sound: 'va',
    visual: { kind: 'emoji', value: '🌲' },
    options: ['व', 'ब', 'भ', 'म'],
    answer: 'व',
    explanation: 'वन (van) means forest. It starts with the sound व (va), not ब.',
  },
  {
    id: 'g5-shankh',
    grade: 5,
    word: 'शंख',
    transliteration: 'shankh',
    meaning: 'conch',
    letter: 'श',
    sound: 'sha',
    visual: { kind: 'emoji', value: '🐚' },
    options: ['श', 'ष', 'स', 'ख'],
    answer: 'श',
    explanation: 'शंख (shankh) means conch. It starts with the sound श (sha), not ष or स.',
  },
  {
    id: 'g5-ainak',
    grade: 5,
    word: 'ऐनक',
    transliteration: 'ainak',
    meaning: 'glasses',
    letter: 'ऐ',
    sound: 'ai',
    visual: { kind: 'emoji', value: '👓' },
    options: ['ऐ', 'ए', 'अ', 'ई'],
    answer: 'ऐ',
    explanation: 'ऐनक (ainak) means glasses. It starts with the sound ऐ (ai), not ए or अ.',
  },
  {
    id: 'g5-taara',
    grade: 5,
    word: 'तारा',
    transliteration: 'taara',
    meaning: 'star',
    letter: 'त',
    sound: 'ta',
    visual: { kind: 'emoji', value: '⭐' },
    options: ['त', 'ट', 'थ', 'द'],
    answer: 'त',
    explanation: 'तारा (taara) means star. It starts with the soft sound त (ta), not ट.',
  },
  {
    id: 'g5-pencil',
    grade: 5,
    word: 'पेंसिल',
    transliteration: 'pencil',
    meaning: 'pencil',
    letter: 'प',
    sound: 'pa',
    visual: { kind: 'emoji', value: '✏️' },
    options: ['प', 'फ', 'ब', 'भ'],
    answer: 'प',
    explanation: 'पेंसिल (pencil) means pencil. It starts with the sound प (pa), not फ or ब.',
  },
];

/** How many questions one "Pick the letter" set holds per class. */
export const HINDI_PICTURE_QUESTION_COUNT: Record<Grade, number> = {
  1: 6,
  2: 6,
  3: 8,
  4: 8,
  5: 8,
};

/** How many picture-letter pairs one matching board holds per class. */
export const HINDI_MATCH_PAIRS: Record<Grade, number> = {
  1: 4,
  2: 4,
  3: 4,
  4: 5,
  5: 5,
};

export function pictureWordsForGrade(grade: Grade): HindiPictureEntry[] {
  return HINDI_PICTURE_WORDS.filter((entry) => entry.grade === grade);
}

export type HindiPictureQuestion = {
  entry: HindiPictureEntry;
  /** Shuffled four letter choices; `entry.answer` is one of them. */
  choices: string[];
};

/**
 * Builds one starting-letter MCQ set. Options are shuffled every time and the
 * pool is shuffled too, so every retry or next set looks different.
 */
export function buildHindiPictureQuestions(grade: Grade, count: number): HindiPictureQuestion[] {
  const pool = shuffleList(pictureWordsForGrade(grade));
  if (pool.length === 0) return [];
  const questions: HindiPictureQuestion[] = [];
  for (let index = 0; index < count; index++) {
    const entry = pool[index % pool.length];
    questions.push({ entry, choices: shuffleList(entry.options) });
  }
  return questions;
}

/**
 * Builds one matching board: pictures whose starting letters are all different,
 * so every picture has exactly one correct letter on the board.
 */
export function buildHindiPictureMatch(grade: Grade): HindiPictureEntry[] {
  const target = HINDI_MATCH_PAIRS[grade];
  const picked: HindiPictureEntry[] = [];
  const usedLetters = new Set<string>();
  for (const entry of shuffleList(pictureWordsForGrade(grade))) {
    if (usedLetters.has(entry.answer)) continue;
    usedLetters.add(entry.answer);
    picked.push(entry);
    if (picked.length === target) break;
  }
  return picked;
}
