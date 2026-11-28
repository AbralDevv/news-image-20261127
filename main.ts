/**
 * WORLD NEWS IN ONE DAY — Friday, 27 November 2026 (Revision 6 — 37 verified Friday stories, 11 regions, 12 beats, pixel-polished & lossless-tuned)
 * Clean-room deterministic Node 22+ TypeScript broadsheet renderer (stdlib only).
 * Anchor: makefun anchor faefe5f35d2f89f2a37dd6f43d7d359aad7c393f round 34327068
 *
 * Outputs one 1024x1024 RGB8 PNG to `${MAKEFUN_OUTPUT_DIR || '/output'}/entry.png`.
 * Zero network calls, zero runtime randomness or clock dependence, strictly byte-identical across runs.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';

// ============================================================================
// PART 1: Color Palette & Hand-Written Deterministic RGB8 PNG Encoder
// ============================================================================

type RgbColor = readonly [number, number, number];
type Vec2 = readonly [number, number];

interface Bounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const CANVAS_W = 1024;
const CANVAS_H = 1024;
const MARGIN_X = 14;
const CONTENT_W = CANVAS_W - MARGIN_X * 2; // 996 px

function parseHex(code: string): RgbColor {
  const clean = code.charCodeAt(0) === 35 ? code.slice(1) : code;
  const val = Number.parseInt(clean, 16);
  return [(val >>> 16) & 255, (val >>> 8) & 255, val & 255];
}

function lerpColor(c0: RgbColor, c1: RgbColor, t: number): RgbColor {
  const f = t < 0 ? 0 : t > 1 ? 1 : t;
  return [
    Math.round(c0[0] + (c1[0] - c0[0]) * f),
    Math.round(c0[1] + (c1[1] - c0[1]) * f),
    Math.round(c0[2] + (c1[2] - c0[2]) * f),
  ];
}

const PALETTE = {
  paper: parseHex('#F7F3E8'),
  paperAlt: parseHex('#EFE9DA'),
  card: parseHex('#FFFFFF'),
  rule: parseHex('#D4CFC2'),
  ruleDark: parseHex('#94A3B8'),
  ink: parseHex('#0F172A'),
  inkMid: parseHex('#334155'),
  inkMuted: parseHex('#64748B'),
  navy: parseHex('#0F2040'),
  navyLight: parseHex('#16294D'),
  gold: parseHex('#C9A227'),
  goldMuted: parseHex('#D4A73B'),
  goldBright: parseHex('#F5D06B'),
  crimson: parseHex('#B91C1C'),
  crimsonBg: parseHex('#FEF2F2'),
  amber: parseHex('#B45309'),
  amberBg: parseHex('#FFFBEB'),
  teal: parseHex('#0F766E'),
  dateTint: parseHex('#EAF2F6'),
  dateBg: parseHex('#FEF7F5'),
  mapSea: parseHex('#D7E5F0'),
  mapLand: parseHex('#C7C9B4'),
  mapLandStroke: parseHex('#8F947E'),
  white: parseHex('#FFFFFF'),
  green: parseHex('#15803D'),
  red: parseHex('#B91C1C'),
} as const;

const CRC_LUT = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let rem = i;
  for (let bit = 0; bit < 8; bit++) {
    rem = (rem & 1) !== 0 ? (0xedb88320 ^ (rem >>> 1)) >>> 0 : rem >>> 1;
  }
  CRC_LUT[i] = rem >>> 0;
}

function computeCrc32(bytes: Uint8Array, offset: number, length: number): number {
  let crc = 0xffffffff;
  const end = offset + length;
  for (let i = offset; i < end; i++) {
    crc = CRC_LUT[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function putUint32BE(target: Uint8Array, pos: number, num: number): void {
  target[pos] = (num >>> 24) & 0xff;
  target[pos + 1] = (num >>> 16) & 0xff;
  target[pos + 2] = (num >>> 8) & 0xff;
  target[pos + 3] = num & 0xff;
}

function buildChunk(type4: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12);
  putUint32BE(out, 0, data.length);
  out[4] = type4.charCodeAt(0);
  out[5] = type4.charCodeAt(1);
  out[6] = type4.charCodeAt(2);
  out[7] = type4.charCodeAt(3);
  out.set(data, 8);
  const crc = computeCrc32(out, 4, data.length + 4);
  putUint32BE(out, 8 + data.length, crc);
  return out;
}

function paeth(left: number, up: number, upLeft: number): number {
  const pred = left + up - upLeft;
  const dLeft = Math.abs(pred - left);
  const dUp = Math.abs(pred - up);
  const dUpLeft = Math.abs(pred - upLeft);
  if (dLeft <= dUp && dLeft <= dUpLeft) return left;
  if (dUp <= dUpLeft) return up;
  return upLeft;
}

function deflatePartialSplits(
  raw: Uint8Array,
  rowBytes: number,
  height: number,
  splitRows: readonly number[],
  memLevel: number,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const stream = zlib.createDeflate({ level: 9, memLevel });
    const chunks: Buffer[] = [];
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    stream.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks))));
    stream.on('error', reject);

    const boundaries: number[] = [];
    for (const r of splitRows) {
      if (r > 0 && r < height) boundaries.push(r);
    }
    boundaries.push(height);

    let prev = 0;
    let idx = 0;
    const pushNext = (): void => {
      if (idx >= boundaries.length) {
        stream.end();
        return;
      }
      const endRow = boundaries[idx++];
      stream.write(raw.subarray(prev * rowBytes, endRow * rowBytes));
      prev = endRow;
      if (idx < boundaries.length) {
        stream.flush(zlib.constants.Z_PARTIAL_FLUSH, pushNext);
      } else {
        stream.end();
      }
    };
    pushNext();
  });
}

async function encodePng24(width: number, height: number, rgb: Uint8Array): Promise<Uint8Array> {
  const stride = width * 3;
  const rowBytes = stride + 1;

  // Candidate A: Unfiltered scanlines (filter 0 = None) — preserves exact literal RGB runs across flat broadsheet surfaces
  const rawNone = new Uint8Array(height * rowBytes);
  for (let y = 0; y < height; y++) {
    const dstPos = y * rowBytes;
    rawNone[dstPos] = 0;
    rawNone.set(rgb.subarray(y * stride, (y + 1) * stride), dstPos + 1);
  }

  // Candidate B: Per-row Shannon-entropy adaptive filter (modes 0..4) + Candidate C: Fixed Paeth (mode 4)
  const rawEntropy = new Uint8Array(height * rowBytes);
  const rawPaeth = new Uint8Array(height * rowBytes);
  const scratch: Uint8Array[] = [
    new Uint8Array(stride),
    new Uint8Array(stride),
    new Uint8Array(stride),
    new Uint8Array(stride),
    new Uint8Array(stride),
  ];
  const hist = new Int32Array(256);

  for (let y = 0; y < height; y++) {
    const rowBase = y * stride;
    const prevBase = (y - 1) * stride;
    let chosenFilter = 0;
    let lowestEntropy = Number.POSITIVE_INFINITY;

    for (let mode = 0; mode < 5; mode++) {
      const lineBuf = scratch[mode];
      hist.fill(0);
      for (let x = 0; x < stride; x++) {
        const cur = rgb[rowBase + x];
        const a = x >= 3 ? rgb[rowBase + x - 3] : 0;
        const b = y > 0 ? rgb[prevBase + x] : 0;
        const c = y > 0 && x >= 3 ? rgb[prevBase + x - 3] : 0;
        let residual = cur;
        if (mode === 1) residual = (cur - a) & 0xff;
        else if (mode === 2) residual = (cur - b) & 0xff;
        else if (mode === 3) residual = (cur - ((a + b) >>> 1)) & 0xff;
        else if (mode === 4) residual = (cur - paeth(a, b, c)) & 0xff;
        lineBuf[x] = residual;
        hist[residual] += 1;
      }
      let bits = 0;
      for (let v = 0; v < 256; v++) {
        const n = hist[v];
        if (n > 0) bits -= n * Math.log2(n / stride);
      }
      if (bits < lowestEntropy) {
        lowestEntropy = bits;
        chosenFilter = mode;
      }
    }

    const dstPos = y * rowBytes;
    rawEntropy[dstPos] = chosenFilter;
    rawEntropy.set(scratch[chosenFilter], dstPos + 1);
    rawPaeth[dstPos] = 4;
    rawPaeth.set(scratch[4], dstPos + 1);
  }

  const ihdr = new Uint8Array(13);
  putUint32BE(ihdr, 0, width);
  putUint32BE(ihdr, 4, height);
  ihdr[8] = 8; // 8 bits per channel
  ihdr[9] = 2; // RGB truecolor
  ihdr[10] = 0; // zlib compression
  ihdr[11] = 0; // adaptive filter
  ihdr[12] = 0; // no interlace

  // Losslessly benchmark zlib memLevel, strategy, and deterministic block splits; pick strictly smallest IDAT
  const visualBandSplits = [22, 108, 130, 154, 182, 330, 451, 506, 581, 636, 710, 912, 975];
  const every32Splits: number[] = [];
  for (let r = 32; r < height; r += 32) every32Splits.push(r);

  const streams: Uint8Array[] = [
    new Uint8Array(zlib.deflateSync(rawNone, { level: 9, memLevel: 8 })),
    new Uint8Array(zlib.deflateSync(rawNone, { level: 9, memLevel: 7 })),
    new Uint8Array(zlib.deflateSync(rawNone, { level: 9, memLevel: 6 })),
    new Uint8Array(zlib.deflateSync(rawNone, { level: 9, memLevel: 7, strategy: zlib.constants.Z_FILTERED })),
    await deflatePartialSplits(rawNone, rowBytes, height, visualBandSplits, 7),
    await deflatePartialSplits(rawNone, rowBytes, height, every32Splits, 8),
    new Uint8Array(zlib.deflateSync(rawEntropy, { level: 9, memLevel: 7 })),
    new Uint8Array(zlib.deflateSync(rawEntropy, { level: 9, memLevel: 7, strategy: zlib.constants.Z_FILTERED })),
    new Uint8Array(zlib.deflateSync(rawPaeth, { level: 9, memLevel: 7 })),
  ];

  let compressed = streams[0];
  for (let i = 1; i < streams.length; i++) {
    if (streams[i].length < compressed.length) {
      compressed = streams[i];
    }
  }

  const header = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const cIhdr = buildChunk('IHDR', ihdr);
  const cIdat = buildChunk('IDAT', compressed);
  const cIend = buildChunk('IEND', new Uint8Array(0));

  const png = new Uint8Array(header.length + cIhdr.length + cIdat.length + cIend.length);
  let cursor = 0;
  png.set(header, cursor);
  cursor += header.length;
  png.set(cIhdr, cursor);
  cursor += cIhdr.length;
  png.set(cIdat, cursor);
  cursor += cIdat.length;
  png.set(cIend, cursor);
  return png;
}

// ============================================================================
// PART 2: Anti-Aliased 2D Vector Rasterizer
// ============================================================================

function clampNum(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function distSqToSegment(
  px: number, py: number, x0: number, y0: number, x1: number, y1: number,
): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  if (len2 <= 1e-9) {
    const ex = px - x0;
    const ey = py - y0;
    return ex * ex + ey * ey;
  }
  const t = clampNum(((px - x0) * dx + (py - y0) * dy) / len2, 0, 1);
  const rx = px - (x0 + t * dx);
  const ry = py - (y0 + t * dy);
  return rx * rx + ry * ry;
}

function arcPoints(
  cx: number, cy: number, rx: number, ry: number,
  startDeg: number, endDeg: number, segs = 14,
): Vec2[] {
  const pts: Vec2[] = [];
  const rad0 = (startDeg * Math.PI) / 180;
  const rad1 = (endDeg * Math.PI) / 180;
  for (let i = 0; i <= segs; i++) {
    const a = rad0 + ((rad1 - rad0) * i) / segs;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

function quadPoints(p0: Vec2, p1: Vec2, p2: Vec2, segs = 10): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const inv = 1 - t;
    pts.push([
      inv * inv * p0[0] + 2 * inv * t * p1[0] + t * t * p2[0],
      inv * inv * p0[1] + 2 * inv * t * p1[1] + t * t * p2[1],
    ]);
  }
  return pts;
}

function cubicPoints(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, segs = 12): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const inv = 1 - t;
    pts.push([
      inv * inv * inv * p0[0] + 3 * inv * inv * t * p1[0] + 3 * inv * t * t * p2[0] + t * t * t * p3[0],
      inv * inv * inv * p0[1] + 3 * inv * inv * t * p1[1] + 3 * inv * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return pts;
}

function mergePaths(...lists: readonly (readonly Vec2[])[]): Vec2[] {
  const result: Vec2[] = [];
  for (const list of lists) {
    for (let i = 0; i < list.length; i++) {
      const pt = list[i];
      if (result.length > 0) {
        const last = result[result.length - 1];
        if (Math.abs(pt[0] - last[0]) + Math.abs(pt[1] - last[1]) < 1e-4) continue;
      }
      result.push(pt);
    }
  }
  return result;
}

class RasterSurface {
  readonly width: number;
  readonly height: number;
  readonly buffer: Uint8Array;
  private clip: Bounds;

  constructor(width: number, height: number, fill: RgbColor) {
    this.width = width;
    this.height = height;
    this.buffer = new Uint8Array(width * height * 3);
    this.clip = { left: 0, top: 0, right: width, bottom: height };
    this.fillBackground(fill);
  }

  fillBackground(color: RgbColor): void {
    const buf = this.buffer;
    const r = color[0];
    const g = color[1];
    const b = color[2];
    for (let i = 0; i < buf.length; i += 3) {
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
    }
  }

  clipRegion(x: number, y: number, w: number, h: number, draw: () => void): void {
    const prev = this.clip;
    const next: Bounds = {
      left: Math.max(prev.left, Math.floor(x)),
      top: Math.max(prev.top, Math.floor(y)),
      right: Math.min(prev.right, Math.ceil(x + w)),
      bottom: Math.min(prev.bottom, Math.ceil(y + h)),
    };
    this.clip = next;
    try {
      if (next.right > next.left && next.bottom > next.top) draw();
    } finally {
      this.clip = prev;
    }
  }

  plot(x: number, y: number, color: RgbColor, alpha: number): void {
    if (alpha <= 0) return;
    const c = this.clip;
    if (x < c.left || x >= c.right || y < c.top || y >= c.bottom) return;
    const idx = (y * this.width + x) * 3;
    const buf = this.buffer;
    if (alpha >= 0.998) {
      buf[idx] = color[0];
      buf[idx + 1] = color[1];
      buf[idx + 2] = color[2];
      return;
    }
    const inv = 1 - alpha;
    buf[idx] = (buf[idx] * inv + color[0] * alpha + 0.5) | 0;
    buf[idx + 1] = (buf[idx + 1] * inv + color[1] * alpha + 0.5) | 0;
    buf[idx + 2] = (buf[idx + 2] * inv + color[2] * alpha + 0.5) | 0;
  }

  rect(x: number, y: number, w: number, h: number, color: RgbColor, alpha = 1): void {
    if (w <= 0 || h <= 0 || alpha <= 0) return;
    const c = this.clip;
    const x0 = Math.max(c.left, Math.floor(x));
    const x1 = Math.min(c.right, Math.ceil(x + w));
    const y0 = Math.max(c.top, Math.floor(y));
    const y1 = Math.min(c.bottom, Math.ceil(y + h));
    const rx = x + w;
    const by = y + h;
    for (let py = y0; py < y1; py++) {
      const cy = Math.min(py + 1, by) - Math.max(py, y);
      if (cy <= 0) continue;
      for (let px = x0; px < x1; px++) {
        const cx = Math.min(px + 1, rx) - Math.max(px, x);
        if (cx <= 0) continue;
        this.plot(px, py, color, alpha * cx * cy);
      }
    }
  }

  frame(x: number, y: number, w: number, h: number, strokeW: number, color: RgbColor, alpha = 1): void {
    const t = Math.max(0.5, strokeW);
    this.rect(x, y, w, t, color, alpha);
    this.rect(x, y + h - t, w, t, color, alpha);
    this.rect(x, y + t, t, Math.max(0, h - 2 * t), color, alpha);
    this.rect(x + w - t, y + t, t, Math.max(0, h - 2 * t), color, alpha);
  }

  gradV(x: number, y: number, w: number, h: number, topCol: RgbColor, botCol: RgbColor, alpha = 1): void {
    if (w <= 0 || h <= 0 || alpha <= 0) return;
    const c = this.clip;
    const x0 = Math.max(c.left, Math.floor(x));
    const x1 = Math.min(c.right, Math.ceil(x + w));
    const y0 = Math.max(c.top, Math.floor(y));
    const y1 = Math.min(c.bottom, Math.ceil(y + h));
    const rx = x + w;
    const by = y + h;
    for (let py = y0; py < y1; py++) {
      const cy = Math.min(py + 1, by) - Math.max(py, y);
      if (cy <= 0) continue;
      const col = lerpColor(topCol, botCol, (py + 0.5 - y) / h);
      for (let px = x0; px < x1; px++) {
        const cx = Math.min(px + 1, rx) - Math.max(px, x);
        if (cx <= 0) continue;
        this.plot(px, py, col, alpha * cx * cy);
      }
    }
  }

  roundRect(x: number, y: number, w: number, h: number, radius: number, color: RgbColor, alpha = 1): void {
    if (w <= 0 || h <= 0 || alpha <= 0) return;
    const r = clampNum(radius, 0, Math.min(w, h) * 0.5);
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    const hx = w * 0.5 - r;
    const hy = h * 0.5 - r;
    const c = this.clip;
    const x0 = Math.max(c.left, Math.floor(x - 1));
    const x1 = Math.min(c.right, Math.ceil(x + w + 1));
    const y0 = Math.max(c.top, Math.floor(y - 1));
    const y1 = Math.min(c.bottom, Math.ceil(y + h + 1));
    for (let py = y0; py < y1; py++) {
      const dy = Math.abs(py + 0.5 - cy) - hy;
      const oy = dy > 0 ? dy : 0;
      for (let px = x0; px < x1; px++) {
        const dx = Math.abs(px + 0.5 - cx) - hx;
        const ox = dx > 0 ? dx : 0;
        const sdf = Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
        const cov = clampNum(0.5 - sdf, 0, 1);
        if (cov > 0) this.plot(px, py, color, alpha * cov);
      }
    }
  }

  roundFrame(
    x: number, y: number, w: number, h: number, radius: number,
    strokeW: number, color: RgbColor, alpha = 1,
  ): void {
    if (w <= 0 || h <= 0 || strokeW <= 0 || alpha <= 0) return;
    const r = clampNum(radius, 0, Math.min(w, h) * 0.5);
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    const hx = w * 0.5 - r;
    const hy = h * 0.5 - r;
    const half = strokeW * 0.5;
    const pad = Math.ceil(half) + 2;
    const c = this.clip;
    const x0 = Math.max(c.left, Math.floor(x - pad));
    const x1 = Math.min(c.right, Math.ceil(x + w + pad));
    const y0 = Math.max(c.top, Math.floor(y - pad));
    const y1 = Math.min(c.bottom, Math.ceil(y + h + pad));
    for (let py = y0; py < y1; py++) {
      const dy = Math.abs(py + 0.5 - cy) - hy;
      const oy = dy > 0 ? dy : 0;
      for (let px = x0; px < x1; px++) {
        const dx = Math.abs(px + 0.5 - cx) - hx;
        const ox = dx > 0 ? dx : 0;
        const sdf = Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
        const cov = clampNum(0.5 + (half - Math.abs(sdf)), 0, 1);
        if (cov > 0) this.plot(px, py, color, alpha * cov);
      }
    }
  }

  circle(cx: number, cy: number, r: number, color: RgbColor, alpha = 1): void {
    if (r <= 0 || alpha <= 0) return;
    const c = this.clip;
    const x0 = Math.max(c.left, Math.floor(cx - r - 1));
    const x1 = Math.min(c.right, Math.ceil(cx + r + 1));
    const y0 = Math.max(c.top, Math.floor(cy - r - 1));
    const y1 = Math.min(c.bottom, Math.ceil(cy + r + 1));
    for (let py = y0; py < y1; py++) {
      const dy = py + 0.5 - cy;
      for (let px = x0; px < x1; px++) {
        const dx = px + 0.5 - cx;
        const cov = clampNum(0.5 - (Math.hypot(dx, dy) - r), 0, 1);
        if (cov > 0) this.plot(px, py, color, alpha * cov);
      }
    }
  }

  ring(cx: number, cy: number, r: number, strokeW: number, color: RgbColor, alpha = 1): void {
    if (r <= 0 || strokeW <= 0 || alpha <= 0) return;
    const half = strokeW * 0.5;
    const outer = r + half + 1.5;
    const c = this.clip;
    const x0 = Math.max(c.left, Math.floor(cx - outer));
    const x1 = Math.min(c.right, Math.ceil(cx + outer));
    const y0 = Math.max(c.top, Math.floor(cy - outer));
    const y1 = Math.min(c.bottom, Math.ceil(cy + outer));
    for (let py = y0; py < y1; py++) {
      const dy = py + 0.5 - cy;
      for (let px = x0; px < x1; px++) {
        const dx = px + 0.5 - cx;
        const d = Math.abs(Math.hypot(dx, dy) - r);
        const cov = clampNum(0.5 + (half - d), 0, 1);
        if (cov > 0) this.plot(px, py, color, alpha * cov);
      }
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, color: RgbColor, alpha = 1): void {
    if (rx <= 0 || ry <= 0 || alpha <= 0) return;
    this.polygon(arcPoints(cx, cy, rx, ry, 0, 360, 28), color, alpha);
  }

  polygon(verts: readonly Vec2[], color: RgbColor, alpha = 1): void {
    const n = verts.length;
    if (n < 3 || alpha <= 0) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const [vx, vy] = verts[i];
      if (vx < minX) minX = vx;
      if (vy < minY) minY = vy;
      if (vx > maxX) maxX = vx;
      if (vy > maxY) maxY = vy;
    }

    const c = this.clip;
    const x0 = Math.max(c.left, Math.floor(minX));
    const x1 = Math.min(c.right, Math.ceil(maxX));
    const y0 = Math.max(c.top, Math.floor(minY));
    const y1 = Math.min(c.bottom, Math.ceil(maxY));
    if (x1 <= x0 || y1 <= y0) return;

    const ss = 4;
    const step = 1 / ss;
    const half = 0.5 * step;
    const spanW = x1 - x0;
    const hits = new Uint8Array(spanW);
    const cross: number[] = [];

    for (let py = y0; py < y1; py++) {
      hits.fill(0);
      for (let sy = 0; sy < ss; sy++) {
        const ySample = py + half + sy * step;
        cross.length = 0;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const yi = verts[i][1];
          const yj = verts[j][1];
          if ((yi > ySample) !== (yj > ySample)) {
            const xi = verts[i][0];
            const xj = verts[j][0];
            cross.push(xi + ((ySample - yi) * (xj - xi)) / (yj - yi));
          }
        }
        if (cross.length < 2) continue;
        cross.sort((a, b) => a - b);
        for (let k = 0; k + 1 < cross.length; k += 2) {
          const sx0 = cross[k];
          const sx1 = cross[k + 1];
          const px0 = Math.max(x0, Math.floor(sx0));
          const px1 = Math.min(x1 - 1, Math.floor(sx1));
          for (let px = px0; px <= px1; px++) {
            for (let sx = 0; sx < ss; sx++) {
              const xSample = px + half + sx * step;
              if (xSample >= sx0 && xSample < sx1) hits[px - x0]++;
            }
          }
        }
      }
      for (let i = 0; i < spanW; i++) {
        const hCnt = hits[i];
        if (hCnt > 0) this.plot(x0 + i, py, color, alpha * (hCnt / 16));
      }
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, strokeW: number, color: RgbColor, alpha = 1): void {
    this.strokeSegments([[x0, y0, x1, y1]], strokeW, color, alpha);
  }

  polyline(pts: readonly Vec2[], strokeW: number, color: RgbColor, alpha = 1, closed = false): void {
    if (pts.length === 0 || strokeW <= 0 || alpha <= 0) return;
    if (pts.length === 1) {
      this.circle(pts[0][0], pts[0][1], strokeW * 0.5, color, alpha);
      return;
    }
    const segs: [number, number, number, number][] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      segs.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]]);
    }
    if (closed && pts.length > 2) {
      const last = pts[pts.length - 1];
      segs.push([last[0], last[1], pts[0][0], pts[0][1]]);
    }
    this.strokeSegments(segs, strokeW, color, alpha);
  }

  strokeMultiPath(paths: readonly (readonly Vec2[])[], strokeW: number, color: RgbColor, alpha = 1): void {
    if (paths.length === 0 || strokeW <= 0 || alpha <= 0) return;
    const segs: [number, number, number, number][] = [];
    for (const p of paths) {
      if (p.length === 1) {
        segs.push([p[0][0], p[0][1], p[0][0], p[0][1]]);
      } else {
        for (let i = 0; i < p.length - 1; i++) {
          segs.push([p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]]);
        }
      }
    }
    this.strokeSegments(segs, strokeW, color, alpha);
  }

  private strokeSegments(
    segs: readonly [number, number, number, number][],
    strokeW: number, color: RgbColor, alpha: number,
  ): void {
    if (segs.length === 0 || strokeW <= 0 || alpha <= 0) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < segs.length; i++) {
      const [ax, ay, bx, by] = segs[i];
      if (ax < minX) minX = ax;
      if (bx < minX) minX = bx;
      if (ax > maxX) maxX = ax;
      if (bx > maxX) maxX = bx;
      if (ay < minY) minY = ay;
      if (by < minY) minY = by;
      if (ay > maxY) maxY = ay;
      if (by > maxY) maxY = by;
    }

    const half = strokeW * 0.5;
    const pad = half + 1.2;
    const c = this.clip;
    const x0 = Math.max(c.left, Math.floor(minX - pad));
    const x1 = Math.min(c.right, Math.ceil(maxX + pad));
    const y0 = Math.max(c.top, Math.floor(minY - pad));
    const y1 = Math.min(c.bottom, Math.ceil(maxY + pad));
    const maxDist2 = (half + 0.65) * (half + 0.65);

    for (let py = y0; py < y1; py++) {
      const cy = py + 0.5;
      for (let px = x0; px < x1; px++) {
        const cx = px + 0.5;
        let best2 = maxDist2;
        for (let i = 0; i < segs.length; i++) {
          const [ax, ay, bx, by] = segs[i];
          const d2 = distSqToSegment(cx, cy, ax, ay, bx, by);
          if (d2 < best2) best2 = d2;
        }
        if (best2 >= maxDist2) continue;
        const cov = clampNum(0.5 + (half - Math.sqrt(best2)), 0, 1);
        if (cov > 0) this.plot(px, py, color, alpha * cov);
      }
    }
  }
}

// ============================================================================
// PART 3: Clean-Room Proportional Vector Font & Guaranteed Box-Fit Engine
// Vertical metrics: capTop = 0.0, xHeight = 0.36, baseline = 1.0, desc = 1.24
// ============================================================================

interface VectorGlyph {
  readonly adv: number;
  readonly paths: readonly (readonly Vec2[])[];
  readonly serifPaths?: readonly (readonly Vec2[])[];
}

interface TextStyle {
  readonly size: number;
  readonly color?: RgbColor;
  readonly align?: 'left' | 'center' | 'right';
  readonly weight?: number;
  readonly tracking?: number;
  readonly serif?: boolean;
  readonly scaleX?: number;
  readonly alpha?: number;
}

function makeSCurve(x0: number, x1: number, y0: number, y1: number): Vec2[] {
  const w = x1 - x0;
  const h = y1 - y0;
  const pt = (u: number, v: number): Vec2 => [x0 + u * w, y0 + v * h];
  return mergePaths(
    cubicPoints(pt(0.92, 0.16), pt(0.84, 0.02), pt(0.68, 0.0), pt(0.48, 0.0), 7),
    cubicPoints(pt(0.48, 0.0), pt(0.18, 0.0), pt(0.06, 0.10), pt(0.06, 0.24), 7),
    cubicPoints(pt(0.06, 0.24), pt(0.06, 0.39), pt(0.24, 0.45), pt(0.50, 0.50), 7),
    cubicPoints(pt(0.50, 0.50), pt(0.78, 0.55), pt(0.96, 0.62), pt(0.96, 0.77), 7),
    cubicPoints(pt(0.96, 0.77), pt(0.96, 0.92), pt(0.78, 1.0), pt(0.48, 1.0), 7),
    cubicPoints(pt(0.48, 1.0), pt(0.22, 1.0), pt(0.08, 0.93), pt(0.02, 0.83), 7),
  );
}

function createFontTable(): Record<string, VectorGlyph> {
  const m: Record<string, VectorGlyph> = {};

  // ---- Uppercase A-Z ----
  m['A'] = {
    adv: 0.70,
    paths: [[[0.06, 1.0], [0.35, 0.0], [0.64, 1.0]], [[0.16, 0.68], [0.54, 0.68]]],
    serifPaths: [[[0.01, 1.0], [0.14, 1.0]], [[0.56, 1.0], [0.69, 1.0]]],
  };
  m['B'] = {
    adv: 0.66,
    paths: [
      [[0.10, 0.0], [0.10, 1.0]],
      mergePaths([[0.10, 0.0], [0.34, 0.0]], arcPoints(0.34, 0.24, 0.22, 0.24, -90, 90, 10), [[0.34, 0.48], [0.10, 0.48]]),
      mergePaths([[0.10, 0.48], [0.36, 0.48]], arcPoints(0.36, 0.74, 0.24, 0.26, -90, 90, 10), [[0.36, 1.0], [0.10, 1.0]]),
    ],
    serifPaths: [[[0.04, 0.0], [0.14, 0.0]], [[0.04, 1.0], [0.14, 1.0]]],
  };
  m['C'] = { adv: 0.66, paths: [arcPoints(0.36, 0.50, 0.29, 0.50, 42, 318, 18)] };
  m['D'] = {
    adv: 0.69,
    paths: [
      [[0.10, 0.0], [0.10, 1.0]],
      mergePaths([[0.10, 0.0], [0.28, 0.0]], arcPoints(0.28, 0.50, 0.34, 0.50, -90, 90, 14), [[0.28, 1.0], [0.10, 1.0]]),
    ],
    serifPaths: [[[0.04, 0.0], [0.14, 0.0]], [[0.04, 1.0], [0.14, 1.0]]],
  };
  m['E'] = {
    adv: 0.60,
    paths: [[[0.54, 0.0], [0.10, 0.0], [0.10, 1.0], [0.55, 1.0]], [[0.10, 0.49], [0.47, 0.49]]],
    serifPaths: [[[0.04, 0.0], [0.14, 0.0]], [[0.04, 1.0], [0.14, 1.0]]],
  };
  m['F'] = {
    adv: 0.56,
    paths: [[[0.51, 0.0], [0.10, 0.0], [0.10, 1.0]], [[0.10, 0.49], [0.45, 0.49]]],
    serifPaths: [[[0.04, 1.0], [0.18, 1.0]]],
  };
  m['G'] = {
    adv: 0.70,
    paths: [arcPoints(0.37, 0.50, 0.30, 0.50, 32, 322, 18), [[0.38, 0.53], [0.64, 0.53], [0.64, 1.0]]],
  };
  m['H'] = {
    adv: 0.70,
    paths: [[[0.11, 0.0], [0.11, 1.0]], [[0.59, 0.0], [0.59, 1.0]], [[0.11, 0.49], [0.59, 0.49]]],
    serifPaths: [[[0.04, 0.0], [0.18, 0.0]], [[0.52, 0.0], [0.66, 0.0]], [[0.04, 1.0], [0.18, 1.0]], [[0.52, 1.0], [0.66, 1.0]]],
  };
  m['I'] = { adv: 0.32, paths: [[[0.16, 0.0], [0.16, 1.0]], [[0.06, 0.0], [0.26, 0.0]], [[0.06, 1.0], [0.26, 1.0]]] };
  m['J'] = {
    adv: 0.52,
    paths: [mergePaths([[0.42, 0.0], [0.42, 0.72]], arcPoints(0.24, 0.72, 0.18, 0.28, 0, 175, 10)), [[0.26, 0.0], [0.48, 0.0]]],
  };
  m['K'] = {
    adv: 0.66,
    paths: [[[0.11, 0.0], [0.11, 1.0]], [[0.59, 0.0], [0.11, 0.54]], [[0.25, 0.40], [0.61, 1.0]]],
    serifPaths: [[[0.04, 0.0], [0.18, 0.0]], [[0.04, 1.0], [0.18, 1.0]]],
  };
  m['L'] = { adv: 0.56, paths: [[[0.11, 0.0], [0.11, 1.0], [0.52, 1.0]]], serifPaths: [[[0.04, 0.0], [0.18, 0.0]]] };
  m['M'] = {
    adv: 0.84,
    paths: [[[0.10, 1.0], [0.10, 0.0], [0.42, 0.72], [0.74, 0.0], [0.74, 1.0]]],
    serifPaths: [[[0.03, 1.0], [0.17, 1.0]], [[0.67, 1.0], [0.81, 1.0]]],
  };
  m['N'] = {
    adv: 0.72,
    paths: [[[0.11, 1.0], [0.11, 0.0], [0.61, 1.0], [0.61, 0.0]]],
    serifPaths: [[[0.04, 1.0], [0.18, 1.0]], [[0.54, 0.0], [0.68, 0.0]]],
  };
  m['O'] = { adv: 0.72, paths: [arcPoints(0.36, 0.50, 0.29, 0.50, 0, 360, 20)] };
  m['P'] = {
    adv: 0.62,
    paths: [
      [[0.11, 0.0], [0.11, 1.0]],
      mergePaths([[0.11, 0.0], [0.34, 0.0]], arcPoints(0.34, 0.27, 0.23, 0.27, -90, 90, 10), [[0.34, 0.54], [0.11, 0.54]]),
    ],
    serifPaths: [[[0.04, 1.0], [0.19, 1.0]]],
  };
  m['Q'] = { adv: 0.74, paths: [arcPoints(0.36, 0.50, 0.29, 0.50, 0, 360, 20), [[0.44, 0.74], [0.68, 1.06]]] };
  m['R'] = {
    adv: 0.66,
    paths: [
      [[0.11, 0.0], [0.11, 1.0]],
      mergePaths([[0.11, 0.0], [0.34, 0.0]], arcPoints(0.34, 0.26, 0.22, 0.26, -90, 90, 10), [[0.34, 0.52], [0.11, 0.52]]),
      [[0.36, 0.52], [0.59, 1.0]],
    ],
    serifPaths: [[[0.04, 1.0], [0.19, 1.0]], [[0.52, 1.0], [0.66, 1.0]]],
  };
  m['S'] = { adv: 0.62, paths: [makeSCurve(0.06, 0.56, 0.0, 1.0)] };
  m['T'] = { adv: 0.62, paths: [[[0.04, 0.0], [0.58, 0.0]], [[0.31, 0.0], [0.31, 1.0]]], serifPaths: [[[0.22, 1.0], [0.40, 1.0]]] };
  m['U'] = {
    adv: 0.69,
    paths: [mergePaths([[0.11, 0.0], [0.11, 0.66]], arcPoints(0.345, 0.66, 0.235, 0.34, 180, 0, 12), [[0.58, 0.66], [0.58, 0.0]])],
  };
  m['V'] = { adv: 0.66, paths: [[[0.06, 0.0], [0.33, 1.0], [0.60, 0.0]]] };
  m['W'] = { adv: 0.90, paths: [[[0.06, 0.0], [0.24, 1.0], [0.45, 0.30], [0.66, 1.0], [0.84, 0.0]]] };
  m['X'] = { adv: 0.64, paths: [[[0.08, 0.0], [0.56, 1.0]], [[0.56, 0.0], [0.08, 1.0]]] };
  m['Y'] = {
    adv: 0.62,
    paths: [[[0.06, 0.0], [0.31, 0.50], [0.56, 0.0]], [[0.31, 0.50], [0.31, 1.0]]],
    serifPaths: [[[0.23, 1.0], [0.39, 1.0]]],
  };
  m['Z'] = { adv: 0.62, paths: [[[0.07, 0.0], [0.55, 0.0], [0.07, 1.0], [0.56, 1.0]]] };

  // ---- Lowercase a-z ----
  m['a'] = {
    adv: 0.55,
    paths: [
      mergePaths(quadPoints([0.09, 0.45], [0.26, 0.31], [0.44, 0.44], 8), [[0.44, 0.44], [0.44, 1.0]]),
      mergePaths([[0.44, 0.63], [0.24, 0.63]], arcPoints(0.24, 0.815, 0.17, 0.185, -90, -270, 10), [[0.24, 1.0], [0.44, 0.90]]),
    ],
  };
  m['b'] = { adv: 0.57, paths: [[[0.10, 0.0], [0.10, 1.0]], arcPoints(0.30, 0.68, 0.20, 0.32, 0, 360, 16)] };
  m['c'] = { adv: 0.50, paths: [arcPoints(0.28, 0.68, 0.21, 0.32, 42, 318, 14)] };
  m['d'] = { adv: 0.57, paths: [[[0.47, 0.0], [0.47, 1.0]], arcPoints(0.27, 0.68, 0.20, 0.32, 0, 360, 16)] };
  m['e'] = { adv: 0.54, paths: [mergePaths([[0.07, 0.67], [0.47, 0.67]], arcPoints(0.27, 0.68, 0.20, 0.32, 0, -320, 16))] };
  m['f'] = {
    adv: 0.36,
    paths: [mergePaths(arcPoints(0.28, 0.14, 0.13, 0.14, -30, -180, 8), [[0.15, 0.14], [0.15, 1.0]]), [[0.05, 0.38], [0.31, 0.38]]],
  };
  m['g'] = {
    adv: 0.56,
    paths: [
      arcPoints(0.26, 0.67, 0.19, 0.31, 0, 360, 16),
      mergePaths([[0.45, 0.36], [0.45, 1.06]], arcPoints(0.26, 1.06, 0.19, 0.18, 0, 165, 10)),
    ],
  };
  m['h'] = {
    adv: 0.56,
    paths: [
      [[0.10, 0.0], [0.10, 1.0]],
      mergePaths([[0.10, 0.56]], arcPoints(0.28, 0.56, 0.18, 0.20, 180, 360, 10), [[0.46, 0.56], [0.46, 1.0]]),
    ],
  };
  m['i'] = { adv: 0.26, paths: [[[0.13, 0.36], [0.13, 1.0]], [[0.13, 0.11], [0.13, 0.14]]] };
  m['j'] = {
    adv: 0.28,
    paths: [mergePaths([[0.17, 0.36], [0.17, 1.07]], arcPoints(0.06, 1.07, 0.11, 0.16, 0, 150, 8)), [[0.17, 0.11], [0.17, 0.14]]],
  };
  m['k'] = { adv: 0.52, paths: [[[0.10, 0.0], [0.10, 1.0]], [[0.45, 0.36], [0.10, 0.72]], [[0.22, 0.60], [0.47, 1.0]]] };
  m['l'] = { adv: 0.26, paths: [[[0.13, 0.0], [0.13, 1.0]]] };
  m['m'] = {
    adv: 0.84,
    paths: [
      [[0.09, 0.36], [0.09, 1.0]],
      mergePaths([[0.09, 0.54]], arcPoints(0.255, 0.54, 0.165, 0.18, 180, 360, 8), [[0.42, 0.54], [0.42, 1.0]]),
      mergePaths([[0.42, 0.54]], arcPoints(0.585, 0.54, 0.165, 0.18, 180, 360, 8), [[0.75, 0.54], [0.75, 1.0]]),
    ],
  };
  m['n'] = {
    adv: 0.56,
    paths: [
      [[0.10, 0.36], [0.10, 1.0]],
      mergePaths([[0.10, 0.56]], arcPoints(0.28, 0.56, 0.18, 0.20, 180, 360, 10), [[0.46, 0.56], [0.46, 1.0]]),
    ],
  };
  m['o'] = { adv: 0.56, paths: [arcPoints(0.28, 0.68, 0.21, 0.32, 0, 360, 16)] };
  m['p'] = { adv: 0.57, paths: [[[0.10, 0.36], [0.10, 1.24]], arcPoints(0.30, 0.68, 0.20, 0.32, 0, 360, 16)] };
  m['q'] = { adv: 0.57, paths: [[[0.47, 0.36], [0.47, 1.24]], arcPoints(0.27, 0.68, 0.20, 0.32, 0, 360, 16)] };
  m['r'] = { adv: 0.37, paths: [[[0.10, 0.36], [0.10, 1.0]], arcPoints(0.26, 0.56, 0.16, 0.20, 180, 295, 8)] };
  m['s'] = { adv: 0.48, paths: [makeSCurve(0.05, 0.43, 0.36, 1.0)] };
  m['t'] = {
    adv: 0.37,
    paths: [mergePaths([[0.15, 0.12], [0.15, 0.86]], arcPoints(0.25, 0.86, 0.10, 0.14, 180, 80, 6)), [[0.05, 0.38], [0.31, 0.38]]],
  };
  m['u'] = {
    adv: 0.56,
    paths: [
      mergePaths([[0.10, 0.36], [0.10, 0.78]], arcPoints(0.28, 0.78, 0.18, 0.22, 180, 0, 10), [[0.46, 0.78], [0.46, 0.36]]),
      [[0.46, 0.78], [0.46, 1.0]],
    ],
  };
  m['v'] = { adv: 0.52, paths: [[[0.06, 0.36], [0.26, 1.0], [0.46, 0.36]]] };
  m['w'] = { adv: 0.74, paths: [[[0.05, 0.36], [0.20, 1.0], [0.37, 0.48], [0.54, 1.0], [0.69, 0.36]]] };
  m['x'] = { adv: 0.50, paths: [[[0.06, 0.36], [0.44, 1.0]], [[0.44, 0.36], [0.06, 1.0]]] };
  m['y'] = { adv: 0.52, paths: [[[0.06, 0.36], [0.26, 0.98]], [[0.46, 0.36], [0.20, 1.22], [0.10, 1.24]]] };
  m['z'] = { adv: 0.48, paths: [[[0.06, 0.36], [0.42, 0.36], [0.06, 1.0], [0.43, 1.0]]] };

  // ---- Digits 0-9 ----
  m['0'] = { adv: 0.60, paths: [arcPoints(0.30, 0.50, 0.23, 0.50, 0, 360, 18)] };
  m['1'] = { adv: 0.52, paths: [[[0.12, 0.20], [0.28, 0.0], [0.28, 1.0]], [[0.10, 1.0], [0.44, 1.0]]] };
  m['2'] = { adv: 0.58, paths: [mergePaths(arcPoints(0.29, 0.26, 0.22, 0.26, 195, 390, 12), [[0.07, 1.0], [0.52, 1.0]])] };
  m['3'] = { adv: 0.58, paths: [mergePaths(arcPoints(0.28, 0.24, 0.22, 0.24, 210, 450, 10), arcPoints(0.28, 0.74, 0.23, 0.26, -90, 155, 12))] };
  m['4'] = { adv: 0.60, paths: [[[0.42, 1.0], [0.42, 0.0], [0.06, 0.68], [0.54, 0.68]]] };
  m['5'] = { adv: 0.58, paths: [mergePaths([[0.50, 0.0], [0.11, 0.0], [0.09, 0.45]], arcPoints(0.29, 0.70, 0.23, 0.30, 220, 520, 14))] };
  m['6'] = { adv: 0.59, paths: [mergePaths(arcPoints(0.32, 0.48, 0.24, 0.48, 305, 180, 12), arcPoints(0.30, 0.71, 0.22, 0.29, 180, -180, 16))] };
  m['7'] = { adv: 0.56, paths: [[[0.06, 0.0], [0.50, 0.0], [0.22, 1.0]]] };
  m['8'] = { adv: 0.59, paths: [arcPoints(0.295, 0.24, 0.20, 0.24, 0, 360, 14), arcPoints(0.295, 0.74, 0.23, 0.26, 0, 360, 16)] };
  m['9'] = { adv: 0.59, paths: [arcPoints(0.29, 0.29, 0.22, 0.29, 0, 360, 16), mergePaths([[0.51, 0.29]], arcPoints(0.28, 0.54, 0.23, 0.46, 0, 125, 10))] };

  // ---- Punctuation, Currency & Editorial Symbols ----
  m[' '] = { adv: 0.28, paths: [] };
  m['.'] = { adv: 0.22, paths: [[[0.11, 0.94], [0.11, 0.98]]] };
  m[','] = { adv: 0.24, paths: [[[0.13, 0.93], [0.08, 1.15]]] };
  m[':'] = { adv: 0.24, paths: [[[0.12, 0.42], [0.12, 0.46]], [[0.12, 0.94], [0.12, 0.98]]] };
  m[';'] = { adv: 0.24, paths: [[[0.12, 0.42], [0.12, 0.46]], [[0.12, 0.93], [0.07, 1.15]]] };
  m['!'] = { adv: 0.26, paths: [[[0.13, 0.0], [0.13, 0.72]], [[0.13, 0.94], [0.13, 0.98]]] };
  m['?'] = { adv: 0.52, paths: [mergePaths(arcPoints(0.26, 0.23, 0.19, 0.23, 195, 420, 10), [[0.26, 0.56], [0.26, 0.73]]), [[0.26, 0.94], [0.26, 0.98]]] };
  m["'"] = { adv: 0.20, paths: [[[0.10, 0.0], [0.10, 0.25]]] };
  m['"'] = { adv: 0.34, paths: [[[0.11, 0.0], [0.11, 0.24]], [[0.23, 0.0], [0.23, 0.24]]] };
  m['-'] = { adv: 0.36, paths: [[[0.06, 0.56], [0.30, 0.56]]] };
  m['–'] = { adv: 0.46, paths: [[[0.05, 0.56], [0.41, 0.56]]] };
  m['—'] = { adv: 0.64, paths: [[[0.04, 0.56], [0.60, 0.56]]] };
  m['/'] = { adv: 0.42, paths: [[[0.06, 1.04], [0.36, -0.02]]] };
  m['|'] = { adv: 0.24, paths: [[[0.12, -0.04], [0.12, 1.06]]] };
  m['('] = { adv: 0.32, paths: [arcPoints(0.32, 0.50, 0.22, 0.56, 118, 242, 10)] };
  m[')'] = { adv: 0.32, paths: [arcPoints(0.00, 0.50, 0.22, 0.56, -62, 62, 10)] };
  m['['] = { adv: 0.30, paths: [[[0.24, -0.04], [0.09, -0.04], [0.09, 1.06], [0.24, 1.06]]] };
  m[']'] = { adv: 0.30, paths: [[[0.06, -0.04], [0.21, -0.04], [0.21, 1.06], [0.06, 1.06]]] };
  m['+'] = { adv: 0.54, paths: [[[0.07, 0.55], [0.47, 0.55]], [[0.27, 0.30], [0.27, 0.80]]] };
  m['='] = { adv: 0.54, paths: [[[0.07, 0.42], [0.47, 0.42]], [[0.07, 0.68], [0.47, 0.68]]] };
  m['>'] = { adv: 0.52, paths: [[[0.08, 0.30], [0.44, 0.55], [0.08, 0.80]]] };
  m['<'] = { adv: 0.52, paths: [[[0.44, 0.30], [0.08, 0.55], [0.44, 0.80]]] };
  m['~'] = { adv: 0.54, paths: [mergePaths(quadPoints([0.05, 0.58], [0.17, 0.42], [0.27, 0.56], 6), quadPoints([0.27, 0.56], [0.37, 0.70], [0.49, 0.54], 6))] };
  m['*'] = { adv: 0.44, paths: [[[0.22, 0.04], [0.22, 0.42]], [[0.07, 0.14], [0.37, 0.32]], [[0.37, 0.14], [0.07, 0.32]]] };
  m['%'] = { adv: 0.74, paths: [[[0.12, 1.0], [0.62, 0.0]], arcPoints(0.19, 0.22, 0.12, 0.17, 0, 360, 12), arcPoints(0.55, 0.78, 0.12, 0.17, 0, 360, 12)] };
  m['$'] = { adv: 0.66, paths: [makeSCurve(0.07, 0.55, 0.08, 0.92), [[0.31, -0.05], [0.31, 1.06]]] };
  m['€'] = { adv: 0.64, paths: [arcPoints(0.38, 0.50, 0.26, 0.48, 42, 318, 16), [[0.05, 0.40], [0.45, 0.40]], [[0.05, 0.60], [0.42, 0.60]]] };
  m['£'] = { adv: 0.60, paths: [mergePaths(arcPoints(0.34, 0.22, 0.16, 0.22, -20, -180, 10), [[0.18, 0.22], [0.18, 0.78], [0.08, 1.0], [0.52, 1.0]]), [[0.08, 0.52], [0.42, 0.52]]] };
  m['&'] = { adv: 0.70, paths: [mergePaths([[0.61, 1.0], [0.16, 0.36]], arcPoints(0.30, 0.20, 0.16, 0.20, 150, 410, 12), [[0.16, 0.56]], arcPoints(0.28, 0.76, 0.21, 0.24, 180, -35, 12), [[0.59, 0.56]])] };
  m['°'] = { adv: 0.34, paths: [arcPoints(0.17, 0.16, 0.11, 0.13, 0, 360, 12)] };
  m['•'] = { adv: 0.34, paths: [arcPoints(0.17, 0.52, 0.09, 0.10, 0, 360, 10), [[0.17, 0.50], [0.17, 0.54]]] };
  m['#'] = { adv: 0.62, paths: [[[0.22, 0.05], [0.16, 0.95]], [[0.46, 0.05], [0.40, 0.95]], [[0.07, 0.35], [0.55, 0.35]], [[0.05, 0.67], [0.53, 0.67]]] };

  return m;
}

const FONT_GLYPHS = createFontTable();
const FALLBACK_GLYPH: VectorGlyph = { adv: 0.50, paths: [] };

function getGlyph(ch: string): VectorGlyph {
  return FONT_GLYPHS[ch] ?? FALLBACK_GLYPH;
}

function measureString(text: string, style: TextStyle): number {
  const sx = style.scaleX ?? 1.0;
  const track = style.tracking ?? 0.03;
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    total += getGlyph(text[i]).adv * sx;
    if (i + 1 < text.length) total += track;
  }
  return total * style.size;
}

function renderText(surf: RasterSurface, text: string, x: number, y: number, style: TextStyle): number {
  const size = style.size;
  const col = style.color ?? PALETTE.ink;
  const weight = style.weight ?? 1.0;
  const sx = style.scaleX ?? 1.0;
  const track = style.tracking ?? 0.03;
  const alpha = style.alpha ?? 1.0;
  const totalW = measureString(text, style);

  let curX = x;
  if (style.align === 'center') curX -= totalW * 0.5;
  else if (style.align === 'right') curX -= totalW;

  const strokeW = Math.max(0.95, size * 0.105 * weight);
  const serifW = Math.max(0.85, strokeW * 0.72);

  for (let i = 0; i < text.length; i++) {
    const g = getGlyph(text[i]);
    if (g.paths.length > 0) {
      const scaled: Vec2[][] = [];
      for (const pathPts of g.paths) {
        const mapped: Vec2[] = [];
        for (let k = 0; k < pathPts.length; k++) {
          mapped.push([curX + pathPts[k][0] * size * sx, y + pathPts[k][1] * size]);
        }
        scaled.push(mapped);
      }
      surf.strokeMultiPath(scaled, strokeW, col, alpha);
    }
    if (style.serif && g.serifPaths && g.serifPaths.length > 0) {
      const scaledS: Vec2[][] = [];
      for (const pathPts of g.serifPaths) {
        const mapped: Vec2[] = [];
        for (let k = 0; k < pathPts.length; k++) {
          mapped.push([curX + pathPts[k][0] * size * sx, y + pathPts[k][1] * size]);
        }
        scaledS.push(mapped);
      }
      surf.strokeMultiPath(scaledS, serifW, col, alpha);
    }
    curX += (g.adv * sx + track) * size;
  }
  return totalW;
}

function wrapLines(text: string, maxW: number, style: TextStyle): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0 || (words.length === 1 && words[0] === '')) return [];
  const lines: string[] = [];
  let line = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${line} ${words[i]}`;
    if (measureString(candidate, style) <= maxW) {
      line = candidate;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines;
}

interface FitBoxOptions {
  readonly maxSize: number;
  readonly minSize: number;
  readonly maxLines: number;
  readonly lineHeight?: number;
  readonly color?: RgbColor;
  readonly weight?: number;
  readonly tracking?: number;
  readonly align?: 'left' | 'center' | 'right';
  readonly serif?: boolean;
  readonly vCenter?: boolean;
}

function fitBoxText(
  surf: RasterSurface, text: string, x: number, y: number, w: number, h: number, opts: FitBoxOptions,
): { size: number; lines: string[]; clipped: boolean } {
  const lhRatio = opts.lineHeight ?? 1.24;
  let chosenSize = opts.minSize;
  let chosenScaleX = 1.0;
  let chosenLines: string[] = [text];
  let fitted = false;

  for (let sz = opts.maxSize; sz >= opts.minSize - 0.01; sz -= 0.4) {
    const s = Math.max(opts.minSize, Number(sz.toFixed(2)));
    for (const sx of [1.0, 0.94, 0.88]) {
      const style: TextStyle = {
        size: s,
        weight: opts.weight,
        tracking: opts.tracking ?? 0.025,
        scaleX: sx,
        serif: opts.serif,
      };
      const lines = wrapLines(text, w, style);
      const maxLineW = Math.max(...lines.map((ln) => measureString(ln, style)));
      const totalH = (lines.length - 1) * s * lhRatio + s * 1.1;
      if (lines.length <= opts.maxLines && maxLineW <= w + 0.5 && totalH <= h + 0.5) {
        chosenSize = s;
        chosenScaleX = sx;
        chosenLines = lines;
        fitted = true;
        break;
      }
    }
    if (fitted) break;
  }

  const finalStyle: TextStyle = {
    size: chosenSize,
    color: opts.color ?? PALETTE.ink,
    weight: opts.weight ?? 1.0,
    tracking: opts.tracking ?? 0.025,
    scaleX: chosenScaleX,
    align: opts.align ?? 'left',
    serif: opts.serif,
  };

  if (!fitted) {
    chosenLines = wrapLines(text, w, finalStyle).slice(0, opts.maxLines);
  }

  const stepY = chosenSize * lhRatio;
  const blockH = (chosenLines.length - 1) * stepY + chosenSize;
  const startY = opts.vCenter ? y + Math.max(0, (h - blockH) * 0.5) : y;
  const drawX =
    finalStyle.align === 'center'
      ? x + w * 0.5
      : finalStyle.align === 'right'
        ? x + w
        : x;

  surf.clipRegion(x - 1, y - 2, w + 2, h + 4, () => {
    for (let i = 0; i < chosenLines.length; i++) {
      renderText(surf, chosenLines[i], drawX, startY + i * stepY, finalStyle);
    }
  });

  return { size: chosenSize, lines: chosenLines, clipped: !fitted };
}

function assertTextFits(
  surf: RasterSurface,
  text: string,
  x: number,
  y: number,
  maxW: number,
  style: TextStyle,
): { width: number; clipped: boolean } {
  const width = measureString(text, style);
  const clipped = width > maxW + 0.5;
  renderText(surf, text, x, y, style);
  return { width, clipped };
}

// ============================================================================
// PART 4: Single-Source Editorial Catalog (STORIES) & Derived Edition Builders
// Revision 5 — Friday-only 33-story table, 6 Friday metrics, 10 DATE CHECK exclusions.
// ============================================================================

type GeographicZone =
  | 'N. AMER'
  | 'W. EUR'
  | 'E. EUR'
  | 'M. EAST'
  | 'E. ASIA'
  | 'SE ASIA'
  | 'S. ASIA'
  | 'S.S. AFR'
  | 'N. AFR'
  | 'LATAM'
  | 'OCEANIA'
  | 'GLOBAL';

type RegionPillKey =
  | 'W. EUROPE'
  | 'E. EUROPE'
  | 'M. EAST'
  | 'AFRICA'
  | 'E. ASIA'
  | 'SE ASIA'
  | 'S. ASIA'
  | 'N. AMERICA'
  | 'LATAM'
  | 'OCEANIA'
  | 'WORLD';

type BeatKey =
  | 'Politics'
  | 'Economy'
  | 'Tech'
  | 'Diplomacy'
  | 'Conflict'
  | 'Trade'
  | 'Climate'
  | 'Health'
  | 'Culture'
  | 'Disaster'
  | 'Justice'
  | 'Science';

type EpistemicTier = 'OFFICIAL' | 'REPORTED' | 'FORECAST' | 'CLAIM';
type EpistemicTag = '[OFFICIAL]' | '[REPORTED]' | '[CLAIM]' | '[EST]';
type HeroArtworkKey = 'hero_nz_parliament' | 'hero_wall_st' | 'hero_hormuz';
type StoryKind = 'hero' | 'scene' | 'also';

interface RegionDescriptor {
  readonly key: RegionPillKey;
  readonly chip: string;
  readonly color: RgbColor;
  readonly zones: readonly GeographicZone[];
}

interface StoryMetricAttachment {
  readonly order: number;
  readonly numeral: string;
  readonly heading: string;
  readonly caption: string;
  readonly accentHex: string;
}

interface StoryUtcAttachment {
  readonly order: number;
  readonly utc: string;
  readonly caption: string;
}

interface HeroCalloutSpec {
  readonly text: string;
  readonly colorHex: string;
}

interface CanonicalStoryBase {
  readonly id: string;
  readonly order: number;
  readonly kind: StoryKind;
  readonly zone: GeographicZone;
  readonly beat: BeatKey;
  readonly tier: EpistemicTier;
  readonly label: EpistemicTag;
  readonly headline: string;
  readonly standfirst: string;
  readonly credit: string;
  readonly metric?: StoryMetricAttachment;
  readonly utcAnchor?: StoryUtcAttachment;
  readonly estimateTokens?: readonly string[];
}

interface HeroStoryRecord extends CanonicalStoryBase {
  readonly kind: 'hero';
  readonly artwork: HeroArtworkKey;
  readonly location: string;
  readonly pin: readonly [number, number];
  readonly callout: HeroCalloutSpec;
}

interface SceneStoryRecord extends CanonicalStoryBase {
  readonly kind: 'scene';
  readonly artwork: SmallSceneKind;
  readonly location: string;
  readonly pin: readonly [number, number];
}

interface AlsoStoryRecord extends CanonicalStoryBase {
  readonly kind: 'also';
  readonly oneLiner: string;
}

type CanonicalStory = HeroStoryRecord | SceneStoryRecord | AlsoStoryRecord;

interface DateGateExclusion {
  readonly event: string;
  readonly priorDate: string;
  readonly guardTokens: readonly string[];
}

interface DerivedExclusion {
  readonly event: string;
  readonly priorDate: string;
}

interface DerivedLeadHero {
  readonly id: string;
  readonly storyNumber: number;
  readonly zone: GeographicZone;
  readonly region: RegionPillKey;
  readonly beat: BeatKey;
  readonly tier: EpistemicTier;
  readonly label: EpistemicTag;
  readonly artwork: HeroArtworkKey;
  readonly location: string;
  readonly calloutText: string;
  readonly calloutColor: RgbColor;
  readonly headline: string;
  readonly deck: string;
  readonly credit: string;
  readonly pin: readonly [number, number];
}

interface DerivedSceneCard {
  readonly id: string;
  readonly storyNumber: number;
  readonly zone: GeographicZone;
  readonly region: RegionPillKey;
  readonly beat: BeatKey;
  readonly tier: EpistemicTier;
  readonly label: EpistemicTag;
  readonly artwork: SmallSceneKind;
  readonly location: string;
  readonly headline: string;
  readonly summary: string;
  readonly credit: string;
  readonly pin: readonly [number, number];
}

interface DerivedAlsoRow {
  readonly id: string;
  readonly storyNumber: number;
  readonly zone: GeographicZone;
  readonly region: RegionPillKey;
  readonly beat: BeatKey;
  readonly tier: EpistemicTier;
  readonly label: EpistemicTag;
  readonly line: string;
  readonly credit: string;
}

interface DerivedMetricRow {
  readonly storyId: string;
  readonly numeral: string;
  readonly heading: string;
  readonly caption: string;
  readonly accent: RgbColor;
}

interface DerivedUtcStop {
  readonly storyId: string;
  readonly utc: string;
  readonly caption: string;
  readonly zone: GeographicZone;
  readonly region: RegionPillKey;
}

const ZONE_SEQUENCE: readonly GeographicZone[] = [
  'N. AMER',
  'W. EUR',
  'E. EUR',
  'M. EAST',
  'E. ASIA',
  'SE ASIA',
  'S. ASIA',
  'S.S. AFR',
  'N. AFR',
  'LATAM',
  'OCEANIA',
  'GLOBAL',
];

const REGION_SEQUENCE: readonly RegionPillKey[] = [
  'W. EUROPE',
  'E. EUROPE',
  'M. EAST',
  'AFRICA',
  'E. ASIA',
  'SE ASIA',
  'S. ASIA',
  'N. AMERICA',
  'LATAM',
  'OCEANIA',
  'WORLD',
];

const REGION_REGISTRY: Record<RegionPillKey, RegionDescriptor> = {
  'W. EUROPE': { key: 'W. EUROPE', chip: 'W.EU', color: parseHex('#1E3A8A'), zones: ['W. EUR'] },
  'E. EUROPE': { key: 'E. EUROPE', chip: 'E.EU', color: parseHex('#1D4ED8'), zones: ['E. EUR'] },
  'M. EAST': { key: 'M. EAST', chip: 'M.E', color: parseHex('#B91C1C'), zones: ['M. EAST'] },
  AFRICA: { key: 'AFRICA', chip: 'AFR', color: parseHex('#15803D'), zones: ['S.S. AFR', 'N. AFR'] },
  'E. ASIA': { key: 'E. ASIA', chip: 'E.AS', color: parseHex('#C2410C'), zones: ['E. ASIA'] },
  'SE ASIA': { key: 'SE ASIA', chip: 'SE.A', color: parseHex('#B45309'), zones: ['SE ASIA'] },
  'S. ASIA': { key: 'S. ASIA', chip: 'S.AS', color: parseHex('#9A3412'), zones: ['S. ASIA'] },
  'N. AMERICA': { key: 'N. AMERICA', chip: 'N.AM', color: parseHex('#6D28D9'), zones: ['N. AMER'] },
  LATAM: { key: 'LATAM', chip: 'LAT', color: parseHex('#A21CAF'), zones: ['LATAM'] },
  OCEANIA: { key: 'OCEANIA', chip: 'OCE', color: parseHex('#0F766E'), zones: ['OCEANIA'] },
  WORLD: { key: 'WORLD', chip: 'WLD', color: parseHex('#374151'), zones: ['GLOBAL'] },
};

function buildZoneToRegionIndex(): Record<GeographicZone, RegionPillKey> {
  const index = {} as Record<GeographicZone, RegionPillKey>;
  for (const regionKey of REGION_SEQUENCE) {
    for (const z of REGION_REGISTRY[regionKey].zones) {
      index[z] = regionKey;
    }
  }
  return index;
}

const ZONE_TO_REGION: Record<GeographicZone, RegionPillKey> = buildZoneToRegionIndex();

const BEAT_SEQUENCE: readonly BeatKey[] = [
  'Politics',
  'Economy',
  'Tech',
  'Diplomacy',
  'Conflict',
  'Trade',
  'Climate',
  'Health',
  'Culture',
  'Disaster',
  'Justice',
  'Science',
];

// Canonical 37-story Friday-only source table for Friday 27 November 2026 (live-verified).
const STORIES: readonly CanonicalStory[] = [
  // ---- 3 Hard-News Heroes (#1-#3) ----
  {
    id: 'H1',
    order: 1,
    kind: 'hero',
    zone: 'OCEANIA',
    beat: 'Politics',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    artwork: 'hero_nz_parliament',
    location: 'WELLINGTON',
    pin: [172, -41],
    callout: { text: '66 NEEDED', colorHex: '#B91C1C' },
    headline: 'NZ coalition falls one seat short in final count',
    standfirst:
      'Special votes leave National, ACT and NZ First at 65 of 130 seats; Opportunity Party (TOP, 7 MPs) hold balance.',
    credit: 'Electoral Commission • ABC • Reuters',
    metric: {
      order: 1,
      numeral: '65/130',
      heading: 'NZ COALITION SEATS',
      caption: 'NZ coalition seats (66 needed)',
      accentHex: '#60A5FA',
    },
    utcAnchor: { order: 1, utc: '01:00', caption: 'NZ final count' },
  },
  {
    id: 'H2',
    order: 2,
    kind: 'hero',
    zone: 'N. AMER',
    beat: 'Economy',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    artwork: 'hero_wall_st',
    location: 'NEW YORK',
    pin: [-74, 41],
    callout: { text: 'S&P +1.60%', colorHex: '#047857' },
    headline: 'Wall St rally caps best week in 19 months',
    standfirst:
      'S&P 500 rises +1.60% to 7,297.49 and Nasdaq jumps +2.31% in shortened Friday trading on tech rebound.',
    credit: 'NYSE close • CNBC • Morningstar',
    metric: {
      order: 2,
      numeral: '+1.60%',
      heading: 'S&P 500 CLOSE',
      caption: 'S&P 500 close at 7,297.49',
      accentHex: '#4ADE80',
    },
    utcAnchor: { order: 5, utc: '18:00', caption: 'S&P 500 +1.60%' },
  },
  {
    id: 'H3',
    order: 3,
    kind: 'hero',
    zone: 'M. EAST',
    beat: 'Conflict',
    tier: 'CLAIM',
    label: '[CLAIM]',
    artwork: 'hero_hormuz',
    location: 'STRAIT OF HORMUZ',
    pin: [64.5, 27.5],
    callout: { text: 'UNVERIFIED CLAIM', colorHex: '#B45309' },
    headline: 'Iran claims tanker hit mine in Hormuz',
    standfirst:
      'IRGC Navy says ship on unauthorised route north of Ghavam Island burned; 2nd turned back; unverified.',
    credit: 'IRGC/Fars • Anadolu Agency • AP',
  },

  // ---- 10 Illustrated Panoramic Scenes (#4-#13) ----
  {
    id: 'S4',
    order: 4,
    kind: 'scene',
    zone: 'E. ASIA',
    beat: 'Economy',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    artwork: 'scene_tokyo_cpi',
    location: 'TOKYO',
    pin: [142, 36],
    headline: 'Tokyo core inflation hits 2.9%; Nikkei +2.11%',
    standfirst: 'Nov CPI accelerates from 2.6% in Oct, fastest in 16 mos; Nikkei closes 58,711.',
    credit: 'Japan MIC • Reuters',
    metric: {
      order: 4,
      numeral: '2.9%',
      heading: 'TOKYO CORE CPI',
      caption: 'Tokyo core CPI YoY (Nov, Fri)',
      accentHex: '#F5D06B',
    },
    utcAnchor: { order: 2, utc: '06:30', caption: 'Nikkei +2.11%' },
  },
  {
    id: 'S5',
    order: 5,
    kind: 'scene',
    zone: 'OCEANIA',
    beat: 'Culture',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    artwork: 'scene_aflw_final',
    location: 'MELBOURNE',
    pin: [145, -38],
    headline: 'North Melbourne seals historic AFLW three-peat',
    standfirst: 'Kangaroos top Melbourne 44-18 in wet Ikon Park final before 12,659 fans.',
    credit: 'AFL.com.au • Guardian',
    metric: {
      order: 5,
      numeral: '44-18',
      heading: 'AFLW THREE-PEAT',
      caption: 'N. Melbourne AFLW three-peat',
      accentHex: '#38BDF8',
    },
    utcAnchor: { order: 4, utc: '11:15*', caption: 'AFLW three-peat' },
  },
  {
    id: 'S6',
    order: 6,
    kind: 'scene',
    zone: 'E. ASIA',
    beat: 'Economy',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    artwork: 'scene_asia_rally',
    location: 'SHANGHAI/SEOUL',
    pin: [120, 33],
    headline: 'Asia surges: Kospi +4.3%, CSI 300 +4.2%',
    standfirst: 'Chip rebound lifts Seoul; China cabinet pledges fuel best CSI 300 jump in 2 yrs.',
    credit: 'KRX • CSI • Reuters',
    metric: {
      order: 3,
      numeral: '+4.2%',
      heading: 'CHINA CSI 300',
      caption: 'China CSI 300; Kospi +4.3%',
      accentHex: '#FBBF24',
    },
  },
  {
    id: 'S7',
    order: 7,
    kind: 'scene',
    zone: 'W. EUR',
    beat: 'Tech',
    tier: 'REPORTED',
    label: '[REPORTED]',
    artwork: 'scene_sap_ai',
    location: 'WALLDORF',
    pin: [10, 49],
    headline: 'SAP weighs 10,000+ job cuts in AI overhaul',
    standfirst: 'Bloomberg Fri report cites product/sales review; SAP says no decisions made.',
    credit: 'Bloomberg • Dow Jones',
  },
  {
    id: 'S8',
    order: 8,
    kind: 'scene',
    zone: 'GLOBAL',
    beat: 'Trade',
    tier: 'REPORTED',
    label: '[REPORTED]',
    artwork: 'scene_amazon_strikes',
    location: 'GLOBAL / 20+',
    pin: [-8, 55],
    headline: 'Amazon strikes hit 20+ nations, 11 German sites',
    standfirst: 'ver.di Black Friday walkouts join global rallies pressing collective pay pact.',
    credit: 'UNI Global • ver.di • AA',
    utcAnchor: { order: 3, utc: '09:30*', caption: 'Amazon strikes' },
  },
  {
    id: 'S9',
    order: 9,
    kind: 'scene',
    zone: 'N. AFR',
    beat: 'Conflict',
    tier: 'REPORTED',
    label: '[REPORTED]',
    artwork: 'scene_rsf_darfur',
    location: 'EAST DARFUR',
    pin: [25, 13],
    headline: 'RSF raids kill at least 14, monitors say',
    standfirst: 'Sudan rights group reports Fri: raids over 3-5 days in Darfur and Kordofan.',
    credit: 'Sudan Rights Obs. • AA',
    metric: {
      order: 6,
      numeral: '14',
      heading: 'RSF RAIDS TOLL',
      caption: 'RSF raids toll (rights group Fri)',
      accentHex: '#FCA5A5',
    },
  },
  {
    id: 'S10',
    order: 10,
    kind: 'scene',
    zone: 'S.S. AFR',
    beat: 'Justice',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    artwork: 'scene_kenya_verdict',
    location: 'MOMBASA',
    pin: [39, -6],
    headline: 'Kenya cult leader guilty in 123 starvations',
    standfirst: 'Mombasa court convicts Paul Mackenzie of manslaughter Fri over Shakahola deaths.',
    credit: 'Kenya Courts • Al Jazeera',
  },
  {
    id: 'S11',
    order: 11,
    kind: 'scene',
    zone: 'M. EAST',
    beat: 'Culture',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    artwork: 'scene_f1_qatar',
    location: 'LUSAIL, QATAR',
    pin: [48.5, 24],
    headline: 'F1 Qatar GP: Antonelli fastest in FP1',
    standfirst: 'Mercedes champ clocks 1:23.217 on Mediums, 0.5s clear of Russell at Lusail.',
    credit: 'Formula 1 • Sky Sports',
  },
  {
    id: 'S12',
    order: 12,
    kind: 'scene',
    zone: 'E. EUR',
    beat: 'Diplomacy',
    tier: 'REPORTED',
    label: '[REPORTED]',
    artwork: 'scene_zelenskyy_kyiv',
    location: 'KYIV',
    pin: [33, 52],
    headline: "Zelenskyy blasts Trump Putin 'friend' remark",
    standfirst: 'BBC Friday interview flags Patriot missile delays, urges firmer US line.',
    credit: 'BBC • Guardian (27 Nov)',
  },
  {
    id: 'S13',
    order: 13,
    kind: 'scene',
    zone: 'N. AMER',
    beat: 'Tech',
    tier: 'REPORTED',
    label: '[REPORTED]',
    artwork: 'scene_usaf_cloud',
    location: 'US AIR FORCE',
    pin: [-101, 39],
    headline: "Hackers breach US Air Force 'Cloud One'",
    standfirst: 'Reuters Fri exclusive: control-plane flaw disrupts military cloud operations.',
    credit: 'Reuters Exclusive • Guardian',
  },

  // ---- 24 ALSO ON Single-Line Reports (#14-#37, ordered by REGION_SEQUENCE) ----
  {
    id: 'A14',
    order: 14,
    kind: 'also',
    zone: 'W. EUR',
    beat: 'Economy',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'France Q3 GDP cut to -0.2%; recession confirmed',
    standfirst: 'INSEE detailed Q3 revision confirms contraction.',
    oneLiner: 'France Q3 GDP cut to -0.2%; recession confirmed',
    credit: 'INSEE',
  },
  {
    id: 'A15',
    order: 15,
    kind: 'also',
    zone: 'W. EUR',
    beat: 'Politics',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'Spain campaign ends Fri; Sanchez defies polls',
    standfirst: 'Final rallies conclude Friday night ahead of weekend ballot.',
    oneLiner: 'Spain campaign ends Fri; Sanchez defies polls',
    credit: 'Reuters, Guardian',
    utcAnchor: { order: 6, utc: '23:00', caption: 'Spain rallies end' },
  },
  {
    id: 'A16',
    order: 16,
    kind: 'also',
    zone: 'W. EUR',
    beat: 'Culture',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'France opens probes into Marseille fan clash',
    standfirst: 'Marseille prosecutors launch Friday inquiries after stadium violence.',
    oneLiner: 'France opens probes into Marseille fan clash',
    credit: 'AFP, France 24',
  },
  {
    id: 'A17',
    order: 17,
    kind: 'also',
    zone: 'W. EUR',
    beat: 'Climate',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Dutch reveal seizure of 26 rare Schiphol turtles',
    standfirst: 'NVWA announces interception of trafficked Vallarta mud turtles.',
    oneLiner: 'Dutch reveal seizure of 26 rare Schiphol turtles',
    credit: 'NVWA, Reuters',
  },
  {
    id: 'A18',
    order: 18,
    kind: 'also',
    zone: 'E. EUR',
    beat: 'Politics',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'Belgrade students pick chemist Saicic for vote',
    standfirst: 'Student movement nominates Radomir Saicic for December election.',
    oneLiner: 'Belgrade students pick chemist Saicic for vote',
    credit: 'PBS, Anadolu',
  },
  {
    id: 'A19',
    order: 19,
    kind: 'also',
    zone: 'M. EAST',
    beat: 'Conflict',
    tier: 'CLAIM',
    label: '[CLAIM]',
    headline: 'Yemen Al-Turba strike kills 11, Houthis claim',
    standfirst: 'Disputed Taiz strike casualties claimed by Houthi media Friday.',
    oneLiner: 'Yemen Al-Turba strike kills 11, Houthis claim',
    credit: 'AP, New Arab',
  },
  {
    id: 'A20',
    order: 20,
    kind: 'also',
    zone: 'M. EAST',
    beat: 'Diplomacy',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Turkey summons Georgia envoy on Batumi clash',
    standfirst: 'Ankara protests police force against Turkish fans in Batumi.',
    oneLiner: 'Turkey summons Georgia envoy on Batumi clash',
    credit: 'Al-Monitor, Hurriyet',
  },
  {
    id: 'A21',
    order: 21,
    kind: 'also',
    zone: 'M. EAST',
    beat: 'Diplomacy',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'Lebanon PM cites UN plan to extend UNIFIL role',
    standfirst: 'PM Nawaf Salam tells AP Friday of French-backed UNSC drawdown proposal.',
    oneLiner: 'Lebanon PM cites UN plan to extend UNIFIL role',
    credit: 'AP Exclusive, WashPost',
  },
  {
    id: 'A22',
    order: 22,
    kind: 'also',
    zone: 'S.S. AFR',
    beat: 'Trade',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Coca-Cola HBC seals $2.6B Africa bottler deal',
    standfirst: 'Completes acquisition of 75% stake in Coca-Cola Beverages Africa.',
    oneLiner: 'Coca-Cola HBC seals $2.6B Africa bottler deal',
    credit: 'BusinessWire, Reuters',
  },
  {
    id: 'A23',
    order: 23,
    kind: 'also',
    zone: 'N. AFR',
    beat: 'Disaster',
    tier: 'CLAIM',
    label: '[CLAIM]',
    headline: 'Pakistan probes unverified Libya boat capsizing',
    standfirst: 'Foreign Office checks unverified reports of migrant boat disaster.',
    oneLiner: 'Pakistan probes unverified Libya boat capsizing',
    credit: 'Tribune, Arab News',
  },
  {
    id: 'A24',
    order: 24,
    kind: 'also',
    zone: 'S.S. AFR',
    beat: 'Science',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Science Adv.: 20 African coastal cities sinking fast',
    standfirst: 'Virginia Tech/ESA radar study Fri flags Lagos and Alexandria subsidence.',
    oneLiner: 'Science Adv.: 20 African coastal cities sinking fast',
    credit: 'Science Advances, Carbon Brief',
  },
  {
    id: 'A25',
    order: 25,
    kind: 'also',
    zone: 'E. ASIA',
    beat: 'Diplomacy',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Seoul returns six North Koreans found adrift',
    standfirst: 'South Korea repatriates six fishermen across maritime border.',
    oneLiner: 'Seoul returns six North Koreans found adrift',
    credit: 'Yonhap, Japan Times',
  },
  {
    id: 'A26',
    order: 26,
    kind: 'also',
    zone: 'E. ASIA',
    beat: 'Tech',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'Restricted Nvidia Blackwell racks in Shanghai',
    standfirst: 'Bloomberg traces export-controlled AI servers in filings.',
    oneLiner: 'Restricted Nvidia Blackwell racks in Shanghai',
    credit: 'Bloomberg',
  },
  {
    id: 'A27',
    order: 27,
    kind: 'also',
    zone: 'SE ASIA',
    beat: 'Trade',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'ASEAN, CPTPP & EU wrap Hanoi tariff talks',
    standfirst: '11th CPTPP Commission concludes regional trade dialogues.',
    oneLiner: 'ASEAN, CPTPP & EU wrap Hanoi tariff talks',
    credit: 'VietnamPlus, AsiaOne',
  },
  {
    id: 'A28',
    order: 28,
    kind: 'also',
    zone: 'SE ASIA',
    beat: 'Climate',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Thailand to give Myanmar river arsenic proof',
    standfirst: 'Bangkok prepares upstream mining toxin evidence for talks.',
    oneLiner: 'Thailand to give Myanmar river arsenic proof',
    credit: 'Reuters, Mining.com',
  },
  {
    id: 'A29',
    order: 29,
    kind: 'also',
    zone: 'S. ASIA',
    beat: 'Politics',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'India top court orders Madurai hill lamp lit',
    standfirst: 'Supreme Court appoints receivers to enforce temple lamp order.',
    oneLiner: 'India top court orders Madurai hill lamp lit',
    credit: 'The Hindu, India Today',
  },
  {
    id: 'A30',
    order: 30,
    kind: 'also',
    zone: 'S. ASIA',
    beat: 'Diplomacy',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Islamabad hosts Makkah defence-pact talks',
    standfirst: 'Pakistan, Saudi Arabia and Turkey hold alliance committee session.',
    oneLiner: 'Islamabad hosts Makkah defence-pact talks',
    credit: 'MFA Turkey, The Hindu',
  },
  {
    id: 'A31',
    order: 31,
    kind: 'also',
    zone: 'N. AMER',
    beat: 'Justice',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Canada top court upholds Quebec religious-symbol ban',
    standfirst: 'Supreme Court rules Friday Bill 21 stands under notwithstanding clause.',
    oneLiner: 'Canada top court upholds Quebec religious-symbol ban',
    credit: 'Supreme Court of Canada, AP',
  },
  {
    id: 'A32',
    order: 32,
    kind: 'also',
    zone: 'N. AMER',
    beat: 'Economy',
    tier: 'FORECAST',
    label: '[EST]',
    headline: 'Black Friday: 126M [EST]; $12.9B online [EST]',
    standfirst: 'NRF projects 126M shoppers [EST]; Adobe sees $12.9B online [EST].',
    oneLiner: 'Black Friday: 126M [EST]; $12.9B online [EST]',
    credit: 'NRF, Adobe [EST]',
    estimateTokens: ['126M', '$12.9B'],
  },
  {
    id: 'A33',
    order: 33,
    kind: 'also',
    zone: 'LATAM',
    beat: 'Diplomacy',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'Reuters: US pressed Venezuela, Iraq on OPEC',
    standfirst: 'Diplomatic pressure reported on foundational oil-bloc members.',
    oneLiner: 'Reuters: US pressed Venezuela, Iraq on OPEC',
    credit: 'Reuters Exclusive',
  },
  {
    id: 'A34',
    order: 34,
    kind: 'also',
    zone: 'LATAM',
    beat: 'Politics',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Brazil top court keeps ex-BRB chief detained',
    standfirst: 'STF President Fachin upholds preventive detention in bank probe.',
    oneLiner: 'Brazil top court keeps ex-BRB chief detained',
    credit: 'Poder360, Band',
  },
  {
    id: 'A35',
    order: 35,
    kind: 'also',
    zone: 'LATAM',
    beat: 'Politics',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'Mexico Zapatistas meet kin of missing in Chiapas',
    standfirst: '1,500+ EZLN members meet relatives Fri ahead of Tour for Life caravan.',
    oneLiner: 'Mexico Zapatistas meet kin of missing in Chiapas',
    credit: 'AP, The Hill',
  },
  {
    id: 'A36',
    order: 36,
    kind: 'also',
    zone: 'OCEANIA',
    beat: 'Culture',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Overton 5-12 bowls Australia out for 108',
    standfirst: 'England takes 3rd T20I at The Gabba for 2-1 series lead.',
    oneLiner: 'Overton 5-12 bowls Australia out for 108',
    credit: 'Sky Sports',
  },
  {
    id: 'A37',
    order: 37,
    kind: 'also',
    zone: 'GLOBAL',
    beat: 'Health',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'UN FAO/WFP warns hunger deepening into 2027',
    standfirst: 'Hunger Hotspots early-warning report flags rising famine risks.',
    oneLiner: 'UN FAO/WFP warns hunger deepening into 2027',
    credit: 'UN FAO/WFP, Reuters',
  },
];

// Structured date-gate registry: 10 events excluded because they occurred before Friday 27 Nov 2026.
const DATE_GATE_EXCLUSIONS: readonly DateGateExclusion[] = [
  {
    event: 'US Thanksgiving storm outages',
    priorDate: 'Thu 26 Nov',
    guardTokens: ['thanksgiving storm', '800,000', '800k', 'power outages'],
  },
  {
    event: 'Kuwait drone strike, 2 Italians killed',
    priorDate: 'Thu 26 Nov',
    guardTokens: ['kuwait', '2 italians'],
  },
  {
    event: 'EU budget summit collapses',
    priorDate: 'Thu 26 Nov',
    guardTokens: ['eu budget summit', 'eu summit'],
  },
  {
    event: 'Depardieu sent to trial',
    priorDate: 'Thu 26 Nov',
    guardTokens: ['depardieu'],
  },
  {
    event: "Macy's parade postponed",
    priorDate: 'Wed 25 Nov',
    guardTokens: ["macy's parade", 'macys parade'],
  },
  {
    event: 'Gaza strikes, 10 killed',
    priorDate: 'Thu 26 Nov',
    guardTokens: ['gaza', '10 killed'],
  },
  {
    event: 'DRC Ebola toll update',
    priorDate: 'Thu 26 Nov',
    guardTokens: ['ebola', 'dr congo'],
  },
  {
    event: 'Guinea-Bissau vote moved to 2028',
    priorDate: 'Thu 26 Nov',
    guardTokens: ['guinea-bissau'],
  },
  {
    event: 'Bangchak refinery blast',
    priorDate: 'Thu 26 Nov',
    guardTokens: ['bangchak'],
  },
  {
    event: 'Cairo tanker fire, 31 dead',
    priorDate: 'Wed 25 Nov',
    guardTokens: ['cairo tanker', '31 dead'],
  },
];

// ---- Derived Edition Builders (Pure Functions over STORIES & DATE_GATE_EXCLUSIONS) ----

function deriveHeroTriptych(stories: readonly CanonicalStory[]): DerivedLeadHero[] {
  const heroes: DerivedLeadHero[] = [];
  for (const st of stories) {
    if (st.kind !== 'hero') continue;
    heroes.push({
      id: st.id,
      storyNumber: st.order,
      zone: st.zone,
      region: ZONE_TO_REGION[st.zone],
      beat: st.beat,
      tier: st.tier,
      label: st.label,
      artwork: st.artwork,
      location: st.location,
      calloutText: st.callout.text,
      calloutColor: parseHex(st.callout.colorHex),
      headline: st.headline,
      deck: st.standfirst,
      credit: st.credit,
      pin: st.pin,
    });
  }
  return heroes.sort((a, b) => a.storyNumber - b.storyNumber);
}

function deriveSceneReports(stories: readonly CanonicalStory[]): DerivedSceneCard[] {
  const scenes: DerivedSceneCard[] = [];
  for (const st of stories) {
    if (st.kind !== 'scene') continue;
    scenes.push({
      id: st.id,
      storyNumber: st.order,
      zone: st.zone,
      region: ZONE_TO_REGION[st.zone],
      beat: st.beat,
      tier: st.tier,
      label: st.label,
      artwork: st.artwork,
      location: st.location,
      headline: st.headline,
      summary: st.standfirst,
      credit: st.credit,
      pin: st.pin,
    });
  }
  return scenes.sort((a, b) => a.storyNumber - b.storyNumber);
}

function deriveAlsoOnStories(stories: readonly CanonicalStory[]): DerivedAlsoRow[] {
  const rows: DerivedAlsoRow[] = [];
  for (const st of stories) {
    if (st.kind !== 'also') continue;
    rows.push({
      id: st.id,
      storyNumber: st.order,
      zone: st.zone,
      region: ZONE_TO_REGION[st.zone],
      beat: st.beat,
      tier: st.tier,
      label: st.label,
      line: st.oneLiner,
      credit: st.credit,
    });
  }
  return rows.sort((a, b) => a.storyNumber - b.storyNumber);
}

function deriveHeadlineMetrics(stories: readonly CanonicalStory[]): DerivedMetricRow[] {
  const collected: { order: number; row: DerivedMetricRow }[] = [];
  for (const st of stories) {
    if (!st.metric) continue;
    collected.push({
      order: st.metric.order,
      row: {
        storyId: st.id,
        numeral: st.metric.numeral,
        heading: st.metric.heading,
        caption: st.metric.caption,
        accent: parseHex(st.metric.accentHex),
      },
    });
  }
  collected.sort((a, b) => a.order - b.order);
  return collected.map((item) => item.row);
}

function deriveUtcChronology(stories: readonly CanonicalStory[]): DerivedUtcStop[] {
  const stops: { order: number; stop: DerivedUtcStop }[] = [];
  for (const st of stories) {
    if (!st.utcAnchor) continue;
    stops.push({
      order: st.utcAnchor.order,
      stop: {
        storyId: st.id,
        utc: st.utcAnchor.utc,
        caption: st.utcAnchor.caption,
        zone: st.zone,
        region: ZONE_TO_REGION[st.zone],
      },
    });
  }
  stops.sort((a, b) => a.order - b.order);
  return stops.map((item) => item.stop);
}

function derivePreFridayExclusions(
  stories: readonly CanonicalStory[],
  exclusions: readonly DateGateExclusion[],
): DerivedExclusion[] {
  const storyBlob = stories
    .map((s) => {
      const extra =
        s.kind === 'also'
          ? s.oneLiner
          : s.kind === 'hero'
            ? `${s.location} ${s.callout.text}`
            : s.location;
      const metricText = s.metric ? `${s.metric.numeral} ${s.metric.caption}` : '';
      return `${s.headline} ${s.standfirst} ${extra} ${metricText} ${s.credit}`.toLowerCase();
    })
    .join(' | ');
  const derived: DerivedExclusion[] = [];
  for (const ex of exclusions) {
    for (const token of ex.guardTokens) {
      if (storyBlob.includes(token)) {
        throw new Error(
          `Date-gate violation: excluded event '${ex.event}' matched guard token '${token}' inside 27 Nov STORIES`,
        );
      }
    }
    derived.push({ event: ex.event, priorDate: ex.priorDate });
  }
  return derived;
}

function deriveAuditedEstimateTokens(stories: readonly CanonicalStory[]): string[] {
  const tokens: string[] = [];
  for (const st of stories) {
    if (!st.estimateTokens) continue;
    for (const tok of st.estimateTokens) {
      if (!tokens.includes(tok)) tokens.push(tok);
    }
  }
  return tokens;
}

const WORLD_LANDMASSES: readonly (readonly Vec2[])[] = [
  [[-166, 65], [-140, 70], [-115, 69], [-85, 63], [-60, 52], [-66, 42], [-81, 25], [-90, 20], [-84, 9], [-92, 14], [-106, 20], [-117, 32], [-125, 49], [-145, 60]],
  [[-52, 60], [-42, 76], [-20, 78], [-25, 66], [-44, 59]],
  [[-80, 9], [-62, 11], [-48, -1], [-35, -8], [-40, -23], [-56, -38], [-68, -54], [-74, -46], [-72, -18], [-81, -5]],
  [[-10, 36], [0, 38], [5, 44], [14, 44], [24, 38], [30, 46], [42, 46], [45, 66], [26, 71], [10, 63], [8, 55], [-5, 49], [-9, 43]],
  [[-6, 50], [2, 51], [-1, 58], [-6, 57]],
  [[-17, 15], [-6, 35], [11, 37], [33, 31], [43, 12], [51, 11], [40, -10], [34, -26], [20, -35], [13, -18], [9, 3], [-8, 5]],
  [[44, -25], [49, -13], [50, -20], [46, -26]],
  [[27, 41], [45, 42], [45, 68], [80, 73], [135, 70], [170, 65], [142, 54], [132, 42], [122, 38], [122, 23], [108, 16], [104, 1], [98, 16], [88, 22], [77, 8], [67, 24], [56, 26], [48, 14], [35, 29]],
  [[130, 32], [137, 35], [142, 43], [140, 44], [134, 36], [129, 33]],
  [[96, 5], [105, -6], [115, -8], [118, -5], [106, -3], [98, 2]],
  [[110, 1], [119, 5], [118, -3], [110, -3]],
  [[121, 18], [126, 7], [122, 7], [120, 15]],
  [[114, -22], [130, -12], [142, -11], [153, -26], [148, -38], [136, -35], [115, -34]],
  [[172, -35], [178, -38], [172, -44], [167, -46], [171, -40]],
];

// ============================================================================
// PART 5: Three BIG Hero Scenes (Revision v5) + Ten Panoramic Scenes
// ============================================================================

type SmallSceneKind =
  | 'scene_tokyo_cpi'
  | 'scene_aflw_final'
  | 'scene_asia_rally'
  | 'scene_sap_ai'
  | 'scene_amazon_strikes'
  | 'scene_rsf_darfur'
  | 'scene_kenya_verdict'
  | 'scene_f1_qatar'
  | 'scene_zelenskyy_kyiv'
  | 'scene_usaf_cloud';

function drawHeroNzParliament(
  surf: RasterSurface,
  x: number,
  y: number,
  w: number,
  h: number,
  onCheck?: (res: { clipped: boolean }) => void,
): void {
  const chk = (res: { clipped: boolean }): void => {
    if (onCheck) onCheck(res);
  };
  surf.clipRegion(x, y, w, h, () => {
    // 1. Daylight Wellington sky, atmospheric horizon haze & layered soft clouds
    surf.gradV(x, y, w, h, parseHex('#7DD3FC'), parseHex('#E0F2FE'));
    surf.gradV(x, y + 66, w, 26, parseHex('#E0F2FE'), parseHex('#F8FAFC'), 0.45);
    surf.ellipse(x + 98, y + 26, 22, 8.5, PALETTE.white, 0.86);
    surf.ellipse(x + 114, y + 29, 17, 7, PALETTE.white, 0.84);
    surf.ellipse(x + 84, y + 30, 14, 6, PALETTE.white, 0.8);
    surf.ellipse(x + 98, y + 31.5, 21, 3.2, parseHex('#BAE6FD'), 0.45);
    surf.ellipse(x + 178, y + 20, 20, 7, PALETTE.white, 0.68);

    // 2. Distant green Wellington hills, Cook Strait water & lush parliament lawn
    surf.polygon(
      [
        [x, y + 110],
        [x, y + 92],
        [x + 28, y + 84],
        [x + 62, y + 89],
        [x + 98, y + 81],
        [x + 138, y + 90],
        [x + 186, y + 83],
        [x + 225, y + 89],
        [x + w, y + 84],
        [x + w, y + 112],
      ],
      parseHex('#4D7C5F'),
    );
    surf.polygon(
      [
        [x, y + 112],
        [x + 42, y + 95],
        [x + 95, y + 99],
        [x + 148, y + 93],
        [x + 210, y + 99],
        [x + w, y + 94],
        [x + w, y + 114],
      ],
      parseHex('#3B6A4D'),
    );
    // Subtle sunlit ridge highlights on Wellington hills
    surf.polyline(
      [
        [x + 6, y + 91],
        [x + 28, y + 84.5],
        [x + 56, y + 88.5],
        [x + 98, y + 81.5],
        [x + 134, y + 89.5],
      ],
      1.0,
      parseHex('#86EFAC'),
      0.32,
    );
    // Cook Strait water strip with sunlit wave glints
    surf.gradV(x, y + 106, w, 16, parseHex('#2563EB'), parseHex('#38BDF8'));
    for (let i = 0; i < 7; i++) {
      const wx = x + 10 + i * 35;
      const wy = y + 109.5 + (i % 2) * 4.2;
      surf.line(wx, wy, wx + 17, wy, 0.9, PALETTE.white, 0.58);
      surf.line(wx + 4, wy + 2.2, wx + 13, wy + 2.2, 0.65, parseHex('#BAE6FD'), 0.45);
    }
    // Lush parliament lawn foreground & cast building shadow
    surf.gradV(x, y + 118, w, 26, parseHex('#4B8B3B'), parseHex('#36692A'));
    surf.line(x, y + 118, x + w, y + 118, 1.1, parseHex('#65A30D'), 0.78);
    surf.ellipse(x + 67, y + 135.5, 48, 4.8, parseHex('#14532D'), 0.48);

    // 3. Left Subject: Wellington "Beehive" Parliament (x+14..x+108, y+38..y+134)
    const cx = x + 61;
    // Flagpole & mini NZ flag above roof (stays cleanly below top-left badge y+23)
    surf.line(cx, y + 26, cx, y + 43, 1.4, parseHex('#475569'));
    surf.circle(cx, y + 25.5, 1.3, parseHex('#94A3B8'));
    surf.rect(cx + 1, y + 27, 16, 9, parseHex('#00247D'));
    // Union Jack corner accent
    surf.rect(cx + 1, y + 27, 7, 4.5, parseHex('#1D4ED8'));
    surf.line(cx + 1, y + 29.2, cx + 8, y + 29.2, 1.1, PALETTE.white);
    surf.line(cx + 4.5, y + 27, cx + 4.5, y + 31.5, 1.1, PALETTE.white);
    surf.line(cx + 1, y + 29.2, cx + 8, y + 29.2, 0.7, parseHex('#DC2626'));
    surf.line(cx + 4.5, y + 27, cx + 4.5, y + 31.5, 0.7, parseHex('#DC2626'));
    // Subtle flag fabric wave highlight
    surf.rect(cx + 9.5, y + 27, 2.2, 9, PALETTE.white, 0.14);
    // Southern Cross red stars
    surf.circle(cx + 12.5, y + 29.0, 0.9, parseHex('#DC2626'));
    surf.circle(cx + 14.5, y + 31.2, 0.9, parseHex('#DC2626'));
    surf.circle(cx + 11.2, y + 31.5, 0.85, parseHex('#DC2626'));
    surf.circle(cx + 12.6, y + 34.0, 0.95, parseHex('#DC2626'));

    // Conical copper-slate Beehive roof with radial structural seams
    surf.polygon(
      [
        [cx - 21, y + 51],
        [cx - 8, y + 42],
        [cx + 8, y + 42],
        [cx + 21, y + 51],
      ],
      parseHex('#64748B'),
    );
    surf.polygon(
      [
        [cx + 2, y + 42],
        [cx + 8, y + 42],
        [cx + 21, y + 51],
        [cx + 5, y + 51],
      ],
      parseHex('#475569'),
    );
    for (const offset of [-11, -4, 4, 11]) {
      surf.line(cx + offset * 0.45, y + 42.5, cx + offset * 1.45, y + 50.5, 0.7, parseHex('#CBD5E1'), 0.45);
    }
    surf.rect(cx - 23, y + 50, 46, 2.5, parseHex('#94A3B8'));
    surf.line(cx - 23, y + 52.3, cx + 23, y + 52.3, 0.8, parseHex('#334155'), 0.8);

    // 7 stacked narrowing sandstone tiers (top -> bottom) with architectural ribbing & overhangs
    const tiers: readonly { ty: number; tw: number; th: number }[] = [
      { ty: y + 52.5, tw: 50, th: 9.5 },
      { ty: y + 63.0, tw: 58, th: 9.5 },
      { ty: y + 73.5, tw: 66, th: 9.5 },
      { ty: y + 84.0, tw: 74, th: 9.5 },
      { ty: y + 94.5, tw: 82, th: 9.5 },
      { ty: y + 105.0, tw: 88, th: 9.5 },
      { ty: y + 115.5, tw: 94, th: 16.5 },
    ];
    for (let t = 0; t < tiers.length; t++) {
      const tier = tiers[t];
      const tx = cx - tier.tw * 0.5;
      // Recessed dark glass window band between tiers
      if (t > 0) {
        const winW = tier.tw - 6;
        surf.rect(cx - winW * 0.5, tier.ty - 2.6, winW, 3.4, parseHex('#1E293B'));
        const ribs = Math.floor(winW / 6.5);
        for (let r = 1; r < ribs; r++) {
          const rx = cx - winW * 0.5 + r * 6.5;
          surf.line(rx, tier.ty - 2.6, rx, tier.ty + 0.8, 0.75, parseHex('#64748B'), 0.65);
        }
      }
      // Sandstone drum tier with cylindrical shading gradient (bright left -> deep right)
      surf.roundRect(tx, tier.ty, tier.tw, tier.th, 2.0, parseHex('#E7E2D5'));
      surf.rect(tx + 1.5, tier.ty + 0.7, tier.tw * 0.24, tier.th - 1.4, parseHex('#F8F5EE'), 0.7);
      surf.rect(tx + tier.tw * 0.68, tier.ty + 0.6, tier.tw * 0.20, tier.th - 1.2, parseHex('#D2CBB9'), 0.7);
      surf.rect(tx + tier.tw * 0.84, tier.ty + 0.6, tier.tw * 0.14, tier.th - 1.2, parseHex('#B5AC9A'), 0.85);
      // Top stone cornice highlight & bottom cast overhang shadow
      surf.line(tx + 2, tier.ty + 0.6, tx + tier.tw - 2, tier.ty + 0.6, 0.7, PALETTE.white, 0.6);
      surf.line(tx + 1, tier.ty + tier.th, tx + tier.tw - 1, tier.ty + tier.th, 1.0, parseHex('#334155'), 0.82);

      // Vertical architectural sandstone fins & recessed window ribbon across mid-tier
      if (t < 6) {
        surf.rect(tx + 4, tier.ty + 3.2, tier.tw - 8, 3.6, parseHex('#1E293B'));
        const panes = Math.max(5, Math.floor((tier.tw - 10) / 5.4));
        const span = (tier.tw - 12) / panes;
        for (let p = 0; p < panes; p++) {
          const px = tx + 6 + p * span;
          surf.rect(px, tier.ty + 3.6, Math.max(1.8, span * 0.45), 2.8, parseHex('#64748B'), 0.58);
          // Fine facade rib above & below window band
          surf.line(px - 0.8, tier.ty + 1.0, px - 0.8, tier.ty + 3.0, 0.6, parseHex('#A8A090'), 0.65);
          surf.line(px - 0.8, tier.ty + 7.0, px - 0.8, tier.ty + 9.0, 0.6, parseHex('#A8A090'), 0.65);
        }
      } else {
        // Ground-floor podium colonnade, fluted piers & recessed grand entrance
        surf.rect(tx + 5, tier.ty + 3.5, tier.tw - 10, 12.5, parseHex('#1E293B'));
        surf.rect(cx - 10, tier.ty + 5.5, 20, 10.5, parseHex('#0F172A'));
        surf.rect(cx - 8, tier.ty + 6.5, 16, 9.0, parseHex('#F5D06B'), 0.22);
        for (let p = 0; p < 8; p++) {
          const px = tx + 7 + p * 11;
          surf.rect(px, tier.ty + 3.5, 4.4, 12.5, parseHex('#DDD6C6'));
          surf.rect(px + 3.0, tier.ty + 3.5, 1.4, 12.5, parseHex('#B5AC9A'));
        }
        // Entrance plinth steps with riser shadow lines
        surf.rect(cx - 26, y + 131.5, 52, 2.8, parseHex('#E2E8F0'));
        surf.line(cx - 26, y + 134.2, cx + 26, y + 134.2, 0.7, parseHex('#64748B'));
        surf.rect(cx - 32, y + 134.3, 64, 2.6, parseHex('#CBD5E1'));
        surf.line(cx - 32, y + 136.8, cx + 32, y + 136.8, 0.8, parseHex('#475569'));
      }
    }
    // Lawn walkway in front of Beehive with stone edging
    surf.polygon(
      [
        [cx - 18, y + 136.8],
        [cx + 18, y + 136.8],
        [cx + 28, y + 144],
        [cx - 28, y + 144],
      ],
      parseHex('#D6D3C9'),
    );
    surf.line(cx - 18, y + 136.8, cx - 28, y + 144, 0.8, parseHex('#94A3B8'));
    surf.line(cx + 18, y + 136.8, cx + 28, y + 144, 0.8, parseHex('#94A3B8'));

    // 4. Right Subject: 130-Seat Hemicycle Diagram Card (x+115..x+244, y+26..y+118)
    const cardX = x + 115;
    const cardY = y + 26;
    const cardW = 129;
    const cardH = 92;
    // Soft card drop shadow so diagram floats crisply over hills
    surf.roundRect(cardX + 1.5, cardY + 2.0, cardW, cardH, 4, parseHex('#0F172A'), 0.16);
    surf.roundRect(cardX, cardY, cardW, cardH, 4, PALETTE.white, 0.96);
    surf.roundFrame(cardX, cardY, cardW, cardH, 4, 1.0, parseHex('#94A3B8'));

    const arcCx = cardX + cardW * 0.5;
    const arcCy = cardY + 67;

    // Translucent tinted seat-block sector bands behind the 130 dots (strong 300px bloc legibility)
    const paintSector = (deg0: number, deg1: number, col: RgbColor, alpha: number): void => {
      const outer = arcPoints(arcCx, arcCy, 50, 50, deg0, deg1, 16);
      const inner = arcPoints(arcCx, arcCy, 18.5, 18.5, deg1, deg0, 16);
      surf.polygon([...outer, ...inner], col, alpha);
    };
    paintSector(182, 260, parseHex('#DC2626'), 0.11);
    paintSector(260, 270, parseHex('#0F766E'), 0.22);
    paintSector(270, 358, parseHex('#1D4ED8'), 0.11);

    const rowSpecs: readonly { r: number; count: number }[] = [
      { r: 22, count: 20 },
      { r: 30, count: 29 },
      { r: 38, count: 37 },
      { r: 46, count: 44 },
    ];
    const seats: { angle: number; sx: number; sy: number }[] = [];
    for (const row of rowSpecs) {
      for (let i = 0; i < row.count; i++) {
        const frac = row.count === 1 ? 0.5 : i / (row.count - 1);
        const deg = 184 + frac * 172;
        const rad = (deg * Math.PI) / 180;
        seats.push({
          angle: deg,
          sx: arcCx + Math.cos(rad) * row.r,
          sy: arcCy + Math.sin(rad) * row.r,
        });
      }
    }
    seats.sort((a, b) => a.angle - b.angle);

    const oppCol = parseHex('#DC2626');
    const topCol = parseHex('#0F766E');
    const govCol = parseHex('#1D4ED8');
    for (let i = 0; i < seats.length; i++) {
      const isTopBalance = i >= 58 && i < 65;
      const seatCol = i < 58 ? oppCol : isTopBalance ? topCol : govCol;
      if (isTopBalance) {
        surf.circle(seats[i].sx, seats[i].sy, 2.45, PALETTE.white, 0.9);
      }
      surf.circle(seats[i].sx, seats[i].sy, 1.85, seatCol);
    }

    // Dashed vertical majority threshold line (between 65 coalition seats and 66 needed)
    const threshX = arcCx + 0.5;
    for (let dy = cardY + 11; dy < arcCy - 6; dy += 5.2) {
      surf.line(threshX, dy, threshX, Math.min(dy + 2.8, arcCy - 6), 1.2, parseHex('#B91C1C'), 0.95);
    }
    // Small crimson apex triangle marker at top of threshold line
    surf.polygon(
      [
        [threshX, cardY + 12],
        [threshX - 3.0, cardY + 7.2],
        [threshX + 3.0, cardY + 7.2],
      ],
      parseHex('#B91C1C'),
    );

    // Center bold "130" + "SEATS"
    chk(
      assertTextFits(surf, '130', arcCx, arcCy - 16.5, 40, {
        size: 11.5,
        color: PALETTE.ink,
        weight: 2.0,
        align: 'center',
      }),
    );
    chk(
      assertTextFits(surf, 'SEATS', arcCx, arcCy - 1.0, 40, {
        size: 6.2,
        color: PALETTE.inkMuted,
        weight: 1.45,
        align: 'center',
      }),
    );

    // Bottom crisp legend inside card: OPP 58 • TOP 7 • GOV 65
    surf.line(cardX + 6, cardY + 75, cardX + cardW - 6, cardY + 75, 0.8, parseHex('#E2E8F0'));
    chk(
      assertTextFits(surf, 'OPP 58', cardX + 23, cardY + 79.5, 40, {
        size: 6.8,
        color: oppCol,
        weight: 1.85,
        align: 'center',
      }),
    );
    chk(
      assertTextFits(surf, 'TOP 7', cardX + 65, cardY + 79.5, 36, {
        size: 6.8,
        color: topCol,
        weight: 1.85,
        align: 'center',
      }),
    );
    chk(
      assertTextFits(surf, 'GOV 65', cardX + 106, cardY + 79.5, 40, {
        size: 6.8,
        color: govCol,
        weight: 1.85,
        align: 'center',
      }),
    );
  });
}

function drawHeroHormuz(
  surf: RasterSurface,
  x: number,
  y: number,
  w: number,
  h: number,
  onCheck?: (res: { clipped: boolean }) => void,
): void {
  const chk = (res: { clipped: boolean }): void => {
    if (onCheck) onCheck(res);
  };
  surf.clipRegion(x, y, w, h, () => {
    // 1. Two-stage Persian Gulf dusk sky (y..y+74) + warm low sun haze
    surf.gradV(x, y, w, 42, parseHex('#7C2D12'), parseHex('#EA580C'));
    surf.gradV(x, y + 42, w, 32, parseHex('#EA580C'), parseHex('#FED7AA'));
    surf.circle(x + 72, y + 52, 26, parseHex('#FDBA74'), 0.24);
    surf.circle(x + 72, y + 52, 18, parseHex('#FEF3C7'), 0.36);
    surf.circle(x + 72, y + 52, 13.5, parseHex('#FEF3C7'), 0.76);
    // Subtle high desert-dusk cloud bands
    surf.ellipse(x + 42, y + 32, 34, 4.2, parseHex('#FED7AA'), 0.18);
    surf.ellipse(x + 114, y + 29, 38, 4.5, parseHex('#FDBA74'), 0.16);

    // 2. Ghavam / Musandam (Oman) desert coastal cliffs on right horizon + distant north shore
    surf.polygon(
      [
        [x, y + 74],
        [x + 18, y + 67],
        [x + 42, y + 69],
        [x + 56, y + 74],
      ],
      parseHex('#9A6B4A'),
      0.52,
    );
    surf.polygon(
      [
        [x + 140, y + 74],
        [x + 158, y + 61],
        [x + 182, y + 56],
        [x + 208, y + 59],
        [x + 232, y + 54],
        [x + w, y + 58],
        [x + w, y + 74],
      ],
      parseHex('#C2B280'),
    );
    surf.polygon(
      [
        [x + 156, y + 74],
        [x + 176, y + 64],
        [x + 202, y + 66],
        [x + 226, y + 60],
        [x + w, y + 65],
        [x + w, y + 74],
      ],
      parseHex('#8F7E55'),
    );

    // 3. Deep Strait of Hormuz waters (y+72..y+144) + gold horizon + fire reflections + wave glints
    surf.gradV(x, y + 72, w, h - 72, parseHex('#0C4A6E'), parseHex('#082F49'));
    surf.line(x, y + 72.5, x + w, y + 72.5, 1.0, parseHex('#FDE68A'), 0.65);

    // Warm orange-gold fire reflection shimmering on water below midship blast
    const refBands: readonly { ry: number; rw: number; col: string; a: number }[] = [
      { ry: y + 107, rw: 44, col: '#F97316', a: 0.38 },
      { ry: y + 111, rw: 38, col: '#FACC15', a: 0.36 },
      { ry: y + 116, rw: 32, col: '#F97316', a: 0.34 },
      { ry: y + 121, rw: 24, col: '#FACC15', a: 0.30 },
      { ry: y + 127, rw: 18, col: '#F97316', a: 0.24 },
      { ry: y + 133, rw: 12, col: '#FACC15', a: 0.20 },
    ];
    for (const rb of refBands) {
      surf.rect(x + 110 - rb.rw * 0.5, rb.ry, rb.rw, 2.6, parseHex(rb.col), rb.a);
    }

    // 10 crisp Strait wave glints
    const waves: readonly [number, number, number][] = [
      [x + 12, y + 114, 18],
      [x + 42, y + 126, 22],
      [x + 76, y + 136, 16],
      [x + 18, y + 134, 20],
      [x + 186, y + 96, 18],
      [x + 214, y + 104, 16],
      [x + 178, y + 112, 14],
      [x + 126, y + 136, 14],
      [x + 206, y + 90, 12],
      [x + 56, y + 118, 15],
    ];
    for (const [wx, wy, wl] of waves) {
      surf.line(wx, wy, wx + wl, wy, 1.0, parseHex('#BAE6FD'), 0.48);
    }

    // 4. Friday Narrative Detail: 2nd Tanker Turning Back in right midground (x+194..x+242)
    const t2Wake = arcPoints(x + 215, y + 83, 18, 7.5, 25, 195, 16);
    surf.polyline(t2Wake, 1.5, parseHex('#BAE6FD'), 0.78);
    surf.polyline(arcPoints(x + 215, y + 84.5, 14, 5.5, 35, 185, 14), 1.0, PALETTE.white, 0.55);
    surf.polygon(
      [
        [x + 200, y + 75],
        [x + 239, y + 75],
        [x + 236, y + 80.5],
        [x + 204, y + 80.5],
      ],
      parseHex('#1E293B'),
    );
    surf.rect(x + 204, y + 79.2, 32, 1.3, parseHex('#991B1B'));
    surf.rect(x + 229, y + 70.5, 7, 4.5, parseHex('#E2E8F0'));
    surf.rect(x + 230.5, y + 71.8, 4.2, 1.3, parseHex('#0F172A'));

    // 5. Layered Coal-Black Smoke Plume sweeping diagonally up-right behind inset map
    surf.ellipse(x + 109, y + 74, 15, 11, parseHex('#111827'), 0.88);
    surf.ellipse(x + 120, y + 62, 19, 13, parseHex('#1F2937'), 0.86);
    surf.ellipse(x + 134, y + 48, 23, 14, parseHex('#374151'), 0.82);
    surf.ellipse(x + 148, y + 34, 24, 12, parseHex('#4B5563'), 0.74);
    surf.ellipse(x + 158, y + 23, 20, 9, parseHex('#4B5563'), 0.62);

    // 6. Primary Subject: Burning Oil Tanker (x+16..x+184, y+52..y+108)
    // Waterline foam strip
    surf.line(x + 16, y + 105.5, x + 182, y + 105.5, 1.8, parseHex('#7DD3FC'), 0.55);
    // Steel hull + raised bow sheer + deck rail highlight + crimson waterline
    surf.polygon(
      [
        [x + 18, y + 83],
        [x + 164, y + 83],
        [x + 184, y + 78],
        [x + 174, y + 105],
        [x + 23, y + 105],
      ],
      parseHex('#1E293B'),
    );
    surf.polygon(
      [
        [x + 18, y + 83],
        [x + 164, y + 83],
        [x + 184, y + 78],
        [x + 181, y + 83],
        [x + 164, y + 86.5],
        [x + 19, y + 86.5],
      ],
      parseHex('#475569'),
    );
    surf.rect(x + 22, y + 100, 153, 5, parseHex('#991B1B'));
    surf.line(x + 23, y + 99.6, x + 175, y + 99.6, 0.8, parseHex('#E2E8F0'), 0.42);

    // Deck manifold pipes & tank domes (x+56..x+176)
    surf.line(x + 56, y + 81.2, x + 174, y + 81.2, 1.5, parseHex('#CBD5E1'));
    surf.line(x + 56, y + 79.4, x + 166, y + 79.4, 0.9, parseHex('#94A3B8'));
    for (const dx of [66, 82, 138, 156]) {
      surf.rect(x + dx, y + 77.5, 7, 5.5, parseHex('#64748B'));
      surf.line(x + dx, y + 77.5, x + dx + 7, y + 77.5, 0.8, parseHex('#E2E8F0'));
    }

    // White stern bridge superstructure (x+24..x+54, y+44..y+83) + angled funnel + radar mast
    surf.polygon(
      [
        [x + 28, y + 57],
        [x + 36, y + 57],
        [x + 39, y + 66],
        [x + 27, y + 66],
      ],
      parseHex('#334155'),
    );
    surf.rect(x + 28.5, y + 59, 8.2, 2.2, parseHex('#B91C1C'));
    surf.rect(x + 24, y + 66, 30, 17, PALETTE.white);
    surf.rect(x + 24, y + 66, 30, 2.2, parseHex('#CBD5E1'));
    surf.rect(x + 28, y + 59, 24, 7.5, parseHex('#F1F5F9'));
    surf.rect(x + 31, y + 54, 18, 5.2, PALETTE.white);
    // Dark bridge window slits
    surf.rect(x + 33, y + 55.6, 14, 2.2, parseHex('#0F172A'));
    surf.rect(x + 30, y + 61.5, 19, 2.0, parseHex('#0F172A'));
    surf.rect(x + 27, y + 70, 24, 2.0, parseHex('#1E293B'));
    surf.rect(x + 27, y + 75.5, 24, 2.0, parseHex('#1E293B'));
    // Radar mast
    surf.line(x + 40, y + 43, x + 40, y + 54, 1.3, parseHex('#CBD5E1'));
    surf.line(x + 34, y + 47, x + 46, y + 47, 1.0, parseHex('#E2E8F0'));
    surf.line(x + 36, y + 50.5, x + 44, y + 50.5, 0.9, parseHex('#94A3B8'));

    // 7. Midship Explosion & Multi-Layer Flames (x+84..x+138, y+52..y+91)
    surf.circle(x + 111, y + 78, 26, parseHex('#F97316'), 0.24);
    surf.polygon(
      [
        [x + 86, y + 88],
        [x + 92, y + 66],
        [x + 101, y + 73],
        [x + 109, y + 53],
        [x + 118, y + 69],
        [x + 127, y + 60],
        [x + 135, y + 88],
      ],
      parseHex('#DC2626'),
    );
    surf.polygon(
      [
        [x + 92, y + 88],
        [x + 98, y + 70],
        [x + 105, y + 75],
        [x + 111, y + 59],
        [x + 117, y + 73],
        [x + 124, y + 66],
        [x + 129, y + 88],
      ],
      parseHex('#F97316'),
    );
    surf.polygon(
      [
        [x + 98, y + 88],
        [x + 104, y + 74],
        [x + 111, y + 67],
        [x + 118, y + 75],
        [x + 122, y + 88],
      ],
      parseHex('#FACC15'),
    );
    surf.circle(x + 110, y + 83, 6.2, parseHex('#FEF9C3'), 0.92);
    // 6 flying fiery embers
    const embers: readonly [number, number, number][] = [
      [x + 87, y + 63, 1.5],
      [x + 97, y + 54, 1.4],
      [x + 119, y + 52, 1.6],
      [x + 132, y + 56, 1.3],
      [x + 138, y + 67, 1.4],
      [x + 104, y + 48, 1.2],
    ];
    for (const [ex, ey, er] of embers) {
      surf.circle(ex, ey, er, parseHex('#FEF08A'), 0.92);
    }

    // 8. Foreground Spiky Naval Mine (cx=x+152, cy=y+122, cleanly left of CLAIM pill)
    const mx = x + 152;
    const my = y + 122;
    surf.ring(mx, my, 18.5, 1.0, parseHex('#BAE6FD'), 0.36);
    surf.ring(mx, my, 13.5, 1.25, parseHex('#BAE6FD'), 0.68);
    for (let a = 0; a < 8; a++) {
      const rad = (a * Math.PI) / 4 + 0.18;
      const hx = mx + Math.cos(rad) * 13.4;
      const hy = my + Math.sin(rad) * 13.4;
      surf.line(mx, my, hx, hy, 1.8, parseHex('#0F172A'));
      surf.circle(hx, hy, 1.55, parseHex('#94A3B8'));
    }
    surf.circle(mx, my, 8.6, parseHex('#0F172A'));
    surf.ring(mx, my, 8.6, 1.0, parseHex('#64748B'), 0.9);
    surf.circle(mx - 2.6, my - 2.6, 2.5, parseHex('#CBD5E1'), 0.92);
    surf.circle(mx + 2.8, my + 2.2, 1.1, parseHex('#64748B'));

    // 9. Strait of Hormuz Mini-Map Inset (x+164..x+245, y+28..y+67, 81x39px, cleanly below UNVERIFIED CLAIM)
    const ix = x + 164;
    const iy = y + 28;
    const iw = 81;
    const ih = 39;
    surf.rect(ix + 1.8, iy + 1.8, iw, ih, parseHex('#0F172A'), 0.45);
    surf.clipRegion(ix, iy, iw, ih, () => {
      surf.rect(ix, iy, iw, ih, parseHex('#0C4A6E'));
      // Northern Iran shore
      surf.polygon(
        [
          [ix, iy],
          [ix + iw, iy],
          [ix + iw, iy + 12.5],
          [ix + 62, iy + 11.5],
          [ix + 46, iy + 9.5],
          [ix + 28, iy + 13.5],
          [ix + 12, iy + 14.5],
          [ix, iy + 11],
        ],
        parseHex('#D6C7A1'),
      );
      // Southern Oman / Musandam peninsula curving up into choke point
      surf.polygon(
        [
          [ix + 12, iy + 30],
          [ix + 28, iy + 25],
          [ix + 42, iy + 19],
          [ix + 54, iy + 20],
          [ix + 68, iy + 24.5],
          [ix + iw, iy + 26.5],
          [ix + iw, iy + 30],
        ],
        parseHex('#C2B280'),
      );
      chk(
        assertTextFits(surf, 'IRAN', ix + 24, iy + 4.8, 34, {
          size: 5.8,
          color: PALETTE.ink,
          weight: 1.8,
          align: 'center',
        }),
      );
      chk(
        assertTextFits(surf, 'OMAN', ix + 47, iy + 23.0, 34, {
          size: 5.4,
          color: PALETTE.ink,
          weight: 1.8,
          align: 'center',
        }),
      );
      // Pulsing red incident marker north of Ghavam Island
      surf.ring(ix + 43, iy + 15.5, 4.8, 1.0, parseHex('#FCA5A5'), 0.85);
      surf.circle(ix + 43, iy + 15.5, 2.5, parseHex('#EF4444'));
      surf.circle(ix + 43, iy + 15.5, 0.9, PALETTE.white);
      // Bottom navy label bar GHAVAM I.
      surf.rect(ix, iy + ih - 9.5, iw, 9.5, PALETTE.navy);
      chk(
        assertTextFits(surf, 'GHAVAM I.', ix + iw * 0.5, iy + ih - 7.8, iw - 6, {
          size: 5.5,
          color: PALETTE.goldBright,
          weight: 1.85,
          tracking: 0.04,
          align: 'center',
        }),
      );
    });
    surf.frame(ix, iy, iw, ih, 1.0, PALETTE.goldBright);
  });
}

function drawHeroWallSt(
  surf: RasterSurface,
  x: number,
  y: number,
  w: number,
  h: number,
  _onCheck?: (res: { clipped: boolean }) => void,
): void {
  surf.clipRegion(x, y, w, h, () => {
    // 1. Deep twilight financial sky (3-stop vertical gradient)
    surf.gradV(x, y, w, 72, parseHex('#16294D'), parseHex('#2B4C7E'));
    surf.gradV(x, y + 72, w, h - 72, parseHex('#2B4C7E'), parseHex('#4A6FA5'));

    // 2. Manhattan Canyon Skyscrapers (left & right flanks) with warm lit windows
    const towerDark = parseHex('#0F2040');
    const towerMid = parseHex('#1E3A5F');
    const winGold = parseHex('#F5D06B');

    surf.rect(x, y + 18, 28, h - 18, towerDark);
    surf.rect(x + 24, y + 32, 24, h - 32, towerMid);
    surf.rect(x + 7, y + 8, 12, 12, towerDark);
    surf.rect(x + 216, y + 14, 34, h - 14, towerDark);
    surf.rect(x + 194, y + 28, 26, h - 28, towerMid);
    surf.rect(x + 228, y + 5, 10, 10, towerDark);
    // Subtle skyscraper edge cornice lines
    surf.line(x + 27.5, y + 18, x + 27.5, y + h, 0.8, parseHex('#334155'), 0.6);
    surf.line(x + 216, y + 14, x + 216, y + h, 0.8, parseHex('#334155'), 0.6);

    for (let r = 0; r < 14; r++) {
      const wy = y + 25 + r * 8;
      for (let c = 0; c < 3; c++) {
        if ((r + c) % 3 !== 0) surf.rect(x + 4 + c * 7, wy, 4, 4, winGold, 0.78);
      }
      if (r >= 2) {
        for (let c = 0; c < 2; c++) {
          if ((r + c) % 2 === 0) surf.rect(x + 28 + c * 8, wy, 4.5, 4, winGold, 0.72);
        }
      }
      if (r >= 1) {
        for (let c = 0; c < 2; c++) {
          if ((r * 2 + c) % 3 !== 1) surf.rect(x + 198 + c * 8, wy, 4.5, 4, winGold, 0.72);
        }
      }
      for (let c = 0; c < 3; c++) {
        if ((r + c * 2) % 3 !== 0) surf.rect(x + 221 + c * 8, wy, 4.5, 4, winGold, 0.78);
      }
    }

    // 3. Center Subject: NYSE Neoclassical Facade (x+46..x+194, y+43..y+144)
    const fx = x + 46;
    const fw = 148;
    const fcx = fx + fw * 0.5;

    // Classical triangular pediment with double cornice & dentil molding
    const pedBaseY = y + 66;
    const pedPeakY = y + 43;
    surf.polygon(
      [
        [fx - 4, pedBaseY],
        [fcx, pedPeakY],
        [fx + fw + 4, pedBaseY],
      ],
      parseHex('#DDD7CA'),
    );
    // Sunlit left slope highlight & shaded right pediment cornice
    surf.line(fx - 4, pedBaseY, fcx, pedPeakY, 1.9, parseHex('#F8FAFC'), 0.85);
    surf.line(fcx, pedPeakY, fx + fw + 4, pedBaseY, 1.8, parseHex('#94A3B8'));
    surf.line(fx - 4, pedBaseY, fx + fw + 4, pedBaseY, 1.4, parseHex('#94A3B8'));

    // Inner recessed tympanum & classical sculptural relief group
    surf.polygon(
      [
        [fx + 10, pedBaseY - 2.5],
        [fcx, pedPeakY + 5],
        [fx + fw - 10, pedBaseY - 2.5],
      ],
      parseHex('#C2BBB0'),
    );
    surf.polyline(
      [
        [fx + 10, pedBaseY - 2.5],
        [fcx, pedPeakY + 5],
        [fx + fw - 10, pedBaseY - 2.5],
      ],
      0.9,
      parseHex('#78716C'),
      0.7,
      true,
    );
    // Pediment allegorical sculpture silhouettes (center figure + flanking figures)
    surf.circle(fcx, pedBaseY - 11.5, 2.7, parseHex('#E7E2D5'));
    surf.rect(fcx - 3.5, pedBaseY - 8.5, 7, 5.5, parseHex('#E7E2D5'));
    for (const dx of [-24, -13, 13, 24]) {
      const figH = Math.abs(dx) > 18 ? 3.5 : 5.0;
      surf.circle(fcx + dx, pedBaseY - figH - 3.5, 1.9, parseHex('#DDD7CA'));
      surf.rect(fcx + dx - 2.2, pedBaseY - figH - 1.5, 4.4, figH, parseHex('#DDD7CA'));
    }

    // Cornice dentil blocks & frieze entablature beam
    surf.rect(fx, pedBaseY, fw, 9.5, parseHex('#CFC8B8'));
    for (let d = 0; d < 24; d++) {
      surf.rect(fx + 2 + d * 6.1, pedBaseY + 0.8, 3.2, 1.8, parseHex('#94A3B8'), 0.72);
    }
    surf.line(fx, pedBaseY + 9.5, fx + fw, pedBaseY + 9.5, 1.4, parseHex('#475569'));
    surf.line(fx + 4, pedBaseY + 5.2, fx + fw - 4, pedBaseY + 5.2, 0.8, parseHex('#94A3B8'), 0.75);

    // Dark recessed portico behind the 6 fluted Corinthian columns
    const colTopY = pedBaseY + 9.5;
    const colH = 52;
    surf.rect(fx + 3, colTopY, fw - 6, colH, parseHex('#1E293B'));
    for (let i = 0; i < 5; i++) {
      const wx = fx + 15 + i * 25;
      surf.rect(wx, colTopY + 8, 16, colH - 12, parseHex('#334155'));
      surf.rect(wx + 2, colTopY + 12, 12, colH - 18, parseHex('#F5D06B'), 0.3);
      // Mullion crossbars inside portico windows
      surf.line(wx + 8, colTopY + 12, wx + 8, colTopY + colH - 6, 0.7, parseHex('#1E293B'), 0.7);
      surf.line(wx + 2, colTopY + 26, wx + 14, colTopY + 26, 0.7, parseHex('#1E293B'), 0.7);
    }

    // 6 Tall Fluted Corinthian Columns with multi-flute grooves & volute capitals
    for (let i = 0; i < 6; i++) {
      const colX = fx + 7 + i * 25;
      surf.rect(colX - 2.4, colTopY, 13.8, 2.2, parseHex('#E7E2D5'));
      surf.rect(colX - 1.6, colTopY + 2.2, 12.2, 2.0, parseHex('#C6C0B2'));
      surf.rect(colX, colTopY + 4.2, 9, colH - 7.8, parseHex('#ECE7DC'));
      surf.rect(colX + 6.4, colTopY + 4.2, 2.6, colH - 7.8, parseHex('#B5AEA0'));
      // Vertical architectural flute highlights & shadow grooves
      surf.line(colX + 1.8, colTopY + 4.8, colX + 1.8, colTopY + colH - 4.4, 0.75, PALETTE.white, 0.75);
      surf.line(colX + 4.2, colTopY + 4.8, colX + 4.2, colTopY + colH - 4.4, 0.65, parseHex('#CBD5E1'));
      surf.line(colX + 6.0, colTopY + 4.8, colX + 6.0, colTopY + colH - 4.4, 0.65, parseHex('#94A3B8'), 0.65);
      // Plinth base
      surf.rect(colX - 2.0, colTopY + colH - 3.6, 13, 3.6, parseHex('#D6D0C4'));
      surf.line(colX - 2.0, colTopY + colH - 3.6, colX + 11.0, colTopY + colH - 3.6, 0.7, parseHex('#94A3B8'));
    }

    // 3 Broad Stone Steps with crisp tread & riser shadows
    const stepY = colTopY + colH;
    surf.rect(fx - 4, stepY, fw + 8, 5.5, parseHex('#D6D0C4'));
    surf.line(fx - 4, stepY + 5.3, fx + fw + 4, stepY + 5.3, 0.8, parseHex('#64748B'));
    surf.rect(fx - 9, stepY + 5.5, fw + 18, 5.5, parseHex('#C2BCB0'));
    surf.line(fx - 9, stepY + 10.8, fx + fw + 9, stepY + 10.8, 0.8, parseHex('#475569'));
    surf.rect(fx - 14, stepY + 11, fw + 28, 7, parseHex('#94A3B8'));

    // 4. Draped US Flag hanging cleanly across center columns with fabric fold shading
    const flagX = x + 84;
    const flagY = y + 81;
    const flagW = 72;
    const flagH = 39;
    // Soft shadow behind flag onto portico
    surf.rect(flagX + 2, flagY + 2, flagW, flagH, parseHex('#0F172A'), 0.28);
    surf.rect(flagX, flagY, flagW, flagH, PALETTE.white);
    const stripeCount = 11;
    const stripeH = flagH / stripeCount;
    for (let s = 0; s < stripeCount; s++) {
      if (s % 2 === 0) {
        surf.rect(flagX, flagY + s * stripeH, flagW, stripeH + 0.3, parseHex('#DC2626'));
      }
    }
    const cantonW = flagW * 0.42;
    const cantonH = stripeH * 6;
    surf.rect(flagX, flagY, cantonW, cantonH, parseHex('#1E3A8A'));
    // Staggered star grid inside navy canton
    for (let r = 0; r < 4; r++) {
      const cols = r % 2 === 0 ? 4 : 3;
      const xOff = r % 2 === 0 ? 4.2 : 7.6;
      for (let c = 0; c < cols; c++) {
        surf.circle(flagX + xOff + c * 6.8, flagY + 3.4 + r * 4.8, 0.9, PALETTE.white);
      }
    }
    // Realistic alternating vertical fabric folds (highlight crest + shadow trough)
    for (const foldX of [14, 34, 54]) {
      surf.rect(flagX + foldX, flagY, 3.8, flagH, PALETTE.white, 0.16);
      surf.rect(flagX + foldX + 3.8, flagY, 4.5, flagH, parseHex('#0F172A'), 0.18);
    }
    // Brass hanging bar with end finials
    surf.line(flagX - 3, flagY, flagX + flagW + 3, flagY, 1.5, parseHex('#F5D06B'));
    surf.circle(flagX - 3.5, flagY, 1.7, parseHex('#C9A227'));
    surf.circle(flagX + flagW + 3.5, flagY, 1.7, parseHex('#C9A227'));

    // 5. Foreground Emerald Rally Chart with fine gridlines, axis ticks & inflection nodes
    for (const gy of [y + 42, y + 66, y + 90, y + 114]) {
      for (let gx = x + 8; gx < x + w - 10; gx += 9) {
        surf.line(gx, gy, Math.min(gx + 5, x + w - 10), gy, 0.7, PALETTE.white, 0.17);
      }
      surf.line(x + 4, gy, x + 8, gy, 0.9, parseHex('#6EE7B7'), 0.45);
    }
    for (const vx of [x + 58, x + 114, x + 168, x + 222]) {
      surf.line(vx, y + 32, vx, y + 130, 0.65, PALETTE.white, 0.11);
    }

    const rallyPts: Vec2[] = [
      [x + 10, y + 118],
      [x + 36, y + 108],
      [x + 58, y + 112],
      [x + 88, y + 92],
      [x + 114, y + 96],
      [x + 144, y + 72],
      [x + 168, y + 78],
      [x + 202, y + 50],
      [x + 230, y + 33],
    ];
    const areaPoly: Vec2[] = [
      ...rallyPts,
      [x + 230, y + 132],
      [x + 10, y + 132],
    ];
    surf.polygon(areaPoly, parseHex('#10B981'), 0.25);

    // Dark emerald contrast halo + crisp bright rally polyline
    surf.polyline(rallyPts, 5.2, parseHex('#064E3B'), 0.58);
    surf.polyline(rallyPts, 3.0, parseHex('#34D399'));
    surf.polyline(rallyPts, 1.25, parseHex('#A7F3D0'), 0.92);

    // Subtle glowing data nodes at key rally peaks
    for (const idx of [3, 5, 7]) {
      const [nx, ny] = rallyPts[idx];
      surf.circle(nx, ny, 3.2, parseHex('#064E3B'), 0.65);
      surf.circle(nx, ny, 2.0, parseHex('#A7F3D0'));
    }

    // Crisp upward arrowhead & glowing peak marker at (x+230, y+33)
    const peakX = x + 230;
    const peakY = y + 33;
    surf.polygon(
      [
        [peakX + 5, peakY - 4],
        [peakX - 9, peakY - 2],
        [peakX - 1, peakY + 9],
      ],
      parseHex('#4ADE80'),
    );
    surf.circle(peakX, peakY, 7.5, parseHex('#34D399'), 0.38);
    surf.circle(peakX, peakY, 3.3, PALETTE.white);
  });
}

function drawSmallScene(
  surf: RasterSurface,
  kind: SmallSceneKind,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: RgbColor,
  onCheck?: (res: { clipped: boolean }) => void,
): void {
  const chk = (res: { clipped: boolean }): void => {
    if (onCheck) onCheck(res);
  };
  surf.clipRegion(x, y, w, h, () => {
    switch (kind) {
      case 'scene_tokyo_cpi': {
        // Financial dusk sky + Tokyo Tower & Marunouchi skyline + CPI bars + Nikkei line
        surf.gradV(x, y, w, h, parseHex('#0F172A'), parseHex('#1E3A8A'));
        surf.line(x + 68, y + 24, x + 132, y + 24, 0.6, PALETTE.white, 0.14);
        surf.line(x + 68, y + 38, x + 132, y + 38, 0.6, PALETTE.white, 0.14);
        // Marunouchi business towers left-lower
        surf.rect(x + 8, y + 31, 14, 21, parseHex('#1E293B'));
        surf.rect(x + 48, y + 28, 16, 24, parseHex('#1E293B'));
        for (let r = 0; r < 3; r++) {
          surf.rect(x + 11, y + 34 + r * 5, 3, 2.5, parseHex('#F5D06B'), 0.72);
          surf.rect(x + 16, y + 34 + r * 5, 3, 2.5, parseHex('#F5D06B'), 0.72);
          surf.rect(x + 51, y + 31 + r * 5, 3.5, 2.5, parseHex('#93C5FD'), 0.72);
          surf.rect(x + 57, y + 31 + r * 5, 3.5, 2.5, parseHex('#93C5FD'), 0.72);
        }
        // Iconic red-white Tokyo Tower cleanly below TOKYO badge
        surf.polygon(
          [
            [x + 25, y + 52],
            [x + 33, y + 20],
            [x + 35, y + 20],
            [x + 43, y + 52],
          ],
          parseHex('#E11D48'),
        );
        surf.rect(x + 28, y + 37, 12, 3, PALETTE.white, 0.9);
        surf.rect(x + 30.5, y + 29, 7, 2.5, PALETTE.white, 0.9);
        surf.line(x + 34, y + 18, x + 34, y + 21, 1.3, parseHex('#E11D48'));
        // Ascending amber-gold CPI bar chart
        const cpiBars: readonly number[] = [11, 15, 19, 24, 30];
        const cpiCols: readonly RgbColor[] = [
          parseHex('#D97706'),
          parseHex('#F59E0B'),
          parseHex('#F59E0B'),
          parseHex('#FBBF24'),
          parseHex('#FACC15'),
        ];
        for (let i = 0; i < cpiBars.length; i++) {
          const bx = x + 72 + i * 10.5;
          surf.rect(bx, y + h - cpiBars[i], 7.5, cpiBars[i], cpiCols[i], 0.9);
        }
        // Rising Nikkei emerald trend curve
        const nkPts: Vec2[] = [
          [x + 69, y + 44],
          [x + 84, y + 37],
          [x + 98, y + 32],
          [x + 112, y + 26],
          [x + 125, y + 18],
        ];
        surf.polyline(nkPts, 2.2, parseHex('#4ADE80'));
        surf.circle(x + 125, y + 18, 2.4, parseHex('#BBF7D0'));
        // Upper-right navy-gold pill CPI 2.9%
        surf.roundRect(x + 128, y + 4, 56, 15, 2.5, PALETTE.navy, 0.95);
        surf.roundFrame(x + 128, y + 4, 56, 15, 2.5, 0.95, PALETTE.goldBright);
        chk(
          assertTextFits(surf, 'CPI 2.9%', x + 156, y + 7.4, 52, {
            size: 7.8,
            color: PALETTE.goldBright,
            weight: 1.9,
            align: 'center',
          }),
        );
        break;
      }

      case 'scene_aflw_final': {
        // Wet night Ikon Park stadium + floodlights + rain + AFL goalposts + NM jersey
        surf.gradV(x, y, w, 33, parseHex('#0B132B'), parseHex('#1E293B'));
        // Twin floodlight towers + glowing cones (cleanly clear of MELBOURNE and NM 44-18 badges)
        surf.polygon(
          [
            [x + 70, y + 5],
            [x + 42, y + 34],
            [x + 98, y + 34],
          ],
          parseHex('#FDE68A'),
          0.16,
        );
        surf.polygon(
          [
            [x + 111, y + 5],
            [x + 83, y + 34],
            [x + 139, y + 34],
          ],
          parseHex('#FDE68A'),
          0.16,
        );
        surf.line(x + 70, y + 5, x + 70, y + 33, 1.3, parseHex('#475569'));
        surf.line(x + 111, y + 5, x + 111, y + 33, 1.3, parseHex('#475569'));
        surf.rect(x + 65, y + 3, 10, 3, PALETTE.white);
        surf.rect(x + 106, y + 3, 10, 3, PALETTE.white);
        // Slanting rain streaks across night air
        for (let r = 0; r < 14; r++) {
          const rx = x + 10 + r * 13;
          const ry0 = y + 16 + (r % 3) * 5;
          surf.line(rx, ry0, rx - 5, ry0 + 14, 0.75, parseHex('#93C5FD'), 0.30);
        }
        // Wet emerald turf with mowed stripes
        surf.rect(x, y + 32, w, h - 32, parseHex('#15803D'));
        for (let k = 0; k < 6; k += 2) {
          surf.rect(x + k * 32, y + 32, 32, h - 32, parseHex('#166534'), 0.55);
        }
        surf.line(x, y + 32, x + w, y + 32, 0.8, parseHex('#86EFAC'), 0.45);
        // Mini North Melbourne blue-and-white vertical striped jersey emblem left-lower
        surf.roundRect(x + 24, y + 29, 18, 17, 2, PALETTE.white);
        surf.rect(x + 26.5, y + 29, 3.2, 17, parseHex('#1D4ED8'));
        surf.rect(x + 31.5, y + 29, 3.2, 17, parseHex('#1D4ED8'));
        surf.rect(x + 36.5, y + 29, 3.2, 17, parseHex('#1D4ED8'));
        surf.roundFrame(x + 24, y + 29, 18, 17, 2, 0.8, parseHex('#0F172A'), 0.7);
        // 4 white AFL goal & behind posts + red Sherrin ball sailing through
        surf.line(x + 68, y + 23, x + 68, y + 47, 1.5, PALETTE.white);
        surf.line(x + 76, y + 14, x + 76, y + 47, 1.9, PALETTE.white);
        surf.line(x + 88, y + 14, x + 88, y + 47, 1.9, PALETTE.white);
        surf.line(x + 96, y + 23, x + 96, y + 47, 1.5, PALETTE.white);
        surf.ellipse(x + 82, y + 22, 3.8, 2.3, parseHex('#DC2626'));
        // Upper-right scoreboard pill NM 44-18
        surf.roundRect(x + 124, y + 4, 60, 15, 2.5, PALETTE.navy, 0.95);
        surf.roundFrame(x + 124, y + 4, 60, 15, 2.5, 0.95, parseHex('#38BDF8'));
        chk(
          assertTextFits(surf, 'NM 44-18', x + 154, y + 7.4, 56, {
            size: 7.8,
            color: parseHex('#38BDF8'),
            weight: 1.9,
            align: 'center',
          }),
        );
        break;
      }

      case 'scene_asia_rally': {
        // Dark financial emerald-navy gradient with fine chart grid
        surf.gradV(x, y, w, h, parseHex('#0F172A'), parseHex('#14532D'));
        surf.line(x + 64, y + 24, x + 142, y + 24, 0.6, PALETTE.white, 0.14);
        surf.line(x + 64, y + 38, x + 142, y + 38, 0.6, PALETTE.white, 0.14);
        // Left skyline: Shanghai Oriental Pearl (silver-cyan) + Seoul N-Tower (cleanly below badge)
        surf.rect(x + 4, y + 36, 12, 16, parseHex('#1E293B'));
        surf.rect(x + 50, y + 35, 12, 17, parseHex('#1E293B'));
        // Shanghai Oriental Pearl Tower
        surf.line(x + 25, y + 20, x + 25, y + 52, 2.0, parseHex('#94A3B8'));
        surf.line(x + 25, y + 42, x + 18, y + 52, 1.4, parseHex('#64748B'));
        surf.line(x + 25, y + 42, x + 32, y + 52, 1.4, parseHex('#64748B'));
        surf.circle(x + 25, y + 28, 3.2, parseHex('#38BDF8'));
        surf.circle(x + 25, y + 39, 4.8, parseHex('#60A5FA'));
        // Seoul N-Tower on Namsan hill
        surf.polygon(
          [
            [x + 34, y + 52],
            [x + 43, y + 43],
            [x + 52, y + 52],
          ],
          parseHex('#1E293B'),
        );
        surf.line(x + 43, y + 22, x + 43, y + 45, 1.8, parseHex('#CBD5E1'));
        surf.roundRect(x + 38.5, y + 29, 9, 4.8, 1.5, parseHex('#38BDF8'));
        // Rising green histogram bars + golden trend arrow
        const barH: readonly number[] = [10, 15, 13, 21, 27, 33];
        const barCols: readonly RgbColor[] = [
          parseHex('#16A34A'),
          parseHex('#16A34A'),
          parseHex('#22C55E'),
          parseHex('#22C55E'),
          parseHex('#4ADE80'),
          parseHex('#4ADE80'),
        ];
        for (let i = 0; i < barH.length; i++) {
          const bx = x + 68 + i * 11;
          surf.rect(bx, y + h - barH[i], 8, barH[i], barCols[i], 0.9);
          surf.rect(bx, y + h - barH[i], 8, 1.5, parseHex('#BBF7D0'), 0.7);
        }
        const trendPts: Vec2[] = [
          [x + 62, y + 44],
          [x + 80, y + 38],
          [x + 95, y + 39],
          [x + 112, y + 26],
          [x + 130, y + 17],
        ];
        surf.polyline(trendPts, 2.5, PALETTE.goldBright);
        surf.polygon(
          [
            [x + 134, y + 14],
            [x + 124, y + 15],
            [x + 130, y + 23],
          ],
          PALETTE.goldBright,
        );
        // Upper-right +4.3% pill
        surf.roundRect(x + 138, y + 4, 46, 15, 2.5, parseHex('#0F2040'), 0.95);
        surf.roundFrame(x + 138, y + 4, 46, 15, 2.5, 0.9, parseHex('#4ADE80'));
        chk(
          assertTextFits(surf, '+4.3%', x + 161, y + 7.4, 42, {
            size: 8.2,
            color: parseHex('#4ADE80'),
            weight: 1.9,
            align: 'center',
          }),
        );
        break;
      }

      case 'scene_sap_ai': {
        // Corporate blue backdrop + Walldorf glass HQ + glowing AI chip + 10K+ REVIEW pill
        surf.gradV(x, y, w, h, parseHex('#0F2040'), parseHex('#1E3A5F'));
        // Subtle circuit trace background lines
        surf.line(x + 60, y + 32, x + 80, y + 32, 0.9, parseHex('#60A5FA'), 0.35);
        surf.line(x + 108, y + 28, x + 132, y + 28, 0.9, parseHex('#C084FC'), 0.38);
        surf.line(x + 108, y + 36, x + 124, y + 36, 0.9, parseHex('#60A5FA'), 0.35);
        // Glass HQ building lower-left
        surf.rect(x + 10, y + 24, 48, 28, parseHex('#334155'));
        surf.rect(x + 10, y + 24, 48, 2.5, parseHex('#60A5FA'), 0.8);
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 6; c++) {
            surf.rect(x + 14 + c * 7, y + 29 + r * 5.2, 4.5, 3.2, parseHex('#60A5FA'), 0.72);
          }
        }
        // Central glowing AI processor chip with pins & neural nodes
        const cx = x + 94;
        const cy = y + 32;
        surf.circle(cx, cy, 17, parseHex('#7C3AED'), 0.24);
        for (const off of [-7, -2.5, 2.5, 7]) {
          surf.line(cx + off, cy - 14.5, cx + off, cy - 10, 1.3, parseHex('#C084FC'));
          surf.line(cx + off, cy + 10, cx + off, cy + 14.5, 1.3, parseHex('#C084FC'));
          surf.line(cx - 15.5, cy + off, cx - 11, cy + off, 1.3, parseHex('#C084FC'));
          surf.line(cx + 11, cy + off, cx + 15.5, cy + off, 1.3, parseHex('#C084FC'));
        }
        surf.roundRect(cx - 11, cy - 10, 22, 20, 2.5, parseHex('#4C1D95'));
        surf.roundFrame(cx - 11, cy - 10, 22, 20, 2.5, 1.2, parseHex('#C084FC'));
        chk(
          assertTextFits(surf, 'AI', cx, cy - 4.2, 18, {
            size: 8.6,
            color: PALETTE.white,
            weight: 1.95,
            align: 'center',
          }),
        );
        // Radiating neural node dots
        surf.circle(x + 128, y + 28, 2.3, parseHex('#C084FC'));
        surf.circle(x + 122, y + 36, 2.0, parseHex('#60A5FA'));
        // Upper-right amber-navy pill 10K+ REVIEW
        surf.roundRect(x + 116, y + 4, 68, 15, 2.5, PALETTE.navy, 0.95);
        surf.roundFrame(x + 116, y + 4, 68, 15, 2.5, 0.95, PALETTE.goldBright);
        chk(
          assertTextFits(surf, '10K+ REVIEW', x + 150, y + 7.6, 64, {
            size: 7.2,
            color: PALETTE.goldBright,
            weight: 1.85,
            align: 'center',
          }),
        );
        break;
      }

      case 'scene_amazon_strikes': {
        // Overcast industrial logistics yard & amber loading bays
        surf.gradV(x, y, w, h, parseHex('#E2E8F0'), parseHex('#CBD5E1'));
        surf.rect(x + 4, y + 17, w - 8, 28, parseHex('#334155'));
        surf.rect(x + 4, y + 15, w - 8, 2.5, parseHex('#1E293B'));
        for (let b = 0; b < 5; b++) {
          const bx = x + 12 + b * 34;
          surf.rect(bx, y + 27, 20, 17, parseHex('#F59E0B'));
          surf.rect(bx + 1.5, y + 29, 17, 2.8, parseHex('#B45309'));
          surf.rect(bx + 1.5, y + 34, 17, 2.3, parseHex('#D97706'));
          surf.rect(bx + 1.5, y + 39, 17, 2.3, parseHex('#D97706'));
        }
        surf.rect(x, y + 44, w, 8, parseHex('#475569'));
        // 4 hi-vis strikers with crimson picket placards positioned cleanly below GLOBAL / 20+ badge
        const wxList: readonly number[] = [x + 30, x + 60, x + 90, x + 120];
        for (let i = 0; i < wxList.length; i++) {
          const wx = wxList[i];
          const signY = i <= 2 ? y + 20 : y + 19;
          surf.line(wx + 7, signY + 9, wx + 7, y + 44, 1.4, parseHex('#E2E8F0'));
          surf.roundRect(wx - 4, signY, 22, 10.5, 1.5, PALETTE.crimson);
          surf.roundFrame(wx - 4, signY, 22, 10.5, 1.5, 0.7, parseHex('#FECACA'), 0.6);
          surf.line(wx - 1, signY + 3.5, wx + 15, signY + 3.5, 1.3, PALETTE.white);
          surf.line(wx + 1, signY + 7.2, wx + 13, signY + 7.2, 1.0, parseHex('#FECACA'));
          surf.circle(wx, y + 34, 3.0, PALETTE.ink);
          surf.roundRect(wx - 4.5, y + 37.5, 9, 8.8, 1.5, parseHex('#FACC15'));
          surf.line(wx - 4, y + 41, wx + 4, y + 41, 1.1, PALETTE.white);
          surf.rect(wx - 3.5, y + 46.2, 7, 5.8, PALETTE.ink);
        }
        break;
      }

      case 'scene_rsf_darfur': {
        // Warm dusky Sahel desert sky + parched earth + 3 village huts + fire & smoke + 14 KILLED
        surf.gradV(x, y, w, 36, parseHex('#92400E'), parseHex('#D97706'));
        surf.rect(x, y + 36, w, h - 36, parseHex('#78350F'));
        surf.line(x, y + 36, x + w, y + 36, 0.9, parseHex('#B45309'));
        // Slanted charcoal smoke rising from rightmost hut
        surf.ellipse(x + 92, y + 25, 11, 7, parseHex('#374151'), 0.84);
        surf.ellipse(x + 106, y + 16, 15, 8, parseHex('#4B5563'), 0.78);
        surf.ellipse(x + 123, y + 9, 17, 7, parseHex('#6B7280'), 0.66);
        // 3 round Sahel huts with conical thatched roofs
        const huts: readonly number[] = [x + 28, x + 54, x + 82];
        for (let i = 0; i < huts.length; i++) {
          const hx = huts[i];
          surf.rect(hx - 9, y + 33, 18, 11, parseHex('#451A03'));
          surf.polygon(
            [
              [hx - 12, y + 33.5],
              [hx, y + 23.5],
              [hx + 12, y + 33.5],
            ],
            parseHex('#451A03'),
          );
          surf.rect(hx - 2.5, y + 38, 5, 6, parseHex('#1C1917'));
        }
        // Bright fire engulfing the rightmost hut
        surf.polygon(
          [
            [x + 73, y + 40],
            [x + 78, y + 24],
            [x + 83, y + 30],
            [x + 88, y + 21],
            [x + 94, y + 40],
          ],
          parseHex('#EA580C'),
        );
        surf.polygon(
          [
            [x + 78, y + 40],
            [x + 82, y + 28],
            [x + 86, y + 33],
            [x + 89, y + 27],
            [x + 91, y + 40],
          ],
          parseHex('#FACC15'),
        );
        // Upper-right crimson pill 14 KILLED
        surf.roundRect(x + 124, y + 4, 60, 15, 2.5, PALETTE.crimson);
        surf.roundFrame(x + 124, y + 4, 60, 15, 2.5, 0.9, PALETTE.white, 0.85);
        chk(
          assertTextFits(surf, '14 KILLED', x + 154, y + 7.5, 56, {
            size: 7.5,
            color: PALETTE.white,
            weight: 1.9,
            align: 'center',
          }),
        );
        break;
      }

      case 'scene_kenya_verdict': {
        // Formal Mombasa courtroom navy-slate + Kenyan flag bottom trim + gavel + gold scales + GUILTY
        surf.gradV(x, y, w, h, parseHex('#1E293B'), parseHex('#0F172A'));
        // Thin Kenya flag accent strip at bottom edge
        surf.rect(x, y + 47, w, 1.6, parseHex('#0F172A'));
        surf.rect(x, y + 48.6, w, 1.7, parseHex('#B91C1C'));
        surf.rect(x, y + 50.3, w, 1.7, parseHex('#15803D'));
        // Mahogany judicial gavel & sound block left-center (clear below MOMBASA badge)
        surf.roundRect(x + 22, y + 40, 32, 4.8, 1.5, parseHex('#92400E'));
        surf.roundFrame(x + 22, y + 40, 32, 4.8, 1.5, 0.7, parseHex('#F59E0B'), 0.7);
        // Angled handle + gavel head
        surf.line(x + 41, y + 32, x + 64, y + 42, 3.0, parseHex('#B45309'));
        surf.polygon(
          [
            [x + 28, y + 29],
            [x + 42, y + 22],
            [x + 47, y + 30],
            [x + 33, y + 37],
          ],
          parseHex('#D97706'),
        );
        surf.line(x + 28, y + 29, x + 33, y + 37, 2.0, parseHex('#F5D06B'));
        surf.line(x + 42, y + 22, x + 47, y + 30, 2.0, parseHex('#F5D06B'));
        // Golden scales of justice center-right
        const sx = x + 100;
        surf.line(sx, y + 20, sx, y + 43, 1.7, PALETTE.goldBright);
        surf.rect(sx - 9, y + 42.5, 18, 2.8, PALETTE.gold);
        surf.line(sx - 16, y + 24, sx + 16, y + 24, 1.6, PALETTE.goldBright);
        surf.circle(sx, y + 21, 2.0, PALETTE.goldBright);
        for (const px of [sx - 15, sx + 15]) {
          surf.line(px, y + 24, px - 4.5, y + 34, 0.85, PALETTE.goldBright, 0.85);
          surf.line(px, y + 24, px + 4.5, y + 34, 0.85, PALETTE.goldBright, 0.85);
          surf.polyline(arcPoints(px, y + 34, 5.8, 3.2, 0, 180, 10), 1.6, PALETTE.goldBright);
        }
        // Upper-right teal-navy pill GUILTY
        surf.roundRect(x + 134, y + 4, 50, 15, 2.5, PALETTE.navy, 0.95);
        surf.roundFrame(x + 134, y + 4, 50, 15, 2.5, 0.95, parseHex('#4ADE80'));
        chk(
          assertTextFits(surf, 'GUILTY', x + 159, y + 7.4, 46, {
            size: 7.8,
            color: parseHex('#4ADE80'),
            weight: 1.9,
            align: 'center',
          }),
        );
        break;
      }

      case 'scene_f1_qatar': {
        // Night Lusail desert sky, twin floodlights, FIA kerbs & Mercedes F1 car
        surf.gradV(x, y, w, 34, parseHex('#0B132B'), parseHex('#1E293B'));
        surf.polygon(
          [
            [x + 56, y + 3],
            [x + 28, y + 35],
            [x + 88, y + 35],
          ],
          PALETTE.goldBright,
          0.19,
        );
        surf.polygon(
          [
            [x + 124, y + 3],
            [x + 96, y + 35],
            [x + 154, y + 35],
          ],
          PALETTE.goldBright,
          0.19,
        );
        surf.rect(x + 51, y + 2, 10, 3, PALETTE.white);
        surf.rect(x + 119, y + 2, 10, 3, PALETTE.white);
        surf.rect(x, y + 34, w, h - 34, parseHex('#334155'));
        surf.line(x, y + 43, x + w, y + 43, 0.7, PALETTE.white, 0.16);
        for (let k = 0; k < 16; k++) {
          surf.rect(x + k * 12, y + 34, 12, 3.5, k % 2 === 0 ? parseHex('#DC2626') : PALETTE.white);
        }
        surf.line(x + 6, y + 30, x + 28, y + 30, 1.3, parseHex('#06B6D4'), 0.8);
        surf.line(x + 10, y + 35, x + 26, y + 35, 1.0, PALETTE.white, 0.65);
        // Silver-teal Mercedes F1 racecar
        surf.rect(x + 28, y + 24, 9, 10, parseHex('#1E293B'));
        surf.rect(x + 27, y + 23, 11, 2.5, parseHex('#06B6D4'));
        surf.polygon(
          [
            [x + 34, y + 37],
            [x + 36, y + 28],
            [x + 70, y + 27],
            [x + 114, y + 34],
            [x + 116, y + 38],
            [x + 34, y + 38],
          ],
          parseHex('#CBD5E1'),
        );
        surf.polygon(
          [
            [x + 42, y + 35],
            [x + 56, y + 30],
            [x + 84, y + 32],
            [x + 78, y + 36],
          ],
          parseHex('#06B6D4'),
        );
        surf.polygon(
          [
            [x + 58, y + 28],
            [x + 68, y + 23],
            [x + 78, y + 28],
          ],
          parseHex('#0F172A'),
        );
        surf.circle(x + 67, y + 26, 2.6, parseHex('#38BDF8'));
        surf.rect(x + 106, y + 36.5, 14, 2.8, parseHex('#06B6D4'));
        surf.circle(x + 44, y + 38, 6.2, parseHex('#0F172A'));
        surf.circle(x + 44, y + 38, 2.8, PALETTE.white);
        surf.circle(x + 98, y + 38, 5.8, parseHex('#0F172A'));
        surf.circle(x + 98, y + 38, 2.5, PALETTE.white);
        // Timing box "P1 ANT" top-right with crisp border
        surf.roundRect(x + 134, y + 4, 50, 15, 2.5, PALETTE.navy);
        surf.roundFrame(x + 134, y + 4, 50, 15, 2.5, 0.85, parseHex('#06B6D4'), 0.85);
        surf.rect(x + 134, y + 4, 3.5, 15, parseHex('#06B6D4'));
        chk(
          assertTextFits(surf, 'P1 ANT', x + 161, y + 7.4, 42, {
            size: 7.8,
            color: PALETTE.white,
            weight: 1.85,
            align: 'center',
          }),
        );
        break;
      }

      case 'scene_zelenskyy_kyiv': {
        // Ukrainian blue-gold twilight + St. Sophia domes cleanly below KYIV badge + press podium
        surf.gradV(x, y, w, 28, parseHex('#1D4ED8'), parseHex('#2563EB'));
        surf.gradV(x, y + 28, w, 12, parseHex('#2563EB'), parseHex('#EAB308'));
        surf.rect(x, y + 40, w, h - 40, PALETTE.navy);
        surf.rect(x + 16, y + 35, 46, 15, parseHex('#1E293B'));
        surf.rect(x + 26, y + 29, 26, 8, parseHex('#1E293B'));
        const domes: readonly { dx: number; dy: number; rx: number; ry: number }[] = [
          { dx: x + 23, dy: y + 32, rx: 4.0, ry: 4.2 },
          { dx: x + 39, dy: y + 25.5, rx: 5.6, ry: 5.5 },
          { dx: x + 55, dy: y + 32, rx: 4.0, ry: 4.2 },
        ];
        for (const d of domes) {
          surf.ellipse(d.dx, d.dy, d.rx, d.ry, PALETTE.goldBright);
          surf.line(d.dx, d.dy - d.ry - 3.0, d.dx, d.dy - d.ry, 1.0, PALETTE.goldBright);
        }
        const px = x + 104;
        surf.circle(px, y + 21, 5.2, parseHex('#0F172A'));
        surf.roundRect(px - 10, y + 26.5, 20, 9, 3, parseHex('#0F172A'));
        surf.polygon(
          [
            [px - 13, y + 33],
            [px + 13, y + 33],
            [px + 11, y + 52],
            [px - 11, y + 52],
          ],
          parseHex('#334155'),
        );
        surf.rect(px - 5, y + 38, 10, 3, parseHex('#2563EB'));
        surf.rect(px - 5, y + 41, 10, 3, parseHex('#EAB308'));
        surf.line(px + 9, y + 33, px + 14, y + 24, 1.2, parseHex('#CBD5E1'));
        surf.circle(px + 14.5, y + 23.5, 1.8, parseHex('#E2E8F0'));
        for (const r of [9, 16, 23]) {
          surf.polyline(arcPoints(px + 17, y + 22, r, r, -42, 42, 12), 1.65, PALETTE.goldBright, 0.94);
        }
        break;
      }

      case 'scene_usaf_cloud': {
        // Dark cyber-defense backdrop + radar grid + stealth jet + breached digital cloud + BREACHED
        surf.gradV(x, y, w, h, parseHex('#09101E'), parseHex('#1E293B'));
        for (let gx = x + 18; gx < x + w; gx += 22) {
          surf.line(gx, y, gx, y + h, 0.6, parseHex('#38BDF8'), 0.14);
        }
        for (const gy of [y + 16, y + 32, y + 46]) {
          surf.line(x, gy, x + w, gy, 0.6, parseHex('#38BDF8'), 0.14);
        }
        // Angled stealth fighter silhouette lower-left (cleanly below US AIR FORCE badge)
        surf.polygon(
          [
            [x + 14, y + 41],
            [x + 34, y + 36],
            [x + 56, y + 28],
            [x + 48, y + 38],
            [x + 60, y + 43],
            [x + 38, y + 42],
            [x + 25, y + 46],
          ],
          parseHex('#64748B'),
        );
        surf.line(x + 20, y + 39.5, x + 55, y + 28.5, 1.0, parseHex('#CBD5E1'), 0.78);
        // Digital server cloud cluster center
        surf.circle(x + 84, y + 34, 9.5, parseHex('#0284C7'));
        surf.circle(x + 98, y + 29, 11.5, parseHex('#38BDF8'));
        surf.circle(x + 111, y + 34, 8.8, parseHex('#0284C7'));
        surf.rect(x + 83, y + 32, 29, 11, parseHex('#0284C7'));
        // Sharp crimson breach crack splitting the cloud
        surf.polyline(
          [
            [x + 101, y + 17],
            [x + 94, y + 28],
            [x + 101, y + 31],
            [x + 92, y + 45],
          ],
          2.6,
          parseHex('#EF4444'),
        );
        surf.polyline(
          [
            [x + 101, y + 17],
            [x + 94, y + 28],
            [x + 101, y + 31],
            [x + 92, y + 45],
          ],
          1.0,
          parseHex('#FEF08A'),
          0.9,
        );
        // Small yellow alert triangle beside cloud
        surf.polygon(
          [
            [x + 123, y + 24],
            [x + 116, y + 36],
            [x + 130, y + 36],
          ],
          parseHex('#FACC15'),
        );
        surf.line(x + 123, y + 28, x + 123, y + 32, 1.4, parseHex('#0F172A'));
        surf.circle(x + 123, y + 34.2, 0.9, parseHex('#0F172A'));
        // Upper-right crimson pill BREACHED
        surf.roundRect(x + 124, y + 4, 60, 15, 2.5, PALETTE.crimson);
        surf.roundFrame(x + 124, y + 4, 60, 15, 2.5, 0.9, PALETTE.white, 0.85);
        chk(
          assertTextFits(surf, 'BREACHED', x + 154, y + 7.5, 56, {
            size: 7.5,
            color: PALETTE.white,
            weight: 1.9,
            align: 'center',
          }),
        );
        break;
      }
    }
    if (accent[0] < 0) surf.rect(x, y, 0, 0, accent);
  });
}

// ============================================================================
// PART 8: Six-Section Editorial Broadsheet Compositor (Revision v5)
// ============================================================================

const TIER_COLORS: Record<EpistemicTier, RgbColor> = {
  OFFICIAL: parseHex('#0F766E'),
  REPORTED: parseHex('#1D4ED8'),
  FORECAST: parseHex('#B45309'),
  CLAIM: parseHex('#B91C1C'),
};

// Exact vertical geometry: 176 + 6 + 264 + 5 + 253 + 6 + 196 + 6 + 58 + 5 + 44 + 5 = 1024px
const REV4_LAYOUT = {
  x0: MARGIN_X,
  w: CONTENT_W,
  header: { y: 0, h: 176 },
  topBar: { y: 0, h: 22 },
  masthead: { y: 22, h: 86 },
  strapline: { y: 108, h: 22 },
  pills: { y: 130, h: 24 },
  utc: { y: 154, h: 22 },
  heroes: { y: 182, h: 264 },
  scenes: { y: 451, h: 253 },
  lower: { y: 710, h: 196 },
  dateCheck: { y: 912, h: 58 },
  footer: { y: 975, h: 44 },
} as const;

interface EditionAudit {
  readonly storyCount: number;
  readonly regionTally: Record<RegionPillKey, number>;
  readonly zoneTally: Record<GeographicZone, number>;
  readonly beatTally: Record<BeatKey, number>;
  readonly tierTally: Record<EpistemicTier, number>;
  readonly activeRegions: number;
  readonly activeZones: number;
  readonly activeBeats: number;
  readonly sceneCount: number;
  readonly alsoOnCount: number;
  readonly labelledEstimates: number;
}

interface EditionBundle {
  readonly heroes: readonly DerivedLeadHero[];
  readonly scenes: readonly DerivedSceneCard[];
  readonly alsoOn: readonly DerivedAlsoRow[];
  readonly metrics: readonly DerivedMetricRow[];
  readonly utcStops: readonly DerivedUtcStop[];
  readonly exclusions: readonly DerivedExclusion[];
  readonly estimateTokens: readonly string[];
  readonly audit: EditionAudit;
}

function tallyEdition(
  stories: readonly CanonicalStory[],
  estimateTokens: readonly string[],
): EditionAudit {
  const regionTally = {} as Record<RegionPillKey, number>;
  for (const r of REGION_SEQUENCE) regionTally[r] = 0;

  const zoneTally = {} as Record<GeographicZone, number>;
  for (const z of ZONE_SEQUENCE) zoneTally[z] = 0;

  const beatTally = {} as Record<BeatKey, number>;
  for (const b of BEAT_SEQUENCE) beatTally[b] = 0;

  const tierTally: Record<EpistemicTier, number> = {
    OFFICIAL: 0,
    REPORTED: 0,
    FORECAST: 0,
    CLAIM: 0,
  };

  let sceneCount = 0;
  let alsoOnCount = 0;
  const estimateCorpus: string[] = [];

  for (const st of stories) {
    regionTally[ZONE_TO_REGION[st.zone]] += 1;
    zoneTally[st.zone] += 1;
    beatTally[st.beat] += 1;
    tierTally[st.tier] += 1;
    if (st.kind === 'hero' || st.kind === 'scene') {
      sceneCount += 1;
      estimateCorpus.push(`${st.headline} ${st.standfirst} ${st.credit}`);
    } else {
      alsoOnCount += 1;
      estimateCorpus.push(`${st.oneLiner} ${st.credit}`);
    }
  }

  let labelledEstimates = 0;
  for (const token of estimateTokens) {
    if (estimateCorpus.some((line) => line.includes(token) && line.includes('[EST]'))) {
      labelledEstimates += 1;
    }
  }

  return {
    storyCount: stories.length,
    regionTally,
    zoneTally,
    beatTally,
    tierTally,
    activeRegions: REGION_SEQUENCE.filter((r) => regionTally[r] > 0).length,
    activeZones: ZONE_SEQUENCE.filter((z) => zoneTally[z] > 0).length,
    activeBeats: BEAT_SEQUENCE.filter((b) => beatTally[b] > 0).length,
    sceneCount,
    alsoOnCount,
    labelledEstimates,
  };
}

function assembleEdition(
  stories: readonly CanonicalStory[],
  exclusions: readonly DateGateExclusion[],
): EditionBundle {
  const heroes = deriveHeroTriptych(stories);
  const scenes = deriveSceneReports(stories);
  const alsoOn = deriveAlsoOnStories(stories);
  const metrics = deriveHeadlineMetrics(stories);
  const utcStops = deriveUtcChronology(stories);
  const formattedExclusions = derivePreFridayExclusions(stories, exclusions);
  const estimateTokens = deriveAuditedEstimateTokens(stories);
  const audit = tallyEdition(stories, estimateTokens);
  return {
    heroes,
    scenes,
    alsoOn,
    metrics,
    utcStops,
    exclusions: formattedExclusions,
    estimateTokens,
    audit,
  };
}

class SheetComposer {
  readonly surface: RasterSurface;
  readonly edition: EditionBundle;
  readonly audit: EditionAudit;
  clipCount = 0;

  constructor(surface: RasterSurface, edition: EditionBundle) {
    this.surface = surface;
    this.edition = edition;
    this.audit = edition.audit;
  }

  noteClip(outcome: { clipped: boolean }): void {
    if (outcome.clipped) this.clipCount += 1;
  }

  fit(text: string, x: number, y: number, w: number, h: number, opts: FitBoxOptions): void {
    this.noteClip(fitBoxText(this.surface, text, x, y, w, h, opts));
  }

  checked(text: string, x: number, y: number, maxW: number, style: TextStyle): number {
    const res = assertTextFits(this.surface, text, x, y, maxW, style);
    this.noteClip(res);
    return res.width;
  }

  pillRight(tier: EpistemicTier, rightX: number, y: number, fontSize = 8.0, pillH = 11.4): number {
    const style: TextStyle = {
      size: fontSize,
      color: PALETTE.white,
      weight: 1.5,
      tracking: 0.04,
      scaleX: 0.96,
      align: 'center',
    };
    const textW = measureString(tier, style);
    const pillW = Math.ceil(textW + 8.0);
    const leftX = rightX - pillW;
    this.surface.roundRect(leftX, y, pillW, pillH, 2.4, TIER_COLORS[tier]);
    this.checked(tier, leftX + pillW * 0.5, y + (pillH - fontSize) * 0.5, pillW - 2, style);
    return pillW;
  }

  pillLeft(tier: EpistemicTier, leftX: number, y: number, fontSize = 7.6, pillH = 10.4): number {
    const style: TextStyle = {
      size: fontSize,
      color: PALETTE.white,
      weight: 1.45,
      tracking: 0.04,
      scaleX: 0.96,
      align: 'center',
    };
    const textW = measureString(tier, style);
    const pillW = Math.ceil(textW + 8.0);
    this.surface.roundRect(leftX, y, pillW, pillH, 2.4, TIER_COLORS[tier]);
    this.checked(tier, leftX + pillW * 0.5, y + (pillH - fontSize) * 0.5, pillW - 2, style);
    return pillW;
  }

  cardBox(
    x: number,
    y: number,
    w: number,
    h: number,
    accent: RgbColor,
    accentH = 2,
    bg: RgbColor = PALETTE.card,
    border: RgbColor = PALETTE.rule,
  ): void {
    this.surface.rect(x, y, w, h, bg);
    this.surface.frame(x, y, w, h, 1, border);
    if (accentH > 0) this.surface.rect(x, y, w, accentH, accent);
  }

  locationBadge(num: number, label: string, x: number, y: number, compact = false): void {
    const pillH = compact ? 14.8 : 19;
    const fontSize = compact ? 7.3 : 8.6;
    const circleR = compact ? 5.3 : 6.7;
    const padLeft = compact ? 2.4 : 3.2;
    const gap = compact ? 3.8 : 4.8;
    const padRight = compact ? 5.5 : 6.5;
    const labelStyle: TextStyle = {
      size: fontSize,
      color: PALETTE.white,
      weight: compact ? 1.98 : 1.92,
      tracking: 0.03,
      scaleX: compact ? 0.92 : 0.98,
    };
    const labelW = measureString(label, labelStyle);
    const pillW = Math.ceil(padLeft + circleR * 2 + gap + labelW + padRight);
    const radius = pillH * 0.5;
    // Crisp dark drop shadow + solid navy capsule + high-contrast white outline for 300px clarity
    this.surface.roundRect(x + 0.8, y + 1.0, pillW, pillH, radius, parseHex('#020617'), 0.42);
    this.surface.roundRect(x, y, pillW, pillH, radius, PALETTE.navy, 0.97);
    this.surface.roundFrame(x, y, pillW, pillH, radius, compact ? 1.05 : 1.0, PALETTE.white, 0.85);

    const numCx = x + padLeft + circleR;
    const numCy = y + pillH * 0.5;
    this.surface.circle(numCx, numCy, circleR, PALETTE.white);
    const numStr = String(num);
    const numFont = compact ? (num >= 10 ? 6.2 : 6.9) : 8.1;
    this.checked(numStr, numCx, numCy - numFont * 0.5, circleR * 2.15, {
      size: numFont,
      color: PALETTE.navy,
      weight: 2.05,
      tracking: 0.01,
      scaleX: num >= 10 ? 0.86 : 1.0,
      align: 'center',
    });

    const textX = numCx + circleR + gap;
    this.checked(label, textX, y + (pillH - fontSize) * 0.5, labelW + 2, labelStyle);
  }

  artTierPill(tier: EpistemicTier, rightX: number, bottomY: number, compact = false): void {
    const pillH = compact ? 13 : 16;
    const fontSize = compact ? 6.8 : 7.9;
    const style: TextStyle = {
      size: fontSize,
      color: PALETTE.white,
      weight: 1.7,
      tracking: 0.04,
      scaleX: 0.95,
      align: 'center',
    };
    const textW = measureString(tier, style);
    const pillW = Math.ceil(textW + (compact ? 8 : 10));
    const leftX = rightX - pillW;
    const topY = bottomY - pillH;
    this.surface.roundRect(leftX, topY, pillW, pillH, 2.5, TIER_COLORS[tier]);
    this.surface.roundFrame(leftX, topY, pillW, pillH, 2.5, 1.0, PALETTE.white);
    this.checked(tier, leftX + pillW * 0.5, topY + (pillH - fontSize) * 0.5, pillW - 2, style);
  }
}

function mapEquirect(lon: number, lat: number, mx: number, my: number, mw: number, mh: number): Vec2 {
  return [mx + ((lon + 180) / 360) * mw, my + ((90 - lat) / 180) * mh];
}

// ----------------------------------------------------------------------------
// Section 1 (y=0..176): Top Bar, Giant Serif Date, Crimson Strapline, 7 Pills, UTC Strip
// ----------------------------------------------------------------------------
function composeHeaderSection(c: SheetComposer): void {
  const s = c.surface;
  const { x0, w } = REV4_LAYOUT;

  // 1A. Full-bleed Top Navy Bar (y=0..22)
  s.rect(0, 0, CANVAS_W, 22, PALETTE.navy);
  s.rect(0, 20.5, CANVAS_W, 1.5, PALETTE.gold);
  c.checked('THE WORLD IN ONE DAY', x0, 5.2, 300, {
    size: 10.2,
    color: PALETTE.goldBright,
    weight: 1.85,
    tracking: 0.06,
  });
  const editionBanner = `${c.audit.storyCount} STORIES • ${c.audit.activeRegions} REGIONS • ALL FROM THIS ONE DAY`;
  c.checked(editionBanner, x0 + w, 5.4, 520, {
    size: 9.8,
    color: PALETTE.white,
    weight: 1.65,
    tracking: 0.04,
    align: 'right',
  });

  // 1B. Giant Serif Masthead Date (y=22..108) — unclipped curves, generous air above/below
  c.checked('Friday 27 November 2026', x0 + w * 0.5, 29.8, w, {
    size: 59,
    color: PALETTE.navy,
    weight: 1.66,
    tracking: 0.032,
    scaleX: 1.05,
    serif: true,
    align: 'center',
  });

  // 1C. Crimson Bold Strapline (y=108..130)
  c.fit(
    'NZ coalition loses its majority • Wall St caps best week in 19 months • Iran claims tanker hit mine in Hormuz',
    x0,
    110,
    w,
    19,
    {
      maxSize: 12.6,
      minSize: 10.6,
      maxLines: 1,
      color: PALETTE.crimson,
      weight: 1.65,
      tracking: 0.02,
      align: 'center',
      vCenter: true,
    },
  );

  // 1D. 11 Bold Colored Region Pills in One Single Centered Row (y=130..154)
  const pillStyle: TextStyle = {
    size: 9.0,
    color: PALETTE.white,
    weight: 1.78,
    tracking: 0.035,
    scaleX: 0.98,
    align: 'center',
  };
  const pillGap = 5.5;
  const pillMeta: { key: RegionPillKey; text: string; width: number; color: RgbColor }[] = [];
  let rowW = 0;
  for (let i = 0; i < REGION_SEQUENCE.length; i++) {
    const rKey = REGION_SEQUENCE[i];
    const desc = REGION_REGISTRY[rKey];
    const label = `${desc.key} ${c.audit.regionTally[rKey]}`;
    const pw = Math.ceil(measureString(label, pillStyle) + 13);
    pillMeta.push({ key: rKey, text: label, width: pw, color: desc.color });
    rowW += pw + (i > 0 ? pillGap : 0);
  }
  let curX = (CANVAS_W - rowW) * 0.5;
  const pillY = 132.5;
  const pillH = 19;
  for (const pm of pillMeta) {
    s.roundRect(curX, pillY, pm.width, pillH, 4, pm.color);
    c.checked(pm.text, curX + pm.width * 0.5, pillY + (pillH - 9.0) * 0.5, pm.width - 3, pillStyle);
    curX += pm.width + pillGap;
  }

  // 1E. Navy UTC Timeline Strip with Explicit *approx. Legend (y=154..176)
  const utcY = 155;
  const utcH = 20;
  s.roundRect(x0, utcY, w, utcH, 3, PALETTE.navy);
  s.roundRect(x0, utcY, 38, utcH, 3, PALETTE.crimson);
  c.checked('UTC', x0 + 19, utcY + (utcH - 8.8) * 0.5, 34, {
    size: 8.8,
    color: PALETTE.white,
    weight: 1.85,
    tracking: 0.05,
    align: 'center',
  });

  const stripStartX = x0 + 44;
  const approxReserveW = 50;
  const utcStops = c.edition.utcStops;
  const slotW = (w - 46 - approxReserveW) / utcStops.length; // ~150px per stop
  const timeStyle: TextStyle = {
    size: 8.8,
    color: PALETTE.goldBright,
    weight: 1.85,
    tracking: 0.02,
  };
  const evStyle: TextStyle = {
    size: 8.6,
    color: PALETTE.white,
    weight: 1.15,
    tracking: 0.015,
  };
  for (let i = 0; i < utcStops.length; i++) {
    const stop = utcStops[i];
    const slotX = stripStartX + i * slotW;
    if (i > 0) {
      c.checked('•', slotX - 2, utcY + (utcH - 8.6) * 0.5, 8, {
        size: 8.6,
        color: PALETTE.goldBright,
        weight: 1.8,
        align: 'center',
      });
    }
    const timeW = measureString(stop.utc, timeStyle);
    const evW = measureString(stop.caption, evStyle);
    const pairW = timeW + 4.5 + evW;
    const startX = slotX + Math.max(4, (slotW - pairW) * 0.5);
    c.checked(stop.utc, startX, utcY + (utcH - 8.8) * 0.5, timeW + 2, timeStyle);
    c.checked(stop.caption, startX + timeW + 4.5, utcY + (utcH - 8.6) * 0.5, slotW - timeW - 8, evStyle);
  }
  s.line(x0 + w - approxReserveW + 2, utcY + 4, x0 + w - approxReserveW + 2, utcY + utcH - 4, 0.8, PALETTE.gold, 0.45);
  c.checked('*approx.', x0 + w - 5, utcY + (utcH - 7.5) * 0.5, approxReserveW - 6, {
    size: 7.5,
    color: PALETTE.goldBright,
    weight: 1.45,
    tracking: 0.02,
    align: 'right',
  });
}

// ----------------------------------------------------------------------------
// Section 2 (y=182..446): Three Tall Hero Cards + Dark Navy "THE DAY IN NUMBERS" Column
// ----------------------------------------------------------------------------
function composeHeroAndNumbersSection(c: SheetComposer): void {
  const s = c.surface;
  const { y, h } = REV4_LAYOUT.heroes;
  const cardW = 256;
  const gap = 8;
  const heroes = c.edition.heroes;

  for (let i = 0; i < heroes.length; i++) {
    const hero = heroes[i];
    const cx = REV4_LAYOUT.x0 + i * (cardW + gap);
    const regKey = hero.region;
    const regCol = REGION_REGISTRY[regKey].color;

    c.cardBox(cx, y, cardW, h, regCol, 3);

    // Artwork panel (250 x 144)
    const ax = cx + 3;
    const ay = y + 3;
    const aw = 250;
    const ah = 144;
    if (hero.artwork === 'hero_nz_parliament') {
      drawHeroNzParliament(s, ax, ay, aw, ah, (r) => c.noteClip(r));
    } else if (hero.artwork === 'hero_wall_st') {
      drawHeroWallSt(s, ax, ay, aw, ah, (r) => c.noteClip(r));
    } else {
      drawHeroHormuz(s, ax, ay, aw, ah, (r) => c.noteClip(r));
    }
    s.frame(ax, ay, aw, ah, 1, PALETTE.ruleDark);

    // Art overlays: top-left locationBadge, top-right callout pill, bottom-right artTierPill
    c.locationBadge(hero.storyNumber, hero.location, ax + 5, ay + 5, false);

    const callStyle: TextStyle = {
      size: 8.0,
      color: PALETTE.white,
      weight: 1.85,
      tracking: 0.03,
      scaleX: 0.96,
      align: 'center',
    };
    const callW = Math.ceil(measureString(hero.calloutText, callStyle) + 12);
    const callX = ax + aw - 5 - callW;
    const callY = ay + 5;
    const callH = 16;
    s.roundRect(callX, callY, callW, callH, 2.5, hero.calloutColor);
    s.roundFrame(callX, callY, callW, callH, 2.5, 0.9, PALETTE.white, 0.9);
    c.checked(hero.calloutText, callX + callW * 0.5, callY + (callH - 8.0) * 0.5, callW - 2, callStyle);

    c.artTierPill(hero.tier, ax + aw - 5, ay + ah - 5, false);

    // Text hierarchy below art
    const tx = cx + 8;
    const tw = cardW - 16;
    const kicker = `${regKey} • ${hero.beat.toUpperCase()}`;
    c.fit(kicker, tx, y + 151, tw, 11, {
      maxSize: 9.2,
      minSize: 8.2,
      maxLines: 1,
      color: regCol,
      weight: 1.85,
      tracking: 0.04,
      vCenter: true,
    });

    c.fit(hero.headline, tx, y + 163.5, tw, 41.5, {
      maxSize: 14.8,
      minSize: 12.6,
      maxLines: 2,
      lineHeight: 1.26,
      color: PALETTE.ink,
      weight: 1.92,
    });

    c.fit(hero.deck, tx, y + 207.5, tw, 38.5, {
      maxSize: 9.5,
      minSize: 8.2,
      maxLines: 3,
      lineHeight: 1.24,
      color: PALETTE.inkMid,
      weight: 1.05,
    });

    c.fit(hero.credit, tx, y + 249.5, tw, 11.5, {
      maxSize: 8.2,
      minSize: 7.0,
      maxLines: 1,
      color: PALETTE.inkMuted,
      weight: 1.05,
      vCenter: true,
    });
  }

  // Right Dark Navy "THE DAY IN NUMBERS" Column (x=806..1010, w=204, y=182..446)
  const numX = 806;
  const numW = 204;
  s.rect(numX, y, numW, h, PALETTE.navy);
  s.rect(numX, y, numW, 3, PALETTE.gold);
  s.frame(numX, y, numW, h, 1, parseHex('#1E3A5F'));

  c.checked('THE DAY IN NUMBERS', numX + 10, y + 8, numW - 20, {
    size: 10.2,
    color: PALETTE.goldBright,
    weight: 1.9,
    tracking: 0.05,
  });
  s.rect(numX + 10, y + 23.5, numW - 20, 1, PALETTE.gold, 0.65);

  const sepCol = parseHex('#1E3A5F');
  const capCol = parseHex('#E2E8F0');
  const metrics = c.edition.metrics;
  for (let i = 0; i < metrics.length; i++) {
    const metric = metrics[i];
    const rowY = y + 28 + i * 39.2;
    c.fit(metric.numeral, numX + 10, rowY + 0.5, numW - 20, 20.5, {
      maxSize: 18.4,
      minSize: 16.0,
      maxLines: 1,
      color: metric.accent,
      weight: 2.02,
      tracking: 0.02,
    });
    c.fit(metric.caption, numX + 10, rowY + 23.8, numW - 20, 11.5, {
      maxSize: 8.6,
      minSize: 7.6,
      maxLines: 1,
      color: capCol,
      weight: 1.15,
      vCenter: true,
    });
    if (i < metrics.length - 1) {
      s.rect(numX + 10, rowY + 37.2, numW - 20, 1, sepCol);
    }
  }
}

// ----------------------------------------------------------------------------
// Section 3 (y=451..704): 2x5 Grid of 10 Panoramic Illustrated Scene Cards
// ----------------------------------------------------------------------------
function composeSmallScenesSection(c: SheetComposer): void {
  const s = c.surface;
  const baseY = REV4_LAYOUT.scenes.y;
  const cardW = 192;
  const cardH = 123;
  const gapX = 9;
  const gapY = 7;
  const scenes = c.edition.scenes;

  for (let i = 0; i < scenes.length; i++) {
    const story = scenes[i];
    const col = i % 5;
    const row = Math.floor(i / 5);
    const cx = REV4_LAYOUT.x0 + col * (cardW + gapX);
    const cy = baseY + row * (cardH + gapY);
    const regKey = story.region;
    const regCol = REGION_REGISTRY[regKey].color;

    c.cardBox(cx, cy, cardW, cardH, regCol, 2.5);

    // Panoramic illustration panel (188 x 52)
    const ax = cx + 2;
    const ay = cy + 2.5;
    const aw = 188;
    const ah = 52;
    drawSmallScene(s, story.artwork, ax, ay, aw, ah, regCol, (r) => c.noteClip(r));
    s.frame(ax, ay, aw, ah, 0.8, PALETTE.ruleDark);

    // Overlays: compact locationBadge top-left, compact artTierPill bottom-right
    c.locationBadge(story.storyNumber, story.location, ax + 3, ay + 3, true);
    c.artTierPill(story.tier, ax + aw - 3, ay + ah - 3, true);

    const tx = cx + 6;
    const tw = cardW - 12;
    const kicker = `${regKey} • ${story.beat.toUpperCase()}`;
    c.fit(kicker, tx, cy + 56.2, tw, 8.6, {
      maxSize: 7.4,
      minSize: 6.6,
      maxLines: 1,
      color: regCol,
      weight: 1.8,
      tracking: 0.035,
      vCenter: true,
    });

    c.fit(story.headline, tx, cy + 65.8, tw, 24.0, {
      maxSize: 9.4,
      minSize: 8.2,
      maxLines: 2,
      lineHeight: 1.24,
      color: PALETTE.ink,
      weight: 1.82,
    });

    c.fit(story.summary, tx, cy + 91.8, tw, 18.8, {
      maxSize: 7.6,
      minSize: 6.6,
      maxLines: 2,
      lineHeight: 1.22,
      color: PALETTE.inkMid,
      weight: 1.05,
    });

    c.fit(story.credit, tx, cy + 112.4, tw, 8.8, {
      maxSize: 7.0,
      minSize: 6.2,
      maxLines: 1,
      color: PALETTE.inkMuted,
      weight: 1.0,
      vCenter: true,
    });
  }
}

// ----------------------------------------------------------------------------
// Section 4 (y=710..906): Left 2-Col ALSO ON (20 Stories) + Right World Map (13 Pins)
// ----------------------------------------------------------------------------
function composeLowerAlsoOnAndMapSection(c: SheetComposer): void {
  const s = c.surface;
  const { y, h } = REV4_LAYOUT.lower;

  // LEFT PANEL: ALSO ON FRIDAY 27 NOVEMBER (x=14..702, w=688)
  const leftX = REV4_LAYOUT.x0;
  const leftW = 688;
  const alsoOn = c.edition.alsoOn;
  c.cardBox(leftX, y, leftW, h, PALETTE.navy, 2.5);
  s.rect(leftX + 1, y + 2.5, leftW - 2, 18, PALETTE.paperAlt);
  s.line(leftX + 1, y + 20.5, leftX + leftW - 1, y + 20.5, 0.8, PALETTE.rule);

  c.checked(`ALSO ON FRIDAY 27 NOVEMBER — ${alsoOn.length} MORE STORIES`, leftX + 6, y + 6.5, 380, {
    size: 9.4,
    color: PALETTE.navy,
    weight: 1.9,
    tracking: 0.03,
  });
  c.checked(
    `ITEMS 14-${c.audit.storyCount} BY REGION • [EST]=FORECAST • [CLAIM]=DISPUTED`,
    leftX + leftW - 6,
    y + 7.2,
    310,
    {
      size: 7.6,
      color: PALETTE.inkMuted,
      weight: 1.2,
      align: 'right',
    },
  );

  // Two balanced columns (12 rows/col for 24 stories, >= 8.5px crisp typography)
  const rowStartY = y + 22;
  const rowsPerCol = Math.ceil(alsoOn.length / 2);
  const rowH = Math.floor((172 / rowsPerCol) * 10) / 10;
  const colW = 333;
  const leftColX = leftX + 6; // 20
  const rightColX = 363;
  s.rect(357.5, rowStartY, 1, rowH * rowsPerCol, PALETTE.rule);

  for (let i = 0; i < alsoOn.length; i++) {
    const item = alsoOn[i];
    const colIdx = i < rowsPerCol ? 0 : 1;
    const rowIdx = i % rowsPerCol;
    const colX = colIdx === 0 ? leftColX : rightColX;
    const ry = rowStartY + rowIdx * rowH;

    if (rowIdx % 2 === 1) {
      s.rect(colX - 3, ry, colW + 4, rowH, PALETTE.paper);
    }

    const regDesc = REGION_REGISTRY[item.region];

    // Story number 14..37
    c.checked(String(item.storyNumber), colX, ry + (rowH - 8.2) * 0.5, 18, {
      size: 8.2,
      color: regDesc.color,
      weight: 1.85,
    });

    // Mini colored region chip (w=29, h=10.4, r=2)
    const chipX = colX + 19;
    const chipH = 10.4;
    const chipY = ry + (rowH - chipH) * 0.5;
    s.roundRect(chipX, chipY, 29, chipH, 2, regDesc.color);
    c.checked(regDesc.chip, chipX + 14.5, chipY + (chipH - 6.4) * 0.5, 27, {
      size: 6.4,
      color: PALETTE.white,
      weight: 1.75,
      scaleX: 0.9,
      align: 'center',
    });

    // Single-line headline (>= 8.5px target, 0 clipping)
    c.fit(item.line, colX + 51, ry + 0.3, 280, rowH - 0.6, {
      maxSize: 8.6,
      minSize: 7.8,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.15,
      vCenter: true,
    });
  }

  // RIGHT PANEL: WHERE IT HAPPENED World Map (x=710..1010, w=300)
  const mapCardX = 710;
  const mapCardW = 300;
  c.cardBox(mapCardX, y, mapCardW, h, PALETTE.navy, 2.5);
  s.rect(mapCardX + 1, y + 2.5, mapCardW - 2, 18, PALETTE.paperAlt);
  s.line(mapCardX + 1, y + 20.5, mapCardX + mapCardW - 1, y + 20.5, 0.8, PALETTE.rule);

  c.checked('WHERE IT HAPPENED', mapCardX + 6, y + 6.5, 175, {
    size: 9.4,
    color: PALETTE.navy,
    weight: 1.9,
    tracking: 0.03,
  });
  c.checked('pins = stories 1-13', mapCardX + mapCardW - 6, y + 7.2, 115, {
    size: 7.8,
    color: PALETTE.inkMuted,
    weight: 1.15,
    align: 'right',
  });

  // Equirectangular map canvas (292 x 152)
  const mx = 714;
  const my = 732;
  const mw = 292;
  const mh = 152;
  s.rect(mx, my, mw, mh, PALETTE.mapSea);
  s.clipRegion(mx, my, mw, mh, () => {
    // Graticule hairlines
    for (const lat of [-30, 0, 30, 60]) {
      const p0 = mapEquirect(-180, lat, mx, my, mw, mh);
      const p1 = mapEquirect(180, lat, mx, my, mw, mh);
      s.line(p0[0], p0[1], p1[0], p1[1], 0.7, PALETTE.white, 0.52);
    }
    for (const lon of [-120, -60, 0, 60, 120]) {
      const p0 = mapEquirect(lon, 90, mx, my, mw, mh);
      const p1 = mapEquirect(lon, -90, mx, my, mw, mh);
      s.line(p0[0], p0[1], p1[0], p1[1], 0.7, PALETTE.white, 0.52);
    }

    // 14 World landmasses
    for (const poly of WORLD_LANDMASSES) {
      const pts: Vec2[] = poly.map(([lon, lat]) => mapEquirect(lon, lat, mx, my, mw, mh));
      s.polygon(pts, PALETTE.mapLand);
      s.polyline(pts, 0.8, PALETTE.mapLandStroke, 1, true);
    }

    // 13 Numbered Pins derived directly from heroes + scenes
    const pinned: readonly { storyNumber: number; region: RegionPillKey; pin: readonly [number, number] }[] = [
      ...c.edition.heroes,
      ...c.edition.scenes,
    ];
    for (let i = 0; i < pinned.length; i++) {
      const p = pinned[i];
      const [px, py] = mapEquirect(p.pin[0], p.pin[1], mx, my, mw, mh);
      const regCol = REGION_REGISTRY[p.region].color;
      const num = p.storyNumber;
      s.circle(px, py, 6.4, PALETTE.white);
      s.circle(px, py, 5.4, regCol);
      const numFont = num >= 10 ? 6.2 : 6.8;
      c.checked(String(num), px, py - numFont * 0.5, 11, {
        size: numFont,
        color: PALETTE.white,
        weight: 1.9,
        scaleX: num >= 10 ? 0.86 : 0.96,
        tracking: 0.01,
        align: 'center',
      });
    }
  });
  s.frame(mx, my, mw, mh, 0.9, PALETTE.ruleDark);

  // Bottom map legend
  c.fit('1-3 = Hero leads • 4-13 = Illustrated scenes • Color = region', mapCardX + 4, 887, mapCardW - 8, 16, {
    maxSize: 7.6,
    minSize: 6.8,
    maxLines: 1,
    color: PALETTE.inkMuted,
    weight: 1.1,
    align: 'center',
    vCenter: true,
  });
}

// ----------------------------------------------------------------------------
// Section 5 (y=912..970): Full-Width Crimson DATE CHECK Box (10 Named Exclusions)
// ----------------------------------------------------------------------------
function composeDateCheckSection(c: SheetComposer): void {
  const s = c.surface;
  const { x0, w } = REV4_LAYOUT;
  const { y, h } = REV4_LAYOUT.dateCheck;

  s.rect(x0, y, w, h, PALETTE.dateBg);
  s.frame(x0, y, w, h, 2, PALETTE.crimson);
  s.rect(x0, y, 5, h, PALETTE.crimson);

  // Row 1 (y=917..933): Crimson DATE CHECK badge + UTC guarantee + right-aligned "Left out" header
  s.roundRect(24, y + 5, 92, 16, 3, PALETTE.crimson);
  c.checked('DATE CHECK', 24 + 46, y + 5 + (16 - 8.8) * 0.5, 86, {
    size: 8.8,
    color: PALETTE.white,
    weight: 1.9,
    tracking: 0.04,
    align: 'center',
  });

  c.fit(
    'Every story on this page happened or was first reported on Friday 27 November 2026 (UTC).',
    124,
    y + 5.5,
    635,
    15,
    {
      maxSize: 9.2,
      minSize: 8.2,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.75,
      vCenter: true,
    },
  );
  c.checked('Left out (happened on an earlier day):', x0 + w - 12, y + 8.6, 250, {
    size: 8.4,
    color: PALETTE.crimson,
    weight: 1.75,
    tracking: 0.02,
    align: 'right',
  });

  // Subtle horizontal divider between Row 1 and exclusions
  s.line(24, y + 23.5, x0 + w - 12, y + 23.5, 0.7, PALETTE.crimson, 0.25);

  // Two-tone exclusion row renderer (ink event name + bold crimson date + crimson bullet)
  const rowMaxW = w - 30; // 966px across x=24..990
  const drawExclusionRow = (items: readonly DerivedExclusion[], yRow: number): void => {
    let fontSize = 8.4;
    const measureRow = (sz: number): number => {
      const evSt: TextStyle = { size: sz, color: PALETTE.ink, weight: 1.25, tracking: 0.025 };
      const dtSt: TextStyle = { size: sz, color: PALETTE.crimson, weight: 1.85, tracking: 0.025 };
      const spSt: TextStyle = { size: sz, color: PALETTE.crimson, weight: 1.8, tracking: 0.025 };
      const spaceW = measureString(' ', evSt);
      const sepW = measureString(' • ', spSt);
      let total = 0;
      for (let i = 0; i < items.length; i++) {
        if (i > 0) total += sepW;
        total += measureString(items[i].event, evSt) + spaceW + measureString(`(${items[i].priorDate})`, dtSt);
      }
      return total;
    };
    while (fontSize > 7.2 && measureRow(fontSize) > rowMaxW) {
      fontSize = Math.round((fontSize - 0.2) * 10) / 10;
    }
    const evStyle: TextStyle = { size: fontSize, color: PALETTE.ink, weight: 1.25, tracking: 0.025 };
    const dtStyle: TextStyle = { size: fontSize, color: PALETTE.crimson, weight: 1.85, tracking: 0.025 };
    const sepStyle: TextStyle = { size: fontSize, color: PALETTE.crimson, weight: 1.8, tracking: 0.025 };
    const spaceW = measureString(' ', evStyle);
    let curX = 24;
    for (let i = 0; i < items.length; i++) {
      if (i > 0) {
        const sepW = measureString(' • ', sepStyle);
        c.checked(' • ', curX, yRow, sepW + 2, sepStyle);
        curX += sepW;
      }
      const evW = measureString(items[i].event, evStyle);
      c.checked(items[i].event, curX, yRow, evW + 2, evStyle);
      curX += evW + spaceW;
      const dtLabel = `(${items[i].priorDate})`;
      const dtW = measureString(dtLabel, dtStyle);
      c.checked(dtLabel, curX, yRow, dtW + 2, dtStyle);
      curX += dtW;
    }
  };

  const exclusions = c.edition.exclusions;
  drawExclusionRow(exclusions.slice(0, 5), y + 27.5);
  drawExclusionRow(exclusions.slice(5, 10), y + 42.5);
}

// ----------------------------------------------------------------------------
// Section 6 (y=975..1019): Editorial Footer (Legend, Sources, Programmatic Totals)
// ----------------------------------------------------------------------------
function composeFooterSection(c: SheetComposer): void {
  const s = c.surface;
  const { x0, w } = REV4_LAYOUT;
  const { y } = REV4_LAYOUT.footer;
  const a = c.audit;

  s.rect(x0, y, w, 1.5, PALETTE.navy);

  c.fit(
    'HOW SURE: OFFICIAL = official release/close • REPORTED = wire-reported • CLAIM = unverified/disputed • [EST] = projection • * = approx. UTC',
    x0,
    y + 4,
    w,
    12,
    {
      maxSize: 8.4,
      minSize: 7.4,
      maxLines: 1,
      color: PALETTE.inkMid,
      weight: 1.25,
      align: 'center',
      vCenter: true,
    },
  );

  c.fit(
    'Sources: AP, Reuters, BBC, Bloomberg, Electoral Commission, NYSE, Japan MIC, AFL, KRX, Science Advances, UN FAO/WFP, Formula 1. Drawn illustrations, not photos.',
    x0,
    y + 17,
    w,
    12,
    {
      maxSize: 8.1,
      minSize: 7.2,
      maxLines: 1,
      color: PALETTE.inkMuted,
      weight: 1.05,
      align: 'center',
      vCenter: true,
    },
  );

  const summary =
    `FRIDAY, 27 NOVEMBER 2026 • ${a.storyCount} STORIES • ${a.activeRegions} REGIONS • ` +
    `${a.sceneCount} SCENES • ${a.alsoOnCount} ALSO ON • OFFICIAL ${a.tierTally.OFFICIAL} • ` +
    `REPORTED ${a.tierTally.REPORTED} • FORECAST ${a.tierTally.FORECAST} • CLAIM ${a.tierTally.CLAIM}`;
  c.fit(summary, x0, y + 30.5, w, 12, {
    maxSize: 8.1,
    minSize: 7.2,
    maxLines: 1,
    color: PALETTE.inkMuted,
    weight: 1.15,
    align: 'center',
    vCenter: true,
  });
}

// ============================================================================
// PART 9: Deterministic Entrypoint & Programmatic Stdout Audit
// ============================================================================

function buildFrontPage(): { surface: RasterSurface; audit: EditionAudit; clipped: number } {
  const edition = assembleEdition(STORIES, DATE_GATE_EXCLUSIONS);
  const surface = new RasterSurface(CANVAS_W, CANVAS_H, PALETTE.paper);
  const composer = new SheetComposer(surface, edition);

  composeHeaderSection(composer);
  composeHeroAndNumbersSection(composer);
  composeSmallScenesSection(composer);
  composeLowerAlsoOnAndMapSection(composer);
  composeDateCheckSection(composer);
  composeFooterSection(composer);

  return { surface, audit: edition.audit, clipped: composer.clipCount };
}

async function runCli(): Promise<void> {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'entry.png');

  const { surface, audit, clipped } = buildFrontPage();
  const pngBytes = await encodePng24(surface.width, surface.height, surface.buffer);
  fs.writeFileSync(outPath, pngBytes);

  const regionLine = REGION_SEQUENCE.map((r) => `${r}=${audit.regionTally[r]}`).join(', ');
  const beatLine = BEAT_SEQUENCE.map((b) => `${b}=${audit.beatTally[b]}`).join(', ');
  const auditLine =
    `sections=6, stories=${audit.storyCount}, regions=${audit.activeRegions}, ` +
    `subzones=${audit.activeZones}, scenes=${audit.sceneCount}, beats=${audit.activeBeats}, ` +
    `also_on=${audit.alsoOnCount}, official=${audit.tierTally.OFFICIAL}, ` +
    `reported=${audit.tierTally.REPORTED}, forecast=${audit.tierTally.FORECAST}, ` +
    `claim=${audit.tierTally.CLAIM}, estimates_labelled=${audit.labelledEstimates}, clipped=${clipped}`;

  process.stdout.write(
    `Rendered ${outPath}: ${surface.width}x${surface.height} PNG, ${pngBytes.length} bytes\n` +
      `${auditLine}\n` +
      `Regions: ${regionLine}\n` +
      `Beats: ${beatLine}\n`,
  );
}

void runCli();
