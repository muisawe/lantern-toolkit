// Export a film made with the cut sheet.
//
//   node montage/tools/render.mjs demo              out/montage/demo.mp4, picture and sound
//   node montage/tools/render.mjs demo --draft      half size, for checking rhythm
//   node montage/tools/render.mjs demo --shot lamp  one shot with its joins, no sound (or several: lamp,well)
//   node montage/tools/render.mjs demo --fresh      ignore everything kept from last time
//   node montage/tools/render.mjs demo --hands 3    three browsers share the shots: faster, and it takes the whole computer
//   node montage/tools/render.mjs demo --fine 8     gather each picture from 8 drawings instead of 16 (engine3d/picture.js)
//   node montage/tools/render.mjs demo --smear 0.5  what moves fast at home leaves a soft trace: a trial, kept apart from the film
//
// The full size is drawn on the stronger graphics card, kept whole (PNG) on its way to the film, and every picture is
// gathered from 16 drawings: soft edges, soft shadows, true depth. A draft is drawn once. Both cards
// draw the same pictures but for the grain of the paper, so one film is drawn on one card: pieces
// kept from another way of drawing are drawn again.
//
// Each shot is kept as its own piece of video. On the next export a few frames of
// every shot are drawn and compared with last time; a shot that looks the same is
// not rendered again. Use --fresh for the copy that will be published.

import path from 'node:path';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { ROOT } from '../../tools/serve.mjs';
import { noCard, slashes } from '../../tools/system.mjs';
import { card, crew, turn } from '../../tools/turn.mjs';
import { mix } from '../sound/mix.mjs';
import { FPS, openFilm } from './open.mjs';

const args = process.argv.slice(2);
const has = (n) => args.includes(n);
const valueOf = (n) => (has(n) ? args[args.indexOf(n) + 1] : null);
const name = args.find((a, i) => !a.startsWith('--') && !(i && ['--shot', '--out', '--hands', '--fine', '--smear'].includes(args[i - 1])));
if (!name) throw new Error('Which film? node montage/tools/render.mjs <folder in episodes>');
const draft = has('--draft');
const fine = Math.max(1, Number(valueOf('--fine')) || (draft ? 1 : 16));
const type = draft ? 'jpeg' : 'png';
const smear = Number(valueOf('--smear')) || 0;
const way = { scale: draft ? 0.5 : 1, fine, strong: !draft, query: smear ? `&smear=${smear}` : '' };
const only = valueOf('--shot')?.split(',');
const out = path.resolve(ROOT, valueOf('--out') ?? path.join('out', 'montage', `${name}${only ? `-${only.join('-')}` : ''}${smear ? '-smear' : ''}${draft ? '-draft' : ''}.mp4`));
const store = path.join(ROOT, 'out', 'montage', '.pieces', `${name}${smear ? '-smear' : ''}${draft ? '-draft' : ''}`);
await mkdir(store, { recursive: true });

if (way.strong) await card(); // its memory holds one film at full size
await turn(); // builds and exports share this computer: two at a time, whoever started them
const started = Date.now();
const since = () => `${((Date.now() - started) / 1000).toFixed(0)} s`;
const film = await openFilm(name, way);
const { sheet } = film;
const gpu = await film.page.evaluate('window.__film.projector.gpu()');
if (!draft && noCard(gpu)) {
  await film.close();
  throw new Error(`Chrome does not reach the graphics card and would draw with the processor (${gpu}). Look first at: node tools/ready.mjs`);
}
const wanted = sheet.shots.filter((s) => !only || only.includes(s.id));
if (only && wanted.length < only.length) throw new Error(`Not all of these are shots of ${name}: ${only.join(', ')}`);
const films = [film]; // one browser for each hand
const list = path.join(store, 'pieces.json');
const kept = has('--fresh') || !existsSync(list) ? {} : JSON.parse(await readFile(list, 'utf8'));

