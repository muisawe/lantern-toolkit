// Hear where each sound of a voice line falls and how loud it is, for the mouths.
//   node montage/tools/lips.mjs my-film     writes episodes/my-film/lips.json
// montage/tools/words.mjs does it too, after every new recording.
//
// We know which sounds must come, and in which order (montage/speech.js). The recording tells when:
// an s hisses, an open vowel is loud and full, lips that close make a dip. The tool looks for the
// one way to lay the sounds on the recording that fits best. Nothing to install, no download.
//
//   { "l01": { "till": 2.407, "sounds": [[0.03, "S", 1, 0.4], ...] } }
//   from when (seconds in the line), the mouth, how much it is missed when left out, and how loud
//   it is: 1 is this speaker's usual full voice, 0 is silence. A null mouth is a pause.

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../../tools/serve.mjs';
import { voicePath } from '../../tools/timing.mjs';
import { parts } from '../speech.js';

const RATE = 16000;
const STEP = 160; // ten milliseconds
const SIZE = 512;
const round = (x, k = 1000) => Math.round(x * k) / k;
const clamp = (x) => Math.min(1, Math.max(0, x));

const window = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
function power(re) {
  const im = new Float64Array(SIZE);
  for (let i = 1, j = 0; i < SIZE; i++) {
    let bit = SIZE >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= SIZE; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let k = 0; k < len / 2; k++) {
      const [c, s] = [Math.cos(a * k), Math.sin(a * k)];
      for (let i = k; i < SIZE; i += len) {
        const j = i + len / 2;
        const [x, y] = [re[j] * c - im[j] * s, re[j] * s + im[j] * c];
        re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y;
      }
    }
  }
  return re.map((x, i) => x * x + im[i] * im[i]);
}

// What the ear needs of a recording, a hundred times a second.
export function hear(file) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'], { maxBuffer: 1 << 28 });
  if (r.status) throw new Error(String(r.stderr));
  const pcm = new Int16Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + (r.stdout.length & ~1)));
  const n = Math.ceil(pcm.length / STEP);
  const out = { loud: [], hiss: [], open: [], front: [] };
  const band = (p, a, b) => { let s = 1e-9; for (let i = Math.round((a * SIZE) / RATE); i < (b * SIZE) / RATE; i++) s += p[i]; return s; };
  const db = (x) => 10 * Math.log10(x);
  for (let k = 0; k < n; k++) {
    const p = power(Float64Array.from({ length: SIZE }, (_, i) => ((pcm[k * STEP + i - SIZE / 2 + STEP / 2] ?? 0) / 32768) * window[i]));
    out.loud.push(db(band(p, 80, 8000)));
    out.hiss.push(db(band(p, 3500, 8000) / band(p, 80, 3500)));
    out.open.push(db(band(p, 600, 1400) / band(p, 100, 500)));
    out.front.push(db(band(p, 1700, 3300) / band(p, 600, 1400)));
  }
  return out;
}

const at = (list, k) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * k))];

// Each kind of sound: how loud, hissing, open and bright it should be, how much each of the
// four counts, and how long it usually is, in hundredths of a second.
const KIND = {
  wide: [[0.95, 0.15, 0.85, 0.35], [2, 1.5, 1.2, 0.4], 11],
  bright: [[0.9, 0.25, 0.4, 0.75], [2, 1.2, 0.6, 1], 9],
  thin: [[0.82, 0.3, 0.12, 0.85], [1.6, 1, 0.8, 1], 8],
  round: [[0.92, 0.1, 0.6, 0.12], [2, 1.5, 0.6, 1.2], 11],
  small: [[0.82, 0.12, 0.3, 0.25], [1.6, 1.2, 0.5, 0.8], 8],
  hiss: [[0.55, 0.95, 0.5, 0.6], [0.6, 4, 0, 0], 10],
  breath: [[0.45, 0.6, 0.4, 0.5], [1, 1.2, 0, 0], 6],
  stop: [[0.3, 0.5, 0.4, 0.5], [2, 0.3, 0, 0], 6],
  lips: [[0.3, 0.25, 0.2, 0.3], [2.2, 0.6, 0.3, 0], 7],
  hum: [[0.68, 0.1, 0.08, 0.4], [1.2, 1, 1, 0], 6],
  glide: [[0.76, 0.12, 0.35, 0.35], [1.2, 1, 0.3, 0.2], 6],
};
const OF = {
  a: 'wide', A: 'wide', I: 'wide', W: 'wide', 8: 'bright', e: 'bright', i: 'thin', y: 'thin', o: 'round', O: 'round', u: 'small', U: 'small', r: 'glide', l: 'glide', w: 'glide',
  s: 'hiss', z: 'hiss', S: 'hiss', C: 'hiss', J: 'hiss', Z: 'hiss', f: 'breath', T: 'breath', h: 'breath', v: 'lips', D: 'hum', t: 'stop', k: 'stop', q: 'stop', x: 'hiss', d: 'stop', g: 'stop', p: 'lips', b: 'lips', m: 'hum', n: 'hum',
};
const LONGEST = 45;
const EDGE = 0.07; // a pause between two words this long, in seconds, splits what is laid at once

