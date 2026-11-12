/**
 * Small SVG-path engine for the tracing module.
 *
 * The practice characters are stored as absolute SVG path data in a 100 × 100
 * box (M, L, Q and C only). The same strokes are used twice:
 *
 *  - rendered as the dotted guide the child follows, and
 *  - sampled into closely spaced points so a finger stroke can be checked
 *    against the real pen path (direction included).
 *
 * Keeping one source for both means the guide on screen is exactly what the
 * checker expects; they can never drift apart.
 */
export type TracePoint = { x: number; y: number };

export type PathCommand =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | { type: 'Q'; cx: number; cy: number; x: number; y: number }
  | { type: 'C'; c1x: number; c1y: number; c2x: number; c2y: number; x: number; y: number };

const IS_NUMBER = /^-?\d*\.?\d+$/;
const TOKEN = /[A-Za-z]|-?\d*\.?\d+/g;

/** Parses the absolute M/L/Q/C paths used by the practice data. */
export function parsePath(d: string): PathCommand[] {
  const tokens = d.match(TOKEN) ?? [];
  const commands: PathCommand[] = [];
  let index = 0;
  let command: 'M' | 'L' | 'Q' | 'C' | null = null;

  const number = () => {
    const value = Number(tokens[index]);
    index += 1;
    if (!Number.isFinite(value)) throw new Error(`Bad tracing path: ${d}`);
    return value;
  };

  while (index < tokens.length) {
    const token = tokens[index];
    if (!IS_NUMBER.test(token)) {
      const letter = token.toUpperCase();
      index += 1;
      if (letter === 'Z') {
        command = null;
        continue;
      }
      if (letter !== 'M' && letter !== 'L' && letter !== 'Q' && letter !== 'C') {
        throw new Error(`Unsupported tracing command "${token}" in ${d}`);
      }
      command = letter;
      continue;
    }

    if (command === 'M' || command === 'L') {
      const x = number();
      const y = number();
      commands.push({ type: command, x, y });
      // Numbers after a moveto are implicit linetos, as in the SVG spec.
      command = 'L';
    } else if (command === 'Q') {
      const cx = number();
      const cy = number();
      const x = number();
      const y = number();
      commands.push({ type: 'Q', cx, cy, x, y });
    } else if (command === 'C') {
      const c1x = number();
      const c1y = number();
      const c2x = number();
      const c2y = number();
      const x = number();
      const y = number();
      commands.push({ type: 'C', c1x, c1y, c2x, c2y, x, y });
    } else {
      // Coordinates before any command: nothing sensible to draw.
      index += 1;
    }
  }

  if (commands.length === 0) throw new Error(`Empty tracing path: ${d}`);
  return commands;
}

/** Rounds away float noise so React Native's SVG parser stays happy. */
const fmt = (value: number) => String(Math.round(value * 100) / 100);

export function serializePath(commands: PathCommand[]): string {
  return commands
    .map((command) => {
      switch (command.type) {
        case 'M':
        case 'L':
          return `${command.type} ${fmt(command.x)} ${fmt(command.y)}`;
        case 'Q':
          return `Q ${fmt(command.cx)} ${fmt(command.cy)} ${fmt(command.x)} ${fmt(command.y)}`;
        default:
          return `C ${fmt(command.c1x)} ${fmt(command.c1y)} ${fmt(command.c2x)} ${fmt(
            command.c2y,
          )} ${fmt(command.x)} ${fmt(command.y)}`;
      }
    })
    .join(' ');
}

/** Applies a coordinate map to every point of a path (used to shrink digits). */
export function mapPath(
  commands: PathCommand[],
  map: (x: number, y: number) => TracePoint,
): PathCommand[] {
  return commands.map((command) => {
    switch (command.type) {
      case 'M':
      case 'L': {
        const point = map(command.x, command.y);
        return { type: command.type, x: point.x, y: point.y };
      }
      case 'Q': {
        const control = map(command.cx, command.cy);
        const end = map(command.x, command.y);
        return { type: 'Q', cx: control.x, cy: control.y, x: end.x, y: end.y };
      }
      default: {
        const c1 = map(command.c1x, command.c1y);
        const c2 = map(command.c2x, command.c2y);
        const end = map(command.x, command.y);
        return {
          type: 'C',
          c1x: c1.x,
          c1y: c1.y,
          c2x: c2.x,
          c2y: c2.y,
          x: end.x,
          y: end.y,
        };
      }
    }
  });
}

const distance = (a: TracePoint, b: TracePoint) => Math.hypot(a.x - b.x, a.y - b.y);

const clampSteps = (length: number, step: number) =>
  Math.min(80, Math.max(4, Math.ceil(length / step)));

/**
 * Turns a path into points roughly `step` units apart. Straight segments are
 * sampled too, so the finger checker sees the whole pen path and not only the
 * corner points.
 */
