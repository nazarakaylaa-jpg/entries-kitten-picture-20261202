// Cutest Kitten Picture Showdown — u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115
// A tiny procedural kitten portrait: a baby kitten with huge sparkling eyes
// peeking out of a knitted blanket draped over a warm basket, one little paw
// over the edge, a small butterfly hovering nearby. Warm golden light, no text.
// Pure Node (no dependencies): own raster painter + own PNG encoder (zlib).
// Deterministic: every random choice comes from a seeded PRNG, so two runs
// produce byte-identical output.
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------------------
// Deterministic PRNG (mulberry32) and small math helpers
// ---------------------------------------------------------------------------
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261202);
const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const sstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

type RGB = [number, number, number];

// ---------------------------------------------------------------------------
// Float RGB canvas with alpha compositing
// ---------------------------------------------------------------------------
const img = new Float32Array(W * H * 3);

function blendPx(x: number, y: number, r: number, g: number, b: number, a: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const i = (y * W + x) * 3;
  const ia = 1 - a;
  img[i] = r * a + img[i] * ia;
  img[i + 1] = g * a + img[i + 1] * ia;
  img[i + 2] = b * a + img[i + 2] * ia;
}

function mix(c1: RGB, c2: RGB, t: number): RGB {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}

// Vertical gradient over the whole canvas.
function vgrad(cTop: RGB, cBot: RGB): void {
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const c = mix(cTop, cBot, t);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      img[i] = c[0];
      img[i + 1] = c[1];
      img[i + 2] = c[2];
    }
  }
}

// Soft radial glow: colour fades from alpha at r0 to 0 at r1.
function radialGlow(cx: number, cy: number, r0: number, r1: number, c: RGB, alpha: number): void {
  const x0 = Math.max(0, Math.floor(cx - r1));
  const x1 = Math.min(W - 1, Math.ceil(cx + r1));
  const y0 = Math.max(0, Math.floor(cy - r1));
  const y1 = Math.min(H - 1, Math.ceil(cy + r1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d >= r1) continue;
      const a = alpha * (d <= r0 ? 1 : 1 - sstep(r0, r1, d));
      blendPx(x, y, c[0], c[1], c[2], a);
    }
  }
}

// Soft-edged filled disc.
function disc(cx: number, cy: number, r: number, c: RGB, alpha: number, soft = 0.12): void {
  const x0 = Math.max(0, Math.floor(cx - r - 1));
  const x1 = Math.min(W - 1, Math.ceil(cx + r + 1));
  const y0 = Math.max(0, Math.floor(cy - r - 1));
  const y1 = Math.min(H - 1, Math.ceil(cy + r + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x - cx, y - cy) / r;
      if (d >= 1) continue;
      blendPx(x, y, c[0], c[1], c[2], alpha * (1 - sstep(1 - soft, 1, d)));
    }
  }
}

// Soft-edged filled ellipse, optionally rotated (radians).
function ellipse(
  cx: number, cy: number, rx: number, ry: number, rot: number,
  c: RGB, alpha: number, soft = 0.1,
  clip?: (x: number, y: number) => boolean,
): void {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const R = Math.max(rx, ry) + 1;
  const x0 = Math.max(0, Math.floor(cx - R));
  const x1 = Math.min(W - 1, Math.ceil(cx + R));
  const y0 = Math.max(0, Math.floor(cy - R));
  const y1 = Math.min(H - 1, Math.ceil(cy + R));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (clip && !clip(x, y)) continue;
      const dx = x - cx;
      const dy = y - cy;
      const u = (dx * cos + dy * sin) / rx;
      const v = (-dx * sin + dy * cos) / ry;
      const d = Math.hypot(u, v);
      if (d >= 1) continue;
      blendPx(x, y, c[0], c[1], c[2], alpha * (1 - sstep(1 - soft, 1, d)));
    }
  }
}

// Radial-gradient disc: inner colour at centre fading to outer colour at rim.
function radialDisc(cx: number, cy: number, r: number, cIn: RGB, cOut: RGB, alpha: number): void {
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(W - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(H - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x - cx, y - cy) / r;
      if (d >= 1) continue;
      const c = mix(cIn, cOut, sstep(0.15, 1, d));
      blendPx(x, y, c[0], c[1], c[2], alpha * (1 - sstep(0.96, 1, d)));
    }
  }
}

