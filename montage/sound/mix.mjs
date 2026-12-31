// Build the whole sound track of a film from its cut sheet.
//
// The voice comes first. We know exactly when somebody speaks, so everything else
// steps back a moment before the first word and returns after the last one. No
// compressor has to guess.

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync, unlinkSync } from 'node:fs';
import { ROOT } from '../../tools/serve.mjs';
import { voicePath } from '../../tools/timing.mjs';
import { RATE, db, readSound, seconds, writeSound } from './wave.mjs';
import { LIMITS } from '../rules.js';

const M = LIMITS.sound;
const files = new Map();
const load = (file) => {
  if (!files.has(file)) files.set(file, readSound(file));
  return files.get(file);
};

// name: a sound of our kit, or a path inside the project ("sounds/cc0/door.wav").
export function soundFile(name) {
  const own = path.join(ROOT, 'montage', 'sound', 'files', `${name}.wav`);
  if (existsSync(own)) return own;
  const other = path.join(ROOT, name);
  if (/\.\w+$/.test(name) && existsSync(other)) return other;
  throw new Error(`No sound "${name}". Run: node montage/tools/kit.mjs`);
}

// Average level while sound is present, so that quiet recordings and loud ones meet.
function loudness(x) {
  const n = 2400;
  const blocks = [];
  for (let i = 0; i + n <= x.length; i += n) {
    let e = 0;
    for (let k = 0; k < n; k++) e += x[i + k] ** 2;
    blocks.push(e / n);
  }
  const top = Math.max(...blocks, 1e-9);
  const heard = blocks.filter((e) => e > top * 0.01);
  return 10 * Math.log10(heard.reduce((a, b) => a + b, 0) / Math.max(1, heard.length));
}

// 1 when nobody speaks, falling to `low` around every phrase.
function room(length, talk, low, before, after) {
  const g = new Float32Array(length).fill(1);
  const [a, b] = [seconds(before), seconds(after)];
  for (const [from, to] of talk) {
    const s = seconds(from);
    const e = seconds(to);
    for (let i = Math.max(0, s - a); i < Math.min(length, e + b); i++) {
      const u = i < s ? 1 - (s - i) / a : i > e ? 1 - (i - e) / b : 1;
      const v = 1 + (low - 1) * (u * u * (3 - 2 * u));
      if (v < g[i]) g[i] = v;
    }
  }
  return g;
}

export function mix(sheet, { voices, out }) {
  const length = seconds(sheet.duration);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const lay = (x, at, gain, pan = 0) => {
    const from = seconds(at);
    const l = Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
    const r = Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
    for (let i = Math.max(0, -from); i < x.length && from + i < length; i++) {
      const g = typeof gain === 'function' ? gain(from + i, i) : gain;
      left[from + i] += x[i] * g * l;
      right[from + i] += x[i] * g * r;
    }
  };

  const missing = [];
  const talk = [];
  for (const cue of sheet.cues) {
    const file = voicePath(voices, cue.id);
    talk.push([cue.start, cue.start + cue.dur]);
    if (!existsSync(file)) {
      missing.push(cue.id);
      continue;
    }
    const x = load(file);
    lay(x, cue.start, db(M.voice - loudness(x)));
  }

  const beds = room(length, talk, db(M.bedUnderVoice), 0.35, 0.8);
  const small = room(length, talk, db(M.effectUnderVoice), 0.08, 0.25);
  for (const s of sheet.sounds) {
    const x = load(soundFile(s.name));
    if (s.bed) {
      const from = seconds(s.at);
      const n = seconds(s.until - s.at);
      const fade = seconds(s.fade ?? 0.7);
      const long = new Float32Array(Math.min(n + fade, length - from));
      for (let i = 0; i < long.length; i++) long[i] = x[i % x.length];
      const g = db(M.bed - loudness(x) + (s.gain ?? 0));
      const opening = s.at <= 0.001 ? seconds(0.15) : fade;
      lay(long, s.at, (at, i) => g * beds[at] * Math.min(1, i / opening, (long.length - i) / fade), s.pan);
    } else {
      const g = db(M.effect - loudness(x) + (s.gain ?? 0));
      lay(x, s.at, (at) => g * (s.over ? 1 : small[at]), s.pan);
    }
  }

  const raw = out.replace(/\.wav$/, '.raw.wav');
  // Leave headroom for the 16-bit file; the last step sets the true level.
  let top = 0;
  for (let i = 0; i < length; i++) top = Math.max(top, Math.abs(left[i]), Math.abs(right[i]));
  const k = top > 0.95 ? 0.95 / top : 1;
  for (let i = 0; i < length; i++) {
    left[i] *= k;
    right[i] *= k;
  }
  writeSound(raw, left, right);

  // Two passes: measure, then set the level without squeezing the dynamics.
  const target = `I=${M.lufs}:TP=${M.truePeak}:LRA=11`;
  const first = spawnSync('ffmpeg', ['-hide_banner', '-i', raw, '-af', `loudnorm=${target}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
  const m = JSON.parse(first.stderr.slice(first.stderr.lastIndexOf('{'), first.stderr.lastIndexOf('}') + 1));
  if (m.input_i === '-inf') throw new Error('The sound track is silent');
  const gain = Math.min(M.lufs - Number(m.input_i), 24);
  // A look-ahead limiter catches the few peaks that would pass the ceiling.
  const done = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', raw, '-af', `volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=${db(M.truePeak - 0.3).toFixed(4)}:attack=4:release=60:level=0,aresample=${RATE}`, '-ar', String(RATE), out], { encoding: 'utf8' });
  if (done.status !== 0) throw new Error(`Mix failed: ${done.stderr}`);
  unlinkSync(raw);
  return { missing, ...measure(out) };
}

export function measure(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-map', '0:a', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  const s = r.stderr.slice(r.stderr.lastIndexOf('Summary:'));
  const pick = (re) => Number(s.match(re)?.[1] ?? NaN);
  return { lufs: pick(/I:\s+(-?[\d.]+) LUFS/), range: pick(/LRA:\s+(-?[\d.]+) LU/), truePeak: pick(/Peak:\s+(-?[\d.]+) dBFS/) };
}
