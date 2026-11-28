/**
 * WORLD NEWS IN ONE DAY — Friday, 27 November 2026 (Revision 11 — Targeted Duel Polish)
 * Clean-room deterministic Node 22+ TypeScript broadsheet renderer (stdlib only).
 * Anchor: makefun anchor faefe5f35d2f89f2a37dd6f43d7d359aad7c393f round 34327068
 *
 * Outputs one 1024x1024 RGB8 PNG to `${MAKEFUN_OUTPUT_DIR || '/output'}/entry.png`.
 * Zero network calls, zero runtime randomness or clock dependence, strictly byte-identical across runs.
 * Preserves all 37 verified Friday stories, 11 regions, 13 beats, 13 scenes, 24 ALSO ON,
 * tier totals (OFFICIAL 22 / REPORTED 12 / CLAIM 3 / FORECAST 0), 6 exact UTC anchors, and 13 DATE CHECK exclusions.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';

// ============================================================================
// PART 1: Editorial Color Palette & Deterministic Lossless RGB8 PNG Encoder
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
  paper: parseHex('#FFFFFF'),
  surfaceSoft: parseHex('#F8FAFC'),
  paperAlt: parseHex('#F1F5F9'),
  card: parseHex('#FFFFFF'),
  rule: parseHex('#CBD5E1'),
  ruleSoft: parseHex('#E2E8F0'),
  ruleDark: parseHex('#94A3B8'),
  ink: parseHex('#0F172A'),
  inkMid: parseHex('#334155'),
  inkMuted: parseHex('#64748B'),
  navy: parseHex('#0F2040'),
  navyLight: parseHex('#1A325C'),
  gold: parseHex('#C9A227'),
  goldBright: parseHex('#F5D06B'),
  crimson: parseHex('#B91C1C'),
  crimsonBg: parseHex('#FEF2F2'),
  amber: parseHex('#B45309'),
  teal: parseHex('#0F766E'),
  dateBg: parseHex('#FFF5F5'),
  mapSea: parseHex('#E2EEF7'),
  mapLand: parseHex('#CDC9BC'),
  mapLandStroke: parseHex('#9E9A8C'),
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

  const rawNone = new Uint8Array(height * rowBytes);
  for (let y = 0; y < height; y++) {
    const dstPos = y * rowBytes;
    rawNone[dstPos] = 0;
    rawNone.set(rgb.subarray(y * stride, (y + 1) * stride), dstPos + 1);
  }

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
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const visualBandSplits = [20, 82, 100, 121, 148, 264, 392, 467, 551, 628, 712, 898, 968];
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
// PART 3: Proportional Vector Font & Guaranteed Box-Fit Engine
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
// PART 4: Canonical 37-Story Friday-Only Dataset (100% Preserved from Rev-9)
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
type BadgeCorner = 'tr' | 'br' | 'bl';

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

interface CalloutBadgeSpec {
  readonly text: string;
  readonly colorHex: string;
  readonly corner: BadgeCorner;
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
  readonly callout: CalloutBadgeSpec;
  readonly whyItMatters: string;
}

interface SceneStoryRecord extends CanonicalStoryBase {
  readonly kind: 'scene';
  readonly artwork: SmallSceneKind;
  readonly location: string;
  readonly pin: readonly [number, number];
  readonly pinTarget?: readonly [number, number];
  readonly callout: CalloutBadgeSpec;
}

interface AlsoStoryRecord extends CanonicalStoryBase {
  readonly kind: 'also';
  readonly leadPlace: string;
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
  readonly calloutCorner: BadgeCorner;
  readonly headline: string;
  readonly deck: string;
  readonly whyItMatters: string;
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
  readonly calloutText: string;
  readonly calloutColor: RgbColor;
  readonly calloutCorner: BadgeCorner;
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
  readonly leadPlace: string;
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
  'E. EUROPE': { key: 'E. EUROPE', chip: 'E.EU', color: parseHex('#2563EB'), zones: ['E. EUR'] },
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

// Canonical 37-story Friday-only source table (facts 100% preserved from verified Rev-9;
// Rev-10 adds descriptive callout badges & Hero WHY IT MATTERS lines strictly from existing facts).
const STORIES: readonly CanonicalStory[] = [
  // ---- 3 Hard-News Heroes (#1-#3: #1/#2 OFFICIAL, #3 REPORTED for C4 symmetry) ----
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
    pin: [176.0, -25.0],
    pinTarget: [175.0, -40.8],
    callout: { text: '65 OF 130', colorHex: '#0F2040', corner: 'tr' },
    headline: 'NZ coalition falls one seat short in final count',
    standfirst:
      'Special votes leave National, ACT and NZ First at 65 of 130 seats (66 needed for a majority).',
    whyItMatters: 'Opportunity Party (TOP, 7 MPs) holds balance.',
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
    callout: { text: 'S&P +1.60%', colorHex: '#15803D', corner: 'tr' },
    headline: 'Wall St caps best weekly gain in 19 months',
    standfirst:
      'S&P 500 rises +1.60% to 7,297.49 and Nasdaq jumps +2.31% in shortened Friday trading.',
    whyItMatters: 'Tech rebound drives best weekly % gain in 19 months.',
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
    callout: { text: 'SHIP DISABLED', colorHex: '#B91C1C', corner: 'bl' },
    headline: 'US says strike disabled a blockade runner',
    standfirst:
      'CENTCOM reports Fri: aircraft hit stern of Pacific Archer out of Bandar Abbas; crew safe.',
    whyItMatters: '6th ship US says disabled since July.',
    credit: 'US Central Command • PBS • Kyiv Post',
  },

  // ---- 10 Illustrated Panoramic Scenes (#4-#13: 67px iconic flat scenes + descriptive callout badges) ----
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
    callout: { text: '155 DRONES', colorHex: '#B91C1C', corner: 'br' },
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
    callout: { text: '€556BN', colorHex: '#0F766E', corner: 'tr' },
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
    callout: { text: 'CSI +4.2%', colorHex: '#065F46', corner: 'br' },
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
    callout: { text: 'MSF CLINIC HIT', colorHex: '#B91C1C', corner: 'tr' },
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
    callout: { text: '+50% SEATS', colorHex: '#0F2040', corner: 'tr' },
    headline: 'India cabinet backs 50% bigger house',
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
    pin: [-78.0, 56.5],
    callout: { text: 'UPHELD', colorHex: '#0F2040', corner: 'tr' },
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
    callout: { text: 'GUILTY', colorHex: '#B91C1C', corner: 'br' },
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
    pin: [25.0, 14.5],
    callout: { text: '16 HOTSPOTS', colorHex: '#9A3412', corner: 'tr' },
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
    callout: { text: 'FORMAL PROTEST', colorHex: '#0F2040', corner: 'br' },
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
    callout: { text: '114.81', colorHex: '#0F2040', corner: 'tr' },
    headline: 'Malinin sets 114.81 world record',
    standfirst: "Figure skating, Tokyo: tops Nathan Chen's 113.97 (Beijing 2022).",
    credit: 'ISU • NHK Trophy • Japan Times',
  },

  // ---- 24 ALSO ON Single-Line Reports (#14-#37: facts/tiers 100% preserved, bold place lead-ins added) ----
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
    leadPlace: 'GLOBAL',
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
    leadPlace: 'FRANCE',
    oneLiner: 'INSEE revises Q3 GDP down to -0.2%',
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
    leadPlace: 'UK',
    oneLiner: 'DWP cyber incident shuts welfare sites',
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
    leadPlace: 'SPAIN',
    oneLiner: 'Rallies end Fri ahead of Sunday vote',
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
    leadPlace: 'EL HIERRO',
    oneLiner: 'Spanish Maritime Rescue: at least 8 die',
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
    leadPlace: 'RUSSIA',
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
    leadPlace: 'ST PETERSBURG',
    oneLiner: 'Leningrad gov: 45 Ukraine drones downed',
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
    leadPlace: 'BELGRADE',
    oneLiner: 'Students pick chemist Saicic for vote',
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
    leadPlace: 'HORMUZ',
    oneLiner: 'Iran Navy says tanker hit mine',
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
    leadPlace: 'YEMEN',
    oneLiner: 'Al-Turba strike kills 11, Houthis blame Saudi',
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
    leadPlace: 'LEBANON',
    oneLiner: 'PM cites plan to keep UN peacekeepers',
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
    leadPlace: 'AFRICA',
    oneLiner: 'Coca-Cola HBC seals $2.6B bottler deal',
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
    leadPlace: 'LIBYA',
    oneLiner: 'Pakistan probes unverified boat sinking',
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
    leadPlace: 'AFRICA',
    oneLiner: 'Study: 20 coastal cities sinking fast',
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
    leadPlace: 'TOKYO',
    oneLiner: 'Core CPI hits 2.9%; Nikkei +2.11%',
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
    leadPlace: 'SHANGHAI',
    oneLiner: 'Bloomberg finds banned Nvidia racks',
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
    leadPlace: 'HANOI',
    oneLiner: 'ASEAN, CPTPP & EU wrap trade talks',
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
    leadPlace: 'THAILAND',
    oneLiner: 'Will give Myanmar river-arsenic proof by Jan',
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
    leadPlace: 'ISLAMABAD',
    oneLiner: 'Hosts Makkah defence-pact talks',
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
    leadPlace: 'US',
    oneLiner: 'Air Force cloud breach reported (Reuters)',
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
    leadPlace: 'CALIFORNIA',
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
    leadPlace: 'BRAZIL',
    oneLiner: 'Top court keeps Brasilia bank ex-head jailed',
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
    leadPlace: 'BRISBANE',
    oneLiner: 'T20: Overton 5-12 routs Australia for 108',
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
    leadPlace: 'AUSTRALIA',
    oneLiner: 'Sanctions two over Iran-linked arson',
    credit: 'Australia DFAT • Iran Intl',
  },
];

// Structured date-gate registry: 10 events excluded because they occurred before Friday 27 Nov 2026.
const DATE_GATE_EXCLUSIONS: readonly DateGateExclusion[] = [
  { event: 'US Thanksgiving storm outages', priorDate: 'Thu 26 Nov', guardTokens: ['thanksgiving storm', '800,000', '800k', 'power outages'] },
  { event: 'Kuwait drone strike, 2 Italians killed', priorDate: 'Thu 26 Nov', guardTokens: ['kuwait', '2 italians'] },
  { event: 'EU budget summit collapses', priorDate: 'Thu 26 Nov', guardTokens: ['eu budget summit', 'eu summit'] },
  { event: 'Depardieu sent to trial', priorDate: 'Thu 26 Nov', guardTokens: ['depardieu'] },
  { event: "Macy's parade postponed", priorDate: 'Wed 25 Nov', guardTokens: ["macy's parade", 'macys parade'] },
  { event: 'Gaza strikes, 10 killed', priorDate: 'Thu 26 Nov', guardTokens: ['gaza strikes', '10 killed'] },
  { event: 'DRC Ebola toll update', priorDate: 'Thu 26 Nov', guardTokens: ['ebola', 'dr congo'] },
  { event: 'Guinea-Bissau vote moved to 2028', priorDate: 'Thu 26 Nov', guardTokens: ['guinea-bissau'] },
  { event: 'Bangchak refinery blast', priorDate: 'Thu 26 Nov', guardTokens: ['bangchak'] },
  { event: 'Cairo tanker fire, 31 dead', priorDate: 'Wed 25 Nov', guardTokens: ['cairo tanker', '31 dead'] },
];

// Structured future-date boundary registry: 3 major weekend elections NOT yet happened on Friday 27 Nov 2026.
const FUTURE_DATE_EXCLUSIONS: readonly DateGateExclusion[] = [
  { event: 'Taiwan local elections', priorDate: 'Sat 28 Nov', guardTokens: ['chiang wan-an', 'taiwan voters', 'nine-in-one results'] },
  { event: 'Victoria state election', priorDate: 'Sat 28 Nov', guardTokens: ['jess wilson', 'victoria voters', 'victoria coalition wins'] },
  { event: 'Spain general election', priorDate: 'Sun 29 Nov', guardTokens: ['spain votes today', 'spanish polls open', 'feijoo wins'] },
];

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
      calloutCorner: st.callout.corner,
      headline: st.headline,
      deck: st.standfirst,
      whyItMatters: st.whyItMatters,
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
      calloutText: st.callout.text,
      calloutColor: parseHex(st.callout.colorHex),
      calloutCorner: st.callout.corner,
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
      leadPlace: st.leadPlace,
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
          ? `${s.leadPlace} ${s.oneLiner}`
          : s.kind === 'hero'
            ? `${s.location} ${s.callout.text} ${s.whyItMatters}`
            : `${s.location} ${s.callout.text}`;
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

// Cartographic landmasses for cropped equirectangular projection (lon -142..+192, lat -54..+74).
// Enlarged, clearly shaped North & South Islands of New Zealand sit completely uncovered below Pin #1.
const WORLD_LANDMASSES: readonly (readonly Vec2[])[] = [
  // North & Central America
  [[-142, 68], [-115, 69], [-85, 63], [-60, 52], [-66, 42], [-76, 35], [-81, 25], [-83, 29], [-90, 29], [-97, 26], [-96, 19], [-88, 21], [-84, 9], [-78, 8], [-85, 11], [-92, 14], [-106, 20], [-112, 31], [-117, 32], [-125, 49], [-142, 60]],
  // Greenland
  [[-52, 60], [-42, 74], [-20, 74], [-25, 66], [-44, 59]],
  // Iceland
  [[-24, 65], [-14, 66], [-14, 63.5], [-23, 63.5]],
  // Caribbean: Cuba & Hispaniola
  [[-85, 22], [-79, 23.2], [-74, 20.5], [-77, 19.6], [-82.5, 21.3]],
  [[-74, 19.8], [-68, 18.8], [-69, 17.5], [-73.8, 18.0]],
  // South America
  [[-80, 9], [-62, 11], [-48, -1], [-35, -8], [-40, -23], [-56, -38], [-68, -52], [-74, -46], [-72, -18], [-81, -5]],
  // Eurasia
  [
    [-9.5, 37], [-5.5, 36], [0, 38], [5, 43.5], [8.5, 44.5], [12.5, 41.5], [16, 38], [18.5, 40.5],
    [14, 44.5], [16.5, 43], [21, 39], [23.5, 37], [26.5, 41], [35, 36.5], [35, 29], [48, 14],
    [59, 22], [56, 26], [67, 24], [77, 8], [88, 22], [98, 16], [104, 1], [108, 16], [122, 23],
    [121, 38], [124, 39], [127, 35], [132, 42], [142, 54], [170, 65], [135, 70], [80, 72],
    [45, 68], [28, 71], [18, 69], [11, 63], [5, 60], [11, 56], [8.5, 55], [2, 51], [-5, 48.5], [-9, 43],
  ],
  // Sicily
  [[12.5, 38], [15.8, 38.2], [15.0, 36.6], [12.5, 37.5]],
  // Great Britain & Ireland
  [[-5.5, 50], [1.8, 51.3], [1.6, 53], [-1.5, 55.8], [-2.0, 58.6], [-5.5, 58.2], [-5.0, 54.5], [-4.5, 51.5]],
  [[-10.2, 51.8], [-6.2, 52.2], [-5.8, 55.2], [-9.8, 54.8]],
  // Africa & Madagascar
  [[-17, 15], [-6, 35], [11, 37], [25, 32], [33, 31], [43, 12], [51, 11], [40, -10], [34, -26], [20, -35], [13, -18], [9, 3], [-8, 5]],
  [[44, -25], [49, -13], [50, -20], [46, -26]],
  // Sri Lanka & Taiwan
  [[79.8, 9.7], [81.8, 7.2], [80.4, 5.9], [79.8, 7.6]],
  [[120.2, 25.3], [122.0, 25.0], [121.0, 21.9], [120.0, 22.8]],
  // Japan
  [[130, 31.5], [135, 34], [140.5, 35.5], [141.8, 41], [145, 43.5], [141.5, 45.2], [139.5, 41.5], [136.5, 37], [131.5, 34]],
  // Maritime SE Asia
  [[96, 5], [105, -6], [115, -8], [118, -5], [106, -3], [98, 2]],
  [[110, 1], [119, 5], [118, -3], [110, -3]],
  [[121, 18.5], [126, 7], [122, 7], [120, 15]],
  [[131, -1.5], [141, -2.5], [150, -10.5], [145, -8.5], [135, -5]],
  // Australia + Tasmania
  [[114, -22], [130, -12], [142, -11], [153, -26], [148, -38], [136, -35], [115, -34]],
  [[145, -40.8], [148.5, -41.0], [147.0, -43.5], [145.0, -42.5]],
  // New Zealand — enlarged prominent North Island & South Island completely clear of Pin #1
  [[171.8, -32.2], [176.2, -35.2], [181.2, -37.2], [178.4, -41.6], [174.4, -41.4], [173.0, -37.2]],
  [[173.8, -41.8], [175.6, -43.6], [171.5, -48.0], [166.2, -49.6], [164.8, -46.8], [170.2, -42.8]],
];

// ============================================================================
// PART 5: Three Iconic 116px Hero Scenes + Ten Bold 67px Flat Secondary Scenes
// ============================================================================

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
    // Clean crisp Wellington daylight sky + lower green rolling hills foreground
    surf.gradV(x, y, w, h, parseHex('#DCEFFC'), parseHex('#F8FBFF'));
    surf.polygon(
      [
        [x, y + h],
        [x, y + 100],
        [x + 48, y + 95],
        [x + 108, y + 101],
        [x + 178, y + 97],
        [x + w, y + 99],
        [x + w, y + h],
      ],
      parseHex('#4D8B5B'),
      0.85,
    );
    surf.rect(x, y + 106, w, h - 106, parseHex('#3B7247'));

    // LEFT SUBJECT: Bold iconic Wellington "Beehive" Parliament silhouette (x+14..x+102)
    const cx = x + 58;
    // Flagpole & crisp NZ flag at apex (clear of top-left badge)
    surf.line(cx, y + 12, cx, y + 29, 1.5, parseHex('#334155'));
    surf.rect(cx + 1, y + 13, 19, 10.5, parseHex('#00247D'));
    surf.rect(cx + 1, y + 13, 8.5, 5.2, parseHex('#1D4ED8'));
    surf.line(cx + 1, y + 15.6, cx + 9.5, y + 15.6, 1.1, PALETTE.white);
    surf.line(cx + 5.2, y + 13, cx + 5.2, y + 18.2, 1.1, PALETTE.white);
    surf.line(cx + 1, y + 15.6, cx + 9.5, y + 15.6, 0.55, parseHex('#EF4444'));
    surf.line(cx + 5.2, y + 13, cx + 5.2, y + 18.2, 0.55, parseHex('#EF4444'));
    surf.circle(cx + 14.5, y + 15.4, 0.95, parseHex('#EF4444'));
    surf.circle(cx + 16.5, y + 18.0, 0.95, parseHex('#EF4444'));
    surf.circle(cx + 13.0, y + 18.6, 0.9, parseHex('#EF4444'));
    surf.circle(cx + 14.6, y + 21.2, 1.0, parseHex('#EF4444'));

    // Conical copper-slate Beehive roof
    surf.polygon(
      [
        [cx - 21, y + 36],
        [cx - 8, y + 27],
        [cx + 8, y + 27],
        [cx + 21, y + 36],
      ],
      parseHex('#475569'),
    );
    surf.polygon(
      [
        [cx + 2, y + 27],
        [cx + 8, y + 27],
        [cx + 21, y + 36],
        [cx + 6, y + 36],
      ],
      parseHex('#334155'),
    );
    surf.rect(cx - 23, y + 35, 46, 2.5, parseHex('#94A3B8'));

    // 6 clean high-contrast tapering sandstone tiers with dark glass bands (bold at 300px)
    const tiers: readonly { ty: number; tw: number; th: number }[] = [
      { ty: y + 38, tw: 48, th: 9.5 },
      { ty: y + 48.5, tw: 56, th: 9.5 },
      { ty: y + 59, tw: 64, th: 9.5 },
      { ty: y + 69.5, tw: 72, th: 9.5 },
      { ty: y + 80, tw: 80, th: 9.5 },
      { ty: y + 90.5, tw: 88, th: 15.5 },
    ];
    for (let t = 0; t < tiers.length; t++) {
      const tier = tiers[t];
      const tx = cx - tier.tw * 0.5;
      if (t > 0) {
        surf.rect(cx - (tier.tw - 6) * 0.5, tier.ty - 2.4, tier.tw - 6, 3.0, parseHex('#0F172A'));
      }
      surf.roundRect(tx, tier.ty, tier.tw, tier.th, 1.8, parseHex('#EAE4D6'));
      surf.rect(tx + tier.tw * 0.72, tier.ty, tier.tw * 0.28, tier.th, parseHex('#C7BFA9'), 0.85);
      surf.line(tx, tier.ty + tier.th, tx + tier.tw, tier.ty + tier.th, 1.0, parseHex('#1E293B'), 0.8);
      if (t < 5) {
        surf.rect(tx + 4, tier.ty + 3.0, tier.tw - 8, 3.6, parseHex('#1E293B'));
      } else {
        surf.rect(tx + 5, tier.ty + 3.2, tier.tw - 10, 12.2, parseHex('#1E293B'));
        for (let p = 0; p < 7; p++) {
          surf.rect(tx + 7 + p * 11.4, tier.ty + 3.2, 4.8, 12.2, parseHex('#E2DAC8'));
        }
      }
    }
    surf.rect(cx - 32, y + 106, 64, 3.5, parseHex('#CBD5E1'));

    // RIGHT SUBJECT: Huge Unobstructed 130-Seat Parliament Hemicycle (bold flat dots on clean sky)
    const arcCx = x + 179;
    const arcCy = y + 89;
    const rowSpecs: readonly { r: number; count: number }[] = [
      { r: 21, count: 20 },
      { r: 30, count: 29 },
      { r: 39, count: 37 },
      { r: 48, count: 44 },
    ];
    const seats: { angle: number; sx: number; sy: number }[] = [];
    for (const row of rowSpecs) {
      for (let i = 0; i < row.count; i++) {
        const frac = row.count === 1 ? 0.5 : i / (row.count - 1);
        const deg = 183 + frac * 174;
        const rad = (deg * Math.PI) / 180;
        seats.push({
          angle: deg,
          sx: arcCx + Math.cos(rad) * row.r,
          sy: arcCy + Math.sin(rad) * row.r,
        });
      }
    }
    seats.sort((a, b) => a.angle - b.angle);

    // Subtle soft white halo behind hemicycle so dots pop off sky
    surf.polygon(
      [
        ...arcPoints(arcCx, arcCy, 53.5, 53.5, 180, 360, 28),
        [arcCx + 53.5, arcCy + 4],
        [arcCx - 53.5, arcCy + 4],
      ],
      PALETTE.white,
      0.86,
    );

    const oppCol = parseHex('#DC2626');
    const topCol = parseHex('#0F766E');
    const govCol = parseHex('#1D4ED8');
    for (let i = 0; i < seats.length; i++) {
      const isTop = i >= 58 && i < 65;
      const col = i < 58 ? oppCol : isTop ? topCol : govCol;
      surf.circle(seats[i].sx, seats[i].sy, isTop ? 2.55 : 2.15, col);
    }

    // Crisp vertical majority threshold line (65 vs 66 needed)
    for (let dy = arcCy - 51; dy < arcCy - 18; dy += 5.2) {
      surf.line(arcCx, dy, arcCx, Math.min(dy + 2.8, arcCy - 18), 1.4, parseHex('#B91C1C'));
    }

    chk(
      assertTextFits(surf, '130', arcCx, arcCy - 14.0, 36, {
        size: 11.5,
        color: PALETTE.ink,
        weight: 2.05,
        align: 'center',
      }),
    );

    // Clean compact legend pill bar with crisp air below hemicycle
    surf.roundRect(x + 118, y + 97.5, 122, 13.5, 2.5, PALETTE.white, 0.96);
    chk(
      assertTextFits(surf, 'OPP 58', x + 139, y + 100.8, 38, {
        size: 6.8,
        color: oppCol,
        weight: 1.9,
        align: 'center',
      }),
    );
    chk(
      assertTextFits(surf, 'TOP 7', x + 179, y + 100.8, 36, {
        size: 6.8,
        color: topCol,
        weight: 1.9,
        align: 'center',
      }),
    );
    chk(
      assertTextFits(surf, 'GOV 65', x + 219, y + 100.8, 38, {
        size: 6.8,
        color: govCol,
        weight: 1.9,
        align: 'center',
      }),
    );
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
    // 1. Deep clean Wall St slate-navy financial backdrop (uncluttered, ultra high contrast)
    surf.gradV(x, y, w, h, parseHex('#0B1D39'), parseHex('#1A3860'));

    // Faint clean trading gridlines
    for (const gy of [y + 32, y + 56, y + 80, y + 102]) {
      surf.line(x + 8, gy, x + w - 8, gy, 0.7, PALETTE.white, 0.12);
    }
    for (const gx of [x + 56, x + 112, x + 168, x + 224]) {
      surf.line(gx, y + 14, gx, y + h - 8, 0.7, PALETTE.white, 0.10);
    }

    // 2. Iconic Flat NYSE Neoclassical Temple Facade (centered-left, bold clean shapes)
    const fx = x + 36;
    const fw = 152;
    const fcx = fx + fw * 0.5;
    const pedBaseY = y + 48;
    const pedPeakY = y + 24;

    // Classical triangular pediment
    surf.polygon(
      [
        [fx - 6, pedBaseY],
        [fcx, pedPeakY],
        [fx + fw + 6, pedBaseY],
      ],
      parseHex('#E5DFD3'),
    );
    surf.polygon(
      [
        [fx + 10, pedBaseY - 2.5],
        [fcx, pedPeakY + 5.5],
        [fx + fw - 10, pedBaseY - 2.5],
      ],
      parseHex('#C7C0B2'),
    );
    surf.rect(fx - 2, pedBaseY, fw + 4, 7.5, parseHex('#D5CEC0'));
    surf.line(fx - 2, pedBaseY + 7.5, fx + fw + 2, pedBaseY + 7.5, 1.3, parseHex('#334155'));

    // Dark recessed portico + 6 bold fluted stone columns
    const colTopY = pedBaseY + 7.5;
    const colH = 44;
    surf.rect(fx + 3, colTopY, fw - 6, colH, parseHex('#0F2040'));
    for (let i = 0; i < 6; i++) {
      const colX = fx + 8 + i * 25.5;
      surf.rect(colX - 2, colTopY, 14, 3.0, parseHex('#EAE4D8'));
      surf.rect(colX, colTopY + 3.0, 10, colH - 6.0, parseHex('#F1ECE1'));
      surf.rect(colX + 6.8, colTopY + 3.0, 3.2, colH - 6.0, parseHex('#BDB6A6'));
      surf.rect(colX - 2, colTopY + colH - 3.0, 14, 3.0, parseHex('#D5CEC0'));
    }
    // Broad marble steps
    surf.rect(fx - 6, colTopY + colH, fw + 12, 5.5, parseHex('#DCD6CA'));
    surf.rect(fx - 12, colTopY + colH + 5.5, fw + 24, 12, parseHex('#94A3B8'));

    // 3. Foreground Massive Emerald Green Rally Chart (candlesticks + thick glowing curve + big arrow)
    const bars: readonly [number, number, number][] = [
      [x + 22, y + 96, 12],
      [x + 48, y + 90, 18],
      [x + 74, y + 84, 24],
      [x + 100, y + 86, 22],
      [x + 126, y + 73, 35],
      [x + 152, y + 65, 43],
      [x + 178, y + 54, 54],
      [x + 204, y + 44, 64],
      [x + 228, y + 36, 72],
    ];
    for (let i = 0; i < bars.length; i++) {
      const [bx, by, bh] = bars[i];
      const col = i === 3 ? parseHex('#EF4444') : parseHex('#22C55E');
      surf.rect(bx - 4, by, 8, bh, col, 0.38);
      surf.rect(bx - 2.5, by, 5, Math.min(14, bh), col, 0.85);
    }

    const rallyPts: Vec2[] = [
      [x + 12, y + 102],
      [x + 44, y + 94],
      [x + 74, y + 87],
      [x + 100, y + 90],
      [x + 132, y + 72],
      [x + 164, y + 64],
      [x + 196, y + 48],
      [x + 234, y + 32],
    ];
    surf.polygon([...rallyPts, [x + 234, y + h], [x + 12, y + h]], parseHex('#10B981'), 0.24);
    surf.polyline(rallyPts, 6.2, parseHex('#052E16'), 0.72);
    surf.polyline(rallyPts, 3.6, parseHex('#4ADE80'));
    surf.polyline(rallyPts, 1.4, parseHex('#ECFDF5'), 0.92);

    // Big crisp emerald upward arrowhead
    const pkX = x + 236;
    const pkY = y + 31;
    surf.polygon(
      [
        [pkX + 7, pkY - 4],
        [pkX - 10, pkY - 3],
        [pkX - 2, pkY + 11],
      ],
      parseHex('#4ADE80'),
    );
    surf.circle(pkX - 1, pkY + 1, 3.4, PALETTE.white);
  });
}

function drawHeroShipDisabled(
  surf: RasterSurface,
  x: number,
  y: number,
  w: number,
  h: number,
  _onCheck?: (res: { clipped: boolean }) => void,
): void {
  surf.clipRegion(x, y, w, h, () => {
    // 1. Clean Warm Gulf of Oman Sunset Sky + Deep Ocean Band (zero noisy inset map / tiny labels!)
    surf.gradV(x, y, w, 78, parseHex('#E8B886'), parseHex('#FDE6C4'));
    // Subtle distant Musandam coastal horizon ridge
    surf.polygon(
      [
        [x, y + 78],
        [x + 48, y + 71],
        [x + 106, y + 74],
        [x + 178, y + 68],
        [x + w, y + 72],
        [x + w, y + 78],
      ],
      parseHex('#C89E72'),
      0.55,
    );
    // Deep Gulf waters
    surf.gradV(x, y + 77, w, h - 77, parseHex('#1A4D73'), parseHex('#0C2742'));
    surf.line(x, y + 77.5, x + w, y + 77.5, 1.2, parseHex('#FEF3C7'), 0.7);
    // Crisp flat wave highlights
    for (const [wx, wy, wl] of [
      [x + 124, y + 96, 36],
      [x + 172, y + 104, 42],
      [x + 96, y + 108, 30],
    ] as const) {
      surf.line(wx, wy, wx + wl, wy, 1.2, parseHex('#7DD3FC'), 0.42);
    }

    // 2. LARGE Banking US Military Strike Jet + Clean Contrail (upper right sky, completely unobstructed)
    const contrail = quadPoints([x + 68, y + 62], [x + 128, y + 38], [x + 176, y + 26], 16);
    surf.polyline(contrail, 2.2, PALETTE.white, 0.72);
    // Bold high-contrast dark navy jet silhouette
    surf.polygon(
      [
        [x + 168, y + 29],
        [x + 196, y + 22],
        [x + 224, y + 16],
        [x + 204, y + 27],
        [x + 214, y + 37],
        [x + 192, y + 31],
        [x + 175, y + 37],
        [x + 180, y + 31],
      ],
      parseHex('#0F172A'),
    );
    surf.polygon(
      [
        [x + 184, y + 25],
        [x + 194, y + 12],
        [x + 201, y + 22],
      ],
      parseHex('#1E293B'),
    );
    surf.line(x + 172, y + 28, x + 222, y + 17, 1.2, parseHex('#CBD5E1'), 0.8);

    // 3. Rising Dark Charcoal Smoke Plume at Stern (left)
    surf.ellipse(x + 36, y + 54, 13, 9, parseHex('#374151'), 0.88);
    surf.ellipse(x + 31, y + 40, 16, 10, parseHex('#4B5563'), 0.78);
    surf.ellipse(x + 27, y + 26, 18, 9, parseHex('#6B7280'), 0.58);

    // 4. HUGE Iconic Bulk Carrier M/V Pacific Archer (x+26..x+232, y+44..y+91)
    // Dark steel hull with tall flared bow on right
    surf.polygon(
      [
        [x + 28, y + 64],
        [x + 202, y + 64],
        [x + 230, y + 55],
        [x + 216, y + 89],
        [x + 34, y + 89],
      ],
      parseHex('#1E293B'),
    );
    // Crimson lower hull boot-topping stripe
    surf.rect(x + 34, y + 81, 184, 8, parseHex('#991B1B'));
    surf.line(x + 28, y + 65, x + 204, y + 65, 1.8, parseHex('#64748B'));

    // Bold deck cargo blocks + 3 crisp crane booms (distinctive maritime profile at 300px)
    const cargoCols: readonly RgbColor[] = [
      parseHex('#D97706'),
      parseHex('#0F766E'),
      parseHex('#B91C1C'),
      parseHex('#2563EB'),
    ];
    for (let k = 0; k < 4; k++) {
      const hx = x + 84 + k * 27;
      surf.rect(hx, y + 54, 22, 10, cargoCols[k]);
      surf.rect(hx, y + 54, 22, 2.5, PALETTE.white, 0.25);
    }
    for (let c = 0; c < 3; c++) {
      const cx = x + 109 + c * 27;
      surf.rect(cx - 1.5, y + 47, 3, 17, parseHex('#E2E8F0'));
      surf.line(cx, y + 48, cx + 13, y + 41, 1.6, parseHex('#F8FAFC'));
    }

    // Crisp White Stern Bridge Superstructure + Funnel
    surf.rect(x + 48, y + 42, 10, 12, parseHex('#334155'));
    surf.rect(x + 48, y + 45, 10, 3, parseHex('#D97706'));
    surf.rect(x + 46, y + 51, 32, 13, PALETTE.white);
    surf.rect(x + 50, y + 43, 24, 9, parseHex('#F1F5F9'));
    surf.rect(x + 53, y + 45, 18, 3, parseHex('#0F172A'));
    surf.rect(x + 50, y + 55, 24, 3, parseHex('#1E293B'));
    surf.line(x + 62, y + 33, x + 62, y + 43, 1.5, parseHex('#334155'));

    // 5. Bold Stern Strike Flame Burst + Water Splash
    surf.circle(x + 36, y + 66, 15, parseHex('#F97316'), 0.34);
    surf.polygon(
      [
        [x + 24, y + 75],
        [x + 29, y + 56],
        [x + 36, y + 62],
        [x + 41, y + 52],
        [x + 47, y + 65],
        [x + 49, y + 75],
      ],
      parseHex('#EA580C'),
    );
    surf.polygon(
      [
        [x + 29, y + 74],
        [x + 34, y + 60],
        [x + 40, y + 59],
        [x + 44, y + 74],
      ],
      parseHex('#FACC15'),
    );
    surf.circle(x + 36, y + 69, 4.5, parseHex('#FEF9C3'));
    surf.line(x + 18, y + 89, x + 220, y + 89, 2.2, parseHex('#E0F2FE'), 0.65);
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
  _onCheck?: (res: { clipped: boolean }) => void,
): void {
  surf.clipRegion(x, y, w, h, () => {
    switch (kind) {
      case 'scene_ukraine_drones': {
        // Bold midnight sky + sweeping radar cones + dark pylon/city silhouette + 3 HUGE white delta drones & bursts
        surf.gradV(x, y, w, h, parseHex('#091326'), parseHex('#1B315C'));
        // Sweeping air-defense searchlights
        surf.polygon([[x + 34, y + h], [x + 76, y], [x + 104, y]], parseHex('#38BDF8'), 0.18);
        surf.polygon([[x + 108, y + h], [x + 146, y], [x + 172, y]], parseHex('#FDE047'), 0.14);

        // Dark city skyline & prominent high-voltage power pylon silhouette along bottom
        surf.rect(x, y + 54, w, h - 54, parseHex('#0B1120'));
        surf.rect(x + 10, y + 44, 28, 12, parseHex('#1E293B'));
        surf.rect(x + 15, y + 47, 5, 4, parseHex('#F59E0B'), 0.85);
        surf.rect(x + 25, y + 47, 5, 4, parseHex('#F59E0B'), 0.85);
        // Bold transmission pylon
        const px = x + 64;
        surf.line(px - 9, y + h - 4, px, y + 26, 2.0, parseHex('#64748B'));
        surf.line(px + 9, y + h - 4, px, y + 26, 2.0, parseHex('#64748B'));
        surf.line(px - 14, y + 34, px + 14, y + 34, 1.8, parseHex('#94A3B8'));
        surf.line(px - 10, y + 43, px + 10, y + 43, 1.6, parseHex('#94A3B8'));

        // Three HUGE crisp white delta attack drones (high contrast at 300px)
        const drones: readonly [number, number, number][] = [
          [x + 86, y + 20, 1.0],
          [x + 134, y + 15, 1.15],
          [x + 158, y + 32, 0.95],
        ];
        for (const [dx, dy, sc] of drones) {
          surf.line(dx + 9 * sc, dy - 4 * sc, dx + 28 * sc, dy - 11 * sc, 1.6, parseHex('#F87171'), 0.8);
          surf.polygon(
            [
              [dx - 11 * sc, dy + 2 * sc],
              [dx + 10 * sc, dy - 6.5 * sc],
              [dx + 7 * sc, dy + 7.5 * sc],
            ],
            PALETTE.white,
          );
          surf.polygon(
            [
              [dx - 11 * sc, dy + 2 * sc],
              [dx + 7 * sc, dy + 7.5 * sc],
              [dx + 2 * sc, dy + 1.5 * sc],
            ],
            parseHex('#94A3B8'),
          );
        }
        // Two bold orange-yellow air-defense intercept bursts
        for (const [bx, by, br] of [
          [x + 112, y + 27, 8.5],
          [x + 62, y + 18, 6.8],
        ] as const) {
          surf.circle(bx, by, br, parseHex('#F97316'), 0.72);
          surf.circle(bx, by, br * 0.55, parseHex('#FEF08A'), 0.96);
        }
        break;
      }

      case 'scene_germany_budget': {
        // Crisp light Berlin sky + HUGE iconic Reichstag glass dome + German flag + bold sandstone facade
        surf.gradV(x, y, w, h, parseHex('#DCEAF7'), parseHex('#F8FAFC'));
        const dcx = x + 90;

        // Bold German tricolor flag flying atop dome
        surf.line(dcx, y + 4, dcx, y + 16, 1.5, parseHex('#334155'));
        surf.rect(dcx + 1, y + 4.5, 18, 3.0, parseHex('#111827'));
        surf.rect(dcx + 1, y + 7.5, 18, 3.0, parseHex('#DC2626'));
        surf.rect(dcx + 1, y + 10.5, 18, 3.0, parseHex('#FACC15'));

        // HUGE luminous Reichstag glass dome silhouette
        surf.polygon(
          [
            ...arcPoints(dcx, y + 39, 30, 24, 180, 360, 26),
            [dcx + 30, y + 39],
            [dcx - 30, y + 39],
          ],
          parseHex('#7DD3FC'),
        );
        surf.polygon(
          [
            ...arcPoints(dcx, y + 39, 21, 21, 180, 360, 22),
            [dcx + 21, y + 39],
            [dcx - 21, y + 39],
          ],
          parseHex('#BAE6FD'),
          0.72,
        );
        // Crisp architectural dome ribs
        for (const rx of [-18, -9, 0, 9, 18]) {
          surf.line(dcx + rx * 0.55, y + 16.5, dcx + rx, y + 39, 1.15, parseHex('#1E3A5F'), 0.75);
        }
        surf.line(dcx - 25, y + 25, dcx + 25, y + 25, 1.0, parseHex('#1E3A5F'), 0.65);
        surf.line(dcx - 29, y + 32, dcx + 29, y + 32, 1.0, parseHex('#1E3A5F'), 0.65);
        surf.polyline(arcPoints(dcx, y + 39, 30, 24, 180, 360, 26), 1.4, parseHex('#0F2040'), 0.8);

        // Broad sandstone Reichstag wings & pediment
        surf.rect(x + 16, y + 39, 158, 28, parseHex('#DDD6C7'));
        surf.rect(x + 12, y + 33, 24, 34, parseHex('#C9C2B2'));
        surf.rect(x + 154, y + 33, 24, 34, parseHex('#C9C2B2'));
        surf.polygon(
          [
            [dcx - 35, y + 40],
            [dcx, y + 29],
            [dcx + 35, y + 40],
          ],
          parseHex('#EAE4D8'),
        );
        surf.polyline([[dcx - 35, y + 40], [dcx, y + 29], [dcx + 35, y + 40]], 1.2, parseHex('#64748B'));

        // Dark portico & 6 bright crisp columns
        surf.rect(dcx - 29, y + 41, 58, 22, parseHex('#1E293B'));
        for (let k = 0; k < 6; k++) {
          surf.rect(dcx - 25.5 + k * 9.6, y + 41, 4.4, 22, parseHex('#F8FAFC'));
        }
        // Subtle tricolor bottom rule
        surf.rect(x, y + h - 4.5, w, 1.5, parseHex('#111827'));
        surf.rect(x, y + h - 3.0, w, 1.5, parseHex('#DC2626'));
        surf.rect(x, y + h - 1.5, w, 1.5, parseHex('#FACC15'));
        break;
      }

      case 'scene_china_stimulus': {
        // Deep financial slate-navy + bold soaring green/gold chart & big breakout arrow (iconic at 300px)
        surf.gradV(x, y, w, h, parseHex('#10213A'), parseHex('#1B3759'));
        for (const gy of [y + 18, y + 34, y + 50]) {
          surf.line(x + 8, gy, x + w - 8, gy, 0.7, PALETTE.white, 0.14);
        }
        // Subtle red-gold Chinese pennant emblem bottom-left
        surf.rect(x + 12, y + 38, 28, 18, parseHex('#DC2626'));
        surf.circle(x + 19, y + 44, 3.0, parseHex('#FACC15'));
        surf.circle(x + 26, y + 41.5, 1.2, parseHex('#FACC15'));
        surf.circle(x + 28, y + 45.0, 1.2, parseHex('#FACC15'));
        surf.circle(x + 26, y + 48.5, 1.2, parseHex('#FACC15'));

        // Ascending market bars sweeping across center-right (subdued bottom-right alpha so CSI +4.2% badge pops)
        const barH: readonly number[] = [10, 15, 20, 29, 39, 46];
        for (let i = 0; i < barH.length; i++) {
          const bx = x + 52 + i * 20;
          const col = i >= 3 ? parseHex('#22C55E') : parseHex('#F59E0B');
          surf.rect(bx, y + h - 4 - barH[i], 12, barH[i], col, i >= 4 ? 0.34 : 0.48);
          surf.rect(bx, y + h - 4 - barH[i], 12, 3.5, col, 0.95);
        }

        // Huge glowing upward emerald rally trajectory + bold arrowhead
        const pts: Vec2[] = [
          [x + 16, y + 58],
          [x + 56, y + 51],
          [x + 92, y + 42],
          [x + 126, y + 26],
          [x + 168, y + 13],
        ];
        surf.polyline(pts, 6.2, parseHex('#052E16'), 0.75);
        surf.polyline(pts, 3.6, parseHex('#4ADE80'));
        surf.polyline(pts, 1.3, parseHex('#ECFDF5'), 0.92);
        surf.polygon(
          [
            [x + 178, y + 9.5],
            [x + 160, y + 9.0],
            [x + 168, y + 22.5],
          ],
          parseHex('#4ADE80'),
        );
        surf.circle(x + 168, y + 13, 3.0, PALETTE.white);
        break;
      }

      case 'scene_gaza_msf': {
        // Warm desert ochre sky + HUGE bright white MSF clinic + GIANT crimson Red Cross + rising charcoal smoke
        surf.gradV(x, y, w, h, parseHex('#EAD4B5'), parseHex('#CFA97E'));
        surf.rect(x, y + 58, w, h - 58, parseHex('#78716C'));
        // Flat silhouette background blocks
        surf.rect(x + 6, y + 34, 24, 25, parseHex('#8C7A6B'));
        surf.rect(x + 150, y + 36, 34, 23, parseHex('#6B5D52'));

        // Sweeping dark charcoal smoke plume rising cleanly into upper-right sky
        surf.ellipse(x + 124, y + 40, 16, 11, parseHex('#1F2937'), 0.88);
        surf.ellipse(x + 140, y + 26, 20, 12, parseHex('#374151'), 0.82);
        surf.ellipse(x + 160, y + 13, 24, 11, parseHex('#4B5563'), 0.68);

        // HUGE bright white MSF clinic building dead-center-left
        surf.rect(x + 36, y + 23, 86, 36, PALETTE.white);
        surf.rect(x + 36, y + 23, 86, 4.5, PALETTE.crimson);
        surf.frame(x + 36, y + 23, 86, 36, 1.2, parseHex('#475569'));
        // GIANT unmistakable crimson Red Cross emblem (immediately readable at 300px!)
        surf.rect(x + 74, y + 31, 10, 23, PALETTE.crimson);
        surf.rect(x + 67.5, y + 37.5, 23, 10, PALETTE.crimson);
        // Clean flanking windows
        surf.rect(x + 45, y + 35, 13, 12, parseHex('#334155'));
        surf.rect(x + 100, y + 35, 13, 12, parseHex('#334155'));

        // Orange impact burst right side of clinic
        surf.circle(x + 123, y + 51, 8.5, parseHex('#EA580C'), 0.88);
        surf.circle(x + 123, y + 51, 4.2, parseHex('#FEF08A'), 0.96);
        break;
      }

      case 'scene_india_parliament': {
        // Clean warm ivory backdrop + bold Indian tricolor flag + HUGE 3-ring expanding Lok Sabha hemicycle
        surf.gradV(x, y, w, h, parseHex('#FFF9F2'), parseHex('#FDEBD2'));

        // Left: Crisp standing Indian tricolor flag + sandstone parliament base
        surf.line(x + 28, y + 22, x + 28, y + 62, 1.8, parseHex('#475569'));
        surf.rect(x + 29, y + 23, 30, 5.5, parseHex('#EA580C'));
        surf.rect(x + 29, y + 28.5, 30, 5.5, PALETTE.white);
        surf.rect(x + 29, y + 34, 30, 5.5, parseHex('#15803D'));
        surf.circle(x + 44, y + 31.2, 2.2, parseHex('#1E3A8A'));
        surf.frame(x + 29, y + 23, 30, 16.5, 0.7, parseHex('#94A3B8'));

        // Compact sandstone Parliament colonnade silhouette beneath flag
        surf.rect(x + 10, y + 48, 52, 16, parseHex('#B45309'));
        for (let k = 0; k < 5; k++) {
          surf.rect(x + 15 + k * 9.2, y + 51, 4.4, 11, parseHex('#FEF3C7'));
        }

        // Right-center: HUGE bold expanding Lok Sabha seat hemicycle (+50% seats & 33% women quota)
        const scx = x + 126;
        const scy = y + 60;
        const rings: readonly { r: number; count: number; col: RgbColor }[] = [
          { r: 16, count: 7, col: parseHex('#1E3A8A') },
          { r: 26, count: 10, col: parseHex('#EA580C') },
          { r: 36, count: 13, col: parseHex('#0F766E') },
        ];
        for (const ring of rings) {
          for (let k = 0; k < ring.count; k++) {
            const ang = Math.PI + (k / (ring.count - 1)) * Math.PI;
            surf.circle(scx + Math.cos(ang) * ring.r, scy + Math.sin(ang) * ring.r * 0.94, 3.1, ring.col);
          }
        }
        // Tricolor base rule
        surf.rect(x, y + h - 3.6, w, 1.2, parseHex('#EA580C'));
        surf.rect(x, y + h - 2.4, w, 1.2, PALETTE.white);
        surf.rect(x, y + h - 1.2, w, 1.2, parseHex('#15803D'));
        break;
      }

      case 'scene_canada_court': {
        // Crisp Ottawa sky + HUGE Supreme Court of Canada building with bold green copper roof & Canadian flag
        surf.gradV(x, y, w, h, parseHex('#DCEFFC'), parseHex('#F4F9FE'));
        surf.rect(x, y + 60, w, h - 60, parseHex('#64748B'));

        const ccx = x + 94;
        // Bold Canadian red-white-red flag flying right atop courthouse peak
        surf.line(ccx, y + 4, ccx, y + 18, 1.6, parseHex('#334155'));
        surf.rect(ccx + 1, y + 4.5, 6, 11, PALETTE.crimson);
        surf.rect(ccx + 7, y + 4.5, 10, 11, PALETTE.white);
        surf.rect(ccx + 17, y + 4.5, 6, 11, PALETTE.crimson);
        surf.circle(ccx + 12, y + 10, 2.8, PALETTE.crimson);
        surf.frame(ccx + 1, y + 4.5, 22, 11, 0.6, parseHex('#94A3B8'));

        // Prominent steep verdigris teal-green copper chateau roof
        surf.polygon(
          [
            [x + 26, y + 36],
            [x + 44, y + 17],
            [x + 144, y + 17],
            [x + 162, y + 36],
          ],
          parseHex('#0F766E'),
        );
        surf.line(x + 44, y + 17.5, x + 144, y + 17.5, 1.8, parseHex('#5EEAD4'));

        // Bold symmetrical limestone courthouse wings & 6 tall columns
        surf.rect(x + 28, y + 36, 132, 24, parseHex('#E7E5E4'));
        surf.rect(x + 18, y + 42, 16, 18, parseHex('#D6D3D1'));
        surf.rect(x + 154, y + 42, 16, 18, parseHex('#D6D3D1'));
        surf.rect(x + 56, y + 38, 76, 22, parseHex('#1E293B'));
        for (let k = 0; k < 6; k++) {
          surf.rect(x + 61 + k * 12.2, y + 38, 5.4, 22, PALETTE.white);
        }
        // Wing windows
        surf.rect(x + 36, y + 44, 11, 10, parseHex('#334155'));
        surf.rect(x + 141, y + 44, 11, 10, parseHex('#334155'));
        break;
      }

      case 'scene_kenya_verdict': {
        // Warm parchment sky + HUGE iconic Kenyan classical courthouse + Kenyan flag + foreground gavel
        surf.gradV(x, y, w, h, parseHex('#F2ECE0'), parseHex('#E0D4BE'));
        surf.rect(x, y + 60, w, h - 60, parseHex('#9A8F7D'));

        const kcx = x + 96;
        // Bold Kenyan flag flying on pediment peak
        surf.line(kcx, y + 3, kcx, y + 16, 1.5, parseHex('#334155'));
        surf.rect(kcx + 1, y + 3.5, 20, 3.2, parseHex('#111827'));
        surf.rect(kcx + 1, y + 6.7, 20, 3.2, parseHex('#B91C1C'));
        surf.rect(kcx + 1, y + 9.9, 20, 3.2, parseHex('#15803D'));
        surf.ellipse(kcx + 11, y + 8.3, 2.0, 3.4, parseHex('#7F1D1D'));

        // Classical courthouse pediment & entablature
        surf.polygon(
          [
            [kcx - 64, y + 32],
            [kcx, y + 14],
            [kcx + 64, y + 32],
          ],
          parseHex('#FAF7F2'),
        );
        surf.polyline([[kcx - 64, y + 32], [kcx, y + 14], [kcx + 64, y + 32]], 1.4, parseHex('#78716C'));
        surf.rect(kcx - 60, y + 32, 120, 5, parseHex('#D6CFC2'));

        // Dark portico + 6 bold fluted columns + steps
        surf.rect(kcx - 56, y + 37, 112, 20, parseHex('#1E293B'));
        for (let k = 0; k < 6; k++) {
          surf.rect(kcx - 51 + k * 19.0, y + 37, 7.2, 20, parseHex('#FAF7F2'));
        }
        surf.rect(kcx - 64, y + 57, 128, 3.8, parseHex('#D6CFC2'));

        // Bold dark-mahogany gavel accent in lower-left foreground
        surf.roundRect(x + 8, y + 56, 32, 5.5, 1.5, parseHex('#78350F'));
        surf.line(x + 26, y + 46, x + 48, y + 57, 3.4, parseHex('#92400E'));
        surf.polygon(
          [
            [x + 14, y + 45],
            [x + 29, y + 37],
            [x + 35, y + 45],
            [x + 20, y + 53],
          ],
          parseHex('#B45309'),
        );
        break;
      }

      case 'scene_un_hunger': {
        // Warm parched sand/terracotta backdrop + HUGE unmistakable empty bowl + drooping wheat stalks
        surf.gradV(x, y, w, h, parseHex('#F5E2C4'), parseHex('#E3BD88'));
        surf.rect(x, y + 50, w, h - 50, parseHex('#D4A36A'));
        // Subtle parched earth cracks
        surf.polyline([[x + 8, y + 56], [x + 26, y + 61], [x + 42, y + 58]], 1.1, parseHex('#9A6B3A'), 0.65);
        surf.polyline([[x + 126, y + 58], [x + 148, y + 54], [x + 174, y + 62]], 1.1, parseHex('#9A6B3A'), 0.65);

        // HUGE empty earthenware bowl prominent center-left (instantly reads hunger at 300px!)
        const bcx = x + 76;
        const bcy = y + 36;
        // Soft ground cast shadow
        surf.ellipse(bcx + 2, y + 60, 32, 5.0, parseHex('#78350F'), 0.32);
        // Deep curved terracotta outer bowl body
        surf.polygon(
          [
            [bcx - 42, bcy],
            ...arcPoints(bcx, bcy, 42, 24, 0, 180, 26),
            [bcx + 42, bcy],
          ],
          parseHex('#7C4A2D'),
        );
        // Shaded right half of bowl for bold volume
        surf.polygon(
          [
            [bcx, bcy],
            ...arcPoints(bcx, bcy, 42, 24, 0, 90, 14),
            [bcx, bcy + 24],
          ],
          parseHex('#5C341E'),
          0.6,
        );
        // Dark empty interior rim oval
        surf.ellipse(bcx, bcy, 42, 8.8, parseHex('#3B1E10'));
        surf.ellipse(bcx, bcy + 1.5, 36, 5.8, parseHex('#261209'));
        surf.polyline(arcPoints(bcx, bcy, 42, 8.8, 0, 360, 28), 1.5, parseHex('#B87B52'), 0.9);

        // Bold drooping dry golden wheat stalks right side
        for (const [sx, dx, dy] of [
          [x + 142, 16, 26],
          [x + 158, 14, 34],
        ] as const) {
          const stalk = quadPoints([sx, y + 60], [sx + 2, y + 34], [sx + dx, y + dy], 12);
          surf.polyline(stalk, 2.2, parseHex('#92400E'));
          surf.ellipse(sx + dx - 3, y + dy + 2, 7.5, 3.2, parseHex('#B45309'));
          surf.ellipse(sx + dx + 3, y + dy + 5, 6.5, 2.8, parseHex('#D97706'));
        }
        break;
      }

      case 'scene_mexico_protest': {
        // Crisp light diplomatic backdrop + HUGE Mexico flag left + HUGE US flag right + bold red protest emblem
        surf.gradV(x, y, w, h, parseHex('#F1F5F9'), parseHex('#E2E8F0'));

        // Left: Large crisp Mexican Tricolor (lifted cleanly above FORMAL PROTEST badge)
        const mxX = x + 24;
        const fy = y + 7.5;
        const fw = 60;
        const fh = 34.5;
        surf.rect(mxX, fy, 20, fh, parseHex('#15803D'));
        surf.rect(mxX + 20, fy, 20, fh, PALETTE.white);
        surf.rect(mxX + 40, fy, 20, fh, parseHex('#B91C1C'));
        surf.circle(mxX + 30, fy + 17.2, 5.0, parseHex('#92400E'));
        surf.circle(mxX + 30, fy + 18.6, 2.6, parseHex('#15803D'));
        surf.frame(mxX, fy, fw, fh, 1.0, parseHex('#475569'));

        // Right: Large crisp US Stars & Stripes (generous 6px gap above FORMAL PROTEST badge)
        const usX = x + 114;
        const usW = 62;
        surf.rect(usX, fy, usW, fh, PALETTE.white);
        for (let st = 0; st < 9; st++) {
          if (st % 2 === 0) surf.rect(usX, fy + st * (fh / 9), usW, fh / 9 + 0.3, parseHex('#DC2626'));
        }
        surf.rect(usX, fy, 27, 19.2, parseHex('#1E3A8A'));
        for (let r = 0; r < 3; r++) {
          for (let col = 0; col < 4; col++) {
            surf.circle(usX + 4.5 + col * 6.0, fy + 4.0 + r * 5.6, 1.1, PALETTE.white);
          }
        }
        surf.frame(usX, fy, usW, fh, 1.0, parseHex('#475569'));

        // Center: Large bold crimson diplomatic protest ring/slash
        const bcx = x + 99;
        const bcy = y + 24.8;
        surf.circle(bcx, bcy, 13.2, PALETTE.white, 0.96);
        surf.ring(bcx, bcy, 13.2, 3.2, PALETTE.crimson);
        surf.line(bcx - 8.8, bcy + 8.8, bcx + 8.8, bcy - 8.8, 3.2, PALETTE.crimson);
        break;
      }

      case 'scene_malinin_skating': {
        // Luminous pale ice arena + gleaming ice oval + bold gold record arc + HUGE iconic dark-navy figure skater
        surf.gradV(x, y, w, h, parseHex('#D8ECFE'), parseHex('#F0F9FF'));
        // Arena dasher board strip with subtle Tokyo red sun emblem
        surf.rect(x, y + 36, w, 7.5, PALETTE.white);
        surf.rect(x, y + 36, w, 1.6, parseHex('#1E3A8A'));
        surf.circle(x + 30, y + 39.8, 2.8, parseHex('#DC2626'));
        // Smooth gleaming ice rink foreground
        surf.gradV(x, y + 43.5, w, h - 43.5, parseHex('#E0F2FE'), parseHex('#93C5FD'));
        surf.ellipse(x + 94, y + 56, 78, 9.5, PALETTE.white, 0.55);

        // Sweeping bold golden world-record skate trace ribbon across ice
        const arc = quadPoints([x + 12, y + 61], [x + 94, y + 45], [x + 178, y + 60], 20);
        surf.polyline(arc, 3.4, parseHex('#F59E0B'), 0.92);
        surf.polyline(quadPoints([x + 18, y + 63], [x + 96, y + 50], [x + 172, y + 62], 16), 1.5, PALETTE.white, 0.9);

        // HUGE bold high-contrast figure skater silhouette mid-leap (shifted slightly left so totally clear of 114.81 pill)
        const skX = x + 86;
        const skY = y + 29;
        // Ground shadow on ice
        surf.ellipse(skX + 2, y + 58, 17, 3.0, parseHex('#1E3A8A'), 0.25);
        // Head
        surf.circle(skX + 2, skY - 15.5, 4.4, parseHex('#0F172A'));
        // Dynamic torso silhouette
        surf.polygon(
          [
            [skX - 3.5, skY - 10.5],
            [skX + 8.5, skY - 9.5],
            [skX + 5.5, skY + 6.5],
            [skX - 5.5, skY + 5.5],
          ],
          parseHex('#0F172A'),
        );
        // Gold athletic sash stripe
        surf.line(skX - 2.5, skY - 8.5, skX + 4.5, skY + 5.0, 2.2, parseHex('#FACC15'));
        // Sweeping outstretched arms
        surf.line(skX + 6.0, skY - 8.0, skX + 28.0, skY - 17.5, 3.4, parseHex('#0F172A'));
        surf.line(skX - 2.5, skY - 7.5, skX - 24.0, skY - 2.0, 3.4, parseHex('#0F172A'));
        // Standing glide leg + extended spiral free leg
        surf.line(skX - 2.0, skY + 5.5, skX - 7.0, skY + 23.0, 3.8, parseHex('#0F172A'));
        surf.line(skX + 4.0, skY + 5.5, skX + 26.0, skY + 11.0, 3.5, parseHex('#0F172A'));
        // Crisp gleaming skate blades
        surf.line(skX - 13.0, skY + 24.0, skX + 1.0, skY + 24.0, 2.0, parseHex('#475569'));
        surf.line(skX + 24.0, skY + 9.0, skX + 32.0, skY + 15.0, 1.8, parseHex('#475569'));
        // Gold record stars
        surf.circle(skX + 31.0, skY - 18.0, 2.8, parseHex('#F59E0B'));
        break;
      }
    }
    if (accent[0] < 0) surf.rect(x, y, 0, 0, accent);
  });
}

// ============================================================================
// PART 6: Six-Section Clean Editorial Broadsheet Compositor (Rev-10 C5 Craft)
// ============================================================================

// High-separation epistemic tier palette: Emerald Green / Royal Blue / Crimson Red
const TIER_COLORS: Record<EpistemicTier, RgbColor> = {
  OFFICIAL: parseHex('#15803D'),
  REPORTED: parseHex('#1D4ED8'),
  FORECAST: parseHex('#B45309'),
  CLAIM: parseHex('#B91C1C'),
};

// Exact vertical geometry (Rev-10): 142 + 6 + 244 + 8 + 312 + 8 + 178 + 6 + 64 + 6 + 44 + 6 = 1024px
const REV10_LAYOUT = {
  x0: MARGIN_X,
  w: CONTENT_W,
  header: { y: 0, h: 142 },
  heroes: { y: 148, h: 244 },
  scenes: { y: 400, h: 312 },
  lower: { y: 720, h: 178 },
  dateCheck: { y: 904, h: 64 },
  footer: { y: 974, h: 44 },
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
      estimateCorpus.push(`${st.leadPlace} ${st.oneLiner} ${st.credit}`);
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

  // Clean numbered circular story badge in top-left of illustration (minimal footprint like top broadsheet craft)
  storyCircleBadge(num: number, cx: number, cy: number, r: number, color: RgbColor): void {
    this.surface.circle(cx + 0.6, cy + 0.8, r + 1.0, parseHex('#020617'), 0.25);
    this.surface.circle(cx, cy, r + 1.1, PALETTE.white);
    this.surface.circle(cx, cy, r, color);
    const numStr = String(num);
    const fontSize = num >= 10 ? r * 0.92 : r * 1.08;
    this.checked(numStr, cx, cy - fontSize * 0.5, r * 2.1, {
      size: fontSize,
      color: PALETTE.white,
      weight: 2.05,
      tracking: 0.01,
      scaleX: num >= 10 ? 0.86 : 1.0,
      align: 'center',
    });
  }

  // Descriptive high-contrast callout pill inside illustration (e.g. SHIP DISABLED, 155 DRONES, GUILTY, UPHELD)
  calloutBadge(
    text: string,
    color: RgbColor,
    ax: number,
    ay: number,
    aw: number,
    ah: number,
    corner: BadgeCorner,
    hero = false,
  ): void {
    const fontSize = hero ? 8.0 : 7.0;
    const pillH = hero ? 16.0 : 14.0;
    const padX = hero ? 12.0 : 9.5;
    const style: TextStyle = {
      size: fontSize,
      color: PALETTE.white,
      weight: 1.92,
      tracking: 0.035,
      scaleX: 0.95,
      align: 'center',
    };
    const pillW = Math.ceil(measureString(text, style) + padX);
    const pad = hero ? 5.5 : 4.5;
    let bx = ax + aw - pad - pillW;
    let by = ay + pad;
    if (corner === 'br') {
      bx = ax + aw - pad - pillW;
      by = ay + ah - pad - pillH;
    } else if (corner === 'bl') {
      bx = ax + pad;
      by = ay + ah - pad - pillH;
    }
    this.surface.roundRect(bx + 0.8, by + 1.0, pillW, pillH, 2.5, parseHex('#020617'), 0.35);
    this.surface.roundRect(bx, by, pillW, pillH, 2.5, color);
    this.surface.roundFrame(bx, by, pillW, pillH, 2.5, 0.85, PALETTE.white, 0.88);
    this.checked(text, bx + pillW * 0.5, by + (pillH - fontSize) * 0.5, pillW - 2, style);
  }

  metaTierBadge(tier: EpistemicTier, rightX: number, y: number, compact = false): number {
    const label = tier === 'FORECAST' ? '[EST]' : tier;
    const pillH = compact ? 11.4 : 12.6;
    const fontSize = compact ? 6.5 : 7.5;
    const style: TextStyle = {
      size: fontSize,
      color: PALETTE.white,
      weight: 1.88,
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
    const label = tier === 'CLAIM' ? '[CLAIM]' : tier === 'FORECAST' ? '[EST]' : tier;
    const pillH = 9.4;
    const fontSize = 5.8;
    const isSolid = tier === 'CLAIM';
    const fillCol =
      tier === 'OFFICIAL'
        ? parseHex('#F0FDF4')
        : tier === 'REPORTED'
          ? parseHex('#EFF6FF')
          : tier === 'FORECAST'
            ? parseHex('#FFFBEB')
            : TIER_COLORS.CLAIM;
    const textCol =
      tier === 'OFFICIAL'
        ? parseHex('#166534')
        : tier === 'REPORTED'
          ? parseHex('#1D4ED8')
          : tier === 'FORECAST'
            ? parseHex('#B45309')
            : PALETTE.white;
    const style: TextStyle = {
      size: fontSize,
      color: textCol,
      weight: isSolid ? 1.80 : 1.56,
      tracking: 0.030,
      scaleX: 0.94,
      align: 'center',
    };
    const textW = measureString(label, style);
    const pillW = Math.max(41, Math.ceil(textW + 7.2));
    const leftX = rightX - pillW;
    const topY = rowY + (rowH - pillH) * 0.5;
    this.surface.roundRect(leftX, topY, pillW, pillH, 2.0, fillCol);
    if (!isSolid) {
      this.surface.roundFrame(leftX, topY, pillW, pillH, 2.0, 0.85, TIER_COLORS[tier], 0.78);
    }
    this.checked(label, leftX + pillW * 0.5, topY + (pillH - fontSize) * 0.5, pillW - 1.5, style);
    return pillW;
  }
}

// Cropped equirectangular world map projection (lon -142..+192, lat -54..+74)
// Eliminates empty polar strips so landmasses and New Zealand render ~40% larger and crisper.
function mapEquirect(lon: number, lat: number, mx: number, my: number, mw: number, mh: number): Vec2 {
  const lonMin = -142;
  const lonSpan = 334; // -142..+192
  const latMax = 74;
  const latSpan = 128; // -54..+74
  return [mx + ((lon - lonMin) / lonSpan) * mw, my + ((latMax - lat) / latSpan) * mh];
}

// ----------------------------------------------------------------------------
// Section 1 (y=0..142): Top Navy Bar, Giant Serif Date, Crimson Strapline, 11 Capsule Pills, UTC Bar
// ----------------------------------------------------------------------------
function composeHeaderSection(c: SheetComposer): void {
  const s = c.surface;
  const { x0, w } = REV10_LAYOUT;

  // 1A. Full-bleed Top Navy Bar (y=0..19)
  s.rect(0, 0, CANVAS_W, 19, PALETTE.navy);
  s.rect(0, 17.5, CANVAS_W, 1.5, PALETTE.gold);
  c.checked('THE WORLD IN ONE DAY', x0, 4.0, 300, {
    size: 9.6,
    color: PALETTE.goldBright,
    weight: 1.85,
    tracking: 0.06,
  });
  const editionBanner = `${c.audit.storyCount} STORIES • ${c.audit.activeRegions} REGIONS • ALL FROM THIS ONE DAY`;
  c.checked(editionBanner, x0 + w, 4.2, 540, {
    size: 9.2,
    color: PALETTE.white,
    weight: 1.65,
    tracking: 0.04,
    align: 'right',
  });

  // 1B. Giant Bold Serif Masthead Date (y=25..85.5 including stroke & descender — clean air top & bottom!)
  c.checked('Friday 27 November 2026', x0 + w * 0.5, 25.0, w, {
    size: 45.5,
    color: PALETTE.ink,
    weight: 1.72,
    tracking: 0.036,
    scaleX: 1.12,
    serif: true,
    align: 'center',
  });

  // 1C. Crimson Bold Strapline (y=87.2..100.2 — guaranteed clean white clearance below "Friday"!)
  c.fit(
    'NZ coalition loses its majority • Wall St caps best weekly gain in 19 mos • US says strike disabled a blockade runner',
    x0,
    87.2,
    w,
    13.0,
    {
      maxSize: 11.6,
      minSize: 10.0,
      maxLines: 1,
      color: PALETTE.crimson,
      weight: 1.65,
      tracking: 0.022,
      align: 'center',
      vCenter: true,
    },
  );

  // 1D. 11 Bold Colored Capsule Region Pills in One Centered Row (y=101.5..119)
  const pillStyle: TextStyle = {
    size: 8.6,
    color: PALETTE.white,
    weight: 1.8,
    tracking: 0.035,
    scaleX: 0.97,
    align: 'center',
  };
  const pillGap = 5.5;
  const pillMeta: { text: string; width: number; color: RgbColor }[] = [];
  let rowW = 0;
  for (let i = 0; i < REGION_SEQUENCE.length; i++) {
    const rKey = REGION_SEQUENCE[i];
    const desc = REGION_REGISTRY[rKey];
    const label = `${desc.key} ${c.audit.regionTally[rKey]}`;
    const pw = Math.ceil(measureString(label, pillStyle) + 13);
    pillMeta.push({ text: label, width: pw, color: desc.color });
    rowW += pw + (i > 0 ? pillGap : 0);
  }
  let curX = (CANVAS_W - rowW) * 0.5;
  const pillY = 101.8;
  const pillH = 17.2;
  for (const pm of pillMeta) {
    s.roundRect(curX, pillY, pm.width, pillH, pillH * 0.5, pm.color);
    c.checked(pm.text, curX + pm.width * 0.5, pillY + (pillH - 8.6) * 0.5, pm.width - 3, pillStyle);
    curX += pm.width + pillGap;
  }

  // 1E. Navy Exact-UTC Timeline Strip (y=122..142) — 6 exact verified UTC times, zero estimates.
  const utcY = 122;
  const utcH = 20;
  s.roundRect(x0, utcY, w, utcH, 3, PALETTE.navy);
  s.roundRect(x0, utcY, 44, utcH, 3, PALETTE.crimson);
  c.checked('UTC', x0 + 22, utcY + (utcH - 8.8) * 0.5, 38, {
    size: 8.8,
    color: PALETTE.white,
    weight: 1.9,
    tracking: 0.05,
    align: 'center',
  });

  const stripStartX = x0 + 49;
  const utcStops = c.edition.utcStops;
  const slotW = (w - 53) / utcStops.length;
  const timeStyle: TextStyle = {
    size: 8.8,
    color: PALETTE.goldBright,
    weight: 1.88,
    tracking: 0.025,
  };
  const evStyle: TextStyle = {
    size: 8.6,
    color: PALETTE.white,
    weight: 1.25,
    tracking: 0.02,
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
    const pairW = timeW + 4.8 + evW;
    const startX = slotX + Math.max(4, (slotW - pairW) * 0.5);
    c.checked(stop.utc, startX, utcY + (utcH - 8.8) * 0.5, timeW + 2, timeStyle);
    c.checked(stop.caption, startX + timeW + 4.8, utcY + (utcH - 8.6) * 0.5, slotW - timeW - 8, evStyle);
  }
}

// ----------------------------------------------------------------------------
// Section 2 (y=148..392): Three Airy Editorial Hero Cards (116px Art + WHY IT MATTERS) + Numbers Sidebar
// ----------------------------------------------------------------------------
function composeHeroAndNumbersSection(c: SheetComposer): void {
  const s = c.surface;
  const { y, h } = REV10_LAYOUT.heroes;
  const cardW = 256;
  const gap = 10;
  const heroes = c.edition.heroes;

  for (let i = 0; i < heroes.length; i++) {
    const hero = heroes[i];
    const cx = REV10_LAYOUT.x0 + i * (cardW + gap);
    const regKey = hero.region;
    const regCol = REGION_REGISTRY[regKey].color;

    // Full-bleed 256 x 116 flat hero illustration (borderless editorial style)
    const ax = cx;
    const ay = y;
    const aw = cardW;
    const ah = 116;
    if (hero.artwork === 'hero_nz_parliament') {
      drawHeroNzParliament(s, ax, ay, aw, ah, (r) => c.noteClip(r));
    } else if (hero.artwork === 'hero_wall_st') {
      drawHeroWallSt(s, ax, ay, aw, ah, (r) => c.noteClip(r));
    } else {
      drawHeroShipDisabled(s, ax, ay, aw, ah, (r) => c.noteClip(r));
    }

    // Minimal circular number badge top-left + bold descriptive callout badge
    c.storyCircleBadge(hero.storyNumber, ax + 13.5, ay + 13.5, 9.0, regCol);
    c.calloutBadge(hero.calloutText, hero.calloutColor, ax, ay, aw, ah, hero.calloutCorner, true);

    // Signature colored bar directly beneath illustration
    s.rect(cx, y + ah, cardW, 3.0, regCol);

    // Metadata strip: LOCATION • BEAT left + solid tier badge right
    const tx = cx + 2;
    const tw = cardW - 4;
    const badgeW = c.metaTierBadge(hero.tier, cx + cardW - 1, y + 122.0, false);
    const kicker = `${hero.location} • ${hero.beat.toUpperCase()}`;
    c.fit(kicker, tx, y + 122.8, tw - badgeW - 6, 11.2, {
      maxSize: 8.6,
      minSize: 7.6,
      maxLines: 1,
      color: regCol,
      weight: 1.88,
      tracking: 0.04,
      vCenter: true,
    });

    // Bold 2-line Hero Headline (open counters & tracking for razor-sharp 300px readability)
    c.fit(hero.headline, tx, y + 136.5, tw, 39.5, {
      maxSize: 15.0,
      minSize: 13.0,
      maxLines: 2,
      lineHeight: 1.30,
      color: PALETTE.ink,
      weight: 1.74,
      tracking: 0.042,
      scaleXCandidates: [1.02, 1.0, 0.96],
      balanced: true,
    });

    // Concise 2-line Hero Body (all verbatim rev-9 facts preserved with generous whitespace)
    c.fit(hero.deck, tx, y + 178.5, tw, 31.0, {
      maxSize: 9.0,
      minSize: 7.8,
      maxLines: 3,
      lineHeight: 1.36,
      color: PALETTE.inkMid,
      weight: 1.15,
      tracking: 0.022,
    });

    // WHY IT MATTERS line (bold crimson label + crisp dark editorial takeaway)
    const whyY = y + 214.5;
    const whyLabel = 'WHY IT MATTERS';
    const whyLabelStyle: TextStyle = {
      size: 6.8,
      color: PALETTE.crimson,
      weight: 2.0,
      tracking: 0.018,
      scaleX: 0.90,
    };
    const whyLabelW = measureString(whyLabel, whyLabelStyle);
    c.checked(whyLabel, tx, whyY + 1.6, whyLabelW + 2, whyLabelStyle);
    c.fit(hero.whyItMatters, tx + whyLabelW + 4.0, whyY + 0.5, tw - whyLabelW - 4.0, 12.0, {
      maxSize: 8.1,
      minSize: 6.8,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.48,
      tracking: 0.018,
      vCenter: true,
      scaleXCandidates: [1.0, 0.96, 0.92, 0.88],
    });

    // Source credit line
    c.fit(hero.credit, tx, y + 230.8, tw, 10.5, {
      maxSize: 7.8,
      minSize: 6.8,
      maxLines: 1,
      color: PALETTE.inkMuted,
      weight: 1.18,
      vCenter: true,
    });
  }

  // Right Dark Navy "THE DAY IN NUMBERS" Sidebar (x=812..1010, w=198, y=148..392)
  const numX = 812;
  const numW = 198;
  const numPadX = 12;
  s.roundRect(numX, y, numW, h, 4, PALETTE.navy);
  s.rect(numX, y, numW, 3.0, PALETTE.gold);

  c.checked('THE DAY IN NUMBERS', numX + numPadX, y + 6.8, numW - numPadX * 2, {
    size: 9.4,
    color: PALETTE.goldBright,
    weight: 1.92,
    tracking: 0.048,
  });
  s.rect(numX + numPadX, y + 19.2, numW - numPadX * 2, 1.0, PALETTE.gold, 0.65);

  const sepCol = parseHex('#254672');
  const capCol = parseHex('#F1F5F9');
  const metrics = c.edition.metrics;
  for (let i = 0; i < metrics.length; i++) {
    const metric = metrics[i];
    const rowY = y + 23.2 + i * 36.4;
    c.fit(metric.numeral, numX + numPadX, rowY + 1.8, numW - numPadX * 2, 17.0, {
      maxSize: 15.6,
      minSize: 14.0,
      maxLines: 1,
      color: metric.accent,
      weight: 1.88,
      tracking: 0.032,
      scaleXCandidates: [1.0, 0.96, 0.92],
    });
    c.fit(metric.caption, numX + numPadX, rowY + 21.8, numW - numPadX * 2, 10.0, {
      maxSize: 7.8,
      minSize: 6.8,
      maxLines: 1,
      color: capCol,
      weight: 1.18,
      vCenter: true,
    });
    if (i < metrics.length - 1) {
      s.rect(numX + numPadX, rowY + 34.4, numW - numPadX * 2, 0.85, sepCol, 0.85);
    }
  }

  // Crisp subtle band divider below Hero section
  s.rect(REV10_LAYOUT.x0, y + h + 4, REV10_LAYOUT.w, 1.0, PALETTE.rule);
}

// ----------------------------------------------------------------------------
// Section 3 (y=400..712): 2x5 Grid of 10 Iconic Panoramic Scene Cards (67px Art + Descriptive & Tier Badges)
// ----------------------------------------------------------------------------
function composeSmallScenesSection(c: SheetComposer): void {
  const s = c.surface;
  const baseY = REV10_LAYOUT.scenes.y;
  const cardW = 190;
  const cardH = 151;
  const gapX = 11.5; // 5*190 + 4*11.5 = 996 px exact! Generous white space between cards
  const gapY = 10;   // 151 + 10 + 151 = 312 px exact!
  const scenes = c.edition.scenes;

  // Subtle horizontal hairline separating Row 1 and Row 2
  s.rect(REV10_LAYOUT.x0, baseY + cardH + gapY * 0.5, REV10_LAYOUT.w, 0.8, PALETTE.ruleSoft);

  for (let i = 0; i < scenes.length; i++) {
    const story = scenes[i];
    const col = i % 5;
    const row = Math.floor(i / 5);
    const cx = REV10_LAYOUT.x0 + col * (cardW + gapX);
    const cy = baseY + row * (cardH + gapY);
    const regKey = story.region;
    const regCol = REGION_REGISTRY[regKey].color;

    // 190 x 67 bold iconic flat vector illustration (borderless editorial card)
    const ax = cx;
    const ay = cy;
    const aw = cardW;
    const ah = 67;
    drawSmallScene(s, story.artwork, ax, ay, aw, ah, regCol, (r) => c.noteClip(r));

    // Compact numbered circle badge top-left + high-contrast descriptive callout badge
    c.storyCircleBadge(story.storyNumber, ax + 11.5, ay + 11.5, 7.8, regCol);
    c.calloutBadge(story.calloutText, story.calloutColor, ax, ay, aw, ah, story.calloutCorner, false);

    // Signature colored bar directly below art
    s.rect(cx, cy + ah, cardW, 2.5, regCol);

    const tx = cx + 1;
    const tw = cardW - 2;

    // Metadata strip below art: LOCATION • BEAT left + solid countable tier badge right
    const badgeW = c.metaTierBadge(story.tier, cx + cardW - 1, cy + 71.2, true);
    const kicker = `${story.location} • ${story.beat.toUpperCase()}`;
    c.fit(kicker, tx, cy + 72.0, tw - badgeW - 5, 9.8, {
      maxSize: 7.4,
      minSize: 6.2,
      maxLines: 1,
      color: regCol,
      weight: 1.88,
      tracking: 0.032,
      vCenter: true,
    });

    // Large, open-counter balanced 2-line headline (crisp letter separation at 300px)
    c.fit(story.headline, tx, cy + 84.4, tw, 33.4, {
      maxSize: 13.5,
      minSize: 11.8,
      maxLines: 2,
      lineHeight: 1.30,
      color: PALETTE.ink,
      weight: 1.74,
      tracking: 0.050,
      scaleXCandidates: [1.02, 1.0, 0.96],
      balanced: true,
    });

    // Open-leading concise factual body (generous 4px breathing air above source credit)
    c.fit(story.summary, tx, cy + 119.4, tw, 18.8, {
      maxSize: 7.3,
      minSize: 6.4,
      maxLines: 2,
      lineHeight: 1.35,
      color: PALETTE.inkMid,
      weight: 1.14,
      tracking: 0.02,
      scaleXCandidates: [1.0, 0.96, 0.92, 0.88],
    });

    // Source credit line with generous clearance below body descenders
    c.fit(story.credit, tx, cy + 142.2, tw, 8.2, {
      maxSize: 6.7,
      minSize: 5.9,
      maxLines: 1,
      color: PALETTE.inkMuted,
      weight: 1.15,
      vCenter: true,
    });
  }

  // Bold section divider above Lower Band
  s.rect(REV10_LAYOUT.x0, baseY + REV10_LAYOUT.scenes.h + 4, REV10_LAYOUT.w, 1.2, PALETTE.navy);
}

// ----------------------------------------------------------------------------
// Section 4 (y=720..898): Airy 2-Col ALSO ON (24 Stories + Countable Tier Badges) + Large-NZ World Map
// ----------------------------------------------------------------------------
function composeLowerAlsoOnAndMapSection(c: SheetComposer): void {
  const s = c.surface;
  const { y, h } = REV10_LAYOUT.lower;

  // LEFT PANEL: ALSO ON FRIDAY 27 NOVEMBER (x=14..698, w=684)
  const leftX = REV10_LAYOUT.x0;
  const leftW = 684;
  const alsoOn = c.edition.alsoOn;

  c.checked(`ALSO ON FRIDAY 27 NOVEMBER — ${alsoOn.length} MORE STORIES`, leftX, y + 2.5, 400, {
    size: 9.2,
    color: PALETTE.crimson,
    weight: 1.95,
    tracking: 0.03,
  });
  const alsoSubheader = `ITEMS 14-${c.audit.storyCount} • COLOR = REGION • [CLAIM]=DISPUTED/UNVERIFIED`;
  c.checked(alsoSubheader, leftX + leftW, y + 3.2, 310, {
    size: 7.4,
    color: PALETTE.inkMuted,
    weight: 1.35,
    align: 'right',
  });
  s.rect(leftX, y + 15.5, leftW, 0.9, PALETTE.rule);

  const rowStartY = y + 18;
  const rowsPerCol = Math.ceil(alsoOn.length / 2); // 12 rows/col
  const rowH = 13.3; // 12 * 13.3 = 159.6 px -> bottom = y + 177.6 (exact inside 178px!)
  const colW = 333;
  const colGap = 18; // 333 + 18 + 333 = 684 px exact! Airy gutter between col 1 badges & col 2 chips
  const leftColX = leftX;
  const rightColX = leftX + colW + colGap;
  s.rect(leftX + colW + colGap * 0.5, rowStartY, 0.8, rowH * rowsPerCol, PALETTE.ruleSoft);

  for (let i = 0; i < alsoOn.length; i++) {
    const item = alsoOn[i];
    const colIdx = i < rowsPerCol ? 0 : 1;
    const rowIdx = i % rowsPerCol;
    const colX = colIdx === 0 ? leftColX : rightColX;
    const ry = rowStartY + rowIdx * rowH;

    if (rowIdx % 2 === 1) {
      s.rect(colX - 2, ry, colW + 4, rowH, PALETTE.surfaceSoft);
    }

    const regDesc = REGION_REGISTRY[item.region];

    // Compact colored region-numbered square chip (14..37) matching sleek badge height for vertical air
    const numW = 16.0;
    const numH = 9.2;
    const numY = ry + (rowH - numH) * 0.5;
    s.roundRect(colX, numY, numW, numH, 2.0, regDesc.color);
    c.checked(String(item.storyNumber), colX + numW * 0.5, numY + (numH - 6.4) * 0.5, numW - 1, {
      size: 6.4,
      color: PALETTE.white,
      weight: 1.92,
      scaleX: 0.92,
      align: 'center',
    });

    // Calm high-contrast countable tier badge right-aligned with generous breathing gutter from text & col edge
    const badgeInsetR = 2.5;
    const badgeGap = 8.5;
    const badgeW = c.alsoTierBadge(item.tier, colX + colW - badgeInsetR, ry, rowH);
    const textX = colX + numW + 5.5;
    const textW = colW - badgeInsetR - numW - 5.5 - badgeW - badgeGap;

    // Bold city/place lead-in ("PLACE — ") + regular factual brief fitted jointly on 1 crisp line
    const leadText = item.leadPlace;
    const sepText = ' — ';
    const bodyText = item.line;
    const sxList = [1.0, 0.96, 0.92, 0.88];
    let chosenSize = 6.6;
    let chosenSx = 0.88;
    let fitted = false;
    for (let sz = 8.2; sz >= 6.59; sz -= 0.2) {
      const sSz = Math.max(6.6, Number(sz.toFixed(2)));
      for (const sx of sxList) {
        const leadSt: TextStyle = { size: sSz, color: PALETTE.navy, weight: 2.02, tracking: 0.030, scaleX: sx };
        const sepSt: TextStyle = { size: sSz, color: PALETTE.inkMuted, weight: 1.30, tracking: 0.015, scaleX: sx };
        const bodySt: TextStyle = { size: sSz, color: PALETTE.ink, weight: 1.12, tracking: 0.022, scaleX: sx };
        const totalW =
          measureString(leadText, leadSt) + measureString(sepText, sepSt) + measureString(bodyText, bodySt);
        if (totalW <= textW + 0.5) {
          chosenSize = sSz;
          chosenSx = sx;
          fitted = true;
          break;
        }
      }
      if (fitted) break;
    }
    c.noteClip({ clipped: !fitted });

    const textY = ry + Math.max(0, (rowH - chosenSize) * 0.5);
    const leadStyle: TextStyle = { size: chosenSize, color: PALETTE.navy, weight: 2.02, tracking: 0.030, scaleX: chosenSx };
    const sepStyle: TextStyle = { size: chosenSize, color: PALETTE.inkMuted, weight: 1.30, tracking: 0.015, scaleX: chosenSx };
    const bodyStyle: TextStyle = { size: chosenSize, color: PALETTE.ink, weight: 1.12, tracking: 0.022, scaleX: chosenSx };
    s.clipRegion(textX - 1, ry - 1, textW + 2, rowH + 2, () => {
      const wLead = renderText(s, leadText, textX, textY, leadStyle);
      const wSep = renderText(s, sepText, textX + wLead, textY, sepStyle);
      renderText(s, bodyText, textX + wLead + wSep, textY, bodyStyle);
    });
  }

  // RIGHT PANEL: WHERE IT HAPPENED World Map (x=708..1010, w=302)
  const mapX = 708;
  const mapW = 302;
  c.checked('WHERE IT HAPPENED', mapX, y + 2.5, 185, {
    size: 9.2,
    color: PALETTE.navy,
    weight: 1.95,
    tracking: 0.03,
  });
  c.checked('pins = stories 1-13', mapX + mapW, y + 3.2, 115, {
    size: 7.5,
    color: PALETTE.inkMuted,
    weight: 1.25,
    align: 'right',
  });
  s.rect(mapX, y + 15.5, mapW, 0.9, PALETTE.rule);

  const mx = mapX;
  const my = y + 18;
  const mw = mapW;
  const mh = 148;
  s.roundRect(mx, my, mw, mh, 3, PALETTE.mapSea);
  s.clipRegion(mx, my, mw, mh, () => {
    // Subtle graticule hairlines
    for (const lat of [-30, 0, 30, 60]) {
      const p0 = mapEquirect(-142, lat, mx, my, mw, mh);
      const p1 = mapEquirect(192, lat, mx, my, mw, mh);
      s.line(p0[0], p0[1], p1[0], p1[1], 0.65, PALETTE.white, 0.55);
    }
    for (const lon of [-120, -60, 0, 60, 120, 180]) {
      const p0 = mapEquirect(lon, 74, mx, my, mw, mh);
      const p1 = mapEquirect(lon, -54, mx, my, mw, mh);
      s.line(p0[0], p0[1], p1[0], p1[1], 0.65, PALETTE.white, 0.55);
    }

    // World landmasses with prominently visible 2-island New Zealand
    for (const poly of WORLD_LANDMASSES) {
      const pts: Vec2[] = poly.map(([lon, lat]) => mapEquirect(lon, lat, mx, my, mw, mh));
      s.polygon(pts, PALETTE.mapLand);
      s.polyline(pts, 0.9, PALETTE.mapLandStroke, 1, true);
    }

    // 13 Bold Numbered Pins (r=6.0px inner + crisp white halo, NZ Pin #1 sits north of NZ with leader to Wellington)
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
        s.line(px, py, tx, ty, 2.2, PALETTE.white, 0.95);
        s.line(px, py, tx, ty, 1.2, regCol, 1.0);
        s.circle(tx, ty, 2.1, PALETTE.white);
        s.circle(tx, ty, 1.4, regCol);
      }
      const num = p.storyNumber;
      s.circle(px, py, 6.8, PALETTE.white);
      s.circle(px, py, 5.7, regCol);
      const numFont = num >= 10 ? 6.2 : 7.0;
      c.checked(String(num), px, py - numFont * 0.5, 12, {
        size: numFont,
        color: PALETTE.white,
        weight: 2.0,
        scaleX: num >= 10 ? 0.85 : 0.98,
        tracking: 0.01,
        align: 'center',
      });
    }
  });
  s.roundFrame(mx, my, mw, mh, 3, 0.9, PALETTE.rule);

  c.fit('1-3 = Hero leads • 4-13 = Illustrated scenes • Color = region', mapX, y + 167.5, mapW, 10.5, {
    maxSize: 7.4,
    minSize: 6.5,
    maxLines: 1,
    color: PALETTE.inkMuted,
    weight: 1.25,
    align: 'center',
    vCenter: true,
  });
}

// ----------------------------------------------------------------------------
// Section 5 (y=904..968): Crisp Crimson-Bordered DATE CHECK Box (10 Past + 3 Future Exclusions)
// ----------------------------------------------------------------------------
function composeDateCheckSection(c: SheetComposer): void {
  const s = c.surface;
  const { x0, w } = REV10_LAYOUT;
  const { y, h } = REV10_LAYOUT.dateCheck;

  s.roundRect(x0, y, w, h, 4, PALETTE.dateBg);
  s.roundFrame(x0, y, w, h, 4, 1.5, PALETTE.crimson);
  s.rect(x0, y + 2, 4.5, h - 4, PALETTE.crimson);

  // Row 0: Crimson DATE CHECK badge + Friday UTC verification guarantee
  s.roundRect(24, y + 3.5, 88, 14.0, 2.8, PALETTE.crimson);
  c.checked('DATE CHECK', 24 + 44, y + 3.5 + (14.0 - 8.2) * 0.5, 84, {
    size: 8.2,
    color: PALETTE.white,
    weight: 1.92,
    tracking: 0.04,
    align: 'center',
  });

  c.fit(
    'Every story on this page happened or was first reported on Friday 27 November 2026 (UTC).',
    120,
    y + 3.8,
    w - 130,
    13.5,
    {
      maxSize: 9.0,
      minSize: 8.0,
      maxLines: 1,
      color: PALETTE.ink,
      weight: 1.75,
      vCenter: true,
    },
  );

  s.line(24, y + 19.5, x0 + w - 12, y + 19.5, 0.7, PALETTE.crimson, 0.25);

  const rowMaxW = w - 28;
  const drawExclusionRow = (
    items: readonly DerivedExclusion[],
    yRow: number,
    prefix?: string,
    prefixCol: RgbColor = PALETTE.navy,
  ): void => {
    let fontSize = 8.0;
    const measureRow = (sz: number): number => {
      const preSt: TextStyle = { size: sz, color: prefixCol, weight: 1.92, tracking: 0.02 };
      const evSt: TextStyle = { size: sz, color: PALETTE.ink, weight: 1.28, tracking: 0.02 };
      const dtSt: TextStyle = { size: sz, color: PALETTE.crimson, weight: 1.85, tracking: 0.02 };
      const spSt: TextStyle = { size: sz, color: PALETTE.crimson, weight: 1.8, tracking: 0.02 };
      const spaceW = measureString(' ', evSt);
      const sepW = measureString(' • ', spSt);
      let total = prefix ? measureString(prefix, preSt) + spaceW * 1.4 : 0;
      for (let i = 0; i < items.length; i++) {
        if (i > 0) total += sepW;
        total += measureString(items[i].event, evSt) + spaceW + measureString(`(${items[i].priorDate})`, dtSt);
      }
      return total;
    };
    while (fontSize > 6.6 && measureRow(fontSize) > rowMaxW) {
      fontSize = Math.round((fontSize - 0.2) * 10) / 10;
    }
    const preStyle: TextStyle = { size: fontSize, color: prefixCol, weight: 1.92, tracking: 0.02 };
    const evStyle: TextStyle = { size: fontSize, color: PALETTE.ink, weight: 1.28, tracking: 0.02 };
    const dtStyle: TextStyle = { size: fontSize, color: PALETTE.crimson, weight: 1.85, tracking: 0.02 };
    const sepStyle: TextStyle = { size: fontSize, color: PALETTE.crimson, weight: 1.8, tracking: 0.02 };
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

  const exclusions = c.edition.exclusions;
  drawExclusionRow(exclusions.slice(0, 5), y + 22.5, 'Left out (earlier day):', PALETTE.crimson);
  drawExclusionRow(exclusions.slice(5, 10), y + 34.5);

  s.line(24, y + 46.2, x0 + w - 12, y + 46.2, 0.7, PALETTE.crimson, 0.25);
  drawExclusionRow(c.edition.futureExclusions, y + 49.6, 'Left out (not yet happened):', PALETTE.navy);
}

// ----------------------------------------------------------------------------
// Section 6 (y=974..1018): High-Contrast Editorial Footer (Computed Strictly from tierTally)
// ----------------------------------------------------------------------------
function composeFooterSection(c: SheetComposer): void {
  const s = c.surface;
  const { x0, w } = REV10_LAYOUT;
  const { y } = REV10_LAYOUT.footer;
  const a = c.audit;

  s.rect(x0, y, w, 1.5, PALETTE.navy);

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
    c.checked(seg.text, lx, y + 4.8, sw + 2, st);
    lx += sw;
  }

  c.fit(
    'Sources: AP, Reuters, CENTCOM, Electoral Commission, NYSE, Ukraine Air Force, Bundestag, China State Council, UN FAO/WFP, MSF, Canada Supreme Court, ISU. Drawn art, not photos.',
    x0,
    y + 17.0,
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
  c.fit(summary, x0, y + 29.5, w, 12.0, {
    maxSize: 8.4,
    minSize: 7.4,
    maxLines: 1,
    color: PALETTE.navy,
    weight: 1.68,
    align: 'center',
    vCenter: true,
  });
}

// ============================================================================
// PART 7: Deterministic Entrypoint & Programmatic Stdout Audit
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
