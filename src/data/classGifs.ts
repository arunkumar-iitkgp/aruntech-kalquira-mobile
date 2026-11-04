import type { ImageSourcePropType } from 'react-native';
import type { Grade } from '@/theme';

/**
 * Looping character animation for each class. Regenerate the files with
 * `node scripts/make-class-gifs.mjs` after changing the artwork there.
 */
export const classGif: Record<Grade, ImageSourcePropType> = {
  1: require('../../assets/classes/class1.gif'),
  2: require('../../assets/classes/class2.gif'),
  3: require('../../assets/classes/class3.gif'),
  4: require('../../assets/classes/class4.gif'),
  5: require('../../assets/classes/class5.gif'),
};
