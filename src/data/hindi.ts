import type { Grade } from '@/theme';

export type VarnamalaKind = 'swar' | 'vyanjan';

export type HindiLetter = {
  /** The Devanagari character shown to the child. */
  letter: string;
  /** Simple English transliteration, e.g. "ka". */
  transliteration: string;
  kind: VarnamalaKind;
  /** Varga (family) for consonants, e.g. "क-वर्ग". */
  group?: string;
  /** Example word in Devanagari. */
  example: string;
  exampleMeaning: string;
  /** Short kid-friendly explanation of the letter. */
  hint: string;
};

export const HINDI_SWAR: HindiLetter[] = [
  { letter: 'अ', transliteration: 'a', kind: 'swar', example: 'अनार', exampleMeaning: 'pomegranate', hint: 'अ sounds like the "a" in "about".' },
  { letter: 'आ', transliteration: 'aa', kind: 'swar', example: 'आम', exampleMeaning: 'mango', hint: 'आ is a long "aa" sound, as in "father".' },
  { letter: 'इ', transliteration: 'i', kind: 'swar', example: 'इमली', exampleMeaning: 'tamarind', hint: 'इ sounds like the "i" in "sit".' },
  { letter: 'ई', transliteration: 'ee', kind: 'swar', example: 'ईख', exampleMeaning: 'sugarcane', hint: 'ई is a long "ee" sound, as in "see".' },
  { letter: 'उ', transliteration: 'u', kind: 'swar', example: 'उल्लू', exampleMeaning: 'owl', hint: 'उ sounds like the "u" in "put".' },
  { letter: 'ऊ', transliteration: 'oo', kind: 'swar', example: 'ऊन', exampleMeaning: 'wool', hint: 'ऊ is a long "oo" sound, as in "moon".' },
  { letter: 'ऋ', transliteration: 'ri', kind: 'swar', example: 'ऋषि', exampleMeaning: 'sage', hint: 'ऋ sounds like "ri" in "rib".' },
  { letter: 'ए', transliteration: 'e', kind: 'swar', example: 'एक', exampleMeaning: 'one', hint: 'ए sounds like the "e" in "egg".' },
  { letter: 'ऐ', transliteration: 'ai', kind: 'swar', example: 'ऐनक', exampleMeaning: 'glasses', hint: 'ऐ sounds like the "ai" in "air".' },
  { letter: 'ओ', transliteration: 'o', kind: 'swar', example: 'ओखली', exampleMeaning: 'mortar', hint: 'ओ sounds like the "o" in "go".' },
  { letter: 'औ', transliteration: 'au', kind: 'swar', example: 'औरत', exampleMeaning: 'woman', hint: 'औ sounds like the "ou" in "out".' },
  { letter: 'अं', transliteration: 'an', kind: 'swar', example: 'अंगूर', exampleMeaning: 'grapes', hint: 'अं is अ with a nose sound (anusvara).' },
  { letter: 'अः', transliteration: 'ah', kind: 'swar', example: 'अः', exampleMeaning: 'visarga sound', hint: 'अः is अ with a soft breath at the end (visarga).' },
];

