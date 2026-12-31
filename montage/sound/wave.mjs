// Small audio workbench: make, filter, shape, read and write sound as plain
// arrays of numbers. No libraries, and the same seed always gives the same sound.

import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

export const RATE = 48000;
export const seconds = (s) => Math.max(0, Math.round(s * RATE));
export const db = (x) => 10 ** (x / 20);

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ sources
export function white(length, seed = 1) {
  const r = rng(seed);
  const out = new Float32Array(seconds(length));
  for (let i = 0; i < out.length; i++) out[i] = r() * 2 - 1;
  return out;
}

export function brown(length, seed = 1) {
  const out = white(length, seed);
  let v = 0;
  for (let i = 0; i < out.length; i++) {
    v = (v + out[i] * 0.02) / 1.002;
    out[i] = v * 7;
  }
  return out;
}

// ------------------------------------------------------------------ filters
// kind: low, high, band. freq may be a number or a function of time in seconds.
export function filter(x, kind, freq, q = 0.707) {
  const out = new Float32Array(x.length);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  let [b0, b1, b2, a1, a2] = [1, 0, 0, 0, 0];
  const moving = typeof freq === 'function';
  const set = (f) => {
    const w = (2 * Math.PI * Math.min(Math.max(f, 10), RATE * 0.45)) / RATE;
    const c = Math.cos(w);
    const s = Math.sin(w) / (2 * q);
    const a0 = 1 + s;
    if (kind === 'low') [b0, b1, b2] = [(1 - c) / 2, 1 - c, (1 - c) / 2];
    else if (kind === 'high') [b0, b1, b2] = [(1 + c) / 2, -(1 + c), (1 + c) / 2];
    else if (kind === 'band') [b0, b1, b2] = [s, 0, -s];
    else throw new Error(`Unknown filter "${kind}"`);
    [b0, b1, b2, a1, a2] = [b0 / a0, b1 / a0, b2 / a0, (-2 * c) / a0, (1 - s) / a0];
  };
  if (!moving) set(freq);
  for (let i = 0; i < x.length; i++) {
    if (moving && i % 32 === 0) set(freq(i / RATE));
    const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x[i], y1, y];
    out[i] = y;
  }
  return out;
}

// ------------------------------------------------------------------ shaping
// points: [[time, level], ...]; straight lines between them.
export function shape(x, points) {
  let k = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE;
    while (k < points.length - 1 && t > points[k + 1][0]) k++;
    const [t0, v0] = points[k];
    const [t1, v1] = points[Math.min(k + 1, points.length - 1)];
    const u = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 1;
    x[i] *= v0 + (v1 - v0) * u;
  }
  return x;
}

export const by = (x, f) => {
  for (let i = 0; i < x.length; i++) x[i] *= typeof f === 'function' ? f(i / RATE) : f;
  return x;
};

// A struck object: a few unrelated partials that die at their own speed. The
// frequencies must not form a chord, so that it is heard as a thing, not a note.
export function struck(length, partials, seed = 1) {
  const r = rng(seed);
  const out = new Float32Array(seconds(length));
  for (const [freq, level, fade] of partials) {
    const phase = r() * 6.283;
    for (let i = 0; i < out.length; i++) {
      const t = i / RATE;
      out[i] += Math.sin(6.283185 * freq * t + phase) * level * Math.exp(-t / fade) * Math.min(1, t / 0.0006);
    }
  }
  return out;
}

export function add(into, x, at = 0, gain = 1) {
  const from = seconds(at);
  const n = Math.min(x.length, into.length - from);
  for (let i = 0; i < n; i++) into[from + i] += x[i] * gain;
  return into;
}

export const silence = (length) => new Float32Array(seconds(length));

export function peak(x) {
  let m = 0;
  for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
  return m;
}

export function level(x, target = 0.5) {
  const m = peak(x);
  return m ? by(x, target / m) : x;
}

// Make the end run into the beginning, for beds that must repeat unheard.
export function loop(x, overlap = 1) {
  const n = seconds(overlap);
  const out = x.slice(0, x.length - n);
  for (let i = 0; i < n; i++) {
    const u = i / n;
    out[i] = x[i] * Math.sqrt(u) + x[x.length - n + i] * Math.sqrt(1 - u);
  }
  return out;
}

// ------------------------------------------------------------------ files
export function readSound(file) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', 'pipe:1'], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`Cannot read ${file}: ${r.stderr}`);
  return new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.byteLength));
}

// channels: one array for mono, two for stereo. 16 bit.
export function writeSound(file, ...channels) {
  const n = channels[0].length;
  const c = channels.length;
  const data = Buffer.alloc(44 + n * c * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + n * c * 2, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(c, 22);
  data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * c * 2, 28);
  data.writeUInt16LE(c * 2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(n * c * 2, 40);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, channels[k][i])) * 32767), 44 + (i * c + k) * 2);
  writeFileSync(file, data);
}
