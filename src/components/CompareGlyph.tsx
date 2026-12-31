import Svg, { Circle, Ellipse, Path, Polygon, Rect } from 'react-native-svg';
import type { CompareGlyphKind } from '@/data/compareScale';
import { colors } from '@/theme';

/**
 * Clean vector drawings for the Compare scale items. They are drawn in code,
 * so there are no image files or remote URLs that can break.
 */
export function CompareGlyph({
  kind,
  size = 56,
}: {
  kind: CompareGlyphKind;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {kind === 'bungalow' ? (
        <>
          <Polygon points="8,50 50,12 92,50" fill={colors.clay} />
          <Rect x={20} y={50} width={60} height={36} rx={4} fill={colors.claySoft} />
          <Rect x={43} y={64} width={14} height={22} rx={2} fill={colors.primary} />
          <Rect x={27} y={58} width={10} height={10} rx={2} fill={colors.gold} />
          <Rect x={63} y={58} width={10} height={10} rx={2} fill={colors.gold} />
        </>
      ) : null}

      {kind === 'flat' ? (
        <>
          <Rect x={30} y={14} width={40} height={72} rx={4} fill={colors.primary} />
          <Rect x={37} y={24} width={10} height={10} rx={2} fill={colors.goldSoft} />
          <Rect x={53} y={24} width={10} height={10} rx={2} fill={colors.goldSoft} />
          <Rect x={37} y={42} width={10} height={10} rx={2} fill={colors.goldSoft} />
          <Rect x={53} y={42} width={10} height={10} rx={2} fill={colors.goldSoft} />
          <Rect x={44} y={66} width={12} height={20} rx={2} fill={colors.gold} />
        </>
      ) : null}

      {kind === 'tree' ? (
        <>
          <Rect x={45} y={58} width={10} height={30} rx={3} fill={colors.clay} />
          <Circle cx={50} cy={40} r={27} fill={colors.good} />
          <Circle cx={40} cy={34} r={10} fill={colors.goodSoft} opacity={0.5} />
        </>
      ) : null}

      {kind === 'ball' ? (
        <>
          <Circle cx={50} cy={50} r={36} fill={colors.bad} />
          <Ellipse cx={50} cy={50} rx={36} ry={12} fill={colors.goldSoft} opacity={0.85} />
          <Ellipse cx={50} cy={50} rx={12} ry={36} fill={colors.goldSoft} opacity={0.55} />
        </>
      ) : null}

      {kind === 'box' ? (
        <>
          <Rect x={20} y={38} width={60} height={48} rx={6} fill={colors.clay} />
          <Rect x={16} y={28} width={68} height={14} rx={4} fill={colors.gold} />
          <Rect x={46} y={28} width={8} height={58} fill={colors.claySoft} />
        </>
      ) : null}

      {kind === 'cup' ? (
        <>
          <Path d="M24 32 H70 L64 82 H32 Z" fill={colors.clay} />
          <Path d="M70 42 C88 42 88 68 66 68" stroke={colors.clay} strokeWidth={6} fill="none" />
          <Rect x={22} y={28} width={50} height={8} rx={4} fill={colors.gold} />
          <Ellipse cx={48} cy={86} rx={26} ry={5} fill={colors.goldSoft} />
        </>
      ) : null}

      {kind === 'bottle' ? (
        <>
          <Rect x={44} y={10} width={12} height={18} rx={3} fill={colors.good} />
          <Rect x={34} y={26} width={32} height={62} rx={12} fill={colors.good} />
          <Rect x={40} y={6} width={20} height={10} rx={3} fill={colors.clay} />
          <Rect x={34} y={46} width={32} height={20} fill={colors.goodSoft} />
        </>
      ) : null}

      {kind === 'fruit' ? (
        <>
          <Ellipse cx={50} cy={58} rx={30} ry={28} fill={colors.gold} />
          <Rect x={48} y={18} width={4} height={16} rx={2} fill={colors.clay} />
          <Ellipse cx={61} cy={22} rx={12} ry={7} fill={colors.good} />
        </>
      ) : null}

      {kind === 'car' ? (
        <>
          <Rect x={12} y={46} width={76} height={24} rx={10} fill={colors.bad} />
          <Rect x={28} y={28} width={44} height={22} rx={8} fill={colors.bad} />
          <Rect x={33} y={32} width={14} height={12} rx={3} fill={colors.badSoft} />
          <Rect x={52} y={32} width={14} height={12} rx={3} fill={colors.badSoft} />
          <Circle cx={30} cy={72} r={10} fill={colors.ink} />
          <Circle cx={70} cy={72} r={10} fill={colors.ink} />
          <Circle cx={30} cy={72} r={4} fill={colors.line} />
          <Circle cx={70} cy={72} r={4} fill={colors.line} />
        </>
      ) : null}

      {kind === 'kite' ? (
        <>
          <Polygon points="50,8 84,44 50,92 16,44" fill={colors.gold} />
          <Path d="M50 8 L50 92" stroke={colors.clay} strokeWidth={3} />
          <Path d="M16 44 L84 44" stroke={colors.clay} strokeWidth={3} />
        </>
      ) : null}

      {kind === 'book' ? (
        <>
          <Rect x={18} y={22} width={64} height={56} rx={6} fill={colors.primary} />
          <Rect x={18} y={22} width={12} height={56} rx={4} fill={colors.primarySoft} />
          <Rect x={38} y={34} width={34} height={5} rx={2} fill={colors.primarySoft} />
          <Rect x={38} y={46} width={34} height={5} rx={2} fill={colors.primarySoft} />
          <Rect x={38} y={58} width={22} height={5} rx={2} fill={colors.primarySoft} />
        </>
      ) : null}

      {kind === 'jug' ? (
        <>
          <Path d="M70 42 C92 42 92 74 70 74" stroke={colors.primary} strokeWidth={7} fill="none" />
          <Polygon points="30,36 12,28 28,22" fill={colors.primary} />
          <Path d="M30 32 H70 L74 78 C74 86 68 90 62 90 H38 C32 90 26 86 26 78 Z" fill={colors.primary} />
          <Rect x={28} y={52} width={44} height={12} fill={colors.primarySoft} />
          <Rect x={34} y={22} width={32} height={10} rx={5} fill={colors.gold} />
        </>
      ) : null}

      {kind === 'bucket' ? (
        <>
          <Path d="M24 34 C24 10 76 10 76 34" stroke={colors.clay} strokeWidth={4} fill="none" />
          <Path d="M22 32 H78 L70 88 H30 Z" fill={colors.clay} />
          <Rect x={18} y={26} width={64} height={10} rx={5} fill={colors.gold} />
        </>
      ) : null}
    </Svg>
  );
}
