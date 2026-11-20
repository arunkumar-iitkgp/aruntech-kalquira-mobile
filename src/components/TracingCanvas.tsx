import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Svg, { Circle, Line, Path, Polygon, Text as SvgText } from 'react-native-svg';
import type { TraceItem } from '@/data/tracing';
import {
  advanceAlongPath,
  arrowPoints,
  directionalArrow,
  markerPosition,
  pointsToPath,
  type TracePoint,
} from '@/lib/tracePath';
import { colors } from '@/theme';

type TracingCanvasProps = {
  item: TraceItem;
  accent: string;
  /** Called after each stroke is accepted. */
  onStroke?: (index: number, total: number) => void;
  /** Called when the last stroke of the character has been accepted. */
  onComplete?: () => void;
  onHint?: (text: string) => void;
  /** Read out by screen readers, e.g. "Box 2". */
  label?: string;
};

/** How far from the dotted line a finger may wander and still count. */
const strokeTolerance = (size: number) => Math.min(16, Math.max(9, 1400 / Math.max(size, 1)));
/** How close to the green dot a stroke has to begin. */
const startTolerance = (size: number) => Math.min(28, Math.max(16, 2200 / Math.max(size, 1)));
/** Share of the stroke that has to be traced before it is accepted. */
const COMPLETE_AT = 0.8;
/** How many sampled points ahead the finger may skip in one move. */
const SAMPLE_WINDOW = 12;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Start-dot size, grown a little in the small repetition boxes. */
const dotRadius = (size: number) => Math.min(7, Math.max(4.6, 720 / Math.max(size, 1)));

type Burst = { key: number; x: number; y: number };

/**
 * Sparkles that pop where a stroke ended and then fade away.
 *
 * Plain React Native animations only: no Skia, no extra native code, and it
 * behaves the same on phones, tablets and the web.
 */
function SparkleBurst({ burst, size }: { burst: Burst; size: number }) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 700,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [progress]);

  const pieces = [
    { emoji: '✨', dx: -1, dy: -1 },
    { emoji: '⭐', dx: 1, dy: -1.1 },
    { emoji: '✨', dx: -0.9, dy: 1 },
    { emoji: '💫', dx: 1.1, dy: 0.9 },
  ];

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((piece, index) => {
        const travel = size * 0.34;
        return (
          <Animated.View
            key={`sparkle-${index}`}
            style={{
              position: 'absolute',
              left: (burst.x / 100) * size - 9,
              top: (burst.y / 100) * size - 9,
              opacity: progress.interpolate({
                inputRange: [0, 0.15, 0.7, 1],
                outputRange: [0, 1, 1, 0],
              }),
              transform: [
                {
                  translateX: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, piece.dx * travel * (0.7 + index * 0.1)],
                  }),
                },
                {
                  translateY: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, piece.dy * travel * (0.7 + index * 0.1)],
                  }),
                },
                {
                  scale: progress.interpolate({
                    inputRange: [0, 0.25, 1],
                    outputRange: [0.4, 1.15, 0.85],
                  }),
                },
              ],
            }}
          >
            <Text style={{ fontSize: Math.max(13, size * 0.11) }}>{piece.emoji}</Text>
          </Animated.View>
        );
      })}
    </View>
  );
}

/**
 * One practice box: the dotted character, numbered start dots, a direction
 * arrow and live stroke checking.
 *
 * The child has to start near dot 1, then travel along the dotted line in the
 * arrow's direction. Progress only moves forward, so tracing a letter backwards
 * is not accepted; wobbling either side of the line is fine. Accepted strokes
 * stay printed in the box, so the character builds up one stroke at a time.
 *
 * The parent gives this component a new `key` for every character and every
 * Clear, so a fresh box starts from a blank sheet.
 */
