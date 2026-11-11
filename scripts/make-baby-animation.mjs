#!/usr/bin/env node
/**
 * Builds the nursery welcome loop in `assets/animations/baby-milestones.gif`.
 *
 *   node scripts/make-baby-animation.mjs
 *
 * One 8-second story, on repeat — the journey of a child below Class 1:
 *   1. a baby sleeps in a cradle that rocks gently ("z z z")
 *   2. the baby wakes, stretches and climbs out
 *   3. first wobbly steps across the rug
 *   4. the child sits down with a pencil and writes A, B, 1 alone
 *   5. a soft cream wash closes the loop back onto the sleeping cradle
 *
 * Like `make-class-gifs.mjs` this has no image dependency: shapes are
 * rasterised here with supersampling and `gifenc` (dev-only) packs the frames
 * into a looping GIF. Everything is drawn from primitives, so the artwork is
 * editable as code and can be regenerated at any time.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { GIFEncoder, quantize, applyPalette } = require('gifenc');

const W = 320;
const H = 200;
const SAMPLES = 2;
const FRAMES = 200;
const DELAY_MS = 40;
const COLORS = 128;

const TAU = Math.PI * 2;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
/** 0 → 1 between two points on the timeline, eased. */
const span = (t, from, to) => clamp01((t - from) / (to - from));
const easeOut = (v) => 1 - (1 - v) ** 3;
const easeIn = (v) => v * v * v;
const easeInOut = (v) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);
const lerp = (a, b, v) => a + (b - a) * v;

const hex = (value) => [
  parseInt(value.slice(1, 3), 16),
  parseInt(value.slice(3, 5), 16),
  parseInt(value.slice(5, 7), 16),
];

/** Darker/lighter version of a hex colour. */
function shade(color, amount) {
  const [r, g, b] = hex(color);
  const tint = (channel) =>
    Math.round(amount >= 0 ? channel + (255 - channel) * amount : channel * (1 + amount));
  return [tint(r), tint(g), tint(b)];
}

/* ------------------------------------------------------------ the palette -- */

const C = {
  wall: '#FFF3E1',
  wallDot: '#FBE7CC',
  bead: '#FFF8EE',
  floor: '#F0CBA4',
  floorLine: '#DEB287',
  rug: '#FFDCB6',
  rugRing: '#EFB989',
  wood: '#E3A96A',
  woodDark: '#C98A4D',
  woodLight: '#F2C795',
  blanket: '#A7E3D4',
  blanketTrim: '#6FC9B4',
  sheet: '#FFFDF7',
  onesie: '#FFD86B',
  onesieTrim: '#FF9E6D',
  skin: '#F9C49B',
  skinShade: '#DFA277',
  hair: '#8A5A3B',
  ink: '#3B2A1E',
  blush: '#FFA0A0',
  paper: '#FFFDF7',
  paperLine: '#E4D3BC',
  pencil: '#F2B03C',
  coral: '#FF6B6B',
  amber: '#F59F00',
  green: '#2F9E44',
  blue: '#1C7ED6',
  violet: '#7048E8',
};

/* ------------------------------------------------------------ rasteriser -- */

class Raster {
  constructor(width, height, samples) {
    this.width = width;
    this.height = height;
    this.samples = samples;
    this.bufferWidth = width * samples;
    this.bufferHeight = height * samples;
    this.premultiplied = new Float32Array(this.bufferWidth * this.bufferHeight * 3);
    this.alpha = new Float32Array(this.bufferWidth * this.bufferHeight);
  }

  paint(x, y, [r, g, b], alpha) {
    const index = y * this.bufferWidth + x;
    const rgb = index * 3;
    const keep = 1 - alpha;
    this.premultiplied[rgb] = r * alpha + this.premultiplied[rgb] * keep;
    this.premultiplied[rgb + 1] = g * alpha + this.premultiplied[rgb + 1] * keep;
    this.premultiplied[rgb + 2] = b * alpha + this.premultiplied[rgb + 2] * keep;
    this.alpha[index] = alpha + this.alpha[index] * keep;
  }

