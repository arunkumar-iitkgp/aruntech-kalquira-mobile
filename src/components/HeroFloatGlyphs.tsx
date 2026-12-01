import { useEffect, useMemo } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

/**
 * Decorative background for the dashboard header: maths operators and letters
 * drifting upwards and fading out, looping slowly. Purely ornamental — the layer
 * is non-interactive and hidden from screen readers, and every glyph is animated
 * on the native driver so it costs the JS thread nothing.
 */
type Glyph = {
  symbol: string;
  left: `${number}%`;
  top: `${number}%`;
  size: number;
  /** One drift, in milliseconds. */
  duration: number;
  /** Pause before each drift, so the glyphs do not move in lockstep. */
  delay: number;
};

const GLYPHS: Glyph[] = [
  { symbol: '+', left: '6%', top: '10%', size: 26, duration: 5200, delay: 0 },
  { symbol: '×', left: '32%', top: '4%', size: 18, duration: 6200, delay: 900 },
  { symbol: 'A', left: '58%', top: '16%', size: 22, duration: 5600, delay: 1800 },
  { symbol: '÷', left: '12%', top: '44%', size: 20, duration: 6800, delay: 2600 },
  { symbol: '=', left: '42%', top: '50%', size: 20, duration: 5000, delay: 700 },
  { symbol: 'b', left: '72%', top: '38%', size: 24, duration: 6400, delay: 2000 },
  { symbol: '7', left: '24%', top: '72%', size: 18, duration: 5800, delay: 3200 },
  { symbol: '−', left: '64%', top: '68%', size: 24, duration: 7200, delay: 1200 },
];

export function HeroFloatGlyphs({ style }: { style?: StyleProp<ViewStyle> }) {
  // One value per glyph, so each keeps its own phase.
  const values = useMemo(() => GLYPHS.map(() => new Animated.Value(0)), []);

  useEffect(() => {
    const loops = values.map((value, index) => {
      const { duration, delay } = GLYPHS[index];
      const loop = Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(value, {
            toValue: 1,
            duration,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
      return loop;
    });
    return () => loops.forEach((loop) => loop.stop());
  }, [values]);

  const motion = useMemo(
    () =>
      values.map((value) => ({
        opacity: value.interpolate({
          inputRange: [0, 0.2, 0.7, 1],
          outputRange: [0, 0.5, 0.34, 0],
        }),
        transform: [
          {
            translateY: value.interpolate({ inputRange: [0, 1], outputRange: [10, -34] }),
          },
        ],
      })),
    [values],
  );

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.wrap, style]}
    >
      {GLYPHS.map((glyph, index) => (
        <Animated.Text
          key={`${glyph.symbol}-${index}`}
          style={[
            styles.glyph,
            { left: glyph.left, top: glyph.top, fontSize: glyph.size },
            motion[index],
          ]}
        >
          {glyph.symbol}
        </Animated.Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: '58%',
    overflow: 'hidden',
  },
  glyph: {
    position: 'absolute',
    color: '#FFFFFF',
    fontWeight: '900',
  },
});
