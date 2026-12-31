// Check a film against the rules of our style.
//   node montage/tools/check.mjs demo              the cut sheet: rhythm, joins, words, sound, faces
//   node montage/tools/check.mjs demo --video      also the exported film: flashes, light, loudness
//   node montage/tools/check.mjs demo --video f.mp4   the same for another file
//   node montage/tools/check.mjs demo --saved      use the sheet of the last export, without opening the film
//
// FAIL must be fixed, or the shot needs  why: 'the reason'.  note is worth a look.
// It cannot judge the story, the religious side or the taste. People do that.

import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../../tools/serve.mjs';
import { checkSheet } from '../checks.js';
import { FPS, LIMITS as L } from '../rules.js';
import { measure } from '../sound/mix.mjs';

const at = (t) => `${t.toFixed(1)} s`;
const f2 = (x) => x.toFixed(2);
const newest = (files) => files.filter((f) => existsSync(f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];

// ------------------------------------------------------------------ the film
// Light is measured on a small copy of every frame, the way the flash standard
// counts it: relative luminance, in every cell of the picture.
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));

export async function checkVideo(file, sheet) {
  const out = [];
  const add = (level, rule, text) => out.push({ level, rule, text, shot: null });
  const [W, H] = [54, 96];
  const n = W * H;
  const p = spawn('ffmpeg', ['-v', 'error', '-i', file, '-vf', `scale=${W}:${H}:flags=area,format=rgb24`, '-r', String(FPS), '-f', 'rawvideo', '-'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const mean = [];
  const white = [];
  const pairs = [];
  const turned = []; // the cells that changed back, frame by frame
  let low = null; // the darkest and brightest each cell has been since its last change
  let high = null;
  const dir = new Int8Array(n);
  const when = new Float32Array(n).fill(-1e9);
  let rest = Buffer.alloc(0);
  let k = 0;
  const frame = (b) => {
    const y = new Float32Array(n);
    let sum = 0;
    let pale = 0;
    for (let i = 0; i < n; i++) {
      y[i] = 0.2126 * LINEAR[b[i * 3]] + 0.7152 * LINEAR[b[i * 3 + 1]] + 0.0722 * LINEAR[b[i * 3 + 2]];
      sum += 0.2126 * b[i * 3] + 0.7152 * b[i * 3 + 1] + 0.0722 * b[i * 3 + 2];
      if (y[i] > 0.86) pale++;
    }
    mean.push(sum / n / 255);
    white.push(pale / n);
    if (!low) {
      low = y.slice();
      high = y.slice();
      turned.push(new Uint8Array(n));
      return pairs.push(0);
    }
    let flashing = 0;
    const back = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      low[i] = Math.min(low[i], y[i]);
      high[i] = Math.max(high[i], y[i]);
      const up = y[i] - low[i] >= L.light.step && low[i] < L.light.dark;
      const down = high[i] - y[i] >= L.light.step && y[i] < L.light.dark;
      const turn = up && dir[i] !== 1 ? 1 : down && dir[i] !== -1 ? -1 : 0;
      if (turn) {
        if (dir[i] && k - when[i] <= L.light.apart * FPS) {
          flashing++;
          back[i] = 1;
        }
        dir[i] = turn;
        when[i] = k;
        low[i] = high[i] = y[i];
      } else if (dir[i] === 1 && up) [low[i], when[i]] = [y[i], k]; // still on its way
      else if (dir[i] === -1 && down) [high[i], when[i]] = [y[i], k];
    }
    pairs.push(flashing / n);
    turned.push(back);
  };
  for await (const chunk of p.stdout) {
    rest = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    let i = 0;
    for (; i + n * 3 <= rest.length; i += n * 3) {
      frame(rest.subarray(i, i + n * 3));
      k++;
    }
    rest = rest.subarray(i);
  }
  const frames = mean.length;
  if (!frames) throw new Error(`No picture in ${file}`);

  // A flash is a pair of changes over enough of the picture within a few frames.
  let worst = [0, 0];
  for (let i = 0; i < frames; i++) {
    const area = pairs.slice(Math.max(0, i - 3), i + 1).reduce((a, b) => a + b, 0);
    if (area > worst[0]) worst = [area, i];
  }
  if (worst[0] > L.light.area) add('FAIL', 'flash', `the light goes up and down within a second over ${(worst[0] * 100).toFixed(0)}% of the picture at ${at(worst[1] / FPS)}`);
  else add('ok', 'flash', `none; the most is ${(worst[0] * 100).toFixed(0)}% of the picture at ${at(worst[1] / FPS)}, the limit ${L.light.area * 100}%`);

  // The standard looks through a window of 10 degrees and asks what flashes together. A
  // point flickers when its own light turns back again and again; counted are the points
  // that do so in the same few frames, not those that something passes one by one.
  const side = Math.round(W * L.light.window);
  const turns = new Uint8Array(n); // of every point, within the last second
  const last = new Int32Array(n).fill(-99);
  let most = [0, 0];
  for (let i = 0; i < frames; i++) {
    const old = turned[i - FPS];
    const sum = new Uint32Array((W + 1) * (H + 1)); // sums, so that a window costs four look-ups
    for (let y0 = 0, c = 0; y0 < H; y0++) for (let x0 = 0, line = 0; x0 < W; x0++, c++) {
      turns[c] += turned[i][c] - (old ? old[c] : 0);
      if (turned[i][c]) last[c] = i;
      line += turns[c] >= L.light.repeats && i - last[c] < 4;
      sum[(y0 + 1) * (W + 1) + x0 + 1] = sum[y0 * (W + 1) + x0 + 1] + line;
    }
    for (let y0 = 0; y0 <= H - side; y0 += 2) for (let x0 = 0; x0 <= W - side; x0 += 2) {
      const [t, b] = [y0 * (W + 1) + x0, (y0 + side) * (W + 1) + x0];
      const area = (sum[b + side] - sum[b] - sum[t + side] + sum[t]) / (side * side);
      if (area > most[0]) most = [area, i];
    }
  }
  add(most[0] > 0.25 ? 'FAIL' : 'ok', 'flicker', most[0] ? `at most ${(most[0] * 100).toFixed(0)}% of one part of the picture flickers, at ${at(most[1] / FPS)}, the limit 25%` : 'nothing flickers');

  const cuts = (sheet?.shots ?? []).slice(1).filter((s, i) => !sheet.shots[i].join?.for).map((s) => Math.round(s.start * FPS));
  let ramp = [0, 0];
  for (let i = 6; i < frames; i++) {
    if (cuts.some((c) => c > i - 6 && c <= i)) continue;
    const d = Math.abs(mean[i] - mean[i - 6]);
    if (d > ramp[0]) ramp = [d, i];
  }
  add(ramp[0] > L.light.ramp ? 'FAIL' : 'ok', 'light', `fastest change ${f2(ramp[0])} in a quarter of a second at ${at(ramp[1] / FPS)}, the limit ${L.light.ramp}`);
  const pale = white.reduce((m, v, i) => (v > m[0] ? [v, i] : m), [0, 0]);
  add(pale[0] > L.light.white ? 'FAIL' : 'ok', 'white', `at most ${(pale[0] * 100).toFixed(0)}% of the picture is nearly white, the limit ${L.light.white * 100}%`);
  if (sheet && Math.abs(frames / FPS - sheet.duration) > 0.1) add('FAIL', 'length', `the film has ${f2(frames / FPS)} s, the sheet says ${f2(sheet.duration)} s`);

  const m = measure(file);
  if (Number.isNaN(m.lufs)) add('note', 'loudness', 'this file has no sound');
  else {
    add(Math.abs(m.lufs - L.sound.lufs) > 1 ? 'FAIL' : 'ok', 'loudness', `${m.lufs} LUFS, we aim for ${L.sound.lufs}`);
    add(m.truePeak > L.sound.truePeak + 0.5 ? 'FAIL' : 'ok', 'peak', `${m.truePeak} dB, at most ${L.sound.truePeak}`);
    const gaps = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'silencedetect=noise=-75dB:d=0.2', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.match(/silence_start: [\d.]+/g) ?? [];
    const early = gaps.map((g) => Number(g.split(' ')[1])).filter((t) => t < frames / FPS - 0.5 && !(sheet?.cues ?? []).some((c) => c.recited && t > c.start - 1 && t < c.start + c.dur + 1));
    add(early.length ? 'FAIL' : 'ok', 'silence', early.length ? `complete silence at ${early.map(at).join(', ')}` : 'never completely silent');
  }
  return { findings: out, mean };
}

// ------------------------------------------------------------------ the command
async function main() {
  const args = process.argv.slice(2);
  const name = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--video');
  if (!name) throw new Error('Which film? node montage/tools/check.mjs <folder in episodes> [--video] [--saved]');
  const store = (d) => path.join(ROOT, 'out', 'montage', '.pieces', `${name}${d}`, 'sheet.json');
  const saved = newest(['', '-draft'].map(store));
  let sheet;
  let survey;
  if (args.includes('--saved')) {
    if (!saved) throw new Error(`${name} was never exported, so there is no saved sheet`);
    ({ survey, ...sheet } = JSON.parse(await readFile(saved, 'utf8')));
  } else {
    const { openFilm } = await import('./open.mjs');
    const film = await openFilm(name);
    try {
      ({ sheet } = film);
      survey = await film.survey();
      if (film.errors.length) console.log(`The page reported: ${[...new Set(film.errors)].join(' | ')}`);
    } finally {
      await film.close();
    }
  }
  const findings = checkSheet(sheet, survey);
  if (args.includes('--video')) {
    const given = args[args.indexOf('--video') + 1];
    const base = path.join(ROOT, 'out', 'montage', name);
    const file = given && /\.\w+$/.test(given) ? path.resolve(ROOT, given) : newest([`${base}.mp4`, `${base}-draft.mp4`]);
    if (!file || !existsSync(file)) throw new Error('There is no exported film to check yet');
    console.log(path.relative(ROOT, file));
    findings.push(...(await checkVideo(file, sheet)).findings);
  }
  const order = { FAIL: 0, note: 1, ok: 2 };
  findings.sort((a, b) => order[a.level] - order[b.level]);
  for (const x of findings) console.log(`${x.level.padEnd(5)} ${x.rule.padEnd(12)} ${x.text}`);
  const count = (l) => findings.filter((x) => x.level === l).length;
  console.log(`\n${count('FAIL')} to fix, ${count('note')} to look at, ${count('ok')} fine`);
  process.exitCode = count('FAIL') ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