// Scanline filled polygon (simple, non self-intersecting).
function polyFill(pts: Array<[number, number]>, c: RGB, alpha: number): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of pts) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const y0 = Math.max(0, Math.floor(minY));
  const y1 = Math.min(H - 1, Math.ceil(maxY));
  for (let y = y0; y <= y1; y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1p] = pts[i];
      const [x2, y2p] = pts[(i + 1) % pts.length];
      if ((y1p <= y && y2p > y) || (y2p <= y && y1p > y)) {
        xs.push(x1 + ((y - y1p) / (y2p - y1p)) * (x2 - x1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.ceil(xs[k]));
      const xb = Math.min(W - 1, Math.floor(xs[k + 1]));
      for (let x = xa; x <= xb; x++) blendPx(x, y, c[0], c[1], c[2], alpha);
    }
  }
}

// Points along a quadratic bezier curve.
function quadPts(
  p0: [number, number], cp: [number, number], p1: [number, number], n = 24,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * p0[0] + 2 * u * t * cp[0] + t * t * p1[0],
      u * u * p0[1] + 2 * u * t * cp[1] + t * t * p1[1],
    ]);
  }
  return out;
}

// Thick polyline stroke by stamping soft discs along the points.
function strokePts(pts: Array<[number, number]>, width: number, c: RGB, alpha: number): void {
  const r = width / 2;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const d = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(1, Math.ceil(d / Math.max(1, r * 0.6)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      disc(lerp(x1, x2, t), lerp(y1, y2, t), r, c, alpha, 0.45);
    }
  }
}

function line(x1: number, y1: number, x2: number, y2: number, w: number, c: RGB, a: number): void {
  strokePts([[x1, y1], [x2, y2]], w, c, a);
}

// Separable box blur on a float RGB buffer (in place, radius r).
function boxBlur(buf: Float32Array, radius: number, passes: number): void {
  const tmp = new Float32Array(W * H * 3);
  for (let p = 0; p < passes; p++) {
    // Horizontal.
    for (let y = 0; y < H; y++) {
      let sr = 0, sg = 0, sb = 0;
      const row = y * W;
      for (let x = -radius; x <= radius; x++) {
        const xx = clamp(x, 0, W - 1);
        const i = (row + xx) * 3;
        sr += buf[i]; sg += buf[i + 1]; sb += buf[i + 2];
      }
      for (let x = 0; x < W; x++) {
        const i = (row + x) * 3;
        const n = 2 * radius + 1;
        tmp[i] = sr / n; tmp[i + 1] = sg / n; tmp[i + 2] = sb / n;
        const xa = clamp(x - radius, 0, W - 1);
        const xb = clamp(x + radius + 1, 0, W - 1);
        const ia = (row + xa) * 3;
        const ib = (row + xb) * 3;
        sr += buf[ib] - buf[ia]; sg += buf[ib + 1] - buf[ia + 1]; sb += buf[ib + 2] - buf[ia + 2];
      }
    }
    // Vertical.
    for (let x = 0; x < W; x++) {
      let sr = 0, sg = 0, sb = 0;
      for (let y = -radius; y <= radius; y++) {
        const yy = clamp(y, 0, H - 1);
        const i = (yy * W + x) * 3;
        sr += tmp[i]; sg += tmp[i + 1]; sb += tmp[i + 2];
      }
      for (let y = 0; y < H; y++) {
        const i = (y * W + x) * 3;
        const n = 2 * radius + 1;
        buf[i] = sr / n; buf[i + 1] = sg / n; buf[i + 2] = sb / n;
        const ya = clamp(y - radius, 0, H - 1);
        const yb = clamp(y + radius + 1, 0, H - 1);
        const ia = (ya * W + x) * 3;
        const ib = (yb * W + x) * 3;
        sr += tmp[ib] - tmp[ia]; sg += tmp[ib + 1] - tmp[ia + 1]; sb += tmp[ib + 2] - tmp[ia + 2];
      }
    }
  }
}

// Composite a blurred layer over the main image ADDITIVELY (the layer is
// mostly black, so a normal mix would darken the whole picture).
function compositeLayer(layer: Float32Array, alpha: number): void {
  for (let i = 0; i < W * H * 3; i++) {
    img[i] = Math.min(255, img[i] + layer[i] * alpha);
  }
}

