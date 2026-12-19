// Hushpixel v1 — browser/Node implementation. Mirrors src/hushpixel/core.py bit for bit;
// the format is specified in docs/FORMAT.md.

export const VERSION = 1;
export const MAX_MESSAGE = 127;
export const DEFAULT_STRENGTH = 50;

const CANON = 512;
const BLOCKS = CANON / 8;
const COEFS = [[2, 0], [1, 1], [0, 2], [0, 3], [1, 2], [2, 1], [3, 0], [4, 0], [3, 1], [2, 2], [1, 3], [0, 4]];
const NC = COEFS.length;
const SALT = new TextEncoder().encode('hushpixel/v1');
const KDF_ITERATIONS = 600000;
const PAYLOAD = 128;
const NONCE = 8;
const TAG = 16;
const FRAME_BITS = (NONCE + PAYLOAD + TAG) * 8;
const K = 7;
const G1 = 0o171;
const G2 = 0o133;
const CODED_BITS = 2 * (FRAME_BITS + K - 1);
const SLOTS = BLOCKS * BLOCKS * NC;
const SPREAD = Math.floor(SLOTS / CODED_BITS);

const DCT = Array.from({ length: 8 }, (_, k) => Float64Array.from({ length: 8 }, (_, n) =>
  (k === 0 ? Math.sqrt(1 / 8) : Math.sqrt(2 / 8)) * Math.cos((Math.PI * (2 * n + 1) * k) / 16)));

const subtle = globalThis.crypto.subtle;

// --- keys and deterministic randomness ---------------------------------------------------

async function deriveKeys(passphrase) {
  const pw = new TextEncoder().encode(passphrase.normalize('NFC'));
  const base = await subtle.importKey('raw', pw, 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: SALT, iterations: KDF_ITERATIONS }, base, 512));
  const aesKey = await subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { aesKey, seed: bits.slice(32) };
}

function xoshiro128(seed) {
  const dv = new DataView(seed.buffer, seed.byteOffset, 16);
  const s = new Uint32Array([dv.getUint32(0, true), dv.getUint32(4, true), dv.getUint32(8, true), dv.getUint32(12, true)]);
  if (!(s[0] | s[1] | s[2] | s[3])) s[0] = 1;
  const rotl = (x, k) => ((x << k) | (x >>> (32 - k))) >>> 0;
  return () => {
    const r = Math.imul(rotl(Math.imul(s[1], 5) >>> 0, 7), 9) >>> 0;
    const t = (s[1] << 9) >>> 0;
    s[2] ^= s[0]; s[3] ^= s[1]; s[1] ^= s[2]; s[0] ^= s[3]; s[2] ^= t;
    s[3] = rotl(s[3], 11);
    return r;
  };
}

const layoutCache = new Map();
function layout(seed) {
  const key = Array.from(seed).join(',');
  if (layoutCache.has(key)) return layoutCache.get(key);
  const next = xoshiro128(seed);
  const perm = new Int32Array(SLOTS);
  for (let i = 0; i < SLOTS; i++) perm[i] = i;
  for (let i = SLOTS - 1; i > 0; i--) {
    const j = next() % (i + 1);
    const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
  }
  const slots = perm.slice(0, CODED_BITS * SPREAD);
  const signs = new Float64Array(CODED_BITS * SPREAD);
  const inv = 1 / Math.sqrt(SPREAD);
  for (let i = 0; i < signs.length; i++) signs[i] = (next() & 1 ? 1 : -1) * inv;
  const dither = new Float64Array(CODED_BITS);
  for (let i = 0; i < CODED_BITS; i++) dither[i] = next() / 4294967296;
  const out = { slots, signs, dither };
  layoutCache.set(key, out);
  return out;
}

// --- message framing ----------------------------------------------------------------------

const LATIN5 = { 0x011e: 0xd0, 0x0130: 0xdd, 0x015e: 0xde, 0x011f: 0xf0, 0x0131: 0xfd, 0x015f: 0xfe };
const LATIN5_HOLES = new Set([0xd0, 0xdd, 0xde, 0xf0, 0xfd, 0xfe]);
const LATIN5_REV = Object.fromEntries(Object.entries(LATIN5).map(([cp, b]) => [b, Number(cp)]));

function encodeLatin5(text) {
  const out = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp in LATIN5) out.push(LATIN5[cp]);
    else if (cp < 256 && !LATIN5_HOLES.has(cp)) out.push(cp);
    else return null;
  }
  return Uint8Array.from(out);
}

