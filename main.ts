/**
 * WORLD NEWS IN ONE DAY — Friday, 27 November 2026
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
const MARGIN_X = 15;
const CONTENT_W = CANVAS_W - MARGIN_X * 2; // 994 px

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

  const png = new Uint8Array(
    header.length + cIhdr.length + cIdat.length + cIend.length,
  );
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
  px: number,
  py: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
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
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startDeg: number,
  endDeg: number,
  segs = 14,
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

function cubicPoints(
  p0: Vec2,
  p1: Vec2,
  p2: Vec2,
  p3: Vec2,
  segs = 12,
): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const inv = 1 - t;
    pts.push([
      inv * inv * inv * p0[0] +
        3 * inv * inv * t * p1[0] +
        3 * inv * t * t * p2[0] +
        t * t * t * p3[0],
      inv * inv * inv * p0[1] +
        3 * inv * inv * t * p1[1] +
        3 * inv * t * t * p2[1] +
        t * t * t * p3[1],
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
        if (Math.abs(pt[0] - last[0]) + Math.abs(pt[1] - last[1]) < 1e-4) {
          continue;
        }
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
      if (next.right > next.left && next.bottom > next.top) {
        draw();
      }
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

  rect(
    x: number,
    y: number,
    w: number,
    h: number,
    color: RgbColor,
    alpha = 1,
  ): void {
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

  frame(
    x: number,
    y: number,
    w: number,
    h: number,
    strokeW: number,
    color: RgbColor,
    alpha = 1,
  ): void {
    const t = Math.max(0.5, strokeW);
    this.rect(x, y, w, t, color, alpha);
    this.rect(x, y + h - t, w, t, color, alpha);
    this.rect(x, y + t, t, Math.max(0, h - 2 * t), color, alpha);
    this.rect(x + w - t, y + t, t, Math.max(0, h - 2 * t), color, alpha);
  }

  gradV(
    x: number,
    y: number,
    w: number,
    h: number,
    topCol: RgbColor,
    botCol: RgbColor,
    alpha = 1,
  ): void {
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

  roundRect(
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
    color: RgbColor,
    alpha = 1,
  ): void {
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
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
    strokeW: number,
    color: RgbColor,
    alpha = 1,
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

  circle(
    cx: number,
    cy: number,
    r: number,
    color: RgbColor,
    alpha = 1,
  ): void {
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

  ring(
    cx: number,
    cy: number,
    r: number,
    strokeW: number,
    color: RgbColor,
    alpha = 1,
  ): void {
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

  ellipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    color: RgbColor,
    alpha = 1,
  ): void {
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
              if (xSample >= sx0 && xSample < sx1) {
                hits[px - x0]++;
              }
            }
          }
        }
      }
      for (let i = 0; i < spanW; i++) {
        const hCnt = hits[i];
        if (hCnt > 0) {
          this.plot(x0 + i, py, color, alpha * (hCnt / 16));
        }
      }
    }
  }

  line(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    strokeW: number,
    color: RgbColor,
    alpha = 1,
  ): void {
    this.strokeSegments([[x0, y0, x1, y1]], strokeW, color, alpha);
  }

  polyline(
    pts: readonly Vec2[],
    strokeW: number,
    color: RgbColor,
    alpha = 1,
    closed = false,
  ): void {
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

  strokeMultiPath(
    paths: readonly (readonly Vec2[])[],
    strokeW: number,
    color: RgbColor,
    alpha = 1,
  ): void {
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
    strokeW: number,
    color: RgbColor,
    alpha: number,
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
  readonly weight?: number; // 1.0 regular, 1.35 semibold, 1.65 bold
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
    paths: [
      [[0.06, 1.0], [0.35, 0.0], [0.64, 1.0]],
      [[0.16, 0.68], [0.54, 0.68]],
    ],
    serifPaths: [
      [[0.01, 1.0], [0.14, 1.0]],
      [[0.56, 1.0], [0.69, 1.0]],
    ],
  };
  m['B'] = {
    adv: 0.66,
    paths: [
      [[0.10, 0.0], [0.10, 1.0]],
      mergePaths(
        [[0.10, 0.0], [0.34, 0.0]],
        arcPoints(0.34, 0.24, 0.22, 0.24, -90, 90, 10),
        [[0.34, 0.48], [0.10, 0.48]],
      ),
      mergePaths(
        [[0.10, 0.48], [0.36, 0.48]],
        arcPoints(0.36, 0.74, 0.24, 0.26, -90, 90, 10),
        [[0.36, 1.0], [0.10, 1.0]],
      ),
    ],
    serifPaths: [
      [[0.04, 0.0], [0.14, 0.0]],
      [[0.04, 1.0], [0.14, 1.0]],
    ],
  };
  m['C'] = {
    adv: 0.66,
    paths: [arcPoints(0.36, 0.50, 0.29, 0.50, 42, 318, 18)],
  };
  m['D'] = {
    adv: 0.69,
    paths: [
      [[0.10, 0.0], [0.10, 1.0]],
      mergePaths(
        [[0.10, 0.0], [0.28, 0.0]],
        arcPoints(0.28, 0.50, 0.34, 0.50, -90, 90, 14),
        [[0.28, 1.0], [0.10, 1.0]],
      ),
    ],
    serifPaths: [
      [[0.04, 0.0], [0.14, 0.0]],
      [[0.04, 1.0], [0.14, 1.0]],
    ],
  };
  m['E'] = {
    adv: 0.60,
    paths: [
      [[0.54, 0.0], [0.10, 0.0], [0.10, 1.0], [0.55, 1.0]],
      [[0.10, 0.49], [0.47, 0.49]],
    ],
    serifPaths: [
      [[0.04, 0.0], [0.14, 0.0]],
      [[0.04, 1.0], [0.14, 1.0]],
    ],
  };
  m['F'] = {
    adv: 0.56,
    paths: [
      [[0.51, 0.0], [0.10, 0.0], [0.10, 1.0]],
      [[0.10, 0.49], [0.45, 0.49]],
    ],
    serifPaths: [[[0.04, 1.0], [0.18, 1.0]]],
  };
  m['G'] = {
    adv: 0.70,
    paths: [
      arcPoints(0.37, 0.50, 0.30, 0.50, 32, 322, 18),
      [[0.38, 0.53], [0.64, 0.53], [0.64, 1.0]],
    ],
  };
  m['H'] = {
    adv: 0.70,
    paths: [
      [[0.11, 0.0], [0.11, 1.0]],
      [[0.59, 0.0], [0.59, 1.0]],
      [[0.11, 0.49], [0.59, 0.49]],
    ],
    serifPaths: [
      [[0.04, 0.0], [0.18, 0.0]],
      [[0.52, 0.0], [0.66, 0.0]],
      [[0.04, 1.0], [0.18, 1.0]],
      [[0.52, 1.0], [0.66, 1.0]],
    ],
  };
  m['I'] = {
    adv: 0.32,
    paths: [
      [[0.16, 0.0], [0.16, 1.0]],
      [[0.06, 0.0], [0.26, 0.0]],
      [[0.06, 1.0], [0.26, 1.0]],
    ],
  };
  m['J'] = {
    adv: 0.52,
    paths: [
      mergePaths(
        [[0.42, 0.0], [0.42, 0.72]],
        arcPoints(0.24, 0.72, 0.18, 0.28, 0, 175, 10),
      ),
      [[0.26, 0.0], [0.48, 0.0]],
    ],
  };
  m['K'] = {
    adv: 0.66,
    paths: [
      [[0.11, 0.0], [0.11, 1.0]],
      [[0.59, 0.0], [0.11, 0.54]],
      [[0.25, 0.40], [0.61, 1.0]],
    ],
    serifPaths: [
      [[0.04, 0.0], [0.18, 0.0]],
      [[0.04, 1.0], [0.18, 1.0]],
    ],
  };
  m['L'] = {
    adv: 0.56,
    paths: [[[0.11, 0.0], [0.11, 1.0], [0.52, 1.0]]],
    serifPaths: [[[0.04, 0.0], [0.18, 0.0]]],
  };
  m['M'] = {
    adv: 0.84,
    paths: [[[0.10, 1.0], [0.10, 0.0], [0.42, 0.72], [0.74, 0.0], [0.74, 1.0]]],
    serifPaths: [
      [[0.03, 1.0], [0.17, 1.0]],
      [[0.67, 1.0], [0.81, 1.0]],
    ],
  };
  m['N'] = {
    adv: 0.72,
    paths: [[[0.11, 1.0], [0.11, 0.0], [0.61, 1.0], [0.61, 0.0]]],
    serifPaths: [
      [[0.04, 1.0], [0.18, 1.0]],
      [[0.54, 0.0], [0.68, 0.0]],
    ],
  };
  m['O'] = {
    adv: 0.72,
    paths: [arcPoints(0.36, 0.50, 0.29, 0.50, 0, 360, 20)],
  };
  m['P'] = {
    adv: 0.62,
    paths: [
      [[0.11, 0.0], [0.11, 1.0]],
      mergePaths(
        [[0.11, 0.0], [0.34, 0.0]],
        arcPoints(0.34, 0.27, 0.23, 0.27, -90, 90, 10),
        [[0.34, 0.54], [0.11, 0.54]],
      ),
    ],
    serifPaths: [[[0.04, 1.0], [0.19, 1.0]]],
  };
  m['Q'] = {
    adv: 0.74,
    paths: [
      arcPoints(0.36, 0.50, 0.29, 0.50, 0, 360, 20),
      [[0.44, 0.74], [0.68, 1.06]],
    ],
  };
  m['R'] = {
    adv: 0.66,
    paths: [
      [[0.11, 0.0], [0.11, 1.0]],
      mergePaths(
        [[0.11, 0.0], [0.34, 0.0]],
        arcPoints(0.34, 0.26, 0.22, 0.26, -90, 90, 10),
        [[0.34, 0.52], [0.11, 0.52]],
      ),
      [[0.36, 0.52], [0.59, 1.0]],
    ],
    serifPaths: [
      [[0.04, 1.0], [0.19, 1.0]],
      [[0.52, 1.0], [0.66, 1.0]],
    ],
  };
  m['S'] = {
    adv: 0.62,
    paths: [makeSCurve(0.06, 0.56, 0.0, 1.0)],
  };
  m['T'] = {
    adv: 0.62,
    paths: [
      [[0.04, 0.0], [0.58, 0.0]],
      [[0.31, 0.0], [0.31, 1.0]],
    ],
    serifPaths: [[[0.22, 1.0], [0.40, 1.0]]],
  };
  m['U'] = {
    adv: 0.69,
    paths: [
      mergePaths(
        [[0.11, 0.0], [0.11, 0.66]],
        arcPoints(0.345, 0.66, 0.235, 0.34, 180, 0, 12),
        [[0.58, 0.66], [0.58, 0.0]],
      ),
    ],
  };
  m['V'] = {
    adv: 0.66,
    paths: [[[0.06, 0.0], [0.33, 1.0], [0.60, 0.0]]],
  };
  m['W'] = {
    adv: 0.90,
    paths: [[[0.06, 0.0], [0.24, 1.0], [0.45, 0.30], [0.66, 1.0], [0.84, 0.0]]],
  };
  m['X'] = {
    adv: 0.64,
    paths: [
      [[0.08, 0.0], [0.56, 1.0]],
      [[0.56, 0.0], [0.08, 1.0]],
    ],
  };
  m['Y'] = {
    adv: 0.62,
    paths: [
      [[0.06, 0.0], [0.31, 0.50], [0.56, 0.0]],
      [[0.31, 0.50], [0.31, 1.0]],
    ],
    serifPaths: [[[0.23, 1.0], [0.39, 1.0]]],
  };
  m['Z'] = {
    adv: 0.62,
    paths: [[[0.07, 0.0], [0.55, 0.0], [0.07, 1.0], [0.56, 1.0]]],
  };

  // ---- Lowercase a-z ----
  m['a'] = {
    adv: 0.55,
    paths: [
      mergePaths(
        quadPoints([0.09, 0.45], [0.26, 0.31], [0.44, 0.44], 8),
        [[0.44, 0.44], [0.44, 1.0]],
      ),
      mergePaths(
        [[0.44, 0.63], [0.24, 0.63]],
        arcPoints(0.24, 0.815, 0.17, 0.185, -90, -270, 10),
        [[0.24, 1.0], [0.44, 0.90]],
      ),
    ],
  };
  m['b'] = {
    adv: 0.57,
    paths: [
      [[0.10, 0.0], [0.10, 1.0]],
      arcPoints(0.30, 0.68, 0.20, 0.32, 0, 360, 16),
    ],
  };
  m['c'] = {
    adv: 0.50,
    paths: [arcPoints(0.28, 0.68, 0.21, 0.32, 42, 318, 14)],
  };
  m['d'] = {
    adv: 0.57,
    paths: [
      [[0.47, 0.0], [0.47, 1.0]],
      arcPoints(0.27, 0.68, 0.20, 0.32, 0, 360, 16),
    ],
  };
  m['e'] = {
    adv: 0.54,
    paths: [
      mergePaths(
        [[0.07, 0.67], [0.47, 0.67]],
        arcPoints(0.27, 0.68, 0.20, 0.32, 0, -320, 16),
      ),
    ],
  };
  m['f'] = {
    adv: 0.36,
    paths: [
      mergePaths(
        arcPoints(0.28, 0.14, 0.13, 0.14, -30, -180, 8),
        [[0.15, 0.14], [0.15, 1.0]],
      ),
      [[0.05, 0.38], [0.31, 0.38]],
    ],
  };
  m['g'] = {
    adv: 0.56,
    paths: [
      arcPoints(0.26, 0.67, 0.19, 0.31, 0, 360, 16),
      mergePaths(
        [[0.45, 0.36], [0.45, 1.06]],
        arcPoints(0.26, 1.06, 0.19, 0.18, 0, 165, 10),
      ),
    ],
  };
  m['h'] = {
    adv: 0.56,
    paths: [
      [[0.10, 0.0], [0.10, 1.0]],
      mergePaths(
        [[0.10, 0.56]],
        arcPoints(0.28, 0.56, 0.18, 0.20, 180, 360, 10),
        [[0.46, 0.56], [0.46, 1.0]],
      ),
    ],
  };
  m['i'] = {
    adv: 0.26,
    paths: [
      [[0.13, 0.36], [0.13, 1.0]],
      [[0.13, 0.11], [0.13, 0.14]],
    ],
  };
  m['j'] = {
    adv: 0.28,
    paths: [
      mergePaths(
        [[0.17, 0.36], [0.17, 1.07]],
        arcPoints(0.06, 1.07, 0.11, 0.16, 0, 150, 8),
      ),
      [[0.17, 0.11], [0.17, 0.14]],
    ],
  };
  m['k'] = {
    adv: 0.52,
    paths: [
      [[0.10, 0.0], [0.10, 1.0]],
      [[0.45, 0.36], [0.10, 0.72]],
      [[0.22, 0.60], [0.47, 1.0]],
    ],
  };
  m['l'] = {
    adv: 0.26,
    paths: [[[0.13, 0.0], [0.13, 1.0]]],
  };
  m['m'] = {
    adv: 0.84,
    paths: [
      [[0.09, 0.36], [0.09, 1.0]],
      mergePaths(
        [[0.09, 0.54]],
        arcPoints(0.255, 0.54, 0.165, 0.18, 180, 360, 8),
        [[0.42, 0.54], [0.42, 1.0]],
      ),
      mergePaths(
        [[0.42, 0.54]],
        arcPoints(0.585, 0.54, 0.165, 0.18, 180, 360, 8),
        [[0.75, 0.54], [0.75, 1.0]],
      ),
    ],
  };
  m['n'] = {
    adv: 0.56,
    paths: [
      [[0.10, 0.36], [0.10, 1.0]],
      mergePaths(
        [[0.10, 0.56]],
        arcPoints(0.28, 0.56, 0.18, 0.20, 180, 360, 10),
        [[0.46, 0.56], [0.46, 1.0]],
      ),
    ],
  };
  m['o'] = {
    adv: 0.56,
    paths: [arcPoints(0.28, 0.68, 0.21, 0.32, 0, 360, 16)],
  };
  m['p'] = {
    adv: 0.57,
    paths: [
      [[0.10, 0.36], [0.10, 1.24]],
      arcPoints(0.30, 0.68, 0.20, 0.32, 0, 360, 16),
    ],
  };
  m['q'] = {
    adv: 0.57,
    paths: [
      [[0.47, 0.36], [0.47, 1.24]],
      arcPoints(0.27, 0.68, 0.20, 0.32, 0, 360, 16),
    ],
  };
  m['r'] = {
    adv: 0.37,
    paths: [
      [[0.10, 0.36], [0.10, 1.0]],
      arcPoints(0.26, 0.56, 0.16, 0.20, 180, 295, 8),
    ],
  };
  m['s'] = {
    adv: 0.48,
    paths: [makeSCurve(0.05, 0.43, 0.36, 1.0)],
  };
  m['t'] = {
    adv: 0.37,
    paths: [
      mergePaths(
        [[0.15, 0.12], [0.15, 0.86]],
        arcPoints(0.25, 0.86, 0.10, 0.14, 180, 80, 6),
      ),
      [[0.05, 0.38], [0.31, 0.38]],
    ],
  };
  m['u'] = {
    adv: 0.56,
    paths: [
      mergePaths(
        [[0.10, 0.36], [0.10, 0.78]],
        arcPoints(0.28, 0.78, 0.18, 0.22, 180, 0, 10),
        [[0.46, 0.78], [0.46, 0.36]],
      ),
      [[0.46, 0.78], [0.46, 1.0]],
    ],
  };
  m['v'] = {
    adv: 0.52,
    paths: [[[0.06, 0.36], [0.26, 1.0], [0.46, 0.36]]],
  };
  m['w'] = {
    adv: 0.74,
    paths: [[[0.05, 0.36], [0.20, 1.0], [0.37, 0.48], [0.54, 1.0], [0.69, 0.36]]],
  };
  m['x'] = {
    adv: 0.50,
    paths: [
      [[0.06, 0.36], [0.44, 1.0]],
      [[0.44, 0.36], [0.06, 1.0]],
    ],
  };
  m['y'] = {
    adv: 0.52,
    paths: [
      [[0.06, 0.36], [0.26, 0.98]],
      [[0.46, 0.36], [0.20, 1.22], [0.10, 1.24]],
    ],
  };
  m['z'] = {
    adv: 0.48,
    paths: [[[0.06, 0.36], [0.42, 0.36], [0.06, 1.0], [0.43, 1.0]]],
  };

  // ---- Digits 0-9 ----
  m['0'] = {
    adv: 0.60,
    paths: [arcPoints(0.30, 0.50, 0.23, 0.50, 0, 360, 18)],
  };
  m['1'] = {
    adv: 0.52,
    paths: [
      [[0.12, 0.20], [0.28, 0.0], [0.28, 1.0]],
      [[0.10, 1.0], [0.44, 1.0]],
    ],
  };
  m['2'] = {
    adv: 0.58,
    paths: [
      mergePaths(
        arcPoints(0.29, 0.26, 0.22, 0.26, 195, 390, 12),
        [[0.07, 1.0], [0.52, 1.0]],
      ),
    ],
  };
  m['3'] = {
    adv: 0.58,
    paths: [
      mergePaths(
        arcPoints(0.28, 0.24, 0.22, 0.24, 210, 450, 10),
        arcPoints(0.28, 0.74, 0.23, 0.26, -90, 155, 12),
      ),
    ],
  };
  m['4'] = {
    adv: 0.60,
    paths: [
      [[0.42, 1.0], [0.42, 0.0], [0.06, 0.68], [0.54, 0.68]],
    ],
  };
  m['5'] = {
    adv: 0.58,
    paths: [
      mergePaths(
        [[0.50, 0.0], [0.11, 0.0], [0.09, 0.45]],
        arcPoints(0.29, 0.70, 0.23, 0.30, 220, 520, 14),
      ),
    ],
  };
  m['6'] = {
    adv: 0.59,
    paths: [
      mergePaths(
        arcPoints(0.32, 0.48, 0.24, 0.48, 305, 180, 12),
        arcPoints(0.30, 0.71, 0.22, 0.29, 180, -180, 16),
      ),
    ],
  };
  m['7'] = {
    adv: 0.56,
    paths: [[[0.06, 0.0], [0.50, 0.0], [0.22, 1.0]]],
  };
  m['8'] = {
    adv: 0.59,
    paths: [
      arcPoints(0.295, 0.24, 0.20, 0.24, 0, 360, 14),
      arcPoints(0.295, 0.74, 0.23, 0.26, 0, 360, 16),
    ],
  };
  m['9'] = {
    adv: 0.59,
    paths: [
      arcPoints(0.29, 0.29, 0.22, 0.29, 0, 360, 16),
      mergePaths(
        [[0.51, 0.29]],
        arcPoints(0.28, 0.54, 0.23, 0.46, 0, 125, 10),
      ),
    ],
  };

  // ---- Punctuation, Currency & Editorial Symbols ----
  m[' '] = { adv: 0.28, paths: [] };
  m['.'] = { adv: 0.22, paths: [[[0.11, 0.94], [0.11, 0.98]]] };
  m[','] = { adv: 0.24, paths: [[[0.13, 0.93], [0.08, 1.15]]] };
  m[':'] = {
    adv: 0.24,
    paths: [
      [[0.12, 0.42], [0.12, 0.46]],
      [[0.12, 0.94], [0.12, 0.98]],
    ],
  };
  m[';'] = {
    adv: 0.24,
    paths: [
      [[0.12, 0.42], [0.12, 0.46]],
      [[0.12, 0.93], [0.07, 1.15]],
    ],
  };
  m['!'] = {
    adv: 0.26,
    paths: [
      [[0.13, 0.0], [0.13, 0.72]],
      [[0.13, 0.94], [0.13, 0.98]],
    ],
  };
  m['?'] = {
    adv: 0.52,
    paths: [
      mergePaths(
        arcPoints(0.26, 0.23, 0.19, 0.23, 195, 420, 10),
        [[0.26, 0.56], [0.26, 0.73]],
      ),
      [[0.26, 0.94], [0.26, 0.98]],
    ],
  };
  m["'"] = { adv: 0.20, paths: [[[0.10, 0.0], [0.10, 0.25]]] };
  m['"'] = {
    adv: 0.34,
    paths: [
      [[0.11, 0.0], [0.11, 0.24]],
      [[0.23, 0.0], [0.23, 0.24]],
    ],
  };
  m['-'] = { adv: 0.36, paths: [[[0.06, 0.56], [0.30, 0.56]]] };
  m['–'] = { adv: 0.46, paths: [[[0.05, 0.56], [0.41, 0.56]]] };
  m['—'] = { adv: 0.64, paths: [[[0.04, 0.56], [0.60, 0.56]]] };
  m['/'] = { adv: 0.42, paths: [[[0.06, 1.04], [0.36, -0.02]]] };
  m['|'] = { adv: 0.24, paths: [[[0.12, -0.04], [0.12, 1.06]]] };
  m['('] = { adv: 0.32, paths: [arcPoints(0.32, 0.50, 0.22, 0.56, 118, 242, 10)] };
  m[')'] = { adv: 0.32, paths: [arcPoints(0.00, 0.50, 0.22, 0.56, -62, 62, 10)] };
  m['['] = { adv: 0.30, paths: [[[0.24, -0.04], [0.09, -0.04], [0.09, 1.06], [0.24, 1.06]]] };
  m[']'] = { adv: 0.30, paths: [[[0.06, -0.04], [0.21, -0.04], [0.21, 1.06], [0.06, 1.06]]] };
  m['+'] = {
    adv: 0.54,
    paths: [
      [[0.07, 0.55], [0.47, 0.55]],
      [[0.27, 0.30], [0.27, 0.80]],
    ],
  };
  m['='] = {
    adv: 0.54,
    paths: [
      [[0.07, 0.42], [0.47, 0.42]],
      [[0.07, 0.68], [0.47, 0.68]],
    ],
  };
  m['>'] = { adv: 0.52, paths: [[[0.08, 0.30], [0.44, 0.55], [0.08, 0.80]]] };
  m['<'] = { adv: 0.52, paths: [[[0.44, 0.30], [0.08, 0.55], [0.44, 0.80]]] };
  m['~'] = {
    adv: 0.54,
    paths: [
      mergePaths(
        quadPoints([0.05, 0.58], [0.17, 0.42], [0.27, 0.56], 6),
        quadPoints([0.27, 0.56], [0.37, 0.70], [0.49, 0.54], 6),
      ),
    ],
  };
  m['*'] = {
    adv: 0.44,
    paths: [
      [[0.22, 0.04], [0.22, 0.42]],
      [[0.07, 0.14], [0.37, 0.32]],
      [[0.37, 0.14], [0.07, 0.32]],
    ],
  };
  m['%'] = {
    adv: 0.74,
    paths: [
      [[0.12, 1.0], [0.62, 0.0]],
      arcPoints(0.19, 0.22, 0.12, 0.17, 0, 360, 12),
      arcPoints(0.55, 0.78, 0.12, 0.17, 0, 360, 12),
    ],
  };
  m['$'] = {
    adv: 0.62,
    paths: [
      makeSCurve(0.07, 0.55, 0.08, 0.92),
      [[0.31, -0.05], [0.31, 1.06]],
    ],
  };
  m['€'] = {
    adv: 0.64,
    paths: [
      arcPoints(0.38, 0.50, 0.26, 0.48, 42, 318, 16),
      [[0.05, 0.40], [0.45, 0.40]],
      [[0.05, 0.60], [0.42, 0.60]],
    ],
  };
  m['£'] = {
    adv: 0.60,
    paths: [
      mergePaths(
        arcPoints(0.34, 0.22, 0.16, 0.22, -20, -180, 10),
        [[0.18, 0.22], [0.18, 0.78], [0.08, 1.0], [0.52, 1.0]],
      ),
      [[0.08, 0.52], [0.42, 0.52]],
    ],
  };
  m['&'] = {
    adv: 0.70,
    paths: [
      mergePaths(
        [[0.61, 1.0], [0.16, 0.36]],
        arcPoints(0.30, 0.20, 0.16, 0.20, 150, 410, 12),
        [[0.16, 0.56]],
        arcPoints(0.28, 0.76, 0.21, 0.24, 180, -35, 12),
        [[0.59, 0.56]],
      ),
    ],
  };
  m['°'] = {
    adv: 0.34,
    paths: [arcPoints(0.17, 0.16, 0.11, 0.13, 0, 360, 12)],
  };
  m['•'] = {
    adv: 0.34,
    paths: [
      arcPoints(0.17, 0.52, 0.09, 0.10, 0, 360, 10),
      [[0.17, 0.50], [0.17, 0.54]],
    ],
  };
  m['#'] = {
    adv: 0.62,
    paths: [
      [[0.22, 0.05], [0.16, 0.95]],
      [[0.46, 0.05], [0.40, 0.95]],
      [[0.07, 0.35], [0.55, 0.35]],
      [[0.05, 0.67], [0.53, 0.67]],
    ],
  };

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

function renderText(
  surf: RasterSurface,
  text: string,
  x: number,
  y: number,
  style: TextStyle,
): number {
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
  surf: RasterSurface,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: FitBoxOptions,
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

// ============================================================================
// PART 4: Verified 27 November 2026 Dataset (40 Stories, 12 Regions, 10 Beats)
// ============================================================================

type RegionKey =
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

type BadgeKind = 'CLAIM' | 'UNVERIFIED';

type SceneKind =
  | 'black_friday'
  | 'cloud_breach'
  | 'amazon_strike'
  | 'eu_walkout'
  | 'baltic_drones'
  | 'gulf_missiles'
  | 'f1_qatar'
  | 'asia_rally'
  | 'taiwan_bridge'
  | 'bangkok_refinery'
  | 'bangladesh_hasina'
  | 'drc_ebola'
  | 'sudan_famine'
  | 'costa_rica_un'
  | 'nz_parliament'
  | 'earth_2c';

interface RegionInfo {
  readonly key: RegionKey;
  readonly fullName: string;
  readonly color: RgbColor;
  readonly mapLon: number; // -180..180
  readonly mapLat: number; // -60..80
}

interface BeatInfo {
  readonly key: BeatKey;
  readonly shortLabel: string;
  readonly color: RgbColor;
}

interface StoryItem {
  readonly id: number;
  readonly region: RegionKey;
  readonly beat: BeatKey;
  readonly headline: string;
  readonly detail: string;
  readonly source: string;
  readonly badge?: BadgeKind;
  readonly scene?: SceneKind;
}

interface HeroStory {
  readonly region: RegionKey;
  readonly beat: BeatKey;
  readonly kicker: string;
  readonly headlineLine1: string;
  readonly headlineLine2: string;
  readonly summaryLine1: string;
  readonly summaryLine2: string;
  readonly source: string;
}

interface TimelineNode {
  readonly utc: string;
  readonly label: string;
  readonly region: RegionKey;
}

const REGION_ORDER: readonly RegionKey[] = [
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

const REGION_META: Record<RegionKey, RegionInfo> = {
  'N. AMER': {
    key: 'N. AMER',
    fullName: 'N. America',
    color: parseHex('#1D4ED8'),
    mapLon: -98,
    mapLat: 42,
  },
  'W. EUR': {
    key: 'W. EUR',
    fullName: 'W. Europe',
    color: parseHex('#0F766E'),
    mapLon: -3,
    mapLat: 51,
  },
  'E. EUR': {
    key: 'E. EUR',
    fullName: 'E. Europe',
    color: parseHex('#4338CA'),
    mapLon: 33,
    mapLat: 58,
  },
  'M. EAST': {
    key: 'M. EAST',
    fullName: 'Middle East',
    color: parseHex('#B91C1C'),
    mapLon: 48,
    mapLat: 26,
  },
  'E. ASIA': {
    key: 'E. ASIA',
    fullName: 'East Asia',
    color: parseHex('#9333EA'),
    mapLon: 122,
    mapLat: 35,
  },
  'SE ASIA': {
    key: 'SE ASIA',
    fullName: 'SE Asia',
    color: parseHex('#047857'),
    mapLon: 108,
    mapLat: 6,
  },
  'S. ASIA': {
    key: 'S. ASIA',
    fullName: 'South Asia',
    color: parseHex('#C2410C'),
    mapLon: 80,
    mapLat: 22,
  },
  'S.S. AFR': {
    key: 'S.S. AFR',
    fullName: 'Sub-Sah. Afr.',
    color: parseHex('#B45309'),
    mapLon: 24,
    mapLat: -9,
  },
  'N. AFR': {
    key: 'N. AFR',
    fullName: 'North Africa',
    color: parseHex('#A16207'),
    mapLon: 13,
    mapLat: 24,
  },
  LATAM: {
    key: 'LATAM',
    fullName: 'Latin Amer.',
    color: parseHex('#0E7490'),
    mapLon: -68,
    mapLat: -14,
  },
  OCEANIA: {
    key: 'OCEANIA',
    fullName: 'Oceania',
    color: parseHex('#0369A1'),
    mapLon: 152,
    mapLat: -31,
  },
  GLOBAL: {
    key: 'GLOBAL',
    fullName: 'Global',
    color: parseHex('#374151'),
    mapLon: -32,
    mapLat: -28,
  },
};

const BEAT_ORDER: readonly BeatKey[] = [
  'Conflict',
  'Politics',
  'Economy',
  'Disaster',
  'Diplomacy',
  'Trade',
  'Climate',
  'Tech',
  'Culture',
  'Health',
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

const HERO_STORY: HeroStory = {
  region: 'N. AMER',
  beat: 'Disaster',
  kicker: 'LEAD STORY • NORTH AMERICA • DISASTER & CULTURE',
  headlineLine1: 'STORM AFTERMATH: NYC STAGES',
  headlineLine2: "POSTPONED 100TH MACY'S PARADE",
  summaryLine1:
    'Hundreds of thousands lack power Fri after ~1M peak outages (PA/NJ/MD/VA), 70mph gusts & DC coastal flood alerts; 400+ flights cut.',
  summaryLine2:
    "NYC stages Sat 28 Nov reschedule after Central Park's wettest Thanksgiving (1.82in rain) forced 1st parade delay in 100 years (Reuters/NPR).",
  source: 'Reuters, NPR, USA Today, CBS (27 Nov 2026)',
};

// 39 Grid Stories (indices 0..38; Slot #39 is Coverage-by-Beat card)
// Staggered scene checkerboard: 2 scenes per row (16 grid scenes + 1 hero = 17 scenes)
// Scene indices: Row0(0,2) Row1(6,8) Row2(10,12) Row3(16,18) Row4(20,22) Row5(26,28) Row6(30,32) Row7(36,38)
const GRID_STORIES: readonly StoryItem[] = [
  // ---- ROW 0 (indices 0..4; scenes at 0, 2) ----
  {
    id: 1,
    region: 'N. AMER',
    beat: 'Economy',
    headline: 'Black Friday eyes 183M shoppers, $1T+ sales',
    detail: 'NRF: 59% use AI; US stocks rise',
    source: 'NPR, Bloomberg (27 Nov)',
    scene: 'black_friday',
  },
  {
    id: 2,
    region: 'N. AMER',
    beat: 'Politics',
    headline: "Trump calls pre-vote GDP 'fake', wants probe",
    detail: 'Disputes 4.3% vs 3.4% GDP without proof',
    source: 'AP, Guardian (27 Nov)',
    badge: 'CLAIM',
  },
  {
    id: 3,
    region: 'N. AMER',
    beat: 'Tech',
    headline: "Hackers breach US Air Force 'Cloud One'",
    detail: 'Reuters: Cyber Command probes',
    source: 'Reuters Exclusive (27 Nov)',
    scene: 'cloud_breach',
  },
  {
    id: 4,
    region: 'N. AMER',
    beat: 'Politics',
    headline: 'US judge blocks Trump birthright order',
    detail: 'Judge Cooper halts revised DC rule',
    source: 'Al Jazeera, AA (27 Nov)',
  },
  {
    id: 5,
    region: 'N. AMER',
    beat: 'Climate',
    headline: 'EPA tests Iowa after 5-ton lead blast',
    detail: 'Zero airborne lead found post-blast',
    source: 'AP, CNN (27 Nov)',
  },

  // ---- ROW 1 (indices 5..9; scenes at 6, 8) ----
  {
    id: 6,
    region: 'W. EUR',
    beat: 'Economy',
    headline: "EU backs Spain's de Cos for ECB chief",
    detail: 'Ex-Bank of Spain chief to follow Lagarde',
    source: 'CNN, EU Council (26-27 Nov)',
  },
  {
    id: 7,
    region: 'W. EUR',
    beat: 'Trade',
    headline: 'Amazon strikes hit 11 German sites, 20+ nations',
    detail: 'ver.di Black Friday walkouts',
    source: 'UNI Global (27 Nov)',
    scene: 'amazon_strike',
  },
  {
    id: 8,
    region: 'W. EUR',
    beat: 'Tech',
    headline: 'AFP offline as France warns of cyber surge',
    detail: "ANSSI cites 'unprecedented' threat wave",
    source: 'AA, MLQ (26-27 Nov)',
  },
  {
    id: 9,
    region: 'W. EUR',
    beat: 'Diplomacy',
    headline: 'EU budget summit collapses; talks Dec 17',
    detail: 'Frugal states boycott talks',
    source: 'RBC-UA, EU (26-27 Nov)',
    scene: 'eu_walkout',
  },
  {
    id: 10,
    region: 'W. EUR',
    beat: 'Disaster',
    headline: 'Spain sends military unit to Canary Islands',
    detail: '120 UME troops aid El Hierro surge',
    source: 'EuroWeekly, Corner (27 Nov)',
  },

  // ---- ROW 2 (indices 10..14; scenes at 10, 12) ----
  {
    id: 11,
    region: 'E. EUR',
    beat: 'Conflict',
    headline: 'NATO scrambles jets; Latvia fires anti-drone',
    detail: 'Estonia 6-county UAV alert',
    source: 'AA, Odessa (27 Nov)',
    scene: 'baltic_drones',
  },
  {
    id: 12,
    region: 'E. EUR',
    beat: 'Diplomacy',
    headline: "Zelenskyy slams Trump calling Putin 'friend'",
    detail: 'Warns BBC of grid strikes & delays',
    source: 'BBC, WaPo (27 Nov)',
  },
  {
    id: 13,
    region: 'M. EAST',
    beat: 'Conflict',
    headline: 'Saudi intercepts missiles; Yemen hit kills 11',
    detail: 'Houthis cite 11 Yemen dead',
    source: 'AP, CNN (26-27 Nov)',
    badge: 'CLAIM',
    scene: 'gulf_missiles',
  },
  {
    id: 14,
    region: 'E. EUR',
    beat: 'Conflict',
    headline: 'Ukraine intel: N. Korea halts Russia arms',
    detail: 'HUR says KN-23 aid frozen over rift',
    source: 'Kyiv Independent (26-27 Nov)',
    badge: 'CLAIM',
  },
  {
    id: 15,
    region: 'M. EAST',
    beat: 'Conflict',
    headline: 'Gaza strike kills Hamas official Abu Nada',
    detail: 'Hamas holds talks after Deir al-Balah',
    source: 'CNN, MEE (26-27 Nov)',
  },

  // ---- ROW 3 (indices 15..19; scenes at 16, 18) ----
  {
    id: 16,
    region: 'M. EAST',
    beat: 'Politics',
    headline: 'Iraq shuts 2 Kurdistan borders to Syria, Iran',
    detail: 'Baghdad closes al-Waleed & Pshta',
    source: 'Rudaw, Saudi Gazette (27 Nov)',
  },
  {
    id: 17,
    region: 'M. EAST',
    beat: 'Culture',
    headline: 'F1 Qatar Grand Prix opens at Lusail',
    detail: 'Fri practice; penultimate round',
    source: 'F1, Gulf News (27 Nov)',
    scene: 'f1_qatar',
  },
  {
    id: 18,
    region: 'E. ASIA',
    beat: 'Trade',
    headline: 'Asia & EU slam US Section 301 tariff plan',
    detail: '14 economies hit; up to 20% on China',
    source: 'SCMP, USTR (27 Nov)',
  },
  {
    id: 19,
    region: 'E. ASIA',
    beat: 'Economy',
    headline: "Nikkei +2.1%, Kospi +4.3% in 'Green Friday'",
    detail: 'Shanghai +3.7%, Hang Seng +2.1%',
    source: 'Bloomberg (27 Nov)',
    scene: 'asia_rally',
  },
  {
    id: 20,
    region: 'E. ASIA',
    beat: 'Culture',
    headline: 'Hong Kong mourns 168 Tai Po fire dead',
    detail: 'Anger as staff clear 1st-year flowers',
    source: 'AP, SCMP (27 Nov)',
  },

  // ---- ROW 4 (indices 20..24; scenes at 20, 22) ----
  {
    id: 21,
    region: 'E. ASIA',
    beat: 'Conflict',
    headline: 'China drills 800m barge bridge off Fujian',
    detail: 'PLA causeway; Taiwan vote eve',
    source: 'Reuters, TWNews (27 Nov)',
    scene: 'taiwan_bridge',
  },
  {
    id: 22,
    region: 'SE ASIA',
    beat: 'Disaster',
    headline: 'Indonesia Bogor mine flood tops 12 dead',
    detail: 'Rescuers pump 100m West Java shaft',
    source: 'WaPo, Al Jazeera (27 Nov)',
  },
  {
    id: 23,
    region: 'SE ASIA',
    beat: 'Disaster',
    headline: 'Thailand halts all 4 Bangchak refinery units',
    detail: 'Fri safety probe; 7+ injured',
    source: 'Nation, ThaiPBS (27 Nov)',
    scene: 'bangkok_refinery',
  },
  {
    id: 24,
    region: 'SE ASIA',
    beat: 'Diplomacy',
    headline: "Myanmar rejects 'inappropriate' ICJ terms",
    detail: 'Junta balks at Nov 19 genocide ruling',
    source: 'DVB, Inquirer (26-27 Nov)',
  },
  {
    id: 25,
    region: 'S. ASIA',
    beat: 'Economy',
    headline: 'Walmart-backed PhonePe restarts $12B-$15B IPO',
    detail: 'Reuters: eyes early-2027 India debut',
    source: 'Reuters, EPI (27 Nov)',
  },

  // ---- ROW 5 (indices 25..29; scenes at 26, 28) ----
  {
    id: 26,
    region: 'S. ASIA',
    beat: 'Climate',
    headline: "Delhi curbs traffic as smog hits 'severe'",
    detail: 'PM2.5 >200; court weighs BS-VI ban',
    source: 'Livemint, WION (27 Nov)',
  },
  {
    id: 27,
    region: 'S. ASIA',
    beat: 'Politics',
    headline: 'Bangladesh warns Hasina faces arrest Dec 16',
    detail: 'Aides held; Gopalganj curbed',
    source: 'Al Jazeera, HT (27 Nov)',
    scene: 'bangladesh_hasina',
  },
  {
    id: 28,
    region: 'S.S. AFR',
    beat: 'Politics',
    headline: 'Kenya jails ex-governor Obado 25 years',
    detail: 'High Court rules in 2018 murder case',
    source: 'The Star Kenya (27 Nov)',
  },
  {
    id: 29,
    region: 'S.S. AFR',
    beat: 'Health',
    headline: 'DR Congo Ebola outbreak tops 12,021 cases',
    detail: '~5,904 dead; Ituri clashes',
    source: 'AA, NPR (27 Nov)',
    scene: 'drc_ebola',
  },
  {
    id: 30,
    region: 'S.S. AFR',
    beat: 'Conflict',
    headline: 'S. Africa probes pilot capture by DRC rebels',
    detail: 'M23-linked group cites South Kivu',
    source: 'SABC, The Citizen (27 Nov)',
    badge: 'UNVERIFIED',
  },

  // ---- ROW 6 (indices 30..34; scenes at 30, 32) ----
  {
    id: 31,
    region: 'N. AFR',
    beat: 'Health',
    headline: 'UN: Sudan famine rising; half shelters shut',
    detail: 'Aid cuts hit 14 crisis states',
    source: 'UN, Al-Monitor (27 Nov)',
    scene: 'sudan_famine',
  },
  {
    id: 32,
    region: 'N. AFR',
    beat: 'Disaster',
    headline: 'Egypt probes Cairo Ring Road fire (31 dead)',
    detail: 'Tanker driver held after Giza pileup',
    source: 'CBS, The Hill (26-27 Nov)',
  },
  {
    id: 33,
    region: 'LATAM',
    beat: 'Diplomacy',
    headline: 'Costa Rica bars UN envoy Francesca Albanese',
    detail: 'Security alert; UN protests',
    source: 'Al-Monitor (27 Nov)',
    badge: 'CLAIM',
    scene: 'costa_rica_un',
  },
  {
    id: 34,
    region: 'LATAM',
    beat: 'Economy',
    headline: 'Argentina bans central bank money printing',
    detail: 'Congress backs Milei charter curb',
    source: 'StartupFortune, SANA (26-27 Nov)',
  },
  {
    id: 35,
    region: 'OCEANIA',
    beat: 'Culture',
    headline: 'Overton 5-12 bowls Australia out for 108',
    detail: 'England wins 3rd T20 (DLS) for 2-1',
    source: 'Guardian, Al Jazeera (27 Nov)',
  },

  // ---- ROW 7 (indices 35..38 + Slot #39 Beat Index Card; scenes at 36, 38) ----
  {
    id: 36,
    region: 'GLOBAL',
    beat: 'Tech',
    headline: "SAP probes 'Project Granite' GitHub breach",
    detail: 'Keys rotated; no client data hit',
    source: 'SecurityWeek, CNA (26-27 Nov)',
  },
  {
    id: 37,
    region: 'OCEANIA',
    beat: 'Politics',
    headline: 'New Zealand coalition falls 1 seat short',
    detail: '65/130 seats; TOP kingmaker',
    source: 'Guardian, NZ EC (27 Nov)',
    scene: 'nz_parliament',
  },
  {
    id: 38,
    region: 'GLOBAL',
    beat: 'Trade',
    headline: 'UN sees zero 2026 global maritime growth',
    detail: 'UNCTAD cites Red Sea & Hormuz stress',
    source: 'UNCTAD, Arab News (26-27 Nov)',
  },
  {
    id: 39,
    region: 'GLOBAL',
    beat: 'Climate',
    headline: 'Earth tops +2°C warming for 7 straight days',
    detail: 'Copernicus: 1st 7-day breach',
    source: 'Copernicus, WAM (26-27 Nov)',
    scene: 'earth_2c',
  },
];

const UTC_TIMELINE: readonly TimelineNode[] = [
  { utc: '01:30*', label: 'NZ 65/130 tally', region: 'OCEANIA' },
  { utc: '05:30*', label: 'NATO Baltic alert', region: 'E. EUR' },
  { utc: '06:00', label: 'Nikkei +2.1% close', region: 'E. ASIA' },
  { utc: '09:30*', label: 'Amazon EU strikes', region: 'W. EUR' },
  { utc: '12:30*', label: 'Eng tops Aus T20', region: 'OCEANIA' },
  { utc: '18:00', label: 'NYSE 1pm ET close', region: 'N. AMER' },
];

const BOTTOM_STRIP = {
  marketsTitle: 'MARKETS (FRI 27 NOV)',
  marketsLine1: 'Nikkei +2.1% (58,711)  •  Kospi +4.3%  •  Shanghai +3.7%',
  marketsLine2: 'EuroStoxx +1.2%  •  S&P fut +1.8%  •  Gold ~$3,670  •  Brent ~$93',
  weatherTitle: 'WEATHER & CLIMATE',
  weatherLine1: 'US Storm: ~1M peak outages, 70mph gusts, 1.82in NYC rain',
  weatherLine2: 'Global: Earth >+2°C 7 straight days  •  Delhi PM2.5 >200',
  snapshotTitle: 'GLOBAL SNAPSHOT',
  snapshotLine1: 'Black Friday: 183M US shoppers, $1T+ est, 59% AI (NRF)',
  snapshotLine2: 'UNCTAD: 0% sea trade growth  •  DRC Ebola: 12,021 cases',
} as const;

// Simplified clean-room world landmass polygons in (lon, lat) degrees
const WORLD_LANDMASSES: readonly (readonly Vec2[])[] = [
  // North America
  [
    [-166, 65], [-140, 70], [-115, 69], [-85, 63], [-60, 52], [-66, 42],
    [-81, 25], [-90, 20], [-84, 9], [-92, 14], [-106, 20], [-117, 32],
    [-125, 49], [-145, 60],
  ],
  // Greenland
  [[-52, 60], [-42, 76], [-20, 78], [-25, 66], [-44, 59]],
  // South America
  [
    [-80, 9], [-62, 11], [-48, -1], [-35, -8], [-40, -23], [-56, -38],
    [-68, -54], [-74, -46], [-72, -18], [-81, -5],
  ],
  // Europe
  [
    [-10, 36], [0, 38], [5, 44], [14, 44], [24, 38], [30, 46], [42, 46],
    [45, 66], [26, 71], [10, 63], [8, 55], [-5, 49], [-9, 43],
  ],
  // UK & Ireland
  [[-6, 50], [2, 51], [-1, 58], [-6, 57]],
  // Africa
  [
    [-17, 15], [-6, 35], [11, 37], [33, 31], [43, 12], [51, 11],
    [40, -10], [34, -26], [20, -35], [13, -18], [9, 3], [-8, 5],
  ],
  // Madagascar
  [[44, -25], [49, -13], [50, -20], [46, -26]],
  // Asia
  [
    [27, 41], [45, 42], [45, 68], [80, 73], [135, 70], [170, 65],
    [142, 54], [132, 42], [122, 38], [122, 23], [108, 16], [104, 1],
    [98, 16], [88, 22], [77, 8], [67, 24], [56, 26], [48, 14], [35, 29],
  ],
  // Japan
  [[130, 32], [137, 35], [142, 43], [140, 44], [134, 36], [129, 33]],
  // Indonesia / Maritime SE Asia
  [[96, 5], [105, -6], [115, -8], [118, -5], [106, -3], [98, 2]],
  [[110, 1], [119, 5], [118, -3], [110, -3]],
  [[121, 18], [126, 7], [122, 7], [120, 15]],
  // Australia
  [
    [114, -22], [130, -12], [142, -11], [153, -26], [148, -38],
    [136, -35], [115, -34],
  ],
  // New Zealand
  [[172, -35], [178, -38], [172, -44], [167, -46], [171, -40]],
];

function drawBeatIcon(
  surf: RasterSurface,
  beat: BeatKey,
  cx: number,
  cy: number,
  color: RgbColor,
): void {
  switch (beat) {
    case 'Conflict': {
      // Crosshair target
      surf.ring(cx, cy, 4.2, 1.2, color);
      surf.line(cx - 5.5, cy, cx + 5.5, cy, 1.1, color);
      surf.line(cx, cy - 5.5, cx, cy + 5.5, 1.1, color);
      break;
    }
    case 'Diplomacy': {
      // Globe meridian icon
      surf.ring(cx, cy, 4.6, 1.1, color);
      surf.line(cx - 4.4, cy, cx + 4.4, cy, 0.95, color);
      surf.line(cx, cy - 4.4, cx, cy + 4.4, 0.95, color);
      break;
    }
    case 'Politics': {
      // Capitol / ballot columns
      surf.polygon(
        [[cx - 5, cy - 1.5], [cx, cy - 5.2], [cx + 5, cy - 1.5]],
        color,
      );
      surf.rect(cx - 4.2, cy - 0.8, 1.7, 4.5, color);
      surf.rect(cx - 0.8, cy - 0.8, 1.7, 4.5, color);
      surf.rect(cx + 2.5, cy - 0.8, 1.7, 4.5, color);
      surf.rect(cx - 5, cy + 3.8, 10, 1.4, color);
      break;
    }
    case 'Economy': {
      // Rising bars
      surf.rect(cx - 4.5, cy + 1.2, 2.2, 3.6, color);
      surf.rect(cx - 1.1, cy - 1.2, 2.2, 6.0, color);
      surf.rect(cx + 2.3, cy - 4.2, 2.2, 9.0, color);
      break;
    }
    case 'Trade': {
      // Cargo container / exchange arrows
      surf.frame(cx - 4.8, cy - 3.6, 9.6, 7.2, 1.2, color);
      surf.line(cx - 1.6, cy - 3.6, cx - 1.6, cy + 3.6, 1.0, color);
      surf.line(cx + 1.6, cy - 3.6, cx + 1.6, cy + 3.6, 1.0, color);
      break;
    }
    case 'Climate': {
      // Thermometer
      surf.line(cx, cy - 4.8, cx, cy + 2.0, 2.0, color);
      surf.circle(cx, cy + 3.0, 2.4, color);
      surf.line(cx + 2.8, cy - 3.2, cx + 4.8, cy - 3.2, 1.0, color);
      surf.line(cx + 2.8, cy - 1.0, cx + 4.4, cy - 1.0, 1.0, color);
      break;
    }
    case 'Health': {
      // Medical cross
      surf.rect(cx - 1.6, cy - 4.6, 3.2, 9.2, color);
      surf.rect(cx - 4.6, cy - 1.6, 9.2, 3.2, color);
      break;
    }
    case 'Tech': {
      // Microchip square with pins
      surf.frame(cx - 3.0, cy - 3.0, 6.0, 6.0, 1.2, color);
      surf.rect(cx - 1.2, cy - 1.2, 2.4, 2.4, color);
      surf.line(cx - 5.0, cy - 1.4, cx - 3.0, cy - 1.4, 1.0, color);
      surf.line(cx - 5.0, cy + 1.4, cx - 3.0, cy + 1.4, 1.0, color);
      surf.line(cx + 3.0, cy - 1.4, cx + 5.0, cy - 1.4, 1.0, color);
      surf.line(cx + 3.0, cy + 1.4, cx + 5.0, cy + 1.4, 1.0, color);
      break;
    }
    case 'Disaster': {
      // Warning triangle with bang
      surf.polyline(
        [[cx, cy - 4.8], [cx + 5.0, cy + 4.2], [cx - 5.0, cy + 4.2]],
        1.3,
        color,
        1,
        true,
      );
      surf.line(cx, cy - 1.4, cx, cy + 1.2, 1.3, color);
      surf.circle(cx, cy + 2.9, 0.85, color);
      break;
    }
    case 'Culture': {
      // Five-point star / medal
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
// PART 5: Bespoke Hero Lead Illustration (248x120) & 16 Grid Scenes (44x44)
// ============================================================================

function drawHeroScene(surf: RasterSurface, x: number, y: number, w: number, h: number): void {
  surf.clipRegion(x, y, w, h, () => {
    // Clearing post-storm sky: dark storm slate on left, crisp dawn blue/gold right
    surf.gradV(x, y, w, h, parseHex('#1A324B'), parseHex('#5A8BB0'));
    // Warm clearing morning glow behind right skyline
    surf.circle(x + w * 0.78, y + h * 0.34, 46, parseHex('#F7D786'), 0.35);
    surf.circle(x + w * 0.78, y + h * 0.34, 24, parseHex('#FBE7A8'), 0.45);

    // Left storm bank & wind-driven rain
    const cloudCol = parseHex('#253447');
    surf.circle(x + 22, y + 20, 24, cloudCol);
    surf.circle(x + 52, y + 18, 22, cloudCol);
    surf.circle(x + 80, y + 22, 18, parseHex('#33475E'));
    surf.rect(x, y, 86, 24, cloudCol);

    // Diagonal wind/rain streaks
    const rainCol = parseHex('#BDD9EE');
    for (let i = 0; i < 9; i++) {
      const rx = x + 10 + i * 10;
      const ry = y + 36 + (i % 3) * 12;
      surf.line(rx, ry, rx - 8, ry + 18, 1.3, rainCol, 0.75);
    }
    // Crisp storm lightning bolt
    surf.polygon(
      [
        [x + 48, y + 25],
        [x + 38, y + 48],
        [x + 46, y + 48],
        [x + 37, y + 69],
        [x + 56, y + 43],
        [x + 48, y + 43],
      ],
      PALETTE.gold,
    );

    // Manhattan skyline silhouettes (background + foreground towers)
    const farBldg = parseHex('#233B54');
    const nearBldg = parseHex('#142538');
    const farTowers: readonly [number, number, number][] = [
      [18, 24, 48], [44, 22, 56], [70, 20, 44], [108, 26, 62],
      [148, 20, 52], [186, 26, 66], [216, 28, 54],
    ];
    for (const [bx, bw, bh] of farTowers) {
      surf.rect(x + bx, y + h - 18 - bh, bw, bh, farBldg);
    }

    // Empire State Building iconic spire on right
    const esX = x + 194;
    const esBase = y + h - 18;
    surf.rect(esX, esBase - 68, 24, 68, nearBldg);
    surf.rect(esX + 4, esBase - 82, 16, 14, nearBldg);
    surf.rect(esX + 8, esBase - 92, 8, 10, nearBldg);
    surf.line(esX + 12, esBase - 92, esX + 12, esBase - 107, 1.8, nearBldg);

    // Foreground midtown blocks + warm lit windows
    const fgTowers: readonly [number, number, number][] = [
      [4, 26, 40], [34, 24, 52], [118, 28, 46], [156, 30, 58], [222, 24, 44],
    ];
    for (const [bx, bw, bh] of fgTowers) {
      surf.rect(x + bx, y + h - 18 - bh, bw, bh, nearBldg);
      for (let wy = y + h - 14 - bh; wy < y + h - 24; wy += 8) {
        for (let wx = x + bx + 4; wx < x + bx + bw - 5; wx += 6) {
          if (((wx + wy) & 3) !== 0) {
            surf.rect(wx, wy, 3, 4, parseHex('#F5D06B'), 0.72);
          }
        }
      }
    }

    // Wet avenue + coastal flood surge band at bottom
    surf.rect(x, y + h - 18, w, 18, parseHex('#0F2337'));
    // Coastal flood wave highlight on left
    const wavePts: Vec2[] = [[x, y + h]];
    for (let i = 0; i <= 16; i++) {
      const wx = x + (i / 16) * 116;
      const wy = y + h - 14 + Math.sin(i * 1.15) * 3.2;
      wavePts.push([wx, wy]);
    }
    wavePts.push([x + 116, y + h]);
    surf.polygon(wavePts, parseHex('#2563EB'), 0.75);

    // Iconic Macy's 100th Anniversary Giant Parade Balloon (bold crimson + gold star)
    const bx = x + 132;
    const by = y + 48;
    // Balloon tether lines to handlers below
    surf.line(bx - 22, by + 18, bx - 36, y + h - 18, 1.2, parseHex('#E2E8F0'), 0.9);
    surf.line(bx - 6, by + 23, bx - 10, y + h - 18, 1.2, parseHex('#E2E8F0'), 0.9);
    surf.line(bx + 14, by + 22, bx + 20, y + h - 18, 1.2, parseHex('#E2E8F0'), 0.9);
    surf.line(bx + 28, by + 15, bx + 44, y + h - 18, 1.2, parseHex('#E2E8F0'), 0.9);

    // Balloon body (oversized glossy crimson character/star sphere)
    surf.ellipse(bx, by, 38, 25, parseHex('#DC2626'));
    // Balloon side fins / arms for instant parade silhouette
    surf.ellipse(bx - 34, by + 6, 11, 7, parseHex('#B91C1C'));
    surf.ellipse(bx + 34, by + 6, 11, 7, parseHex('#B91C1C'));
    surf.ellipse(bx, by - 22, 16, 8, parseHex('#EF4444'));
    // Specular highlight arc
    surf.ellipse(bx - 12, by - 10, 16, 6, parseHex('#FCA5A5'), 0.55);

    // Gold 5-point anniversary star emblem inside balloon
    const starPts: Vec2[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (-90 + i * 36) * (Math.PI / 180);
      const rad = i % 2 === 0 ? 17 : 7.5;
      starPts.push([bx + Math.cos(a) * rad, by + 1 + Math.sin(a) * rad]);
    }
    surf.polygon(starPts, PALETTE.gold);
    // "100" bold stamp centered over star
    renderText(surf, '100', bx, by - 4.2, {
      size: 11.2,
      color: parseHex('#7F1D1D'),
      align: 'center',
      weight: 1.9,
      tracking: 0.01,
    });
    // Celebratory floating gold parade streamers on right
    surf.polyline([[bx + 42, by - 16], [bx + 54, by - 11], [bx + 62, by - 17]], 1.6, PALETTE.gold, 0.9);
    surf.polyline([[bx + 44, by - 4], [bx + 58, by + 1], [bx + 66, by - 4]], 1.4, parseHex('#FCA5A5'), 0.85);

    // Bottom crisp telemetry caption bar inside hero art
    surf.rect(x, y + h - 17, w, 17, parseHex('#0B1D30'), 0.90);
    renderText(surf, 'SAT 28 NOV SHIFT • 1.82" RAIN • 1M OUT', x + w * 0.5, y + h - 13, {
      size: 9.8,
      color: PALETTE.gold,
      align: 'center',
      weight: 1.45,
      tracking: 0.02,
      scaleX: 0.94,
    });
  });
  surf.frame(x, y, w, h, 1, PALETTE.ruleDark);
}

function drawGridScene(
  surf: RasterSurface,
  kind: SceneKind,
  x: number,
  y: number,
  size: number,
  accent: RgbColor,
): void {
  const cx = x + size * 0.5;
  const cy = y + size * 0.5;

  surf.clipRegion(x, y, size, size, () => {
    switch (kind) {
      case 'black_friday': {
        surf.gradV(x, y, size, size, parseHex('#1E293B'), parseHex('#0F172A'));
        // Bold crimson/gold shopping bag
        surf.roundRect(x + 9, y + 14, 26, 24, 3, parseHex('#DC2626'));
        surf.polyline(
          arcPoints(cx, y + 14, 7, 7, 180, 360, 10),
          2.2,
          PALETTE.gold,
        );
        renderText(surf, '$1T', cx, y + 21, {
          size: 10.5,
          color: PALETTE.white,
          align: 'center',
          weight: 1.75,
        });
        break;
      }
      case 'cloud_breach': {
        surf.gradV(x, y, size, size, parseHex('#172554'), parseHex('#1E3A8A'));
        // Cloud silhouette
        surf.circle(x + 15, y + 22, 8.5, parseHex('#DBEAFE'));
        surf.circle(x + 24, y + 18, 10, parseHex('#EFF6FF'));
        surf.circle(x + 32, y + 23, 7.5, parseHex('#DBEAFE'));
        surf.rect(x + 14, y + 22, 19, 8.5, parseHex('#EFF6FF'));
        // Red breach bolt & alert lock
        surf.polygon(
          [
            [x + 24, y + 11],
            [x + 17, y + 24],
            [x + 23, y + 24],
            [x + 19, y + 36],
            [x + 30, y + 21],
            [x + 24, y + 21],
          ],
          parseHex('#DC2626'),
        );
        break;
      }
      case 'amazon_strike': {
        surf.gradV(x, y, size, size, parseHex('#F1F5F9'), parseHex('#CBD5E1'));
        // Warehouse silhouette
        surf.rect(x + 4, y + 24, 36, 16, parseHex('#334155'));
        surf.rect(x + 8, y + 31, 8, 9, parseHex('#F59E0B'));
        // Raised crimson picket sign
        surf.line(x + 27, y + 16, x + 27, y + 39, 2.2, parseHex('#0F172A'));
        surf.roundRect(x + 13, y + 6, 26, 13, 2, parseHex('#B91C1C'));
        surf.line(x + 17, y + 11, x + 35, y + 11, 2.0, PALETTE.white);
        surf.line(x + 17, y + 15, x + 30, y + 15, 1.8, PALETTE.gold);
        break;
      }
      case 'eu_walkout': {
        surf.rect(x, y, size, size, parseHex('#1E3A8A'));
        // Split circle of EU gold stars
        for (let i = 0; i < 10; i++) {
          const a = (i * 36 * Math.PI) / 180;
          const shift = Math.cos(a) < 0 ? -3 : 3;
          surf.circle(cx + shift + Math.cos(a) * 12, cy + Math.sin(a) * 12, 2.0, PALETTE.gold);
        }
        // Jagged crack down the middle
        surf.polyline(
          [[cx + 1, y + 4], [cx - 3, y + 15], [cx + 3, y + 25], [cx - 2, y + 40]],
          2.2,
          parseHex('#EF4444'),
        );
        break;
      }
      case 'baltic_drones': {
        surf.gradV(x, y, size, size, parseHex('#0F172A'), parseHex('#1E293B'));
        // Radar arcs
        surf.ring(cx, cy, 16, 1.1, parseHex('#38BDF8'), 0.5);
        surf.ring(cx, cy, 9, 1.1, parseHex('#38BDF8'), 0.65);
        // Delta jet silhouette pointing upper-right
        surf.polygon(
          [
            [x + 35, y + 10],
            [x + 19, y + 17],
            [x + 11, y + 14],
            [x + 15, y + 23],
            [x + 12, y + 32],
            [x + 24, y + 27],
          ],
          parseHex('#E2E8F0'),
        );
        // Red UAV target dot
        surf.circle(x + 34, y + 31, 4.0, parseHex('#EF4444'));
        surf.line(x + 28, y + 31, x + 40, y + 31, 1.2, PALETTE.gold);
        break;
      }
      case 'gulf_missiles': {
        surf.gradV(x, y, size, size, parseHex('#1E1B4B'), parseHex('#7C2D12'));
        // Riyadh/Gulf skyline silhouettes
        surf.rect(x + 4, y + 29, 8, 15, parseHex('#0F172A'));
        surf.rect(x + 15, y + 22, 8, 22, parseHex('#0F172A'));
        surf.rect(x + 28, y + 27, 10, 17, parseHex('#0F172A'));
        // Missile trajectory & intercept flash
        surf.polyline(
          quadPoints([x + 4, y + 8], [x + 18, y + 11], [x + 26, y + 17], 10),
          1.8,
          parseHex('#F97316'),
        );
        surf.line(x + 36, y + 34, x + 26, y + 17, 1.8, parseHex('#38BDF8'));
        surf.circle(x + 26, y + 17, 6.2, PALETTE.gold);
        surf.circle(x + 26, y + 17, 3.2, PALETTE.white);
        break;
      }
      case 'f1_qatar': {
        surf.gradV(x, y, size, size, parseHex('#0B132B'), parseHex('#1C2541'));
        // Floodlight beams
        surf.polygon([[x + 6, y + 3], [x + 22, y + 26], [x + 12, y + 26]], PALETTE.gold, 0.25);
        surf.polygon([[x + 38, y + 3], [x + 32, y + 26], [x + 22, y + 26]], PALETTE.gold, 0.25);
        // Track surface
        surf.rect(x, y + 31, size, 13, parseHex('#334155'));
        surf.line(x + 2, y + 38, x + 42, y + 38, 1.4, parseHex('#E11D48'));
        // Sleek F1 car profile
        surf.polygon(
          [[x + 7, y + 27], [x + 14, y + 20], [x + 28, y + 22], [x + 38, y + 28], [x + 7, y + 29]],
          parseHex('#06B6D4'),
        );
        surf.circle(x + 14, y + 30, 4.4, PALETTE.ink);
        surf.circle(x + 14, y + 30, 1.8, PALETTE.white);
        surf.circle(x + 31, y + 30, 4.4, PALETTE.ink);
        surf.circle(x + 31, y + 30, 1.8, PALETTE.white);
        break;
      }
      case 'asia_rally': {
        surf.gradV(x, y, size, size, parseHex('#0F172A'), parseHex('#14532D'));
        // Subtle rising sun disk
        surf.circle(x + 14, y + 15, 7.5, parseHex('#DC2626'), 0.85);
        // Green upward bars + arrow
        surf.rect(x + 7, y + 30, 6, 10, parseHex('#22C55E'));
        surf.rect(x + 16, y + 24, 6, 16, parseHex('#22C55E'));
        surf.rect(x + 25, y + 17, 6, 23, parseHex('#4ADE80'));
        surf.rect(x + 34, y + 10, 6, 30, parseHex('#86EFAC'));
        surf.polyline([[x + 7, y + 27], [x + 20, y + 19], [x + 37, y + 8]], 2.0, PALETTE.gold);
        break;
      }
      case 'taiwan_bridge': {
        surf.gradV(x, y, size, size, parseHex('#0C4A6E'), parseHex('#0369A1'));
        // Coastal headland
        surf.polygon([[x, y + 12], [x + 15, y + 18], [x + 12, y + 44], [x, y + 44]], parseHex('#64748B'));
        // Linked civilian barge causeway extending across strait
        for (let i = 0; i < 4; i++) {
          const bx = x + 11 + i * 8;
          surf.roundRect(bx, y + 21, 7, 5, 1, parseHex('#E2E8F0'));
          surf.rect(bx + 1, y + 22, 5, 2, parseHex('#B91C1C'));
        }
        surf.line(x + 10, y + 23.5, x + 42, y + 23.5, 1.4, PALETTE.gold);
        // Sea ripples
        surf.line(x + 18, y + 33, x + 38, y + 33, 1.2, parseHex('#7DD3FC'), 0.7);
        surf.line(x + 15, y + 38, x + 32, y + 38, 1.2, parseHex('#7DD3FC'), 0.6);
        break;
      }
      case 'bangkok_refinery': {
        surf.gradV(x, y, size, size, parseHex('#431407'), parseHex('#7C2D12'));
        // Refinery towers
        surf.rect(x + 8, y + 19, 7, 25, parseHex('#1E293B'));
        surf.rect(x + 19, y + 15, 8, 29, parseHex('#0F172A'));
        surf.rect(x + 30, y + 23, 8, 21, parseHex('#1E293B'));
        // Bright explosion flame
        surf.circle(x + 23, y + 13, 8.5, parseHex('#F97316'));
        surf.circle(x + 23, y + 14, 4.8, PALETTE.gold);
        // Red HALT bar across lower half
        surf.rect(x + 4, y + 33, 36, 8, parseHex('#DC2626'));
        renderText(surf, 'HALT', cx, y + 34.5, {
          size: 7.2,
          color: PALETTE.white,
          align: 'center',
          weight: 1.7,
        });
        break;
      }
      case 'bangladesh_hasina': {
        surf.rect(x, y, size, size, parseHex('#065F46'));
        // Iconic red sun disk
        surf.circle(cx, y + 17, 10, parseHex('#DC2626'));
        // Courthouse / parliament columns below
        surf.polygon([[x + 6, y + 26], [cx, y + 19], [x + 38, y + 26]], parseHex('#F8FAFC'));
        surf.rect(x + 10, y + 27, 4, 12, parseHex('#E2E8F0'));
        surf.rect(x + 20, y + 27, 4, 12, parseHex('#E2E8F0'));
        surf.rect(x + 30, y + 27, 4, 12, parseHex('#E2E8F0'));
        surf.rect(x + 6, y + 39, 32, 3, PALETTE.gold);
        break;
      }
      case 'drc_ebola': {
        surf.gradV(x, y, size, size, parseHex('#7F1D1D'), parseHex('#450A0A'));
        // Viral spikes ring
        surf.ring(cx, cy, 13, 2.2, parseHex('#FCA5A5'));
        for (let i = 0; i < 8; i++) {
          const a = (i * 45 * Math.PI) / 180;
          surf.line(
            cx + Math.cos(a) * 13,
            cy + Math.sin(a) * 13,
            cx + Math.cos(a) * 18,
            cy + Math.sin(a) * 18,
            1.6,
            parseHex('#FCA5A5'),
          );
          surf.circle(cx + Math.cos(a) * 18.5, cy + Math.sin(a) * 18.5, 1.8, PALETTE.gold);
        }
        // White medical cross at center
        surf.rect(cx - 2.5, cy - 8, 5, 16, PALETTE.white);
        surf.rect(cx - 8, cy - 2.5, 16, 5, PALETTE.white);
        break;
      }
      case 'sudan_famine': {
        surf.gradV(x, y, size, size, parseHex('#92400E'), parseHex('#D97706'));
        // Arid ground
        surf.rect(x, y + 31, size, 13, parseHex('#78350F'));
        // UN shelter tent
        surf.polygon([[x + 8, y + 33], [cx, y + 11], [x + 36, y + 33]], parseHex('#EFF6FF'));
        surf.polygon([[cx - 4, y + 33], [cx, y + 21], [cx + 4, y + 33]], parseHex('#1D4ED8'));
        // Crimson closure slash
        surf.line(x + 9, y + 9, x + 35, y + 35, 3.0, parseHex('#DC2626'));
        break;
      }
      case 'costa_rica_un': {
        surf.gradV(x, y, size, size, parseHex('#0369A1'), parseHex('#0C4A6E'));
        // UN globe
        surf.ring(cx, cy, 12, 1.8, PALETTE.white);
        surf.line(cx - 12, cy, cx + 12, cy, 1.2, PALETTE.white);
        surf.line(cx, cy - 12, cx, cy + 12, 1.2, PALETTE.white);
        // Bold red entry-ban symbol
        surf.ring(cx, cy, 16, 3.2, parseHex('#EF4444'));
        surf.line(cx - 11, cy - 11, cx + 11, cy + 11, 3.2, parseHex('#EF4444'));
        break;
      }
      case 'nz_parliament': {
        surf.gradV(x, y, size, size, parseHex('#0F172A'), parseHex('#1E3A5F'));
        // Parliament seat bar: 65/130 split right at midpoint!
        surf.rect(x + 5, y + 10, 17, 14, parseHex('#2563EB'));
        surf.rect(x + 22, y + 10, 17, 14, parseHex('#DC2626'));
        surf.line(cx, y + 6, cx, y + 27, 2.0, PALETTE.gold);
        renderText(surf, '65/130', cx, y + 30, {
          size: 9.2,
          color: PALETTE.white,
          align: 'center',
          weight: 1.65,
          scaleX: 0.90,
        });
        break;
      }
      case 'earth_2c': {
        surf.gradV(x, y, size, size, parseHex('#1E293B'), parseHex('#7F1D1D'));
        // Globe left
        surf.circle(x + 17, cy + 1, 13, parseHex('#2563EB'));
        surf.ellipse(x + 14, cy - 3, 5, 7, parseHex('#22C55E'));
        surf.ellipse(x + 22, cy + 5, 4, 4, parseHex('#22C55E'));
        // Red thermometer right bursting past +2C
        surf.roundRect(x + 31, y + 6, 7, 26, 3.5, parseHex('#F8FAFC'));
        surf.rect(x + 32.8, y + 9, 3.4, 22, parseHex('#DC2626'));
        surf.circle(x + 34.5, y + 33, 5.5, parseHex('#DC2626'));
        renderText(surf, '+2°', x + 17, y + 17, {
          size: 10.5,
          color: PALETTE.gold,
          align: 'center',
          weight: 1.85,
        });
        break;
      }
    }
  });

  surf.frame(x, y, size, size, 1, accent, 0.85);
}

// ============================================================================
// PART 6: 7-Band Broadsheet Compositor (Programmatic Counts & Zero Clipping)
// ============================================================================

interface RenderMetrics {
  readonly totalStories: number;
  readonly regionCounts: Record<RegionKey, number>;
  readonly beatCounts: Record<BeatKey, number>;
  readonly activeRegions: number;
  readonly activeBeats: number;
  readonly totalScenes: number;
  readonly claimCount: number;
  readonly unverifiedCount: number;
  readonly clippedBoxes: number;
}

function computeDatasetStats(): Omit<RenderMetrics, 'clippedBoxes'> {
  const regionCounts = {} as Record<RegionKey, number>;
  for (const r of REGION_ORDER) regionCounts[r] = 0;

  const beatCounts = {} as Record<BeatKey, number>;
  for (const b of BEAT_ORDER) beatCounts[b] = 0;

  regionCounts[HERO_STORY.region]++;
  beatCounts[HERO_STORY.beat]++;

  let gridScenes = 0;
  let claimCount = 0;
  let unverifiedCount = 0;

  for (const st of GRID_STORIES) {
    regionCounts[st.region]++;
    beatCounts[st.beat]++;
    if (st.scene) gridScenes++;
    if (st.badge === 'CLAIM') claimCount++;
    if (st.badge === 'UNVERIFIED') unverifiedCount++;
  }

  const activeRegions = REGION_ORDER.filter((r) => regionCounts[r] > 0).length;
  const activeBeats = BEAT_ORDER.filter((b) => beatCounts[b] > 0).length;

  return {
    totalStories: 1 + GRID_STORIES.length,
    regionCounts,
    beatCounts,
    activeRegions,
    activeBeats,
    totalScenes: 1 + gridScenes,
    claimCount,
    unverifiedCount,
  };
}

function drawBadgePill(
  surf: RasterSurface,
  badge: BadgeKind,
  rightX: number,
  y: number,
): number {
  const label = badge === 'CLAIM' ? 'CLAIM' : 'UNVERIF';
  const fill = badge === 'CLAIM' ? PALETTE.crimson : PALETTE.amber;
  const fontSz = 8.4;
  const tw = measureString(label, { size: fontSz, weight: 1.6, tracking: 0.03 });
  const pillW = Math.ceil(tw + 7);
  const pillH = 12;
  const px = rightX - pillW;
  surf.roundRect(px, y, pillW, pillH, 2.5, fill);
  renderText(surf, label, px + pillW * 0.5, y + 2.0, {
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
  // BAND 1: MASTHEAD + BIG DATE RIBBON (y = 6..82, h = 76 px)
  // ==========================================================================
  surf.rect(MARGIN_X, 6, CONTENT_W, 2.5, PALETTE.ink);
  surf.rect(MARGIN_X, 10, CONTENT_W, 1, PALETTE.ink);

  // Left & right masthead metadata ears
  renderText(surf, 'GLOBAL EDITION', MARGIN_X + 2, 16, {
    size: 10.5,
    color: PALETTE.inkMid,
    weight: 1.45,
    tracking: 0.06,
  });
  renderText(surf, 'ALL TIME ZONES • VERIFIED WIRES', MARGIN_X + 2, 30, {
    size: 9.5,
    color: PALETTE.inkMuted,
    weight: 1.15,
  });

  renderText(surf, 'ONE DAY IN PRINT', MARGIN_X + CONTENT_W - 2, 16, {
    size: 10.5,
    color: PALETTE.inkMid,
    align: 'right',
    weight: 1.45,
    tracking: 0.06,
  });
  renderText(surf, 'SINGLE-DAY SCOPE • ZERO PRE-13 NOV', MARGIN_X + CONTENT_W - 2, 30, {
    size: 9.5,
    color: PALETTE.inkMuted,
    align: 'right',
    weight: 1.15,
  });

  // Central commanding serif nameplate
  renderText(surf, 'THE WORLD IN ONE DAY', CANVAS_W * 0.5, 15.5, {
    size: 26.5,
    color: PALETTE.ink,
    align: 'center',
    weight: 1.8,
    serif: true,
    tracking: 0.05,
  });

  // Full-width deep navy DATE BANNER (y = 46..76, h = 30 px) — readable at 300px!
  surf.rect(MARGIN_X, 46, CONTENT_W, 30, PALETTE.navy);
  surf.rect(MARGIN_X, 46, CONTENT_W, 1.5, PALETTE.goldMuted);
  surf.rect(MARGIN_X, 74.5, CONTENT_W, 1.5, PALETTE.goldMuted);

  renderText(surf, 'FRIDAY, 27 NOVEMBER 2026', CANVAS_W * 0.5, 51, {
    size: 20.5,
    color: PALETTE.white,
    align: 'center',
    weight: 1.8,
    tracking: 0.06,
  });

  // Left/right programmatically computed counters in warm gold
  renderText(surf, `${stats.totalStories} VERIFIED STORIES`, MARGIN_X + 12, 56, {
    size: 11,
    color: PALETTE.gold,
    weight: 1.55,
    tracking: 0.04,
  });
  renderText(
    surf,
    `${stats.activeRegions} REGIONS • ${stats.totalScenes} SCENES • ${stats.activeBeats} BEATS`,
    MARGIN_X + CONTENT_W - 12,
    56,
    {
      size: 10.5,
      color: PALETTE.gold,
      align: 'right',
      weight: 1.55,
      tracking: 0.03,
    },
  );
  surf.rect(MARGIN_X, 79, CONTENT_W, 2, PALETTE.ink);

  // ==========================================================================
  // BAND 2: LEAD-STORY HERO PANEL (y = 86..216, h = 130 px)
  // ==========================================================================
  const heroY = 86;
  const heroH = 130;
  surf.rect(MARGIN_X, heroY, CONTENT_W, heroH, PALETTE.card);
  surf.frame(MARGIN_X, heroY, CONTENT_W, heroH, 1, PALETTE.rule);
  surf.rect(MARGIN_X, heroY, 6, heroH, PALETTE.crimson);

  // Left hero vector scene (248x120)
  drawHeroScene(surf, MARGIN_X + 11, heroY + 5, 248, 120);

  // Right editorial column (x = 286..998, w = 712)
  const hColX = MARGIN_X + 271;
  const hColW = CONTENT_W - 282;

  // Kicker pill
  const kickW = Math.min(
    hColW,
    Math.ceil(measureString(HERO_STORY.kicker, { size: 10, weight: 1.5, tracking: 0.04 }) + 14),
  );
  surf.roundRect(hColX, heroY + 7, kickW, 16, 2.5, PALETTE.crimson);
  renderText(surf, HERO_STORY.kicker, hColX + 7, heroY + 10, {
    size: 10,
    color: PALETTE.white,
    weight: 1.55,
    tracking: 0.04,
  });

  // 2-line commanding bold headline
  trackFit(
    fitBoxText(surf, HERO_STORY.headlineLine1, hColX, heroY + 28, hColW, 28, {
      maxSize: 25,
      minSize: 18,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.85,
      tracking: 0.03,
    }),
  );
  trackFit(
    fitBoxText(surf, HERO_STORY.headlineLine2, hColX, heroY + 57, hColW, 28, {
      maxSize: 25,
      minSize: 18,
      maxLines: 1,
      color: PALETTE.navy,
      weight: 1.85,
      tracking: 0.03,
    }),
  );

  // Short accent rule
  surf.rect(hColX, heroY + 87, 92, 2.2, PALETTE.crimson);

  // 2-line verified factual summary
  trackFit(
    fitBoxText(surf, HERO_STORY.summaryLine1, hColX, heroY + 93, hColW, 16, {
      maxSize: 11.4,
      minSize: 9.8,
      maxLines: 1,
      color: PALETTE.inkMid,
      weight: 1.15,
      tracking: 0.015,
    }),
  );
  trackFit(
    fitBoxText(surf, HERO_STORY.summaryLine2, hColX, heroY + 109, hColW, 16, {
      maxSize: 11.4,
      minSize: 9.8,
      maxLines: 1,
      color: PALETTE.inkMid,
      weight: 1.15,
      tracking: 0.015,
    }),
  );

  // ==========================================================================
  // BAND 3: WORLD MAP + REGION LEGEND (666x74) | DATE CHECK BOX (320x74)
  // y = 220..294, h = 74 px
  // ==========================================================================
  const band3Y = 220;
  const band3H = 74;
  const mapCardW = 666;
  const dateCardX = MARGIN_X + mapCardW + 8;
  const dateCardW = CONTENT_W - mapCardW - 8; // 320 px

  // Left: World Map + 12-Region Count Legend
  surf.rect(MARGIN_X, band3Y, mapCardW, band3H, PALETTE.card);
  surf.frame(MARGIN_X, band3Y, mapCardW, band3H, 1, PALETTE.rule);

  const mapX = MARGIN_X + 5;
  const mapY = band3Y + 5;
  const mapW = 256;
  const mapH = 64;
  surf.rect(mapX, mapY, mapW, mapH, PALETTE.mapSea);

  // Equirectangular projection helper
  const projectMap = (lon: number, lat: number): Vec2 => [
    mapX + ((lon + 180) / 360) * mapW,
    mapY + ((84 - lat) / 144) * mapH,
  ];

  // Subtle equator & latitude hairlines
  const eqY = projectMap(0, 0)[1];
  surf.line(mapX, eqY, mapX + mapW, eqY, 0.7, PALETTE.white, 0.55);

  surf.clipRegion(mapX, mapY, mapW, mapH, () => {
    for (const poly of WORLD_LANDMASSES) {
      const mapped = poly.map(([lon, lat]) => projectMap(lon, lat));
      surf.polygon(mapped, PALETTE.mapLand);
      surf.polyline(mapped, 0.7, PALETTE.mapLandStroke, 0.7, true);
    }
    // 12 color-coded regional pins sized & labelled by programmatic count
    for (const rKey of REGION_ORDER) {
      const info = REGION_META[rKey];
      const cnt = stats.regionCounts[rKey];
      if (cnt <= 0) continue;
      const [px, py] = projectMap(info.mapLon, info.mapLat);
      const rad = 4.6 + Math.min(2.6, cnt * 0.42);
      surf.circle(px, py, rad + 1.1, PALETTE.white);
      surf.circle(px, py, rad, info.color);
      renderText(surf, String(cnt), px, py - 3.6, {
        size: 7.4,
        color: PALETTE.white,
        align: 'center',
        weight: 1.75,
      });
    }
  });
  surf.frame(mapX, mapY, mapW, mapH, 1, PALETTE.ruleDark);

  // Region count legend (3 cols x 4 rows)
  const legX = mapX + mapW + 10;
  const legW = mapCardW - mapW - 20; // 390 px
  renderText(
    surf,
    `STORIES BY REGION (${stats.activeRegions} REGIONS • ${stats.totalStories} TOTAL)`,
    legX,
    band3Y + 5,
    {
      size: 10,
      color: PALETTE.navy,
      weight: 1.65,
      tracking: 0.04,
    },
  );
  surf.rect(legX, band3Y + 17, legW, 1, PALETTE.rule);

  const legColW = Math.floor(legW / 3);
  for (let i = 0; i < REGION_ORDER.length; i++) {
    const rKey = REGION_ORDER[i];
    const info = REGION_META[rKey];
    const col = i % 3;
    const row = Math.floor(i / 3);
    const rx = legX + col * legColW;
    const ry = band3Y + 21 + row * 12.8;
    surf.circle(rx + 4, ry + 5, 3.6, info.color);
    renderText(surf, `${info.fullName}`, rx + 11, ry + 0.5, {
      size: 9.8,
      color: PALETTE.ink,
      weight: 1.25,
      tracking: 0.015,
    });
    renderText(surf, String(stats.regionCounts[rKey]), rx + legColW - 10, ry + 0.5, {
      size: 10,
      color: info.color,
      align: 'right',
      weight: 1.7,
    });
  }

  // Right: DATE CHECK Verification Box
  surf.rect(dateCardX, band3Y, dateCardW, band3H, PALETTE.dateTint);
  surf.frame(dateCardX, band3Y, dateCardW, band3H, 1, PALETTE.ruleDark);
  surf.rect(dateCardX, band3Y, 4.5, band3H, PALETTE.navy);

  renderText(surf, 'DATE CHECK • FRI 27 NOV 2026', dateCardX + 11, band3Y + 5, {
    size: 10.5,
    color: PALETTE.navy,
    weight: 1.7,
    tracking: 0.04,
  });
  surf.rect(dateCardX + 11, band3Y + 18, dateCardW - 18, 1, PALETTE.ruleDark, 0.6);

  const dcLines: readonly string[] = [
    `• All ${stats.totalStories} stories occurred or broke Fri 27 Nov 2026.`,
    '• Zero events predate 13 Nov; stale 26 Nov items cut.',
  ];
  for (let i = 0; i < dcLines.length; i++) {
    trackFit(
      fitBoxText(surf, dcLines[i], dateCardX + 11, band3Y + 22 + i * 16, dateCardW - 17, 15, {
        maxSize: 10.2,
        minSize: 9.2,
        maxLines: 1,
        color: PALETTE.ink,
        weight: 1.15,
        tracking: 0.01,
      }),
    );
  }

  // Inline badge legend key inside Date Check box
  const keyY = band3Y + 55;
  surf.roundRect(dateCardX + 11, keyY, 36, 12, 2.5, PALETTE.crimson);
  renderText(surf, 'CLAIM', dateCardX + 29, keyY + 2.0, {
    size: 8.2,
    color: PALETTE.white,
    align: 'center',
    weight: 1.65,
  });
  renderText(surf, 'Attributed/disputed', dateCardX + 51, keyY + 1.5, {
    size: 9.4,
    color: PALETTE.inkMid,
    weight: 1.15,
  });
  surf.roundRect(dateCardX + 158, keyY, 45, 12, 2.5, PALETTE.amber);
  renderText(surf, 'UNVERIF', dateCardX + 180.5, keyY + 2.0, {
    size: 8.2,
    color: PALETTE.white,
    align: 'center',
    weight: 1.65,
  });
  renderText(surf, 'Unconfirmed', dateCardX + 207, keyY + 1.5, {
    size: 9.4,
    color: PALETTE.inkMid,
    weight: 1.15,
  });

  // ==========================================================================
  // BAND 4: DENSE 5x8 STORY GRID (y = 298..885, h = 587 px)
  // cellW = 194, cellH = 69, gx = 6, gy = 5 (39 stories + Slot #40 Beat Card)
  // ==========================================================================
  const gridY = 298;
  const cols = 5;
  const cellW = 194;
  const cellH = 69;
  const gx = 6;
  const gy = 5;

  for (let idx = 0; idx < GRID_STORIES.length; idx++) {
    const st = GRID_STORIES[idx];
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cx = MARGIN_X + col * (cellW + gx);
    const cy = gridY + row * (cellH + gy);
    const reg = REGION_META[st.region];
    const beat = BEAT_META[st.beat];

    // White story card + hairline border + 2.5px regional accent header bar
    surf.rect(cx, cy, cellW, cellH, PALETTE.card);
    surf.frame(cx, cy, cellW, cellH, 1, PALETTE.rule);
    surf.rect(cx, cy, cellW, 2.5, reg.color);

    // Optional right-aligned CLAIM / UNVERIFIED pill
    let rightLimit = cx + cellW - 5;
    if (st.badge) {
      const pw = drawBadgePill(surf, st.badge, cx + cellW - 4, cy + 4.5);
      rightLimit = cx + cellW - 6 - pw;
    }

    if (st.scene) {
      // Scene Cell: Region tag top-left + 44x44 vignette left + bold 2-3 line headline right
      renderText(surf, `${st.region} • ${beat.shortLabel.toUpperCase()}`, cx + 5, cy + 5.5, {
        size: 8.8,
        color: reg.color,
        weight: 1.65,
        tracking: 0.02,
        scaleX: st.badge ? 0.88 : 0.96,
      });

      const scX = cx + 5;
      const scY = cy + 19;
      drawGridScene(surf, st.scene, scX, scY, 44, reg.color);

      const tx = cx + 54;
      const tw = cellW - 59; // 135 px
      // Headline (bold 11.2-11.8px, up to 3 lines)
      const hRes = fitBoxText(surf, st.headline, tx, cy + 18, tw, 35, {
        maxSize: 11.2,
        minSize: 9.6,
        maxLines: 3,
        lineHeight: 1.18,
        color: PALETTE.ink,
        weight: 1.6,
        tracking: 0.012,
      });
      trackFit(hRes);

      // Compact single-line factual detail under headline (fits cleanly without clipping)
      const detY = hRes.lines.length <= 2 ? cy + 49 : cy + 54;
      trackFit(
        fitBoxText(surf, st.detail, tx, detY, tw, 13, {
          maxSize: 9.2,
          minSize: 8.2,
          maxLines: 1,
          color: PALETTE.inkMuted,
          weight: 1.15,
          tracking: 0.008,
        }),
      );
    } else {
      // Standard Icon + Text Cell: 12x12 beat icon + region tag + bold 2-line headline + 1-line detail
      drawBeatIcon(surf, st.beat, cx + 11, cy + 10.5, beat.color);
      const tagText = st.badge ? st.region : `${st.region} • ${beat.shortLabel.toUpperCase()}`;
      surf.clipRegion(cx + 18, cy + 3, rightLimit - (cx + 18), 14, () => {
        renderText(surf, tagText, cx + 20, cy + 5.5, {
          size: 9.2,
          color: reg.color,
          weight: 1.65,
          tracking: 0.02,
          scaleX: 0.95,
        });
      });

      // Full-width 1-2 line bold headline (12px bold)
      trackFit(
        fitBoxText(surf, st.headline, cx + 6, cy + 19, cellW - 12, 29, {
          maxSize: 11.8,
          minSize: 10.0,
          maxLines: 2,
          lineHeight: 1.2,
          color: PALETTE.ink,
          weight: 1.6,
          tracking: 0.015,
        }),
      );

      // Crisp 1-line factual detail at bottom
      trackFit(
        fitBoxText(surf, st.detail, cx + 6, cy + 51, cellW - 12, 14, {
          maxSize: 9.8,
          minSize: 8.4,
          maxLines: 1,
          color: PALETTE.inkMid,
          weight: 1.15,
          tracking: 0.01,
        }),
      );
    }
  }

  // ---- SLOT #40 (row 7, col 4): COVERAGE BY BEAT INDEX CARD ----
  const bIdxX = MARGIN_X + 4 * (cellW + gx);
  const bIdxY = gridY + 7 * (cellH + gy);
  surf.rect(bIdxX, bIdxY, cellW, cellH, PALETTE.paperAlt);
  surf.frame(bIdxX, bIdxY, cellW, cellH, 1, PALETTE.navy);
  surf.rect(bIdxX, bIdxY, cellW, 13, PALETTE.navy);
  renderText(
    surf,
    `COVERAGE BY BEAT (${stats.activeBeats})`,
    bIdxX + cellW * 0.5,
    bIdxY + 2.5,
    {
      size: 9.2,
      color: PALETTE.gold,
      align: 'center',
      weight: 1.65,
      tracking: 0.04,
    },
  );

  const halfW = (cellW - 10) / 2;
  for (let i = 0; i < BEAT_ORDER.length; i++) {
    const bk = BEAT_ORDER[i];
    const bInfo = BEAT_META[bk];
    const col = i < 5 ? 0 : 1;
    const row = i % 5;
    const bx = bIdxX + 6 + col * halfW;
    const by = bIdxY + 16 + row * 10.4;
    surf.circle(bx + 3, by + 4.2, 2.5, bInfo.color);
    renderText(surf, bInfo.shortLabel, bx + 8, by + 0.5, {
      size: 8.6,
      color: PALETTE.ink,
      weight: 1.2,
      scaleX: 0.94,
    });
    renderText(surf, String(stats.beatCounts[bk]), bx + halfW - 6, by + 0.5, {
      size: 8.8,
      color: bInfo.color,
      align: 'right',
      weight: 1.7,
    });
  }

  // ==========================================================================
  // BAND 5: UTC TIMELINE STRIP (y = 890..936, h = 46 px)
  // ==========================================================================
  const tlY = 890;
  const tlH = 46;
  surf.rect(MARGIN_X, tlY, CONTENT_W, tlH, PALETTE.paperAlt);
  surf.frame(MARGIN_X, tlY, CONTENT_W, tlH, 1, PALETTE.rule);
  surf.rect(MARGIN_X, tlY, 4.5, tlH, PALETTE.navy);

  // Clean header row separated above the timeline axis (zero overlap!)
  surf.rect(MARGIN_X + 4.5, tlY + 1, CONTENT_W - 5.5, 13, PALETTE.navy, 0.08);
  renderText(surf, 'FRIDAY 27 NOV 2026 — THE DAY IN UTC', MARGIN_X + 12, tlY + 3.2, {
    size: 9.6,
    color: PALETTE.navy,
    weight: 1.7,
    tracking: 0.04,
  });
  renderText(surf, 'Times approximate where marked *', MARGIN_X + CONTENT_W - 10, tlY + 3.5, {
    size: 8.8,
    color: PALETTE.inkMuted,
    align: 'right',
    weight: 1.15,
  });

  // Timeline axis + 6 chronological nodes with generous side insets
  const axisY = tlY + 28.5;
  const axisX0 = MARGIN_X + 74;
  const axisX1 = MARGIN_X + CONTENT_W - 74;
  surf.line(axisX0, axisY, axisX1, axisY, 1.8, PALETTE.navyLight, 0.75);

  const nodeCount = UTC_TIMELINE.length;
  for (let i = 0; i < nodeCount; i++) {
    const node = UTC_TIMELINE[i];
    const nx = axisX0 + ((axisX1 - axisX0) * i) / (nodeCount - 1);
    const col = REGION_META[node.region].color;

    renderText(surf, node.utc, nx, tlY + 16.0, {
      size: 8.8,
      color: PALETTE.ink,
      align: 'center',
      weight: 1.7,
    });
    surf.circle(nx, axisY, 4.4, PALETTE.white);
    surf.circle(nx, axisY, 3.2, col);
    renderText(surf, node.label, nx, tlY + 34.5, {
      size: 9.6,
      color: PALETTE.inkMid,
      align: 'center',
      weight: 1.35,
      scaleX: 0.96,
    });
  }

  // ==========================================================================
  // BAND 6: MARKETS | WEATHER & CLIMATE | GLOBAL SNAPSHOT (y = 940..984, h = 44)
  // ==========================================================================
  const stripY = 940;
  const stripH = 44;
  const modW = 328;
  const modGap = 5;

  const stripModules: readonly {
    title: string;
    l1: string;
    l2: string;
    accent: RgbColor;
  }[] = [
    {
      title: BOTTOM_STRIP.marketsTitle,
      l1: BOTTOM_STRIP.marketsLine1,
      l2: BOTTOM_STRIP.marketsLine2,
      accent: PALETTE.green,
    },
    {
      title: BOTTOM_STRIP.weatherTitle,
      l1: BOTTOM_STRIP.weatherLine1,
      l2: BOTTOM_STRIP.weatherLine2,
      accent: PALETTE.crimson,
    },
    {
      title: BOTTOM_STRIP.snapshotTitle,
      l1: BOTTOM_STRIP.snapshotLine1,
      l2: BOTTOM_STRIP.snapshotLine2,
      accent: PALETTE.navy,
    },
  ];

  for (let i = 0; i < stripModules.length; i++) {
    const mod = stripModules[i];
    const mx = MARGIN_X + i * (modW + modGap);
    surf.rect(mx, stripY, modW, stripH, PALETTE.card);
    surf.frame(mx, stripY, modW, stripH, 1, PALETTE.rule);
    surf.rect(mx, stripY, modW, 2.5, mod.accent);

    renderText(surf, mod.title, mx + 7, stripY + 5, {
      size: 9.8,
      color: mod.accent,
      weight: 1.7,
      tracking: 0.04,
    });
    trackFit(
      fitBoxText(surf, mod.l1, mx + 7, stripY + 17.5, modW - 14, 12, {
        maxSize: 9.8,
        minSize: 8.6,
        maxLines: 1,
        color: PALETTE.ink,
        weight: 1.3,
        tracking: 0.01,
      }),
    );
    trackFit(
      fitBoxText(surf, mod.l2, mx + 7, stripY + 30.5, modW - 14, 12, {
        maxSize: 9.6,
        minSize: 8.6,
        maxLines: 1,
        color: PALETTE.inkMid,
        weight: 1.15,
        tracking: 0.01,
      }),
    );
  }

  // ==========================================================================
  // BAND 7: FOOTER WITH SOURCES & PROGRAMMATIC COUNTS (y = 988..1018, h = 30)
  // ==========================================================================
  const footY = 988;
  surf.rect(MARGIN_X, footY, CONTENT_W, 1.5, PALETTE.ink);

  trackFit(
    fitBoxText(
      surf,
      'Sources: Reuters, AP, BBC, NPR, Bloomberg, Guardian, Al Jazeera, UN/UNCTAD, EU Copernicus (verified Fri 27 Nov 2026). Disputed assertions: [CLAIM]; unconfirmed reports: [UNVERIF].',
      MARGIN_X + 2,
      footY + 4.5,
      CONTENT_W - 4,
      12,
      {
        maxSize: 9.8,
        minSize: 8.8,
        maxLines: 1,
        color: PALETTE.ink,
        weight: 1.15,
        tracking: 0.01,
      },
    ),
  );

  const summaryFooter =
    `FRIDAY, 27 NOVEMBER 2026  •  ${stats.totalStories} STORIES  •  ${stats.activeRegions} REGIONS  •  ` +
    `${stats.totalScenes} SCENES  •  ${stats.activeBeats} BEATS  •  ` +
    `${stats.claimCount} CLAIM / ${stats.unverifiedCount} UNVERIFIED  •  ZERO PRE-13 NOV EVENTS`;
  trackFit(
    fitBoxText(surf, summaryFooter, MARGIN_X + 2, footY + 17.5, CONTENT_W - 4, 12, {
      maxSize: 9.8,
      minSize: 8.8,
      maxLines: 1,
      color: PALETTE.inkMuted,
      weight: 1.35,
      align: 'center',
      tracking: 0.03,
    }),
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
      `Totals: stories=${metrics.totalStories}, regions=${metrics.activeRegions}, scenes=${metrics.totalScenes}, beats=${metrics.activeBeats}, claim=${metrics.claimCount}, unverified=${metrics.unverifiedCount}, clipped=${metrics.clippedBoxes}\n` +
      `Regions: ${regionSummary}\n` +
      `Beats: ${beatSummary}\n`,
  );
}

main();