// ---------------------------------------------------------------------------
// PNG encoder (truecolour RGB, per-row filter 0 or 2 chosen by cost)
// ---------------------------------------------------------------------------
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePng(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  const prev = new Uint8Array(W * 3);
  for (let y = 0; y < H; y++) {
    const row = new Uint8Array(W * 3);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      row[x * 3] = clamp(Math.round(img[i]), 0, 255);
      row[x * 3 + 1] = clamp(Math.round(img[i + 1]), 0, 255);
      row[x * 3 + 2] = clamp(Math.round(img[i + 2]), 0, 255);
    }
    // Cost of filter 0 (none) vs filter 2 (up) for this row.
    let cost0 = 0;
    let cost2 = 0;
    for (let i = 0; i < row.length; i++) {
      cost0 += Math.abs(row[i] - 128);
      cost2 += Math.abs(((row[i] - prev[i] + 256) % 256) - 128);
    }
    const off = y * (1 + W * 3);
    if (cost2 < cost0) {
      raw[off] = 2;
      for (let i = 0; i < row.length; i++) raw[off + 1 + i] = (row[i] - prev[i] + 256) % 256;
    } else {
      raw[off] = 0;
      raw.set(row, off + 1);
    }
    prev.set(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------
const CREAM: RGB = [248, 233, 210];
const CREAM_DARK: RGB = [238, 214, 180];
const GINGER: RGB = [229, 158, 94];
const GINGER_DARK: RGB = [201, 122, 61];
const GINGER_LIGHT: RGB = [240, 186, 128];
const BROWN_DARK: RGB = [94, 58, 32];
const PINK: RGB = [242, 160, 168];
const PINK_DEEP: RGB = [232, 122, 138];
const BASKET: RGB = [169, 116, 63];
const BASKET_DARK: RGB = [126, 80, 39];
const BASKET_LIGHT: RGB = [201, 143, 86];
const BLANKET: RGB = [246, 227, 196];
const TERRA: RGB = [217, 123, 79];
const MUSTARD: RGB = [232, 169, 79];
const EYE_AMBER_IN: RGB = [242, 193, 78];
const EYE_AMBER_OUT: RGB = [168, 100, 20];
const PUPIL: RGB = [30, 18, 8];

// Head geometry (shared by the scene and its clip test).
const HEAD = { cx: 512, cy: 480, rx: 238, ry: 222 };
const inHead = (x: number, y: number): boolean => {
  const u = (x - HEAD.cx) / HEAD.rx;
  const v = (y - HEAD.cy) / HEAD.ry;
  return u * u + v * v <= 1;
};

// Top edge of the draped blanket (a gentle wave), used by the paw too.
function blanketTopY(x: number): number {
  return 748 + 26 * Math.sin((x - 100) * 0.011) + 10 * Math.sin((x - 100) * 0.023);
}

// ---------------------------------------------------------------------------
// Scene part 1: background, bokeh, basket, blanket
// ---------------------------------------------------------------------------
function paintBackground(): void {
  vgrad([255, 239, 214], [246, 199, 155]);
  radialGlow(512, 430, 60, 540, [255, 243, 217], 0.85);
  radialGlow(300, 180, 0, 420, [255, 250, 230], 0.35);

  // Soft golden bokeh on its own layer, blurred for a dreamy backdrop.
  const layer = new Float32Array(W * H * 3);
  const save = img;
  // Draw bokeh circles straight into the layer via a temporary swap.
  const bokehCols: RGB[] = [[255, 255, 255], [255, 214, 140], [255, 183, 150], [255, 236, 190]];
  for (let i = 0; i < 16; i++) {
    const bx = 40 + rnd() * (W - 80);
    const by = 30 + rnd() * 420;
    const br = 16 + rnd() * 46;
    const bc = bokehCols[Math.floor(rnd() * bokehCols.length)];
    const ba = 0.10 + rnd() * 0.14;
    const x0 = Math.max(0, Math.floor(bx - br));
    const x1 = Math.min(W - 1, Math.ceil(bx + br));
    const y0 = Math.max(0, Math.floor(by - br));
    const y1 = Math.min(H - 1, Math.ceil(by + br));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x - bx, y - by) / br;
        if (d >= 1) continue;
        const idx = (y * W + x) * 3;
        const a = ba * (1 - sstep(0.55, 1, d));
        layer[idx] = bc[0] * a + layer[idx] * (1 - a);
        layer[idx + 1] = bc[1] * a + layer[idx + 1] * (1 - a);
        layer[idx + 2] = bc[2] * a + layer[idx + 2] * (1 - a);
      }
    }
  }
  void save;
  boxBlur(layer, 9, 2);
  compositeLayer(layer, 0.55);

  // Soft ground shadow under the basket.
  ellipse(512, 990, 430, 46, 0, [120, 70, 35], 0.16, 0.45);
}

