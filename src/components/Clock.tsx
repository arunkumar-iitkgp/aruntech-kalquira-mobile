import Svg, { Circle, G, Line, Text as SvgText } from 'react-native-svg';
import { colors } from '@/theme';

const CENTER = 100;
const HIGHLIGHT_FILL = colors.primarySoft;
const HIGHLIGHT_TEXT = colors.clay;

/** Maps a clock angle (0° = 12 o'clock, clockwise) to a point on the dial. */
function pointOnDial(radius: number, angleDegrees: number) {
  const radians = ((angleDegrees - 90) * Math.PI) / 180;
  return {
    x: CENTER + radius * Math.cos(radians),
    y: CENTER + radius * Math.sin(radians),
  };
}

const HOURS = Array.from({ length: 12 }, (_, index) => index + 1);

export function Clock({
  hour,
  minute = 0,
  size = 300,
  minuteOnly = false,
}: {
  hour: number;
  minute?: number;
  size?: number;
  /** Hide the hour hand so the child reads only the minute hand. */
  minuteOnly?: boolean;
}) {
  // 12 o'clock is 0 and 13:00 is 1 on a 12-hour dial.
  const displayHour = ((hour % 12) + 12) % 12;
  const hourAngle = displayHour * 30 + minute * 0.5;
  const minuteAngle = minute * 6;

  const hourHand = pointOnDial(48, hourAngle);
  const minuteHand = pointOnDial(72, minuteAngle);

  // The minute hand lands on a number every 5 minutes; highlight that one.
  const highlightedNumber = minute % 5 === 0 ? (minute === 0 ? 12 : minute / 5) : null;

  return (
    <Svg width={size} height={size} viewBox="0 0 200 200">
      <Circle
        cx={CENTER}
        cy={CENTER}
        r={92}
        fill={colors.card}
        stroke={colors.ink}
        strokeWidth={3}
      />

      {HOURS.map((hourMark) => {
        const angle = hourMark * 30;
        const inner = pointOnDial(82, angle);
        const outer = pointOnDial(88, angle);
        return (
          <Line
            key={`tick-${hourMark}`}
            x1={inner.x}
            y1={inner.y}
            x2={outer.x}
            y2={outer.y}
            stroke={colors.muted}
            strokeWidth={2}
            strokeLinecap="round"
          />
        );
      })}

      <Line
        x1={CENTER}
        y1={CENTER}
        x2={minuteHand.x}
        y2={minuteHand.y}
        stroke={colors.clay}
        strokeWidth={4}
        strokeLinecap="round"
      />
      {minuteOnly ? null : (
        <Line
          x1={CENTER}
          y1={CENTER}
          x2={hourHand.x}
          y2={hourHand.y}
          stroke={colors.ink}
          strokeWidth={7}
          strokeLinecap="round"
        />
      )}
      <Circle cx={CENTER} cy={CENTER} r={6} fill={colors.ink} />
      <Circle cx={CENTER} cy={CENTER} r={2.5} fill={colors.card} />

      {/* Numbers sit above the hands so the highlighted one stays readable. */}
      {HOURS.map((hourMark) => {
        const position = pointOnDial(70, hourMark * 30);
        const highlighted = hourMark === highlightedNumber;
        return (
          <G key={`hour-${hourMark}`}>
            {highlighted ? (
              <Circle cx={position.x} cy={position.y} r={13} fill={HIGHLIGHT_FILL} />
            ) : null}
            <SvgText
              x={position.x}
              y={position.y + 7}
              fontSize={20}
              fontWeight={highlighted ? '900' : '800'}
              fill={highlighted ? HIGHLIGHT_TEXT : colors.ink}
              textAnchor="middle"
            >
              {hourMark}
            </SvgText>
          </G>
        );
      })}
    </Svg>
  );
}
