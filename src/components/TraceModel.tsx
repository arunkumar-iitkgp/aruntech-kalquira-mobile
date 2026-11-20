import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path, Polygon, Text as SvgText } from 'react-native-svg';
import type { TraceItem } from '@/data/tracing';
import {
  arrowPoints,
  markerPosition,
  pointsToPath,
  slicePath,
} from '@/lib/tracePath';
import { colors } from '@/theme';

type TraceModelProps = {
  item: TraceItem;
  accent: string;
  /** Size of the square model box. */
  size: number;
  /** Called once the last stroke of the model has been drawn. */
  onDrawn?: () => void;
};

/** ~30 frames a second is plenty for a small drawing and easy on old phones. */
const FRAME_MS = 33;
/** Breather between two strokes, so the child can see where the next one starts. */
const STROKE_GAP = 140;

type TimelineEntry = { start: number; duration: number };

/** Stroke length → how long the pen takes, in milliseconds. */
function buildTimeline(item: TraceItem): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  let cursor = 0;

  for (const stroke of item.strokes) {
    const duration = Math.min(760, Math.max(300, 240 + stroke.points.length * 7));
    entries.push({ start: cursor, duration });
    cursor += duration + STROKE_GAP;
  }

  return entries;
}

/** Which stroke the pen is on, and how far through it. */
function penAt(timeline: TimelineEntry[], elapsed: number) {
  for (let index = 0; index < timeline.length; index += 1) {
    const { start, duration } = timeline[index];
    if (elapsed < start + duration) {
      return { index, fraction: Math.min(1, Math.max(0, (elapsed - start) / duration)) };
    }
  }
  return { index: Math.max(0, timeline.length - 1), fraction: 1 };
}

/**
 * The fully drawn reference character at the top of the practice sheet.
 *
 * It draws itself with a pen: one stroke at a time, in writing order, with the
 * stroke number lit up and an arrow heading the pen. When the character is
 * complete the parent hears about it and can read the picture word out loud.
 *
 * The parent mounts a fresh model (new `key`) to draw the character again.
 */
export function TraceModel({ item, accent, size, onDrawn }: TraceModelProps) {
  const [elapsed, setElapsed] = useState(0);
  const announcedRef = useRef(false);

  const timeline = buildTimeline(item);
  const last = timeline[timeline.length - 1];
  const total = last ? last.start + last.duration : 0;
  const drawn = total > 0 && elapsed >= total;
  const pen = penAt(timeline, elapsed);

  useEffect(() => {
    if (total === 0) return;

    let frame = 0;
    let startedAt = 0;
    let paintedAt = 0;
    let cancelled = false;

    const tick = (now: number) => {
      if (cancelled) return;
      if (startedAt === 0) startedAt = now;
      const next = now - startedAt;

      if (next - paintedAt >= FRAME_MS || next >= total) {
        paintedAt = Math.min(next, total);
        setElapsed(Math.min(next, total));
      }

      if (next < total) frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [total]);

  useEffect(() => {
    if (!drawn || announcedRef.current) return;
    announcedRef.current = true;
    onDrawn?.();
  }, [drawn, onDrawn]);

  const activePoints = item.strokes[pen.index]?.points ?? [];
  const partial = drawn ? [] : slicePath(activePoints, pen.fraction);
  const penPath = partial.length > 1 ? pointsToPath(partial) : '';
  const penTip = partial[partial.length - 1];
  const penAngle =
    partial.length >= 2
      ? Math.atan2(
          partial[partial.length - 1].y - partial[partial.length - 2].y,
          partial[partial.length - 1].x - partial[partial.length - 2].x,
        )
      : null;

  return (
    <View style={[styles.box, { width: size, height: size }]}>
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

        {/* Strokes still to come: a faint dotted preview of the whole character. */}
        {item.strokes.map((stroke, index) =>
          drawn || index <= pen.index ? null : (
            <Path
              key={`ghost-${index}`}
              d={stroke.d}
              fill="none"
              stroke="#DED6C6"
              strokeOpacity={0.85}
              strokeWidth={6}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="2 5"
            />
          ),
        )}

        {/* Finished strokes: solid ink, in writing order. */}
        {item.strokes.map((stroke, index) => {
          if (!drawn && index >= pen.index) return null;
          return (
            <Path
              key={`ink-${index}`}
              d={stroke.d}
              fill="none"
              stroke={accent}
              strokeOpacity={0.9}
              strokeWidth={8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}

        {/* The stroke the pen is on right now, growing as the pen moves. */}
        {penPath ? (
          <Path
            d={penPath}
            fill="none"
            stroke={accent}
            strokeOpacity={0.95}
            strokeWidth={8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}

        {/* Stroke numbers, like the ones printed in a workbook. */}
        {item.strokes.map((stroke, index) => {
          const marker = markerPosition(stroke);
          const active = !drawn && index === pen.index;
          return (
            <Circle
              key={`marker-${index}`}
              cx={marker.x}
              cy={marker.y}
              r={active ? 5.4 : 4.4}
              fill={active ? accent : '#FFFFFF'}
              stroke={active ? accent : '#C9BFA9'}
              strokeWidth={1.2}
            />
          );
        })}
        {item.strokes.map((stroke, index) => {
          const marker = markerPosition(stroke);
          const active = !drawn && index === pen.index;
          return (
            <SvgText
              key={`marker-num-${index}`}
              x={marker.x}
              y={marker.y + 2.1}
              fill={active ? '#FFFFFF' : '#9A9080'}
              fontSize={active ? 6.2 : 5.4}
              fontWeight="800"
              textAnchor="middle"
            >
              {index + 1}
            </SvgText>
          );
        })}

        {/* Pen tip with a soft glow and the direction it is heading. */}
        {!drawn && penTip ? (
          <>
            <Circle cx={penTip.x} cy={penTip.y} r={9} fill={accent} opacity={0.16} />
            <Circle
              cx={penTip.x}
              cy={penTip.y}
              r={4.4}
              fill="#FFFFFF"
              stroke={accent}
              strokeWidth={2}
            />
            {penAngle !== null && pen.fraction > 0.08 && pen.fraction < 0.92 ? (
              <Polygon points={arrowPoints(penTip, penAngle, 5.2)} fill={accent} opacity={0.9} />
            ) : null}
          </>
        ) : null}
      </Svg>

      {drawn ? (
        <View style={[styles.doneRing, { borderColor: accent }]} pointerEvents="none" />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: 22,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: '#EFE6D6',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneRing: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 22,
    borderWidth: 2,
    opacity: 0.5,
  },
});
