import { StyleSheet, Text } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import type { HindiVisual } from '@/data/hindiPictures';

/**
 * Draws a Hindi picture question. Emoji come from the same verified set the
 * app already uses in picture-match. Words with no safe emoji (jaggery, lotus)
 * use simple SVG vector art, so there are no image files or paths to break.
 */
export function HindiPicture({ visual, size = 64 }: { visual: HindiVisual; size?: number }) {
  if (visual.kind === 'emoji') {
    return (
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={[styles.emoji, { fontSize: size, lineHeight: Math.round(size * 1.2) }]}
      >
        {visual.value}
      </Text>
    );
  }

  if (visual.shape === 'jaggery') {
    return (
      <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="Jaggery block">
        <Rect x={14} y={28} width={72} height={50} rx={12} fill="#B0623C" />
        <Rect x={14} y={28} width={72} height={18} rx={9} fill="#C97A4E" />
        <Circle cx={36} cy={56} r={4} fill="#F7E5D7" opacity={0.75} />
        <Circle cx={58} cy={63} r={3} fill="#F7E5D7" opacity={0.65} />
        <Circle cx={70} cy={50} r={3} fill="#F7E5D7" opacity={0.55} />
      </Svg>
    );
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="Lotus flower">
      <Ellipse cx={50} cy={72} rx={32} ry={10} fill="#3D8B57" />
      <Path d="M50 16 C63 33 63 52 50 66 C37 52 37 33 50 16 Z" fill="#E8654F" />
      <Path d="M50 66 C36 58 22 45 19 31 C36 34 48 47 50 66 Z" fill="#F08A78" />
      <Path d="M50 66 C64 58 78 45 81 31 C64 34 52 47 50 66 Z" fill="#F08A78" />
      <Ellipse cx={50} cy={68} rx={13} ry={8} fill="#FBE4DF" />
      <Ellipse cx={50} cy={68} rx={6} ry={4} fill="#E39A2B" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  emoji: {
    textAlign: 'center',
  },
});
