/**
 * Warm palette taken from the owl mascot artwork: cream paper, lavender/plum
 * ink and amber highlights. Keep new colours here instead of hard-coding hex
 * values in screens.
 */
export const colors = {
  bg: '#FBF1E0',
  card: '#FFFCF4',
  panel: '#F4E7D3',
  ink: '#3A2A46',
  muted: '#7C6A76',
  line: '#EADCC2',
  primary: '#6E4C9E',
  primarySoft: '#EFE5F8',
  good: '#3D8B57',
  goodSoft: '#E7F2E3',
  bad: '#C9473D',
  badSoft: '#FBE4DF',
  /** Near-card tints for the Admin health cards, one per data source. */
  badTint: '#FFF8F6',
  goodTint: '#F8FCF6',
  primaryTint: '#FBF8FE',
  gold: '#E39A2B',
  goldSoft: '#FCEDCF',
  goldInk: '#9A6414',
  clay: '#B0623C',
  claySoft: '#F7E5D7',
};

export const palette = {
  coral: '#E8654F',
  amber: '#E39A2B',
  green: '#3D8B57',
  lavender: '#6E4C9E',
  clay: '#B0623C',
};

export type Grade = 1 | 2 | 3 | 4 | 5;

export const classInfo: Record<
  Grade,
  { name: string; emoji: string; color: string; soft: string }
> = {
  1: { name: 'Class 1', emoji: '🐣', color: '#E8654F', soft: '#FBE4DF' },
  2: { name: 'Class 2', emoji: '🦊', color: '#E39A2B', soft: '#FCEDCF' },
  3: { name: 'Class 3', emoji: '🐢', color: '#3D8B57', soft: '#E7F2E3' },
  4: { name: 'Class 4', emoji: '🐬', color: '#B0623C', soft: '#F7E5D7' },
  5: { name: 'Class 5', emoji: '🦉', color: '#6E4C9E', soft: '#EFE5F8' },
};

/**
 * Two-tone palettes for the dashboard's half-moon header: a deep `base` that
 * fills the arch (white text reads on it) plus a bright `accent` companion for
 * small accents. One pair per class so the header follows the profile the
 * parent picked, with a teal pair for Nursery and no child selected.
 */
export type HeaderTheme = { base: string; accent: string };

export const headerThemes: Record<Grade, HeaderTheme> = {
  1: { base: '#B03A2E', accent: '#FFC93C' },
  2: { base: '#7A4E00', accent: '#FFD43B' },
  3: { base: '#1F6B45', accent: '#C3F584' },
  4: { base: '#8A4B2A', accent: '#74D6C8' },
  5: { base: '#4B2A8A', accent: '#FFC93C' },
};

export const defaultHeaderTheme: HeaderTheme = { base: '#0B7268', accent: '#FFC93C' };

export const headerThemeFor = (
  grade: Grade | 'nursery' | null | undefined,
): HeaderTheme =>
  grade && grade !== 'nursery' ? headerThemes[grade] : defaultHeaderTheme;

export const shadow = {
  shadowColor: '#4A3728',
  shadowOpacity: 0.1,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 6 },
  elevation: 3,
};

export const layout = {
  maxWidth: 720,
};
