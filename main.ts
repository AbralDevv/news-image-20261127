/**
 * WORLD NEWS IN ONE DAY — Friday, 27 November 2026 (Revision 7 — 37 verified Friday stories, 11 regions, 12 beats, structural redesign & 300px craft overhaul)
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

const DEFLATE_LEN_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31,
  35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258,
] as const;
const DEFLATE_LEN_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2,
  3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
] as const;
const DEFLATE_DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193,
  257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
] as const;
const DEFLATE_DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
  7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
] as const;
const DEFLATE_CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15] as const;

const DEFLATE_LEN_TO_CODE = new Uint8Array(259);
for (let c = 0; c < 28; c++) {
  for (let l = DEFLATE_LEN_BASE[c]; l < DEFLATE_LEN_BASE[c + 1]; l++) {
    DEFLATE_LEN_TO_CODE[l] = c;
  }
}
DEFLATE_LEN_TO_CODE[258] = 28;

function adler32Checksum(data: Uint8Array): number {
  let s1 = 1;
  let s2 = 0;
  let i = 0;
  const n = data.length;
  while (i < n) {
    const end = Math.min(n, i + 5552);
    for (; i < end; i++) {
      s1 += data[i];
      s2 += s1;
    }
    s1 %= 65521;
    s2 %= 65521;
  }
  return ((s2 << 16) | s1) >>> 0;
}

function deflateDistToCode(d: number): number {
  let lo = 0;
  let hi = 29;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (DEFLATE_DIST_BASE[mid] <= d) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

interface PkgNode {
  readonly w: number;
  readonly leaf: number;
  readonly l: PkgNode | null;
  readonly r: PkgNode | null;
}

function buildLengthLimitedHuffman(freqs: Int32Array, maxBits: number): Uint8Array {
  const n = freqs.length;
  const syms: number[] = [];
  for (let i = 0; i < n; i++) {
    if (freqs[i] > 0) syms.push(i);
  }
  const lens = new Uint8Array(n);
  if (syms.length === 0) return lens;
  if (syms.length === 1) {
    lens[syms[0]] = 1;
    return lens;
  }
  syms.sort((a, b) => freqs[a] - freqs[b] || a - b);

  let prev: PkgNode[] = [];
  for (let bit = 0; bit < maxBits; bit++) {
    const cur: PkgNode[] = [];
    let si = 0;
    let pi = 0;
    const nSyms = syms.length;
    const nPairs = prev.length >>> 1;
    while (si < nSyms || pi < nPairs) {
      const sw = si < nSyms ? freqs[syms[si]] : Number.POSITIVE_INFINITY;
      const pw = pi < nPairs ? prev[pi * 2].w + prev[pi * 2 + 1].w : Number.POSITIVE_INFINITY;
      if (sw <= pw) {
        cur.push({ w: sw, leaf: syms[si++], l: null, r: null });
      } else {
        cur.push({ w: pw, leaf: -1, l: prev[pi * 2], r: prev[pi * 2 + 1] });
        pi++;
      }
    }
    prev = cur;
  }
  const stack: PkgNode[] = prev.slice(0, 2 * syms.length - 2);
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.leaf >= 0) {
      lens[node.leaf] += 1;
    } else {
      if (node.l) stack.push(node.l);
      if (node.r) stack.push(node.r);
    }
  }
  return lens;
}

function buildCanonicalDeflateCodes(lens: Uint8Array): Uint16Array {
  const blCount = new Int32Array(16);
  const nextCode = new Int32Array(16);
  for (let i = 0; i < lens.length; i++) {
    if (lens[i] > 0) blCount[lens[i]] += 1;
  }
  let code = 0;
  for (let b = 1; b <= 15; b++) {
    code = (code + blCount[b - 1]) << 1;
    nextCode[b] = code;
  }
  const codes = new Uint16Array(lens.length);
  for (let i = 0; i < lens.length; i++) {
    const len = lens[i];
    if (len > 0) {
      let c = nextCode[len]++;
      let rev = 0;
      for (let b = 0; b < len; b++) {
        rev = (rev << 1) | (c & 1);
        c >>>= 1;
      }
      codes[i] = rev;
    }
  }
  return codes;
}

class DeflateBitWriter {
  buf: Uint8Array;
  pos = 0;
  acc = 0;
  bits = 0;

  constructor(cap: number) {
    this.buf = new Uint8Array(cap);
  }

  ensure(extra: number): void {
    if (this.pos + extra > this.buf.length) {
      const nb = new Uint8Array(this.buf.length * 2 + extra);
      nb.set(this.buf);
      this.buf = nb;
    }
  }

  write(val: number, nBits: number): void {
    this.acc |= val << this.bits;
    this.bits += nBits;
    if (this.bits >= 16) {
      this.ensure(4);
      while (this.bits >= 8) {
        this.buf[this.pos++] = this.acc & 0xff;
        this.acc >>>= 8;
        this.bits -= 8;
      }
    }
  }

  flushByte(): void {
    this.ensure(2);
    while (this.bits > 0) {
      this.buf[this.pos++] = this.acc & 0xff;
      this.acc >>>= 8;
      this.bits = Math.max(0, this.bits - 8);
    }
  }
}

// Pure-TypeScript RFC 1950 + RFC 1951 3-byte-hash lazy LZ77 + dynamic Huffman encoder
// Avoids Chromium motley-zlib's 4-byte hash penalty on 24-bit RGB scanlines (100% lossless, 0 px changed).
function deflateThreeByteHash(
  data: Uint8Array,
  blockTokens = 16384,
  maxChain = 1024,
  dist3Cap = 16384,
): Uint8Array {
  const n = data.length;
  const HASH_SIZE = 1 << 16;
  const HASH_MASK = HASH_SIZE - 1;
  const head = new Int32Array(HASH_SIZE).fill(-1);
  const prev = new Int32Array(32768).fill(-1);
  const WMASK = 32767;

  const hash3 = (p: number): number => (((data[p] << 11) ^ (data[p + 1] << 6) ^ data[p + 2]) & HASH_MASK);
  const insert = (p: number): void => {
    const h = hash3(p);
    prev[p & WMASK] = head[h];
    head[h] = p;
  };

  let bestLenOut = 0;
  let bestDistOut = 0;
  const findBest = (p: number): void => {
    bestLenOut = 0;
    bestDistOut = 0;
    const maxLen = Math.min(258, n - p);
    if (maxLen < 3) return;
    let bestLen = 2;
    let bestDist = 0;
    const limit = Math.max(0, p - 32768);
    let cur = head[hash3(p)];
    let chain = maxChain;
    const b0 = data[p];
    const b1 = data[p + 1];
    const b2 = data[p + 2];
    while (cur >= limit && chain-- > 0) {
      if (
        data[cur + bestLen] === data[p + bestLen] &&
        data[cur] === b0 &&
        data[cur + 1] === b1 &&
        data[cur + 2] === b2
      ) {
        let len = 3;
        while (len < maxLen && data[cur + len] === data[p + len]) len++;
        if (len > bestLen) {
          bestLen = len;
          bestDist = p - cur;
          if (bestLen >= 258) break;
        }
      }
      const nxt = prev[cur & WMASK];
      if (nxt >= cur) break;
      cur = nxt;
    }
    if (bestLen >= 3) {
      bestLenOut = bestLen;
      bestDistOut = bestDist;
    }
  };

  const bw = new DeflateBitWriter(Math.ceil(n * 0.25));
  bw.buf[bw.pos++] = 0x78;
  bw.buf[bw.pos++] = 0xda;

  const symBuf = new Uint16Array(blockTokens + 4);
  const distBuf = new Uint16Array(blockTokens + 4);
  let tokCount = 0;

  const emitBlock = (isFinal: boolean): void => {
    const litFreq = new Int32Array(286);
    const distFreq = new Int32Array(30);
    for (let i = 0; i < tokCount; i++) {
      const s = symBuf[i];
      if (s < 256) litFreq[s] += 1;
      else {
        litFreq[257 + DEFLATE_LEN_TO_CODE[s - 256]] += 1;
        distFreq[deflateDistToCode(distBuf[i])] += 1;
      }
    }
    litFreq[256] = 1;
    let da = 0;
    for (let i = 0; i < 30; i++) if (distFreq[i] > 0) da++;
    if (da === 0) distFreq[0] = 1;

    const litLens = buildLengthLimitedHuffman(litFreq, 15);
    const distLens = buildLengthLimitedHuffman(distFreq, 15);
    const litCodes = buildCanonicalDeflateCodes(litLens);
    const distCodes = buildCanonicalDeflateCodes(distLens);

    let hlit = 286;
    while (hlit > 257 && litLens[hlit - 1] === 0) hlit--;
    let hdist = 30;
    while (hdist > 1 && distLens[hdist - 1] === 0) hdist--;

    const allLens = new Uint8Array(hlit + hdist);
    allLens.set(litLens.subarray(0, hlit), 0);
    allLens.set(distLens.subarray(0, hdist), hlit);

    const clSyms: number[] = [];
    const clExtra: number[] = [];
    const clExtraBits: number[] = [];
    const clFreq = new Int32Array(19);
    let idx = 0;
    while (idx < allLens.length) {
      const v = allLens[idx];
      let run = 1;
      while (idx + run < allLens.length && allLens[idx + run] === v) run++;
      idx += run;
      if (v === 0) {
        while (run > 0) {
          if (run >= 11) {
            const t = Math.min(run, 138);
            clSyms.push(18);
            clExtra.push(t - 11);
            clExtraBits.push(7);
            clFreq[18] += 1;
            run -= t;
          } else if (run >= 3) {
            clSyms.push(17);
            clExtra.push(run - 3);
            clExtraBits.push(3);
            clFreq[17] += 1;
            run = 0;
          } else {
            clSyms.push(0);
            clExtra.push(0);
            clExtraBits.push(0);
            clFreq[0] += 1;
            run--;
          }
        }
      } else {
        clSyms.push(v);
        clExtra.push(0);
        clExtraBits.push(0);
        clFreq[v] += 1;
        run--;
        while (run > 0) {
          if (run >= 3) {
            const t = Math.min(run, 6);
            clSyms.push(16);
            clExtra.push(t - 3);
            clExtraBits.push(2);
            clFreq[16] += 1;
            run -= t;
          } else {
            clSyms.push(v);
            clExtra.push(0);
            clExtraBits.push(0);
            clFreq[v] += 1;
            run--;
          }
        }
      }
    }

    const clLens = buildLengthLimitedHuffman(clFreq, 7);
    const clCodes = buildCanonicalDeflateCodes(clLens);
    let hclen = 19;
    while (hclen > 4 && clLens[DEFLATE_CL_ORDER[hclen - 1]] === 0) hclen--;

    bw.write(isFinal ? 1 : 0, 1);
    bw.write(2, 2);
    bw.write(hlit - 257, 5);
    bw.write(hdist - 1, 5);
    bw.write(hclen - 4, 4);
    for (let i = 0; i < hclen; i++) bw.write(clLens[DEFLATE_CL_ORDER[i]], 3);
    for (let i = 0; i < clSyms.length; i++) {
      const s = clSyms[i];
      bw.write(clCodes[s], clLens[s]);
      if (clExtraBits[i] > 0) bw.write(clExtra[i], clExtraBits[i]);
    }
    for (let i = 0; i < tokCount; i++) {
      const s = symBuf[i];
      if (s < 256) {
        bw.write(litCodes[s], litLens[s]);
      } else {
        const len = s - 256;
        const lc = DEFLATE_LEN_TO_CODE[len];
        bw.write(litCodes[257 + lc], litLens[257 + lc]);
        if (DEFLATE_LEN_EXTRA[lc] > 0) bw.write(len - DEFLATE_LEN_BASE[lc], DEFLATE_LEN_EXTRA[lc]);
        const d = distBuf[i];
        const dc = deflateDistToCode(d);
        bw.write(distCodes[dc], distLens[dc]);
        if (DEFLATE_DIST_EXTRA[dc] > 0) bw.write(d - DEFLATE_DIST_BASE[dc], DEFLATE_DIST_EXTRA[dc]);
      }
    }
    bw.write(litCodes[256], litLens[256]);
    tokCount = 0;
  };

  let p = 0;
  let prevLen = 0;
  let prevDist = 0;
  let matchAvailable = false;

  while (p < n) {
    let curLen = 0;
    let curDist = 0;
    if (p + 2 < n) {
      findBest(p);
      insert(p);
      curLen = bestLenOut;
      curDist = bestDistOut;
      if (curLen === 3 && curDist > dist3Cap) {
        curLen = 0;
        curDist = 0;
      }
    }
    if (matchAvailable) {
      if (curLen > prevLen) {
        symBuf[tokCount] = data[p - 1];
        distBuf[tokCount] = 0;
        tokCount++;
        if (tokCount >= blockTokens) emitBlock(false);
        prevLen = curLen;
        prevDist = curDist;
        p++;
      } else {
        symBuf[tokCount] = 256 + prevLen;
        distBuf[tokCount] = prevDist;
        tokCount++;
        if (tokCount >= blockTokens && p - 1 + prevLen < n) emitBlock(false);
        const end = p - 1 + prevLen;
        for (let q = p + 1; q < end; q++) {
          if (q + 2 < n) insert(q);
        }
        p = end;
        matchAvailable = false;
        prevLen = 0;
        prevDist = 0;
      }
    } else if (curLen >= 3) {
      if (curLen >= 128) {
        symBuf[tokCount] = 256 + curLen;
        distBuf[tokCount] = curDist;
        tokCount++;
        if (tokCount >= blockTokens && p + curLen < n) emitBlock(false);
        for (let q = p + 1; q < p + curLen; q++) {
          if (q + 2 < n) insert(q);
        }
        p += curLen;
      } else {
        prevLen = curLen;
        prevDist = curDist;
        matchAvailable = true;
        p++;
      }
    } else {
      symBuf[tokCount] = data[p];
      distBuf[tokCount] = 0;
      tokCount++;
      if (tokCount >= blockTokens && p + 1 < n) emitBlock(false);
      p++;
    }
  }
  if (matchAvailable) {
    symBuf[tokCount] = data[n - 1];
    distBuf[tokCount] = 0;
    tokCount++;
  }
  emitBlock(true);
  bw.flushByte();
  bw.ensure(4);
  const a32 = adler32Checksum(data);
  bw.buf[bw.pos++] = (a32 >>> 24) & 0xff;
  bw.buf[bw.pos++] = (a32 >>> 16) & 0xff;
  bw.buf[bw.pos++] = (a32 >>> 8) & 0xff;
  bw.buf[bw.pos++] = a32 & 0xff;
  return bw.buf.subarray(0, bw.pos);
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

  // Losslessly benchmark 3-byte-hash LZ77 + dynamic Huffman and native zlib streams; pick strictly smallest IDAT
  const visualBandSplits = [22, 106, 128, 152, 179, 323, 446, 497, 575, 626, 703, 904, 979];
  const every32Splits: number[] = [];
  for (let r = 32; r < height; r += 32) every32Splits.push(r);

  const custom3Byte16k = deflateThreeByteHash(rawNone, 16384, 1024, 24576);
  const custom3Byte12k = deflateThreeByteHash(rawNone, 12288, 1024, 24576);
  const streams: Uint8Array[] = [
    custom3Byte16k,
    custom3Byte12k,
    new Uint8Array(zlib.deflateSync(rawNone, { level: 9, memLevel: 8 })),
    new Uint8Array(zlib.deflateSync(rawNone, { level: 9, memLevel: 7 })),
    await deflatePartialSplits(rawNone, rowBytes, height, visualBandSplits, 8),
    await deflatePartialSplits(rawNone, rowBytes, height, every32Splits, 8),
    new Uint8Array(zlib.deflateSync(rawEntropy, { level: 9, memLevel: 7 })),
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

function wrapLinesBalanced(text: string, maxW: number, style: TextStyle, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0 || (words.length === 1 && words[0] === '')) return [];
  if (maxLines !== 2 || words.length <= 1) {
    return wrapLines(text, maxW, style);
  }
  const singleW = measureString(text.trim(), style);
  if (singleW <= maxW) {
    return [text.trim()];
  }
  let bestSplit = -1;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let split = 1; split < words.length; split++) {
    const l1 = words.slice(0, split).join(' ');
    const l2 = words.slice(split).join(' ');
    const w1 = measureString(l1, style);
    const w2 = measureString(l2, style);
    if (w1 <= maxW && w2 <= maxW) {
      // Strongly prefer visually balanced two-line splits (minimizing max width & width imbalance,
      // and penalizing splitting short trailing tokens like a bare number at the end of line 1).
      const lastWordL1 = words[split - 1];
      const orphanNumPenalty = /^\d+$/.test(lastWordL1) ? 40 : 0;
      const score = Math.max(w1, w2) + Math.abs(w1 - w2) * 0.45 + orphanNumPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestSplit = split;
      }
    }
  }
  if (bestSplit > 0) {
    return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
  }
  return wrapLines(text, maxW, style);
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
  readonly scaleXCandidates?: readonly number[];
  readonly balanced?: boolean;
}

function fitBoxText(
  surf: RasterSurface, text: string, x: number, y: number, w: number, h: number, opts: FitBoxOptions,
): { size: number; lines: string[]; clipped: boolean } {
  const lhRatio = opts.lineHeight ?? 1.24;
  const sxList = opts.scaleXCandidates ?? [1.0, 0.94, 0.88];
  let chosenSize = opts.minSize;
  let chosenScaleX = sxList[0] ?? 1.0;
  let chosenLines: string[] = [text];
  let fitted = false;

  for (let sz = opts.maxSize; sz >= opts.minSize - 0.01; sz -= 0.3) {
    const s = Math.max(opts.minSize, Number(sz.toFixed(2)));
    for (const sx of sxList) {
      const style: TextStyle = {
        size: s,
        weight: opts.weight,
        tracking: opts.tracking ?? 0.025,
        scaleX: sx,
        serif: opts.serif,
      };
      const lines = opts.balanced
        ? wrapLinesBalanced(text, w, style, opts.maxLines)
        : wrapLines(text, w, style);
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
    chosenLines = (
      opts.balanced
        ? wrapLinesBalanced(text, w, finalStyle, opts.maxLines)
        : wrapLines(text, w, finalStyle)
    ).slice(0, opts.maxLines);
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
  | 'Defence'
  | 'Trade'
  | 'Climate'
  | 'Health'
  | 'Disaster'
  | 'Justice'
  | 'Science'
  | 'Sports';

type EpistemicTier = 'OFFICIAL' | 'REPORTED' | 'FORECAST' | 'CLAIM';
type EpistemicTag = '[OFFICIAL]' | '[REPORTED]' | '[CLAIM]' | '[EST]';
type HeroArtworkKey = 'hero_nz_parliament' | 'hero_wall_st' | 'hero_ship_disabled';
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
  readonly pinTarget?: readonly [number, number];
  readonly callout: HeroCalloutSpec;
}

interface SceneStoryRecord extends CanonicalStoryBase {
  readonly kind: 'scene';
  readonly artwork: SmallSceneKind;
  readonly location: string;
  readonly pin: readonly [number, number];
  readonly pinTarget?: readonly [number, number];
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
  readonly pinTarget?: readonly [number, number];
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
  readonly pinTarget?: readonly [number, number];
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
  'Defence',
  'Trade',
  'Climate',
  'Health',
  'Disaster',
  'Justice',
  'Science',
  'Sports',
];

// Canonical 37-story Friday-only source table for Friday 27 November 2026 (Rev-9 per-claim verified).
const STORIES: readonly CanonicalStory[] = [
  // ---- 3 Hard-News Heroes (#1-#3: #1/#2 OFFICIAL, #3 CENTCOM military claim -> REPORTED for C4 symmetry) ----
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
    pin: [161.5, -40.5],
    pinTarget: [174.8, -41.3],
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
      accentHex: '#93C5FD',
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
      accentHex: '#6EE7B7',
    },
    utcAnchor: { order: 5, utc: '18:00', caption: 'Wall St close' },
  },
  {
    id: 'H3',
    order: 3,
    kind: 'hero',
    zone: 'M. EAST',
    beat: 'Conflict',
    tier: 'REPORTED',
    label: '[REPORTED]',
    artwork: 'hero_ship_disabled',
    location: 'GULF OF OMAN',
    pin: [58.5, 24.5],
    callout: { text: 'SHIP DISABLED', colorHex: '#B91C1C' },
    headline: 'US says strike disabled a blockade runner',
    standfirst:
      'CENTCOM reports Fri: aircraft hit stern of Pacific Archer out of Bandar Abbas; crew safe, 6th ship disabled since July.',
    credit: 'US Central Command • PBS • Kyiv Post',
  },

  // ---- 10 Illustrated Panoramic Scenes (#4-#13: global breadth, 10 regions, 0 US small scenes) ----
  {
    id: 'S4',
    order: 4,
    kind: 'scene',
    zone: 'E. EUR',
    beat: 'Conflict',
    tier: 'REPORTED',
    label: '[REPORTED]',
    artwork: 'scene_ukraine_drones',
    location: 'UKRAINE',
    pin: [31.5, 50.5],
    headline: '155 drones fired; 110 downed',
    standfirst: 'Ukraine Air Force: 110 of 155 Russian drones downed; 9 regions hit; 4 killed, 3 in Nizhyn.',
    credit: 'Ukraine Air Force • Ukrinform',
    metric: {
      order: 4,
      numeral: '155',
      heading: 'RUSSIAN DRONES FIRED',
      caption: 'Russian drones fired; 110 downed',
      accentHex: '#FECACA',
    },
  },
  {
    id: 'S5',
    order: 5,
    kind: 'scene',
    zone: 'W. EUR',
    beat: 'Economy',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    artwork: 'scene_germany_budget',
    location: 'BERLIN',
    pin: [13.4, 52.5],
    headline: 'Bundestag backs €556bn budget',
    standfirst: 'Lower house votes 317-260 on 2027 plan; €210bn+ debt funds defence & €12bn Ukraine aid.',
    credit: 'Bundestag • DW • Reuters',
    metric: {
      order: 5,
      numeral: '€556bn',
      heading: 'GERMANY 2027 BUDGET',
      caption: 'Germany 2027 federal budget',
      accentHex: '#E2E8F0',
    },
  },
  {
    id: 'S6',
    order: 6,
    kind: 'scene',
    zone: 'E. ASIA',
    beat: 'Economy',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    artwork: 'scene_china_stimulus',
    location: 'BEIJING',
    pin: [116.4, 39.9],
    headline: 'China pledge lifts CSI +4.2%',
    standfirst: 'State Council vows state-fund support; CSI 300 jumps +4.2%, Shanghai +3.7% (2-yr best).',
    credit: 'State Council • CSI • Reuters',
    metric: {
      order: 3,
      numeral: '+4.2%',
      heading: 'CHINA CSI 300',
      caption: 'China CSI 300 on state-fund pledge',
      accentHex: '#FDE047',
    },
  },
  {
    id: 'S7',
    order: 7,
    kind: 'scene',
    zone: 'M. EAST',
    beat: 'Conflict',
    tier: 'REPORTED',
    label: '[REPORTED]',
    artwork: 'scene_gaza_msf',
    location: 'GAZA CITY',
    pin: [34.5, 31.5],
    headline: 'Gaza MSF clinic struck; 2 killed',
    standfirst: 'MSF calls it a direct hit on staff; Israel says the two guards were Hamas fighters.',
    credit: 'MSF • Israeli military • CNN',
  },
  {
    id: 'S8',
    order: 8,
    kind: 'scene',
    zone: 'S. ASIA',
    beat: 'Politics',
    tier: 'REPORTED',
    label: '[REPORTED]',
    artwork: 'scene_india_parliament',
    location: 'NEW DELHI',
    pin: [77.2, 28.6],
    headline: 'Cabinet backs 50% bigger house',
    standfirst: "Draft bill would add 50% Lok Sabha seats & 33% women quota; states' shares would stay frozen to 2051.",
    credit: 'India Cabinet • The Hindu',
  },
  {
    id: 'S9',
    order: 9,
    kind: 'scene',
    zone: 'N. AMER',
    beat: 'Justice',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    artwork: 'scene_canada_court',
    location: 'CANADA',
    pin: [-76.0, 56.5],
    headline: 'Canada court backs Quebec Bill 21',
    standfirst: 'Supreme Court 6-1 ruling shields public-sector religious-symbol ban under Charter.',
    credit: 'Supreme Court of Canada • AP',
    utcAnchor: { order: 4, utc: '14:45', caption: 'Canada Bill 21' },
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
    pin: [39.7, -4.0],
    headline: 'Kenya pastor guilty in 123 deaths',
    standfirst: 'Mombasa court convicts cult leader Paul Mackenzie Fri over Shakahola starvations.',
    credit: 'Kenya Courts • Al Jazeera',
  },
  {
    id: 'S11',
    order: 11,
    kind: 'scene',
    zone: 'GLOBAL',
    beat: 'Health',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    artwork: 'scene_un_hunger',
    location: 'UN HOTSPOTS',
    pin: [26.5, 14.5],
    headline: 'UN warns: 16 hunger hotspots',
    standfirst: 'FAO/WFP: up from 13; worst hit are Sudan, S. Sudan, Somalia, N. Nigeria & Yemen.',
    credit: 'UN FAO • WFP • Reuters',
    metric: {
      order: 6,
      numeral: '16',
      heading: 'UN HUNGER HOTSPOTS',
      caption: 'UN hunger hotspots, up from 13',
      accentHex: '#FDBA74',
    },
  },
  {
    id: 'S12',
    order: 12,
    kind: 'scene',
    zone: 'LATAM',
    beat: 'Diplomacy',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    artwork: 'scene_mexico_protest',
    location: 'MEXICO CITY',
    pin: [-99.1, 19.4],
    headline: 'Mexico protests US cartel tip line',
    standfirst: 'Sheinbaum files formal note over DEA hotline: coordination, not subordination.',
    credit: 'Mexican Presidency • AP • PBS',
  },
  {
    id: 'S13',
    order: 13,
    kind: 'scene',
    zone: 'E. ASIA',
    beat: 'Sports',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    artwork: 'scene_malinin_skating',
    location: 'TOKYO',
    pin: [140.0, 36.0],
    headline: 'Malinin sets 114.81 world record',
    standfirst: "Figure skating, Tokyo: tops Nathan Chen's 113.97 (Beijing 2022).",
    credit: 'ISU • NHK Trophy • Japan Times',
  },

  // ---- 24 ALSO ON Single-Line Reports (#14-#37: regional order, explicit attributions, 0 forecast filler) ----
  {
    id: 'A14',
    order: 14,
    kind: 'also',
    zone: 'GLOBAL',
    beat: 'Trade',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'Amazon Black Friday strikes hit 20+ nations, Germany',
    standfirst: 'ver.di walkouts across 11 German hubs join global rallies over collective pay pact.',
    oneLiner: 'Amazon Black Friday strikes hit 20+ nations',
    credit: 'UNI Global • ver.di',
  },
  {
    id: 'A15',
    order: 15,
    kind: 'also',
    zone: 'W. EUR',
    beat: 'Economy',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'INSEE revises France Q3 GDP down to -0.2%',
    standfirst: 'INSEE detailed Q3 release at 08:45 CET revises GDP contraction from -0.1% flash.',
    oneLiner: 'INSEE revises France Q3 GDP down to -0.2%',
    credit: 'INSEE',
    utcAnchor: { order: 3, utc: '07:45', caption: 'France Q3 GDP' },
  },
  {
    id: 'A16',
    order: 16,
    kind: 'also',
    zone: 'W. EUR',
    beat: 'Tech',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'UK DWP cyber incident takes online welfare portals offline',
    standfirst: 'Department for Work and Pensions shuts digital portals Fri after unusual activity.',
    oneLiner: 'UK DWP cyber incident shuts welfare sites',
    credit: 'UK DWP • Guardian',
  },
  {
    id: 'A17',
    order: 17,
    kind: 'also',
    zone: 'W. EUR',
    beat: 'Politics',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'Spain campaign rallies end Fri ahead of Sun vote',
    standfirst: 'Final rallies close Friday midnight CET before Sunday 29 Nov general election.',
    oneLiner: 'Spain rallies end Fri ahead of Sunday vote',
    credit: 'Reuters • Guardian',
    utcAnchor: { order: 6, utc: '23:00', caption: 'Spain rallies end' },
  },
  {
    id: 'A18',
    order: 18,
    kind: 'also',
    zone: 'W. EUR',
    beat: 'Disaster',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Spanish Maritime Rescue: at least 8 die off El Hierro',
    standfirst: 'Spanish Maritime Rescue reports at least 8 dead and ~90 saved off Canary Island Fri.',
    oneLiner: 'Spanish Maritime Rescue: at least 8 die off El Hierro',
    credit: 'Spanish Maritime Rescue • AFP',
  },
  {
    id: 'A19',
    order: 19,
    kind: 'also',
    zone: 'E. EUR',
    beat: 'Defence',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Putin commissions Zircon nuclear submarine Perm',
    standfirst: 'Submarine Perm joins Russian Navy at Severodvinsk fitted standard with Zircon missiles.',
    oneLiner: 'Putin commissions Zircon nuclear sub Perm',
    credit: 'Kremlin • Al Jazeera',
  },
  {
    id: 'A20',
    order: 20,
    kind: 'also',
    zone: 'E. EUR',
    beat: 'Conflict',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'Leningrad gov says 45 Ukrainian drones downed near St Petersburg',
    standfirst: 'Leningrad Gov. Drozdenko reports Fri interceptions; Pulkovo Airport briefly halted.',
    oneLiner: 'Leningrad gov: 45 Ukraine drones downed, St Petersburg',
    credit: 'Leningrad Gov. • Meduza',
  },
  {
    id: 'A21',
    order: 21,
    kind: 'also',
    zone: 'E. EUR',
    beat: 'Politics',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'Belgrade students pick chemist Saicic for vote',
    standfirst: 'Student movement nominates Radomir Saicic for December election.',
    oneLiner: 'Belgrade students pick chemist Saicic for vote',
    credit: 'PBS • Anadolu',
  },
  {
    id: 'A22',
    order: 22,
    kind: 'also',
    zone: 'M. EAST',
    beat: 'Conflict',
    tier: 'CLAIM',
    label: '[CLAIM]',
    headline: 'Iran Navy says tanker hit Hormuz mine; unverified',
    standfirst: 'IRGC claims unauthorised ship north of Ghavam Island burned; no independent proof.',
    oneLiner: 'Iran Navy says tanker hit Hormuz mine',
    credit: 'IRGC • AP',
  },
  {
    id: 'A23',
    order: 23,
    kind: 'also',
    zone: 'M. EAST',
    beat: 'Conflict',
    tier: 'CLAIM',
    label: '[CLAIM]',
    headline: 'Yemen Al-Turba strike kills 11, Houthis blame Saudi',
    standfirst: 'Houthi health ministry blames Saudi coalition; toll unverified, coalition silent, Taiz officials deny.',
    oneLiner: 'Yemen Al-Turba strike kills 11, Houthis blame Saudi',
    credit: 'AP • New Arab',
  },
  {
    id: 'A24',
    order: 24,
    kind: 'also',
    zone: 'M. EAST',
    beat: 'Diplomacy',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'Lebanon PM cites UN plan to extend peacekeepers',
    standfirst: 'PM Nawaf Salam tells AP Friday of French-backed proposal to keep UN force in south.',
    oneLiner: 'Lebanon PM cites plan to keep UN peacekeepers',
    credit: 'AP Exclusive • WashPost',
  },
  {
    id: 'A25',
    order: 25,
    kind: 'also',
    zone: 'S.S. AFR',
    beat: 'Trade',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Coca-Cola HBC seals $2.6B Africa bottler deal',
    standfirst: 'Completes acquisition of 75% stake in Coca-Cola Beverages Africa.',
    oneLiner: 'Coca-Cola HBC seals $2.6B Africa bottler deal',
    credit: 'BusinessWire • Reuters',
  },
  {
    id: 'A26',
    order: 26,
    kind: 'also',
    zone: 'N. AFR',
    beat: 'Disaster',
    tier: 'CLAIM',
    label: '[CLAIM]',
    headline: 'Pakistan probes unverified Libya boat capsizing',
    standfirst: 'Foreign Office checks unverified reports of migrant boat disaster.',
    oneLiner: 'Pakistan probes unverified Libya boat sinking',
    credit: 'Tribune • Arab News',
  },
  {
    id: 'A27',
    order: 27,
    kind: 'also',
    zone: 'S.S. AFR',
    beat: 'Science',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'Science Adv.: 20 African coastal cities sinking',
    standfirst: 'Virginia Tech/ESA radar study Fri flags Lagos and Alexandria subsidence.',
    oneLiner: 'Study: 20 African coastal cities sinking fast',
    credit: 'Science Advances',
  },
  {
    id: 'A28',
    order: 28,
    kind: 'also',
    zone: 'E. ASIA',
    beat: 'Economy',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Tokyo core CPI hits 2.9%; Nikkei rises +2.11%',
    standfirst: 'Nov core inflation speeds up from 2.6% in Oct, fastest in 16 mos; Nikkei closes 58,711.',
    oneLiner: 'Tokyo core CPI hits 2.9%; Nikkei +2.11%',
    credit: 'Japan MIC • Reuters',
    utcAnchor: { order: 2, utc: '06:30', caption: 'Nikkei +2.11%' },
  },
  {
    id: 'A29',
    order: 29,
    kind: 'also',
    zone: 'E. ASIA',
    beat: 'Tech',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'Bloomberg finds banned Nvidia AI racks in Shanghai',
    standfirst: 'Loan filings show export-restricted Blackwell servers pledged in Shanghai data center.',
    oneLiner: 'Bloomberg finds banned Nvidia racks in Shanghai',
    credit: 'Bloomberg',
  },
  {
    id: 'A30',
    order: 30,
    kind: 'also',
    zone: 'SE ASIA',
    beat: 'Trade',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'ASEAN, CPTPP & EU wrap Hanoi trade talks',
    standfirst: '11th CPTPP Commission concludes regional trade & supply-chain dialogues in Hanoi.',
    oneLiner: 'ASEAN, CPTPP & EU wrap Hanoi trade talks',
    credit: 'VietnamPlus • AsiaOne',
  },
  {
    id: 'A31',
    order: 31,
    kind: 'also',
    zone: 'SE ASIA',
    beat: 'Climate',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Thailand will give Myanmar river-arsenic proof by Jan',
    standfirst: 'Deputy PM Yodchanan Wongsawat tells Reuters Fri Bangkok will send Myanmar conclusive mine-arsenic proof by Jan.',
    oneLiner: 'Thailand will give Myanmar river-arsenic proof by Jan',
    credit: 'Thai Govt • Reuters',
  },
  {
    id: 'A32',
    order: 32,
    kind: 'also',
    zone: 'S. ASIA',
    beat: 'Diplomacy',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Islamabad hosts Makkah defence-pact talks',
    standfirst: 'Pakistan, Saudi Arabia and Turkey hold alliance committee session.',
    oneLiner: 'Islamabad hosts Makkah defence-pact talks',
    credit: 'MFA Turkey • The Hindu',
  },
  {
    id: 'A33',
    order: 33,
    kind: 'also',
    zone: 'N. AMER',
    beat: 'Tech',
    tier: 'REPORTED',
    label: '[REPORTED]',
    headline: 'US Air Force cloud breach reported (Reuters)',
    standfirst: "Reuters Fri exclusive cites control-plane flaw disrupting military 'Cloud One' ops.",
    oneLiner: 'US Air Force cloud breach reported (Reuters)',
    credit: 'Reuters Exclusive • Guardian',
  },
  {
    id: 'A34',
    order: 34,
    kind: 'also',
    zone: 'N. AMER',
    beat: 'Tech',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'OpenAI countersues Apple on AI hardware secrets',
    standfirst: 'California federal filing Fri accuses Apple of coercing shared supply-chain firms.',
    oneLiner: 'OpenAI countersues Apple over hardware secrets',
    credit: 'US Federal Court • CNN',
  },
  {
    id: 'A35',
    order: 35,
    kind: 'also',
    zone: 'LATAM',
    beat: 'Politics',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Brazil top court keeps Brasilia bank ex-chief jailed',
    standfirst: 'Supreme Court chief Fachin upholds preventive detention of former Banco de Brasilia head.',
    oneLiner: 'Brazil top court keeps Brasilia bank ex-head jailed',
    credit: 'STF Brazil • Globo • EBC',
  },
  {
    id: 'A36',
    order: 36,
    kind: 'also',
    zone: 'OCEANIA',
    beat: 'Sports',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'England rout Australia for 108 in Brisbane T20; Overton 5-12',
    standfirst: 'Jamie Overton takes 5 for 12 as Australia fall to lowest home T20I total; England win by 7 wkts.',
    oneLiner: 'Brisbane T20: Overton 5-12 routs Australia for 108',
    credit: 'Al Jazeera • Sky Sports',
  },
  {
    id: 'A37',
    order: 37,
    kind: 'also',
    zone: 'OCEANIA',
    beat: 'Diplomacy',
    tier: 'OFFICIAL',
    label: '[OFFICIAL]',
    headline: 'Australia sanctions two over Iran-linked arson',
    standfirst: 'FM Penny Wong imposes counter-terror financing sanctions over 2024 synagogue/deli fires.',
    oneLiner: 'Australia sanctions two over Iran-linked arson',
    credit: 'Australia DFAT • Iran Intl',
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
    guardTokens: ['gaza strikes', '10 killed'],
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

// Structured future-date boundary registry: 3 major weekend elections NOT yet happened on Friday 27 Nov 2026.
const FUTURE_DATE_EXCLUSIONS: readonly DateGateExclusion[] = [
  {
    event: 'Taiwan local elections',
    priorDate: 'Sat 28 Nov',
    guardTokens: ['chiang wan-an', 'taiwan voters', 'nine-in-one results'],
  },
  {
    event: 'Victoria state election',
    priorDate: 'Sat 28 Nov',
    guardTokens: ['jess wilson', 'victoria voters', 'victoria coalition wins'],
  },
  {
    event: 'Spain general election',
    priorDate: 'Sun 29 Nov',
    guardTokens: ['spain votes today', 'spanish polls open', 'feijoo wins'],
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
      pinTarget: st.pinTarget,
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
      pinTarget: st.pinTarget,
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

// Cartographic world landmasses (Rev-9: detailed Italy boot, UK+Ireland, Caribbean Cuba/Hispaniola,
// Iceland, Sri Lanka, Taiwan, New Guinea, Tasmania, and prominent 2-island New Zealand).
const WORLD_LANDMASSES: readonly (readonly Vec2[])[] = [
  // North & Central America
  [[-166, 65], [-140, 70], [-115, 69], [-85, 63], [-60, 52], [-66, 42], [-76, 35], [-81, 25], [-83, 29], [-90, 29], [-97, 26], [-96, 19], [-88, 21], [-84, 9], [-78, 8], [-85, 11], [-92, 14], [-106, 20], [-112, 31], [-117, 32], [-125, 49], [-145, 60]],
  // Greenland
  [[-52, 60], [-42, 76], [-20, 78], [-25, 66], [-44, 59]],
  // Iceland
  [[-24, 65], [-14, 66], [-14, 63.5], [-23, 63.5]],
  // Caribbean: Cuba & Hispaniola (clearly visible between Florida, Mexico & South America)
  [[-85, 22], [-79, 23.2], [-74, 20.5], [-77, 19.6], [-82.5, 21.3]],
  [[-74, 19.8], [-68, 18.8], [-69, 17.5], [-73.8, 18.0]],
  // South America
  [[-80, 9], [-62, 11], [-48, -1], [-35, -8], [-40, -23], [-56, -38], [-68, -54], [-74, -46], [-72, -18], [-81, -5]],
  // Unified Eurasia (seamless Europe + Asia with Iberian, Italian boot, Adriatic, Balkan, Scandinavian, Indian & Arabian coastlines)
  [
    [-9.5, 37], [-5.5, 36], [0, 38], [5, 43.5], [8.5, 44.5], [12.5, 41.5], [16, 38], [18.5, 40.5],
    [14, 44.5], [16.5, 43], [21, 39], [23.5, 37], [26.5, 41], [35, 36.5], [35, 29], [48, 14],
    [59, 22], [56, 26], [67, 24], [77, 8], [88, 22], [98, 16], [104, 1], [108, 16], [122, 23],
    [121, 38], [124, 39], [127, 35], [132, 42], [142, 54], [170, 65], [135, 70], [80, 73],
    [45, 68], [28, 71], [18, 69], [11, 63], [5, 60], [11, 56], [8.5, 55], [2, 51], [-5, 48.5], [-9, 43],
  ],
  // Sicily
  [[12.5, 38], [15.8, 38.2], [15.0, 36.6], [12.5, 37.5]],
  // Great Britain (UK)
  [[-5.5, 50], [1.8, 51.3], [1.6, 53], [-1.5, 55.8], [-2.0, 58.6], [-5.5, 58.2], [-5.0, 54.5], [-4.5, 51.5]],
  // Ireland
  [[-10.2, 51.8], [-6.2, 52.2], [-5.8, 55.2], [-9.8, 54.8]],
  // Africa
  [[-17, 15], [-6, 35], [11, 37], [25, 32], [33, 31], [43, 12], [51, 11], [40, -10], [34, -26], [20, -35], [13, -18], [9, 3], [-8, 5]],
  // Madagascar
  [[44, -25], [49, -13], [50, -20], [46, -26]],
  // Sri Lanka
  [[79.8, 9.7], [81.8, 7.2], [80.4, 5.9], [79.8, 7.6]],
  // Taiwan
  [[120.2, 25.3], [122.0, 25.0], [121.0, 21.9], [120.0, 22.8]],
  // Japan (Kyushu-Honshu-Hokkaido arc)
  [[130, 31.5], [135, 34], [140.5, 35.5], [141.8, 41], [145, 43.5], [141.5, 45.2], [139.5, 41.5], [136.5, 37], [131.5, 34]],
  // Sumatra & Java
  [[96, 5], [105, -6], [115, -8], [118, -5], [106, -3], [98, 2]],
  // Borneo
  [[110, 1], [119, 5], [118, -3], [110, -3]],
  // Philippines
  [[121, 18.5], [126, 7], [122, 7], [120, 15]],
  // New Guinea
  [[131, -1.5], [141, -2.5], [150, -10.5], [145, -8.5], [135, -5]],
  // Australia + Tasmania
  [[114, -22], [130, -12], [142, -11], [153, -26], [148, -38], [136, -35], [115, -34]],
  [[145, -40.8], [148.5, -41.0], [147.0, -43.5], [145.0, -42.5]],
  // New Zealand — prominent North Island & South Island cleanly visible east of Pin #1
  [[172.5, -33.5], [176.2, -36.5], [178.8, -37.8], [176.5, -41.5], [174.2, -41.2], [173.5, -38.0]],
  [[173.8, -41.3], [174.4, -42.8], [171.2, -46.2], [167.2, -47.6], [166.2, -45.6], [170.8, -42.2]],
];

// ============================================================================
// PART 5: Three BIG Hero Scenes (Revision v5) + Ten Panoramic Scenes
// ============================================================================

type SmallSceneKind =
  | 'scene_ukraine_drones'
  | 'scene_germany_budget'
  | 'scene_china_stimulus'
  | 'scene_gaza_msf'
  | 'scene_india_parliament'
  | 'scene_canada_court'
  | 'scene_kenya_verdict'
  | 'scene_un_hunger'
  | 'scene_mexico_protest'
  | 'scene_malinin_skating';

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

function drawHeroShipDisabled(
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
    // 1. Crisp Gulf of Oman late-afternoon sky (clear azure to warm sand horizon)
    surf.gradV(x, y, w, 46, parseHex('#1D4E89'), parseHex('#60A5FA'));
    surf.gradV(x, y + 46, w, 30, parseHex('#60A5FA'), parseHex('#FDE68A'));
    surf.ellipse(x + 68, y + 36, 36, 4.5, parseHex('#EFF6FF'), 0.28);
    surf.ellipse(x + 128, y + 29, 30, 3.8, parseHex('#EFF6FF'), 0.22);

    // 2. Distant Iranian & Musandam desert coastal ridges along the horizon
    surf.polygon(
      [
        [x, y + 76],
        [x + 26, y + 66],
        [x + 58, y + 68],
        [x + 92, y + 76],
      ],
      parseHex('#B08968'),
      0.56,
    );
    surf.polygon(
      [
        [x + 150, y + 76],
        [x + 174, y + 65],
        [x + 206, y + 61],
        [x + 234, y + 64],
        [x + w, y + 60],
        [x + w, y + 76],
      ],
      parseHex('#C2B280'),
      0.72,
    );

    // 3. Deep Gulf of Oman waters (y+75..y+h) + sunlit horizon line + wave glints
    surf.gradV(x, y + 75, w, h - 75, parseHex('#0369A1'), parseHex('#0C2D48'));
    surf.line(x, y + 75.5, x + w, y + 75.5, 1.0, parseHex('#FEF3C7'), 0.72);

    const waves: readonly [number, number, number][] = [
      [x + 16, y + 122, 24],
      [x + 56, y + 130, 26],
      [x + 104, y + 125, 22],
      [x + 152, y + 132, 28],
      [x + 196, y + 120, 24],
      [x + 214, y + 102, 18],
      [x + 188, y + 136, 20],
      [x + 26, y + 135, 18],
      [x + 122, y + 136, 22],
    ];
    for (const [wx, wy, wl] of waves) {
      surf.line(wx, wy, wx + wl, wy, 1.1, parseHex('#BAE6FD'), 0.48);
    }

    // 4. US Military Strike Aircraft banking upward in mid-sky + curved precision contrail
    const contrail = quadPoints([x + 34, y + 84], [x + 76, y + 52], [x + 114, y + 40], 14);
    surf.polyline(contrail, 1.5, PALETTE.white, 0.58);
    surf.polyline(
      quadPoints([x + 42, y + 81], [x + 79, y + 54], [x + 114, y + 41], 12),
      0.8,
      parseHex('#FDE68A'),
      0.62,
    );
    // Jet silhouette banking up-right (x+110..x+148, y+30..y+47)
    surf.polygon(
      [
        [x + 112, y + 41],
        [x + 132, y + 36],
        [x + 148, y + 33],
        [x + 136, y + 40],
        [x + 141, y + 46],
        [x + 126, y + 42],
        [x + 116, y + 46],
        [x + 119, y + 42],
      ],
      parseHex('#1E293B'),
    );
    surf.line(x + 115, y + 40.5, x + 147, y + 33.5, 1.0, parseHex('#CBD5E1'), 0.85);
    surf.polygon(
      [
        [x + 122, y + 38.5],
        [x + 128, y + 30.5],
        [x + 133, y + 36.5],
      ],
      parseHex('#334155'),
    );

    // 5. Focused Stern Smoke Plume (propulsion disabled at stern, crew area safe)
    surf.ellipse(x + 28, y + 72, 11, 8, parseHex('#374151'), 0.82);
    surf.ellipse(x + 22, y + 59, 13, 9, parseHex('#4B5563'), 0.72);
    surf.ellipse(x + 18, y + 46, 14, 8, parseHex('#6B7280'), 0.56);
    surf.ellipse(x + 14, y + 35, 12, 6, parseHex('#9CA3AF'), 0.40);

    // 6. Primary Subject: Bulk Carrier M/V Pacific Archer (x+28..x+202, y+58..y+112)
    // Waterline spray & slowing wake behind stern
    surf.line(x + 10, y + 110.5, x + 200, y + 110.5, 2.0, parseHex('#E0F2FE'), 0.62);
    surf.polyline(
      [
        [x + 8, y + 114],
        [x + 24, y + 111],
        [x + 42, y + 115],
      ],
      1.3,
      PALETTE.white,
      0.55,
    );

    // Dark steel bulk-carrier hull with tall flared bow on right
    surf.polygon(
      [
        [x + 28, y + 87],
        [x + 182, y + 87],
        [x + 204, y + 80],
        [x + 194, y + 110],
        [x + 32, y + 110],
      ],
      parseHex('#1E293B'),
    );
    // Deck sheer highlight band
    surf.polygon(
      [
        [x + 28, y + 87],
        [x + 182, y + 87],
        [x + 204, y + 80],
        [x + 201, y + 85],
        [x + 182, y + 90.5],
        [x + 29, y + 90.5],
      ],
      parseHex('#475569'),
    );
    // Crimson lower boot-topping waterline
    surf.rect(x + 32, y + 104, 163, 6, parseHex('#991B1B'));
    surf.line(x + 32, y + 103.5, x + 196, y + 103.5, 0.9, parseHex('#E2E8F0'), 0.45);

    // 4 Bulk-Carrier Cargo Hold Hatch Covers + 3 Deck Cranes (distinctive bulk carrier profile!)
    for (let hIdx = 0; hIdx < 4; hIdx++) {
      const hx = x + 76 + hIdx * 26;
      surf.rect(hx, y + 80.5, 21, 6.5, parseHex('#B45309'));
      surf.rect(hx + 1, y + 80.5, 19, 1.8, parseHex('#F59E0B'), 0.78);
      surf.frame(hx, y + 80.5, 21, 6.5, 0.7, parseHex('#78350F'));
    }
    for (let cIdx = 0; cIdx < 3; cIdx++) {
      const cx = x + 99 + cIdx * 26;
      surf.rect(cx - 1.5, y + 73, 3, 14, parseHex('#CBD5E1'));
      surf.line(cx, y + 73.5, cx + 11, y + 66.5, 1.2, parseHex('#E2E8F0'));
    }

    // White Stern Bridge Superstructure (x+40..x+70, y+57..y+87) + funnel + radar mast
    surf.polygon(
      [
        [x + 41, y + 66],
        [x + 49, y + 66],
        [x + 51, y + 75],
        [x + 40, y + 75],
      ],
      parseHex('#334155'),
    );
    surf.rect(x + 41.5, y + 68, 7.6, 2.2, parseHex('#D97706'));
    surf.rect(x + 42, y + 73, 28, 14, PALETTE.white);
    surf.rect(x + 45, y + 66, 23, 7.5, parseHex('#F1F5F9'));
    surf.rect(x + 48, y + 60.5, 17, 5.5, PALETTE.white);
    surf.rect(x + 50, y + 62, 13, 2.2, parseHex('#0F172A'));
    surf.rect(x + 47, y + 68.5, 18, 2.0, parseHex('#1E293B'));
    surf.rect(x + 45, y + 77, 22, 2.0, parseHex('#334155'));
    surf.line(x + 56, y + 51, x + 56, y + 60.5, 1.2, parseHex('#E2E8F0'));
    surf.line(x + 51, y + 55, x + 61, y + 55, 0.9, parseHex('#CBD5E1'));

    // 7. Focused Stern Propulsion Strike Burst (x+22..x+44, y+78..y+100) + water splash
    surf.circle(x + 31, y + 90, 14, parseHex('#F97316'), 0.28);
    surf.polygon(
      [
        [x + 21, y + 97],
        [x + 25, y + 81],
        [x + 31, y + 85],
        [x + 35, y + 77],
        [x + 40, y + 88],
        [x + 43, y + 97],
      ],
      parseHex('#EA580C'),
    );
    surf.polygon(
      [
        [x + 25, y + 96],
        [x + 29, y + 84],
        [x + 34, y + 83],
        [x + 38, y + 96],
      ],
      parseHex('#FACC15'),
    );
    surf.circle(x + 31, y + 92, 3.8, parseHex('#FEF9C3'), 0.92);
    // White splash plumes off disabled rudder/propeller
    surf.ellipse(x + 22, y + 105, 8, 3.8, PALETTE.white, 0.85);
    surf.ellipse(x + 31, y + 107, 10, 3.0, parseHex('#BAE6FD'), 0.72);

    // 8. Gulf of Oman Mini-Map Inset (x+163..x+245, y+25..y+65, zero label/coastline collision)
    const ix = x + 163;
    const iy = y + 25;
    const iw = 82;
    const ih = 40;
    surf.rect(ix + 1.8, iy + 1.8, iw, ih, parseHex('#0F172A'), 0.42);
    surf.clipRegion(ix, iy, iw, ih, () => {
      surf.rect(ix, iy, iw, ih, parseHex('#0C4A6E'));
      // Northern Iran coast (Bandar Abbas) cleanly occupying iy..iy+11.5
      surf.polygon(
        [
          [ix, iy],
          [ix + iw, iy],
          [ix + iw, iy + 11.5],
          [ix + 58, iy + 10.5],
          [ix + 39, iy + 9.0],
          [ix + 16, iy + 12.0],
          [ix, iy + 10.0],
        ],
        parseHex('#D6C7A1'),
      );
      // Southern Oman / Musandam landmass occupying iy+20.5..iy+31 with clean left plateau for OMAN label
      surf.polygon(
        [
          [ix, iy + 31],
          [ix, iy + 22.5],
          [ix + 22, iy + 22.0],
          [ix + 36, iy + 19.5],
          [ix + 47, iy + 23.5],
          [ix + 64, iy + 27.5],
          [ix + iw, iy + 28.5],
          [ix + iw, iy + 31],
        ],
        parseHex('#C2B280'),
      );
      // Crisp coastline highlights
      surf.polyline(
        [
          [ix, iy + 10.0],
          [ix + 16, iy + 12.0],
          [ix + 39, iy + 9.0],
          [ix + 58, iy + 10.5],
          [ix + iw, iy + 11.5],
        ],
        0.7,
        parseHex('#92400E'),
        0.55,
      );
      surf.polyline(
        [
          [ix, iy + 22.5],
          [ix + 22, iy + 22.0],
          [ix + 36, iy + 19.5],
          [ix + 47, iy + 23.5],
          [ix + 64, iy + 27.5],
          [ix + iw, iy + 28.5],
        ],
        0.7,
        parseHex('#92400E'),
        0.55,
      );
      // IRAN centered cleanly on northern tan landmass
      chk(
        assertTextFits(surf, 'IRAN', ix + 21, iy + 2.8, 30, {
          size: 5.5,
          color: PALETTE.ink,
          weight: 1.85,
          align: 'center',
        }),
      );
      // OMAN placed cleanly INSIDE lower-left Oman tan plateau (far clear of coastline & yellow route)
      chk(
        assertTextFits(surf, 'OMAN', ix + 20, iy + 24.4, 30, {
          size: 5.2,
          color: PALETTE.ink,
          weight: 1.85,
          align: 'center',
        }),
      );
      // Departure dot at Bandar Abbas + dashed route to strike point in open water of Gulf of Oman
      surf.circle(ix + 40, iy + 10.2, 1.8, PALETTE.navy);
      surf.line(ix + 42, iy + 11.4, ix + 58, iy + 18.0, 1.1, parseHex('#FDE047'), 0.92);
      surf.ring(ix + 61, iy + 19.2, 4.6, 1.0, parseHex('#FCA5A5'), 0.88);
      surf.circle(ix + 61, iy + 19.2, 2.3, parseHex('#EF4444'));
      surf.circle(ix + 61, iy + 19.2, 0.9, PALETTE.white);
      // Bottom navy label bar
      surf.rect(ix, iy + ih - 9.0, iw, 9.0, PALETTE.navy);
      chk(
        assertTextFits(surf, 'GULF OF OMAN', ix + iw * 0.5, iy + ih - 7.3, iw - 6, {
          size: 5.4,
          color: PALETTE.goldBright,
          weight: 1.85,
          tracking: 0.03,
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
      case 'scene_ukraine_drones': {
        // Uncluttered night Ukraine air-defense sky (1 pill top-left only; freed right sky holds bold drones + intercepts)
        surf.gradV(x, y, w, h, parseHex('#070D1F'), parseHex('#172554'));
        // Sweeping cyan & amber air-defense searchlight beams rising across open right sky
        surf.polygon(
          [
            [x + 42, y + h],
            [x + 82, y + 3],
            [x + 102, y + 3],
          ],
          parseHex('#38BDF8'),
          0.19,
        );
        surf.polygon(
          [
            [x + 112, y + h],
            [x + 144, y + 3],
            [x + 162, y + 3],
          ],
          parseHex('#FDE047'),
          0.17,
        );
        // Silhouetted skyline, power pylon & railway track along lower edge
        surf.rect(x, y + h - 7.5, w, 7.5, parseHex('#0B1120'));
        surf.rect(x + 12, y + h - 14.5, 30, 8, parseHex('#1E293B'));
        surf.rect(x + 17, y + h - 12.5, 4.5, 3, parseHex('#F59E0B'), 0.8);
        surf.rect(x + 26, y + h - 12.5, 4.5, 3, parseHex('#F59E0B'), 0.8);
        // High-voltage transmission pylon
        const px = x + 64;
        surf.line(px - 6.5, y + h - 4, px, y + 20, 1.4, parseHex('#64748B'));
        surf.line(px + 6.5, y + h - 4, px, y + 20, 1.4, parseHex('#64748B'));
        surf.line(px - 10, y + 26, px + 10, y + 26, 1.3, parseHex('#94A3B8'));
        surf.line(px - 7.5, y + 32, px + 7.5, y + 32, 1.2, parseHex('#94A3B8'));
        // Railway cars right-lower
        surf.line(x + 90, y + h - 4.5, x + 180, y + h - 4.5, 1.2, parseHex('#94A3B8'));
        for (let car = 0; car < 3; car++) {
          surf.rect(x + 98 + car * 25, y + h - 12, 21, 7.2, parseHex('#334155'));
          surf.rect(x + 100 + car * 25, y + h - 10.5, 17, 1.6, parseHex('#60A5FA'), 0.6);
        }
        // Three larger, higher-contrast incoming delta-wing attack drones in freed open right sky
        const drones: readonly [number, number][] = [
          [x + 100, y + 16],
          [x + 138, y + 12],
          [x + 164, y + 24],
        ];
        for (const [dx, dy] of drones) {
          surf.line(dx + 8, dy - 3.5, dx + 22, dy - 8, 1.1, parseHex('#F87171'), 0.72);
          surf.polygon(
            [
              [dx - 8, dy + 1.5],
              [dx + 7, dy - 4.5],
              [dx + 5, dy + 5.5],
            ],
            parseHex('#F8FAFC'),
          );
        }
        // Two bold glowing intercept bursts for instant 300px readability
        for (const [bx, by, br] of [
          [x + 86, y + 14, 6.2],
          [x + 126, y + 23, 5.4],
        ] as const) {
          surf.circle(bx, by, br, parseHex('#F97316'), 0.65);
          surf.circle(bx, by, br * 0.55, parseHex('#FEF08A'), 0.96);
        }
        break;
      }

      case 'scene_germany_budget': {
        // Berlin dusk sky + prominent centered Reichstag glass dome & neoclassical facade (freed upper sky) + tricolor
        surf.gradV(x, y, w, h, parseHex('#1E3A5F'), parseHex('#475569'));
        const dcx = x + 102;
        // Larger luminous glass dome rising cleanly into unobstructed upper sky
        surf.ellipse(dcx, y + 20, 23, 15.5, parseHex('#BAE6FD'), 0.90);
        surf.ellipse(dcx, y + 20, 16, 13.0, parseHex('#E0F2FE'), 0.62);
        for (const rx of [-14, -7, 0, 7, 14]) {
          surf.line(dcx + rx * 0.6, y + 6.5, dcx + rx, y + 21, 0.95, parseHex('#1E293B'), 0.68);
        }
        surf.line(dcx - 20, y + 13, dcx + 20, y + 13, 0.85, parseHex('#334155'), 0.68);
        surf.line(dcx - 22, y + 18, dcx + 22, y + 18, 0.85, parseHex('#334155'), 0.68);
        // Sandstone Reichstag wings & pediment
        surf.rect(x + 30, y + 21, 144, 20, parseHex('#D6D3C4'));
        surf.rect(x + 24, y + 17, 22, 24, parseHex('#C7C3B2'));
        surf.rect(x + 158, y + 17, 22, 24, parseHex('#C7C3B2'));
        surf.polygon(
          [
            [dcx - 28, y + 22],
            [dcx, y + 13],
            [dcx + 28, y + 22],
          ],
          parseHex('#E7E5DB'),
        );
        // Portico columns
        surf.rect(dcx - 23, y + 23, 46, 17, parseHex('#334155'));
        for (let k = 0; k < 6; k++) {
          surf.rect(dcx - 20.5 + k * 7.8, y + 23, 3.6, 17, parseHex('#F8FAFC'));
        }
        // Wing windows
        for (let k = 0; k < 4; k++) {
          surf.rect(x + 50 + k * 6.0, y + 27, 3.2, 7.5, parseHex('#334155'));
          surf.rect(x + 131 + k * 6.0, y + 27, 3.2, 7.5, parseHex('#334155'));
        }
        // Bold German tricolor ribbon along lower base
        surf.rect(x, y + h - 5.4, w, 1.8, parseHex('#111827'));
        surf.rect(x, y + h - 3.6, w, 1.8, parseHex('#DC2626'));
        surf.rect(x, y + h - 1.8, w, 1.8, parseHex('#FACC15'));
        break;
      }

      case 'scene_china_stimulus': {
        // Beijing financial dusk + Great Hall left + towering emerald CSI breakout arrow across freed upper-right!
        surf.gradV(x, y, w, h, parseHex('#1A103C'), parseHex('#7F1D1D'));
        for (const gy of [y + 15, y + 28]) {
          surf.line(x + 78, gy, x + 182, gy, 0.65, PALETTE.white, 0.18);
        }
        // Left: Great Hall colonnade cleanly below BEIJING badge
        surf.rect(x + 8, y + 24, 56, 17.5, parseHex('#CBD5E1'));
        surf.rect(x + 6, y + 20.5, 60, 3.6, parseHex('#FDE047'));
        surf.rect(x + 14, y + 26, 44, 13.5, parseHex('#1E293B'));
        for (let k = 0; k < 6; k++) {
          surf.rect(x + 16 + k * 7.0, y + 26, 3.4, 13.5, parseHex('#F8FAFC'));
        }
        surf.circle(x + 36, y + 22.3, 2.2, parseHex('#DC2626'));
        surf.circle(x + 36, y + 22.3, 0.9, parseHex('#FDE047'));
        // Ascending gold market volume bars rising tall into freed right space
        const bars: readonly number[] = [8, 12, 16, 22, 28];
        for (let i = 0; i < bars.length; i++) {
          const bx = x + 84 + i * 18;
          const col = i >= 3 ? parseHex('#F59E0B') : parseHex('#D97706');
          surf.rect(bx, y + h - 3.6 - bars[i], 11.5, bars[i], col, i >= 3 ? 0.92 : 0.62);
        }
        // Bold emerald breakout curve + prominent arrowhead soaring into upper-right (instant 300px read)
        const csiPts: Vec2[] = [
          [x + 76, y + 37],
          [x + 100, y + 34],
          [x + 122, y + 29],
          [x + 146, y + 18],
          [x + 170, y + 10.5],
        ];
        surf.polyline(csiPts, 5.2, parseHex('#064E3B'), 0.62);
        surf.polyline(csiPts, 3.0, parseHex('#4ADE80'));
        surf.polygon(
          [
            [x + 177, y + 8.0],
            [x + 164, y + 7.5],
            [x + 169.5, y + 17.5],
          ],
          parseHex('#4ADE80'),
        );
        surf.circle(x + 170, y + 10.5, 2.8, PALETTE.white);
        // Bottom crimson-gold Chinese market ribbon
        surf.rect(x, y + h - 3.6, w, 2.0, parseHex('#DC2626'));
        surf.rect(x, y + h - 1.6, w, 1.6, parseHex('#FDE047'));
        break;
      }

      case 'scene_gaza_msf': {
        // Warm smoky Gaza dusk + bold white marked MSF medical clinic + rising dark smoke plume into freed right sky
        surf.gradV(x, y, w, h, parseHex('#78350F'), parseHex('#D97706'));
        surf.rect(x, y + 37, w, h - 37, parseHex('#57534E'));
        // Background urban blocks
        surf.rect(x + 6, y + 22, 24, 16, parseHex('#44403C'));
        surf.rect(x + 150, y + 21, 32, 17, parseHex('#292524'));
        // Dramatic rising charcoal smoke plume sweeping cleanly into freed upper-right sky
        surf.ellipse(x + 122, y + 28, 13, 8.5, parseHex('#1F2937'), 0.88);
        surf.ellipse(x + 136, y + 17, 17, 9.5, parseHex('#374151'), 0.82);
        surf.ellipse(x + 154, y + 8, 21, 8.5, parseHex('#4B5563'), 0.66);
        // Prominent white medical clinic building with bold red cross
        surf.rect(x + 48, y + 18, 68, 22, parseHex('#F8FAFC'));
        surf.rect(x + 48, y + 18, 68, 3.0, PALETTE.crimson);
        surf.frame(x + 48, y + 18, 68, 22, 0.9, parseHex('#475569'));
        // Bold Red Cross humanitarian emblem (extra crisp at 300px)
        surf.rect(x + 78, y + 23.5, 8, 13, PALETTE.crimson);
        surf.rect(x + 74, y + 27.5, 16, 5.2, PALETTE.crimson);
        // Clinic windows
        surf.rect(x + 55, y + 26, 10, 7, parseHex('#334155'));
        surf.rect(x + 99, y + 26, 10, 7, parseHex('#334155'));
        // Impact flash at right compound edge
        surf.circle(x + 118, y + 34, 5.5, parseHex('#F97316'), 0.86);
        surf.circle(x + 118, y + 34, 2.6, parseHex('#FEF08A'), 0.96);
        break;
      }

      case 'scene_india_parliament': {
        // Warm saffron-cream backdrop + Parliament left + crisp tricolor + large expanding Lok Sabha arc in freed right half
        surf.gradV(x, y, w, h, parseHex('#FFF7ED'), parseHex('#FFEDD5'));
        // Left: Indian Parliament sandstone colonnade below NEW DELHI badge
        surf.rect(x + 8, y + 24, 62, 17, parseHex('#B45309'));
        surf.rect(x + 10, y + 20, 58, 4.2, parseHex('#D97706'));
        for (let col = 0; col < 7; col++) {
          surf.rect(x + 13 + col * 8.0, y + 26, 3.8, 12.5, parseHex('#FEF3C7'));
        }
        // Standing Indian tricolor flag
        surf.line(x + 80, y + 12, x + 80, y + 41, 1.5, parseHex('#475569'));
        surf.rect(x + 81, y + 12.5, 19, 3.4, parseHex('#EA580C'));
        surf.rect(x + 81, y + 15.9, 19, 3.4, PALETTE.white);
        surf.rect(x + 81, y + 19.3, 19, 3.4, parseHex('#15803D'));
        surf.circle(x + 90.5, y + 17.6, 1.3, parseHex('#1E3A8A'));
        // Right half: Large prominent Lok Sabha expanding hemicycle (+50% seats + 33% women teal ring)
        const scx = x + 142;
        const scy = y + 39.5;
        const rings: readonly { r: number; count: number; col: RgbColor }[] = [
          { r: 12.5, count: 7, col: parseHex('#1E3A8A') },
          { r: 20.5, count: 10, col: parseHex('#EA580C') },
          { r: 28.5, count: 13, col: parseHex('#0F766E') },
        ];
        for (const ring of rings) {
          for (let k = 0; k < ring.count; k++) {
            const ang = Math.PI + (k / (ring.count - 1)) * Math.PI;
            const dx = scx + Math.cos(ang) * ring.r;
            const dy = scy + Math.sin(ang) * ring.r * 0.94;
            surf.circle(dx, dy, 2.35, ring.col);
          }
        }
        // Bottom tricolor accent rule
        surf.rect(x, y + h - 3.9, w, 1.3, parseHex('#EA580C'));
        surf.rect(x, y + h - 2.6, w, 1.3, PALETTE.white);
        surf.rect(x, y + h - 1.3, w, 1.3, parseHex('#15803D'));
        break;
      }

      case 'scene_canada_court': {
        // Ottawa sky + prominent Supreme Court of Canada green copper roof + Canadian flag + large gold scales in freed right
        surf.gradV(x, y, w, h, parseHex('#DBEAFE'), parseHex('#EFF6FF'));
        surf.rect(x, y + 40, w, h - 40, parseHex('#64748B'));
        // Distinctive steep green copper chateau roof rising taller in freed center space
        surf.polygon(
          [
            [x + 36, y + 25],
            [x + 49, y + 12],
            [x + 117, y + 12],
            [x + 130, y + 25],
          ],
          parseHex('#0F766E'),
        );
        surf.line(x + 49, y + 12, x + 117, y + 12, 1.3, parseHex('#5EEAD4'));
        // Limestone facade + fluted columns
        surf.rect(x + 38, y + 25, 90, 15.5, parseHex('#E7E5E4'));
        surf.rect(x + 56, y + 26.5, 54, 14, parseHex('#334155'));
        for (let k = 0; k < 6; k++) {
          surf.rect(x + 59 + k * 8.8, y + 26.5, 4.0, 14, parseHex('#F8FAFC'));
        }
        // Canadian flag motif left flank
        surf.rect(x + 8, y + 24, 6, 14, PALETTE.crimson);
        surf.rect(x + 14, y + 24, 10, 14, PALETTE.white);
        surf.rect(x + 24, y + 24, 6, 14, PALETTE.crimson);
        surf.circle(x + 19, y + 31, 2.7, PALETTE.crimson);
        surf.frame(x + 8, y + 24, 22, 14, 0.8, parseHex('#64748B'));
        // Large prominent golden scales of justice in freed right half
        const gx = x + 157;
        surf.line(gx, y + 11, gx, y + 38.5, 2.0, parseHex('#B45309'));
        surf.line(gx - 17, y + 15.5, gx + 17, y + 15.5, 1.8, parseHex('#B45309'));
        surf.rect(gx - 10, y + 38.0, 20, 2.8, parseHex('#92400E'));
        for (const px of [gx - 15, gx + 15]) {
          surf.line(px, y + 15.5, px - 5.0, y + 26, 1.0, parseHex('#B45309'));
          surf.line(px, y + 15.5, px + 5.0, y + 26, 1.0, parseHex('#B45309'));
          surf.polyline(arcPoints(px, y + 26, 6.2, 3.2, 0, 180, 10), 1.8, parseHex('#B45309'));
        }
        break;
      }

      case 'scene_kenya_verdict': {
        // Mombasa courtroom navy-slate + Kenyan tricolor base + oversized gavel & glowing golden scales in freed space
        surf.gradV(x, y, w, h, parseHex('#1E293B'), parseHex('#0F172A'));
        surf.rect(x, y + h - 5.1, w, 1.7, parseHex('#0F172A'));
        surf.rect(x, y + h - 3.4, w, 1.7, parseHex('#B91C1C'));
        surf.rect(x, y + h - 1.7, w, 1.7, parseHex('#15803D'));
        // Large mahogany judicial gavel & sound block left-center
        surf.roundRect(x + 18, y + 33.5, 38, 5.2, 1.6, parseHex('#92400E'));
        surf.roundFrame(x + 18, y + 33.5, 38, 5.2, 1.6, 0.8, parseHex('#F59E0B'), 0.8);
        surf.line(x + 42, y + 24, x + 72, y + 36.5, 3.6, parseHex('#B45309'));
        surf.polygon(
          [
            [x + 26, y + 23],
            [x + 44, y + 14.5],
            [x + 50, y + 24],
            [x + 32, y + 32.5],
          ],
          parseHex('#D97706'),
        );
        surf.line(x + 26, y + 23, x + 32, y + 32.5, 2.2, parseHex('#F5D06B'));
        surf.line(x + 44, y + 14.5, x + 50, y + 24, 2.2, parseHex('#F5D06B'));
        // Large glowing golden scales of justice in freed right half
        const sx = x + 132;
        surf.line(sx, y + 9, sx, y + 36.5, 2.1, PALETTE.goldBright);
        surf.rect(sx - 12, y + 36.0, 24, 3.0, PALETTE.gold);
        surf.line(sx - 23, y + 14, sx + 23, y + 14, 2.0, PALETTE.goldBright);
        surf.circle(sx, y + 10.5, 2.4, PALETTE.goldBright);
        for (const px of [sx - 21, sx + 21]) {
          surf.line(px, y + 14, px - 6.0, y + 26, 1.1, PALETTE.goldBright, 0.9);
          surf.line(px, y + 14, px + 6.0, y + 26, 1.1, PALETTE.goldBright, 0.9);
          surf.polyline(arcPoints(px, y + 26, 7.2, 3.6, 0, 180, 10), 2.0, PALETTE.goldBright);
        }
        break;
      }

      case 'scene_un_hunger': {
        // UN-navy map backdrop + Sahel/Horn/Yemen landmass + 5 glowing crisis beacons + tall bold 13->16 bars in freed right!
        surf.gradV(x, y, w, h, parseHex('#0C2340'), parseHex('#1E3A5F'));
        surf.line(x + 6, y + 24, x + 112, y + 24, 0.55, parseHex('#7DD3FC'), 0.2);
        surf.line(x + 6, y + 36, x + 112, y + 36, 0.55, parseHex('#7DD3FC'), 0.2);
        surf.line(x + 48, y + 18, x + 48, y + h, 0.55, parseHex('#7DD3FC'), 0.2);
        surf.line(x + 86, y + 18, x + 86, y + h, 0.55, parseHex('#7DD3FC'), 0.2);
        // Africa (Sahel to Horn) landmass below UN HOTSPOTS pill
        surf.polygon(
          [
            [x + 10, y + 24],
            [x + 46, y + 20],
            [x + 66, y + 22],
            [x + 85, y + 30],
            [x + 78, y + 41],
            [x + 56, y + 43.5],
            [x + 28, y + 42.5],
            [x + 12, y + 35],
          ],
          parseHex('#C8B894'),
        );
        // Arabian Peninsula (Yemen south tip)
        surf.polygon(
          [
            [x + 76, y + 19],
            [x + 99, y + 20.5],
            [x + 105, y + 29],
            [x + 88, y + 32],
            [x + 78, y + 26],
          ],
          parseHex('#D6C7A1'),
        );
        // 5 highest-concern hotspot beacons: N. Nigeria, Sudan, South Sudan, Somalia, Yemen
        const pulses: readonly [number, number][] = [
          [x + 26, y + 31],
          [x + 53, y + 26],
          [x + 56, y + 36],
          [x + 75, y + 36],
          [x + 90, y + 28],
        ];
        for (const [px, py] of pulses) {
          surf.circle(px, py, 5.8, parseHex('#EF4444'), 0.38);
          surf.ring(px, py, 4.3, 1.0, parseHex('#FDE047'), 0.9);
          surf.circle(px, py, 2.5, parseHex('#DC2626'));
          surf.circle(px, py, 1.0, PALETTE.white);
        }
        // Right side: Tall bold 13 -> 16 escalation bar pair filling freed upper-right cleanly!
        surf.rect(x + 118, y + 21, 24, 21, parseHex('#64748B'));
        surf.rect(x + 150, y + 8, 28, 34, parseHex('#EA580C'));
        surf.rect(x + 150, y + 8, 28, 3.6, parseHex('#FDE047'));
        surf.line(x + 141, y + 24, x + 148, y + 15, 1.8, parseHex('#FDE047'));
        chk(
          assertTextFits(surf, '13', x + 130, y + 27.5, 22, {
            size: 8.4,
            color: PALETTE.white,
            weight: 1.95,
            align: 'center',
          }),
        );
        chk(
          assertTextFits(surf, '16', x + 164, y + 20.5, 26, {
            size: 10.6,
            color: PALETTE.white,
            weight: 2.05,
            align: 'center',
          }),
        );
        break;
      }

      case 'scene_mexico_protest': {
        // Diplomatic backdrop + bold Mexico flag left, crimson protest slash center, large US flag right (unobstructed!)
        surf.gradV(x, y, w, h, parseHex('#F5F3FF'), parseHex('#E2E8F0'));
        // Left: Mexican tricolor below MEXICO CITY badge
        const mxF = x + 12;
        const fy = y + 20;
        surf.rect(mxF, fy, 16, 21, parseHex('#15803D'));
        surf.rect(mxF + 16, fy, 16, 21, PALETTE.white);
        surf.rect(mxF + 32, fy, 16, 21, parseHex('#B91C1C'));
        surf.circle(mxF + 24, fy + 10.5, 3.4, parseHex('#92400E'));
        surf.frame(mxF, fy, 48, 21, 0.9, parseHex('#475569'));
        // Right: Larger US flag filling freed right half cleanly
        const usF = x + 122;
        const usY = y + 11;
        const usW = 56;
        const usH = 28;
        surf.rect(usF, usY, usW, usH, PALETTE.white);
        for (let st = 0; st < 7; st++) {
          if (st % 2 === 0) surf.rect(usF, usY + st * (usH / 7), usW, usH / 7 + 0.2, parseHex('#DC2626'));
        }
        surf.rect(usF, usY, 23, 15.5, parseHex('#1E3A8A'));
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 3; c++) {
            surf.circle(usF + 4.8 + c * 6.8, usY + 4.8 + r * 5.8, 1.0, PALETTE.white);
          }
        }
        surf.frame(usF, usY, usW, usH, 0.9, parseHex('#475569'));
        // Center: Large bold crimson diplomatic protest ring/slash over radio arcs
        const bcx = x + 92;
        const bcy = y + 27;
        surf.polyline(arcPoints(bcx + 15, bcy, 11, 11, 135, 225, 10), 1.6, parseHex('#1D4ED8'), 0.72);
        surf.polyline(arcPoints(bcx + 15, bcy, 17, 17, 140, 220, 10), 1.3, parseHex('#1D4ED8'), 0.52);
        surf.circle(bcx, bcy, 12.2, PALETTE.white, 0.95);
        surf.ring(bcx, bcy, 12.2, 2.8, PALETTE.crimson);
        surf.line(bcx - 8.0, bcy + 8.0, bcx + 8.0, bcy - 8.0, 2.8, PALETTE.crimson);
        break;
      }

      case 'scene_malinin_skating': {
        // Tokyo ice arena spotlight + prominent figure skater mid-leap + sweeping gold ice ribbon across freed right!
        surf.gradV(x, y, w, 29, parseHex('#0F172A'), parseHex('#1D4ED8'));
        // Bright arena spotlight cone across open center-right
        surf.polygon(
          [
            [x + 84, y],
            [x + 56, y + 32],
            [x + 148, y + 32],
            [x + 124, y],
          ],
          parseHex('#93C5FD'),
          0.20,
        );
        // Rink dasher board with Tokyo / Japan crimson sun emblem
        surf.rect(x, y + 25.5, w, 6.0, PALETTE.white);
        surf.rect(x, y + 25.5, w, 1.3, parseHex('#1E3A8A'));
        surf.circle(x + 30, y + 28.6, 2.3, parseHex('#DC2626'));
        surf.rect(x + 142, y + 27.0, 32, 3.2, parseHex('#1D4ED8'), 0.85);
        // Gleaming ice surface
        surf.gradV(x, y + 31.5, w, h - 31.5, parseHex('#E0F2FE'), parseHex('#93C5FD'));
        // Sweeping golden record trajectory ribbon across full rink
        const iceArc = quadPoints([x + 14, y + 40], [x + 98, y + 28], [x + 176, y + 39], 18);
        surf.polyline(iceArc, 3.0, parseHex('#F59E0B'), 0.88);
        surf.polyline(
          quadPoints([x + 18, y + 42], [x + 102, y + 33], [x + 172, y + 41], 16),
          1.4,
          PALETTE.white,
          0.92,
        );
        // Larger, high-contrast dynamic figure skater centered in spotlight (cx = x+104)
        const skX = x + 104;
        const skY = y + 21;
        surf.ellipse(skX + 2, y + 38.0, 13, 2.4, parseHex('#1E3A8A'), 0.28);
        surf.circle(skX + 2, skY - 6.0, 12.5, parseHex('#E0F2FE'), 0.30);
        surf.circle(skX + 2, skY - 10.5, 3.8, PALETTE.white, 0.62);
        surf.circle(skX + 2, skY - 10.5, 3.0, parseHex('#0F172A'));
        surf.polygon(
          [
            [skX - 2.0, skY - 7.0],
            [skX + 6.5, skY - 6.5],
            [skX + 4.0, skY + 4.0],
            [skX - 4.0, skY + 3.2],
          ],
          parseHex('#0F172A'),
        );
        surf.line(skX - 1.8, skY - 5.5, skX + 3.6, skY + 3.0, 1.8, parseHex('#FDE047'));
        surf.line(skX + 4.0, skY - 5.5, skX + 19.0, skY - 11.2, 3.4, PALETTE.white, 0.42);
        surf.line(skX - 1.5, skY - 5.2, skX - 15.0, skY - 2.0, 3.4, PALETTE.white, 0.42);
        surf.line(skX + 4.0, skY - 5.5, skX + 19.0, skY - 11.2, 2.2, parseHex('#0F172A'));
        surf.line(skX - 1.5, skY - 5.2, skX - 15.0, skY - 2.0, 2.2, parseHex('#0F172A'));
        surf.line(skX - 1.5, skY + 3.2, skX - 4.5, skY + 14.5, 2.5, parseHex('#0F172A'));
        surf.line(skX + 3.0, skY + 3.2, skX + 17.5, skY + 7.2, 2.3, parseHex('#0F172A'));
        surf.line(skX - 8.5, skY + 15.0, skX + 1.0, skY + 15.0, 1.5, parseHex('#475569'));
        surf.line(skX + 16.5, skY + 5.5, skX + 22.0, skY + 10.2, 1.4, parseHex('#475569'));
        // Gold sparkle stars accenting world-record leap in freed upper-right
        surf.circle(skX + 22.0, skY - 12.0, 2.6, parseHex('#FDE047'));
        surf.circle(skX + 31.0, skY - 7.5, 1.7, parseHex('#FEF08A'));
        break;
      }
    }
    if (accent[0] < 0) surf.rect(x, y, 0, 0, accent);
  });
}

// ============================================================================
// PART 8: Six-Section Editorial Broadsheet Compositor (Revision v5)
// ============================================================================

// High-separation epistemic tier palette (Rev-9: true Emerald Green vs Royal Blue vs Crimson Red
// so OFFICIAL / REPORTED / [CLAIM] pills are unmistakably distinct at any zoom level).
const TIER_COLORS: Record<EpistemicTier, RgbColor> = {
  OFFICIAL: parseHex('#15803D'),
  REPORTED: parseHex('#1D4ED8'),
  FORECAST: parseHex('#B45309'),
  CLAIM: parseHex('#B91C1C'),
};

// Exact vertical geometry (Rev-9): 168 + 4 + 252 + 4 + 276 + 4 + 196 + 4 + 68 + 4 + 42 + 2 = 1024px
const REV4_LAYOUT = {
  x0: MARGIN_X,
  w: CONTENT_W,
  header: { y: 0, h: 168 },
  topBar: { y: 0, h: 22 },
  masthead: { y: 22, h: 80 },
  strapline: { y: 102, h: 20 },
  pills: { y: 122, h: 23 },
  utc: { y: 145, h: 23 },
  heroes: { y: 172, h: 252 },
  scenes: { y: 428, h: 276 },
  lower: { y: 708, h: 196 },
  dateCheck: { y: 908, h: 68 },
  footer: { y: 980, h: 42 },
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
  readonly futureExclusions: readonly DerivedExclusion[];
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
  futureExclusions: readonly DateGateExclusion[],
): EditionBundle {
  const heroes = deriveHeroTriptych(stories);
  const scenes = deriveSceneReports(stories);
  const alsoOn = deriveAlsoOnStories(stories);
  const metrics = deriveHeadlineMetrics(stories);
  const utcStops = deriveUtcChronology(stories);
  const formattedExclusions = derivePreFridayExclusions(stories, exclusions);
  const formattedFutureExclusions = derivePreFridayExclusions(stories, futureExclusions);
  const estimateTokens = deriveAuditedEstimateTokens(stories);
  const audit = tallyEdition(stories, estimateTokens);
  return {
    heroes,
    scenes,
    alsoOn,
    metrics,
    utcStops,
    exclusions: formattedExclusions,
    futureExclusions: formattedFutureExclusions,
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

  metaTierBadge(tier: EpistemicTier, rightX: number, y: number, compact = false): number {
    const label = tier === 'FORECAST' ? '[EST]' : tier;
    const pillH = compact ? 11.2 : 12.6;
    const fontSize = compact ? 6.6 : 7.5;
    const style: TextStyle = {
      size: fontSize,
      color: PALETTE.white,
      weight: 1.85,
      tracking: 0.04,
      scaleX: 0.96,
      align: 'center',
    };
    const textW = measureString(label, style);
    const pillW = Math.ceil(textW + (compact ? 7.5 : 9.0));
    const leftX = rightX - pillW;
    this.surface.roundRect(leftX, y, pillW, pillH, 2.2, TIER_COLORS[tier]);
    this.checked(label, leftX + pillW * 0.5, y + (pillH - fontSize) * 0.5, pillW - 2, style);
    return pillW;
  }

  alsoTierBadge(tier: EpistemicTier, rightX: number, rowY: number, rowH: number): number {
    // Solid high-contrast Emerald / Royal Blue / Crimson pills so every list badge is unmistakably countable
    const label = tier === 'CLAIM' ? '[CLAIM]' : tier === 'FORECAST' ? '[EST]' : tier;
    const pillH = 11.4;
    const fontSize = 6.3;
    const style: TextStyle = {
      size: fontSize,
      color: PALETTE.white,
      weight: 1.9,
      tracking: 0.035,
      scaleX: 0.94,
      align: 'center',
    };
    const textW = measureString(label, style);
    const pillW = Math.ceil(textW + 7.4);
    const leftX = rightX - pillW;
    const topY = rowY + (rowH - pillH) * 0.5;
    this.surface.roundRect(leftX, topY, pillW, pillH, 2.2, TIER_COLORS[tier]);
    this.checked(label, leftX + pillW * 0.5, topY + (pillH - fontSize) * 0.5, pillW - 1.5, style);
    return pillW;
  }
}

function mapEquirect(lon: number, lat: number, mx: number, my: number, mw: number, mh: number): Vec2 {
  return [mx + ((lon + 180) / 360) * mw, my + ((90 - lat) / 180) * mh];
}

// ----------------------------------------------------------------------------
// Section 1 (y=0..168): Top Bar, Giant Serif Date, Crimson Strapline, 11 Pills, Exact UTC Strip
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

  // 1B. Giant Serif Masthead Date (y=22..102)
  c.checked('Friday 27 November 2026', x0 + w * 0.5, 27.0, w, {
    size: 59,
    color: PALETTE.navy,
    weight: 1.66,
    tracking: 0.032,
    scaleX: 1.05,
    serif: true,
    align: 'center',
  });

  // 1C. Crimson Bold Strapline (y=102..122) — mirrors the 3 verified Hero leads
  c.fit(
    'NZ coalition loses its majority • Wall St caps best week in 19 mos • US says strike disabled a blockade runner',
    x0,
    102.5,
    w,
    18.5,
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

  // 1D. 11 Bold Colored Region Pills in One Single Centered Row (y=122..145)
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
  const pillY = 124.0;
  const pillH = 19;
  for (const pm of pillMeta) {
    s.roundRect(curX, pillY, pm.width, pillH, 4, pm.color);
    c.checked(pm.text, curX + pm.width * 0.5, pillY + (pillH - 9.0) * 0.5, pm.width - 3, pillStyle);
    curX += pm.width + pillGap;
  }

  // 1E. Navy Exact-UTC Timeline Strip (y=145..168) — 6 officially verified UTC times, zero approx.
  const utcY = 146.5;
  const utcH = 20;
  s.roundRect(x0, utcY, w, utcH, 3, PALETTE.navy);
  s.roundRect(x0, utcY, 42, utcH, 3, PALETTE.crimson);
  c.checked('UTC', x0 + 21, utcY + (utcH - 8.8) * 0.5, 36, {
    size: 8.8,
    color: PALETTE.white,
    weight: 1.85,
    tracking: 0.05,
    align: 'center',
  });

  const stripStartX = x0 + 48;
  const utcStops = c.edition.utcStops;
  const slotW = (w - 52) / utcStops.length;
  const timeStyle: TextStyle = {
    size: 9.0,
    color: PALETTE.goldBright,
    weight: 1.85,
    tracking: 0.025,
  };
  const evStyle: TextStyle = {
    size: 8.8,
    color: PALETTE.white,
    weight: 1.2,
    tracking: 0.02,
  };
  for (let i = 0; i < utcStops.length; i++) {
    const stop = utcStops[i];
    const slotX = stripStartX + i * slotW;
    if (i > 0) {
      c.checked('•', slotX - 2, utcY + (utcH - 8.8) * 0.5, 8, {
        size: 8.8,
        color: PALETTE.goldBright,
        weight: 1.8,
        align: 'center',
      });
    }
    const timeW = measureString(stop.utc, timeStyle);
    const evW = measureString(stop.caption, evStyle);
    const pairW = timeW + 4.8 + evW;
    const startX = slotX + Math.max(4, (slotW - pairW) * 0.5);
    c.checked(stop.utc, startX, utcY + (utcH - 9.0) * 0.5, timeW + 2, timeStyle);
    c.checked(stop.caption, startX + timeW + 4.8, utcY + (utcH - 8.8) * 0.5, slotW - timeW - 8, evStyle);
  }
}

// ----------------------------------------------------------------------------
// Section 2 (y=172..424): Three Tall Hero Cards + Dark Navy "THE DAY IN NUMBERS" Column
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

    // Artwork panel (250 x 132) — unobstructed bottom (tier badge in metadata strip below)
    const ax = cx + 3;
    const ay = y + 3;
    const aw = 250;
    const ah = 132;
    if (hero.artwork === 'hero_nz_parliament') {
      drawHeroNzParliament(s, ax, ay, aw, ah, (r) => c.noteClip(r));
    } else if (hero.artwork === 'hero_wall_st') {
      drawHeroWallSt(s, ax, ay, aw, ah, (r) => c.noteClip(r));
    } else {
      drawHeroShipDisabled(s, ax, ay, aw, ah, (r) => c.noteClip(r));
    }
    s.frame(ax, ay, aw, ah, 1, PALETTE.ruleDark);

    // Art overlays: top-left locationBadge, top-right callout pill (zero tier badge inside art)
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

    // Metadata strip below artwork: region • beat left + solid high-contrast tier badge right
    const tx = cx + 8;
    const tw = cardW - 16;
    const badgeW = c.metaTierBadge(hero.tier, cx + cardW - 8, y + 138.0, false);
    const kicker = `${regKey} • ${hero.beat.toUpperCase()}`;
    c.fit(kicker, tx, y + 138.8, tw - badgeW - 6, 11.2, {
      maxSize: 9.0,
      minSize: 8.0,
      maxLines: 1,
      color: regCol,
      weight: 1.85,
      tracking: 0.04,
      vCenter: true,
    });

    c.fit(hero.headline, tx, y + 152.5, tw, 41.5, {
      maxSize: 14.8,
      minSize: 12.6,
      maxLines: 2,
      lineHeight: 1.32,
      color: PALETTE.ink,
      weight: 1.76,
      tracking: 0.036,
      scaleXCandidates: [1.02, 1.0, 0.96],
      balanced: true,
    });

    c.fit(hero.deck, tx, y + 195.5, tw, 41.0, {
      maxSize: 9.1,
      minSize: 8.0,
      maxLines: 3,
      lineHeight: 1.38,
      color: PALETTE.inkMid,
      weight: 1.1,
      tracking: 0.024,
    });

    c.fit(hero.credit, tx, y + 237.5, tw, 10.5, {
      maxSize: 8.0,
      minSize: 7.0,
      maxLines: 1,
      color: parseHex('#475569'),
      weight: 1.15,
      vCenter: true,
    });
  }

  // Right Dark Navy "THE DAY IN NUMBERS" Column (x=806..1010, w=204, y=172..424)
  const numX = 806;
  const numW = 204;
  s.rect(numX, y, numW, h, PALETTE.navy);
  s.rect(numX, y, numW, 3, PALETTE.gold);
  s.frame(numX, y, numW, h, 1, parseHex('#1E3A5F'));

  c.checked('THE DAY IN NUMBERS', numX + 10, y + 7.2, numW - 20, {
    size: 10.2,
    color: PALETTE.goldBright,
    weight: 1.9,
    tracking: 0.05,
  });
  s.rect(numX + 10, y + 21.5, numW - 20, 1, PALETTE.gold, 0.65);

  const sepCol = parseHex('#1E3A5F');
  const capCol = parseHex('#F1F5F9');
  const metrics = c.edition.metrics;
  for (let i = 0; i < metrics.length; i++) {
    const metric = metrics[i];
    const rowY = y + 25.0 + i * 37.0;
    c.fit(metric.numeral, numX + 10, rowY + 0.5, numW - 20, 20.0, {
      maxSize: 18.8,
      minSize: 16.0,
      maxLines: 1,
      color: metric.accent,
      weight: 1.92,
      tracking: 0.032,
      scaleXCandidates: [1.0, 0.96, 0.92],
    });
    c.fit(metric.caption, numX + 10, rowY + 22.4, numW - 20, 11.2, {
      maxSize: 8.5,
      minSize: 7.2,
      maxLines: 1,
      color: capCol,
      weight: 1.2,
      vCenter: true,
    });
    if (i < metrics.length - 1) {
      s.rect(numX + 10, rowY + 35.2, numW - 20, 1, sepCol);
    }
  }
}

// ----------------------------------------------------------------------------
// Section 3 (y=428..704): 2x5 Grid of 10 Panoramic Scene Cards
// Rev-9: Single pill per artwork, enlarged balanced 300px headlines, open body leading, generous source padding
// ----------------------------------------------------------------------------
function composeSmallScenesSection(c: SheetComposer): void {
  const s = c.surface;
  const baseY = REV4_LAYOUT.scenes.y;
  const cardW = 192;
  const cardH = 135;
  const gapX = 9;
  const gapY = 6;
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

    // Panoramic illustration panel (188 x 45) — single compact top-left pill only, uncluttered artwork
    const ax = cx + 2;
    const ay = cy + 2.5;
    const aw = 188;
    const ah = 45;
    drawSmallScene(s, story.artwork, ax, ay, aw, ah, regCol, (r) => c.noteClip(r));
    s.frame(ax, ay, aw, ah, 0.8, PALETTE.ruleDark);

    // Single compact numbered location badge top-left inside art (all right-hand clutter pills removed)
    c.locationBadge(story.storyNumber, story.location, ax + 3, ay + 3, true);

    const tx = cx + 6;
    const tw = cardW - 12;

    // Metadata strip below art: kicker left + crisp solid high-contrast tier badge right
    const badgeW = c.metaTierBadge(story.tier, cx + cardW - 6, cy + 49.6, true);
    const kicker = `${regKey} • ${story.beat.toUpperCase()}`;
    c.fit(kicker, tx, cy + 50.4, tw - badgeW - 5, 9.6, {
      maxSize: 7.4,
      minSize: 6.4,
      maxLines: 1,
      color: regCol,
      weight: 1.82,
      tracking: 0.032,
      vCenter: true,
    });

    // Enlarged, open-counter, balanced two-line headline with guaranteed descender clearance & crisp 300px readability
    c.fit(story.headline, tx, cy + 61.0, tw, 36.6, {
      maxSize: 13.4,
      minSize: 11.6,
      maxLines: 2,
      lineHeight: 1.36,
      color: PALETTE.ink,
      weight: 1.78,
      tracking: 0.048,
      scaleXCandidates: [1.04, 1.0, 0.96],
      balanced: true,
    });

    // Relaxed open-leading body (zero ascender/descender contact at 1024px)
    c.fit(story.summary, tx, cy + 99.6, tw, 20.8, {
      maxSize: 7.5,
      minSize: 6.5,
      maxLines: 2,
      lineHeight: 1.40,
      color: PALETTE.inkMid,
      weight: 1.12,
      tracking: 0.022,
      scaleXCandidates: [1.0, 0.96, 0.92],
    });

    // Source credit line with generous >= 4.2px bottom breathing room above card border (cy+135)
    c.fit(story.credit, tx, cy + 122.0, tw, 8.6, {
      maxSize: 6.8,
      minSize: 6.0,
      maxLines: 1,
      color: parseHex('#475569'),
      weight: 1.14,
      vCenter: true,
    });
  }
}

// ----------------------------------------------------------------------------
// Section 4 (y=708..904): Left 2-Col ALSO ON (24 Stories w/ Solid Tier Badges) + Right World Map (13 Pins)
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
  const alsoSubheader =
    c.audit.tierTally.FORECAST > 0
      ? `ITEMS 14-${c.audit.storyCount} • [CLAIM]=DISPUTED • [EST]=FORECAST`
      : `ITEMS 14-${c.audit.storyCount} • [CLAIM]=DISPUTED/UNVERIFIED`;
  c.checked(alsoSubheader, leftX + leftW - 6, y + 7.2, 310, {
    size: 7.7,
    color: PALETTE.inkMid,
    weight: 1.35,
    align: 'right',
  });

  // Two balanced columns (12 rows/col for 24 stories, each row showing a bold solid tier badge)
  const rowStartY = y + 22;
  const rowsPerCol = Math.ceil(alsoOn.length / 2);
  const rowH = Math.floor(((h - 24) / rowsPerCol) * 10) / 10;
  const colW = 333;
  const leftColX = leftX + 6;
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

    // Mini colored region chip (w=27, h=10.8, r=2)
    const chipX = colX + 18;
    const chipH = 10.8;
    const chipY = ry + (rowH - chipH) * 0.5;
    s.roundRect(chipX, chipY, 27, chipH, 2, regDesc.color);
    c.checked(regDesc.chip, chipX + 13.5, chipY + (chipH - 6.2) * 0.5, 25, {
      size: 6.2,
      color: PALETTE.white,
      weight: 1.75,
      scaleX: 0.88,
      align: 'center',
    });

    // Right-aligned solid high-contrast tier badge on EVERY row so footer totals are unmistakably auditable
    const badgeW = c.alsoTierBadge(item.tier, colX + colW - 1, ry, rowH);
    const textX = colX + 48;
    const textW = colW - 48 - badgeW - 4;

    // Single-line headline cleanly fitted left of tier badge (0 clipping)
    c.fit(item.line, textX, ry + 0.3, textW, rowH - 0.6, {
      maxSize: 8.3,
      minSize: 7.0,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.22,
      vCenter: true,
      scaleXCandidates: [1.0, 0.96, 0.92, 0.88],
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
    color: PALETTE.inkMid,
    weight: 1.25,
    align: 'right',
  });

  // Equirectangular map canvas (292 x 152)
  const mx = 714;
  const my = y + 22;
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

    // World landmasses (with visible 2-island NZ, UK+Ireland, Italy boot, Caribbean, etc.)
    for (const poly of WORLD_LANDMASSES) {
      const pts: Vec2[] = poly.map(([lon, lat]) => mapEquirect(lon, lat, mx, my, mw, mh));
      s.polygon(pts, PALETTE.mapLand);
      s.polyline(pts, 0.85, PALETTE.mapLandStroke, 1, true);
    }

    // 13 Numbered Pins derived directly from heroes + scenes (NZ pin offset into Tasman Sea with crisp leader to Wellington)
    const pinned: readonly {
      storyNumber: number;
      region: RegionPillKey;
      pin: readonly [number, number];
      pinTarget?: readonly [number, number];
    }[] = [...c.edition.heroes, ...c.edition.scenes];
    for (let i = 0; i < pinned.length; i++) {
      const p = pinned[i];
      const [px, py] = mapEquirect(p.pin[0], p.pin[1], mx, my, mw, mh);
      const regCol = REGION_REGISTRY[p.region].color;
      if (p.pinTarget) {
        const [tx, ty] = mapEquirect(p.pinTarget[0], p.pinTarget[1], mx, my, mw, mh);
        s.line(px, py, tx, ty, 1.5, PALETTE.white, 0.9);
        s.line(px, py, tx, ty, 0.95, regCol, 0.98);
        s.circle(tx, ty, 1.6, regCol);
      }
      const num = p.storyNumber;
      s.circle(px, py, 5.9, PALETTE.white);
      s.circle(px, py, 5.0, regCol);
      const numFont = num >= 10 ? 5.9 : 6.5;
      c.checked(String(num), px, py - numFont * 0.5, 11, {
        size: numFont,
        color: PALETTE.white,
        weight: 1.92,
        scaleX: num >= 10 ? 0.85 : 0.96,
        tracking: 0.01,
        align: 'center',
      });
    }
  });
  s.frame(mx, my, mw, mh, 0.9, PALETTE.ruleDark);

  // Bottom map legend
  c.fit('1-3 = Hero leads • 4-13 = Illustrated scenes • Color = region', mapCardX + 4, y + 177, mapCardW - 8, 16, {
    maxSize: 7.7,
    minSize: 6.8,
    maxLines: 1,
    color: PALETTE.inkMid,
    weight: 1.25,
    align: 'center',
    vCenter: true,
  });
}

// ----------------------------------------------------------------------------
// Section 5 (y=908..976): Full-Width Crimson DATE CHECK Box (Natural Left-Aligned Labels)
// ----------------------------------------------------------------------------
function composeDateCheckSection(c: SheetComposer): void {
  const s = c.surface;
  const { x0, w } = REV4_LAYOUT;
  const { y, h } = REV4_LAYOUT.dateCheck;

  s.rect(x0, y, w, h, PALETTE.dateBg);
  s.frame(x0, y, w, h, 2, PALETTE.crimson);
  s.rect(x0, y, 5, h, PALETTE.crimson);

  // Row 0: Crimson DATE CHECK badge + full-width Friday date guarantee (zero stranded right-aligned label)
  s.roundRect(24, y + 4.0, 92, 15.0, 3, PALETTE.crimson);
  c.checked('DATE CHECK', 24 + 46, y + 4.0 + (15.0 - 8.5) * 0.5, 86, {
    size: 8.5,
    color: PALETTE.white,
    weight: 1.9,
    tracking: 0.04,
    align: 'center',
  });

  c.fit(
    'Every story on this page happened or was first reported on Friday 27 November 2026 (UTC).',
    124,
    y + 4.4,
    w - 134,
    14.2,
    {
      maxSize: 9.2,
      minSize: 8.2,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.75,
      vCenter: true,
    },
  );

  s.line(24, y + 21.0, x0 + w - 12, y + 21.0, 0.7, PALETTE.crimson, 0.28);

  // Two-tone exclusion row renderer (left-aligned bold prefix + ink event name + bold crimson date)
  const rowMaxW = w - 30;
  const drawExclusionRow = (
    items: readonly DerivedExclusion[],
    yRow: number,
    prefix?: string,
    prefixCol: RgbColor = PALETTE.navy,
  ): void => {
    let fontSize = 8.2;
    const measureRow = (sz: number): number => {
      const preSt: TextStyle = { size: sz, color: prefixCol, weight: 1.92, tracking: 0.02 };
      const evSt: TextStyle = { size: sz, color: PALETTE.ink, weight: 1.3, tracking: 0.022 };
      const dtSt: TextStyle = { size: sz, color: PALETTE.crimson, weight: 1.85, tracking: 0.022 };
      const spSt: TextStyle = { size: sz, color: PALETTE.crimson, weight: 1.8, tracking: 0.022 };
      const spaceW = measureString(' ', evSt);
      const sepW = measureString(' • ', spSt);
      let total = prefix ? measureString(prefix, preSt) + spaceW * 1.4 : 0;
      for (let i = 0; i < items.length; i++) {
        if (i > 0) total += sepW;
        total += measureString(items[i].event, evSt) + spaceW + measureString(`(${items[i].priorDate})`, dtSt);
      }
      return total;
    };
    while (fontSize > 6.8 && measureRow(fontSize) > rowMaxW) {
      fontSize = Math.round((fontSize - 0.2) * 10) / 10;
    }
    const preStyle: TextStyle = { size: fontSize, color: prefixCol, weight: 1.92, tracking: 0.02 };
    const evStyle: TextStyle = { size: fontSize, color: PALETTE.ink, weight: 1.3, tracking: 0.022 };
    const dtStyle: TextStyle = { size: fontSize, color: PALETTE.crimson, weight: 1.85, tracking: 0.022 };
    const sepStyle: TextStyle = { size: fontSize, color: PALETTE.crimson, weight: 1.8, tracking: 0.022 };
    const spaceW = measureString(' ', evStyle);
    let curX = 24;
    if (prefix) {
      const pw = measureString(prefix, preStyle);
      c.checked(prefix, curX, yRow, pw + 2, preStyle);
      curX += pw + spaceW * 1.4;
    }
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

  // Natural left-aligned prefix directly leading the earlier-day exclusions (balanced 5 + 5 split)
  const exclusions = c.edition.exclusions;
  drawExclusionRow(exclusions.slice(0, 5), y + 24.2, 'Left out (earlier day):', PALETTE.crimson);
  drawExclusionRow(exclusions.slice(5, 10), y + 36.8);

  // Subtle horizontal divider separating earlier-day exclusions from future weekend exclusions
  s.line(24, y + 48.6, x0 + w - 12, y + 48.6, 0.7, PALETTE.crimson, 0.25);
  drawExclusionRow(c.edition.futureExclusions, y + 52.4, 'Left out (not yet happened):', PALETTE.navy);
}

// ----------------------------------------------------------------------------
// Section 6 (y=980..1022): High-Contrast Editorial Footer (Readable at 300px)
// ----------------------------------------------------------------------------
function composeFooterSection(c: SheetComposer): void {
  const s = c.surface;
  const { x0, w } = REV4_LAYOUT;
  const { y } = REV4_LAYOUT.footer;
  const a = c.audit;

  s.rect(x0, y, w, 1.8, PALETTE.navy);

  // Row 1: Color-coded bold HOW SURE legend matching solid badge palette
  const segments: { text: string; color: RgbColor; weight: number }[] = [
    { text: 'HOW SURE:  ', color: PALETTE.navy, weight: 1.95 },
    { text: 'OFFICIAL', color: TIER_COLORS.OFFICIAL, weight: 1.95 },
    { text: ' = official release/close  •  ', color: PALETTE.ink, weight: 1.32 },
    { text: 'REPORTED', color: TIER_COLORS.REPORTED, weight: 1.95 },
    { text: ' = wire/military-reported  •  ', color: PALETTE.ink, weight: 1.32 },
    { text: '[CLAIM]', color: TIER_COLORS.CLAIM, weight: 1.95 },
    { text: ' = disputed/unverified', color: PALETTE.ink, weight: 1.32 },
  ];
  if (a.tierTally.FORECAST > 0) {
    segments.push(
      { text: '  •  ', color: PALETTE.ink, weight: 1.32 },
      { text: '[EST]', color: TIER_COLORS.FORECAST, weight: 1.95 },
      { text: ' = projection', color: PALETTE.ink, weight: 1.32 },
    );
  }
  const legSize = 8.4;
  let totalLegW = 0;
  for (const seg of segments) {
    totalLegW += measureString(seg.text, { size: legSize, weight: seg.weight, tracking: 0.022 });
  }
  let lx = x0 + Math.max(0, (w - totalLegW) * 0.5);
  for (const seg of segments) {
    const st: TextStyle = { size: legSize, color: seg.color, weight: seg.weight, tracking: 0.022 };
    const sw = measureString(seg.text, st);
    c.checked(seg.text, lx, y + 4.5, sw + 2, st);
    lx += sw;
  }

  c.fit(
    'Sources: AP, Reuters, CENTCOM, Electoral Commission, NYSE, Ukraine Air Force, Bundestag, China State Council, UN FAO/WFP, MSF, Canada Supreme Court, ISU. Drawn art, not photos.',
    x0,
    y + 16.5,
    w,
    11.5,
    {
      maxSize: 8.2,
      minSize: 7.2,
      maxLines: 1,
      color: parseHex('#1E293B'),
      weight: 1.25,
      align: 'center',
      vCenter: true,
    },
  );

  const forecastPart = a.tierTally.FORECAST > 0 ? ` • FORECAST ${a.tierTally.FORECAST}` : '';
  const summary =
    `FRIDAY, 27 NOVEMBER 2026 • ${a.storyCount} STORIES • ${a.activeRegions} REGIONS • ` +
    `${a.sceneCount} SCENES • ${a.alsoOnCount} ALSO ON • OFFICIAL ${a.tierTally.OFFICIAL} • ` +
    `REPORTED ${a.tierTally.REPORTED}${forecastPart} • CLAIM ${a.tierTally.CLAIM}`;
  c.fit(summary, x0, y + 29.0, w, 12.0, {
    maxSize: 8.4,
    minSize: 7.4,
    maxLines: 1,
    color: PALETTE.navy,
    weight: 1.62,
    align: 'center',
    vCenter: true,
  });
}

// ============================================================================
// PART 9: Deterministic Entrypoint & Programmatic Stdout Audit
// ============================================================================

function buildFrontPage(): { surface: RasterSurface; audit: EditionAudit; clipped: number } {
  const edition = assembleEdition(STORIES, DATE_GATE_EXCLUSIONS, FUTURE_DATE_EXCLUSIONS);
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