function encodeText(message) {
  const text = message.normalize('NFC');
  let data = encodeLatin5(text);
  let mode = 0;
  if (!data) { data = new TextEncoder().encode(text); mode = 1; }
  return { data, mode };
}

export function messageBytes(message) {
  return encodeText(message).data.length;
}

function decodeText(payload) {
  const mode = payload[0] >> 7;
  const data = payload.slice(1, 1 + (payload[0] & 0x7f));
  if (mode) return new TextDecoder().decode(data);
  return Array.from(data, (b) => String.fromCodePoint(LATIN5_REV[b] ?? b)).join('');
}

function unpackBits(bytes) {
  const bits = new Uint8Array(bytes.length * 8);
  for (let i = 0; i < bytes.length; i++) for (let b = 0; b < 8; b++) bits[i * 8 + b] = (bytes[i] >> (7 - b)) & 1;
  return bits;
}

function packBits(bits) {
  const out = new Uint8Array(bits.length / 8);
  for (let i = 0; i < out.length; i++) {
    let v = 0;
    for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
    out[i] = v;
  }
  return out;
}

async function seal(aesKey, message) {
  const { data, mode } = encodeText(message);
  if (data.length > MAX_MESSAGE) throw new RangeError(`message is ${data.length} bytes; the limit is ${MAX_MESSAGE}`);
  const payload = new Uint8Array(PAYLOAD);
  crypto.getRandomValues(payload);
  payload[0] = (mode << 7) | data.length;
  payload.set(data, 1);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv.subarray(0, NONCE));
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: SALT, tagLength: 128 }, aesKey, payload));
  const frame = new Uint8Array(NONCE + ct.length);
  frame.set(iv.subarray(0, NONCE)); frame.set(ct, NONCE);
  return unpackBits(frame);
}

async function unseal(aesKey, bits) {
  const raw = packBits(bits);
  const iv = new Uint8Array(12); iv.set(raw.subarray(0, NONCE));
  try {
    const pt = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv, additionalData: SALT, tagLength: 128 }, aesKey, raw.subarray(NONCE)));
    return decodeText(pt);
  } catch {
    return null;
  }
}

// --- rate 1/2, K=7 convolutional code with soft Viterbi decoding --------------------------

const parity = (x) => { let p = 0; while (x) { p ^= x & 1; x >>= 1; } return p; };
const OUT = Array.from({ length: 128 }, (_, r) => [parity(r & G1), parity(r & G2)]);

function convEncode(bits) {
  const out = new Uint8Array(CODED_BITS);
  let state = 0;
  for (let i = 0; i < FRAME_BITS + K - 1; i++) {
    state = ((state << 1) | (i < FRAME_BITS ? bits[i] : 0)) & 0x7f;
    out[2 * i] = OUT[state][0]; out[2 * i + 1] = OUT[state][1];
  }
  return out;
}

function viterbi(soft) {
  const steps = soft.length / 2;
  let metric = new Float64Array(64).fill(-1e18);
  metric[0] = 0;
  const choice = new Uint8Array(steps * 64);
  const next = new Float64Array(64);
  for (let i = 0; i < steps; i++) {
    const y0 = soft[2 * i], y1 = soft[2 * i + 1];
    for (let ns = 0; ns < 64; ns++) {
      const r0 = ns, r1 = ns | 64;
      const c0 = metric[ns >> 1] + (1 - 2 * OUT[r0][0]) * y0 + (1 - 2 * OUT[r0][1]) * y1;
      const c1 = metric[(ns >> 1) | 32] + (1 - 2 * OUT[r1][0]) * y0 + (1 - 2 * OUT[r1][1]) * y1;
      if (c1 > c0) { next[ns] = c1; choice[i * 64 + ns] = 1; } else { next[ns] = c0; }
    }
    metric.set(next);
  }
  const bits = new Uint8Array(steps);
  let state = 0;
  for (let i = steps - 1; i >= 0; i--) {
    bits[i] = state & 1;
    state = (state >> 1) | (choice[i * 64 + state] << 5);
  }
  return bits.subarray(0, steps - (K - 1));
}

// --- image domain --------------------------------------------------------------------------