export const HINDI_VYANJAN: HindiLetter[] = [
  // क-वर्ग
  { letter: 'क', transliteration: 'ka', kind: 'vyanjan', group: 'क-वर्ग', example: 'कमल', exampleMeaning: 'lotus', hint: 'क sounds like "k" in "kite".' },
  { letter: 'ख', transliteration: 'kha', kind: 'vyanjan', group: 'क-वर्ग', example: 'खरगोश', exampleMeaning: 'rabbit', hint: 'ख is a strong "kha" sound with a puff of air.' },
  { letter: 'ग', transliteration: 'ga', kind: 'vyanjan', group: 'क-वर्ग', example: 'गाय', exampleMeaning: 'cow', hint: 'ग sounds like "g" in "go".' },
  { letter: 'घ', transliteration: 'gha', kind: 'vyanjan', group: 'क-वर्ग', example: 'घर', exampleMeaning: 'house', hint: 'घ is a strong "gha" sound with a puff of air.' },
  { letter: 'ङ', transliteration: 'nga', kind: 'vyanjan', group: 'क-वर्ग', example: 'गंगा', exampleMeaning: 'Ganga river', hint: 'ङ is a nasal "nga" sound, seen in गंगा.' },
  // च-वर्ग
  { letter: 'च', transliteration: 'cha', kind: 'vyanjan', group: 'च-वर्ग', example: 'चम्मच', exampleMeaning: 'spoon', hint: 'च sounds like "ch" in "chair".' },
  { letter: 'छ', transliteration: 'chha', kind: 'vyanjan', group: 'च-वर्ग', example: 'छतरी', exampleMeaning: 'umbrella', hint: 'छ is a strong "chha" sound with a puff of air.' },
  { letter: 'ज', transliteration: 'ja', kind: 'vyanjan', group: 'च-वर्ग', example: 'जहाज़', exampleMeaning: 'ship', hint: 'ज sounds like "j" in "jug".' },
  { letter: 'झ', transliteration: 'jha', kind: 'vyanjan', group: 'च-वर्ग', example: 'झंडा', exampleMeaning: 'flag', hint: 'झ is a strong "jha" sound with a puff of air.' },
  { letter: 'ञ', transliteration: 'nya', kind: 'vyanjan', group: 'च-वर्ग', example: 'पञ्च', exampleMeaning: 'five', hint: 'ञ is a soft nasal "nya" sound.' },
  // ट-वर्ग
  { letter: 'ट', transliteration: 'ta', kind: 'vyanjan', group: 'ट-वर्ग', example: 'टमाटर', exampleMeaning: 'tomato', hint: 'ट is a hard "ta" sound with the tongue curled back.' },
  { letter: 'ठ', transliteration: 'tha', kind: 'vyanjan', group: 'ट-वर्ग', example: 'ठेला', exampleMeaning: 'cart', hint: 'ठ is a hard "tha" sound with a puff of air.' },
  { letter: 'ड', transliteration: 'da', kind: 'vyanjan', group: 'ट-वर्ग', example: 'डमरू', exampleMeaning: 'drum', hint: 'ड is a hard "da" sound with the tongue curled back.' },
  { letter: 'ढ', transliteration: 'dha', kind: 'vyanjan', group: 'ट-वर्ग', example: 'ढोलक', exampleMeaning: 'drum', hint: 'ढ is a hard "dha" sound with a puff of air.' },
  { letter: 'ण', transliteration: 'na', kind: 'vyanjan', group: 'ट-वर्ग', example: 'हिरण', exampleMeaning: 'deer', hint: 'ण is a nasal "na" sound with the tongue curled back.' },
  // त-वर्ग
  { letter: 'त', transliteration: 'ta', kind: 'vyanjan', group: 'त-वर्ग', example: 'तरबूज', exampleMeaning: 'watermelon', hint: 'त is a soft "ta" sound with the tongue at the teeth.' },
  { letter: 'थ', transliteration: 'tha', kind: 'vyanjan', group: 'त-वर्ग', example: 'थाली', exampleMeaning: 'plate', hint: 'थ is a soft "tha" sound with a puff of air.' },
  { letter: 'द', transliteration: 'da', kind: 'vyanjan', group: 'त-वर्ग', example: 'दवा', exampleMeaning: 'medicine', hint: 'द is a soft "da" sound with the tongue at the teeth.' },
  { letter: 'ध', transliteration: 'dha', kind: 'vyanjan', group: 'त-वर्ग', example: 'धनुष', exampleMeaning: 'bow', hint: 'ध is a soft "dha" sound with a puff of air.' },
  { letter: 'न', transliteration: 'na', kind: 'vyanjan', group: 'त-वर्ग', example: 'नदी', exampleMeaning: 'river', hint: 'न sounds like "n" in "net".' },
  // प-वर्ग
  { letter: 'प', transliteration: 'pa', kind: 'vyanjan', group: 'प-वर्ग', example: 'पतंग', exampleMeaning: 'kite', hint: 'प sounds like "p" in "pen".' },
  { letter: 'फ', transliteration: 'pha', kind: 'vyanjan', group: 'प-वर्ग', example: 'फल', exampleMeaning: 'fruit', hint: 'फ sounds like "ph" in "phone".' },
  { letter: 'ब', transliteration: 'ba', kind: 'vyanjan', group: 'प-वर्ग', example: 'बकरी', exampleMeaning: 'goat', hint: 'ब sounds like "b" in "ball".' },
  { letter: 'भ', transliteration: 'bha', kind: 'vyanjan', group: 'प-वर्ग', example: 'भालू', exampleMeaning: 'bear', hint: 'भ is a strong "bha" sound with a puff of air.' },
  { letter: 'म', transliteration: 'ma', kind: 'vyanjan', group: 'प-वर्ग', example: 'मछली', exampleMeaning: 'fish', hint: 'म sounds like "m" in "moon".' },
  // अंतस्थ
  { letter: 'य', transliteration: 'ya', kind: 'vyanjan', group: 'अंतस्थ', example: 'यान', exampleMeaning: 'vehicle', hint: 'य sounds like "y" in "yes".' },
  { letter: 'र', transliteration: 'ra', kind: 'vyanjan', group: 'अंतस्थ', example: 'रस्सी', exampleMeaning: 'rope', hint: 'र sounds like "r" in "run".' },
  { letter: 'ल', transliteration: 'la', kind: 'vyanjan', group: 'अंतस्थ', example: 'लड्डू', exampleMeaning: 'sweet', hint: 'ल sounds like "l" in "lion".' },
  { letter: 'व', transliteration: 'va', kind: 'vyanjan', group: 'अंतस्थ', example: 'वन', exampleMeaning: 'forest', hint: 'व sounds like "v" in "van".' },
  // ऊष्म
  { letter: 'श', transliteration: 'sha', kind: 'vyanjan', group: 'ऊष्म', example: 'शेर', exampleMeaning: 'lion', hint: 'श sounds like "sh" in "ship".' },
  { letter: 'ष', transliteration: 'sha', kind: 'vyanjan', group: 'ऊष्म', example: 'षट्कोण', exampleMeaning: 'hexagon', hint: 'ष is a deeper "sh" sound.' },
  { letter: 'स', transliteration: 'sa', kind: 'vyanjan', group: 'ऊष्म', example: 'सूरज', exampleMeaning: 'sun', hint: 'स sounds like "s" in "sun".' },
  { letter: 'ह', transliteration: 'ha', kind: 'vyanjan', group: 'ऊष्म', example: 'हाथी', exampleMeaning: 'elephant', hint: 'ह sounds like "h" in "hat".' },
  // संयुक्त व्यंजन (conjuncts)
  { letter: 'क्ष', transliteration: 'ksha', kind: 'vyanjan', group: 'संयुक्त व्यंजन', example: 'क्षमा', exampleMeaning: 'forgiveness', hint: 'क्ष is क + ष joined together: "ksha".' },
  { letter: 'त्र', transliteration: 'tra', kind: 'vyanjan', group: 'संयुक्त व्यंजन', example: 'त्रिशूल', exampleMeaning: 'trident', hint: 'त्र is त + र joined together: "tra".' },
  { letter: 'ज्ञ', transliteration: 'gya', kind: 'vyanjan', group: 'संयुक्त व्यंजन', example: 'ज्ञान', exampleMeaning: 'knowledge', hint: 'ज्ञ is ज + ञ joined together: "gya".' },
];

