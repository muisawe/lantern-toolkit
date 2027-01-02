// A light cleaning of a spoken line: what the microphone added goes, what the person said stays.
//
// The voice keeps its tone: nothing is made deeper, brighter, louder or more even. Four small
// things, each only as far as the recording needs it:
//   ends    a recording that starts or stops in the middle of a wave ticks; it gets a very short fade
//   rumble  steps and traffic under the lowest note of a voice
//   s       a sharp s stings in small loudspeakers: only that moment, and only its upper part, steps back
//   hiss    the noise of a room between the words, when there is any to hear
//
// Words that are recited in Arabic are never cleaned (montage/sound/mix.mjs leaves them as they are).

import { LIMITS } from '../rules.js';
import { RATE, db, filter, seconds } from './wave.mjs';

const C = LIMITS.sound.clean;
const STEP = 120; // 2.5 ms
const DEEP = 1e-12;
const dB = (e) => 10 * Math.log10(e + DEEP);

const energies = (x) => {
  const out = new Float32Array(Math.ceil(x.length / STEP));
  for (let i = 0; i < x.length; i++) out[(i / STEP) | 0] += (x[i] * x[i]) / STEP;
  return out;
};
// The level of speech: the mean of everything that is not a pause.
const speech = (e) => {
  const top = e.reduce((a, b) => Math.max(a, b), 0);
  const heard = e.filter((v) => v > top * 0.01);
  return dB(heard.reduce((a, b) => a + b, 0) / Math.max(1, heard.length));
};
// Gains in dB for every step, made smooth: they come quickly and a moment early, and go slowly.
const smooth = (g, down, up) => {
  const [a, b] = [1 - Math.exp(-STEP / RATE / down), 1 - Math.exp(-STEP / RATE / up)];
  const ahead = Math.round((down * RATE) / STEP);
  let v = g[0];
  return g.map((_, i) => {
    const want = Math.min(g[i], g[Math.min(g.length - 1, i + ahead)]);
    v += (want - v) * (want < v ? a : b);
    return v;
  });
};
const between = (g, i) => {
  const u = i / STEP - 0.5;
  const k = Math.max(0, Math.floor(u));
  const n = Math.min(g.length - 1, k + 1);
  return g[Math.min(k, g.length - 1)] + (g[n] - g[Math.min(k, g.length - 1)]) * Math.min(1, Math.max(0, u - k));
};

// Returns the cleaned line; `done`, if given, is told what was needed.
export function clean(x, done = {}) {
  const ends = Float32Array.from(x);
  const [a, b] = [seconds(C.fadeIn), seconds(C.fadeOut)];
  done.tick = Math.max(Math.abs(x[0] ?? 0), Math.abs(x.at(-1) ?? 0));
  for (let i = 0; i < a && i < ends.length; i++) ends[i] *= i / a;
  for (let i = 0; i < b && i < ends.length; i++) ends[ends.length - 1 - i] *= i / b;

  const out = filter(ends, 'high', C.rumble);
  const level = speech(energies(out));

  // The upper part of the voice alone, and how far it stands out at every moment.
  const upper = filter(out, 'high', C.sFrom);
  const sharp = energies(upper).map((e) => -Math.min(C.sMost, Math.max(0, (dB(e) - level - C.sAbove) / 2)));
  done.s = -Math.min(0, ...sharp);
  if (done.s > 0) {
    const g = smooth(sharp, 0.002, 0.03);
    for (let i = 0; i < out.length; i++) out[i] -= upper[i] * (1 - db(between(g, i)));
  }

  // The quietest twentieth of a second. When it is as loud as speech the line has no pause, and
  // when it is far below it there is nothing to hear: in both cases it is left alone.
  const e = energies(out);
  const wide = Math.round((0.05 * RATE) / STEP);
  let floor = Infinity;
  for (let i = 0, sum = 0; i < e.length; i++) {
    sum += e[i] - (i >= wide ? e[i - wide] : 0);
    if (i >= wide - 1) floor = Math.min(floor, sum / wide);
  }
  floor = dB(Math.max(0, floor));
  done.floor = floor - level;
  done.hiss = 0;
  if (done.floor < C.hissBelow && done.floor > C.hissAbove) {
    // How loud it is around a moment decides, so that the end of a word is not bitten off.
    const near = e.map((_, i) => {
      let sum = 0;
      for (let k = Math.max(0, i - 6); k <= Math.min(e.length - 1, i + 6); k++) sum += e[k];
      return dB(sum / 13);
    });
    const g = smooth(near.map((v) => -Math.min(C.hissMost, Math.max(0, floor + 10 - v) * 1.5)), 0.06, 0.012);
    done.hiss = C.hissMost;
    for (let i = 0; i < out.length; i++) out[i] *= db(between(g, i));
  }
  return out;
}
