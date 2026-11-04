export const colors = {
  bg: '#FFFBF3',
  card: '#FFFFFF',
  ink: '#2B2545',
  muted: '#7E7891',
  line: '#F0E7D8',
  good: '#2F9E44',
  goodSoft: '#E3F7E8',
  bad: '#E03131',
  badSoft: '#FFE3E3',
  gold: '#F59F00',
  goldSoft: '#FFF3D6',
};

export const palette = {
  coral: '#FF6B6B',
  amber: '#F59F00',
  green: '#2F9E44',
  blue: '#1C7ED6',
  violet: '#7048E8',
};

export type Grade = 1 | 2 | 3 | 4 | 5;

export const classInfo: Record<
  Grade,
  { name: string; emoji: string; color: string; soft: string }
> = {
  1: { name: 'Class 1', emoji: '🐣', color: '#FF6B6B', soft: '#FFE3E3' },
  2: { name: 'Class 2', emoji: '🦊', color: '#F59F00', soft: '#FFF3D6' },
  3: { name: 'Class 3', emoji: '🐢', color: '#2F9E44', soft: '#E3F7E8' },
  4: { name: 'Class 4', emoji: '🐬', color: '#1C7ED6', soft: '#E3F0FF' },
  5: { name: 'Class 5', emoji: '🦉', color: '#7048E8', soft: '#EDE7FF' },
};

export const shadow = {
  shadowColor: '#3B2F5A',
  shadowOpacity: 0.08,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 6 },
  elevation: 3,
};

export const layout = {
  maxWidth: 720,
};
