/**
 * WORLD NEWS IN ONE DAY — Friday, 27 November 2026 (Revision 3 / v5 — 7-band broadsheet, 40 stories: 3 hero + 14 scene + 12 brief + 11 also-on)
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
  paper: parseHex('#F6F3EC'),
  paperAlt: parseHex('#EFECE4'),
  card: parseHex('#FFFFFF'),
  rule: parseHex('#D2CFC6'),
  ruleDark: parseHex('#94A3B8'),
  ink: parseHex('#111827'),
  inkMid: parseHex('#334155'),
  inkMuted: parseHex('#526071'),
  navy: parseHex('#0F2942'),
  navyLight: parseHex('#1E3A5F'),
  gold: parseHex('#F5D06B'),
  goldMuted: parseHex('#D4A73B'),
  crimson: parseHex('#B91C1C'),
  crimsonBg: parseHex('#FEF2F2'),
  amber: parseHex('#B45309'),
  amberBg: parseHex('#FFFBEB'),
  dateTint: parseHex('#EAF2F6'),
  mapSea: parseHex('#DCE7F0'),
  mapLand: parseHex('#C6C0B2'),
  mapLandStroke: parseHex('#9E9788'),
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

function encodePng24(width: number, height: number, rgb: Uint8Array): Uint8Array {
  const stride = width * 3;
  const raw = new Uint8Array(height * (stride + 1));
  const scratch: Uint8Array[] = [
    new Uint8Array(stride),
    new Uint8Array(stride),
    new Uint8Array(stride),
    new Uint8Array(stride),
    new Uint8Array(stride),
  ];

  for (let y = 0; y < height; y++) {
    const rowBase = y * stride;
    const prevBase = (y - 1) * stride;
    let chosenFilter = 0;
    let lowestCost = 0x7fffffff;

    for (let mode = 0; mode < 5; mode++) {
      const lineBuf = scratch[mode];
      let cost = 0;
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
        cost += residual < 128 ? residual : 256 - residual;
      }
      if (cost < lowestCost) {
        lowestCost = cost;
        chosenFilter = mode;
      }
    }

    const dstPos = y * (stride + 1);
    raw[dstPos] = chosenFilter;
    raw.set(scratch[chosenFilter], dstPos + 1);
  }

  // Build unfiltered scanlines (filter 0 = None) and compare lossless deflate-9
  // size against the adaptive filtered buffer; pick the smaller RGB8 stream.
  const rawNone = new Uint8Array(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const dstPos = y * (stride + 1);
    rawNone[dstPos] = 0;
    rawNone.set(rgb.subarray(y * stride, (y + 1) * stride), dstPos + 1);
  }

  const ihdr = new Uint8Array(13);
  putUint32BE(ihdr, 0, width);
  putUint32BE(ihdr, 4, height);
  ihdr[8] = 8; // 8 bits per channel
  ihdr[9] = 2; // RGB truecolor
  ihdr[10] = 0; // zlib compression
  ihdr[11] = 0; // adaptive filter
  ihdr[12] = 0; // no interlace

  const compAdaptive = zlib.deflateSync(raw, { level: 9 });
  const compNone = zlib.deflateSync(rawNone, { level: 9 });
  const compressed = compNone.length < compAdaptive.length ? compNone : compAdaptive;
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

// ============================================================================
// PART 4: Friday 27 November 2026 Editorial Desk Catalog (40 Stories / 12 Zones / 10 Beats)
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

type BeatKey =
  | 'Conflict'
  | 'Diplomacy'
  | 'Politics'
  | 'Economy'
  | 'Trade'
  | 'Climate'
  | 'Health'
  | 'Tech'
  | 'Disaster'
  | 'Culture';

type EpistemicTier = 'OFFICIAL' | 'CONFIRMED' | 'REPORTED' | 'FORECAST' | 'CLAIM';

interface ZoneDescriptor {
  readonly code: GeographicZone;
  readonly color: RgbColor;
  readonly lon: number;
  readonly lat: number;
}

interface BeatDescriptor {
  readonly key: BeatKey;
  readonly label: string;
  readonly color: RgbColor;
}

interface KeyMetricCard {
  readonly numeral: string;
  readonly heading: string;
  readonly caption: string;
  readonly accentHex: string;
}

interface StoryClassification {
  readonly zone: GeographicZone;
  readonly beat: BeatKey;
  readonly tier: EpistemicTier;
}

interface LeadStorySpec extends StoryClassification {
  readonly id: string;
  readonly artwork: 'hero_black_friday' | 'hero_st_petersburg' | 'hero_un_hunger';
  readonly headline: string;
  readonly deck: string;
  readonly credit: string;
}

interface IllustratedReportSpec extends StoryClassification {
  readonly id: string;
  readonly artwork: SmallSceneKind;
  readonly headline: string;
  readonly summary: string;
  readonly credit: string;
}

interface WireDeskItem extends StoryClassification {
  readonly id: string;
  readonly headline: string;
  readonly summary: string;
  readonly credit: string;
}

interface DigestLineSpec extends StoryClassification {
  readonly id: string;
  readonly line: string;
  readonly credit: string;
}

interface ChronologyStop {
  readonly utc: string;
  readonly caption: string;
  readonly zone: GeographicZone;
}

interface DeskDataCard {
  readonly heading: string;
  readonly rowA: string;
  readonly rowB: string;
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

const ZONE_REGISTRY: Record<GeographicZone, ZoneDescriptor> = {
  'N. AMER': { code: 'N. AMER', color: parseHex('#1D4ED8'), lon: -98.6, lat: 43.4 },
  'W. EUR': { code: 'W. EUR', color: parseHex('#0F766E'), lon: -4.0, lat: 52.3 },
  'E. EUR': { code: 'E. EUR', color: parseHex('#4338CA'), lon: 32.3, lat: 59.2 },
  'M. EAST': { code: 'M. EAST', color: parseHex('#B91C1C'), lon: 47.0, lat: 27.3 },
  'E. ASIA': { code: 'E. ASIA', color: parseHex('#9333EA'), lon: 121.2, lat: 37.1 },
  'SE ASIA': { code: 'SE ASIA', color: parseHex('#047857'), lon: 107.0, lat: 7.2 },
  'S. ASIA': { code: 'S. ASIA', color: parseHex('#C2410C'), lon: 78.9, lat: 23.9 },
  'S.S. AFR': { code: 'S.S. AFR', color: parseHex('#B45309'), lon: 23.1, lat: -8.1 },
  'N. AFR': { code: 'N. AFR', color: parseHex('#A16207'), lon: 11.8, lat: 25.7 },
  LATAM: { code: 'LATAM', color: parseHex('#0E7490'), lon: -69.0, lat: -12.7 },
  OCEANIA: { code: 'OCEANIA', color: parseHex('#0369A1'), lon: 150.9, lat: -29.9 },
  GLOBAL: { code: 'GLOBAL', color: parseHex('#374151'), lon: -33.4, lat: -26.6 },
};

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
];

const BEAT_REGISTRY: Record<BeatKey, BeatDescriptor> = {
  Politics: { key: 'Politics', label: 'Politics', color: parseHex('#1D4ED8') },
  Economy: { key: 'Economy', label: 'Economy', color: parseHex('#047857') },
  Tech: { key: 'Tech', label: 'Tech/Cyber', color: parseHex('#6D28D9') },
  Diplomacy: { key: 'Diplomacy', label: 'Diplomacy', color: parseHex('#4338CA') },
  Conflict: { key: 'Conflict', label: 'Conflict', color: parseHex('#B91C1C') },
  Trade: { key: 'Trade', label: 'Trade/Lab.', color: parseHex('#0F766E') },
  Climate: { key: 'Climate', label: 'Climate', color: parseHex('#15803D') },
  Health: { key: 'Health', label: 'Health', color: parseHex('#BE123C') },
  Culture: { key: 'Culture', label: 'Cult./Sport', color: parseHex('#0369A1') },
  Disaster: { key: 'Disaster', label: 'Disaster', color: parseHex('#C2410C') },
};

// Band 2: Six key Friday 27 Nov figures ([EST] explicit on pre-day forecasts).
const HEADLINE_METRICS: readonly KeyMetricCard[] = [
  { numeral: '126M', heading: 'SHOPPERS [EST]', caption: 'NRF Fri forecast (US)', accentHex: '#1D4ED8' },
  { numeral: '$12.9B', heading: 'ONLINE [EST]', caption: 'Adobe +9.2% [EST]', accentHex: '#047857' },
  { numeral: '45', heading: 'DRONES DOWN', caption: 'Leningrad; Pulkovo halt', accentHex: '#B91C1C' },
  { numeral: '+4.3%', heading: 'KOSPI SURGE', caption: 'Nikkei +2.1% (58,711)', accentHex: '#9333EA' },
  { numeral: '65/130', heading: 'NZ FINAL VOTE', caption: '1 seat short (NZ EC)', accentHex: '#0369A1' },
  { numeral: '16', heading: 'HUNGER ZONES', caption: 'UN FAO/WFP Fri alert', accentHex: '#C2410C' },
];

// Band 3: Three lead triptych stories (H1-H3).
const LEAD_TRIPTYCH: readonly LeadStorySpec[] = [
  {
    id: 'H1',
    zone: 'N. AMER',
    beat: 'Economy',
    tier: 'FORECAST',
    artwork: 'hero_black_friday',
    headline: 'BLACK FRIDAY: 126M EXPECTED [EST]',
    deck: 'Pre-day forecasts: NRF projects 126M [EST]; Adobe $12.9B online (+9.2%) [EST].',
    credit: 'NRF, Adobe pre-day forecasts (Fri 27 Nov)',
  },
  {
    id: 'H2',
    zone: 'E. EUR',
    beat: 'Conflict',
    tier: 'CONFIRMED',
    artwork: 'hero_st_petersburg',
    headline: '45 DRONES DOWN OVER LENINGRAD',
    deck: '45 intercepted near St. Petersburg; Pulkovo halted; Tula plant fire reported.',
    credit: 'Meduza, RBC-UA, Kyiv Post (27 Nov)',
  },
  {
    id: 'H3',
    zone: 'GLOBAL',
    beat: 'Health',
    tier: 'OFFICIAL',
    artwork: 'hero_un_hunger',
    headline: 'UN: 16 HUNGER HOTSPOTS WORSEN',
    deck: 'FAO/WFP Fri alert: Sudan, Yemen, Nigeria worst hit as aid drops.',
    credit: 'UN FAO/WFP, Reuters (27 Nov)',
  },
];

// Band 4: Fourteen illustrated reports spanning all 12 zones and 10 beats (G1-G14).
const SCENE_REPORTS: readonly IllustratedReportSpec[] = [
  {
    id: 'G1',
    zone: 'N. AMER',
    beat: 'Tech',
    tier: 'REPORTED',
    artwork: 'cloud_breach',
    headline: "Hackers breach US Air Force 'Cloud One'",
    summary: 'Reuters: control plane hit; migrations paused',
    credit: 'Reuters Exclusive (27 Nov)',
  },
  {
    id: 'G2',
    zone: 'W. EUR',
    beat: 'Trade',
    tier: 'CONFIRMED',
    artwork: 'amazon_strike',
    headline: 'Amazon strikes hit 11 German sites, 20+ nations',
    summary: 'ver.di Black Friday walkouts press pay pact',
    credit: 'UNI Global, ver.di, AA (27 Nov)',
  },
  {
    id: 'G3',
    zone: 'W. EUR',
    beat: 'Climate',
    tier: 'OFFICIAL',
    artwork: 'schiphol_turtles',
    headline: 'Dutch seize 26 rare turtles at Schiphol',
    summary: 'NVWA Fri: Vallarta mud turtles ex-Mexico',
    credit: 'Reuters, NVWA (27 Nov)',
  },
  {
    id: 'G4',
    zone: 'E. EUR',
    beat: 'Conflict',
    tier: 'CONFIRMED',
    artwork: 'baltic_drones',
    headline: 'NATO scrambles jets; Latvia fires anti-drone',
    summary: 'Estonia 6-county UAV alert; AWACS patrol',
    credit: 'AA, ERR (27 Nov)',
  },
  {
    id: 'G5',
    zone: 'M. EAST',
    beat: 'Conflict',
    tier: 'CLAIM',
    artwork: 'gulf_missiles',
    headline: 'Coalition downs Houthi drone; Houthis cite 11 dead',
    summary: 'Al-Turba Yemen strike disputed; Riyadh threat',
    credit: 'AP, Coalition, ToI (27 Nov)',
  },
  {
    id: 'G6',
    zone: 'M. EAST',
    beat: 'Culture',
    tier: 'OFFICIAL',
    artwork: 'f1_qatar',
    headline: 'F1 Qatar GP opens; Antonelli tops FP1',
    summary: 'Fri practice at Lusail; penultimate round',
    credit: 'Formula1.com, The Race (27 Nov)',
  },
  {
    id: 'G7',
    zone: 'E. ASIA',
    beat: 'Economy',
    tier: 'OFFICIAL',
    artwork: 'asia_rally',
    headline: "Kospi +4.3%, Nikkei +2.1% in 'Green Friday'",
    summary: 'Nikkei 58,711; Shanghai +3.7% on Beijing aid',
    credit: 'AP, Bloomberg (27 Nov)',
  },
  {
    id: 'G8',
    zone: 'E. ASIA',
    beat: 'Tech',
    tier: 'REPORTED',
    artwork: 'nvidia_chips',
    headline: 'Restricted Nvidia Blackwell racks found in Shanghai',
    summary: 'Bloomberg Fri: GB300 servers traced via loans',
    credit: 'Bloomberg (27 Nov)',
  },
  {
    id: 'G9',
    zone: 'SE ASIA',
    beat: 'Trade',
    tier: 'CONFIRMED',
    artwork: 'hanoi_trade',
    headline: 'ASEAN, CPTPP & EU wrap Hanoi tariff talks',
    summary: 'Trade blocs close Fri talks after US tariff threat',
    credit: 'VietnamPlus, Reuters (27 Nov)',
  },
  {
    id: 'G10',
    zone: 'S. ASIA',
    beat: 'Politics',
    tier: 'CONFIRMED',
    artwork: 'bangladesh_hasina',
    headline: 'Bangladesh warns Hasina faces arrest Dec 16',
    summary: 'Dhaka rejects return bid; protests spark clashes',
    credit: 'Al Jazeera, Guardian (27 Nov)',
  },
  {
    id: 'G11',
    zone: 'S.S. AFR',
    beat: 'Health',
    tier: 'OFFICIAL',
    artwork: 'drc_ebola',
    headline: 'DR Congo Ebola outbreak tops 12,021 cases',
    summary: '5,904 dead in Bundibugyo surge; conflict slows aid',
    credit: 'CBC, NPR, AA (27 Nov)',
  },
  {
    id: 'G12',
    zone: 'N. AFR',
    beat: 'Health',
    tier: 'OFFICIAL',
    artwork: 'sudan_famine',
    headline: 'UN: Sudan famine rising; half shelters shut',
    summary: 'Aid cuts hit 14 crisis states amid civil war',
    credit: 'UN, Al-Monitor (27 Nov)',
  },
  {
    id: 'G13',
    zone: 'LATAM',
    beat: 'Diplomacy',
    tier: 'REPORTED',
    artwork: 'opec_pressure',
    headline: 'Reuters: US pressed Venezuela, Iraq to quit OPEC',
    summary: 'Blocked Caracas 2.8M-euro dues; Saudi stepped in',
    credit: 'Reuters Exclusive (27 Nov)',
  },
  {
    id: 'G14',
    zone: 'OCEANIA',
    beat: 'Disaster',
    tier: 'OFFICIAL',
    artwork: 'heatwave',
    headline: 'BoM warns of extreme heatwave risk in W. Australia',
    summary: 'Severe summer heat alerts for WA, Perth (El Nino)',
    credit: 'BoM Australia (27 Nov)',
  },
];

// Band 5R-B: Twelve featured wire brief cards (6 rows x 2 cols, 302x37px).
const DESK_BRIEFS: readonly WireDeskItem[] = [
  {
    id: 'G19',
    zone: 'W. EUR',
    beat: 'Economy',
    tier: 'OFFICIAL',
    headline: 'France Q3 GDP cut to -0.2%; recession confirmed',
    summary: 'INSEE Fri revision downgrades flash -0.1%',
    credit: 'INSEE, Guardian (27 Nov)',
  },
  {
    id: 'G22',
    zone: 'E. EUR',
    beat: 'Diplomacy',
    tier: 'CONFIRMED',
    headline: "Zelenskyy slams Trump calling Putin 'friend'",
    summary: 'BBC Kyiv interview warns of missile delays',
    credit: 'BBC, AP (27 Nov)',
  },
  {
    id: 'G24',
    zone: 'M. EAST',
    beat: 'Conflict',
    tier: 'REPORTED',
    headline: 'Israeli strike hits Gaza City Rimal building',
    summary: 'Fri blast wounds civilians; Hamas disputes claim',
    credit: 'AA, MEE (27 Nov)',
  },
  {
    id: 'G25',
    zone: 'E. ASIA',
    beat: 'Diplomacy',
    tier: 'CONFIRMED',
    headline: 'North Korea shuts Swiss office, expels envoy',
    summary: 'AP Fri: Pyongyang gives Astier 48h over sanctions',
    credit: 'AP, WaPo (27 Nov)',
  },
  {
    id: 'G27',
    zone: 'SE ASIA',
    beat: 'Climate',
    tier: 'OFFICIAL',
    headline: 'Thailand pins Myanmar mines for river poison',
    summary: 'Arsenic over limits in Kok, Sai border rivers',
    credit: 'Reuters, The Hindu (27 Nov)',
  },
  {
    id: 'G28',
    zone: 'S. ASIA',
    beat: 'Economy',
    tier: 'REPORTED',
    headline: 'PhonePe restarts $12B-$15B [EST] IPO bid',
    summary: 'Reuters: Walmart-backed fintech eyes early-2027',
    credit: 'Reuters, Fin. Express (27 Nov)',
  },
  {
    id: 'G31',
    zone: 'S.S. AFR',
    beat: 'Trade',
    tier: 'OFFICIAL',
    headline: 'Coca-Cola HBC seals Africa bottler takeover',
    summary: 'Closes controlling stake in Coca-Cola Bev. Africa',
    credit: 'BusinessWire, Reuters (27 Nov)',
  },
  {
    id: 'G32',
    zone: 'N. AFR',
    beat: 'Diplomacy',
    tier: 'OFFICIAL',
    headline: 'AU backs Ethiopia Sudan talks; Khartoum balks',
    summary: 'AU chief welcomes bid; army rejects neutrality',
    credit: 'Sudan Tribune, AU (27 Nov)',
  },
  {
    id: 'G33',
    zone: 'LATAM',
    beat: 'Politics',
    tier: 'CLAIM',
    headline: 'Costa Rica bars UN envoy Francesca Albanese',
    summary: 'Cites security alert; court stays deportation Fri',
    credit: 'Al-Monitor, AA (27 Nov)',
  },
  {
    id: 'G34',
    zone: 'OCEANIA',
    beat: 'Politics',
    tier: 'OFFICIAL',
    headline: 'New Zealand coalition falls 1 seat short',
    summary: 'Final EC tally 65/130; TOP (7) holds balance',
    credit: 'Guardian, NZ EC (27 Nov)',
  },
  {
    id: 'G35',
    zone: 'OCEANIA',
    beat: 'Culture',
    tier: 'CONFIRMED',
    headline: 'Overton 5-12 bowls Australia out for 108',
    summary: 'England wins 3rd T20 at Gabba for 2-1 lead',
    credit: 'Sky Sports, Guardian (27 Nov)',
  },
  {
    id: 'G37',
    zone: 'GLOBAL',
    beat: 'Trade',
    tier: 'CLAIM',
    headline: 'IRGC claims tanker hit mine in Strait of Hormuz',
    summary: '2nd tanker turns back; Brent ~$97 on supply fears',
    credit: 'IRGC, JPost, UKMTO (27 Nov)',
  },
];

// Band 5R-C: Eleven compact single-line reports under "ALSO ON FRIDAY 27 NOVEMBER".
const DIGEST_LINES: readonly DigestLineSpec[] = [
  {
    id: 'G15',
    zone: 'N. AMER',
    beat: 'Economy',
    tier: 'OFFICIAL',
    line: 'Wall St reopens: S&P fut +1.8%, Nasdaq fut +2%; closes 1pm ET',
    credit: 'AP, Bloomberg (27 Nov)',
  },
  {
    id: 'G16',
    zone: 'N. AMER',
    beat: 'Politics',
    tier: 'REPORTED',
    line: 'US Republicans rethink broad global tariffs on cost backlash (AP)',
    credit: 'AP, BNN Bloomberg (27 Nov)',
  },
  {
    id: 'G17',
    zone: 'N. AMER',
    beat: 'Disaster',
    tier: 'CONFIRMED',
    line: '~660K [EST] remain dark Fri AM in US East recovery after Thu storm',
    credit: 'WaPo, PowerOutage.us (27 Nov)',
  },
  {
    id: 'G18',
    zone: 'N. AMER',
    beat: 'Culture',
    tier: 'OFFICIAL',
    line: 'NFL Black Friday: Broncos visit Steelers on Prime; NBA Fri slate',
    credit: 'Fox Sports, NFL (27 Nov)',
  },
  {
    id: 'G20',
    zone: 'W. EUR',
    beat: 'Politics',
    tier: 'CONFIRMED',
    line: 'Sanchez defies polls in final Spain rallies before Sun 29 Nov vote',
    credit: 'Reuters (27 Nov)',
  },
  {
    id: 'G21',
    zone: 'W. EUR',
    beat: 'Tech',
    tier: 'REPORTED',
    line: 'Tesla moves to buy German robot-parts firm EMAG in antitrust filing',
    credit: 'Reuters (27 Nov)',
  },
  {
    id: 'G23',
    zone: 'M. EAST',
    beat: 'Diplomacy',
    tier: 'CONFIRMED',
    line: 'Saudi, Turkey & Pakistan hold Islamabad Mecca Defense Pact talks',
    credit: 'WaPo, AA (27 Nov)',
  },
  {
    id: 'G26',
    zone: 'SE ASIA',
    beat: 'Tech',
    tier: 'REPORTED',
    line: 'Nvidia freezes AI server orders to Malaysia, SG, Thai & ID (US rules)',
    credit: 'Malay Mail, TechNode (27 Nov)',
  },
  {
    id: 'G29',
    zone: 'S. ASIA',
    beat: 'Climate',
    tier: 'OFFICIAL',
    line: 'Delhi widens chest clinics as very poor smog lingers Fri over capital',
    credit: 'New Indian Express (27 Nov)',
  },
  {
    id: 'G30',
    zone: 'S.S. AFR',
    beat: 'Politics',
    tier: 'OFFICIAL',
    line: 'Kenya High Court jails ex-governor Obado 25 years in 2018 murder case',
    credit: 'Nairobi Law Monthly (27 Nov)',
  },
  {
    id: 'G36',
    zone: 'GLOBAL',
    beat: 'Tech',
    tier: 'REPORTED',
    line: 'Microsoft: state hackers (Storm-0940) wield ARTEX AI attack agents',
    credit: 'Microsoft Threat Intel (27 Nov)',
  },
];

// Band 6: Six chronological Friday UTC anchors.
const UTC_CHRONOLOGY: readonly ChronologyStop[] = [
  { utc: '01:30*', caption: 'NZ 65/130 tally', zone: 'OCEANIA' },
  { utc: '04:00*', caption: '45 downed (Leningrad)', zone: 'E. EUR' },
  { utc: '06:00', caption: 'Nikkei +2.1% close', zone: 'E. ASIA' },
  { utc: '09:30*', caption: 'Amazon EU strikes', zone: 'W. EUR' },
  { utc: '12:30*', caption: 'Eng tops Aus T20', zone: 'OCEANIA' },
  { utc: '18:00', caption: 'NYSE 1pm ET close', zone: 'N. AMER' },
];

// Band 5L-D: Three compact Friday data cards (Markets, Weather & Energy, Global Snapshot).
const DESK_DATA_CARDS: readonly DeskDataCard[] = [
  {
    heading: 'MARKETS (FRI 27 NOV)',
    rowA: 'Nikkei +2.1% (58,711) • Kospi +4.3% • Shanghai +3.7%',
    rowB: 'S&P fut +1.8% • Nasdaq fut +2% • Gold fut >$3,660 • Brent ~$97',
  },
  {
    heading: 'WEATHER & ENERGY',
    rowA: 'W. Australia: BoM extreme heatwave alerts (El Nino)',
    rowB: 'US East: ~660K [EST] Fri AM outages • Delhi smog clinics',
  },
  {
    heading: 'GLOBAL SNAPSHOT',
    rowA: 'Black Fri [EST]: 126M (NRF) • $12.9B [EST] (Adobe)',
    rowB: 'UN: 16 hunger zones • DRC Ebola 12,021 • Hormuz [CLAIM]',
  },
];

// Band 5L-C: Five named pre-Friday exclusions enforced by the single-day date gate.
const PRE_FRIDAY_EXCLUSIONS: readonly string[] = [
  'Kuwait strike, 2 killed (Thu 26 Nov)',
  'Gaza strikes, 10 killed (Thu 26 Nov)',
  "Macy's parade postponed (Thu 26 Nov)",
  'Bangchak refinery blast (Thu 26 Nov)',
  'Savasleyka airbase strike (Tue 25 Nov)',
];

// Five distinct estimate/forecast figures audited for explicit [EST] labelling across bands.
const AUDITED_ESTIMATE_TOKENS: readonly string[] = ['126M', '$12.9B', '+9.2%', '~660K', '$12B-$15B'];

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
// PART 5: Three BIG Hero Scenes + 14 Small Scenes (Revision v3)
// ============================================================================

function drawBeatIcon(surf: RasterSurface, beat: BeatKey, cx: number, cy: number, color: RgbColor): void {
  switch (beat) {
    case 'Conflict': {
      surf.ring(cx, cy, 4.2, 1.2, color);
      surf.line(cx - 5.5, cy, cx + 5.5, cy, 1.1, color);
      surf.line(cx, cy - 5.5, cx, cy + 5.5, 1.1, color);
      break;
    }
    case 'Diplomacy': {
      surf.ring(cx, cy, 4.6, 1.1, color);
      surf.line(cx - 4.4, cy, cx + 4.4, cy, 0.95, color);
      surf.line(cx, cy - 4.4, cx, cy + 4.4, 0.95, color);
      break;
    }
    case 'Politics': {
      surf.polygon([[cx - 5, cy - 1.5], [cx, cy - 5.2], [cx + 5, cy - 1.5]], color);
      surf.rect(cx - 4.2, cy - 0.8, 1.7, 4.5, color);
      surf.rect(cx - 0.8, cy - 0.8, 1.7, 4.5, color);
      surf.rect(cx + 2.5, cy - 0.8, 1.7, 4.5, color);
      surf.rect(cx - 5, cy + 3.8, 10, 1.4, color);
      break;
    }
    case 'Economy': {
      surf.rect(cx - 4.5, cy + 1.2, 2.2, 3.6, color);
      surf.rect(cx - 1.1, cy - 1.2, 2.2, 6.0, color);
      surf.rect(cx + 2.3, cy - 4.2, 2.2, 9.0, color);
      break;
    }
    case 'Trade': {
      surf.frame(cx - 4.8, cy - 3.6, 9.6, 7.2, 1.2, color);
      surf.line(cx - 1.6, cy - 3.6, cx - 1.6, cy + 3.6, 1.0, color);
      surf.line(cx + 1.6, cy - 3.6, cx + 1.6, cy + 3.6, 1.0, color);
      break;
    }
    case 'Climate': {
      surf.line(cx, cy - 4.8, cx, cy + 2.0, 2.0, color);
      surf.circle(cx, cy + 3.0, 2.4, color);
      surf.line(cx + 2.8, cy - 3.2, cx + 4.8, cy - 3.2, 1.0, color);
      surf.line(cx + 2.8, cy - 1.0, cx + 4.4, cy - 1.0, 1.0, color);
      break;
    }
    case 'Health': {
      surf.rect(cx - 1.6, cy - 4.6, 3.2, 9.2, color);
      surf.rect(cx - 4.6, cy - 1.6, 9.2, 3.2, color);
      break;
    }
    case 'Tech': {
      surf.frame(cx - 3.0, cy - 3.0, 6.0, 6.0, 1.2, color);
      surf.rect(cx - 1.2, cy - 1.2, 2.4, 2.4, color);
      surf.line(cx - 5.0, cy - 1.4, cx - 3.0, cy - 1.4, 1.0, color);
      surf.line(cx - 5.0, cy + 1.4, cx - 3.0, cy + 1.4, 1.0, color);
      surf.line(cx + 3.0, cy - 1.4, cx + 5.0, cy - 1.4, 1.0, color);
      surf.line(cx + 3.0, cy + 1.4, cx + 5.0, cy + 1.4, 1.0, color);
      break;
    }
    case 'Disaster': {
      surf.polyline([[cx, cy - 4.8], [cx + 5.0, cy + 4.2], [cx - 5.0, cy + 4.2]], 1.3, color, 1, true);
      surf.line(cx, cy - 1.4, cx, cy + 1.2, 1.3, color);
      surf.circle(cx, cy + 2.9, 0.85, color);
      break;
    }
    case 'Culture': {
      const pts: Vec2[] = [];
      for (let i = 0; i < 10; i++) {
        const ang = (-90 + i * 36) * (Math.PI / 180);
        const rad = i % 2 === 0 ? 5.0 : 2.1;
        pts.push([cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad]);
      }
      surf.polygon(pts, color);
      break;
    }
  }
}

// ============================================================================
// PART 5

// PART 5 (v3): three BIG hero scene illustrators (316x92 art each).
// Adapted from v2 black_friday_hero + DeepSeek-drafted st_petersburg (completed here)
// + fresh un_hunger. Multi-day totals purged from all rendered strings.

type SmallSceneKind =
  | 'cloud_breach'
  | 'amazon_strike'
  | 'schiphol_turtles'
  | 'baltic_drones'
  | 'gulf_missiles'
  | 'f1_qatar'
  | 'asia_rally'
  | 'nvidia_chips'
  | 'hanoi_trade'
  | 'bangladesh_hasina'
  | 'drc_ebola'
  | 'sudan_famine'
  | 'opec_pressure'
  | 'heatwave';

function drawHeroBlackFriday(
  surf: RasterSurface, x: number, y: number, w: number, h: number, onCheck?: (res: { clipped: boolean }) => void,
): void {
  // Black Friday hero v3: bags + cart + SALE/DEAL tags + bold '126M' plaque + '$12.9B ONLINE'.
  const chk = (res: { clipped: boolean }): void => {
    if (onCheck) onCheck(res);
  };
  surf.clipRegion(x, y, w, h, () => {
    surf.gradV(x, y, w, h, parseHex('#0B1628'), parseHex('#1E293B'));
    surf.circle(x + 48, y + 46, 40, parseHex('#F5D06B'), 0.13);
    surf.circle(x + 258, y + 44, 46, parseHex('#EF4444'), 0.14);

    // ---- 1. SHOPPING BAGS (left cluster x+8..x+80) ----
    surf.polyline(arcPoints(x + 24, y + 24, 7.5, 9, 180, 360, 12), 2.1, PALETTE.gold);
    surf.roundRect(x + 10, y + 23, 28, 56, 2.5, parseHex('#047857'));
    surf.rect(x + 10, y + 23, 28, 7, parseHex('#065F46'));
    surf.polyline(arcPoints(x + 62, y + 34, 6.5, 8, 180, 360, 12), 2.0, parseHex('#FEF3C7'));
    surf.roundRect(x + 50, y + 33, 26, 46, 2.5, parseHex('#D97706'));
    surf.rect(x + 50, y + 33, 26, 6, parseHex('#B45309'));
    // Front signature crimson bag
    surf.polyline(arcPoints(x + 42, y + 30, 9.5, 11, 180, 360, 14), 2.6, PALETTE.gold);
    surf.roundRect(x + 22, y + 29, 40, 52, 3, parseHex('#DC2626'));
    surf.rect(x + 22, y + 29, 40, 8, parseHex('#991B1B'));
    surf.rect(x + 56, y + 29, 6, 52, parseHex('#7F1D1D'), 0.55);
    surf.circle(x + 32.5, y + 33.5, 1.8, PALETTE.gold);
    surf.circle(x + 51.5, y + 33.5, 1.8, PALETTE.gold);
    chk(assertTextFits(surf, '%', x + 42, y + 46, 26, {
      size: 19, color: PALETTE.white, align: 'center', weight: 1.9,
    }));

    // ---- 2. HANGING SALE TAGS (center x+88..x+150) ----
    surf.line(x + 100, y, x + 100, y + 14, 1.3, parseHex('#E2E8F0'), 0.9);
    surf.polygon(
      [[x + 92, y + 12], [x + 102, y + 6], [x + 142, y + 6], [x + 142, y + 26], [x + 102, y + 26], [x + 92, y + 20]],
      PALETTE.gold,
    );
    surf.polyline(
      [[x + 92, y + 12], [x + 102, y + 6], [x + 142, y + 6], [x + 142, y + 26], [x + 102, y + 26], [x + 92, y + 20]],
      1.2, parseHex('#92400E'), 0.9, true,
    );
    surf.circle(x + 100, y + 16, 2.2, parseHex('#0B1628'));
    chk(assertTextFits(surf, 'SALE', x + 122, y + 11, 34, {
      size: 10.2, color: parseHex('#7F1D1D'), align: 'center', weight: 1.9, tracking: 0.02,
    }));
    // Secondary crimson DEAL tag
    surf.line(x + 146, y, x + 146, y + 28, 1.1, parseHex('#CBD5E1'), 0.85);
    surf.polygon(
      [[x + 128, y + 29], [x + 152, y + 23], [x + 156, y + 39], [x + 132, y + 45]],
      parseHex('#EF4444'),
    );
    surf.polyline(
      [[x + 128, y + 29], [x + 152, y + 23], [x + 156, y + 39], [x + 132, y + 45]],
      1.1, PALETTE.white, 0.9, true,
    );
    surf.circle(x + 148, y + 29.5, 1.6, PALETTE.white);
    chk(assertTextFits(surf, 'DEAL', x + 141, y + 31, 22, {
      size: 7.4, color: PALETTE.white, align: 'center', weight: 1.75, scaleX: 0.88,
    }));

    // ---- 3. SHOPPING CART (center-bottom x+150..x+208, y+46..y+88) ----
    surf.roundRect(x + 162, y + 44, 15, 15, 1.5, parseHex('#2563EB'));
    surf.line(x + 169.5, y + 44, x + 169.5, y + 59, 1.5, PALETTE.gold);
    surf.roundRect(x + 178, y + 47, 14, 12, 1.5, parseHex('#F59E0B'));
    surf.roundRect(x + 189, y + 51, 12, 10, 1.5, parseHex('#10B981'));
    const basket: Vec2[] = [[x + 156, y + 52], [x + 206, y + 52], [x + 200, y + 72], [x + 162, y + 72]];
    surf.polygon(basket, parseHex('#E2E8F0'), 0.22);
    surf.polyline(basket, 2.3, PALETTE.white, 1, true);
    surf.line(x + 159, y + 59, x + 204, y + 59, 1.3, PALETTE.white, 0.9);
    surf.line(x + 160.5, y + 66, x + 202, y + 66, 1.3, PALETTE.white, 0.9);
    surf.line(x + 172, y + 52, x + 174, y + 72, 1.3, PALETTE.white, 0.85);
    surf.line(x + 188, y + 52, x + 187, y + 72, 1.3, PALETTE.white, 0.85);
    surf.polyline([[x + 148, y + 45], [x + 154, y + 45], [x + 162, y + 72], [x + 160, y + 78], [x + 202, y + 78]], 2.3, parseHex('#CBD5E1'));
    surf.line(x + 146, y + 45, x + 153, y + 45, 3.6, parseHex('#EF4444'));
    surf.circle(x + 167, y + 83.5, 4.4, PALETTE.gold);
    surf.circle(x + 167, y + 83.5, 2.0, parseHex('#0F172A'));
    surf.circle(x + 196, y + 83.5, 4.4, PALETTE.gold);
    surf.circle(x + 196, y + 83.5, 2.0, parseHex('#0F172A'));

    // ---- 4. BIG '126M' RETAIL CALLOUT PLAQUE (right x+212..x+310, y+5..y+87) ----
    surf.roundRect(x + 212, y + 5, 98, 82, 4, parseHex('#0A1324'), 0.96);
    surf.roundFrame(x + 212, y + 5, 98, 82, 4, 1.6, PALETTE.gold);
    surf.rect(x + 213.5, y + 6.5, 95, 14, parseHex('#DC2626'));
    chk(assertTextFits(surf, 'BLACK FRIDAY', x + 261, y + 9.2, 88, {
      size: 8.8, color: PALETTE.white, align: 'center', weight: 1.75, tracking: 0.04, scaleX: 0.94,
    }));
    chk(assertTextFits(surf, '126M', x + 261, y + 24.5, 86, {
      size: 25, color: PALETTE.white, align: 'center', weight: 2.05, tracking: 0.02, scaleX: 0.96,
    }));
    surf.rect(x + 227, y + 53.5, 68, 1.5, PALETTE.gold);
    chk(assertTextFits(surf, 'SHOPPERS [EST]', x + 261, y + 57.5, 86, {
      size: 9.8, color: PALETTE.gold, align: 'center', weight: 1.75, tracking: 0.05,
    }));
    chk(assertTextFits(surf, '$12.9B [EST]', x + 261, y + 71.2, 88, {
      size: 9.0, color: parseHex('#E2E8F0'), align: 'center', weight: 1.55, tracking: 0.02,
    }));
  });
  surf.frame(x, y, w, h, 1, PALETTE.ruleDark);
}

function drawHeroStPetersburg(
  surf: RasterSurface, x: number, y: number, w: number, h: number, onCheck?: (res: { clipped: boolean }) => void,
): void {
  // St. Petersburg drone swarm: radar rings + spire skyline + '45' intercept burst + jet.
  const chk = (res: { clipped: boolean }): void => {
    if (onCheck) onCheck(res);
  };
  surf.clipRegion(x, y, w, h, () => {
    surf.gradV(x, y, w, h, parseHex('#0B1328'), parseHex('#1E293B'));

    const rx0 = x + 44, ry0 = y + 32;
    const ringRadii = [12, 23, 35];
    for (let i = 0; i < ringRadii.length; i++) {
      surf.ring(rx0, ry0, ringRadii[i], 1.15, parseHex('#38BDF8'), 0.28 + i * 0.10);
    }
    surf.line(rx0 - 35, ry0, rx0 + 35, ry0, 0.9, parseHex('#38BDF8'), 0.26);
    surf.line(rx0, ry0 - 26, rx0, ry0 + 26, 0.9, parseHex('#38BDF8'), 0.26);
    surf.line(rx0, ry0, rx0 + 30, ry0 - 19, 1.4, parseHex('#7DD3FC'), 0.65);

    // Spire skyline silhouette along the bottom with crisp horizon rim
    const base = y + h, ink = parseHex('#09101E');
    const skyline: Vec2[] = [
      [x, base], [x, base - 18], [x + 18, base - 18], [x + 18, base - 30],
      [x + 26, base - 46], [x + 34, base - 30], [x + 34, base - 20],
      [x + 56, base - 20], [x + 56, base - 12], [x + 78, base - 12],
      [x + 78, base - 26], [x + 86, base - 52], [x + 94, base - 26],
      [x + 94, base - 14], [x + 126, base - 14], [x + 126, base - 22],
      [x + 140, base - 40], [x + 154, base - 22], [x + 154, base - 16],
      [x + 196, base - 16], [x + 196, base - 10], [x + 250, base - 10],
      [x + 250, base - 20], [x + 262, base - 38], [x + 274, base - 20],
      [x + 274, base - 12], [x + w, base - 12], [x + w, base],
    ];
    surf.polygon(skyline, ink, 0.96);
    surf.polyline(skyline.slice(1, -1), 1.0, parseHex('#475569'), 0.65);
    // St. Isaac gold dome + lit skyline windows
    surf.rect(x + 61, base - 24, 2, 14, parseHex('#EAB308'), 1);
    surf.circle(x + 62, base - 26, 7, parseHex('#EAB308'), 1);
    surf.line(x + 62, base - 33, x + 62, base - 39, 1.3, PALETTE.gold, 1);
    for (const [wx, wy] of [[24, 12], [28, 12], [84, 14], [138, 14], [260, 12]] as const) {
      surf.rect(x + wx, base - wy, 2.2, 2.2, PALETTE.gold, 0.75);
    }

    // Incoming drone trajectory dashed trail + intercept burst with bold '45'
    const cx = x + 198, cy = y + 36;
    surf.line(x + 96, y + 18, cx - 22, cy - 5, 1.5, parseHex('#F97316'), 0.75);
    const star: Vec2[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI / 8) * i - Math.PI / 2;
      const r = i % 2 === 0 ? 22 : 11;
      star.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      surf.line(cx + Math.cos(a) * 24, cy + Math.sin(a) * 24,
        cx + Math.cos(a) * 32, cy + Math.sin(a) * 32, 1.5, parseHex('#F97316'), 0.85);
    }
    surf.polygon(star, parseHex('#EA580C'), 0.95);
    surf.circle(cx, cy, 17, parseHex('#991B1B'), 0.96);
    surf.ring(cx, cy, 19.5, 2.4, PALETTE.gold, 0.95);
    chk(assertTextFits(surf, '45', cx, cy - 11.5, 34, {
      size: 23, color: PALETTE.white, align: 'center', weight: 2.1,
    }));
    surf.roundRect(cx - 42, cy + 31, 84, 14, 2.5, parseHex('#0A1324'), 0.88);
    chk(assertTextFits(surf, 'DRONES DOWN', cx, cy + 33.8, 78, {
      size: 8.8, color: PALETTE.gold, align: 'center', weight: 1.65, tracking: 0.05,
    }));

    // Interceptor jet silhouette top-right
    const jx = x + w - 46, jy = y + 14;
    surf.polygon([
      [jx, jy + 2], [jx + 20, jy + 5], [jx + 24, jy + 7], [jx + 20, jy + 9],
      [jx + 2, jy + 10], [jx - 2, jy + 16], [jx - 5, jy + 10], [jx - 16, jy + 8],
      [jx - 18, jy + 5], [jx - 6, jy + 3],
    ], parseHex('#E2E8F0'));
  });
  surf.frame(x, y, w, h, 1, PALETTE.ruleDark);
}

function drawHeroUnHunger(
  surf: RasterSurface, x: number, y: number, w: number, h: number, onCheck?: (res: { clipped: boolean }) => void,
): void {
  // UN hunger hotspots: globe + crimson warning shield + bold '16' + grain stalk.
  const chk = (res: { clipped: boolean }): void => {
    if (onCheck) onCheck(res);
  };
  surf.clipRegion(x, y, w, h, () => {
    surf.gradV(x, y, w, h, parseHex('#1C1917'), parseHex('#3F3A36'));
    surf.circle(x + 52, y + 46, 36, parseHex('#F5D06B'), 0.11);

    // Globe (left) with Africa/Middle East hunger arc highlighted in amber
    const gx = x + 52, gy = y + 46;
    surf.circle(gx, gy, 30, parseHex('#1D4ED8'), 0.94);
    surf.circle(gx, gy, 30, parseHex('#1E3A8A'), 0.30);
    // Subtle graticule arcs
    surf.line(gx - 30, gy, gx + 30, gy, 0.8, parseHex('#93C5FD'), 0.45);
    surf.line(gx, gy - 30, gx, gy + 30, 0.8, parseHex('#93C5FD'), 0.40);
    // Africa + Middle East hotspot landmass
    surf.polygon([
      [gx - 4, gy - 20], [gx + 10, gy - 17], [gx + 18, gy - 10], [gx + 12, gy + 2],
      [gx + 5, gy + 18], [gx - 3, gy + 23], [gx - 10, gy + 7], [gx - 13, gy - 8],
    ], parseHex('#F59E0B'));
    // Americas western edge
    surf.polygon([
      [gx - 26, gy - 14], [gx - 17, gy - 18], [gx - 15, gy - 4], [gx - 21, gy + 6], [gx - 26, gy - 2],
    ], parseHex('#65A30D'), 0.92);
    // Crimson hotspot pings on Sudan/Yemen/Sahel
    surf.circle(gx + 3, gy - 3, 3.2, parseHex('#DC2626'));
    surf.circle(gx + 11, gy - 7, 2.6, parseHex('#DC2626'));
    surf.circle(gx - 6, gy - 4, 2.4, parseHex('#DC2626'));
    surf.ring(gx, gy, 30, 1.7, parseHex('#93C5FD'), 0.92);

    // Crimson warning shield (center)
    const shx = x + 122, shy = y + 14;
    surf.polygon([
      [shx, shy], [shx + 44, shy], [shx + 44, shy + 34],
      [shx + 22, shy + 58], [shx, shy + 34],
    ], parseHex('#B91C1C'));
    surf.polyline([
      [shx, shy], [shx + 44, shy], [shx + 44, shy + 34],
      [shx + 22, shy + 58], [shx, shy + 34],
    ], 1.7, PALETTE.white, 0.95, true);
    surf.rect(shx + 19.5, shy + 12, 5, 24, PALETTE.white);
    surf.circle(shx + 22, shy + 43, 3.2, PALETTE.white);

    // Bold '16' callout plaque (right) + drooping grain stalk
    surf.roundRect(x + 194, y + 11, 84, 70, 4, parseHex('#141210'), 0.82);
    surf.roundFrame(x + 194, y + 11, 84, 70, 4, 1.3, PALETTE.gold, 0.85);
    chk(assertTextFits(surf, '16', x + 236, y + 19, 66, {
      size: 30, color: PALETTE.white, align: 'center', weight: 2.1, tracking: 0.02,
    }));
    surf.rect(x + 208, y + 54.5, 56, 1.6, PALETTE.gold);
    chk(assertTextFits(surf, 'HOTSPOTS', x + 236, y + 60.5, 74, {
      size: 10.6, color: PALETTE.gold, align: 'center', weight: 1.75, tracking: 0.05,
    }));
    // Drooping wheat stalk silhouette (far right)
    surf.polyline([[x + 296, y + 86], [x + 299, y + 56], [x + 293, y + 36], [x + 286, y + 26]], 1.9, PALETTE.gold, 0.92);
    for (const [hx, hy] of [[296, 46], [294, 39], [290, 32], [286, 26]] as const) {
      surf.ellipse(x + hx - 4, y + hy + 1, 3.2, 1.6, PALETTE.gold, 0.88);
      surf.ellipse(x + hx + 4, y + hy - 1, 3.2, 1.6, PALETTE.gold, 0.88);
    }
  });
  surf.frame(x, y, w, h, 1, PALETTE.ruleDark);
}

function drawSmallScene(
  surf: RasterSurface, kind: SmallSceneKind, x: number, y: number, size: number, accent: RgbColor,
): void {
  const cx = x + size * 0.5;
  const cy = y + size * 0.5;

  surf.clipRegion(x, y, size, size, () => {
    switch (kind) {
      case 'cloud_breach': {
        surf.gradV(x, y, size, size, parseHex('#172554'), parseHex('#1E3A8A'));
        surf.circle(x + 15, y + 22, 8.5, parseHex('#DBEAFE'));
        surf.circle(x + 24, y + 18, 10, parseHex('#EFF6FF'));
        surf.circle(x + 32, y + 23, 7.5, parseHex('#DBEAFE'));
        surf.rect(x + 14, y + 22, 19, 8.5, parseHex('#EFF6FF'));
        surf.polygon(
          [[x + 24, y + 11], [x + 17, y + 24], [x + 23, y + 24], [x + 19, y + 36], [x + 30, y + 21], [x + 24, y + 21]],
          parseHex('#DC2626'),
        );
        break;
      }
      case 'amazon_strike': {
        surf.gradV(x, y, size, size, parseHex('#F1F5F9'), parseHex('#CBD5E1'));
        surf.rect(x + 4, y + 24, 36, 16, parseHex('#334155'));
        surf.rect(x + 8, y + 31, 8, 9, parseHex('#F59E0B'));
        surf.line(x + 27, y + 16, x + 27, y + 39, 2.2, parseHex('#0F172A'));
        surf.roundRect(x + 13, y + 6, 26, 13, 2, parseHex('#B91C1C'));
        surf.line(x + 17, y + 11, x + 35, y + 11, 2.0, PALETTE.white);
        surf.line(x + 17, y + 15, x + 30, y + 15, 1.8, PALETTE.gold);
        break;
      }
      case 'baltic_drones': {
        surf.gradV(x, y, size, size, parseHex('#0F172A'), parseHex('#1E293B'));
        surf.ring(cx, cy, 16, 1.1, parseHex('#38BDF8'), 0.5);
        surf.ring(cx, cy, 9, 1.1, parseHex('#38BDF8'), 0.65);
        surf.polygon(
          [[x + 35, y + 10], [x + 19, y + 17], [x + 11, y + 14], [x + 15, y + 23], [x + 12, y + 32], [x + 24, y + 27]],
          parseHex('#E2E8F0'),
        );
        surf.circle(x + 34, y + 31, 4.0, parseHex('#EF4444'));
        surf.line(x + 28, y + 31, x + 40, y + 31, 1.2, PALETTE.gold);
        break;
      }
      case 'gulf_missiles': {
        surf.gradV(x, y, size, size, parseHex('#1E1B4B'), parseHex('#7C2D12'));
        surf.rect(x + 4, y + 29, 8, 15, parseHex('#0F172A'));
        surf.rect(x + 15, y + 22, 8, 22, parseHex('#0F172A'));
        surf.rect(x + 28, y + 27, 10, 17, parseHex('#0F172A'));
        surf.polyline(quadPoints([x + 4, y + 8], [x + 18, y + 11], [x + 26, y + 17], 10), 1.8, parseHex('#F97316'));
        surf.line(x + 36, y + 34, x + 26, y + 17, 1.8, parseHex('#38BDF8'));
        surf.circle(x + 26, y + 17, 6.2, PALETTE.gold);
        surf.circle(x + 26, y + 17, 3.2, PALETTE.white);
        break;
      }
      case 'f1_qatar': {
        surf.gradV(x, y, size, size, parseHex('#0B132B'), parseHex('#1C2541'));
        surf.polygon([[x + 6, y + 3], [x + 22, y + 26], [x + 12, y + 26]], PALETTE.gold, 0.25);
        surf.polygon([[x + 38, y + 3], [x + 32, y + 26], [x + 22, y + 26]], PALETTE.gold, 0.25);
        surf.rect(x, y + 31, size, 13, parseHex('#334155'));
        surf.line(x + 2, y + 38, x + 42, y + 38, 1.4, parseHex('#E11D48'));
        surf.polygon([[x + 7, y + 27], [x + 14, y + 20], [x + 28, y + 22], [x + 38, y + 28], [x + 7, y + 29]], parseHex('#06B6D4'));
        surf.circle(x + 14, y + 30, 4.4, PALETTE.ink);
        surf.circle(x + 14, y + 30, 1.8, PALETTE.white);
        surf.circle(x + 31, y + 30, 4.4, PALETTE.ink);
        surf.circle(x + 31, y + 30, 1.8, PALETTE.white);
        break;
      }
      case 'asia_rally': {
        surf.gradV(x, y, size, size, parseHex('#0F172A'), parseHex('#14532D'));
        surf.circle(x + 14, y + 15, 7.5, parseHex('#DC2626'), 0.85);
        surf.rect(x + 7, y + 30, 6, 10, parseHex('#22C55E'));
        surf.rect(x + 16, y + 24, 6, 16, parseHex('#22C55E'));
        surf.rect(x + 25, y + 17, 6, 23, parseHex('#4ADE80'));
        surf.rect(x + 34, y + 10, 6, 30, parseHex('#86EFAC'));
        surf.polyline([[x + 7, y + 27], [x + 20, y + 19], [x + 37, y + 8]], 2.0, PALETTE.gold);
        break;
      }
      case 'bangladesh_hasina': {
        surf.rect(x, y, size, size, parseHex('#065F46'));
        surf.circle(cx, y + 17, 10, parseHex('#DC2626'));
        surf.polygon([[x + 6, y + 26], [cx, y + 19], [x + 38, y + 26]], parseHex('#F8FAFC'));
        surf.rect(x + 10, y + 27, 4, 12, parseHex('#E2E8F0'));
        surf.rect(x + 20, y + 27, 4, 12, parseHex('#E2E8F0'));
        surf.rect(x + 30, y + 27, 4, 12, parseHex('#E2E8F0'));
        surf.rect(x + 6, y + 39, 32, 3, PALETTE.gold);
        break;
      }
      case 'drc_ebola': {
        surf.gradV(x, y, size, size, parseHex('#7F1D1D'), parseHex('#450A0A'));
        surf.ring(cx, cy, 13, 2.2, parseHex('#FCA5A5'));
        for (let i = 0; i < 8; i++) {
          const a = (i * 45 * Math.PI) / 180;
          surf.line(cx + Math.cos(a) * 13, cy + Math.sin(a) * 13, cx + Math.cos(a) * 18, cy + Math.sin(a) * 18, 1.6, parseHex('#FCA5A5'));
          surf.circle(cx + Math.cos(a) * 18.5, cy + Math.sin(a) * 18.5, 1.8, PALETTE.gold);
        }
        surf.rect(cx - 2.5, cy - 8, 5, 16, PALETTE.white);
        surf.rect(cx - 8, cy - 2.5, 16, 5, PALETTE.white);
        break;
      }
      case 'sudan_famine': {
        surf.gradV(x, y, size, size, parseHex('#92400E'), parseHex('#D97706'));
        surf.rect(x, y + 31, size, 13, parseHex('#78350F'));
        surf.polygon([[x + 8, y + 33], [cx, y + 11], [x + 36, y + 33]], parseHex('#EFF6FF'));
        surf.polygon([[cx - 4, y + 33], [cx, y + 21], [cx + 4, y + 33]], parseHex('#1D4ED8'));
        surf.line(x + 9, y + 9, x + 35, y + 35, 3.0, parseHex('#DC2626'));
        break;
      }
      case 'heatwave': {
        // Scorching sun + maxed thermometer + red alert warning triangle
        surf.gradV(x, y, size, size, parseHex('#EA580C'), parseHex('#7F1D1D'));
        // Blazing sun upper-left with 8 radiating beams
        const sx = x + 15;
        const sy = y + 14;
        for (let i = 0; i < 8; i++) {
          const a = (i * 45 * Math.PI) / 180;
          surf.line(sx + Math.cos(a) * 7.8, sy + Math.sin(a) * 7.8, sx + Math.cos(a) * 11.2, sy + Math.sin(a) * 11.2, 1.7, parseHex('#FDE047'));
        }
        surf.circle(sx, sy, 6.2, parseHex('#FACC15'));
        surf.circle(sx, sy, 4.0, parseHex('#FEF08A'));
        // High-contrast thermometer right (maxed out red mercury)
        surf.roundRect(x + 30, y + 5, 7.6, 27, 3.8, parseHex('#F8FAFC'));
        surf.rect(x + 32.1, y + 8, 3.4, 23, parseHex('#DC2626'));
        surf.circle(x + 33.8, y + 33.5, 5.8, parseHex('#F8FAFC'));
        surf.circle(x + 33.8, y + 33.5, 4.3, parseHex('#DC2626'));
        surf.line(x + 26.5, y + 10, x + 29, y + 10, 1.1, PALETTE.white, 0.9);
        surf.line(x + 26.5, y + 16, x + 29, y + 16, 1.1, PALETTE.white, 0.9);
        surf.line(x + 26.5, y + 22, x + 29, y + 22, 1.1, PALETTE.white, 0.9);
        // Red alert triangle lower-left with bold white "!"
        const tri: Vec2[] = [[x + 14, y + 24.5], [x + 23.5, y + 40.5], [x + 4.5, y + 40.5]];
        surf.polygon(tri, parseHex('#DC2626'));
        surf.polyline(tri, 1.5, PALETTE.white, 1, true);
        surf.line(x + 14, y + 30, x + 14, y + 35.2, 2.0, PALETTE.white);
        surf.circle(x + 14, y + 38.0, 1.15, PALETTE.white);
        break;
      }
      case 'schiphol_turtles': {
        surf.gradV(x, y, size, size, parseHex('#334155'), parseHex('#64748B'));
        // Turtle legs + head + domed shell with centered '26'
        surf.circle(x + 11, y + 29, 3.0, parseHex('#15803D'));
        surf.circle(x + 25, y + 29, 3.0, parseHex('#15803D'));
        surf.circle(x + 33, y + 21, 4.2, parseHex('#22C55E'));
        surf.circle(x + 34.8, y + 19.8, 1.1, parseHex('#0F172A'));
        surf.ellipse(x + 18, y + 21, 12, 9.5, parseHex('#16A34A'));
        surf.ellipse(x + 18, y + 21, 10, 7.5, parseHex('#15803D'));
        surf.circle(x + 34, y + 34, 4.2, parseHex('#EAB308'));
        assertTextFits(surf, '26', x + 18, y + 16.5, 20, {
          size: 8.8, color: PALETTE.white, align: 'center', weight: 1.9,
        });
        break;
      }
      case 'nvidia_chips': {
        surf.gradV(x, y, size, size, parseHex('#0F172A'), parseHex('#1E3A8A'));
        for (let i = 0; i < 3; i++) {
          const chipY = y + 9 + i * 10;
          surf.rect(x + 8, chipY, 20, 7, parseHex('#16A34A'));
          surf.rect(x + 5, chipY + 2, 3, 3, parseHex('#EAB308'));
          surf.rect(x + 28, chipY + 2, 3, 3, parseHex('#EAB308'));
        }
        surf.line(x + 31, y + 4, x + 38, y + 11, 2, parseHex('#EF4444'));
        surf.line(x + 38, y + 4, x + 31, y + 11, 2, parseHex('#EF4444'));
        break;
      }
      case 'hanoi_trade': {
        surf.gradV(x, y, size, size, parseHex('#F8FAFC'), parseHex('#E2E8F0'));
        // Three bloc flags (ASEAN / CPTPP / EU) + globe + accord bridge
        surf.rect(x + 5, y + 7, 15, 3.5, parseHex('#DC2626'));
        surf.rect(x + 5, y + 12.5, 15, 3.5, parseHex('#1D4ED8'));
        surf.rect(x + 5, y + 18, 15, 3.5, parseHex('#D97706'));
        surf.circle(x + 31, y + 15, 7.5, parseHex('#0284C7'));
        surf.line(x + 23.5, y + 15, x + 38.5, y + 15, 0.9, PALETTE.white, 0.7);
        surf.line(x + 31, y + 7.5, x + 31, y + 22.5, 0.9, PALETTE.white, 0.7);
        surf.roundRect(x + 6, y + 28, 30, 9, 2, parseHex('#0F2942'));
        surf.line(x + 11, y + 32.5, x + 31, y + 32.5, 2.0, PALETTE.gold);
        surf.circle(x + 11, y + 32.5, 2.1, PALETTE.gold);
        surf.circle(x + 31, y + 32.5, 2.1, PALETTE.gold);
        break;
      }
      case 'opec_pressure': {
        surf.gradV(x, y, size, size, parseHex('#0F172A'), parseHex('#334155'));
        // High-contrast steel oil barrel + red pressure arrow + crisp gold '$'
        surf.roundRect(x + 7, y + 10, 17, 25, 2.5, parseHex('#1E293B'));
        surf.frame(x + 7, y + 10, 17, 25, 1.2, parseHex('#94A3B8'));
        surf.rect(x + 7, y + 16, 17, 2.2, parseHex('#CBD5E1'));
        surf.rect(x + 7, y + 26, 17, 2.2, parseHex('#CBD5E1'));
        surf.polyline([[x + 32, y + 6], [x + 32, y + 19]], 2.2, parseHex('#EF4444'));
        surf.polyline([[x + 28, y + 15], [x + 32, y + 20], [x + 36, y + 15]], 2.2, parseHex('#EF4444'));
        assertTextFits(surf, '$', x + 32, y + 25, 12, {
          size: 10.5, color: PALETTE.gold, align: 'center', weight: 2.0,
        });
        break;
      }

    }
  });

  surf.frame(x, y, size, size, 1, accent, 0.85);
}


// ============================================================================
// PART 8: Seven-Band Editorial Broadsheet Compositor (Clean-Room Engine)
// ============================================================================

const TIER_COLORS: Record<EpistemicTier, RgbColor> = {
  OFFICIAL: parseHex('#0F2942'),
  CONFIRMED: parseHex('#15803D'),
  REPORTED: parseHex('#1D4ED8'),
  FORECAST: parseHex('#B45309'),
  CLAIM: parseHex('#B91C1C'),
};

const TIER_SEQUENCE: readonly EpistemicTier[] = [
  'OFFICIAL',
  'CONFIRMED',
  'REPORTED',
  'FORECAST',
  'CLAIM',
];

const HEADER_TINT = parseHex('#E5E1D6');

// Exact vertical geometry: 4 + 74 + 4 + 54 + 4 + 166 + 4 + 200 + 5 + 426 + 4 + 42 + 4 + 29 + 4 = 1024px
const SHEET_GRID = {
  x0: MARGIN_X,
  w: CONTENT_W,
  band1: { y: 4, h: 74 },
  band2: { y: 82, h: 54 },
  band3: { y: 140, h: 166 },
  band4: { y: 310, h: 200 },
  band5: { y: 515, h: 426, leftW: 380, gutter: 8, rightX: 402, rightW: 608 },
  band6: { y: 945, h: 42 },
  band7: { y: 991, h: 29 },
} as const;

interface EditionAudit {
  readonly storyCount: number;
  readonly zoneTally: Record<GeographicZone, number>;
  readonly beatTally: Record<BeatKey, number>;
  readonly tierTally: Record<EpistemicTier, number>;
  readonly activeZones: number;
  readonly activeBeats: number;
  readonly sceneCount: number;
  readonly briefCount: number;
  readonly digestCount: number;
  readonly labelledEstimates: number;
}

function tallyEdition(): EditionAudit {
  const zoneTally = {} as Record<GeographicZone, number>;
  for (const z of ZONE_SEQUENCE) zoneTally[z] = 0;

  const beatTally = {} as Record<BeatKey, number>;
  for (const b of BEAT_SEQUENCE) beatTally[b] = 0;

  const tierTally: Record<EpistemicTier, number> = {
    OFFICIAL: 0,
    CONFIRMED: 0,
    REPORTED: 0,
    FORECAST: 0,
    CLAIM: 0,
  };

  const allEntries: readonly StoryClassification[] = [
    ...LEAD_TRIPTYCH,
    ...SCENE_REPORTS,
    ...DESK_BRIEFS,
    ...DIGEST_LINES,
  ];

  for (const entry of allEntries) {
    zoneTally[entry.zone] += 1;
    beatTally[entry.beat] += 1;
    tierTally[entry.tier] += 1;
  }

  // Verify every audited estimate token appears in an [EST]-tagged copy string.
  const estimateCorpus = [
    ...HEADLINE_METRICS.map((m) => `${m.numeral} ${m.heading} ${m.caption}`),
    ...LEAD_TRIPTYCH.map((h) => `${h.headline} ${h.deck}`),
    ...DESK_BRIEFS.map((b) => `${b.headline} ${b.summary}`),
    ...DIGEST_LINES.map((d) => d.line),
    ...DESK_DATA_CARDS.map((c) => `${c.rowA} ${c.rowB}`),
  ];

  let labelledEstimates = 0;
  for (const token of AUDITED_ESTIMATE_TOKENS) {
    if (estimateCorpus.some((line) => line.includes(token) && line.includes('[EST]'))) {
      labelledEstimates += 1;
    }
  }

  return {
    storyCount: allEntries.length,
    zoneTally,
    beatTally,
    tierTally,
    activeZones: ZONE_SEQUENCE.filter((z) => zoneTally[z] > 0).length,
    activeBeats: BEAT_SEQUENCE.filter((b) => beatTally[b] > 0).length,
    sceneCount: LEAD_TRIPTYCH.length + SCENE_REPORTS.length,
    briefCount: DESK_BRIEFS.length,
    digestCount: DIGEST_LINES.length,
    labelledEstimates,
  };
}

class SheetComposer {
  readonly surface: RasterSurface;
  readonly audit: EditionAudit;
  clipCount = 0;

  constructor(surface: RasterSurface, audit: EditionAudit) {
    this.surface = surface;
    this.audit = audit;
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

  cardBox(x: number, y: number, w: number, h: number, accent: RgbColor, accentH = 2, bg: RgbColor = PALETTE.card, border: RgbColor = PALETTE.rule): void {
    this.surface.rect(x, y, w, h, bg);
    this.surface.frame(x, y, w, h, 1, border);
    if (accentH > 0) this.surface.rect(x, y, w, accentH, accent);
  }
}

function mapEquirect(lon: number, lat: number, mx: number, my: number, mw: number, mh: number): Vec2 {
  return [mx + ((lon + 180) / 360) * mw, my + ((90 - lat) / 180) * mh];
}

// ----------------------------------------------------------------------------
// Band 1 (y=4..78): Masthead, Navy Date Ribbon & 3-Story Strapline
// ----------------------------------------------------------------------------
function composeMastheadBand(c: SheetComposer): void {
  const { x0, w } = SHEET_GRID;
  const centerX = x0 + w * 0.5;
  const s = c.surface;

  // Classic broadsheet double top rule (y=4..8)
  s.rect(x0, 4, w, 2, PALETTE.ink);
  s.rect(x0, 7, w, 1, PALETTE.ink);

  // Side ears (left & right)
  c.checked('GLOBAL EDITION', x0, 9.8, 230, { size: 9.8, color: PALETTE.inkMid, weight: 1.5 });
  c.checked('ALL TIME ZONES • TIER-1 WIRES', x0, 21.8, 245, { size: 8.8, color: PALETTE.inkMuted, weight: 1.05 });

  c.checked('ONE DAY IN PRINT', x0 + w, 9.8, 230, { size: 9.8, color: PALETTE.inkMid, weight: 1.5, align: 'right' });
  c.checked('SINGLE-DAY SCOPE • ZERO PRE-13 NOV', x0 + w, 21.8, 265, { size: 8.8, color: PALETTE.inkMuted, weight: 1.05, align: 'right' });

  // Serif masthead nameplate
  c.checked('THE WORLD IN ONE DAY', centerX, 9.4, 490, {
    size: 22.0,
    color: PALETTE.ink,
    weight: 2.05,
    align: 'center',
    serif: true,
    tracking: 0.05,
  });

  // High-contrast navy date ribbon (y=34..58, h=24) with muted gold hairlines
  const ribY = 34;
  const ribH = 24;
  s.rect(x0, ribY, w, ribH, PALETTE.navy);
  s.rect(x0, ribY, w, 1.5, PALETTE.goldMuted);
  s.rect(x0, ribY + ribH - 1.5, w, 1.5, PALETTE.goldMuted);

  c.checked(`${c.audit.storyCount} FRI STORIES`, x0 + 10, ribY + 6.9, 210, {
    size: 10.2,
    color: PALETTE.gold,
    weight: 1.5,
    tracking: 0.03,
  });
  c.checked('FRIDAY, 27 NOVEMBER 2026', centerX, ribY + 3.2, 440, {
    size: 17.8,
    color: PALETTE.white,
    weight: 1.98,
    align: 'center',
    tracking: 0.05,
  });
  const editionSummary = `${c.audit.activeZones} REGIONS • ${c.audit.sceneCount} SCENES • ${c.audit.activeBeats} BEATS`;
  c.checked(editionSummary, x0 + w - 10, ribY + 6.9, 280, {
    size: 10.2,
    color: PALETTE.gold,
    weight: 1.5,
    align: 'right',
    tracking: 0.03,
  });

  // 3-story lead strapline (y=60..76)
  const strap =
    'TOP 3 TODAY: BLACK FRIDAY 126M [EST] • 45 DRONES DOWN OVER LENINGRAD • UN WARNS 16 HUNGER HOTSPOTS';
  c.fit(strap, x0 + 6, 60.2, w - 12, 15.6, {
    maxSize: 10.2,
    minSize: 8.8,
    maxLines: 1,
    color: PALETTE.ink,
    weight: 1.5,
    align: 'center',
    vCenter: true,
  });
}

// ----------------------------------------------------------------------------
// Band 2 (y=82..136): The Day in Numbers (6 Equal Tiles, 161x44px)
// ----------------------------------------------------------------------------
function composeKeyNumbersBand(c: SheetComposer): void {
  const { x0, w, band2 } = SHEET_GRID;
  const tileY = band2.y + 9.2; // 91.2..136.0
  const tileH = band2.h - 9.2; // 44.8
  const tileW = 161;
  const gapX = 6;
  const padNumX = 12; // >=12px inner padding each side (>=26px from canvas edge)
  const numW = tileW - padNumX * 2; // 137

  c.fit(
    'THE DAY IN NUMBERS — FRIDAY 27 NOV ONLY • [EST] = PRE-DAY FORECAST',
    x0,
    band2.y - 1.2,
    w,
    9.4,
    {
      maxSize: 8.4,
      minSize: 7.6,
      maxLines: 1,
      color: PALETTE.navy,
      weight: 1.65,
      tracking: 0.03,
      align: 'left',
      vCenter: true,
    },
  );

  for (let i = 0; i < HEADLINE_METRICS.length; i++) {
    const card = HEADLINE_METRICS[i];
    const tx = x0 + i * (tileW + gapX);
    c.cardBox(tx, tileY, tileW, tileH, parseHex(card.accentHex), 2.1);

    // Primary numeral: 17.8px bold, scaleX=1.0, crisp air above & below '$' stem
    c.fit(card.numeral, tx + padNumX, tileY + 4.5, numW, 19.8, {
      maxSize: 17.8,
      minSize: 16.0,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.92,
      align: 'center',
      vCenter: false,
    });

    // Metric heading (uppercase bold)
    c.fit(card.heading, tx + 8, tileY + 25.5, tileW - 16, 9.0, {
      maxSize: 7.9,
      minSize: 7.4,
      maxLines: 1,
      color: PALETTE.inkMid,
      weight: 1.55,
      align: 'center',
      vCenter: false,
    });

    // Friday source / estimate context sublabel
    c.fit(card.caption, tx + 6, tileY + 34.8, tileW - 12, 8.6, {
      maxSize: 7.5,
      minSize: 7.0,
      maxLines: 1,
      color: PALETTE.inkMuted,
      weight: 1.0,
      align: 'center',
      vCenter: false,
    });
  }
}

// ----------------------------------------------------------------------------
// Band 3 (y=140..306): Three BIG Hero Scenes Triptych (3 x 328x166px)
// ----------------------------------------------------------------------------
function composeHeroTriptychBand(c: SheetComposer): void {
  const { x0, band3 } = SHEET_GRID;
  const cardW = 328;
  const gapX = 6;
  const artW = 316;
  const artH = 92;
  const onArtCheck = (res: { clipped: boolean }): void => c.noteClip(res);

  for (let i = 0; i < LEAD_TRIPTYCH.length; i++) {
    const lead = LEAD_TRIPTYCH[i];
    const cx = x0 + i * (cardW + gapX);
    const cy = band3.y;
    const zoneInfo = ZONE_REGISTRY[lead.zone];
    const beatInfo = BEAT_REGISTRY[lead.beat];

    c.cardBox(cx, cy, cardW, band3.h, zoneInfo.color, 3);

    // Kicker row: short zone code + beat on left, status pill on right (y=144.5..156)
    const pillW = c.pillRight(lead.tier, cx + cardW - 6, cy + 4.4, 8.0, 11.4);
    const kicker = `${lead.zone} • ${beatInfo.label.toUpperCase()}`;
    c.checked(kicker, cx + 6, cy + 5.5, cardW - pillW - 18, {
      size: 9.8,
      color: zoneInfo.color,
      weight: 1.65,
      tracking: 0.03,
    });

    // Panoramic 316x92 illustrated panel (exact blueprint y=158..250)
    const artX = cx + 6;
    const artY = cy + 18;
    if (lead.artwork === 'hero_black_friday') {
      drawHeroBlackFriday(c.surface, artX, artY, artW, artH, onArtCheck);
    } else if (lead.artwork === 'hero_st_petersburg') {
      drawHeroStPetersburg(c.surface, artX, artY, artW, artH, onArtCheck);
    } else {
      drawHeroUnHunger(c.surface, artX, artY, artW, artH, onArtCheck);
    }
    c.surface.frame(artX, artY, artW, artH, 1, PALETTE.ruleDark);

    // Single-line commanding headline (y=252.5..269)
    c.fit(lead.headline, cx + 6, cy + 112.5, artW, 16.5, {
      maxSize: 14.6,
      minSize: 12.0,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.9,
      vCenter: true,
    });

    // Two-line factual subline (y=271..294)
    c.fit(lead.deck, cx + 6, cy + 131.0, artW, 23.0, {
      maxSize: 9.6,
      minSize: 8.6,
      maxLines: 2,
      lineHeight: 1.2,
      color: PALETTE.inkMid,
      weight: 1.05,
    });

    // Source line cleanly inside card bottom border (y=295.4..304.6 < 306)
    c.fit(lead.credit, cx + 6, cy + 155.2, artW, 9.4, {
      maxSize: 8.2,
      minSize: 7.4,
      maxLines: 1,
      color: PALETTE.inkMuted,
      weight: 1.0,
      vCenter: true,
    });
  }
}

// ----------------------------------------------------------------------------
// Band 4 (y=310..510): 14 Illustrated Reports + Beat Coverage Summary (3x5)
// ----------------------------------------------------------------------------
function composeIllustratedGridBand(c: SheetComposer): void {
  const { x0, w, band4 } = SHEET_GRID;
  const gridY = band4.y + 11; // 321..510
  const cols = 5;
  const rows = 3;
  const cellW = 196;
  const cellH = 61;
  const gx = 4;
  const gy = 3;

  c.checked(
    `FEATURED ILLUSTRATED REPORTS — ${SCENE_REPORTS.length} SCENES • ${c.audit.activeBeats} BEATS`,
    x0,
    band4.y,
    w,
    { size: 9.4, color: PALETTE.navy, weight: 1.7, tracking: 0.03 },
  );

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const idx = r * cols + col;
      const cx = x0 + col * (cellW + gx);
      const cy = gridY + r * (cellH + gy);

      if (idx === 14) {
        paintBeatCoverageCard(c, cx, cy, cellW, cellH);
        continue;
      }

      const item = SCENE_REPORTS[idx];
      if (!item) continue;
      const zone = ZONE_REGISTRY[item.zone];

      c.surface.rect(cx, cy, cellW, cellH, PALETTE.card);
      c.surface.frame(cx, cy, cellW, cellH, 0.85, PALETTE.rule);
      c.surface.rect(cx, cy, cellW, 2, zone.color);

      // Right-aligned status pill + short region code tag on left
      const pillW = c.pillRight(item.tier, cx + cellW - 4.5, cy + 2.8, 7.2, 9.8);
      c.checked(item.zone, cx + 5, cy + 3.6, cellW - pillW - 14, {
        size: 8.2,
        color: zone.color,
        weight: 1.65,
        tracking: 0.02,
      });

      // 42x42 illustrated square (exact rev-2 offset cy+15.5)
      const sx = cx + 5;
      const sy = cy + 15.5;
      c.surface.rect(sx, sy, 42, 42, PALETTE.paperAlt);
      drawSmallScene(c.surface, item.artwork, sx, sy, 42, zone.color);
      c.surface.frame(sx, sy, 42, 42, 0.8, PALETTE.ruleDark);

      // 2-line headline + 2-line factual summary inside 139px column
      c.fit(item.headline, cx + 52, cy + 15.0, 139, 23.2, {
        maxSize: 10.2,
        minSize: 8.6,
        maxLines: 2,
        lineHeight: 1.14,
        color: PALETTE.ink,
        weight: 1.6,
      });

      c.fit(item.summary, cx + 52, cy + 39.2, 139, 19.8, {
        maxSize: 8.4,
        minSize: 7.4,
        maxLines: 2,
        lineHeight: 1.14,
        color: PALETTE.inkMid,
        weight: 1.05,
      });
    }
  }
}

function paintBeatCoverageCard(
  c: SheetComposer,
  cx: number,
  cy: number,
  cellW: number,
  cellH: number,
): void {
  c.cardBox(cx, cy, cellW, cellH, PALETTE.navy, 2, PALETTE.paperAlt, PALETTE.ruleDark);

  c.checked(`COVERAGE BY BEAT (${c.audit.activeBeats})`, cx + 6, cy + 3.4, cellW - 12, {
    size: 8.8,
    color: PALETTE.navy,
    weight: 1.7,
    tracking: 0.02,
  });
  c.surface.line(cx + 6, cy + 13.0, cx + cellW - 6, cy + 13.0, 0.7, PALETTE.ruleDark, 0.55);

  const topY = cy + 14.2;
  const rowH = (cellH - 14.2 - 2.0) / 5;
  const colW = (cellW - 12 - 6) / 2;

  for (let i = 0; i < BEAT_SEQUENCE.length; i++) {
    const bk = BEAT_SEQUENCE[i];
    const desc = BEAT_REGISTRY[bk];
    const count = c.audit.beatTally[bk];
    const colIdx = i < 5 ? 0 : 1;
    const rowIdx = i % 5;
    const bx = cx + 6 + colIdx * (colW + 6);
    const by = topY + rowIdx * rowH;

    c.surface.circle(bx + 2.0, by + rowH * 0.5, 1.75, desc.color);
    c.fit(desc.label, bx + 6.0, by, colW - 20, rowH, {
      maxSize: 7.5,
      minSize: 6.4,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.15,
      vCenter: true,
    });
    c.checked(String(count), bx + colW - 1.5, by + (rowH - 7.6) * 0.5, 14, {
      size: 7.6,
      color: desc.color,
      weight: 1.7,
      align: 'right',
    });
  }
}

// ----------------------------------------------------------------------------
// Band 5 (y=515..941): Two-Column World Desk (Left 380px + Right 608px)
// ----------------------------------------------------------------------------
function composeWorldDeskBand(c: SheetComposer): void {
  paintWorldMapSection(c);
  paintZonePillsSection(c);
  paintDateCheckSection(c);
  paintDeskDataCardsSection(c);
  paintWireBriefsSection(c);
  paintAlsoOnSection(c);
  paintEpistemicAuditSection(c);
}

// 5L-A (y=515..619): Equirectangular World Map (368x87px) + 12 Numbered Pins
function paintWorldMapSection(c: SheetComposer): void {
  const colX = SHEET_GRID.x0;
  const colW = SHEET_GRID.band5.leftW;
  const secY = SHEET_GRID.band5.y;

  c.checked(`WORLD MAP — ${c.audit.activeZones} REGIONS`, colX + 2, secY + 1.4, colW - 4, {
    size: 9.4,
    color: PALETTE.navy,
    weight: 1.65,
    tracking: 0.02,
  });

  const mapX = colX + 6; // 20
  const mapY = secY + 14; // 529..616 (exact 87px tall)
  const mapW = 368;
  const mapH = 87;

  c.surface.rect(mapX, mapY, mapW, mapH, PALETTE.mapSea);
  c.surface.clipRegion(mapX + 1, mapY + 1, mapW - 2, mapH - 2, () => {
    for (const lat of [-30, 0, 30, 60]) {
      const [, gy] = mapEquirect(0, lat, mapX, mapY, mapW, mapH);
      c.surface.line(mapX, gy, mapX + mapW, gy, 0.6, PALETTE.white, 0.35);
    }
    for (const lon of [-120, -60, 0, 60, 120]) {
      const [gx] = mapEquirect(lon, 0, mapX, mapY, mapW, mapH);
      c.surface.line(gx, mapY, gx, mapY + mapH, 0.6, PALETTE.white, 0.35);
    }

    for (const poly of WORLD_LANDMASSES) {
      const pts: Vec2[] = poly.map(([lon, lat]) => mapEquirect(lon, lat, mapX, mapY, mapW, mapH));
      c.surface.polygon(pts, PALETTE.mapLand);
      c.surface.polyline(pts, 0.7, PALETTE.mapLandStroke, 0.85, true);
    }

    // 12 numbered region pins — count centered directly on (px, py)
    for (const z of ZONE_SEQUENCE) {
      const info = ZONE_REGISTRY[z];
      const count = c.audit.zoneTally[z];
      const [px, py] = mapEquirect(info.lon, info.lat, mapX, mapY, mapW, mapH);
      const pinR = count >= 5 ? 6.4 : 5.6;
      c.surface.circle(px, py, pinR + 1.0, PALETTE.white);
      c.surface.circle(px, py, pinR, info.color);
      c.checked(String(count), px, py - 3.6, 16, {
        size: 7.4,
        color: PALETTE.white,
        weight: 1.75,
        align: 'center',
      });
    }
  });
  c.surface.frame(mapX, mapY, mapW, mapH, 1, PALETTE.ruleDark);
}

// 5L-B (y=623..699): 12 Short-Label Region Pills (3 cols x 4 rows)
function paintZonePillsSection(c: SheetComposer): void {
  const colX = SHEET_GRID.x0;
  const colW = SHEET_GRID.band5.leftW;

  c.checked(
    `STORIES BY REGION (${c.audit.activeZones} REGIONS • ${c.audit.storyCount} TOTAL)`,
    colX + 2,
    623.6,
    colW - 4,
    { size: 9.2, color: PALETTE.navy, weight: 1.65, tracking: 0.02 },
  );

  const gridX = colX + 2;
  const gridW = colW - 4;
  const cols = 3;
  const rows = 4;
  const gapX = 4;
  const gapY = 2.6;
  const pillW = (gridW - gapX * (cols - 1)) / cols;
  const topY = 635.6;
  const pillH = (698.6 - topY - gapY * (rows - 1)) / rows; // 13.8px

  for (let i = 0; i < ZONE_SEQUENCE.length; i++) {
    const z = ZONE_SEQUENCE[i];
    const info = ZONE_REGISTRY[z];
    const count = c.audit.zoneTally[z];
    const px = gridX + (i % cols) * (pillW + gapX);
    const py = topY + Math.floor(i / cols) * (pillH + gapY);

    c.surface.roundRect(px, py, pillW, pillH, 3, PALETTE.paperAlt);
    c.surface.roundFrame(px, py, pillW, pillH, 3, 0.85, PALETTE.rule);
    c.surface.circle(px + 6.5, py + pillH * 0.5, 2.5, info.color);

    c.fit(z, px + 12.0, py + 1.0, pillW - 28, pillH - 2.0, {
      maxSize: 8.6,
      minSize: 7.4,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.35,
      vCenter: true,
    });
    c.checked(String(count), px + pillW - 5, py + (pillH - 9.0) * 0.5, 16, {
      size: 9.0,
      color: info.color,
      weight: 1.75,
      align: 'right',
    });
  }
}

// 5L-C (y=703..812): DATE CHECK with 5 Named Pre-27 Nov Exclusions + 5-Tier Key
function paintDateCheckSection(c: SheetComposer): void {
  const colX = SHEET_GRID.x0;
  const colW = SHEET_GRID.band5.leftW;
  const boxY = 703;
  const boxH = 109;
  const rightEdge = colX + colW;

  c.surface.rect(colX, boxY, colW, boxH, PALETTE.dateTint);
  c.surface.frame(colX, boxY, colW, boxH, 1, PALETTE.ruleDark);
  c.surface.rect(colX, boxY, 4, boxH, PALETTE.navy);

  const innerX = colX + 9;
  const innerW = rightEdge - innerX - 6;

  c.checked('DATE CHECK • FRI 27 NOV 2026 ONLY', innerX, boxY + 4.2, innerW, {
    size: 9.8,
    color: PALETTE.navy,
    weight: 1.7,
    tracking: 0.03,
  });
  c.surface.line(innerX, boxY + 16.4, rightEdge - 6, boxY + 16.4, 0.8, PALETTE.ruleDark, 0.55);

  c.fit(
    `All ${c.audit.storyCount} stories occurred/first reported Fri 27 Nov; estimates [EST].`,
    innerX,
    boxY + 18.0,
    innerW,
    11.0,
    {
      maxSize: 9.0,
      minSize: 7.8,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.2,
      vCenter: true,
    },
  );

  c.checked('EXCLUDED BY NAME (PRE-27 NOV):', innerX, boxY + 31.4, innerW, {
    size: 8.5,
    color: PALETTE.crimson,
    weight: 1.65,
  });

  for (let i = 0; i < PRE_FRIDAY_EXCLUSIONS.length; i++) {
    c.fit(`• ${PRE_FRIDAY_EXCLUSIONS[i]}`, innerX + 2, boxY + 41.6 + i * 10.0, innerW - 4, 9.8, {
      maxSize: 8.4,
      minSize: 7.2,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.05,
      vCenter: true,
    });
  }

  let cursorX = innerX;
  const keyY = boxY + 95.2;
  for (const tier of TIER_SEQUENCE) {
    cursorX += c.pillLeft(tier, cursorX, keyY, 7.5, 10.4) + 4.2;
  }
  c.fit('[EST]=est./fcst', cursorX + 1.5, keyY + 1.0, Math.max(30, rightEdge - 6 - cursorX - 1.5), 8.6, {
    maxSize: 7.6,
    minSize: 6.6,
    maxLines: 1,
    color: PALETTE.ink,
    weight: 1.1,
    vCenter: true,
  });
}

// 5L-D (y=816..941): Three Stacked Friday Data Cards (3 x 39px, gap 4px)
function paintDeskDataCardsSection(c: SheetComposer): void {
  const colX = SHEET_GRID.x0;
  const colW = SHEET_GRID.band5.leftW;
  const startY = 816;
  const cardH = 39;
  const gapY = 4;

  for (let i = 0; i < DESK_DATA_CARDS.length; i++) {
    const card = DESK_DATA_CARDS[i];
    const cy = startY + i * (cardH + gapY);

    c.cardBox(colX, cy, colW, cardH, PALETTE.navy, 2);

    c.checked(card.heading, colX + 7, cy + 4.0, colW - 14, {
      size: 9.0,
      color: PALETTE.navy,
      weight: 1.7,
      tracking: 0.03,
    });

    c.fit(card.rowA, colX + 7, cy + 14.6, colW - 14, 10.8, {
      maxSize: 9.2,
      minSize: 8.6,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.2,
      vCenter: true,
    });

    c.fit(card.rowB, colX + 7, cy + 26.2, colW - 14, 10.8, {
      maxSize: 9.2,
      minSize: 8.6,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.2,
      vCenter: true,
    });
  }
}

// 5R-A/B (y=515..763): Eyebrow + 12 Featured Wire Brief Cards (6x2, 302x37px)
function paintWireBriefsSection(c: SheetComposer): void {
  const x0 = SHEET_GRID.band5.rightX;
  const colW = SHEET_GRID.band5.rightW;
  const secY = SHEET_GRID.band5.y;

  c.checked(
    `GLOBAL WIRE BRIEFS — ${DESK_BRIEFS.length} STORIES • ALL ${c.audit.activeZones} REGIONS`,
    x0,
    secY + 0.4,
    colW,
    { size: 9.2, color: PALETTE.navy, weight: 1.65, tracking: 0.03 },
  );

  const gridY = secY + 11; // 526..763
  const cols = 2;
  const cellW = 302;
  const cellH = 37;
  const gx = 4;
  const gy = 3;

  for (let i = 0; i < DESK_BRIEFS.length; i++) {
    const brief = DESK_BRIEFS[i];
    const cx = x0 + (i % cols) * (cellW + gx);
    const cy = gridY + Math.floor(i / cols) * (cellH + gy);
    const zone = ZONE_REGISTRY[brief.zone];
    const beat = BEAT_REGISTRY[brief.beat];

    c.cardBox(cx, cy, cellW, cellH, zone.color, 1.8);

    drawBeatIcon(c.surface, brief.beat, cx + 9.5, cy + 7.8, zone.color);
    const pillW = c.pillRight(brief.tier, cx + cellW - 4.5, cy + 2.8, 7.2, 10.0);
    const meta = `${brief.zone} • ${beat.label.toUpperCase()}`;
    c.checked(meta, cx + 17, cy + 3.8, cellW - pillW - 26, {
      size: 8.3,
      color: zone.color,
      weight: 1.55,
      tracking: 0.02,
    });

    c.fit(brief.headline, cx + 6, cy + 14.8, cellW - 12, 11.6, {
      maxSize: 10.4,
      minSize: 8.6,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.65,
      vCenter: true,
    });

    c.fit(brief.summary, cx + 6, cy + 26.8, cellW - 12, 9.6, {
      maxSize: 8.5,
      minSize: 7.4,
      maxLines: 1,
      color: PALETTE.inkMid,
      weight: 1.0,
      vCenter: true,
    });
  }
}

// 5R-C (y=768..912): Framed "ALSO ON FRIDAY 27 NOVEMBER" Compact 11-Story Panel
function paintAlsoOnSection(c: SheetComposer): void {
  const x0 = SHEET_GRID.band5.rightX;
  const colW = SHEET_GRID.band5.rightW;
  const boxY = 768;
  const boxH = 144;
  const hdrH = 15.5;

  c.surface.rect(x0, boxY, colW, boxH, PALETTE.card);
  c.surface.rect(x0 + 1, boxY + 2, colW - 2, hdrH, HEADER_TINT);
  c.surface.line(x0 + 1, boxY + 2 + hdrH, x0 + colW - 1, boxY + 2 + hdrH, 0.7, PALETTE.ruleDark, 0.65);

  c.checked(
    `ALSO ON FRIDAY 27 NOVEMBER — ${DIGEST_LINES.length} MORE STORIES`,
    x0 + 7,
    boxY + 5.0,
    colW - 14,
    { size: 9.2, color: PALETTE.navy, weight: 1.7, tracking: 0.03 },
  );

  const listTop = boxY + 18.2; // 786.2
  const rowH = 11.3; // 11 * 11.3 = 124.3 -> 910.5 inside 912

  for (let i = 0; i < DIGEST_LINES.length; i++) {
    const item = DIGEST_LINES[i];
    const rowY = listTop + i * rowH;
    const zone = ZONE_REGISTRY[item.zone];

    if (i % 2 === 1) {
      c.surface.rect(x0 + 1, rowY, colW - 2, rowH, PALETTE.paperAlt);
    }

    c.checked(item.zone, x0 + 6, rowY + 1.6, 50, {
      size: 8.2,
      color: zone.color,
      weight: 1.65,
      tracking: 0.01,
    });

    const pillW = c.pillRight(item.tier, x0 + colW - 5, rowY + 0.7, 7.0, 9.8);
    const textX = x0 + 58;
    const textW = colW - 58 - pillW - 11; // >=480px so every row renders crisp at scaleX=1.0
    c.fit(item.line, textX, rowY, textW, rowH, {
      maxSize: 9.0,
      minSize: 8.0,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.05,
      vCenter: true,
    });
  }

  c.surface.frame(x0, boxY, colW, boxH, 1, PALETTE.ruleDark);
  c.surface.rect(x0, boxY, colW, 2, PALETTE.navy);
}

// 5R-D (y=916..941): Two-Line Epistemic Status Audit Bar (>= 8.0px crisp type)
function paintEpistemicAuditSection(c: SheetComposer): void {
  const x0 = SHEET_GRID.band5.rightX;
  const colW = SHEET_GRID.band5.rightW;
  const barY = 916;
  const barH = 25;

  c.cardBox(x0, barY, colW, barH, PALETTE.navy, 2, PALETTE.paperAlt, PALETTE.ruleDark);

  c.checked(
    `EPISTEMIC STATUS AUDIT (${c.audit.storyCount} STORIES • ESTIMATES LABELLED [EST]):`,
    x0 + 7,
    barY + 3.1,
    colW - 14,
    { size: 8.0, color: PALETTE.navy, weight: 1.65, tracking: 0.02 },
  );

  const segments: readonly { readonly tier: EpistemicTier; readonly text: string }[] = [
    { tier: 'OFFICIAL', text: `${c.audit.tierTally.OFFICIAL} OFFICIAL` },
    { tier: 'CONFIRMED', text: `${c.audit.tierTally.CONFIRMED} CONFIRMED` },
    { tier: 'REPORTED', text: `${c.audit.tierTally.REPORTED} REPORTED` },
    { tier: 'FORECAST', text: `${c.audit.tierTally.FORECAST} FORECAST [EST]` },
    { tier: 'CLAIM', text: `${c.audit.tierTally.CLAIM} CLAIM` },
  ];

  const rowY = barY + 14.2;
  let curX = x0 + 9;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    c.surface.circle(curX + 2.2, rowY + 3.9, 2.2, TIER_COLORS[seg.tier]);
    const w = c.checked(seg.text, curX + 7.2, rowY, 140, {
      size: 8.2,
      color: PALETTE.ink,
      weight: 1.5,
      tracking: 0.02,
    });
    curX += 7.2 + w + 26;
  }
}

// ----------------------------------------------------------------------------
// Band 6 (y=945..987): UTC Chronological Timeline (6 Nodes, 996x42px)
// ----------------------------------------------------------------------------
function composeUtcTimelineBand(c: SheetComposer): void {
  const { x0, w, band6 } = SHEET_GRID;
  const tlY = band6.y;
  const tlH = band6.h;

  c.surface.rect(x0, tlY, w, tlH, PALETTE.paperAlt);
  c.surface.frame(x0, tlY, w, tlH, 1, PALETTE.rule);

  // Tinted top header bar cleanly separating title from UTC timestamps
  c.surface.rect(x0 + 4, tlY + 1, w - 5, 9.6, HEADER_TINT);
  c.surface.line(x0 + 4, tlY + 10.6, x0 + w - 1, tlY + 10.6, 0.7, PALETTE.rule);
  c.surface.rect(x0, tlY, 4, tlH, PALETTE.navy);

  c.checked('FRIDAY 27 NOV 2026 — THE DAY IN UTC', x0 + 10, tlY + 1.8, 420, {
    size: 8.2,
    color: PALETTE.navy,
    weight: 1.7,
    tracking: 0.03,
  });
  c.checked('Times approximate where marked *', x0 + w - 8, tlY + 2.0, 260, {
    size: 7.9,
    color: PALETTE.inkMuted,
    weight: 1.05,
    align: 'right',
  });

  const axisX0 = 90;
  const axisX1 = 934;
  const axisY = tlY + 25.8;
  c.surface.line(axisX0, axisY, axisX1, axisY, 1.3, PALETTE.ruleDark);

  const count = UTC_CHRONOLOGY.length;
  const stepX = count > 1 ? (axisX1 - axisX0) / (count - 1) : 0;

  for (let i = 0; i < count; i++) {
    const stop = UTC_CHRONOLOGY[i];
    const nx = axisX0 + i * stepX;
    const col = ZONE_REGISTRY[stop.zone].color;

    c.checked(stop.utc, nx, tlY + 12.1, 120, {
      size: 8.2,
      color: PALETTE.ink,
      weight: 1.7,
      align: 'center',
    });

    c.surface.circle(nx, axisY, 3.2, col);
    c.surface.circle(nx, axisY, 1.35, PALETTE.white);

    c.fit(stop.caption, nx - 74, tlY + 30.8, 148, 9.6, {
      maxSize: 8.4,
      minSize: 7.8,
      maxLines: 1,
      color: PALETTE.inkMid,
      weight: 1.2,
      align: 'center',
      vCenter: true,
    });
  }
}

// ----------------------------------------------------------------------------
// Band 7 (y=991..1020): Editorial Footer (Tier-1 Credits & Programmatic Totals)
// ----------------------------------------------------------------------------
function composeFooterBand(c: SheetComposer): void {
  const { x0, w, band7 } = SHEET_GRID;
  const y0 = band7.y;

  c.surface.rect(x0, y0, w, 1.5, PALETTE.ink);

  const credits =
    'Sources: AP, Reuters, BBC, NPR, Bloomberg, Meduza, Kyiv Post, Guardian, NRF, Adobe, UN FAO/WFP, BoM, Microsoft (Fri 27 Nov 2026). [EST] = forecast/estimate; [CLAIM] = disputed/attributed.';
  c.fit(credits, x0, y0 + 3.8, w, 11.4, {
    maxSize: 9.4,
    minSize: 8.0,
    maxLines: 1,
    color: PALETTE.ink,
    weight: 1.15,
    vCenter: true,
  });

  const totals =
    `FRIDAY, 27 NOVEMBER 2026 • ${c.audit.storyCount} STORIES • ${c.audit.activeZones} REGIONS • ` +
    `${c.audit.sceneCount} SCENES (${LEAD_TRIPTYCH.length} BIG + ${SCENE_REPORTS.length} SMALL) • ` +
    `${c.audit.activeBeats} BEATS • ${c.audit.tierTally.FORECAST} FORECAST • ${c.audit.tierTally.CLAIM} CLAIM • ` +
    `ESTIMATES LABELLED [EST]`;
  c.fit(totals, x0, y0 + 16.4, w, 11.2, {
    maxSize: 9.0,
    minSize: 8.0,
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
  const audit = tallyEdition();
  const surface = new RasterSurface(CANVAS_W, CANVAS_H, PALETTE.paper);
  const composer = new SheetComposer(surface, audit);

  composeMastheadBand(composer);
  composeKeyNumbersBand(composer);
  composeHeroTriptychBand(composer);
  composeIllustratedGridBand(composer);
  composeWorldDeskBand(composer);
  composeUtcTimelineBand(composer);
  composeFooterBand(composer);

  return { surface, audit, clipped: composer.clipCount };
}

function runCli(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'entry.png');

  const { surface, audit, clipped } = buildFrontPage();
  const pngBytes = encodePng24(surface.width, surface.height, surface.buffer);
  fs.writeFileSync(outPath, pngBytes);

  const zoneLine = ZONE_SEQUENCE.map((z) => `${z}=${audit.zoneTally[z]}`).join(', ');
  const beatLine = BEAT_SEQUENCE.map((b) => `${b}=${audit.beatTally[b]}`).join(', ');
  const auditLine =
    `bands=7, stories=${audit.storyCount}, regions=${audit.activeZones}, scenes=${audit.sceneCount}, ` +
    `beats=${audit.activeBeats}, briefs=${audit.briefCount}, also_on=${audit.digestCount}, ` +
    `official=${audit.tierTally.OFFICIAL}, confirmed=${audit.tierTally.CONFIRMED}, ` +
    `reported=${audit.tierTally.REPORTED}, forecast=${audit.tierTally.FORECAST}, ` +
    `claim=${audit.tierTally.CLAIM}, estimates_labelled=${audit.labelledEstimates}, clipped=${clipped}`;

  process.stdout.write(
    `Rendered ${outPath}: ${surface.width}x${surface.height} PNG, ${pngBytes.length} bytes\n` +
      `${auditLine}\n` +
      `Regions: ${zoneLine}\n` +
      `Beats: ${beatLine}\n`,
  );
}

runCli();
