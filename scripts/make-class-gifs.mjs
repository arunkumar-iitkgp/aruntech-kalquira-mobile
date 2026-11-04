#!/usr/bin/env node
/**
 * Builds the animated class characters in `assets/classes/`.
 *
 *   node scripts/make-class-gifs.mjs
 *
 * No image libraries: shapes are rasterised here with 3x supersampling and the
 * frames are packed into a transparent GIF by `gifenc` (a dev-only dependency).
 * Everything is drawn from primitives, so the artwork is editable as code and
 * the files can be regenerated at any time.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { GIFEncoder, quantize, applyPalette } = require('gifenc');

const SIZE = 200;
const SAMPLES = 3;
const FRAMES = 30;
const DELAY_MS = 70;

const hex = (value) => [
  parseInt(value.slice(1, 3), 16),
  parseInt(value.slice(3, 5), 16),
  parseInt(value.slice(5, 7), 16),
];

const TAU = Math.PI * 2;
const clamp01 = (value) => Math.max(0, Math.min(1, value));
/** 0 → 1 between two points on the timeline, eased. */
const span = (t, from, to) => clamp01((t - from) / (to - from));
const easeOut = (v) => 1 - (1 - v) ** 3;
const easeInOut = (v) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);

/* ------------------------------------------------------------------ canvas -- */

class Raster {
  constructor(size, samples) {
    this.size = size;
    this.samples = samples;
    this.width = size * samples;
    this.height = size * samples;
    this.premultiplied = new Float32Array(this.width * this.height * 3);
    this.alpha = new Float32Array(this.width * this.height);
  }

  paint(x, y, [r, g, b], alpha) {
    const index = y * this.width + x;
    const rgb = index * 3;
    const keep = 1 - alpha;
    this.premultiplied[rgb] = r * alpha + this.premultiplied[rgb] * keep;
    this.premultiplied[rgb + 1] = g * alpha + this.premultiplied[rgb + 1] * keep;
    this.premultiplied[rgb + 2] = b * alpha + this.premultiplied[rgb + 2] * keep;
    this.alpha[index] = alpha + this.alpha[index] * keep;
  }

  /** Fills every sub-pixel inside `inside(dx, dy)` for the given box. */
  fill(box, inside, color, alpha = 1) {
    const s = this.samples;
    const rgb = typeof color === 'string' ? hex(color) : color;
    const x0 = Math.max(0, Math.floor(box[0] * s));
    const y0 = Math.max(0, Math.floor(box[1] * s));
    const x1 = Math.min(this.width - 1, Math.ceil(box[2] * s));
    const y1 = Math.min(this.height - 1, Math.ceil(box[3] * s));

    for (let y = y0; y <= y1; y += 1) {
      const dy = (y + 0.5) / s;
      for (let x = x0; x <= x1; x += 1) {
        const dx = (x + 0.5) / s;
        if (inside(dx, dy)) this.paint(x, y, rgb, alpha);
      }
    }
  }

