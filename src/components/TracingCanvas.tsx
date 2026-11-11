import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Path, Polygon, Text as SvgText } from 'react-native-svg';
import type { TraceItem, TraceStroke } from '@/data/tracing';
import {
  advanceAlongPath,
  directionalArrow,
  pointsToPath,
  type TracePoint,
} from '@/lib/tracePath';
import { colors } from '@/theme';

type TracingCanvasProps = {
  item: TraceItem;
  /** How many strokes of this character are already done. */
  completed: number;
  accent: string;
  onStrokeComplete: (index: number) => void;
  onHint: (text: string) => void;
};

/** How close to the green dot a stroke has to begin. */
const START_TOLERANCE = 20;
/** How far from the dotted line a finger may wander and still count. */
const STROKE_TOLERANCE = 10;
/** Share of the stroke that has to be traced before it is accepted. */
const COMPLETE_AT = 0.8;
/** How many sampled points ahead the finger may skip in one move. */
const SAMPLE_WINDOW = 12;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Places the numbered start dot just before the stroke, out of its own way. */
function markerPosition(stroke: TraceStroke): TracePoint {
  const ahead = stroke.points[Math.min(stroke.points.length - 1, 4)];
  let dx = ahead.x - stroke.start.x;
  let dy = ahead.y - stroke.start.y;
  const length = Math.hypot(dx, dy) || 1;
  dx /= length;
  dy /= length;

  return {
    x: clamp(stroke.start.x - dx * 8, 7, 93),
    y: clamp(stroke.start.y - dy * 8, 7, 93),
  };
}

function arrowPoints(center: TracePoint, angle: number): string {
  const size = 4.8;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tip = { x: center.x + cos * size, y: center.y + sin * size };
  const base = { x: center.x - cos * size * 0.85, y: center.y - sin * size * 0.85 };
  const left = { x: base.x - sin * size * 0.7, y: base.y + cos * size * 0.7 };
  const right = { x: base.x + sin * size * 0.7, y: base.y - cos * size * 0.7 };

  return [tip, left, right]
    .map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(' ');
}

/**
 * Touch canvas with the dotted guide, numbered start dots, direction arrow and
 * live stroke checking.
 *
 * The child has to start near dot 1, then travel along the dotted line in the
 * arrow's direction. Progress only moves forward, so tracing a letter backwards
 * is not accepted; wobbling either side of the line is fine.
 *
 * The parent gives this component a new `key` for every character, completed
 * stroke and Clear, so a fresh canvas starts from a blank trail.
 */
export function TracingCanvas({
  item,
  completed,
  accent,
  onStrokeComplete,
  onHint,
}: TracingCanvasProps) {
  const [size, setSize] = useState(0);
  const [trail, setTrail] = useState<TracePoint[]>([]);
  const [progress, setProgress] = useState(0);

  const sizeRef = useRef(0);
  const matchedRef = useRef(0);
  const wrongStartRef = useRef(false);
  const finishedRef = useRef(false);
  const lastPointRef = useRef<TracePoint | null>(null);

  const activeStroke = completed < item.strokes.length ? item.strokes[completed] : null;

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
      START_TOLERANCE,
      SAMPLE_WINDOW,
    );
    const lastIndex = activeStroke.points.length - 1;
    const allowedStart = Math.max(2, Math.floor(lastIndex * 0.15));
    wrongStartRef.current = !startStep.matched || startStep.index > allowedStart;

    if (wrongStartRef.current) onHint('Start at the green dot.');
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
        START_TOLERANCE;
      if (!returned) return;
      wrongStartRef.current = false;
      matchedRef.current = 0;
      onHint("That's it! Follow the dotted line.");
    }

    const step = advanceAlongPath(
      activeStroke.points,
      point,
      matchedRef.current,
      STROKE_TOLERANCE,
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
    const total = activeStroke.points.length - 1;
    const coverage = total > 0 ? step.index / total : 1;
    setProgress(coverage);

    if (coverage >= COMPLETE_AT) {
      finishedRef.current = true;
      setProgress(1);
      onStrokeComplete(completed);
    }
  };

  const end = () => {
    if (finishedRef.current) {
      finishedRef.current = false;
      return;
    }

    const total = Math.max(1, (activeStroke?.points.length ?? 1) - 1);
    const covered = matchedRef.current / total;
    if (covered >= 0.35) onHint('So close! Trace all the way to the end.');
    else if (covered > 0) onHint('Try again from the green dot.');

    matchedRef.current = 0;
    wrongStartRef.current = false;
    lastPointRef.current = null;
    setTrail([]);
    setProgress(0);
  };

  const markers = useMemo(
    () =>
      item.strokes.map((stroke) => ({
        position: markerPosition(stroke),
        start: stroke.start,
      })),
    [item],
  );

  const arrow = useMemo(() => {
    if (!activeStroke) return null;
    const guide = directionalArrow(activeStroke.points, 0.18);
    if (!guide) return null;
    return arrowPoints(guide.point, guide.angle);
  }, [activeStroke]);

  const trailPath = trail.length > 1 ? pointsToPath(trail) : '';

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`Tracing canvas for ${item.caption}. ${
        activeStroke
          ? `Stroke ${completed + 1} of ${item.strokes.length}.`
          : 'All strokes traced.'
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

          {/* Dotted guides: green once traced, bright for the stroke in play. */}
          {item.strokes.map((stroke, index) => {
            const done = index < completed;
            const active = index === completed;
            return (
              <Path
                key={`stroke-${index}`}
                d={stroke.d}
                fill="none"
                stroke={done ? colors.good : active ? accent : colors.muted}
                strokeOpacity={done ? 0.75 : active ? 0.55 : 0.3}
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
          {markers.map((marker, index) => {
            if (index < completed) return null;
            const active = index === completed;
            return (
              <Circle
                key={`dot-${index}`}
                cx={marker.position.x}
                cy={marker.position.y}
                r={active ? 6 : 4.6}
                fill={active ? colors.good : '#FFFFFF'}
                stroke={active ? '#FFFFFF' : accent}
                strokeWidth={active ? 1.6 : 1.2}
              />
            );
          })}
          {markers.map((marker, index) => {
            if (index < completed) return null;
            const active = index === completed;
            return (
              <SvgText
                key={`num-${index}`}
                x={marker.position.x}
                y={marker.position.y + 2.2}
                fill={active ? '#FFFFFF' : accent}
                fontSize={active ? 6.4 : 5.6}
                fontWeight="800"
                textAnchor="middle"
              >
                {index + 1}
              </SvgText>
            );
          })}

          {/* Direction arrow on the stroke being traced. */}
          {arrow ? <Polygon points={arrow} fill={accent} opacity={0.95} /> : null}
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
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  progressTrack: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 10,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.line,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
});