export const ALL_HINDI_LETTERS: HindiLetter[] = [...HINDI_SWAR, ...HINDI_VYANJAN];

export type HindiMatra = {
  /** The matra symbol that sits with a consonant. */
  matra: string;
  name: string;
  sound: string;
  example: string;
};

export const HINDI_MATRAS: HindiMatra[] = [
  { matra: 'ा', name: 'आ की मात्रा', sound: 'aa', example: 'का' },
  { matra: 'ि', name: 'इ की मात्रा', sound: 'i', example: 'कि' },
  { matra: 'ी', name: 'ई की मात्रा', sound: 'ee', example: 'की' },
  { matra: 'ु', name: 'उ की मात्रा', sound: 'u', example: 'कु' },
  { matra: 'ू', name: 'ऊ की मात्रा', sound: 'oo', example: 'कू' },
  { matra: 'े', name: 'ए की मात्रा', sound: 'e', example: 'के' },
  { matra: 'ै', name: 'ऐ की मात्रा', sound: 'ai', example: 'कै' },
  { matra: 'ो', name: 'ओ की मात्रा', sound: 'o', example: 'को' },
  { matra: 'ौ', name: 'औ की मात्रा', sound: 'au', example: 'कौ' },
];

export type HindiWord = {
  word: string;
  meaning: string;
  /** First letter of the word. */
  first: string;
  /** Final consonant of the word (matras are dropped). */
  last: string;
  /** Main matra used in the word, when it has one. */
  matra?: string;
  /** Easy enough for Class 1 and 2. */
  simple?: boolean;
};

