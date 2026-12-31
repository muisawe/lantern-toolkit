// Look at a film without exporting it.
//   node montage/tools/stills.mjs demo --at 1,4.5,12      these moments
//   node montage/tools/stills.mjs demo --shots            the middle of every shot
//   node montage/tools/stills.mjs demo --joins            both sides of every join, and what happens between
//   node montage/tools/stills.mjs demo --join lamp,sky    one join in detail, named by the shot before it
// The pictures are tiled into out/montage/<film>-<what>.jpg

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { ROOT } from '../../tools/serve.mjs';
import { FPS, openFilm } from './open.mjs';

const args = process.argv.slice(2);
const has = (n) => args.includes(n);
const valueOf = (n) => (has(n) ? args[args.indexOf(n) + 1] : null);
const name = args.find((a, i) => !a.startsWith('--') && !(i && ['--at', '--out', '--width', '--across', '--join'].includes(args[i - 1])));
const width = Number(valueOf('--width') ?? 270);
const started = Date.now();
const film = await openFilm(name, { scale: Math.min(1, Math.max(0.25, width / 1080)), query: has('--guide') ? '&guide=1' : '' });
const dir = await mkdtemp(path.join(os.tmpdir(), 'stills-'));
try {
  const { sheet } = film;
  let times;
  let across = Number(valueOf('--across') ?? 6);
  let what = 'at';
  if (has('--joins')) {
    what = 'joins';
    const rows = sheet.shots.slice(0, -1).map((s) => (s.join.for ? [-1 / FPS, s.join.for * 0.25, s.join.for * 0.5, s.join.for * 0.75, s.join.for] : [-0.6, -1 / FPS, 0, 0.6]).map((d) => s.stop + d));
    across = Math.max(...rows.map((r) => r.length));
    times = rows.flatMap((r) => [...r, ...Array(across - r.length).fill(null)]);
  } else if (has('--join')) {
    what = 'join';
    const steps = [0.08, 0.2, 0.32, 0.44, 0.56, 0.68, 0.8, 0.92];
    across = steps.length;
    times = valueOf('--join').split(',').flatMap((id) => {
      const s = sheet.shots.find((x) => x.id === id);
      if (!s?.join) throw new Error(`No join after "${id}". Shots: ${sheet.shots.map((x) => x.id).join(', ')}`);
      return steps.map((u) => s.stop + (s.join.for ? s.join.for * u : u - 0.5));
    });
  } else if (has('--shots')) {
    what = 'shots';
    times = sheet.shots.map((s) => s.start + (s.stop - s.start) * 0.6);
  } else times = (valueOf('--at') ?? '0').split(',').map(Number);
  const files = [];
  for (const [i, t] of times.entries()) {
    if (t === null) continue;
    await film.seek(Math.round(t * FPS) / FPS);
    const file = path.join(dir, `${String(i).padStart(3, '0')}.jpg`);
    await writeFile(file, await film.grab('jpeg', 92));
    files.push([i, file]);
  }
  const height = Math.round((width * 16) / 9);
  const out = path.resolve(ROOT, valueOf('--out') ?? path.join('out', 'montage', `${name}-${what}.jpg`));
  await mkdir(path.dirname(out), { recursive: true });
  const rowsN = Math.ceil(times.length / across);
  const filter = files.map(([, ], k) => `[${k}:v]scale=${width}:${height}[v${k}]`).join(';') + `;color=0x222222:s=${across * (width + 6)}x${rowsN * (height + 6)}:d=1[bg];` + files.map(([i], k) => `${k ? `[t${k - 1}]` : '[bg]'}[v${k}]overlay=${(i % across) * (width + 6)}:${Math.floor(i / across) * (height + 6)}[t${k}]`).join(';');
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...files.flatMap(([, f]) => ['-i', f]), '-filter_complex', filter, '-map', `[t${files.length - 1}]`, '-frames:v', '1', '-q:v', '3', out], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  if (film.errors.length) console.log(`The page reported: ${[...new Set(film.errors)].join(' | ')}`);
  console.log(`${path.relative(ROOT, out)}  ${files.length} pictures of ${name} (${sheet.duration.toFixed(1)} s), ${((Date.now() - started) / 1000).toFixed(0)} s`);
} finally {
  await film.close();
  await rm(dir, { recursive: true, force: true });
}