function paintBasket(): void {
  // Body.
  for (let y = 700; y < H; y++) {
    for (let x = 100; x <= 924; x++) {
      blendPx(x, y, BASKET[0], BASKET[1], BASKET[2], 1);
    }
  }
  // Woven look: horizontal bands and staggered vertical slats.
  for (let y = 712; y < H; y += 26) {
    line(100, y, 924, y, 4, BASKET_DARK, 0.30);
    line(100, y + 13, 924, y + 13, 3, BASKET_LIGHT, 0.22);
  }
  for (let row = 0; row < 12; row++) {
    const y0 = 700 + row * 26;
    const off = row % 2 === 0 ? 0 : 17;
    for (let x = 100 + off; x <= 924; x += 34) {
      line(x, y0 + 2, x, Math.min(H - 1, y0 + 24), 4, BASKET_DARK, 0.16);
    }
  }
  // Top rim: a thick rounded band with a darker opening.
  ellipse(512, 700, 412, 46, 0, BASKET_LIGHT, 1, 0.08);
  ellipse(512, 700, 378, 32, 0, [110, 66, 30], 1, 0.1);
  ellipse(512, 700, 378, 32, 0, [84, 48, 22], 0.55, 0.25);
  // Rim highlight along the front edge.
  strokePts(quadPts([130, 706], [512, 752], [894, 706], 40), 6, [232, 178, 118], 0.5);
}

function paintBlanket(): void {
  // Draped shape over the basket's front-left, wavy top edge.
  const top: Array<[number, number]> = [];
  for (let x = 100; x <= 740; x += 8) top.push([x, blanketTopY(x)]);
  const pts: Array<[number, number]> = [
    ...top,
    [768, 860],
    [768, H],
    [100, H],
  ];
  polyFill(pts, BLANKET, 1);
  // Soft fold shadow just under the wavy top edge.
  strokePts(top, 30, [120, 70, 35], 0.10);
  strokePts(top, 5, [255, 248, 235], 0.18);
  // Terracotta + mustard stripes across the blanket (soft, not flat bands).
  for (let y = 868; y < 898; y++) for (let x = 100; x <= 768; x++) blendPx(x, y, TERRA[0], TERRA[1], TERRA[2], 0.55);
  for (let y = 950; y < 976; y++) for (let x = 100; x <= 768; x++) blendPx(x, y, MUSTARD[0], MUSTARD[1], MUSTARD[2], 0.55);
  // Chunky knit: rows of little "V" stitches.
  for (let row = 0; row < 11; row++) {
    const y = 772 + row * 24;
    const off = row % 2 === 0 ? 0 : 12;
    for (let x = 116 + off; x <= 752; x += 24) {
      if (y < blanketTopY(x) + 8) continue;
      line(x - 7, y, x, y + 8, 2.5, [190, 150, 105], 0.30);
      line(x, y + 8, x + 7, y, 2.5, [190, 150, 105], 0.30);
    }
  }
}