  /** Fills every sub-pixel inside `inside(dx, dy)` for the given box. */
  fill(box, inside, color, alpha = 1) {
    if (alpha <= 0.002) return;
    const s = this.samples;
    const rgb = typeof color === 'string' ? hex(color) : color;
    const x0 = Math.max(0, Math.floor(box[0] * s));
    const y0 = Math.max(0, Math.floor(box[1] * s));
    const x1 = Math.min(this.bufferWidth - 1, Math.ceil(box[2] * s));
    const y1 = Math.min(this.bufferHeight - 1, Math.ceil(box[3] * s));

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

  /** Rounded rectangle, drawn as two boxes and four corner ellipses. */
  roundRect(x, y, w, h, radius, color, alpha = 1) {
    const r = Math.min(radius, w / 2, h / 2);
    this.rect(x + r, y, w - r * 2, h, color, alpha);
    this.rect(x, y + r, r, h - r * 2, color, alpha);
    this.rect(x + w - r, y + r, r, h - r * 2, color, alpha);
    this.ellipse(x + r, y + r, r, r, color, alpha);
    this.ellipse(x + w - r, y + r, r, r, color, alpha);
    this.ellipse(x + r, y + h - r, r, r, color, alpha);
    this.ellipse(x + w - r, y + h - r, r, r, color, alpha);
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

  /** Line with round caps, for limbs. */
  limb(x1, y1, x2, y2, width, color, alpha = 1) {
    this.stroke(x1, y1, x2, y2, width, color, alpha);
    this.ellipse(x1, y1, width / 2, width / 2, color, alpha);
    this.ellipse(x2, y2, width / 2, width / 2, color, alpha);
  }

  /** Flattens the supersampled buffer into straight RGBA bytes. */
  toRGBA() {
    const { width, height, samples } = this;
    const out = new Uint8ClampedArray(width * height * 4);
    const perPixel = samples * samples;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let coverage = 0;
        let r = 0;
        let g = 0;
        let b = 0;

        for (let sy = 0; sy < samples; sy += 1) {
          for (let sx = 0; sx < samples; sx += 1) {
            const index =
              (y * samples + sy) * this.bufferWidth + (x * samples + sx);
            const a = this.alpha[index];
            const rgb = index * 3;
            coverage += a;
            r += this.premultiplied[rgb];
            g += this.premultiplied[rgb + 1];
            b += this.premultiplied[rgb + 2];
          }
        }

        const target = (y * width + x) * 4;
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

/* ----------------------------------------------------------- shape utils -- */

/** Four-pointed twinkle. */
function sparkle(raster, cx, cy, radius, color, alpha = 1) {
  raster.poly(
    [
      [cx, cy - radius],
      [cx + radius * 0.3, cy - radius * 0.3],
      [cx + radius, cy],
      [cx + radius * 0.3, cy + radius * 0.3],
      [cx, cy + radius],
      [cx - radius * 0.3, cy + radius * 0.3],
      [cx - radius, cy],
      [cx - radius * 0.3, cy - radius * 0.3],
    ],
    color,
    alpha,
  );
}

function ellipsePoints(cx, cy, rx, ry, from = 0, to = TAU, steps = 40) {
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = from + ((to - from) * i) / steps;
    points.push([cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry]);
  }
  return points;
}

/** Strokes a polyline, optionally only the first `progress` of it. */
function polyline(raster, points, width, color, alpha = 1, progress = 1) {
  if (progress <= 0.001 || alpha <= 0.002) return;
  const lengths = [];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i][0] - points[i - 1][0];
    const dy = points[i][1] - points[i - 1][1];
    const length = Math.hypot(dx, dy);
    lengths.push(length);
    total += length;
  }

  let remaining = total * clamp01(progress);
  for (let i = 1; i < points.length; i += 1) {
    const length = lengths[i - 1];
    if (remaining <= 0) break;
    const ratio = Math.min(1, remaining / (length || 1));
    const [x1, y1] = points[i - 1];
    const [x2, y2] = points[i];
    raster.limb(
      x1,
      y1,
      lerp(x1, x2, ratio),
      lerp(y1, y2, ratio),
      width,
      color,
      alpha,
    );
    remaining -= length;
  }
}

/** A hand-drawn "z" for the sleepy bubble. */
function sleepyZ(raster, x, y, size, color, alpha) {
  polyline(
    raster,
    [
      [x, y],
      [x + size, y],
      [x, y + size],
      [x + size, y + size],
    ],
    1.6,
    color,
    alpha,
  );
}

/* -------------------------------------------------------------- the room -- */

function drawRoom(raster, t) {
  raster.rect(0, 0, W, H, C.wall);

  // Soft polka dots on the wall.
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 7; col += 1) {
      const x = 24 + col * 46 + (row % 2 === 0 ? 0 : 23);
      const y = 44 + row * 34;
      raster.ellipse(x, y, 3.2, 3.2, C.wallDot, 0.85);
    }
  }

  // Bunting across the top, swaying just a little.
  const sag = (x) => 12 + Math.sin((x / W) * Math.PI) * 7;
  const stringPoints = [];
  for (let x = -4; x <= W + 4; x += 8) stringPoints.push([x, sag(x)]);
  polyline(raster, stringPoints, 1.4, '#E7C6A2');

  const flags = [C.coral, C.amber, C.green, C.blue, C.violet];
  for (let i = 0; i < 6; i += 1) {
    const x = 14 + i * 58;
    const y = sag(x);
    const sway = Math.sin(t * TAU * 1.4 + i * 0.7) * 1.6;
    raster.poly(
      [
        [x - 9, y],
        [x + 9, y],
        [x + sway, y + 20],
      ],
      flags[i % flags.length],
      0.92,
    );
  }

  // A round window with a sunny sky.
  const wx = 274;
  const wy = 62;
  raster.ellipse(wx, wy, 27, 27, '#F7E2C8');
  raster.ellipse(wx, wy, 23, 23, '#BFE3FF');
  raster.ellipse(wx - 6, wy - 6, 8, 8, '#FFE066');
  raster.ellipse(wx - 6, wy - 6, 12, 12, '#FFF0B8', 0.35);
  raster.ellipse(wx + 8, wy + 8, 12, 6, '#FFFFFF', 0.95);
  raster.ellipse(wx + 14, wy + 6, 8, 5, '#FFFFFF', 0.95);
  raster.ring(wx, wy, 23, 23, 2.4, '#E7C6A2');

  // Floor, skirting board and the play rug.
  raster.rect(0, 170, W, H - 170, C.floor);
  raster.rect(0, 166, W, 4.5, C.floorLine);
  raster.ellipse(178, 186, 122, 15, C.rug);
  raster.ring(178, 186, 122, 15, 2.4, C.rugRing);
  raster.ellipse(178, 186, 96, 9, C.rugRing, 0.5);
}