function resizeTaps(nIn, nOut) {
  const scale = nIn / nOut;
  const support = Math.max(scale, 1);
  const taps = [];
  for (let i = 0; i < nOut; i++) {
    const c = (i + 0.5) * scale;
    const lo = Math.max(0, Math.floor(c - support));
    const hi = Math.min(nIn, Math.ceil(c + support));
    let idx = [], w = [], sum = 0;
    for (let j = lo; j < hi; j++) {
      const v = Math.max(0, 1 - Math.abs((j + 0.5 - c) / support));
      if (v > 0) { idx.push(j); w.push(v); sum += v; }
    }
    if (sum === 0) { idx = [Math.min(nIn - 1, Math.max(0, Math.trunc(c)))]; w = [1]; sum = 1; }
    taps.push({ idx, w: w.map((v) => v / sum) });
  }
  return taps;
}

// out[oh][ow] from src[h][w] (row-major Float64Array), separable.
function resample(src, h, w, oh, ow) {
  const ty = resizeTaps(h, oh), tx = resizeTaps(w, ow);
  const tmp = new Float64Array(oh * w);
  for (let i = 0; i < oh; i++) {
    const { idx, w: wt } = ty[i];
    const row = i * w;
    for (let k = 0; k < idx.length; k++) {
      const s = idx[k] * w, a = wt[k];
      for (let x = 0; x < w; x++) tmp[row + x] += a * src[s + x];
    }
  }
  const out = new Float64Array(oh * ow);
  for (let i = 0; i < oh; i++) {
    for (let x = 0; x < ow; x++) {
      const { idx, w: wt } = tx[x];
      let v = 0;
      for (let k = 0; k < idx.length; k++) v += wt[k] * tmp[i * w + idx[k]];
      out[i * ow + x] = v;
    }
  }
  return out;
}

function luma(img) {
  const { width, height, data } = img;
  const ch = data.length / (width * height);
  const y = new Float64Array(width * height);
  for (let i = 0; i < y.length; i++) y[i] = 0.299 * data[i * ch] + 0.587 * data[i * ch + 1] + 0.114 * data[i * ch + 2];
  return y;
}

// Selected DCT coefficients of every 8x8 block, in slot order: ((by*BLOCKS)+bx)*NC + c.
function slotCoefs(yc, withEnergy = false) {
  const x = new Float64Array(SLOTS);
  const energy = withEnergy ? new Float64Array(BLOCKS * BLOCKS) : null;
  const b = new Float64Array(64), t = new Float64Array(64);
  for (let by = 0; by < BLOCKS; by++) for (let bx = 0; bx < BLOCKS; bx++) {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) b[i * 8 + j] = yc[(by * 8 + i) * CANON + bx * 8 + j];
    // t[u][j] = sum_i C[u][i] b[i][j]
    for (let u = 0; u < 8; u++) for (let j = 0; j < 8; j++) {
      let v = 0; for (let i = 0; i < 8; i++) v += DCT[u][i] * b[i * 8 + j]; t[u * 8 + j] = v;
    }
    const blk = by * BLOCKS + bx;
    if (withEnergy) {
      let tot = 0, dc = 0;
      for (let u = 0; u < 8; u++) for (let v = 0; v < 8; v++) {
        let c = 0; for (let j = 0; j < 8; j++) c += t[u * 8 + j] * DCT[v][j];
        tot += c * c; if (u === 0 && v === 0) dc = c * c;
      }
      energy[blk] = Math.sqrt(Math.max(tot - dc, 0)) / 8;
    }
    for (let c = 0; c < NC; c++) {
      const [u, v] = COEFS[c];
      let s = 0; for (let j = 0; j < 8; j++) s += t[u * 8 + j] * DCT[v][j];
      x[blk * NC + c] = s;
    }
  }
  return { x, energy };
}

function projections(img, lay, withEnergy = false) {
  const yc = resample(luma(img), img.height, img.width, CANON, CANON);
  const { x, energy } = slotCoefs(yc, withEnergy);
  const p = new Float64Array(CODED_BITS);
  for (let i = 0; i < CODED_BITS; i++) {
    let s = 0;
    for (let k = 0; k < SPREAD; k++) s += x[lay.slots[i * SPREAD + k]] * lay.signs[i * SPREAD + k];
    p[i] = s;
  }
  return { p, energy };
}