// ---------------------------------------------------------------------------
// Scene part 2: the kitten
// ---------------------------------------------------------------------------
function ear(side: 1 | -1): void {
  // Outer ear: a soft triangle with a rounded tip, built from two beziers.
  const bx1 = side === 1 ? 352 : 672;
  const bx2 = side === 1 ? 478 : 546;
  const tipX = side === 1 ? 402 : 622;
  const tipY = 168;
  const baseY = side === 1 ? 330 : 330;
  const left = quadPts([bx1, baseY], [side === 1 ? 352 : 676, 215], [tipX, tipY], 18);
  const right = quadPts([tipX, tipY], [side === 1 ? 452 : 572, 205], [bx2, baseY], 18);
  polyFill([...left, ...right], CREAM, 1);
  disc(tipX, tipY + 6, 26, CREAM, 1, 0.3);
  // Ginger wash on the outer ear.
  const gLeft = quadPts([bx1 + 14 * side, baseY - 8], [side === 1 ? 366 : 662, 235], [tipX, tipY + 10], 14);
  const gRight = quadPts([tipX, tipY + 10], [side === 1 ? 438 : 586, 228], [bx2 - 14 * side, baseY - 8], 14);
  polyFill([...gLeft, ...gRight], GINGER, 0.55);
  // Pink inner ear.
  const iLeft = quadPts([bx1 + 34 * side, baseY - 14], [side === 1 ? 382 : 642, 250], [tipX, tipY + 26], 12);
  const iRight = quadPts([tipX, tipY + 26], [side === 1 ? 424 : 600, 246], [bx2 - 34 * side, baseY - 14], 12);
  polyFill([...iLeft, ...iRight], PINK, 0.92);
  const i2Left = quadPts([bx1 + 52 * side, baseY - 22], [side === 1 ? 392 : 632, 262], [tipX, tipY + 34], 10);
  const i2Right = quadPts([tipX, tipY + 34], [side === 1 ? 414 : 610, 260], [bx2 - 52 * side, baseY - 22], 10);
  polyFill([...i2Left, ...i2Right], [226, 110, 128], 0.55);
}

function paintKitten(): void {
  // Soft drop shadow behind the head so it lifts off the background.
  ellipse(512, 500, 250, 225, 0, [150, 90, 40], 0.14, 0.5);

  ear(1);
  ear(-1);

  // Head base: a big round face.
  ellipse(HEAD.cx, HEAD.cy, HEAD.rx, HEAD.ry, 0, CREAM, 1, 0.04);
  // Gentle shading: darker at the rim, light on the forehead.
  radialDisc(HEAD.cx, HEAD.cy, 238, [255, 244, 224], [232, 200, 160], 0.22);
  radialGlow(512, 380, 0, 200, [255, 250, 235], 0.30);

  // Ginger patches, clipped to the head silhouette.
  ellipse(512, 322, 132, 80, 0, GINGER, 0.95, 0.35, inHead);
  ellipse(330, 420, 92, 112, -0.35, GINGER, 0.9, 0.4, inHead);
  ellipse(700, 520, 56, 82, 0.3, GINGER_LIGHT, 0.85, 0.4, inHead);
  ellipse(512, 322, 96, 52, 0, GINGER_LIGHT, 0.7, 0.4, inHead);
  // Forehead stripes.
  strokePts(quadPts([452, 300], [512, 322], [572, 300], 20), 13, GINGER_DARK, 0.22);
  strokePts(quadPts([462, 268], [512, 288], [562, 268], 20), 11, GINGER_DARK, 0.20);
  strokePts(quadPts([440, 336], [512, 356], [584, 336], 20), 10, GINGER_DARK, 0.16);

  // Fluffy cheek scallops along the jaw (angles 20..160 deg = bottom half,
  // since +y is down). Small and tucked just inside the head edge so they
  // read as fur tufts, not bumps.
  for (let a = 20; a <= 160; a += 13) {
    const rad = (a * Math.PI) / 180;
    const fx = HEAD.cx + Math.cos(rad) * (HEAD.rx - 14);
    const fy = HEAD.cy + Math.sin(rad) * (HEAD.ry - 12);
    disc(fx, fy, 13 + rnd() * 6, CREAM, 0.9, 0.7);
  }

  paintEyes();
  paintFace();

  // Fur texture: thousands of short strokes following the fur flow.
  for (let i = 0; i < 2600; i++) {
    const ang = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd());
    const x = HEAD.cx + Math.cos(ang) * HEAD.rx * rr * 0.98;
    const y = HEAD.cy + Math.sin(ang) * HEAD.ry * rr * 0.98;
    if (!inHead(x, y)) continue;
    const flow = Math.atan2(y - 380, x - 512) + (rnd() - 0.5) * 0.7;
    const len = 5 + rnd() * 7;
    const gingerZone =
      (Math.hypot(x - 512, (y - 322) * 1.4) < 120 && y < 400) ||
      Math.hypot(x - 330, y - 420) < 95;
    const c: RGB = gingerZone
      ? mix(GINGER, GINGER_DARK, rnd() * 0.7)
      : mix(CREAM, CREAM_DARK, rnd() * 0.8);
    line(
      x, y,
      x + Math.cos(flow) * len, y + Math.sin(flow) * len,
      1.6 + rnd() * 0.9, c, 0.05 + rnd() * 0.08,
    );
  }
  // A few longer guard hairs on the cheeks.
  for (let i = 0; i < 90; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const x = 512 + side * (180 + rnd() * 45);
    const y = 520 + rnd() * 90;
    line(x, y, x + side * (10 + rnd() * 10), y + 14 + rnd() * 10, 1.5, CREAM_DARK, 0.25);
  }
}

