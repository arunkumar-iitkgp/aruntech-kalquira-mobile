import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewInstance,
} from 'react-native';
import { colors } from '@/theme';

/**
 * One-shot launch animation: the owl logo starts tucked into the lower left
 * corner of the screen and travels along a single straight, constant-speed line
 * to its resting place directly to the right of the wordmark. The overlay then
 * fades out and unmounts, leaving the app underneath untouched.
 *
 * The end point is measured from the real layout of the logo slot, so the owl
 * finishes exactly beside the text on every screen size, never offset.
 */

const TRAVEL_MS = 1400;
const HOLD_MS = 260;
const FADE_MS = 300;

export function SplashAnimation() {
  const { width, height } = useWindowDimensions();
  const logoSize = Math.min(84, Math.max(56, Math.round(width * 0.18)));
  const wordmarkSize = Math.min(52, Math.max(34, Math.round(width * 0.14)));
  // The native driver keeps the travel on the UI thread; the web build cannot
  // use it, so it falls back to JS animation there.
  const useNativeDriver = Platform.OS !== 'web';

  const logoRef = useRef<ViewInstance>(null);
  // Animated values are created once through lazy state instead of refs, so
  // reading them during render is allowed by the hooks lint rules.
  const [travelX] = useState(() => new Animated.Value(0));
  const [travelY] = useState(() => new Animated.Value(0));
  const [logoOpacity] = useState(() => new Animated.Value(0));
  const [wordmarkOpacity] = useState(() => new Animated.Value(0));
  const [overlayOpacity] = useState(() => new Animated.Value(1));
  const [ready, setReady] = useState(false);
  const [finished, setFinished] = useState(false);

  // Measure the logo where the row lays it out (the resting spot next to the
  // text), then push it back to the bottom-left corner via the travel values.
  // Once it is in place, the animation to zero lands it on the exact pixel.
  const handleLayout = useCallback(() => {
    if (ready) return;

    logoRef.current?.measureInWindow((x, y) => {
      if (ready) return;

      const startX = -logoSize * 0.35;
      const startY = height - logoSize * 0.45;

      travelX.setValue(startX - x);
      travelY.setValue(startY - y);
      setReady(true);
    });
  }, [height, logoSize, ready, travelX, travelY]);

  // Safety net: if layout measurement never lands, get out of the way instead
  // of leaving an opaque splash over a working app.
  useEffect(() => {
    if (ready || finished) return;

    const timer = setTimeout(() => {
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 200,
        easing: Easing.linear,
        useNativeDriver,
      }).start(({ finished: faded }) => {
        if (faded) setFinished(true);
      });
    }, 1500);

    return () => clearTimeout(timer);
  }, [ready, finished, overlayOpacity, useNativeDriver]);

  useEffect(() => {
    if (!ready) return;

    // Both axes share one linear timing, so the path stays a straight line at a
    // constant speed instead of a curve.
    const travel = Animated.parallel([
      Animated.timing(travelX, {
        toValue: 0,
        duration: TRAVEL_MS,
        easing: Easing.linear,
        useNativeDriver,
      }),
      Animated.timing(travelY, {
        toValue: 0,
        duration: TRAVEL_MS,
        easing: Easing.linear,
        useNativeDriver,
      }),
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 160,
        easing: Easing.linear,
        useNativeDriver,
      }),
      Animated.timing(wordmarkOpacity, {
        toValue: 1,
        duration: 360,
        easing: Easing.linear,
        useNativeDriver,
      }),
    ]);

    travel.start(({ finished: arrived }) => {
      if (!arrived) return;

      // Let the completed lock-up read for a beat, then hand off to the app.
      Animated.sequence([
        Animated.delay(HOLD_MS),
        Animated.timing(overlayOpacity, {
          toValue: 0,
          duration: FADE_MS,
          easing: Easing.linear,
          useNativeDriver,
        }),
      ]).start(({ finished: faded }) => {
        if (faded) setFinished(true);
      });
    });
  }, [
    ready,
    useNativeDriver,
    travelX,
    travelY,
    logoOpacity,
    wordmarkOpacity,
    overlayOpacity,
  ]);

  if (finished) return null;

  return (
    <Animated.View
      style={[styles.overlay, { opacity: overlayOpacity }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.brandRow}>
        <Animated.Text
          style={[styles.wordmark, { fontSize: wordmarkSize, opacity: wordmarkOpacity }]}
        >
          kalquira
        </Animated.Text>
        <Animated.View
          ref={logoRef}
          onLayout={handleLayout}
          style={[
            styles.logoSlot,
            {
              width: logoSize,
              height: logoSize,
              opacity: logoOpacity,
              transform: [{ translateX: travelX }, { translateY: travelY }],
            },
          ]}
        >
          <Image
            source={require('../../assets/icon.png')}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="kalquira app logo"
          />
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    zIndex: 1000,
    elevation: 1000,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  wordmark: {
    fontWeight: '900',
    color: colors.ink,
    includeFontPadding: false,
  },
  logoSlot: {
    justifyContent: 'center',
  },
  logo: {
    width: '100%',
    height: '100%',
  },
});