  ellipse(cx, cy, rx, ry, color, alpha = 1) {
    this.fill(
      [cx - rx, cy - ry, cx + rx, cy + ry],
      (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1,
      color,
      alpha,
    );
  }

  ring(cx, cy, rx, ry, thickness, color, alpha = 1) {
    const innerX = Math.max(0.01, rx - thickness);
    const innerY = Math.max(0.01, ry - thickness);
    this.fill(
      [cx - rx, cy - ry, cx + rx, cy + ry],
      (x, y) =>
        ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 &&
        ((x - cx) / innerX) ** 2 + ((y - cy) / innerY) ** 2 > 1,
      color,
      alpha,
    );
  }

  poly(points, color, alpha = 1) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of points) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }

    this.fill(
      [minX, minY, maxX, maxY],
      (x, y) => {
        let inside = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
          const [xi, yi] = points[i];
          const [xj, yj] = points[j];
          if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
            inside = !inside;
          }
        }
        return inside;
      },
      color,
      alpha,
    );
  }

  rect(x, y, w, h, color, alpha = 1) {
    this.poly(
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ],
      color,
      alpha,
    );
  }

  /** Thick line, drawn as a quad turned along the segment. */
  stroke(x1, y1, x2, y2, width, color, alpha = 1) {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const nx = (Math.sin(angle) * width) / 2;
    const ny = (Math.cos(angle) * width) / 2;
    this.poly(
      [
        [x1 + nx, y1 - ny],
        [x2 + nx, y2 - ny],
        [x2 - nx, y2 + ny],
        [x1 - nx, y1 + ny],
      ],
      color,
      alpha,
    );
  }

  /** Flattens the supersampled buffer into straight RGBA bytes. */
  toRGBA() {
    const { size, samples } = this;
    const out = new Uint8ClampedArray(size * size * 4);
    const perPixel = samples * samples;

    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        let coverage = 0;
        let r = 0;
        let g = 0;
        let b = 0;

        for (let sy = 0; sy < samples; sy += 1) {
          for (let sx = 0; sx < samples; sx += 1) {
            const index = (y * samples + sy) * this.width + (x * samples + sx);
            const a = this.alpha[index];
            const rgb = index * 3;
            coverage += a;
            r += this.premultiplied[rgb];
            g += this.premultiplied[rgb + 1];
            b += this.premultiplied[rgb + 2];
          }
        }

        const target = (y * size + x) * 4;
        const alpha = coverage / perPixel;
        out[target + 3] = Math.round(alpha * 255);
        if (coverage > 0.001) {
          out[target] = Math.round(r / coverage);
          out[target + 1] = Math.round(g / coverage);
          out[target + 2] = Math.round(b / coverage);
        }
      }
    }

    return out;
  }
}

/* --------------------------------------------------------------- utilities -- */

/** Points along an ellipse, optionally only an arc. */
function ellipsePoints(cx, cy, rx, ry, from = 0, to = TAU, steps = 64) {
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = from + ((to - from) * i) / steps;
    points.push([cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry]);
  }
  return points;
}

function rotate(points, cx, cy, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return points.map(([x, y]) => {
    const dx = x - cx;
    const dy = y - cy;
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
  });
}

/** Four-pointed twinkle. */
function sparkle(cx, cy, radius, color, alpha = 1) {
  return (raster) =>
    raster.poly(
      [
        [cx, cy - radius],
        [cx + radius * 0.32, cy - radius * 0.32],
        [cx + radius, cy],
        [cx + radius * 0.32, cy + radius * 0.32],
        [cx, cy + radius],
        [cx - radius * 0.32, cy + radius * 0.32],
        [cx - radius, cy],
        [cx - radius * 0.32, cy - radius * 0.32],
      ],
      color,
      alpha,
    );
}

/** Darker/lighter version of a hex colour. */
function shade(color, amount) {
  const [r, g, b] = hex(color);
  const mix = (channel) =>
    Math.round(amount >= 0 ? channel + (255 - channel) * amount : channel * (1 + amount));
  return [mix(r), mix(g), mix(b)];
}

function groundShadow(raster, cx, cy, rx, ry, color) {
  raster.ellipse(cx, cy, rx, ry, color, 0.16);
}

/* ------------------------------------------------------------------ scenes -- */