function paintEyes(): void {
  for (const side of [1, -1] as const) {
    const ex = 512 + side * 98;
    const ey = 468;
    // Socket shadow, dark rim, amber iris, vertical pupil, sparkles.
    disc(ex, ey, 63, [120, 80, 45], 0.16, 0.5);
    disc(ex, ey, 58, [74, 44, 20], 1, 0.06);
    radialDisc(ex, ey, 53, EYE_AMBER_IN, EYE_AMBER_OUT, 1);
    // Iris striations: fine radial flecks.
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2;
      const r0 = 14 + rnd() * 8;
      const r1 = 34 + rnd() * 16;
      line(
        ex + Math.cos(a) * r0, ey + Math.sin(a) * r0,
        ex + Math.cos(a) * r1, ey + Math.sin(a) * r1,
        1.6, i % 2 === 0 ? [120, 66, 12] : [255, 214, 120], 0.28,
      );
    }
    ellipse(ex, ey, 13, 36, 0, PUPIL, 1, 0.05);
    disc(ex - 2, ey + 2, 15, [20, 12, 6], 0.35, 0.4);
    // Big catchlights: the sparkle that makes the eyes melt.
    disc(ex - 19, ey - 21, 15, [255, 255, 255], 0.96, 0.25);
    disc(ex + 17, ey + 15, 6.5, [255, 255, 255], 0.85, 0.3);
    disc(ex - 8, ey - 30, 4, [255, 255, 255], 0.7, 0.3);
    // Gentle upper lid line.
    strokePts(quadPts([ex - 54, ey - 16], [ex, ey - 60], [ex + 54, ey - 16], 20), 6, [122, 74, 40], 0.5);
    // Lower lid hint.
    strokePts(quadPts([ex - 40, ey + 42], [ex, ey + 56], [ex + 40, ey + 42], 16), 4, [190, 140, 95], 0.35);
  }
}

function paintFace(): void {
  // Nose: a tiny rounded pink triangle.
  polyFill([[498, 574], [526, 574], [512, 593]], PINK_DEEP, 1);
  disc(498, 575, 7, PINK_DEEP, 1, 0.3);
  disc(526, 575, 7, PINK_DEEP, 1, 0.3);
  disc(512, 592, 7, PINK_DEEP, 1, 0.3);
  disc(505, 579, 4, [255, 210, 215], 0.9, 0.3);
  // Philtrum + little "w" mouth.
  line(512, 594, 512, 615, 3, [122, 74, 56], 0.85);
  strokePts(quadPts([512, 615], [496, 630], [478, 620], 12), 3.5, [122, 74, 56], 0.8);
  strokePts(quadPts([512, 615], [528, 630], [546, 620], 12), 3.5, [122, 74, 56], 0.8);
  // Blush.
  ellipse(352, 548, 44, 26, -0.15, [242, 165, 142], 0.38, 0.5);
  ellipse(672, 548, 44, 26, 0.15, [242, 165, 142], 0.38, 0.5);
  // Whiskers, three a side, fine and pale.
  for (const side of [1, -1] as const) {
    const sx = 512 + side * 168;
    const rows: Array<[[number, number], [number, number], [number, number]]> = [
      [[sx, 532], [sx + side * 70, 512], [sx + side * 140, 496]],
      [[sx, 556], [sx + side * 72, 552], [sx + side * 142, 548]],
      [[sx, 580], [sx + side * 68, 592], [sx + side * 136, 604]],
    ];
    for (const [p0, cp, p1] of rows) {
      strokePts(quadPts(p0, cp, p1, 20), 2.4, [255, 246, 232], 0.72);
    }
  }
}