/* ------------------------------------------------------------- the cradle -- */

/**
 * A wooden cradle that rocks on its curved runners. The baby inside sleeps
 * (eyes shut, blanket rising with each breath) until `awake` fades in, when it
 * opens its eyes, lifts its head and stretches both arms. `babyAlpha` takes the
 * baby away once the child has climbed out, leaving an empty cradle behind.
 */
function drawCradle(raster, t, awake, babyAlpha) {
  const rock = Math.sin(t * TAU * 1.15) * 0.032 * (1 - awake);
  const cos = Math.cos(rock);
  const sin = Math.sin(rock);
  const pivotX = 66;
  const pivotY = 170;
  const at = (x, y) => {
    const dx = x - pivotX;
    const dy = y - pivotY;
    return [pivotX + dx * cos - dy * sin, pivotY + dx * sin + dy * cos];
  };
  const P = (x, y) => at(x, y);
  const ell = (x, y, rx, ry, color, alpha = 1) => {
    const [cx, cy] = at(x, y);
    raster.ellipse(cx, cy, rx, ry, color, alpha);
  };
  const quad = (points, color, alpha = 1) =>
    raster.poly(points.map(([x, y]) => at(x, y)), color, alpha);
  const limb = (x1, y1, x2, y2, width, color, alpha = 1) => {
    const [ax, ay] = at(x1, y1);
    const [bx, by] = at(x2, y2);
    raster.limb(ax, ay, bx, by, width, color, alpha);
  };

  raster.ellipse(66, 171, 52, 6, shade(C.wood, -0.55), 0.13);

  // Curved runners, lowest in the middle.
  const runner = [];
  for (let x = 20; x <= 112; x += 3) {
    runner.push([x, 170 - ((x - 66) ** 2) * 0.0044]);
  }
  polyline(raster, runner.map(([x, y]) => at(x, y)), 4.6, C.woodDark);
  polyline(raster, runner.map(([x, y]) => at(x, y - 1.4)), 1.6, C.woodLight, 0.7);

  // Hood over the head end: a curved shell arching over the pillow.
  const hoodOuter = [];
  for (let a = Math.PI; a <= Math.PI * 1.5 + 0.001; a += Math.PI / 16) {
    hoodOuter.push([52 + Math.cos(a) * 38, 126 + Math.sin(a) * 44]);
  }
  const hoodInner = [];
  for (let a = Math.PI * 1.5; a <= Math.PI * 2 + 0.001; a += Math.PI / 16) {
    hoodInner.push([52 + Math.cos(a) * 22, 126 + Math.sin(a) * 30]);
  }
  quad([...hoodOuter, ...hoodInner.slice(1)], C.wood);
  polyline(raster, hoodOuter.map(([x, y]) => at(x, y)), 4.5, C.woodLight, 0.65);

  const body = [
    [22, 120],
    [30, 148],
    ...ellipsePoints(66, 148, 36, 12, Math.PI, 0, 24)
      .slice(1)
      .map(([x, y]) => [x, y]),
    [110, 120],
  ];
  quad(body, C.wood);
  quad(
    [
      [30, 126],
      [36, 146],
      ...ellipsePoints(66, 146, 30, 9, Math.PI, 0, 20)
        .slice(1)
        .map(([x, y]) => [x, y]),
      [102, 126],
    ],
    shade(C.wood, 0.18),
    0.6,
  );
  ell(66, 120, 44, 7.5, C.woodDark);
  ell(66, 119, 41, 5.5, C.sheet);

  // Bedding: a sheet and a pillow under the baby.
  const breathe = Math.sin(t * TAU * 1.6) * 1.1;
  ell(66, 119, 41, 6.5, C.sheet);
  ell(56, 111 + breathe * 0.4, 19, 7, C.sheet);

  const headX = 52;
  const headY = 103 - awake * 6;
  const showBaby = babyAlpha > 0.02;

  if (showBaby) {
    // Shoulders, head and hair tucked under the hood.
    ell(headX + 2, 121, 13, 8, C.onesie, babyAlpha);
    ell(headX, headY, 12.5, 11.5, C.skin, babyAlpha);
    ell(headX - 7.5, headY + 2.5, 4, 3, C.skinShade, 0.4 * babyAlpha);
    ell(headX - 1, headY - 9, 10, 5.4, C.hair, babyAlpha);
    ell(headX + 4, headY - 13.4, 4.4, 4.2, C.hair, babyAlpha);
    ell(headX - 8.6, headY - 9.8, 3.4, 3.2, C.hair, babyAlpha);
    ell(headX - 3, headY + 3.6, 4.4, 2.8, C.blush, 0.6 * babyAlpha);
    ell(headX + 6, headY + 3.8, 4, 2.5, C.blush, 0.55 * babyAlpha);

    if (awake < 0.3) {
      // Fast asleep: two little closed arcs and a tiny pout.
      polyline(
        raster,
        
        [at(headX - 6.4, headY), at(headX - 4.8, headY + 1.6), at(headX - 2.4, headY + 1.2)],
        1.5,
        C.ink,
        0.9 * babyAlpha,
      );
      polyline(
        raster,
        [at(headX + 2.2, headY + 1.2), at(headX + 4.2, headY + 1.6), at(headX + 5.8, headY)],
        1.5,
        C.ink,
        0.9 * babyAlpha,
      );
      ell(headX + 1, headY + 6.4, 1.5, 1.2, C.ink, 0.75 * babyAlpha);
    } else {
      const blink = Math.sin(t * TAU * 3.1) > 0.94;
      if (blink) {
        limb(headX - 6.4, headY, headX - 3.4, headY, 1.4, C.ink, babyAlpha);
        limb(headX + 3, headY, headX + 6, headY, 1.4, C.ink, babyAlpha);
      } else {
        ell(headX - 4.2, headY, 1.9, 2.3, C.ink, babyAlpha);
        ell(headX + 4.4, headY, 1.9, 2.3, C.ink, babyAlpha);
        ell(headX - 4.9, headY - 0.8, 0.7, 0.8, '#FFFFFF', babyAlpha);
        ell(headX + 3.7, headY - 0.8, 0.7, 0.8, '#FFFFFF', babyAlpha);
      }
      // A yawn that settles into a smile.
      const yawn = 1 - span(awake, 0.25, 0.7);
      if (yawn > 0.4) {
        ell(headX + 0.6, headY + 5.6, 2.6, 3, '#B4564E', 0.9 * babyAlpha);
      } else {
        polyline(
          raster,
          [at(headX - 2.4, headY + 4.4), at(headX + 0.6, headY + 6), at(headX + 3.4, headY + 4.2)],
          1.4,
          C.ink,
          0.85 * babyAlpha,
        );
      }
    }

    // Arms stretching out to the sides once the baby wakes, folded at the elbow.
    if (awake > 0.06) {
      const stretch = easeOut(span(awake, 0.06, 1));
      const wobble = Math.sin(t * TAU * 2.4) * 1.6;
      const elbowOut = lerp(4, 12, stretch);
      const handOut = lerp(8, 22, stretch);
      const elbowY = lerp(119, 112, stretch);
      const handY = lerp(116, 97, stretch);

      limb(headX - 8, 121, headX - elbowOut, elbowY, 4.8, C.skin, babyAlpha);
      limb(headX - elbowOut, elbowY, headX - handOut - wobble, handY, 4.4, C.skin, babyAlpha);
      ell(headX - handOut - wobble, handY - 1, 2.9, 2.9, C.skin, babyAlpha);

      limb(headX + 9, 121, headX + elbowOut + 1, elbowY, 4.8, C.skin, babyAlpha);
      limb(headX + elbowOut + 1, elbowY, headX + handOut + wobble, handY + 1, 4.4, C.skin, babyAlpha);
      ell(headX + handOut + wobble, handY, 2.9, 2.9, C.skin, babyAlpha);
    }
  }

  // Mint blanket over the lower half, with a gently moving edge.
  const bedTop = (x) => 130 + Math.sin((x - 30) / 13 + t * TAU * 0.7) * 1.9 + breathe;
  const blanketPoints = [
    [30, 152],
    [102, 152],
  ];
  for (let x = 102; x >= 30; x -= 4) blanketPoints.push([x, bedTop(x)]);
  quad(blanketPoints, C.blanket);
  const trimPoints = [];
  for (let x = 30; x <= 102; x += 4) trimPoints.push(at(x, bedTop(x)));
  polyline(raster, trimPoints, 3.2, C.blanketTrim);
  quad(
    [
      [92, 134],
      [101, 134],
      [99, 146],
      [92, 146],
    ],
    shade(C.blanket, 0.2),
  );

  // Little hands resting on the blanket while asleep.
  if (showBaby && awake < 0.2) {
    ell(headX - 10, 128, 3.4, 2.6, C.skin, babyAlpha);
    ell(headX + 11, 128.5, 3.2, 2.4, C.skin, babyAlpha);
  }

  // "z z z" while sleeping.
  const sleepFade = (1 - span(t, 0.16, 0.28)) * babyAlpha;
  if (sleepFade > 0.01) {
    for (let i = 0; i < 3; i += 1) {
      const phase = (t * 1.6 + i / 3) % 1;
      const zx = 102 + i * 7 + Math.sin(phase * TAU + i) * 3;
      const zy = 98 - phase * 26 - i * 3;
      sleepyZ(raster, zx, zy, 5 + i * 1.6, C.violet, sleepFade * (1 - phase) * 0.7);
    }
  }
}