export function samplePath(commands: PathCommand[], step = 2): TracePoint[] {
  const points: TracePoint[] = [];
  let current: TracePoint = { x: 0, y: 0 };

  const push = (point: TracePoint) => {
    const last = points[points.length - 1];
    if (last && distance(last, point) < 0.05) return;
    points.push(point);
  };

  for (const command of commands) {
    if (command.type === 'M') {
      current = { x: command.x, y: command.y };
      push(current);
    } else if (command.type === 'L') {
      const end = { x: command.x, y: command.y };
      const steps = Math.max(1, Math.ceil(distance(current, end) / step));
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        push({
          x: current.x + (end.x - current.x) * t,
          y: current.y + (end.y - current.y) * t,
        });
      }
      current = end;
    } else if (command.type === 'Q') {
      const control = { x: command.cx, y: command.cy };
      const end = { x: command.x, y: command.y };
      const steps = clampSteps(distance(current, control) + distance(control, end), step);
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        const inv = 1 - t;
        push({
          x: inv * inv * current.x + 2 * inv * t * control.x + t * t * end.x,
          y: inv * inv * current.y + 2 * inv * t * control.y + t * t * end.y,
        });
      }
      current = end;
    } else {
      const c1 = { x: command.c1x, y: command.c1y };
      const c2 = { x: command.c2x, y: command.c2y };
      const end = { x: command.x, y: command.y };
      const steps = clampSteps(
        distance(current, c1) + distance(c1, c2) + distance(c2, end),
        step,
      );
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        const inv = 1 - t;
        push({
          x: inv ** 3 * current.x + 3 * inv * inv * t * c1.x + 3 * inv * t * t * c2.x + t ** 3 * end.x,
          y: inv ** 3 * current.y + 3 * inv * inv * t * c1.y + 3 * inv * t * t * c2.y + t ** 3 * end.y,
        });
      }
      current = end;
    }

  }

  return points;
}

/** Turns the finger's own points into an SVG path for the ink trail. */
export function pointsToPath(points: TracePoint[]): string {
  if (points.length === 0) return '';
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${fmt(point.x)} ${fmt(point.y)}`)
    .join(' ');
}

/**
 * Nearest point on the guide at or slightly ahead of `fromIndex`.
 *
 * Searching only forward is what enforces the direction of the stroke: a child
 * who draws a letter backwards collects no progress and is asked to come back
 * to the numbered start dot.
 */
export function advanceAlongPath(
  points: TracePoint[],
  point: TracePoint,
  fromIndex: number,
  tolerance: number,
  window = 10,
): { index: number; distance: number; matched: boolean } {
  if (points.length === 0) return { index: 0, distance: Infinity, matched: false };

  const start = Math.max(0, Math.min(fromIndex, points.length - 1));
  const end = Math.min(points.length - 1, start + window);
  let bestIndex = start;
  let best = Infinity;

  for (let index = start; index <= end; index += 1) {
    const value = distance(points[index], point);
    if (value < best) {
      best = value;
      bestIndex = index;
    }
  }

  return { index: bestIndex, distance: best, matched: best <= tolerance };
}

/** Point and heading partway along a stroke, used to place the direction arrow. */
export function directionalArrow(points: TracePoint[], progress = 0.16) {
  if (points.length < 2) return null;
  const at = Math.min(points.length - 2, Math.max(1, Math.round((points.length - 1) * progress)));
  const from = points[at];
  const to = points[Math.min(points.length - 1, at + 3)];
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  return { point: from, angle };
}

/** The first `fraction` of a sampled path, used by the model's pen animation. */
export function slicePath(points: TracePoint[], fraction: number): TracePoint[] {
  if (points.length <= 2) return points.slice();
  const clamped = Math.min(1, Math.max(0, fraction));
  const count = Math.min(points.length, Math.max(2, Math.ceil(points.length * clamped)));
  return points.slice(0, count);
}

/**
 * Places the numbered start dot just before the stroke, out of its own way, so
 * the number never sits on top of the dotted line.
 */
export function markerPosition(stroke: {
  points: TracePoint[];
  start: TracePoint;
}): TracePoint {
  const ahead = stroke.points[Math.min(stroke.points.length - 1, 4)] ?? stroke.start;
  let dx = ahead.x - stroke.start.x;
  let dy = ahead.y - stroke.start.y;
  const length = Math.hypot(dx, dy) || 1;
  dx /= length;
  dy /= length;

  return {
    x: Math.min(93, Math.max(7, stroke.start.x - dx * 8)),
    y: Math.min(93, Math.max(7, stroke.start.y - dy * 8)),
  };
}

/** Triangle pointing along the stroke, as SVG polygon points. */
export function arrowPoints(center: TracePoint, angle: number, size = 4.8): string {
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
