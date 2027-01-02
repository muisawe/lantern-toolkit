// Build the whole sound track of a film from its cut sheet.
//
// The voice comes first. We know exactly when somebody speaks, so everything else
// steps back a moment before the first word and returns after the last one. No
// compressor has to guess.
//
// Every spoken line is cleaned a little (clean.mjs), what sounds at home or in a well is answered by
// that place (room.mjs), and an effect is heard from the side where its thing is seen (`way`, from
// film.sides()). Voices always come from the middle, and the story is told without an echo.
//
// What is left alone:
//   - words recited in Arabic: the recording as it is, and silence round it
//   - a line that names Allah, the Qur'an, a prophet or an angel: no echo, and whatever sounds
//     beside it stays in the middle and dry
//   - story shots with `sacred`: the same

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync, unlinkSync } from 'node:fs';
import { ROOT } from '../../tools/serve.mjs';
import { voicePath } from '../../tools/timing.mjs';
import { RATE, db, readSound, seconds, writeSound } from './wave.mjs';
import { BETWEEN, LIMITS, NAMED, PLAIN } from '../rules.js';
import { clean } from './clean.mjs';
import { echo } from './room.mjs';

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

export const soundLength = (name) => load(soundFile(name)).length / RATE;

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

// plain: no cleaning, no echo and no sides, to hear what they do.
export function mix(sheet, { voices, out, plain = false }) {
  const length = seconds(sheet.duration);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  // pan: -1 to 1, or a way: [[seconds from the start of the sound, pan], ...]
  // send: what the place hears of it
  const lay = (x, at, gain, pan = 0, send = null, louder = 1) => {
    const from = seconds(at);
    const way = typeof pan === 'number' ? [[0, pan]] : pan;
    let k = 0;
    let [l, r] = [0, 0];
    for (let i = Math.max(0, -from), first = true; i < x.length && from + i < length; i++) {
      if (first || (way.length > 1 && i % 32 === 0)) {
        first = false;
        const t = i / RATE;
        while (k < way.length - 1 && t > way[k + 1][0]) k++;
        const [[t0, a], [t1, b]] = [way[k], way[Math.min(k + 1, way.length - 1)]];
        const p = t1 > t0 ? a + (b - a) * Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : a;
        l = Math.cos(((p + 1) * Math.PI) / 4) * Math.SQRT2;
        r = Math.sin(((p + 1) * Math.PI) / 4) * Math.SQRT2;
      }
      const g = typeof gain === 'function' ? gain(from + i, i) : gain;
      left[from + i] += x[i] * g * l;
      right[from + i] += x[i] * g * r;
      if (send) send[from + i] += x[i] * g * louder;
    }
  };

  const shots = new Map(sheet.shots.map((s) => [s.id, s]));
  const words = new Map((sheet.lines ?? []).map((l) => [l.id, l.text]));
  const said = (cue) => cue.recited || NAMED.test(words.get(cue.id) ?? '') || PLAIN.test(words.get(cue.id) ?? '');
  const holy = sheet.cues.filter(said).map((c) => [c.start, c.start + c.dur]);
  const alone = (x) => {
    const s = shots.get(x.shot);
    const ends = x.at + soundLength(x.name); // one that began before such a line may still be heard in it
    return (s?.sacred && s.world !== 'home') || holy.some(([a, b]) => ends > a && x.at < b);
  };
  const places = new Map(); // what each place hears
  const hears = (name) => {
    if (!name) return null;
    if (!places.has(name)) places.set(name, new Float32Array(length));
    return places.get(name);
  };
  const told = { cleaned: 0, sides: 0, answered: 0, alone: [] }; // alone: the effects that were left in the middle and dry

  const missing = [];
  const talk = [];
  for (const cue of sheet.cues) {
    const file = voicePath(voices, cue.id);
    talk.push([cue.start, cue.start + cue.dur]);
    if (!existsSync(file)) {
      missing.push(cue.id);
      continue;
    }
    if (cue.recited && !plain) continue; // last of all, below
    const x = plain ? load(file) : clean(load(file));
    const shot = shots.get(cue.shot);
    const here = !plain && shot?.world === 'home' && !said(cue) ? hears(shot.echo) : null;
    lay(x, cue.start, db(M.voice - loudness(x)), 0, here, db(M.echoOfVoice));
    if (!plain) told.cleaned++;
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
      const still = plain || alone(s);
      const here = still || BETWEEN.includes(s.name) ? null : hears(shots.get(s.shot)?.echo);
      const pan = plain ? s.pan : still ? 0 : s.pan ?? s.way?.map(([t, p]) => [t, p * M.side]);
      lay(x, s.at, (at) => g * (s.over ? 1 : small[at]), pan, here);
      if (!plain && still) told.alone.push(s);
      if (here) told.answered++;
      if (!plain && typeof pan === 'object') told.sides++;
    }
  }

  // The places answer. An echo does not follow us out of its place, and is not there beside holy words.
  for (const [name, heard] of places) {
    const [l, r] = echo(heard, name);
    const open = new Float32Array(length);
    const leaves = seconds(0.3);
    for (const s of sheet.shots) {
      if (s.echo !== name) continue;
      const [a, b] = [seconds(s.start), seconds(s.stop)];
      for (let i = a; i < Math.min(length, b + leaves); i++) open[i] = Math.max(open[i], i < b ? 1 : 1 - (i - b) / leaves);
    }
    const quiet = room(length, holy, 0, 0.2, 0.2);
    for (let i = 0; i < length; i++) {
      left[i] += l[i] * open[i] * quiet[i];
      right[i] += r[i] * open[i] * quiet[i];
    }
  }

  // Nothing at all sounds with words recited in Arabic, not even the end of a sound before them.
  const recited = plain ? [] : sheet.cues.filter((c) => c.recited);
  if (recited.length) {
    const hush = room(length, recited.map((c) => [c.start, c.start + c.dur]), 0, 0.25, 0.25);
    for (let i = 0; i < length; i++) {
      left[i] *= hush[i];
      right[i] *= hush[i];
    }
    for (const cue of recited) {
      const file = voicePath(voices, cue.id);
      if (!existsSync(file)) continue; // already told above
      const x = load(file);
      lay(x, cue.start, db(M.voice - loudness(x)));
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
  return { missing, ...told, ...measure(out) };
}

export function measure(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-map', '0:a', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  const s = r.stderr.slice(r.stderr.lastIndexOf('Summary:'));
  const pick = (re) => Number(s.match(re)?.[1] ?? NaN);
  return { lufs: pick(/I:\s+(-?[\d.]+) LUFS/), range: pick(/LRA:\s+(-?[\d.]+) LU/), truePeak: pick(/Peak:\s+(-?[\d.]+) dBFS/) };
}