export const HINDI_WORDS: HindiWord[] = [
  { word: 'कमल', meaning: 'lotus', first: 'क', last: 'ल', simple: true },
  { word: 'आम', meaning: 'mango', first: 'आ', last: 'म', simple: true },
  { word: 'गाय', meaning: 'cow', first: 'ग', last: 'य', matra: 'ा', simple: true },
  { word: 'घर', meaning: 'house', first: 'घ', last: 'र', simple: true },
  { word: 'जल', meaning: 'water', first: 'ज', last: 'ल', simple: true },
  { word: 'फल', meaning: 'fruit', first: 'फ', last: 'ल', simple: true },
  { word: 'वन', meaning: 'forest', first: 'व', last: 'न', simple: true },
  { word: 'बकरी', meaning: 'goat', first: 'ब', last: 'र', matra: 'ी', simple: true },
  { word: 'नदी', meaning: 'river', first: 'न', last: 'द', matra: 'ी', simple: true },
  { word: 'सूरज', meaning: 'sun', first: 'स', last: 'ज', matra: 'ू' },
  { word: 'फूल', meaning: 'flower', first: 'फ', last: 'ल', matra: 'ू' },
  { word: 'पानी', meaning: 'water', first: 'प', last: 'न', matra: 'ी' },
  { word: 'किताब', meaning: 'book', first: 'क', last: 'ब', matra: 'ि' },
  { word: 'मेला', meaning: 'fair', first: 'म', last: 'ल', matra: 'े' },
  { word: 'बैल', meaning: 'ox', first: 'ब', last: 'ल', matra: 'ै' },
  { word: 'मोर', meaning: 'peacock', first: 'म', last: 'र', matra: 'ो' },
  { word: 'कौन', meaning: 'who', first: 'क', last: 'न', matra: 'ौ' },
  { word: 'खुश', meaning: 'happy', first: 'ख', last: 'श', matra: 'ु' },
  { word: 'घोड़ा', meaning: 'horse', first: 'घ', last: 'ड', matra: 'ो' },
  { word: 'तितली', meaning: 'butterfly', first: 'त', last: 'ल', matra: 'ि' },
  { word: 'नाव', meaning: 'boat', first: 'न', last: 'व', matra: 'ा' },
  { word: 'रोटी', meaning: 'bread', first: 'र', last: 'ट', matra: 'ी' },
];

/** Simple join-the-sounds words for word formation questions. */
export const HINDI_JOIN_WORDS: { parts: string; word: string; meaning: string }[] = [
  { parts: 'क + म + ल', word: 'कमल', meaning: 'lotus' },
  { parts: 'घ + र', word: 'घर', meaning: 'house' },
  { parts: 'ज + ल', word: 'जल', meaning: 'water' },
  { parts: 'फ + ल', word: 'फल', meaning: 'fruit' },
  { parts: 'व + न', word: 'वन', meaning: 'forest' },
  { parts: 'म + न', word: 'मन', meaning: 'mind' },
  { parts: 'र + स', word: 'रस', meaning: 'juice' },
  { parts: 'त + न', word: 'तन', meaning: 'body' },
];

/** How many questions a Hindi set holds per class. */
export const HINDI_QUESTION_COUNT: Record<Grade, number> = { 1: 8, 2: 8, 3: 10, 4: 10, 5: 10 };

export const HINDI_GRADE_NOTE: Record<Grade, string> = {
  1: 'Swar and Vyanjan order, sounds and simple words.',
  2: 'Next and missing letters, vowel or consonant, and first sounds.',
  3: 'Matras, beginning sounds and word matching.',
  4: 'Matras, ending sounds and word building.',
  5: 'Matras, beginning and ending sounds, and word building.',
};