// words: this line in words.json. Returns [{ sign, mouth, weight, from, to }] in seconds.
export function lay(words, heard) {
  const n = heard.loud.length;
  const top = at(heard.loud, 0.95);
  const voiced = heard.loud.map((v) => v > top - 18);
  const among = (list) => { const l = list.filter((_, i) => voiced[i]); const [a, b] = [at(l, 0.08), at(l, 0.92)]; return list.map((v) => clamp((v - a) / (b - a || 1))); };
  const x = [heard.loud.map((v) => clamp((v - top + 36) / 36)), heard.hiss.map((v) => clamp((v + 24) / 24)), among(heard.open), among(heard.front)];
  const sums = Object.fromEntries(Object.entries(KIND).map(([kind, [aim, weigh]]) => {
    const s = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) s[i + 1] = s[i] + aim.reduce((c, a, k) => c + weigh[k] * (x[k][i] - a) ** 2, 0);
    return [kind, s];
  }));
  const quiet = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) quiet[i + 1] = quiet[i] + 3 * x[0][i] ** 2;

  const out = [];
  for (let i = 0; i < words.length;) {
    let j = i;
    while (words[j + 1] && words[j + 1].from - words[j].to < EDGE) j++;
    const start = Math.max(0, Math.round(words[i].from * 100));
    const end = Math.min(n, Math.round(words[j].to * 100));
    const list = [];
    for (let w = i; w <= j; w++) {
      if (w > i) list.push({ pause: true });
      parts(words[w].word).forEach((p, k) => list.push({ ...p, word: w, near: k === 0 && w > i ? words[w].from * 100 - start : undefined, last: w === j }));
    }
    const T = end - start;
    const best = [new Float64Array(T + 1).fill(Infinity)];
    const took = [null];
    best[0][0] = 0;
    list.forEach((p, k) => {
      const now = new Float64Array(T + 1).fill(Infinity);
      const how = new Uint8Array(T + 1);
      const before = best[k];
      const kind = KIND[OF[p.sign]];
      const sum = p.pause ? quiet : sums[OF[p.sign]];
      const usual = p.pause ? 0 : kind[2] * (p.weight >= 3 && !p.lip ? 1.25 : p.schwa ? 0.6 : 1) * (p.last && p.vowel ? 1.25 : 1) * (p.half ? 0.6 : 1);
      for (let t = 0; t <= T; t++) {
        for (let d = p.pause ? 0 : 2; d <= Math.min(t, LONGEST); d++) {
          const from = before[t - d];
          if (from === Infinity) continue;
          let c = from + sum[start + t] - sum[start + t - d];
          if (p.pause) c += d ? 0.8 : 0;
          else c += 0.55 * Math.log(d / usual) ** 2;
          if (p.near !== undefined) c += 1.2 * ((t - d - p.near) / 22) ** 2;
          if (c < now[t]) { now[t] = c; how[t] = d; }
        }
      }
      best.push(now);
      took.push(how);
    });
    const found = [];
    if (best.at(-1)[T] === Infinity) { // more sounds than time: spread them evenly
      const real = list.filter((p) => !p.pause);
      real.forEach((p, k) => found.push({ ...p, from: start + (T * k) / real.length, to: start + (T * (k + 1)) / real.length }));
    } else {
      for (let k = list.length, t = T; k > 0; k--) {
        const d = took[k][t];
        if (d) found.unshift({ ...list[k - 1], from: start + t - d, to: start + t });
        t -= d;
      }
    }
    out.push(...found.map((p) => ({ ...p, from: p.from / 100, to: p.to / 100 })));
    i = j + 1;
  }
  return out;
}

export async function writeLips(film) {
  const dir = path.join(ROOT, 'episodes', film);
  const lines = JSON.parse(await readFile(path.join(dir, 'lines.json'), 'utf8'));
  const words = JSON.parse(await readFile(path.join(dir, 'words.json'), 'utf8'));
  const all = lines.filter((l) => words[l.id] && existsSync(voicePath(l.audio ?? film, l.id))).map((line) => ({ line, heard: hear(voicePath(line.audio ?? film, line.id)) }));
  // A speaker's usual full voice, over the whole film: so that a call opens the mouth and a whisper hardly.
  const full = {};
  for (const who of new Set(all.map((l) => l.line.speaker))) full[who] = at(all.filter((l) => l.line.speaker === who).flatMap((l) => l.heard.loud), 0.88);
  const rows = [];
  const placed = {};
  for (const { line, heard } of all) {
    const sounds = lay(words[line.id], heard);
    placed[line.id] = { heard, sounds };
    const list = [];
    sounds.forEach((p, i) => {
      const part = heard.loud.slice(Math.round(p.from * 100), Math.max(Math.round(p.from * 100) + 1, Math.round(p.to * 100)));
      const loud = Math.max(0, 1 + (Math.max(...part) - full[line.speaker]) / 30); // thirty decibels under it is silence
      list.push([round(p.from), p.pause ? null : p.mouth, p.pause ? 0 : p.weight, p.pause ? 0 : round(loud, 100)]);
      if (!p.pause && (sounds[i + 1]?.from ?? Infinity) - p.to > 0.005) list.push([round(p.to), null, 0, 0]);
    });
    rows.push(`${JSON.stringify(line.id)}: ${JSON.stringify({ till: words[line.id].at(-1).to, sounds: list })}`);
  }
  await writeFile(path.join(dir, 'lips.json'), `{\n${rows.join(',\n')}\n}\n`);
  return placed;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const film = process.argv[2];
  if (!film) { console.log('Which film? node montage/tools/lips.mjs my-film'); process.exit(1); }
  const placed = await writeLips(film);
  console.log(`${Object.keys(placed).length} lines, ${Object.values(placed).reduce((n, p) => n + p.sounds.filter((s) => !s.pause).length, 0)} sounds: episodes/${film}/lips.json`);
}