/* ----------------------------------------------------------------- the kid -- */

const rigStand = {
  hipY: -17,
  kneeY: -8,
  torsoY: -26,
  torsoRy: 11,
  headY: -45,
  shoulderY: -32,
  elbowY: -25,
  handY: -19,
};
const rigSit = {
  hipY: -8,
  kneeY: -10,
  torsoY: -18,
  torsoRy: 9.5,
  headY: -33,
  shoulderY: -23,
  elbowY: -18,
  handY: -12,
};

/**
 * The child, from first steps to writing.
 *
 * `sit` morphs the standing rig into the seated one, `step` drives the walk
 * cycle, and `pencil` (0–1) puts a pencil in the near hand reaching for
 * `pencilTarget` on the page.
 */
function drawKid(raster, options) {
  const {
    x,
    y,
    scale = 1,
    alpha = 1,
    sit = 0,
    step = 0,
    lean = 0,
    eyes = 'open',
    smile = 1,
    pencil = 0,
    pencilTarget = null,
    held = 0,
    armsOut = 0,
  } = options;

  const S = scale;
  const at = (lx, ly) => [x + lx * S, y + (ly + held) * S];
  const ell = (lx, ly, rx, ry, color, a = 1) => {
    const [px, py] = at(lx, ly);
    raster.ellipse(px, py, rx * S, ry * S, color, a * alpha);
  };
  const limb = (x1, y1, x2, y2, width, color, a = 1) => {
    const [ax, ay] = at(x1, y1);
    const [bx, by] = at(x2, y2);
    raster.limb(ax, ay, bx, by, width * S, color, a * alpha);
  };
  const points = (list) => list.map(([lx, ly]) => at(lx, ly));

  const hipY = lerp(rigStand.hipY, rigSit.hipY, sit);
  const kneeY = lerp(rigStand.kneeY, rigSit.kneeY, sit);
  const torsoY = lerp(rigStand.torsoY, rigSit.torsoY, sit);
  const torsoRy = lerp(rigStand.torsoRy, rigSit.torsoRy, sit);
  const headY = lerp(rigStand.headY, rigSit.headY, sit);
  const shoulderY = lerp(rigStand.shoulderY, rigSit.shoulderY, sit);

  const swing = Math.sin(step) * (1 - sit);
  const totalSwing = Math.sin(step + Math.PI) * (1 - sit);

  // Contact shadow.
  const [shadowX, shadowY] = at(0, 0);
  raster.ellipse(shadowX, shadowY + 1.5 * S, 17 * S, 4 * S, shade(C.floor, -0.45), 0.12 * alpha);

  // Legs: far leg first, then the torso, then the near leg.
  const leg = (side, phase) => {
    const hipX = side * 3.4;
    const kneeX = lerp(hipX, side * 9.5 + 2, sit) + Math.sin(phase) * 2.8 * (1 - sit);
    const footX = lerp(side * 3.6, side * 12 + 7, sit) + Math.sin(phase) * 6.5 * (1 - sit);
    const footLift = Math.max(0, Math.sin(phase)) * 2.6 * (1 - sit);
    const footY = lerp(0, -1.5, sit) - footLift;
    const kneeLocal = lerp(kneeY, kneeY - 1, sit) - footLift * 0.6;
    limb(hipX, hipY, kneeX, kneeLocal, 7.2, C.skin);
    limb(kneeX, kneeLocal, footX, footY, 6.6, C.skin);
    ell(footX + 1.7, footY, 4.8, 2.6, C.onesieTrim);
  };

  leg(-1, step + Math.PI);
  leg(1, step);

  // Romper over the hips.
  ell(0.6, hipY + 1.5, 9.2, 6, C.onesie);

  /** Arm joints for one side, blending a hanging arm into a balancing arm. */
  const armPose = (side) => {
    const restElbow = [
      side < 0 ? -7.8 : lerp(9.8, 17.4, sit),
      side < 0 ? lerp(rigStand.elbowY, rigSit.elbowY, sit) : lerp(rigStand.elbowY, rigSit.elbowY - 2, sit),
    ];
    const restHand = [
      side < 0 ? -8.8 - totalSwing * 5 : lerp(10.8, 23, sit) + swing * 5,
      lerp(rigStand.handY, rigSit.handY, sit) - Math.abs(swing) * 2,
    ];
    const out = armsOut * (1 - sit);
    const outElbow = [side * 12.6, -27.5];
    const outHand = [side * 15.6, -29 - Math.abs(Math.sin(step)) * 1.4];
    return {
      shoulder: [side * (side < 0 ? 6.4 : lerp(7, 9.6, sit)), shoulderY - sit * 0.5],
      elbow: [lerp(restElbow[0], outElbow[0], out), lerp(restElbow[1], outElbow[1], out)],
      hand: [lerp(restHand[0], outHand[0], out), lerp(restHand[1], outHand[1], out)],
    };
  };

  // The far arm sits behind the body.
  const farArm = armPose(-1);
  limb(...farArm.shoulder, ...farArm.elbow, 6, C.skin);
  limb(...farArm.elbow, ...farArm.hand, 5.6, C.skin);
  ell(farArm.hand[0], farArm.hand[1], 3, 3, C.skin);

  // Torso in the onesie.
  ell(0.6, torsoY, 9.6, torsoRy, C.onesie);
  ell(0.6, torsoY - torsoRy * 0.55, 7.4, torsoRy * 0.4, shade(C.onesie, 0.22), 0.55);
  limb(-7, torsoY + torsoRy * 0.55, 7.6, torsoY + torsoRy * 0.62, 3.2, C.onesieTrim);

  // Collar and belly button.
  ell(0.6, torsoY - torsoRy * 0.85, 5.2, 2.4, C.onesieTrim);

  // Head.
  const headX = lerp(0.6, 3.2, sit) + lean * 2;
  ell(headX, headY, 11.4, 10.8, C.skin);
  ell(headX - 6.5, headY + 2.4, 3.6, 2.6, C.skinShade, 0.35);
  ell(headX - 3.6, headY + 3.2, 3.6, 2.3, C.blush, 0.62);
  ell(headX + 6.2, headY + 3.2, 3.4, 2.2, C.blush, 0.55);

  // Hair: soft cap plus two curls.
  ell(headX - 1.2, headY - 7.4, 9.4, 4.8, C.hair);
  ell(headX + 4.4, headY - 9.6, 3.8, 3.4, C.hair);
  ell(headX - 7, headY - 8.2, 3, 2.8, C.hair);

  // Face.
  const eyeY = headY + 0.4;
  if (eyes === 'closed') {
    limb(headX - 5.6, eyeY, headX - 2.2, eyeY, 1.5, C.ink);
    limb(headX + 3, eyeY, headX + 6.2, eyeY, 1.5, C.ink);
  } else {
    ell(headX - 3.8, eyeY, 1.9, 2.3, C.ink);
    ell(headX + 4.8, eyeY, 1.9, 2.3, C.ink);
    ell(headX - 4.5, eyeY - 0.8, 0.7, 0.8, '#FFFFFF');
    ell(headX + 4.1, eyeY - 0.8, 0.7, 0.8, '#FFFFFF');
  }

  if (smile > 0.1) {
    polyline(
      raster,
      points([
        [headX - 2.4, headY + 5.4],
        [headX + 0.8, headY + 7 + smile * 1.2],
        [headX + 4, headY + 5.2],
      ]),
      1.5,
      C.ink,
      0.85 * alpha,
    );
  }

  // The near arm reaches for the page once the child sits down.
  const nearArm = armPose(1);
  const nearHand = nearArm.hand;
  limb(...nearArm.shoulder, ...nearArm.elbow, 6, C.skin);
  limb(...nearArm.elbow, ...nearHand, 5.6, C.skin);
  ell(nearHand[0], nearHand[1], 3.1, 3.1, C.skin);

  // Pencil, held toward the page.
  if (pencil > 0.01 && pencilTarget) {
    const [hx, hy] = at(nearHand[0], nearHand[1]);
    const tipX = lerp(hx, pencilTarget[0], pencil);
    const tipY = lerp(hy, pencilTarget[1], pencil);
    const eraseX = hx + (hx - tipX) * 0.16;
    const eraseY = hy + (hy - tipY) * 0.16;
    const angle = Math.atan2(tipY - eraseY, tipX - eraseX);
    const nx = Math.sin(angle) * 2.4 * S;
    const ny = -Math.cos(angle) * 2.4 * S;
    raster.poly(
      [
        [eraseX + nx, eraseY + ny],
        [tipX + nx, tipY + ny],
        [tipX - nx, tipY - ny],
        [eraseX - nx, eraseY - ny],
      ],
      C.pencil,
      alpha,
    );
    raster.poly(
      [
        [tipX + nx, tipY + ny],
        [tipX - nx, tipY - ny],
        [tipX + Math.cos(angle) * 3.4 * S, tipY + Math.sin(angle) * 3.4 * S],
      ],
      '#8C6A4A',
      alpha,
    );
    raster.ellipse(eraseX, eraseY, 2.2 * S, 2.2 * S, C.coral, alpha);
  }
}

