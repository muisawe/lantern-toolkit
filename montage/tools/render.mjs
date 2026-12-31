// Export a film made with the cut sheet.
//
//   node montage/tools/render.mjs demo              out/montage/demo.mp4, picture and sound
//   node montage/tools/render.mjs demo --draft      half size, for checking rhythm
//   node montage/tools/render.mjs demo --shot lamp  one shot with its joins, no sound
//   node montage/tools/render.mjs demo --fresh      ignore everything kept from last time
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
import { turn } from '../../tools/turn.mjs';
import { mix } from '../sound/mix.mjs';
import { FPS, openFilm } from './open.mjs';

const args = process.argv.slice(2);
const has = (n) => args.includes(n);
const valueOf = (n) => (has(n) ? args[args.indexOf(n) + 1] : null);
const name = args.find((a, i) => !a.startsWith('--') && !(i && ['--shot', '--out'].includes(args[i - 1])));
if (!name) throw new Error('Which film? node montage/tools/render.mjs <folder in episodes>');
const draft = has('--draft');
const only = valueOf('--shot');
const out = path.resolve(ROOT, valueOf('--out') ?? path.join('out', 'montage', `${name}${only ? `-${only}` : ''}${draft ? '-draft' : ''}.mp4`));
const store = path.join(ROOT, 'out', 'montage', '.pieces', `${name}${draft ? '-draft' : ''}`);
await mkdir(store, { recursive: true });

await turn(); // builds and exports share this computer: two at a time, whoever started them
const started = Date.now();
const since = () => `${((Date.now() - started) / 1000).toFixed(0)} s`;
const film = await openFilm(name, { scale: draft ? 0.5 : 1 });
const { sheet, seek, grab } = film;
const list = path.join(store, 'pieces.json');
const kept = has('--fresh') || !existsSync(list) ? {} : JSON.parse(await readFile(list, 'utf8'));

function encoder(file) {
  const p = spawn('ffmpeg', [
    '-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', 'pipe:0',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
    '-c:v', 'libx264', '-preset', draft ? 'veryfast' : 'medium', '-crf', draft ? '21' : '16', '-r', String(FPS), '-video_track_timescale', '12288',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', file,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  return p;
}

try {
  const pieces = [];
  let drawn = 0;
  for (const shot of sheet.shots) {
    if (only && shot.id !== only) continue;
    const first = Math.round(shot.start * FPS);
    const next = sheet.shots[sheet.shots.indexOf(shot) + 1];
    const last = Math.round((next ? next.start : sheet.duration) * FPS); // the join is drawn with the shot that follows it
    const file = path.join(store, `${shot.id}.mp4`);

    // What is written in the sheet for this shot, and a frame about twice a second, at
    // uneven steps so that a repeating movement cannot fool us.
    // Times count from the shot itself, so a change before it does not touch it.
    const near = (from, to) => from < last / FPS && to > first / FPS;
    const inside = (t) => Math.round((t - shot.start) * 1000);
    const arrives = sheet.shots[sheet.shots.indexOf(shot) - 1]?.join;
    const print = createHash('sha1');
    print.update(JSON.stringify([
      sheet.captions.filter((c) => near(c.from, c.until)).map((c) => [c.text, inside(c.from), inside(c.until)]),
      sheet.words.filter((w) => near(w.from, w.to)).map((w) => [w.word, inside(w.from), inside(w.to)]),
      arrives?.kind, arrives?.for,
    ]));
    for (let n = first, i = 0; n < last; n += [11, 14, 9, 13][i++ % 4]) {
      await seek(n / FPS);
      print.update(await grab('jpeg', 60));
    }
    const mark = `${last - first}:${print.digest('hex')}`;
    pieces.push(file);
    if (kept[shot.id] === mark && existsSync(file)) {
      console.log(`${shot.id.padEnd(14)} unchanged, kept`);
      continue;
    }
    const part = path.join(store, `${shot.id}.part.mp4`); // whole or not at all
    const video = encoder(part);
    const closed = once(video, 'close');
    for (let n = first; n < last; n++) {
      await seek(n / FPS);
      if (!video.stdin.write(await grab())) await once(video.stdin, 'drain');
    }
    video.stdin.end();
    if ((await closed)[0] !== 0) throw new Error(`ffmpeg failed on shot ${shot.id}`);
    await rename(part, file);
    drawn += last - first;
    kept[shot.id] = mark;
    await writeFile(list, JSON.stringify(kept, null, 1));
    console.log(`${shot.id.padEnd(14)} ${last - first} frames  (${since()})`);
  }
  await writeFile(path.join(store, 'sheet.json'), JSON.stringify({ ...sheet, made: Date.now(), survey: await film.survey() }, null, 1));
  if (film.errors.length) console.log(`The page reported: ${[...new Set(film.errors)].join(' | ')}`);
  await film.close();

  const order = path.join(store, 'order.txt');
  await writeFile(order, pieces.map((f) => `file '${f.replaceAll("'", "'\\''")}'`).join('\n'));
  await mkdir(path.dirname(out), { recursive: true });
  const run = (a) => {
    const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...a], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr);
  };
  if (only) run(['-f', 'concat', '-safe', '0', '-i', order, '-c', 'copy', '-movflags', '+faststart', out]);
  else {
    const sound = path.join(store, 'sound.wav');
    const m = mix(sheet, { voices: sheet.voices ?? name, out: sound });
    if (m.missing.length) console.log(`No recording yet for: ${m.missing.join(', ')}`);
    run(['-f', 'concat', '-safe', '0', '-i', order, '-i', sound, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', sheet.duration.toFixed(3), '-movflags', '+faststart', out]);
    console.log(`Sound: ${m.lufs} LUFS, true peak ${m.truePeak} dB`);
  }
  console.log(`${path.relative(ROOT, out)}  ${sheet.duration.toFixed(2)} s, ${drawn} frames drawn, ${since()}`);
} finally {
  await film.close().catch(() => {});
}