function median(a) {
  const s = Float64Array.from(a).sort();
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function checkImage(img) {
  if (Math.min(img.width, img.height) < 64) throw new RangeError('image is too small (minimum 64 px per side)');
}

const roundHalfEven = (v) => {
  const r = Math.round(v);
  return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
};

/**
 * Hide `message` in `img` ({width, height, data: RGBA or RGB bytes}).
 * Returns a new ImageData-like object with RGBA data.
 * `simulate(rgbaImage) -> Promise<rgbaImage>` may model the reader's view (e.g. JPEG encode).
 */
export async function embed(img, passphrase, message, { strength = DEFAULT_STRENGTH, iterations = 4, simulate, onProgress = () => {} } = {}) {
  checkImage(img);
  const { width: w, height: h, data } = img;
  const ch = data.length / (w * h);
  onProgress('key');
  const { aesKey, seed } = await deriveKeys(passphrase);
  const lay = layout(seed);
  onProgress('encrypt');
  const coded = convEncode(await seal(aesKey, message));

  const first = projections(img, lay, true);
  const med = median(first.energy) + 1e-6;
  const mask = Float64Array.from(first.energy, (e) => Math.min(4, Math.max(0.15, Math.pow(e / med, 0.8))));
  const mu = new Float64Array(CODED_BITS * SPREAD);
  const norm = new Float64Array(CODED_BITS);
  for (let i = 0; i < CODED_BITS; i++) for (let k = 0; k < SPREAD; k++) {
    const idx = i * SPREAD + k;
    mu[idx] = mask[Math.floor(lay.slots[idx] / NC)] * lay.signs[idx];
    norm[i] += mu[idx] * lay.signs[idx];
  }
  const offset = Float64Array.from(lay.dither, (d, i) => (d + coded[i] / 2) * strength);
  const deltaC = new Float64Array(CANON * CANON);
  let out = { width: w, height: h, data: toRGBA(img) };

  for (let it = 0; it < iterations; it++) {
    onProgress('embed', (it + 1) / iterations);
    const seen = it === 0 ? img : (simulate ? await simulate(out) : out);
    const p = it === 0 ? first.p : projections(seen, lay).p;
    const dx = new Float64Array(SLOTS);
    for (let i = 0; i < CODED_BITS; i++) {
      let t = Math.round((p[i] - offset[i]) / strength) * strength + offset[i] - p[i];
      if (it && Math.abs(t) < 0.12 * strength) t = 0;
      if (!t) continue;
      const f = t / norm[i];
      for (let k = 0; k < SPREAD; k++) dx[lay.slots[i * SPREAD + k]] += f * mu[i * SPREAD + k];
    }
    // inverse DCT of the coefficient deltas into the canonical plane
    for (let blk = 0; blk < BLOCKS * BLOCKS; blk++) {
      const by = Math.floor(blk / BLOCKS), bx = blk % BLOCKS;
      for (let c = 0; c < NC; c++) {
        const v0 = dx[blk * NC + c];
        if (!v0) continue;
        const [u, v] = COEFS[c];
        for (let i = 0; i < 8; i++) {
          const a = DCT[u][i] * v0, row = (by * 8 + i) * CANON + bx * 8;
          for (let j = 0; j < 8; j++) deltaC[row + j] += a * DCT[v][j];
        }
      }
    }
    const delta = resample(deltaC, CANON, CANON, h, w);
    const o = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const d = delta[i];
      o[i * 4] = roundHalfEven(data[i * ch] + d);
      o[i * 4 + 1] = roundHalfEven(data[i * ch + 1] + d);
      o[i * 4 + 2] = roundHalfEven(data[i * ch + 2] + d);
      o[i * 4 + 3] = ch === 4 ? data[i * 4 + 3] : 255;
    }
    out = { width: w, height: h, data: o };
  }
  return out;
}

function toRGBA(img) {
  const { width: w, height: h, data } = img;
  const ch = data.length / (w * h);
  if (ch === 4) return new Uint8ClampedArray(data);
  const o = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { o[i * 4] = data[i * 3]; o[i * 4 + 1] = data[i * 3 + 1]; o[i * 4 + 2] = data[i * 3 + 2]; o[i * 4 + 3] = 255; }
  return o;
}

/** Return the hidden message, or null if there is none or the passphrase is wrong. */
export async function extract(img, passphrase, { strength = DEFAULT_STRENGTH, onProgress = () => {} } = {}) {
  checkImage(img);
  onProgress('key');
  const { aesKey, seed } = await deriveKeys(passphrase);
  const lay = layout(seed);
  onProgress('decode');
  const { p } = projections(img, lay);
  const soft = new Float64Array(CODED_BITS);
  for (let i = 0; i < CODED_BITS; i++) {
    const r = (((p[i] / strength - lay.dither[i]) % 1) + 1) % 1;
    soft[i] = Math.cos(2 * Math.PI * r);
  }
  return unseal(aesKey, viterbi(soft));
}