/* ---------------------------------------------------------------- the page -- */

const GLYPHS = [
  // A
  [
    [
      [0, 1],
      [0.5, 0],
      [1, 1],
    ],
    [
      [0.22, 0.66],
      [0.78, 0.66],
    ],
  ],
  // B
  [
    [
      [0, 0],
      [0, 1],
    ],
    [
      [0, 0],
      [0.62, 0.04],
      [0.8, 0.22],
      [0.62, 0.46],
      [0, 0.5],
    ],
    [
      [0, 0.5],
      [0.66, 0.52],
      [0.88, 0.74],
      [0.66, 0.98],
      [0, 1],
    ],
  ],
  // 1
  [
    [
      [0.22, 0.24],
      [0.56, 0],
      [0.56, 1],
    ],
    [
      [0.22, 1],
      [0.86, 1],
    ],
  ],
];

const PAGE = { x: 236, y: 163, w: 68, h: 29 };
const LETTER_CELLS = [
  { x: 245, y: 176 },
  { x: 264, y: 176 },
  { x: 284, y: 176 },
];
const LETTER_SIZE = { w: 9, h: 15 };

/** Reveal progress of each letter, 0 before it starts. */
function letterProgress(t) {
  return [
    span(t, 0.79, 0.845),
    span(t, 0.855, 0.905),
    span(t, 0.915, 0.958),
  ];
}

