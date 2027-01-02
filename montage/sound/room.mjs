// How a place answers a sound. A few early answers from its nearest walls, then a short breath
// that dies away, different in each ear. Made from noise like everything else here; the same
// place always answers the same way.
//
// The early answers come at uneven moments: even ones would be heard as a note.

import { PLACES } from '../rules.js';
import { RATE, db, filter, rng, seconds } from './wave.mjs';

// What is heard in one ear after a single clap. A voice or a thing that sounds between 200 and 3000
// comes back as loud as it went in: the walls keep little of what lies above, and measured over
// everything an echo of `level` would be far too loud just where people speak.
function answer({ long, near: [first, last], soft }, seed) {
  const r = rng(seed);
  const n = seconds(long * 1.15);
  let high = new Float32Array(n);
  let low = new Float32Array(n);
  const from = seconds(last);
  for (let i = from; i < n; i++) {
    const t = i / RATE;
    const opens = Math.min(1, (i - from) / seconds(0.012));
    const v = (r() * 2 - 1) * opens;
    low[i] = v * 10 ** ((-3 * t) / long);
    high[i] = v * 10 ** ((-3 * t) / (long * 0.55)); // walls keep the high tones less long
  }
  low = filter(low, 'low', 1400);
  high = filter(filter(high, 'high', 1400), 'low', soft);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = low[i] + high[i];
  const TAPS = 7;
  let late = 0;
  for (const v of out) late += v * v;
  const tap = Math.sqrt((late || 1) / TAPS) * 1.15; // about as much comes from the near walls as from all the rest
  let taps = new Float32Array(n);
  for (let k = 0; k < TAPS; k++) {
    const at = first + (last - first) * ((k + r() * 0.9) / TAPS) ** 1.2;
    taps[seconds(at)] += tap * (1.35 - (0.8 * k) / TAPS) * (r() < 0.5 ? -1 : 1) * 2.2;
  }
  taps = filter(taps, 'low', soft);
  for (let i = 0; i < n; i++) out[i] += taps[i];
  const clean = filter(out, 'high', 170); // no boom
  let e = 0;
  for (const v of filter(filter(clean, 'high', 200), 'low', 3000)) e += v * v;
  const share = (3000 - 200) / (RATE / 2);
  return clean.map((v) => v / Math.sqrt(e / share));
}

// ------------------------------------------------------------------ long sums, made short
function fft(re, im, back = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const w = ((back ? 2 : -2) * Math.PI) / len;
    for (let k = 0; k < half; k++) {
      const [c, s] = [Math.cos(w * k), Math.sin(w * k)];
      for (let i = k; i < n; i += len) {
        const j = i + half;
        const a = re[j] * c - im[j] * s;
        const b = re[j] * s + im[j] * c;
        re[j] = re[i] - a;
        im[j] = im[i] - b;
        re[i] += a;
        im[i] += b;
      }
    }
  }
}

// x: what the place hears. Returns what it gives back to the left and to the right ear.
export function echo(x, name) {
  const place = PLACES[name];
  if (!place) throw new Error(`No place "${name}" in montage/rules.js: ${Object.keys(PLACES).join(', ')}`);
  const l = answer(place, 7001);
  const r = answer(place, 7013);
  const N = 1 << 17;
  const block = N - l.length;
  // Both ears in one go: left as the real part, right as the imaginary one.
  const [hr, hi] = [new Float64Array(N), new Float64Array(N)];
  hr.set(l);
  hi.set(r);
  fft(hr, hi);
  const left = new Float32Array(x.length);
  const right = new Float32Array(x.length);
  const loud = db(place.level) / N;
  for (let at = 0; at < x.length; at += block) {
    const piece = x.subarray(at, at + block);
    if (!piece.some((v) => v !== 0)) continue;
    const [re, im] = [new Float64Array(N), new Float64Array(N)];
    re.set(piece);
    fft(re, im);
    for (let i = 0; i < N; i++) {
      const a = re[i] * hr[i] - im[i] * hi[i];
      im[i] = re[i] * hi[i] + im[i] * hr[i];
      re[i] = a;
    }
    fft(re, im, true);
    for (let i = 0; i < N && at + i < x.length; i++) {
      left[at + i] += re[i] * loud;
      right[at + i] += im[i] * loud;
    }
  }
  return [left, right];
}