// One little paw draped over the blanket's wavy edge.
function paintPaw(): void {
  const px = 610;
  const py = blanketTopY(px) + 4;
  ellipse(px, py + 34, 66, 16, 0, [120, 70, 35], 0.14, 0.5);
  ellipse(px, py + 18, 58, 40, 0, CREAM, 1, 0.08);
  ellipse(px, py + 2, 46, 26, 0, GINGER_LIGHT, 0.55, 0.3);
  // Toe separations.
  line(px - 18, py + 26, px - 16, py + 44, 3, CREAM_DARK, 0.55);
  line(px + 18, py + 26, px + 16, py + 44, 3, CREAM_DARK, 0.55);
  // Pink toe beans peeking at the edge.
  ellipse(px - 26, py + 42, 10, 7, 0, PINK, 0.95, 0.3);
  ellipse(px, py + 46, 10, 7, 0, PINK, 0.95, 0.3);
  ellipse(px + 26, py + 42, 10, 7, 0, PINK, 0.95, 0.3);
  // A few fur strokes on the paw.
  for (let i = 0; i < 60; i++) {
    const x = px - 50 + rnd() * 100;
    const y = py - 14 + rnd() * 40;
    line(x, y, x + 4 + rnd() * 6, y + 5, 1.5, CREAM_DARK, 0.12);
  }
}

// A small orange butterfly hovering by the kitten's ear — the fresh detail.
function paintButterfly(): void {
  const bx = 792;
  const by = 296;
  disc(bx, by, 46, [255, 220, 150], 0.25, 0.6);
  // Upper wings.
  ellipse(bx - 26, by - 18, 30, 20, -0.5, [60, 32, 14], 1, 0.15);
  ellipse(bx + 26, by - 18, 30, 20, 0.5, [60, 32, 14], 1, 0.15);
  ellipse(bx - 24, by - 16, 25, 16, -0.5, [245, 158, 66], 1, 0.15);
  ellipse(bx + 24, by - 16, 25, 16, 0.5, [245, 158, 66], 1, 0.15);
  disc(bx - 22, by - 14, 8, [255, 205, 120], 0.9, 0.3);
  disc(bx + 22, by - 14, 8, [255, 205, 120], 0.9, 0.3);
  // Lower wings.
  ellipse(bx - 18, by + 16, 18, 13, 0.45, [60, 32, 14], 1, 0.15);
  ellipse(bx + 18, by + 16, 18, 13, -0.45, [60, 32, 14], 1, 0.15);
  ellipse(bx - 17, by + 15, 14, 10, 0.45, [250, 178, 92], 1, 0.15);
  ellipse(bx + 17, by + 15, 14, 10, -0.45, [250, 178, 92], 1, 0.15);
  // Body + antennae.
  ellipse(bx, by, 5, 15, 0, [52, 30, 16], 1, 0.2);
  strokePts(quadPts([bx - 3, by - 12], [bx - 12, by - 30], [bx - 18, by - 38], 10), 2, [52, 30, 16], 0.9);
  strokePts(quadPts([bx + 3, by - 12], [bx + 12, by - 30], [bx + 18, by - 38], 10), 2, [52, 30, 16], 0.9);
  disc(bx - 18, by - 38, 2.5, [52, 30, 16], 1, 0.2);
  disc(bx + 18, by - 38, 2.5, [52, 30, 16], 1, 0.2);
}

// ---------------------------------------------------------------------------
// Finish: vignette, warm light, faint grain, then write the PNG.
// ---------------------------------------------------------------------------
function finish(): void {
  // Gentle vignette so the eye stays on the kitten.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = Math.hypot(x - 512, y - 470) / 740;
      const a = 0.13 * sstep(0.55, 1.0, d);
      if (a > 0) blendPx(x, y, 90, 50, 20, a);
    }
  }
  radialGlow(300, 190, 0, 480, [255, 244, 210], 0.12);
  // Faint deterministic grain for a finished, non-flat look.
  for (let i = 0; i < 5200; i++) {
    const x = Math.floor(rnd() * W);
    const y = Math.floor(rnd() * H);
    const v = rnd() > 0.5 ? 255 : 0;
    blendPx(x, y, v, v, v, 0.028);
  }
}

function main(): void {
  paintBackground();
  paintBasket();
  paintBlanket();
  paintKitten();
  paintPaw();
  paintButterfly();
  finish();
  const out = process.env.OUTPUT_PATH ?? "/output/entry.png";
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const png = encodePng();
  fs.writeFileSync(out, png);
  console.log(`wrote ${out} (${png.length} bytes)`);
}

main();