function drawPage(raster, t, progress) {
  const appear = easeOut(span(t, 0.715, 0.765));
  if (appear < 0.02) return;
  const alpha = appear;

  roundRectPage(raster, alpha);

  for (let i = 0; i < progress.length; i += 1) {
    const p = progress[i];
    if (p <= 0) continue;
    const glyph = GLYPHS[i];
    const cell = LETTER_CELLS[i];
    glyph.forEach((strokePoints) => {
      const at = ([u, v]) => [
        cell.x - LETTER_SIZE.w / 2 + u * LETTER_SIZE.w,
        cell.y - LETTER_SIZE.h / 2 + v * LETTER_SIZE.h,
      ];
      polyline(
        raster,
        strokePoints.map(([u, v]) => at([u, v])),
        1.9,
        C.blue,
        alpha * 0.95,
        p,
      );
    });
  }
}

function roundRectPage(raster, alpha) {
  const { x, y, w, h } = PAGE;
  raster.ellipse(x + w / 2, y + h - 1, w * 0.56, 4.5, shade(C.floor, -0.5), 0.16 * alpha);
  raster.roundRect(x - 1.5, y - 1.5, w + 3, h + 3, 6, C.paperLine, alpha);
  raster.roundRect(x, y, w, h, 5, C.paper, alpha);
  // A folded corner, so it reads as a sheet of paper.
  raster.poly(
    [
      [x + w - 13, y],
      [x + w, y + 13],
      [x + w - 13, y + 13],
    ],
    shade(C.paper, -0.06),
    alpha,
  );
  polyline(
    raster,
    [
      [x + w - 13, y],
      [x + w - 13, y + 13],
      [x + w, y + 13],
    ],
    1.2,
    C.paperLine,
    alpha,
  );
}