/** Class 1: the egg wobbles, cracks and the chick pops out. */
function chickScene(raster, t, { color }) {
  const wobble = t > 0.05 && t < 0.42 ? Math.sin(t * TAU * 9) : 0;
  const shake = wobble * 3.2;
  const cx = 100 + shake;
  const rimY = 140;
  const eggCy = 128;
  const rxCm = 46;
  const ryCm = 58;
  const shell = '#FFF8EA';
  const outline = '#EEDFC7';

  groundShadow(raster, 100, 186, 42, 8, shade(color, -0.35));

  // The chick rises from inside the shell once the cap is off, then ducks back
  // down at the very end so the loop can start on a closed egg.
  const rise = easeOut(span(t, 0.42, 0.7));
  const settle = easeInOut(span(t, 0.9, 1));
  const headY = 180 - rise * 76 + settle * 108;
  const headR = 27;

  if (rise > 0.001) {
    const bodyY = headY + 36;
    raster.ellipse(cx, bodyY, 30, 30, '#FFD43B');
    raster.ellipse(cx - 27, bodyY + 4, 10, 14, '#FFE066');
    raster.ellipse(cx + 27, bodyY + 4, 10, 14, '#FFE066');
    raster.ellipse(cx, headY, headR, headR, '#FFD43B');
    raster.poly(
      [
        [cx - 4, headY - headR + 2],
        [cx + 1, headY - headR - 8],
        [cx + 6, headY - headR + 3],
      ],
      '#FFC300',
    );

    const blink = t > 0.88 && t < 0.94;
    if (blink) {
      raster.stroke(cx - 12, headY - 3, cx - 4, headY - 3, 2.6, '#5C3A00');
      raster.stroke(cx + 4, headY - 3, cx + 12, headY - 3, 2.6, '#5C3A00');
    } else {
      raster.ellipse(cx - 8, headY - 4, 3.8, 4.6, '#3B2A12');
      raster.ellipse(cx + 8, headY - 4, 3.8, 4.6, '#3B2A12');
      raster.ellipse(cx - 9.4, headY - 5.8, 1.4, 1.5, '#FFFFFF');
      raster.ellipse(cx + 6.6, headY - 5.8, 1.4, 1.5, '#FFFFFF');
    }

    raster.poly(
      [
        [cx - 5, headY + 7],
        [cx + 5, headY + 7],
        [cx, headY + 14],
      ],
      '#F76707',
    );
    raster.ellipse(cx - 17, headY + 8, 4.5, 3, '#FFB4A2', 0.7);
    raster.ellipse(cx + 17, headY + 8, 4.5, 3, '#FFB4A2', 0.7);
  }

  if (t < 0.3) {
    // Whole egg: no seam while it is still intact.
    raster.ellipse(cx, eggCy, rxCm, ryCm, shell);
    raster.ellipse(cx, eggCy, rxCm, ryCm, shade(color, 0.45), 0.1);
    raster.ring(cx, eggCy, rxCm, ryCm, 2.4, outline, 0.9);
    raster.ellipse(cx - 18, eggCy + 16, 5, 3.4, '#EFE1CB', 0.9);
    raster.ellipse(cx + 15, eggCy + 34, 4, 2.8, '#EFE1CB', 0.9);
    raster.ellipse(cx + 27, eggCy - 6, 3.4, 2.4, '#EFE1CB', 0.9);
  } else {
    // Cracked: a jagged seam that only appears once the shell gives.
    const jag = [];
    for (let i = 0; i <= 6; i += 1) {
      const x = cx + rxCm - (i * rxCm * 2) / 6;
      jag.push([x, rimY + (i % 2 === 0 ? 0 : 8)]);
    }

    // Bottom half, drawn over the chick so it looks like it is still inside.
    const bottom = [
      ...ellipsePoints(cx, rimY, rxCm, ryCm, 0, Math.PI, 48),
      ...jag,
    ];
    raster.poly(bottom, shell);
    raster.poly(bottom, shade(color, 0.45), 0.1);
    raster.ellipse(cx + 15, rimY + 26, 4, 2.8, '#EFE1CB', 0.9);
    raster.ellipse(cx - 16, rimY + 10, 5, 3.4, '#EFE1CB', 0.9);

    // Cap: lifts and tilts away, then settles back so the loop is seamless.
    const lift = easeInOut(span(t, 0.3, 0.52));
    const capX = cx - lift * 56 + settle * 56;
    const capY = rimY - lift * 52 + settle * 52;
    const angle = -lift * 0.85 + settle * 0.85;
    const capLocal = [
      ...ellipsePoints(0, 0, rxCm, ryCm, Math.PI, TAU, 48),
      ...[...jag].reverse().map(([x, y]) => [x - cx, y - rimY]),
    ];
    const moved = rotate(capLocal, 0, 0, angle).map(([x, y]) => [x + capX, y + capY]);

    raster.poly(moved, shell);
    raster.poly(moved, shade(color, 0.45), 0.1);
  }

  // Sparkles once the chick is out.
  const twinkle = Math.sin(t * TAU * 4);
  if (rise > 0.4) {
    const alpha = clamp01(0.5 + twinkle * 0.3);
    sparkle(34, 74, 10 + twinkle * 2, shade(color, 0.2), alpha)(raster);
    sparkle(166, 96, 8 - twinkle * 1.5, shade(color, 0.2), alpha)(raster);
    sparkle(154, 48, 6, shade(color, 0.35), alpha * 0.85)(raster);
  }
}