export function TracingCanvas({
  item,
  accent,
  onStroke,
  onComplete,
  onHint,
  label,
}: TracingCanvasProps) {
  const [size, setSize] = useState(0);
  const [trail, setTrail] = useState<TracePoint[]>([]);
  const [progress, setProgress] = useState(0);
  const [completed, setCompleted] = useState(0);
  const [burst, setBurst] = useState<Burst | null>(null);

  const sizeRef = useRef(0);
  const matchedRef = useRef(0);
  const wrongStartRef = useRef(false);
  const finishedRef = useRef(false);
  const lastPointRef = useRef<TracePoint | null>(null);

  const total = item.strokes.length;
  const activeStroke = completed < total ? item.strokes[completed] : null;

  // Sparkles clean themselves up; nothing to tap.
  useEffect(() => {
    if (!burst) return;
    const timer = setTimeout(() => setBurst(null), 800);
    return () => clearTimeout(timer);
  }, [burst]);

  const toPoint = (event: GestureResponderEvent): TracePoint => {
    const width = sizeRef.current || 1;
    return {
      x: clamp((event.nativeEvent.locationX / width) * 100, 0, 100),
      y: clamp((event.nativeEvent.locationY / width) * 100, 0, 100),
    };
  };

  const begin = (point: TracePoint) => {
    if (!activeStroke || finishedRef.current) return;

    matchedRef.current = 0;
    lastPointRef.current = point;

    // The first touch has to be on the numbered dot, not somewhere near the
    // middle or the end. The percentage guard matters for short strokes such as
    // the crossbar of A, where the end sits within finger reach of the start.
    const startStep = advanceAlongPath(
      activeStroke.points,
      point,
      0,
      startTolerance(sizeRef.current),
      SAMPLE_WINDOW,
    );
    const lastIndex = activeStroke.points.length - 1;
    const allowedStart = Math.max(2, Math.floor(lastIndex * 0.15));
    wrongStartRef.current = !startStep.matched || startStep.index > allowedStart;

    if (wrongStartRef.current) onHint?.('Start at the green dot.');
    setTrail([point]);
    setProgress(0);
  };

  const move = (point: TracePoint) => {
    if (!activeStroke || finishedRef.current) return;

    const previousPoint = lastPointRef.current;
    lastPointRef.current = point;

    setTrail((previous) => {
      const last = previous[previous.length - 1];
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < 0.6) return previous;
      return previous.length > 400 ? [...previous.slice(-400), point] : [...previous, point];
    });

    if (wrongStartRef.current) {
      const returned =
        Math.hypot(point.x - activeStroke.start.x, point.y - activeStroke.start.y) <=
        startTolerance(sizeRef.current);
      if (!returned) return;
      wrongStartRef.current = false;
      matchedRef.current = 0;
      onHint?.("That's it! Follow the dotted line.");
    }

    const step = advanceAlongPath(
      activeStroke.points,
      point,
      matchedRef.current,
      strokeTolerance(sizeRef.current),
      SAMPLE_WINDOW,
    );
    if (!step.matched) return;

    // Moving against the arrow keeps the finger on the line but earns no
    // progress, so a letter traced backwards is never accepted.
    if (previousPoint && step.index > matchedRef.current) {
      const from = activeStroke.points[Math.max(0, step.index - 2)];
      const to = activeStroke.points[
        Math.min(activeStroke.points.length - 1, step.index + 2)
      ];
      const dot =
        (to.x - from.x) * (point.x - previousPoint.x) +
        (to.y - from.y) * (point.y - previousPoint.y);
      if (dot <= 0) return;
    }

    matchedRef.current = step.index;
    const strokeTotal = activeStroke.points.length - 1;
    const coverage = strokeTotal > 0 ? step.index / strokeTotal : 1;
    setProgress(coverage);

    if (coverage >= COMPLETE_AT) {
      finishedRef.current = true;
      setProgress(1);
      setTrail([]);
      setCompleted(completed + 1);
      setBurst({ key: Date.now(), x: point.x, y: point.y });
      onStroke?.(completed, total);
      if (completed + 1 >= total) onComplete?.();
    }
  };

  const end = () => {
    if (finishedRef.current) {
      finishedRef.current = false;
      return;
    }

    const strokeTotal = Math.max(1, (activeStroke?.points.length ?? 1) - 1);
    const covered = matchedRef.current / strokeTotal;
    if (covered >= 0.35) onHint?.('So close! Trace all the way to the end.');
    else if (covered > 0) onHint?.('Try again from the green dot.');

    matchedRef.current = 0;
    wrongStartRef.current = false;
    lastPointRef.current = null;
    setTrail([]);
    setProgress(0);
  };

  const arrow = activeStroke ? directionalArrow(activeStroke.points, 0.18) : null;
  const trailPath = trail.length > 1 ? pointsToPath(trail) : '';
  const radius = dotRadius(size);

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`${label ? `${label}. ` : ''}Tracing box for ${item.caption}. ${
        activeStroke ? `Stroke ${completed + 1} of ${total}.` : 'All strokes traced.'
      }`}
      style={styles.wrapper}
      onLayout={(event) => {
        const width = event.nativeEvent.layout.width;
        sizeRef.current = width;
        setSize(width);
      }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event) => begin(toPoint(event))}
      onResponderMove={(event) => move(toPoint(event))}
      onResponderRelease={end}
      onResponderTerminate={end}
    >
      {size > 0 ? (
        <Svg width={size} height={size} viewBox="0 0 100 100">
          {/* Workbook writing lines. The baseline is solid. */}
          {item.guideLines.map((y) => (
            <Line
              key={`guide-${y}`}
              x1={6}
              y1={y}
              x2={94}
              y2={y}
              stroke={y === 86 ? '#DCD3C2' : '#EBE4D6'}
              strokeWidth={0.9}
              strokeDasharray={y === 86 ? undefined : '2 3'}
            />
          ))}

          {/* Dotted guides: printed once accepted, bright for the stroke in play. */}
          {item.strokes.map((stroke, index) => {
            const done = index < completed;
            const active = index === completed;
            return (
              <Path
                key={`stroke-${index}`}
                d={stroke.d}
                fill="none"
                stroke={done || active ? accent : colors.muted}
                strokeOpacity={done ? 0.9 : active ? 0.55 : 0.28}
                strokeWidth={done ? 8 : 7}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={done ? undefined : '2.5 4.5'}
              />
            );
          })}

          {/* The child's own stroke, drawn as it happens. */}
          {trailPath ? (
            <Path
              d={trailPath}
              fill="none"
              stroke={accent}
              strokeOpacity={0.9}
              strokeWidth={8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {/* Numbered start dots, one per stroke. */}
          {item.strokes.map((stroke, index) => {
            if (index < completed) return null;
            const marker = markerPosition(stroke);
            const active = index === completed;
            const dot = active ? radius * 1.25 : radius;
            return (
              <Circle
                key={`dot-${index}`}
                cx={marker.x}
                cy={marker.y}
                r={dot}
                fill={active ? colors.good : '#FFFFFF'}
                stroke={active ? '#FFFFFF' : accent}
                strokeWidth={active ? 1.6 : 1.2}
              />
            );
          })}
          {item.strokes.map((stroke, index) => {
            if (index < completed) return null;
            const marker = markerPosition(stroke);
            const active = index === completed;
            const dot = active ? radius * 1.25 : radius;
            return (
              <SvgText
                key={`num-${index}`}
                x={marker.x}
                y={marker.y + dot * 0.38}
                fill={active ? '#FFFFFF' : accent}
                fontSize={dot * 1.25}
                fontWeight="800"
                textAnchor="middle"
              >
                {index + 1}
              </SvgText>
            );
          })}

          {/* Direction arrow on the stroke being traced. */}
          {arrow ? (
            <Polygon points={arrowPoints(arrow.point, arrow.angle)} fill={accent} opacity={0.95} />
          ) : null}
        </Svg>
      ) : null}

      {progress > 0 && progress < 1 ? (
        <View style={styles.progressTrack} pointerEvents="none">
          <View
            style={[
              styles.progressFill,
              { width: `${Math.round(progress * 100)}%`, backgroundColor: accent },
            ]}
          />
        </View>
      ) : null}

      {burst ? <SparkleBurst key={burst.key} burst={burst} size={size} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  progressTrack: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 8,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.line,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
});