/* ----------------------------------------------------------------- timeline -- */

function draw(t) {
  const raster = new Raster(W, H, SAMPLES);
  drawRoom(raster, t);

  // The baby wakes, then leaves the cradle empty as the child climbs out.
  const awake = easeInOut(span(t, 0.2, 0.34));
  const babyAlpha = 1 - span(t, 0.335, 0.375);
  drawCradle(raster, t, awake, babyAlpha);

  // Where the child is along the journey, and its pose.
  const climb = span(t, 0.34, 0.47);
  const climbEase = easeInOut(climb);
  const walk = span(t, 0.47, 0.7);
  const sitRaw = span(t, 0.7, 0.77);
  const sit = easeInOut(sitRaw);

  const kidAlpha = easeOut(span(t, 0.335, 0.4));
  const kidX = t < 0.47 ? lerp(90, 112, climbEase) : lerp(112, 206, easeInOut(walk));
  const kidY = t < 0.47 ? lerp(126, 170, easeIn(climb)) : 170;
  // Perched on the cradle rim before dropping to the floor.
  const climbSit = t < 0.47 ? (1 - climbEase) * 0.6 : 0;

  // A small bounce on every step, and a wobble for those first steps.
  const strides = 5.5;
  const stepPhase = walk * strides * TAU;
  const walking = t >= 0.47 && t < 0.7;
  const bounce = walking ? Math.abs(Math.sin(stepPhase)) * 2.6 : 0;
  const lean = walking ? Math.sin(stepPhase) * 0.4 : 0;
  // Arms out for balance while those first steps are happening.
  const armsOut = easeInOut(span(t, 0.44, 0.5)) * (1 - span(t, 0.66, 0.72));

  // The pencil follows the letter being written.
  const progress = letterProgress(t);
  const writing = t > 0.788 && t < 0.968;
  const activeIndex = progress.reduce((found, p, i) => (p > 0 && p < 1 ? i : found), 0);
  const cell = LETTER_CELLS[writing ? activeIndex : 0];
  const jitter = writing ? Math.sin(t * TAU * 9) * 1.6 : 0;
  const pencilTarget = [
    cell.x + (progress[activeIndex] - 0.5) * 6 + jitter,
    cell.y + 2 + Math.cos(t * TAU * 7) * 2,
  ];
  const pencil = writing ? 1 : sitRaw > 0.6 ? 0.85 : 0;

  // The page slides in as the child sits down.
  drawPage(raster, t, progress);

  // Contact shadow follows the child.
  if (kidAlpha > 0.02) {
    raster.ellipse(kidX, 171, 16, 3.6, shade(C.floor, -0.45), 0.14 * kidAlpha);
  }

  drawKid(raster, {
    x: kidX,
    y: kidY - bounce,
    scale: 1,
    alpha: kidAlpha,
    sit: Math.max(sit, climbSit),
    step: stepPhase,
    lean,
    armsOut,
    eyes: 'open',
    smile: 1,
    pencil,
    pencilTarget,
  });

  // Footstep puffs while walking.
  if (walking) {
    for (let i = 0; i < 2; i += 1) {
      const local = (walk * strides + i * 0.5) % 1;
      const puffX = kidX - 14 - local * 10;
      const puffAlpha = (1 - local) * 0.4;
      raster.ellipse(puffX, 171 - local * 3, 2.6 + local * 2, 1.6 + local, '#FFFFFF', puffAlpha);
    }
  }

  // Sparkles at the two milestones: waking up, and finishing a letter.
  const wakeTwinkle = span(t, 0.3, 0.34) * (1 - span(t, 0.42, 0.5));
  if (wakeTwinkle > 0.05) {
    const tw = Math.sin(t * TAU * 5);
    sparkle(raster, 116, 92, 7 + tw * 1.5, C.amber, wakeTwinkle * 0.8);
    sparkle(raster, 44, 78, 5.5 - tw, C.violet, wakeTwinkle * 0.65);
  }

  const letterTimes = [0.845, 0.905, 0.958];
  letterTimes.forEach((finish, index) => {
    const after = span(t, finish, finish + 0.05) * (1 - span(t, finish + 0.05, finish + 0.1));
    if (after > 0.05) {
      const tw = Math.sin(t * TAU * 6);
      sparkle(
        raster,
        kidX + 6 + tw * 2,
        120 - index * 2,
        5 + index + tw,
        [C.coral, C.green, C.violet][index],
        after * 0.9,
      );
    }
  });

  // Soft cream veil at both ends of the loop, so the child fades out and the
  // sleeping cradle fades in. Both edges sit at the same veil strength, which
  // keeps the repeat seamless and stops the first frame being a blank card.
  const veil = 0.72;
  const fade = Math.max((1 - span(t, 0, 0.05)) * veil, span(t, 0.952, 1) * veil);
  if (fade > 0.002) {
    raster.rect(0, 0, W, H, C.bead, clamp01(fade));
  }

  return raster.toRGBA();
}

/* ------------------------------------------------------------------ output -- */

export { draw, W, H };

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const outputDir = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    'assets',
    'animations',
  );
  fs.mkdirSync(outputDir, { recursive: true });

  const encoder = GIFEncoder();

  for (let frame = 0; frame < FRAMES; frame += 1) {
    const rgba = draw(frame / FRAMES);
    const palette = quantize(rgba, COLORS, { format: 'rgb565' });
    const index = applyPalette(rgba, palette, 'rgb565');
    encoder.writeFrame(index, W, H, { palette, delay: DELAY_MS });
  }

  encoder.finish();
  const target = path.join(outputDir, 'baby-milestones.gif');
  fs.writeFileSync(target, Buffer.from(encoder.bytes()));

  const kb = (fs.statSync(target).size / 1024).toFixed(0);
  console.log(
    `baby-milestones.gif  ${W}x${H}  ${FRAMES} frames @ ${DELAY_MS}ms  ${kb} KB`,
  );
}