/** Class 2: the fox peeks over a bush, ears twitching and tail wagging. */
function foxScene(raster, t, { color }) {
  const bob = Math.sin(t * TAU) * 2.5;
  const earTwitch = Math.sin(t * TAU * 4) * (t > 0.16 && t < 0.3 ? 6 : 1.5);
  const wag = Math.sin(t * TAU * 2) * 0.3;
  const blink = t > 0.62 && t < 0.7;
  const peek = easeInOut(span(t, 0.02, 0.22)) * 8;
  const headX = 94;
  const headY = 104 + bob + peek;

  groundShadow(raster, 100, 190, 46, 7, shade(color, -0.35));

  // Tail, behind the bush on the right.
  const tailPivot = [136, 172];
  const tail = rotate(
    [
      [136, 172],
      [170, 160],
      [182, 138],
      [162, 148],
      [142, 160],
    ],
    tailPivot[0],
    tailPivot[1],
    wag * 0.5,
  );
  raster.poly(tail, color);
  raster.poly(
    rotate(
      [
        [170, 160],
        [182, 138],
        [166, 146],
      ],
      tailPivot[0],
      tailPivot[1],
      wag * 0.5,
    ),
    '#FFF3E0',
  );

  // Chest, so the head is attached to a body behind the bush.
  raster.ellipse(headX, headY + 40, 30, 26, color);

  // Ears.
  raster.poly(
    [
      [headX - 34, headY - 18],
      [headX - 20, headY - 50 - earTwitch],
      [headX - 4, headY - 20],
    ],
    color,
  );
  raster.poly(
    [
      [headX + 4, headY - 20],
      [headX + 20, headY - 50 + earTwitch],
      [headX + 36, headY - 16],
    ],
    color,
  );
  raster.poly(
    [
      [headX - 27, headY - 22],
      [headX - 20, headY - 42 - earTwitch * 0.8],
      [headX - 11, headY - 23],
    ],
    '#FFE3D3',
  );
  raster.poly(
    [
      [headX + 11, headY - 23],
      [headX + 20, headY - 42 + earTwitch * 0.8],
      [headX + 28, headY - 21],
    ],
    '#FFE3D3',
  );

  // Head, muzzle and nose.
  raster.ellipse(headX, headY, 38, 34, color);
  raster.ellipse(headX, headY + 17, 25, 15, '#FFF6EC');
  raster.poly(
    [
      [headX - 7, headY + 12],
      [headX + 7, headY + 12],
      [headX, headY + 21],
    ],
    '#4A2C12',
  );
  raster.ellipse(headX, headY + 28, 5.5, 3.5, '#FF8FA3', 0.65);

  if (blink) {
    raster.stroke(headX - 21, headY - 8, headX - 9, headY - 8, 2.6, '#3B2A12');
    raster.stroke(headX + 9, headY - 8, headX + 21, headY - 8, 2.6, '#3B2A12');
  } else {
    raster.ellipse(headX - 15, headY - 8, 4.2, 5, '#3B2A12');
    raster.ellipse(headX + 15, headY - 8, 4.2, 5, '#3B2A12');
    raster.ellipse(headX - 16.5, headY - 10, 1.5, 1.6, '#FFFFFF');
    raster.ellipse(headX + 13.5, headY - 10, 1.5, 1.6, '#FFFFFF');
  }

  raster.stroke(headX - 30, headY + 4, headX - 19, headY + 6, 2.2, '#FFF6EC', 0.85);
  raster.stroke(headX + 19, headY + 6, headX + 30, headY + 4, 2.2, '#FFF6EC', 0.85);

  // Bush in front, tall enough to tuck under the chin.
  raster.ellipse(68, 178, 46, 30, '#5C9E3F');
  raster.ellipse(130, 182, 46, 26, '#4E8E36');
  raster.ellipse(100, 168, 34, 22, '#63A945');
  const leafSway = Math.sin(t * TAU * 2) * 3;
  raster.ellipse(152 + leafSway, 170, 12, 6, '#7BBC58');
  raster.ellipse(40 - leafSway, 168, 11, 5, '#7BBC58');
}