function encoder(file) {
  const p = spawn('ffmpeg', [
    '-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', draft ? 'mjpeg' : 'png', '-i', 'pipe:0',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
    '-c:v', 'libx264', '-preset', draft ? 'veryfast' : 'medium', '-crf', draft ? '21' : '16', '-r', String(FPS), '-video_track_timescale', '12288',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', file,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  return p;
}

try {
  const hands = Math.min(crew(8), wanted.length, Math.max(1, Number(valueOf('--hands')) || 1));
  while (films.length < hands) films.push(await openFilm(name, way));
  let drawn = 0;
  let noted = Promise.resolve(); // one after the other, or two hands would write into each other
  const piece = (shot) => path.join(store, `${shot.id}.mp4`);
  const make = async (shot, { seek, grab }) => {
    const first = Math.round(shot.start * FPS);
    const next = sheet.shots[sheet.shots.indexOf(shot) + 1];
    const last = Math.round((next ? next.start : sheet.duration) * FPS); // the join is drawn with the shot that follows it
    const file = piece(shot);

    // What is written in the sheet for this shot, and a frame about twice a second, at
    // uneven steps so that a repeating movement cannot fool us.
    // Times count from the shot itself, so a change before it does not touch it.
    const near = (from, to) => from < last / FPS && to > first / FPS;
    const inside = (t) => Math.round((t - shot.start) * 1000);
    const arrives = sheet.shots[sheet.shots.indexOf(shot) - 1]?.join;
    const print = createHash('sha1');
    print.update(JSON.stringify([
      fine, type,
      sheet.captions.filter((c) => near(c.from, c.until)).map((c) => [c.text, inside(c.from), inside(c.until)]),
      sheet.words.filter((w) => near(w.from, w.to)).map((w) => [w.word, inside(w.from), inside(w.to)]),
      arrives?.kind, arrives?.for,
    ]));
    for (let n = first, i = 0; n < last; n += [11, 14, 9, 13][i++ % 4]) {
      await seek(n / FPS);
      print.update(await grab('jpeg', 60));
    }
    const mark = `${last - first}:${print.digest('hex')}`;
    if (kept[shot.id] === mark && existsSync(file)) {
      console.log(`${shot.id.padEnd(14)} unchanged, kept`);
      return;
    }
    const part = path.join(store, `${shot.id}.part.mp4`); // whole or not at all
    const video = encoder(part);
    const closed = once(video, 'close');
    for (let n = first; n < last; n++) {
      await seek(n / FPS);
      if (!video.stdin.write(await grab(type))) await once(video.stdin, 'drain');
    }
    video.stdin.end();
    if ((await closed)[0] !== 0) throw new Error(`ffmpeg failed on shot ${shot.id}`);
    await rename(part, file);
    drawn += last - first;
    kept[shot.id] = mark;
    await (noted = noted.then(() => writeFile(list, JSON.stringify(kept, null, 1))));
    console.log(`${shot.id.padEnd(14)} ${last - first} frames  (${since()})`);
  };
  // Each hand takes the next shot when it is free. Several hands begin with the longest, so that they end together.
  const queue = hands > 1 ? wanted.toSorted((a, b) => b.len - a.len) : [...wanted];
  await Promise.all(films.map(async (hand) => {
    for (let shot = queue.shift(); shot; shot = queue.shift()) await make(shot, hand);
  }));
  const pieces = wanted.map(piece);
  await writeFile(path.join(store, 'sheet.json'), JSON.stringify({ ...sheet, made: Date.now(), survey: await film.survey() }, null, 1));
  const sides = only ? [] : await film.sides();
  const errors = new Set(films.flatMap((f) => f.errors));
  if (errors.size) console.log(`The page reported: ${[...errors].join(' | ')}`);
  await Promise.all(films.map((f) => f.close()));

  const order = path.join(store, 'order.txt');
  await writeFile(order, pieces.map((f) => `file '${slashes(f).replaceAll("'", "'\\''")}'`).join('\n'));
  await mkdir(path.dirname(out), { recursive: true });
  const run = (a) => {
    const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...a], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr);
  };
  if (only) run(['-f', 'concat', '-safe', '0', '-i', order, '-c', 'copy', '-movflags', '+faststart', out]);
  else {
    const sound = path.join(store, 'sound.wav');
    const m = mix({ ...sheet, sounds: sheet.sounds.map((x, i) => (sides[i] ? { ...x, way: sides[i] } : x)) }, { voices: sheet.voices ?? name, out: sound });
    if (m.missing.length) console.log(`No recording yet for: ${m.missing.join(', ')}`);
    run(['-f', 'concat', '-safe', '0', '-i', order, '-i', sound, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', sheet.duration.toFixed(3), '-movflags', '+faststart', out]);
    console.log(`Sound: ${m.lufs} LUFS, true peak ${m.truePeak} dB`);
  }
  console.log(`${path.relative(ROOT, out)}  ${sheet.duration.toFixed(2)} s, ${drawn} frames drawn, ${since()}`);
} finally {
  await Promise.all(films.map((f) => f.close().catch(() => {})));
}
