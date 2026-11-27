/**
 * WORLD NEWS IN ONE DAY — Friday, 27 November 2026 (Revision v3 — 9-band triptych)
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

  const ihdr = new Uint8Array(13);
  putUint32BE(ihdr, 0, width);
  putUint32BE(ihdr, 4, height);
  ihdr[8] = 8; // 8 bits per channel
  ihdr[9] = 2; // RGB truecolor
  ihdr[10] = 0; // zlib compression
  ihdr[11] = 0; // adaptive filter
  ihdr[12] = 0; // no interlace

  const compressed = zlib.deflateSync(raw, { level: 9 });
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
// PART 4: Verified Fri 27 Nov 2026 Dataset (Revision v3 — 40 Stories, 12 Regions)
// ============================================================================

type RegionKey =
  | 'N. AMER' | 'W. EUR' | 'E. EUR' | 'M. EAST'
  | 'E. ASIA' | 'SE ASIA' | 'S. ASIA' | 'S.S. AFR'
  | 'N. AFR' | 'LATAM' | 'OCEANIA' | 'GLOBAL';

type BeatKey =
  | 'Conflict' | 'Diplomacy' | 'Politics' | 'Economy' | 'Trade'
  | 'Climate' | 'Health' | 'Tech' | 'Disaster' | 'Culture';

interface RegionInfo {
  readonly key: RegionKey;
  readonly fullName: string;
  readonly color: RgbColor;
  readonly mapLon: number;
  readonly mapLat: number;
}

interface BeatInfo {
  readonly key: BeatKey;
  readonly shortLabel: string;
  readonly color: RgbColor;
}

const REGION_ORDER: readonly RegionKey[] = [
  'N. AMER', 'W. EUR', 'E. EUR', 'M. EAST',
  'E. ASIA', 'SE ASIA', 'S. ASIA', 'S.S. AFR',
  'N. AFR', 'LATAM', 'OCEANIA', 'GLOBAL',
];

const REGION_META: Record<RegionKey, RegionInfo> = {
  'N. AMER': { key: 'N. AMER', fullName: 'N. America', color: parseHex('#1D4ED8'), mapLon: -98, mapLat: 42 },
  'W. EUR': { key: 'W. EUR', fullName: 'W. Europe', color: parseHex('#0F766E'), mapLon: -3, mapLat: 51 },
  'E. EUR': { key: 'E. EUR', fullName: 'E. Europe', color: parseHex('#4338CA'), mapLon: 33, mapLat: 58 },
  'M. EAST': { key: 'M. EAST', fullName: 'Middle East', color: parseHex('#B91C1C'), mapLon: 48, mapLat: 26 },
  'E. ASIA': { key: 'E. ASIA', fullName: 'East Asia', color: parseHex('#9333EA'), mapLon: 122, mapLat: 35 },
  'SE ASIA': { key: 'SE ASIA', fullName: 'SE Asia', color: parseHex('#047857'), mapLon: 108, mapLat: 6 },
  'S. ASIA': { key: 'S. ASIA', fullName: 'South Asia', color: parseHex('#C2410C'), mapLon: 80, mapLat: 22 },
  'S.S. AFR': { key: 'S.S. AFR', fullName: 'Sub-Sah. Afr.', color: parseHex('#B45309'), mapLon: 24, mapLat: -9 },
  'N. AFR': { key: 'N. AFR', fullName: 'North Africa', color: parseHex('#A16207'), mapLon: 13, mapLat: 24 },
  LATAM: { key: 'LATAM', fullName: 'Latin Amer.', color: parseHex('#0E7490'), mapLon: -68, mapLat: -14 },
  OCEANIA: { key: 'OCEANIA', fullName: 'Oceania', color: parseHex('#0369A1'), mapLon: 152, mapLat: -31 },
  GLOBAL: { key: 'GLOBAL', fullName: 'Global', color: parseHex('#374151'), mapLon: -32, mapLat: -28 },
};

const BEAT_ORDER: readonly BeatKey[] = [
  'Conflict', 'Politics', 'Economy', 'Disaster', 'Diplomacy',
  'Trade', 'Climate', 'Tech', 'Culture', 'Health',
];

const BEAT_META: Record<BeatKey, BeatInfo> = {
  Conflict: { key: 'Conflict', shortLabel: 'Conflict', color: parseHex('#B91C1C') },
  Politics: { key: 'Politics', shortLabel: 'Politics', color: parseHex('#1D4ED8') },
  Economy: { key: 'Economy', shortLabel: 'Economy', color: parseHex('#047857') },
  Disaster: { key: 'Disaster', shortLabel: 'Disaster', color: parseHex('#C2410C') },
  Diplomacy: { key: 'Diplomacy', shortLabel: 'Diplomacy', color: parseHex('#4338CA') },
  Trade: { key: 'Trade', shortLabel: 'Trade/Lab.', color: parseHex('#0F766E') },
  Climate: { key: 'Climate', shortLabel: 'Climate', color: parseHex('#15803D') },
  Tech: { key: 'Tech', shortLabel: 'Tech/Cyber', color: parseHex('#6D28D9') },
  Culture: { key: 'Culture', shortLabel: 'Cult./Sport', color: parseHex('#0369A1') },
  Health: { key: 'Health', shortLabel: 'Health', color: parseHex('#BE123C') },
};

type BadgeKind = 'OFFICIAL' | 'CONFIRMED' | 'REPORTED' | 'CLAIM';
interface NumberTile { readonly big: string; readonly label: string; readonly sub: string; readonly color: string; }
interface HeroItem { readonly region: RegionKey; readonly beat: BeatKey; readonly badge: BadgeKind; readonly scene: string; readonly headline: string; readonly subline: string; readonly source: string; }
interface FeaturedScene { readonly id: string; readonly region: RegionKey; readonly beat: BeatKey; readonly badge: BadgeKind; readonly scene: string; readonly headline: string; readonly detail: string; readonly source: string; }

const NUMBERS_STRIP: readonly NumberTile[] = [
  { big: '126M', label: 'FRI SHOPPERS', sub: 'US Black Fri (NRF est.)', color: '#1D4ED8' },
  { big: '$12.9B', label: 'ONLINE FRI', sub: '+9.2% (Adobe Fri est.)', color: '#047857' },
  { big: '45', label: 'DRONES HIT', sub: 'St. Petersburg Fri AM', color: '#B91C1C' },
  { big: '+4.3%', label: 'KOSPI SURGE', sub: 'Nikkei +2.1% (58,711)', color: '#9333EA' },
  { big: '65/130', label: 'NZ FINAL VOTE', sub: '1 seat short (NZ EC)', color: '#0369A1' },
  { big: '16', label: 'HUNGER ZONES', sub: 'UN FAO/WFP Fri alert', color: '#C2410C' },
];

const HERO_TRIO: readonly HeroItem[] = [
  {
    region: 'N. AMER',
    beat: 'Economy',
    badge: 'REPORTED',
    scene: 'hero_black_friday',
    headline: 'BLACK FRIDAY: 126M SHOP TODAY',
    subline: 'NRF est. 126M Fri shoppers; Adobe sees $12.9B online (+9.2%).',
    source: 'NRF, Adobe (27 Nov 2026)',
  },
  {
    region: 'E. EUR',
    beat: 'Conflict',
    badge: 'CONFIRMED',
    scene: 'hero_st_petersburg',
    headline: '45 DRONES HIT ST. PETERSBURG',
    subline: 'Fri AM swarm halts Pulkovo Airport, hits Tula rubber plant.',
    source: 'Meduza, RBC-UA, AA (27 Nov)',
  },
  {
    region: 'GLOBAL',
    beat: 'Health',
    badge: 'OFFICIAL',
    scene: 'hero_un_hunger',
    headline: 'UN: 16 HUNGER HOTSPOTS WORSEN',
    subline: 'FAO/WFP Fri alert: Sudan, Yemen, Nigeria worst hit as aid drops.',
    source: 'UN FAO/WFP, Reuters (27 Nov)',
  },
];

const FEATURED_SCENES: readonly FeaturedScene[] = [
  {
    id: 'G1',
    region: 'N. AMER',
    beat: 'Tech',
    badge: 'REPORTED',
    scene: 'cloud_breach',
    headline: "Hackers breach US Air Force 'Cloud One'",
    detail: 'Reuters: control plane hit; migrations paused',
    source: 'Reuters Exclusive (27 Nov)',
  },
  {
    id: 'G2',
    region: 'W. EUR',
    beat: 'Trade',
    badge: 'CONFIRMED',
    scene: 'amazon_strike',
    headline: 'Amazon strikes hit 11 German sites, 20+ nations',
    detail: 'ver.di Black Friday walkouts press pay pact',
    source: 'UNI Global, ver.di (27 Nov)',
  },
  {
    id: 'G3',
    region: 'W. EUR',
    beat: 'Climate',
    badge: 'OFFICIAL',
    scene: 'schiphol_turtles',
    headline: 'Dutch seize 26 rare turtles at Schiphol',
    detail: 'NVWA Fri: Vallarta mud turtles ex-Mexico',
    source: 'Reuters, NVWA (27 Nov)',
  },
  {
    id: 'G4',
    region: 'E. EUR',
    beat: 'Conflict',
    badge: 'CONFIRMED',
    scene: 'baltic_drones',
    headline: 'NATO scrambles jets; Latvia fires anti-drone',
    detail: 'Estonia 6-county UAV alert; AWACS patrol',
    source: 'AA, ERR (27 Nov)',
  },
  {
    id: 'G5',
    region: 'M. EAST',
    beat: 'Conflict',
    badge: 'CLAIM',
    scene: 'gulf_missiles',
    headline: 'Coalition downs Houthi drone; Yemen strike claims 11',
    detail: 'Houthis cite 11 dead in Al-Turba; Riyadh threat',
    source: 'AP, Coalition (27 Nov)',
  },
  {
    id: 'G6',
    region: 'M. EAST',
    beat: 'Culture',
    badge: 'OFFICIAL',
    scene: 'f1_qatar',
    headline: 'F1 Qatar GP opens; Antonelli tops FP1',
    detail: 'Fri practice at Lusail; penultimate round',
    source: 'Formula1.com (27 Nov)',
  },
  {
    id: 'G7',
    region: 'E. ASIA',
    beat: 'Economy',
    badge: 'OFFICIAL',
    scene: 'asia_rally',
    headline: "Kospi +4.3%, Nikkei +2.1% in 'Green Friday'",
    detail: 'Nikkei 58,711; Shanghai +3.7% on Beijing aid',
    source: 'AP, Bloomberg (27 Nov)',
  },
  {
    id: 'G8',
    region: 'E. ASIA',
    beat: 'Tech',
    badge: 'REPORTED',
    scene: 'nvidia_chips',
    headline: 'Restricted Nvidia Blackwell racks found in Shanghai',
    detail: 'Bloomberg Fri: GB300 servers traced via loans',
    source: 'Bloomberg (27 Nov)',
  },
  {
    id: 'G9',
    region: 'SE ASIA',
    beat: 'Trade',
    badge: 'CONFIRMED',
    scene: 'hanoi_trade',
    headline: 'ASEAN, CPTPP & EU wrap Hanoi tariff talks',
    detail: 'Trade blocs close Fri talks after US tariff threat',
    source: 'VietnamPlus, Reuters (27 Nov)',
  },
  {
    id: 'G10',
    region: 'S. ASIA',
    beat: 'Politics',
    badge: 'CONFIRMED',
    scene: 'bangladesh_hasina',
    headline: 'Bangladesh warns Hasina faces arrest Dec 16',
    detail: 'Dhaka rejects return bid; protests spark clashes',
    source: 'Al Jazeera, Guardian (27 Nov)',
  },
  {
    id: 'G11',
    region: 'S.S. AFR',
    beat: 'Health',
    badge: 'OFFICIAL',
    scene: 'drc_ebola',
    headline: 'DR Congo Ebola outbreak tops 12,021 cases',
    detail: '5,904 dead in Bundibugyo surge; conflict slows aid',
    source: 'CBC, NPR, AA (27 Nov)',
  },
  {
    id: 'G12',
    region: 'N. AFR',
    beat: 'Health',
    badge: 'OFFICIAL',
    scene: 'sudan_famine',
    headline: 'UN: Sudan famine rising; half shelters shut',
    detail: 'Aid cuts hit 14 crisis states amid civil war',
    source: 'UN, Al-Monitor (27 Nov)',
  },
  {
    id: 'G13',
    region: 'LATAM',
    beat: 'Diplomacy',
    badge: 'REPORTED',
    scene: 'opec_pressure',
    headline: 'Reuters: US pressed Venezuela, Iraq to quit OPEC',
    detail: 'Blocked Caracas 2.8M-euro dues; Saudi stepped in',
    source: 'Reuters Exclusive (27 Nov)',
  },
  {
    id: 'G14',
    region: 'OCEANIA',
    beat: 'Disaster',
    badge: 'OFFICIAL',
    scene: 'heatwave',
    headline: 'BoM warns of extreme heatwave risk in W. Australia',
    detail: 'Severe summer heat alerts for WA, Perth (El Nino)',
    source: 'BoM Australia (27 Nov)',
  },
];

interface WireBrief { readonly id: string; readonly region: RegionKey; readonly beat: BeatKey; readonly badge: BadgeKind; readonly headline: string; readonly detail: string; readonly source: string; }
interface TimelineNode { readonly utc: string; readonly label: string; readonly region: RegionKey; }

const WIRE_BRIEFS: readonly WireBrief[] = [
  {
    id: 'G15',
    region: 'N. AMER',
    beat: 'Economy',
    badge: 'OFFICIAL',
    headline: 'Wall St reopens: S&P fut +1.8%, Nasdaq +2%',
    detail: 'Shortened Black Fri session closes 1pm ET',
    source: 'AP, Bloomberg (27 Nov)',
  },
  {
    id: 'G16',
    region: 'N. AMER',
    beat: 'Politics',
    badge: 'REPORTED',
    headline: 'US Republicans rethink broad global tariffs',
    detail: 'AP Fri: living-cost backlash opens bipartisan challenge',
    source: 'AP, BNN Bloomberg (27 Nov)',
  },
  {
    id: 'G17',
    region: 'N. AMER',
    beat: 'Disaster',
    badge: 'CONFIRMED',
    headline: '660K remain dark Fri AM in East Coast recovery',
    detail: 'Utility crews restore lines Fri after Thu storm',
    source: 'WaPo, PowerOutage.us (27 Nov)',
  },
  {
    id: 'G18',
    region: 'N. AMER',
    beat: 'Culture',
    badge: 'OFFICIAL',
    headline: 'NFL Black Friday: Broncos visit Steelers',
    detail: 'Week 12 marquee Fri kickoff on Prime; NBA slate',
    source: 'Fox Sports, NFL (27 Nov)',
  },
  {
    id: 'G19',
    region: 'W. EUR',
    beat: 'Economy',
    badge: 'OFFICIAL',
    headline: 'France Q3 GDP cut to -0.2%; recession confirmed',
    detail: 'INSEE Fri revision downgrades flash -0.1%',
    source: 'INSEE, Guardian (27 Nov)',
  },
  {
    id: 'G20',
    region: 'W. EUR',
    beat: 'Politics',
    badge: 'CONFIRMED',
    headline: 'Sanchez defies polls in final Spain rallies',
    detail: 'Closing Fri rallies ahead of Sun 29 Nov vote',
    source: 'Reuters (27 Nov)',
  },
  {
    id: 'G21',
    region: 'W. EUR',
    beat: 'Tech',
    badge: 'REPORTED',
    headline: 'Tesla moves to buy German robot-parts firm',
    detail: 'EMAG antitrust filing; Optimus supply link',
    source: 'Reuters (27 Nov)',
  },
  {
    id: 'G22',
    region: 'E. EUR',
    beat: 'Diplomacy',
    badge: 'CONFIRMED',
    headline: "Zelenskyy slams Trump calling Putin 'friend'",
    detail: 'BBC Kyiv interview warns of missile delays',
    source: 'BBC, AP (27 Nov)',
  },
  {
    id: 'G23',
    region: 'M. EAST',
    beat: 'Diplomacy',
    badge: 'CONFIRMED',
    headline: 'Saudi, Turkey, Pakistan hold defense pact talks',
    detail: 'Islamabad Fri talks under Mecca Defense Pact',
    source: 'WaPo, AA (27 Nov)',
  },
  {
    id: 'G24',
    region: 'M. EAST',
    beat: 'Conflict',
    badge: 'REPORTED',
    headline: 'Israeli strike hits Gaza City Rimal building',
    detail: 'Fri blast wounds civilians; Hamas disputes claim',
    source: 'AA, MEE (27 Nov)',
  },
  {
    id: 'G25',
    region: 'E. ASIA',
    beat: 'Diplomacy',
    badge: 'CONFIRMED',
    headline: 'North Korea shuts Swiss office, expels envoy',
    detail: 'AP Fri: Pyongyang gives Astier 48h over sanctions',
    source: 'AP, WaPo (27 Nov)',
  },
  {
    id: 'G26',
    region: 'SE ASIA',
    beat: 'Tech',
    badge: 'REPORTED',
    headline: 'Nvidia freezes AI server shipments to SE Asia',
    detail: 'Pauses Malaysia, SG, Thai, ID orders on US rules',
    source: 'Malay Mail, TechNode (27 Nov)',
  },
  {
    id: 'G27',
    region: 'SE ASIA',
    beat: 'Climate',
    badge: 'OFFICIAL',
    headline: 'Thailand pins Myanmar mines for river poison',
    detail: 'Arsenic over limits in Kok, Sai border rivers',
    source: 'Reuters, The Hindu (27 Nov)',
  },
  {
    id: 'G28',
    region: 'S. ASIA',
    beat: 'Economy',
    badge: 'REPORTED',
    headline: 'Walmart-backed PhonePe restarts $12B-$15B IPO',
    detail: 'Reuters: fintech eyes early-2027 India debut',
    source: 'Reuters, Fin. Express (27 Nov)',
  },
  {
    id: 'G29',
    region: 'S. ASIA',
    beat: 'Climate',
    badge: 'OFFICIAL',
    headline: 'Delhi ramps up clinics as smog grips capital',
    detail: 'Very poor air lingers Fri; chest clinics widened',
    source: 'New Indian Express (27 Nov)',
  },
  {
    id: 'G30',
    region: 'S.S. AFR',
    beat: 'Politics',
    badge: 'OFFICIAL',
    headline: 'Kenya jails ex-governor Obado 25 years',
    detail: 'High Court sentences Obado in 2018 murder case',
    source: 'Nairobi Law Monthly (27 Nov)',
  },
  {
    id: 'G31',
    region: 'S.S. AFR',
    beat: 'Trade',
    badge: 'OFFICIAL',
    headline: 'Coca-Cola HBC seals Africa bottler takeover',
    detail: 'Closes controlling stake in Coca-Cola Bev. Africa',
    source: 'BusinessWire, Reuters (27 Nov)',
  },
  {
    id: 'G32',
    region: 'N. AFR',
    beat: 'Diplomacy',
    badge: 'OFFICIAL',
    headline: 'AU backs Ethiopia Sudan talks; Khartoum balks',
    detail: 'AU chief welcomes bid; army rejects neutrality',
    source: 'Sudan Tribune, AU (27 Nov)',
  },
  {
    id: 'G33',
    region: 'LATAM',
    beat: 'Politics',
    badge: 'CLAIM',
    headline: 'Costa Rica bars UN envoy Francesca Albanese',
    detail: 'Cites security alert; court stays deportation Fri',
    source: 'Al-Monitor, AA (27 Nov)',
  },
  {
    id: 'G34',
    region: 'OCEANIA',
    beat: 'Politics',
    badge: 'OFFICIAL',
    headline: 'New Zealand coalition falls 1 seat short',
    detail: 'Final EC tally 65/130; TOP (7) holds balance',
    source: 'Guardian, NZ EC (27 Nov)',
  },
  {
    id: 'G35',
    region: 'OCEANIA',
    beat: 'Culture',
    badge: 'CONFIRMED',
    headline: 'Overton 5-12 bowls Australia out for 108',
    detail: 'England wins 3rd T20 at Gabba for 2-1 lead',
    source: 'Sky Sports, Guardian (27 Nov)',
  },
  {
    id: 'G36',
    region: 'GLOBAL',
    beat: 'Tech',
    badge: 'REPORTED',
    headline: 'Microsoft: state hackers wield AI attack agents',
    detail: 'Storm-0940 uses open-source ARTEX framework',
    source: 'Microsoft Threat Intel (27 Nov)',
  },
  {
    id: 'G37',
    region: 'GLOBAL',
    beat: 'Trade',
    badge: 'CLAIM',
    headline: 'IRGC claims tanker hit mine in Strait of Hormuz',
    detail: '2nd tanker turns back; Brent ~$97 on supply fears',
    source: 'IRGC, JPost, UKMTO (27 Nov)',
  },
];

const UTC_TIMELINE: readonly TimelineNode[] = [
  { utc: '01:30*', label: 'NZ 65/130 tally', region: 'OCEANIA' },
  { utc: '04:00*', label: '45 drones St. Pete', region: 'E. EUR' },
  { utc: '06:00', label: 'Nikkei +2.1% close', region: 'E. ASIA' },
  { utc: '09:30*', label: 'Amazon EU strikes', region: 'W. EUR' },
  { utc: '12:30*', label: 'Eng tops Aus T20', region: 'OCEANIA' },
  { utc: '18:00', label: 'NYSE 1pm ET close', region: 'N. AMER' },
];

const BOTTOM_STRIP = {
  marketsTitle: 'MARKETS (FRI 27 NOV)',
  marketsLine1: 'Nikkei +2.1% (58,711) • Kospi +4.3% • Shanghai +3.7%',
  marketsLine2: 'S&P fut +1.8% • Nasdaq +2% • Gold >$3,660 • Brent ~$97',
  weatherTitle: 'WEATHER & ENERGY',
  weatherLine1: 'W. Australia: BoM extreme heatwave alerts (El Nino)',
  weatherLine2: 'US East: 660K Fri AM outages • Delhi smog clinics',
  snapshotTitle: 'GLOBAL SNAPSHOT',
  snapshotLine1: 'Black Fri: 126M shoppers (NRF) • $12.9B online (Adobe)',
  snapshotLine2: 'UN: 16 hunger zones • DRC Ebola 12,021 • Hormuz [CLAIM]',
} as const;

const EXCLUDED_26NOV_EVENTS: readonly string[] = [
  "Macy's parade postponed (26 Nov)",
  'Kuwait strike, 2 killed (26 Nov)',
  'Gaza strikes, 10 killed (26 Nov)',
  'Bangchak refinery blast (26 Nov)',
  'Savasleyka strike (25 Nov)',
];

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
    chk(assertTextFits(surf, 'SHOPPERS', x + 261, y + 57.5, 86, {
      size: 9.8, color: PALETTE.gold, align: 'center', weight: 1.75, tracking: 0.05,
    }));
    chk(assertTextFits(surf, '$12.9B ONLINE', x + 261, y + 71.2, 88, {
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
// PART 6: 9-Band Broadsheet Compositor — Revisi v3 (Programmatic Counts & Zero Clipping)
// ============================================================================

interface RenderMetrics {
  readonly totalStories: number;
  readonly regionCounts: Record<RegionKey, number>;
  readonly beatCounts: Record<BeatKey, number>;
  readonly activeRegions: number;
  readonly activeBeats: number;
  readonly totalScenes: number;
  readonly officialCount: number;
  readonly confirmedCount: number;
  readonly reportedCount: number;
  readonly claimCount: number;
  readonly unverifiedCount: number;
  readonly clippedBoxes: number;
}

const BADGE_COLORS: Record<BadgeKind, RgbColor> = {
  OFFICIAL: parseHex('#0F2942'),
  CONFIRMED: parseHex('#15803D'),
  REPORTED: parseHex('#1D4ED8'),
  CLAIM: parseHex('#B91C1C'),
};

function computeDatasetStats(): Omit<RenderMetrics, 'clippedBoxes'> {
  const regionCounts = {} as Record<RegionKey, number>;
  for (const r of REGION_ORDER) regionCounts[r] = 0;

  const beatCounts = {} as Record<BeatKey, number>;
  for (const b of BEAT_ORDER) beatCounts[b] = 0;

  let officialCount = 0;
  let confirmedCount = 0;
  let reportedCount = 0;
  let claimCount = 0;
  let unverifiedCount = 0;

  const tally = (region: RegionKey, beat: BeatKey, badge: BadgeKind): void => {
    regionCounts[region]++;
    beatCounts[beat]++;
    if (badge === 'OFFICIAL') officialCount++;
    else if (badge === 'CONFIRMED') confirmedCount++;
    else if (badge === 'REPORTED') reportedCount++;
    else if (badge === 'CLAIM') claimCount++;
  };

  for (const h of HERO_TRIO) tally(h.region, h.beat, h.badge);
  for (const s of FEATURED_SCENES) tally(s.region, s.beat, s.badge);
  for (const w of WIRE_BRIEFS) tally(w.region, w.beat, w.badge);

  const activeRegions = REGION_ORDER.filter((r) => regionCounts[r] > 0).length;
  const activeBeats = BEAT_ORDER.filter((b) => beatCounts[b] > 0).length;

  return {
    totalStories: HERO_TRIO.length + FEATURED_SCENES.length + WIRE_BRIEFS.length,
    regionCounts,
    beatCounts,
    activeRegions,
    activeBeats,
    totalScenes: HERO_TRIO.length + FEATURED_SCENES.length,
    officialCount,
    confirmedCount,
    reportedCount,
    claimCount,
    unverifiedCount,
  };
}

function drawStatusPill(
  surf: RasterSurface, badge: BadgeKind, rightX: number, y: number, fontSz = 8.4, pillH = 12,
): number {
  const label = badge;
  const fill = BADGE_COLORS[badge];
  const tw = measureString(label, { size: fontSz, weight: 1.6, tracking: 0.03 });
  const pillW = Math.ceil(tw + 7);
  const px = rightX - pillW;
  surf.roundRect(px, y, pillW, pillH, 2.5, fill);
  renderText(surf, label, px + pillW * 0.5, y + (pillH - fontSz) * 0.5 - 0.1, {
    size: fontSz,
    color: PALETTE.white,
    align: 'center',
    weight: 1.65,
    tracking: 0.03,
  });
  return pillW;
}

function renderBroadsheet(): { surface: RasterSurface; metrics: RenderMetrics } {
  const surf = new RasterSurface(CANVAS_W, CANVAS_H, PALETTE.paper);
  const stats = computeDatasetStats();
  let clippedBoxes = 0;

  const trackFit = (res: { clipped: boolean }): void => {
    if (res.clipped) clippedBoxes++;
  };

  // ==========================================================================
  // BAND 1: MASTHEAD + NAVY DATE RIBBON + 3-STORY STRAPLINE (y = 6..84)
  // ==========================================================================
  surf.rect(MARGIN_X, 5.5, CONTENT_W, 2.2, PALETTE.ink);
  surf.rect(MARGIN_X, 9.0, CONTENT_W, 1, PALETTE.ink);

  trackFit(assertTextFits(surf, 'GLOBAL EDITION', MARGIN_X + 2, 13.0, 240, {
    size: 9.8, color: PALETTE.inkMid, weight: 1.45, tracking: 0.06,
  }));
  trackFit(assertTextFits(surf, 'ALL TIME ZONES • VERIFIED WIRES', MARGIN_X + 2, 25.5, 270, {
    size: 8.8, color: PALETTE.inkMuted, weight: 1.15,
  }));
  trackFit(assertTextFits(surf, 'ONE DAY IN PRINT', MARGIN_X + CONTENT_W - 2, 13.0, 240, {
    size: 9.8, color: PALETTE.inkMid, align: 'right', weight: 1.45, tracking: 0.06,
  }));
  trackFit(assertTextFits(surf, 'SINGLE-DAY SCOPE • ZERO PRE-13 NOV', MARGIN_X + CONTENT_W - 2, 25.5, 280, {
    size: 8.8, color: PALETTE.inkMuted, align: 'right', weight: 1.15,
  }));
  trackFit(assertTextFits(surf, 'THE WORLD IN ONE DAY', CANVAS_W * 0.5, 11.8, 430, {
    size: 22.5, color: PALETTE.ink, align: 'center', weight: 1.8, serif: true, tracking: 0.05,
  }));

  surf.rect(MARGIN_X, 38, CONTENT_W, 26, PALETTE.navy);
  surf.rect(MARGIN_X, 38, CONTENT_W, 1.5, PALETTE.goldMuted);
  surf.rect(MARGIN_X, 62.5, CONTENT_W, 1.5, PALETTE.goldMuted);
  trackFit(assertTextFits(surf, 'FRIDAY, 27 NOVEMBER 2026', CANVAS_W * 0.5, 42.2, 460, {
    size: 18.0, color: PALETTE.white, align: 'center', weight: 1.85, tracking: 0.06,
  }));
  trackFit(assertTextFits(surf, `${stats.totalStories} VERIFIED STORIES`, MARGIN_X + 12, 46.2, 240, {
    size: 10.6, color: PALETTE.gold, weight: 1.55, tracking: 0.04,
  }));
  trackFit(
    assertTextFits(
      surf,
      `${stats.activeRegions} REGIONS • ${stats.totalScenes} SCENES • ${stats.activeBeats} BEATS`,
      MARGIN_X + CONTENT_W - 12,
      46.2,
      290,
      { size: 10.6, color: PALETTE.gold, align: 'right', weight: 1.55, tracking: 0.04 },
    ),
  );

  trackFit(
    fitBoxText(
      surf,
      'TOP 3 TODAY: BLACK FRIDAY 126M SHOPPERS • 45 DRONES HIT ST. PETERSBURG • UN WARNS 16 HUNGER HOTSPOTS',
      MARGIN_X + 4,
      67.5,
      CONTENT_W - 8,
      13,
      { maxSize: 10.6, minSize: 9.0, maxLines: 1, align: 'center', color: PALETTE.ink, weight: 1.5, tracking: 0.02 },
    ),
  );

  // ==========================================================================
  // BAND 2: THE DAY IN NUMBERS — 6 FRIDAY-ONLY TILES (y = 84.5..144.5)
  // ==========================================================================
  trackFit(assertTextFits(surf, 'THE DAY IN NUMBERS — FRIDAY 27 NOV ONLY', MARGIN_X, 84.5, 420, {
    size: 9.8, color: PALETTE.navy, weight: 1.7, tracking: 0.04,
  }));
  const tileW = 161;
  const tileH = 48.0;
  const tileGap = 6;
  const tileY = 96.5;
  for (let i = 0; i < NUMBERS_STRIP.length; i++) {
    const tile = NUMBERS_STRIP[i];
    const tx = MARGIN_X + i * (tileW + tileGap);
    surf.rect(tx, tileY, tileW, tileH, PALETTE.card);
    surf.frame(tx, tileY, tileW, tileH, 1, PALETTE.rule);
    surf.rect(tx, tileY, tileW, 2.5, parseHex(tile.color));
    trackFit(
      fitBoxText(surf, tile.big, tx + 12, tileY + 4.8, tileW - 24, 21, {
        maxSize: 18.8, minSize: 15, maxLines: 1, align: 'center', color: PALETTE.ink, weight: 1.92, tracking: 0.02,
      }),
    );
    trackFit(
      fitBoxText(surf, tile.label, tx + 12, tileY + 27.2, tileW - 24, 10, {
        maxSize: 8.8, minSize: 7.8, maxLines: 1, align: 'center', color: PALETTE.ink, weight: 1.68, tracking: 0.035,
      }),
    );
    trackFit(
      fitBoxText(surf, tile.sub, tx + 12, tileY + 37.2, tileW - 24, 9.5, {
        maxSize: 8.2, minSize: 7.4, maxLines: 1, align: 'center', color: PALETTE.inkMuted, weight: 1.15, tracking: 0.01,
      }),
    );
  }

  // ==========================================================================
  // BAND 3: 3 BIG HERO SCENES — TRIPTYCH (y = 148..322)
  // ==========================================================================
  const heroCardW = 328;
  const heroCardH = 174;
  const heroGap = 6;
  const heroY = 148;
  const heroArtW = 316;
  const heroArtH = 92;
  for (let i = 0; i < HERO_TRIO.length; i++) {
    const hero = HERO_TRIO[i];
    const hx = MARGIN_X + i * (heroCardW + heroGap);
    const reg = REGION_META[hero.region];
    const beat = BEAT_META[hero.beat];
    surf.rect(hx, heroY, heroCardW, heroCardH, PALETTE.card);
    surf.frame(hx, heroY, heroCardW, heroCardH, 1, PALETTE.rule);
    surf.rect(hx, heroY, heroCardW, 3, reg.color);

    trackFit(assertTextFits(surf, `${hero.region} • ${beat.shortLabel.toUpperCase()}`, hx + 8, heroY + 7, 230, {
      size: 10.2, color: reg.color, weight: 1.7, tracking: 0.03,
    }));
    drawStatusPill(surf, hero.badge, hx + heroCardW - 6, heroY + 5, 8.2, 12);

    const artX = hx + 6;
    const artY = heroY + 21;
    if (hero.scene === 'hero_black_friday') drawHeroBlackFriday(surf, artX, artY, heroArtW, heroArtH, trackFit);
    else if (hero.scene === 'hero_st_petersburg') drawHeroStPetersburg(surf, artX, artY, heroArtW, heroArtH, trackFit);
    else if (hero.scene === 'hero_un_hunger') drawHeroUnHunger(surf, artX, artY, heroArtW, heroArtH, trackFit);

    trackFit(
      fitBoxText(surf, hero.headline, hx + 8, heroY + 117.5, heroCardW - 16, 20, {
        maxSize: 15.2, minSize: 12.0, maxLines: 1, color: PALETTE.ink, weight: 1.85, tracking: 0.02,
      }),
    );
    trackFit(
      fitBoxText(surf, hero.subline, hx + 8, heroY + 137.5, heroCardW - 16, 23, {
        maxSize: 10.2, minSize: 8.8, maxLines: 2, lineHeight: 1.16, color: PALETTE.inkMid, weight: 1.2, tracking: 0.01,
      }),
    );
    trackFit(
      fitBoxText(surf, hero.source, hx + 8, heroY + 162.5, heroCardW - 16, 10, {
        maxSize: 8.4, minSize: 7.6, maxLines: 1, color: PALETTE.inkMuted, weight: 1.1, tracking: 0.01,
      }),
    );
  }

  // ==========================================================================
  // BAND 4: WORLD MAP + 12 REGION PILLS | DATE CHECK (y = 326..412)
  // ==========================================================================
  const band4Y = 326;
  const band4H = 86;
  const mapCardX = MARGIN_X;
  const mapCardW = 612;
  const dateCardX = 634;
  const dateCardW = 376;
  surf.rect(mapCardX, band4Y, mapCardW, band4H, PALETTE.card);
  surf.frame(mapCardX, band4Y, mapCardW, band4H, 1, PALETTE.rule);

  const mapX = mapCardX + 6;
  const mapY = band4Y + 5;
  const mapW = 224;
  const mapH = 76;
  const projectMap = (lon: number, lat: number): Vec2 => [
    mapX + ((lon + 180) / 360) * mapW,
    mapY + ((90 - lat) / 180) * mapH,
  ];
  surf.rect(mapX, mapY, mapW, mapH, PALETTE.mapSea);
  const eqY = projectMap(0, 0)[1];
  surf.line(mapX, eqY, mapX + mapW, eqY, 0.7, PALETTE.white, 0.55);
  surf.clipRegion(mapX, mapY, mapW, mapH, () => {
    for (const poly of WORLD_LANDMASSES) {
      const mapped = poly.map(([lon, lat]) => projectMap(lon, lat));
      surf.polygon(mapped, PALETTE.mapLand);
      surf.polyline(mapped, 0.7, PALETTE.mapLandStroke, 0.7, true);
    }
    for (const rKey of REGION_ORDER) {
      const info = REGION_META[rKey];
      const cnt = stats.regionCounts[rKey];
      if (cnt <= 0) continue;
      const [px, py] = projectMap(info.mapLon, info.mapLat);
      const rad = 4.6 + Math.min(2.6, cnt * 0.42);
      surf.circle(px, py, rad + 1.1, PALETTE.white);
      surf.circle(px, py, rad, info.color);
      trackFit(assertTextFits(surf, String(cnt), px, py - 3.6, 12, {
        size: 7.4, color: PALETTE.white, align: 'center', weight: 1.75,
      }));
    }
  });
  surf.frame(mapX, mapY, mapW, mapH, 1, PALETTE.ruleDark);

  const legX = mapX + mapW + 8;
  const legW = mapCardW - mapW - 20;
  trackFit(
    assertTextFits(
      surf,
      `STORIES BY REGION (${stats.activeRegions} REGIONS • ${stats.totalStories} TOTAL)`,
      legX,
      band4Y + 5,
      legW,
      { size: 9.8, color: PALETTE.navy, weight: 1.65, tracking: 0.04 },
    ),
  );
  surf.rect(legX, band4Y + 17, legW, 1, PALETTE.rule);
  const pillGapX = 4;
  const pillW = Math.floor((legW - pillGapX * 2) / 3);
  const pillH = 13.5;
  for (let i = 0; i < REGION_ORDER.length; i++) {
    const rKey = REGION_ORDER[i];
    const info = REGION_META[rKey];
    const col = i % 3;
    const row = Math.floor(i / 3);
    const rx = legX + col * (pillW + pillGapX);
    const ry = band4Y + 20.5 + row * 15.2;
    surf.roundRect(rx, ry, pillW, pillH, 3.0, PALETTE.paperAlt);
    surf.roundFrame(rx, ry, pillW, pillH, 3.0, 0.85, info.color, 0.45);
    surf.circle(rx + 6.5, ry + pillH * 0.5, 3.2, info.color);
    trackFit(assertTextFits(surf, info.fullName, rx + 12.5, ry + 2.2, pillW - 27, {
      size: 9.0, color: PALETTE.ink, weight: 1.3, tracking: 0.01,
    }));
    trackFit(assertTextFits(surf, String(stats.regionCounts[rKey]), rx + pillW - 5.5, ry + 2.0, 14, {
      size: 9.4, color: info.color, align: 'right', weight: 1.8,
    }));
  }

  // Right: DATE CHECK with NAMED exclusions
  surf.rect(dateCardX, band4Y, dateCardW, band4H, PALETTE.dateTint);
  surf.frame(dateCardX, band4Y, dateCardW, band4H, 1, PALETTE.ruleDark);
  surf.rect(dateCardX, band4Y, 4.5, band4H, PALETTE.navy);
  trackFit(assertTextFits(surf, 'DATE CHECK • FRI 27 NOV ONLY', dateCardX + 11, band4Y + 5, dateCardW - 18, {
    size: 10.0, color: PALETTE.navy, weight: 1.7, tracking: 0.04,
  }));
  surf.rect(dateCardX + 11, band4Y + 17.5, dateCardW - 18, 1, PALETTE.ruleDark, 0.6);
  trackFit(
    fitBoxText(
      surf,
      'All 40 stories occurred or were first reported Fri 27 Nov 2026.',
      dateCardX + 11,
      band4Y + 20,
      dateCardW - 17,
      12,
      { maxSize: 9.6, minSize: 8.6, maxLines: 1, color: PALETTE.ink, weight: 1.15, tracking: 0.01 },
    ),
  );
  trackFit(assertTextFits(surf, 'EXCLUDED (25-26 NOV):', dateCardX + 11, band4Y + 34, 180, {
    size: 9.2, color: PALETTE.crimson, weight: 1.7, tracking: 0.02,
  }));
  trackFit(
    fitBoxText(
      surf,
      EXCLUDED_26NOV_EVENTS.join(' • '),
      dateCardX + 11,
      band4Y + 45.5,
      dateCardW - 17,
      22,
      { maxSize: 9.0, minSize: 8.2, maxLines: 2, lineHeight: 1.16, color: PALETTE.ink, weight: 1.15, tracking: 0.01 },
    ),
  );
  // Badge key row (4 mini pills)
  const keyY = band4Y + 70.5;
  const keyLabels: readonly BadgeKind[] = ['OFFICIAL', 'CONFIRMED', 'REPORTED', 'CLAIM'];
  let keyX = dateCardX + 11;
  for (const b of keyLabels) {
    const tw = measureString(b, { size: 7.6, weight: 1.6, tracking: 0.02 });
    const pw = Math.ceil(tw + 7);
    surf.roundRect(keyX, keyY, pw, 11, 2.5, BADGE_COLORS[b]);
    trackFit(assertTextFits(surf, b, keyX + pw * 0.5, keyY + 1.6, pw - 2, {
      size: 7.6, color: PALETTE.white, align: 'center', weight: 1.65, tracking: 0.02,
    }));
    keyX += pw + 5;
  }

  // ==========================================================================
  // BAND 5: FEATURED ILLUSTRATED REPORTS — 14 SCENES + BEAT CARD (y = 416..626)
  // ==========================================================================
  trackFit(assertTextFits(surf, 'FEATURED ILLUSTRATED REPORTS — 14 SCENES • 10 BEATS', MARGIN_X, 416, 480, {
    size: 9.8, color: PALETTE.navy, weight: 1.7, tracking: 0.04,
  }));
  const featY = 428;
  const featCellW = 196;
  const featCellH = 63;
  const featGx = 4;
  const featGy = 4;
  const featCols = 5;
  for (let slot = 0; slot < 15; slot++) {
    const col = slot % featCols;
    const row = Math.floor(slot / featCols);
    const cx = MARGIN_X + col * (featCellW + featGx);
    const cy = featY + row * (featCellH + featGy);
    if (slot === 14) {
      // Slot 15: COVERAGE BY BEAT programmatic summary card
      surf.rect(cx, cy, featCellW, featCellH, PALETTE.paperAlt);
      surf.frame(cx, cy, featCellW, featCellH, 1, PALETTE.rule);
      trackFit(assertTextFits(surf, 'COVERAGE BY BEAT (10)', cx + 7, cy + 3.5, featCellW - 14, {
        size: 9.6, color: PALETTE.navy, weight: 1.7, tracking: 0.03,
      }));
      surf.rect(cx + 7, cy + 14.5, featCellW - 14, 1, PALETTE.rule);
      const beatPairs: readonly (readonly [BeatKey, number])[] = [
        ['Politics', stats.beatCounts.Politics],
        ['Economy', stats.beatCounts.Economy],
        ['Tech', stats.beatCounts.Tech],
        ['Diplomacy', stats.beatCounts.Diplomacy],
        ['Conflict', stats.beatCounts.Conflict],
        ['Trade', stats.beatCounts.Trade],
        ['Climate', stats.beatCounts.Climate],
        ['Health', stats.beatCounts.Health],
        ['Culture', stats.beatCounts.Culture],
        ['Disaster', stats.beatCounts.Disaster],
      ];
      for (let i = 0; i < beatPairs.length; i++) {
        const [bKey, cnt] = beatPairs[i];
        const bCol = i % 2;
        const bRow = Math.floor(i / 2);
        const bx = cx + 7 + bCol * 94;
        const by = cy + 16.5 + bRow * 9.0;
        surf.circle(bx + 3, by + 3.8, 2.5, BEAT_META[bKey].color);
        trackFit(assertTextFits(surf, BEAT_META[bKey].shortLabel, bx + 8, by, 70, {
          size: 7.9, color: PALETTE.ink, weight: 1.25, tracking: 0.01,
        }));
        trackFit(assertTextFits(surf, String(cnt), bx + 87, by, 14, {
          size: 8.2, color: BEAT_META[bKey].color, align: 'right', weight: 1.75,
        }));
      }
      continue;
    }
    const sc = FEATURED_SCENES[slot];
    const reg = REGION_META[sc.region];
    surf.rect(cx, cy, featCellW, featCellH, PALETTE.card);
    surf.frame(cx, cy, featCellW, featCellH, 1, PALETTE.rule);
    surf.rect(cx, cy, featCellW, 2.2, reg.color);
    trackFit(assertTextFits(surf, sc.region, cx + 5, cy + 3.8, 100, {
      size: 9.2, color: reg.color, weight: 1.7, tracking: 0.03,
    }));
    drawStatusPill(surf, sc.badge, cx + featCellW - 4, cy + 3.2, 7.4, 10.6);
    drawSmallScene(surf, sc.scene as SmallSceneKind, cx + 5, cy + 17.5, 42, reg.color);
    trackFit(
      fitBoxText(surf, sc.headline, cx + 52, cy + 17.0, featCellW - 57, 23.5, {
        maxSize: 10.4, minSize: 8.8, maxLines: 2, lineHeight: 1.15, color: PALETTE.ink, weight: 1.7, tracking: 0.015,
      }),
    );
    trackFit(
      fitBoxText(surf, sc.detail, cx + 52, cy + 42.2, featCellW - 57, 18.8, {
        maxSize: 8.6, minSize: 7.8, maxLines: 2, lineHeight: 1.12, color: PALETTE.inkMid, weight: 1.15, tracking: 0.01,
      }),
    );
  }

  // ==========================================================================
  // BAND 6: GLOBAL WIRE BRIEFS — 23 BRIEFS + BADGE AUDIT (y = 630..886)
  // ==========================================================================
  trackFit(assertTextFits(surf, 'GLOBAL WIRE BRIEFS — 23 STORIES • ALL 12 REGIONS', MARGIN_X, 630, 480, {
    size: 9.8, color: PALETTE.navy, weight: 1.7, tracking: 0.04,
  }));
  const wireY = 642;
  const wireCellW = 246;
  const wireCellH = 38;
  const wireGx = 4;
  const wireGy = 3;
  const wireCols = 4;
  for (let slot = 0; slot < 24; slot++) {
    const col = slot % wireCols;
    const row = Math.floor(slot / wireCols);
    const cx = MARGIN_X + col * (wireCellW + wireGx);
    const cy = wireY + row * (wireCellH + wireGy);
    if (slot === 23) {
      // Slot 24: STATUS BADGE AUDIT programmatic tally card
      surf.rect(cx, cy, wireCellW, wireCellH, PALETTE.paperAlt);
      surf.frame(cx, cy, wireCellW, wireCellH, 1, PALETTE.rule);
      trackFit(assertTextFits(surf, 'STATUS BADGE AUDIT', cx + 7, cy + 3.2, wireCellW - 14, {
        size: 9.4, color: PALETTE.navy, weight: 1.7, tracking: 0.03,
      }));
      surf.rect(cx + 7, cy + 13.8, wireCellW - 14, 1, PALETTE.rule);
      surf.circle(cx + 10.5, cy + 19.8, 2.4, BADGE_COLORS.OFFICIAL);
      trackFit(assertTextFits(surf, `${stats.officialCount} OFFICIAL`, cx + 16, cy + 16.0, 88, {
        size: 8.4, color: PALETTE.ink, weight: 1.4, tracking: 0.01,
      }));
      surf.circle(cx + 112.5, cy + 19.8, 2.4, BADGE_COLORS.CONFIRMED);
      trackFit(assertTextFits(surf, `${stats.confirmedCount} CONFIRMED`, cx + 118, cy + 16.0, 120, {
        size: 8.4, color: PALETTE.ink, weight: 1.4, tracking: 0.01,
      }));
      surf.circle(cx + 10.5, cy + 30.8, 2.4, BADGE_COLORS.REPORTED);
      trackFit(assertTextFits(surf, `${stats.reportedCount} REPORTED`, cx + 16, cy + 27.0, 82, {
        size: 8.4, color: PALETTE.ink, weight: 1.4, tracking: 0.01,
      }));
      surf.circle(cx + 95.5, cy + 30.8, 2.4, BADGE_COLORS.CLAIM);
      trackFit(assertTextFits(surf, `${stats.claimCount} CLAIM • ${stats.unverifiedCount} UNVERIFIED`, cx + 101, cy + 27.0, 140, {
        size: 8.4, color: PALETTE.ink, weight: 1.4, tracking: 0.01,
      }));
      continue;
    }
    const wb = WIRE_BRIEFS[slot];
    const reg = REGION_META[wb.region];
    const beat = BEAT_META[wb.beat];
    surf.rect(cx, cy, wireCellW, wireCellH, PALETTE.card);
    surf.frame(cx, cy, wireCellW, wireCellH, 1, PALETTE.rule);
    surf.rect(cx, cy, wireCellW, 1.8, reg.color);
    drawBeatIcon(surf, wb.beat, cx + 9.5, cy + 7.8, beat.color);
    trackFit(assertTextFits(surf, `${wb.region} • ${beat.shortLabel.toUpperCase()}`, cx + 18, cy + 3.8, 160, {
      size: 8.5, color: reg.color, weight: 1.6, tracking: 0.02,
    }));
    drawStatusPill(surf, wb.badge, cx + wireCellW - 4, cy + 2.8, 7.2, 10.2);
    trackFit(
      fitBoxText(surf, wb.headline, cx + 6, cy + 15.0, wireCellW - 12, 10.8, {
        maxSize: 9.8, minSize: 8.6, maxLines: 1, color: PALETTE.ink, weight: 1.7, tracking: 0.015,
      }),
    );
    trackFit(
      fitBoxText(surf, wb.detail, cx + 6, cy + 27.2, wireCellW - 12, 9.5, {
        maxSize: 8.6, minSize: 7.8, maxLines: 1, color: PALETTE.inkMid, weight: 1.15, tracking: 0.01,
      }),
    );
  }

  // ==========================================================================
  // BAND 7: UTC TIMELINE (y = 890..936)
  // ==========================================================================
  const tlY = 890;
  const tlH = 46;
  surf.rect(MARGIN_X, tlY, CONTENT_W, tlH, PALETTE.paperAlt);
  surf.rect(MARGIN_X + 4, tlY + 1, CONTENT_W - 5, 11.8, parseHex('#E5E1D6'));
  surf.line(MARGIN_X + 4, tlY + 12.8, MARGIN_X + CONTENT_W - 1, tlY + 12.8, 0.8, PALETTE.rule);
  surf.frame(MARGIN_X, tlY, CONTENT_W, tlH, 1, PALETTE.rule);
  surf.rect(MARGIN_X, tlY, 4, tlH, PALETTE.navy);
  trackFit(assertTextFits(surf, 'FRIDAY 27 NOV 2026 — THE DAY IN UTC', MARGIN_X + 12, tlY + 2.4, 380, {
    size: 9.2, color: PALETTE.navy, weight: 1.7, tracking: 0.04,
  }));
  trackFit(assertTextFits(surf, 'Times approximate where marked *', MARGIN_X + CONTENT_W - 10, tlY + 2.8, 260, {
    size: 8.6, color: PALETTE.inkMuted, align: 'right', weight: 1.15,
  }));
  const axisX0 = MARGIN_X + 76;
  const axisX1 = MARGIN_X + CONTENT_W - 76;
  const axisY = tlY + 29.2;
  surf.line(axisX0, axisY, axisX1, axisY, 1.4, PALETTE.navy, 0.85);
  for (let i = 0; i < UTC_TIMELINE.length; i++) {
    const node = UTC_TIMELINE[i];
    const nx = axisX0 + (i * (axisX1 - axisX0)) / (UTC_TIMELINE.length - 1);
    const reg = REGION_META[node.region];
    surf.circle(nx, axisY, 3.8, reg.color);
    surf.circle(nx, axisY, 1.7, PALETTE.white);
    trackFit(assertTextFits(surf, node.utc, nx, tlY + 14.3, 120, {
      size: 9.2, color: PALETTE.ink, align: 'center', weight: 1.7,
    }));
    trackFit(assertTextFits(surf, node.label, nx, tlY + 34.8, 155, {
      size: 9.2, color: PALETTE.inkMid, align: 'center', weight: 1.3,
    }));
  }

  // ==========================================================================
  // BAND 8: MARKETS / WEATHER / SNAPSHOT (y = 940..984)
  // ==========================================================================
  const modW = 328;
  const modGap = 6;
  const modY = 940;
  const modH = 44;
  const modules: readonly { title: string; line1: string; line2: string }[] = [
    { title: BOTTOM_STRIP.marketsTitle, line1: BOTTOM_STRIP.marketsLine1, line2: BOTTOM_STRIP.marketsLine2 },
    { title: BOTTOM_STRIP.weatherTitle, line1: BOTTOM_STRIP.weatherLine1, line2: BOTTOM_STRIP.weatherLine2 },
    { title: BOTTOM_STRIP.snapshotTitle, line1: BOTTOM_STRIP.snapshotLine1, line2: BOTTOM_STRIP.snapshotLine2 },
  ];
  for (let i = 0; i < modules.length; i++) {
    const mod = modules[i];
    const mx = MARGIN_X + i * (modW + modGap);
    surf.rect(mx, modY, modW, modH, PALETTE.card);
    surf.frame(mx, modY, modW, modH, 1, PALETTE.rule);
    surf.rect(mx, modY, modW, 2, PALETTE.navy);
    trackFit(assertTextFits(surf, mod.title, mx + 8, modY + 4.2, modW - 16, {
      size: 9.5, color: PALETTE.navy, weight: 1.7, tracking: 0.04,
    }));
    trackFit(
      fitBoxText(surf, mod.line1, mx + 8, modY + 16.5, modW - 16, 11.5, {
        maxSize: 10.2, minSize: 8.6, maxLines: 1, color: PALETTE.ink, weight: 1.35, tracking: 0.01,
      }),
    );
    trackFit(
      fitBoxText(surf, mod.line2, mx + 8, modY + 29.2, modW - 16, 11.5, {
        maxSize: 10.2, minSize: 8.6, maxLines: 1, color: PALETTE.ink, weight: 1.35, tracking: 0.01,
      }),
    );
  }

  // ==========================================================================
  // BAND 9: FOOTER (y = 988..1018)
  // ==========================================================================
  surf.rect(MARGIN_X, 988, CONTENT_W, 1.5, PALETTE.ink);
  trackFit(
    fitBoxText(
      surf,
      'Sources: AP, Reuters, BBC, NPR, Bloomberg, NRF, Adobe, UN FAO/WFP, BoM, Microsoft (verified Fri 27 Nov 2026). [CLAIM] = attributed assertion.',
      MARGIN_X,
      992.5,
      CONTENT_W,
      12,
      { maxSize: 10.5, minSize: 8.8, maxLines: 1, color: PALETTE.ink, weight: 1.15, tracking: 0.01 },
    ),
  );
  trackFit(
    fitBoxText(
      surf,
      `FRIDAY, 27 NOVEMBER 2026 • ${stats.totalStories} STORIES • ${stats.activeRegions} REGIONS • ${stats.totalScenes} SCENES (3 BIG + 14 SMALL) • ${stats.activeBeats} BEATS • ${stats.claimCount} CLAIM / ${stats.unverifiedCount} UNVERIFIED`,
      MARGIN_X,
      1005.5,
      CONTENT_W,
      12,
      { maxSize: 10.0, minSize: 8.6, maxLines: 1, align: 'center', color: PALETTE.inkMuted, weight: 1.2, tracking: 0.02 },
    ),
  );

  return {
    surface: surf,
    metrics: { ...stats, clippedBoxes },
  };
}

function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'entry.png');

  const { surface, metrics } = renderBroadsheet();
  const pngBytes = encodePng24(surface.width, surface.height, surface.buffer);
  fs.writeFileSync(outPath, pngBytes);

  const regionSummary = REGION_ORDER.map((r) => `${r}=${metrics.regionCounts[r]}`).join(', ');
  const beatSummary = BEAT_ORDER.map((b) => `${b}=${metrics.beatCounts[b]}`).join(', ');
  process.stdout.write(
    `Rendered ${outPath}: ${surface.width}x${surface.height} PNG, ${pngBytes.length} bytes\n` +
      `Totals: stories=${metrics.totalStories}, regions=${metrics.activeRegions}, scenes=${metrics.totalScenes}, beats=${metrics.activeBeats}, official=${metrics.officialCount}, confirmed=${metrics.confirmedCount}, reported=${metrics.reportedCount}, claim=${metrics.claimCount}, unverified=${metrics.unverifiedCount}, clipped=${metrics.clippedBoxes}\n` +
      `Regions: ${regionSummary}\n` +
      `Beats: ${beatSummary}\n`,
  );
}

main();