/** Class 3: a turtle plods along, legs and head in rhythm. */
function turtleScene(raster, t, { color }) {
  const step = Math.sin(t * TAU * 2);
  const bob = Math.abs(Math.sin(t * TAU * 2)) * 2.5;
  const blink = t > 0.7 && t < 0.76;

  for (let i = 0; i < 5; i += 1) {
    const x = 26 + i * 36;
    const sway = Math.sin(t * TAU * 1.5 + i) * 3;
    raster.poly(
      [
        [x, 186],
        [x + 3, 166 + sway],
        [x + 6, 186],
      ],
      '#7BBC58',
      0.9,
    );
  }
  groundShadow(raster, 100, 188, 52, 7, shade(color, -0.35));

  const bodyY = 138 - bob;

  // Legs.
  raster.ellipse(68, bodyY + 30 + step * 3, 11, 8, '#8CCF6A');
  raster.ellipse(132, bodyY + 30 - step * 3, 11, 8, '#8CCF6A');
  raster.ellipse(80, bodyY + 34 - step * 3, 10, 7, '#79BD5A');
  raster.ellipse(118, bodyY + 34 + step * 3, 10, 7, '#79BD5A');

  // Tail.
  raster.poly(
    [
      [50, bodyY + 10],
      [36, bodyY + 20 + step * 2],
      [52, bodyY + 24],
    ],
    '#8CCF6A',
  );

  // Head.
  const headX = 152 + Math.sin(t * TAU * 2) * 2;
  const headY = bodyY - 4;
  raster.ellipse(headX, headY, 20, 17, '#8CCF6A');
  raster.ellipse(headX - 4, headY - 2, 17, 14, '#9BD97A');
  if (blink) {
    raster.stroke(headX + 4, headY - 4, headX + 12, headY - 4, 2.4, '#2B4A1C');
  } else {
    raster.ellipse(headX + 8, headY - 4, 4, 4.6, '#2B4A1C');
    raster.ellipse(headX + 9.4, headY - 5.6, 1.4, 1.5, '#FFFFFF');
  }
  raster.ellipse(headX - 6, headY + 7, 4, 3, '#F2A0A0', 0.6);

  // Shell.
  raster.ellipse(100, bodyY, 52, 36, shade(color, -0.1));
  raster.ellipse(100, bodyY - 2, 46, 30, color);
  raster.ring(100, bodyY - 2, 30, 19, 2.6, shade(color, 0.28), 0.85);
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * TAU + 0.35;
    raster.stroke(
      100 + Math.cos(angle) * 14,
      bodyY - 2 + Math.sin(angle) * 9,
      100 + Math.cos(angle) * 29,
      bodyY - 2 + Math.sin(angle) * 18,
      2.2,
      shade(color, 0.28),
      0.85,
    );
  }
  raster.ring(100, bodyY, 52, 36, 4, shade(color, 0.32), 0.9);

  // A floating leaf.
  const leafX = 168 - ((t * 120) % 60);
  const leafY = 60 + Math.sin(t * TAU * 3) * 8;
  raster.ellipse(leafX, leafY, 9, 5, '#7BBC58', 0.85);
  raster.stroke(leafX - 9, leafY, leafX + 9, leafY, 1.4, '#4E8E36', 0.7);
}

/** Class 4: a dolphin arcs over the waves and splashes back in. */
function dolphinScene(raster, t, { color }) {
  const waterY = 152;
  const arc = Math.sin(Math.PI * clamp01(t));
  const x = 54 + t * 92;
  const y = waterY + 4 - arc * 88;
  const tilt = Math.cos(Math.PI * t) * 0.55;
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const at = (lx, ly) => [x + lx * cos - ly * sin, y + lx * sin + ly * cos];
  const shape = (points) => points.map(([lx, ly]) => at(lx, ly));

  // Waves: each band slides at its own speed.
  const band = (offset, amplitude, phase, fill, alpha) => {
    const points = [[0, 200]];
    for (let i = 0; i <= 20; i += 1) {
      const px = (i / 20) * 200;
      const py =
        offset +
        Math.sin(px / 22 + t * TAU * phase) * amplitude +
        Math.sin(px / 9 + t * TAU * phase * 1.7) * (amplitude * 0.35);
      points.push([px, py]);
    }
    points.push([200, 200]);
    raster.poly(points, fill, alpha);
  };

  band(160, 5, 1, shade(color, 0.58), 0.9);
  band(172, 6, -1.4, shade(color, 0.3), 0.95);

  // Dolphin, nose to the right, rotating along the arc.
  raster.poly(
    shape([
      [-6, -13],
      [-14, -28],
      [9, -13],
    ]),
    shade(color, -0.05),
  );
  raster.poly(
    shape([
      [-46, 4],
      [-36, -6],
      [-18, -12],
      [2, -13],
      [18, -10],
      [30, -5],
      [40, -1],
      [47, 3],
      [40, 6],
      [28, 9],
      [10, 12],
      [-10, 12],
      [-30, 9],
      [-46, 7],
    ]),
    color,
  );
  raster.poly(
    shape([
      [-18, 6],
      [0, 8],
      [24, 4],
      [10, 10],
      [-12, 10],
    ]),
    shade(color, 0.5),
  );
  raster.poly(
    shape([
      [-44, 5],
      [-58, -7],
      [-56, 9],
      [-42, 11],
    ]),
    shade(color, -0.08),
  );
  raster.poly(
    shape([
      [6, 11],
      [-4, 24],
      [18, 12],
    ]),
    shade(color, -0.12),
  );
  raster.ellipse(at(29, -4)[0], at(29, -4)[1], 3.2, 3.4, '#0B3B63');
  raster.stroke(at(33, 4)[0], at(33, 4)[1], at(44, 4)[0], at(44, 4)[1], 1.4, shade(color, -0.35), 0.9);

  // Front band, so the body disappears into the water.
  band(184, 5, 1.9, shade(color, -0.12), 1);

  // Splash where it enters and leaves.
  if (t < 0.16 || t > 0.84) {
    [
      [46, 158],
      [58, 140],
      [70, 156],
    ].forEach(([dx, dy], index) => {
      const rise = Math.sin(t * TAU * 2 + index) * 7;
      raster.ellipse(dx, dy + rise, 3.6, 5.5, '#BFE3FF', 0.9);
    });
    [
      [140, 150],
      [152, 138],
    ].forEach(([dx, dy], index) => {
      const rise = Math.sin(t * TAU * 2 + index + 1) * 6;
      raster.ellipse(dx, dy + rise, 3.2, 5, '#BFE3FF', 0.85);
    });
  }
}

/** Class 5: an owl on a branch, blinking while stars twinkle. */
function owlScene(raster, t, { color }) {
  const breathe = Math.sin(t * TAU) * 2;
  const flap = Math.sin(t * TAU * 2) * 4;
  const blink = (t > 0.24 && t < 0.3) || (t > 0.72 && t < 0.77);
  const headTurn = Math.sin(t * TAU) * 4;

  for (let i = 0; i < 3; i += 1) {
    const phase = Math.sin(t * TAU * 2 + i * 2);
    sparkle(34 + i * 62, 42 + i * 12, 6 + phase * 2, shade(color, 0.45), 0.55 + phase * 0.3)(raster);
  }

  // Branch.
  raster.rect(12, 166, 176, 12, '#B08968');
  raster.ellipse(190, 172, 12, 6, '#9C7A5A');
  raster.ellipse(10, 172, 10, 6, '#9C7A5A');

  const bodyY = 118 + breathe * 0.5;

  // Body.
  raster.ellipse(100, bodyY, 44, 48, shade(color, 0.15));
  raster.ellipse(100, bodyY + 10, 32, 34, shade(color, 0.38));

  // Wings.
  raster.ellipse(58, bodyY + 8 + flap, 13, 26, shade(color, 0.02));
  raster.ellipse(142, bodyY + 8 - flap, 13, 26, shade(color, 0.02));

  // Ear tufts.
  raster.poly(
    [
      [66, bodyY - 34],
      [58, bodyY - 62],
      [86, bodyY - 44],
    ],
    shade(color, 0.02),
  );
  raster.poly(
    [
      [134, bodyY - 34],
      [142, bodyY - 62],
      [114, bodyY - 44],
    ],
    shade(color, 0.02),
  );

  // Face.
  const headX = 100 + headTurn;
  raster.ellipse(headX - 16, bodyY - 16, 17, 17, '#FFFFFF');
  raster.ellipse(headX + 16, bodyY - 16, 17, 17, '#FFFFFF');
  if (blink) {
    raster.stroke(headX - 26, bodyY - 16, headX - 6, bodyY - 16, 3, '#2B2545');
    raster.stroke(headX + 6, bodyY - 16, headX + 26, bodyY - 16, 3, '#2B2545');
  } else {
    raster.ellipse(headX - 16, bodyY - 16, 7, 7.5, '#2B2545');
    raster.ellipse(headX + 16, bodyY - 16, 7, 7.5, '#2B2545');
    raster.ellipse(headX - 18, bodyY - 19, 2.4, 2.4, '#FFFFFF');
    raster.ellipse(headX + 14, bodyY - 19, 2.4, 2.4, '#FFFFFF');
  }
  raster.poly(
    [
      [headX - 5, bodyY - 4],
      [headX + 5, bodyY - 4],
      [headX, bodyY + 6],
    ],
    '#F59F00',
  );

  // Feet on the branch.
  raster.stroke(84, bodyY + 44, 84, 166, 3, '#E8A33D');
  raster.stroke(116, bodyY + 44, 116, 166, 3, '#E8A33D');
  raster.ellipse(84, 166, 6, 3, '#E8A33D');
  raster.ellipse(116, 166, 6, 3, '#E8A33D');
}

/* ------------------------------------------------------------------ output -- */

const classes = [
  { file: 'class1.gif', color: '#FF6B6B', scene: chickScene },
  { file: 'class2.gif', color: '#F59F00', scene: foxScene },
  { file: 'class3.gif', color: '#2F9E44', scene: turtleScene },
  { file: 'class4.gif', color: '#1C7ED6', scene: dolphinScene },
  { file: 'class5.gif', color: '#7048E8', scene: owlScene },
];

const outputDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'classes');
fs.mkdirSync(outputDir, { recursive: true });

for (const { file, color, scene } of classes) {
  const encoder = GIFEncoder();

  for (let frame = 0; frame < FRAMES; frame += 1) {
    const raster = new Raster(SIZE, SAMPLES);
    scene(raster, frame / FRAMES, { color });
    const rgba = raster.toRGBA();
    const palette = quantize(rgba, 256, { format: 'rgba4444', oneBitAlpha: true });
    const index = applyPalette(rgba, palette, 'rgba4444');
    const transparentIndex = palette.findIndex((entry) => entry[3] === 0);
    encoder.writeFrame(index, SIZE, SIZE, {
      palette,
      delay: DELAY_MS,
      transparent: transparentIndex >= 0,
      transparentIndex: Math.max(0, transparentIndex),
    });
  }

  encoder.finish();
  const target = path.join(outputDir, file);
  fs.writeFileSync(target, Buffer.from(encoder.bytes()));
  const kb = (fs.statSync(target).size / 1024).toFixed(0);
  console.log(`${file}  ${kb} KB`);
}
