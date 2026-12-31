// Take a piece of a sound from the library (assets/, all CC0) into one film, and note where it
// comes from.
//   node tools/cut_sound.mjs my-film my-sound --from 0.2 --for 3.4 --as my-sound
//        [--fade 0.25]   seconds it takes to fade away at the end (0.03 at the start)
//        [--low 160]     cut everything below this pitch: the hum of a street or a room
// In the cut sheet:  s.sound('episodes/my-film/sounds/my-sound.wav', 1.2, { gain: -3 })
// The mix brings every effect to the same loudness first, so `gain` compares fairly.

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ROOT } from './serve.mjs';

const [film, id, ...rest] = process.argv.slice(2);
const option = (n, otherwise) => (rest.includes(n) ? rest[rest.indexOf(n) + 1] : otherwise);
if (!film || !id || !existsSync(path.join(ROOT, 'episodes', film))) {
  console.log('Say which film and which sound: node tools/cut_sound.mjs my-film my-sound --from 0.2 --for 3.4');
  process.exit(1);
}
const { sounds } = JSON.parse(readFileSync(path.join(ROOT, 'assets', 'catalog.json'), 'utf8'));
const one = sounds.find((s) => s.id === id);
if (!one) {
  const near = sounds.filter((s) => id.split('-').some((w) => w.length > 2 && s.id.includes(w))).map((s) => s.id);
  console.log(`The library has no sound "${id}".${near.length ? ` Near it: ${near.join(', ')}` : ' See reference/index.html.'}`);
  process.exit(1);
}
if (!/^CC0/.test(one.licence)) {
  console.log(`"${id}" is under ${one.licence}, not CC0. It cannot be used.`);
  process.exit(1);
}
const from = Number(option('--from', 0));
const long = Math.min(Number(option('--for', one.sec)), one.sec - from);
const fade = Math.min(Number(option('--fade', 0.25)), long / 2);
const low = Number(option('--low', 0));
const name = option('--as', id);
const dir = path.join(ROOT, 'episodes', film, 'sounds');
const out = path.join(dir, `${name}.wav`);
mkdirSync(dir, { recursive: true });
const filters = [...(low ? [`highpass=f=${low}`, `highpass=f=${low}`] : []), 'afade=t=in:d=0.03', `afade=t=out:st=${(long - fade).toFixed(3)}:d=${fade}`];
const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(from), '-t', String(long), '-i', path.join(ROOT, one.file), '-af', filters.join(','), '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', out], { encoding: 'utf8' });
if (r.status) throw new Error(r.stderr);
const list = path.join(dir, 'sources.json');
const notes = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : {};
notes[`${name}.wav`] = { library: one.file, from, for: Number(long.toFixed(3)), low, title: one.title, by: one.by, page: one.page, licence: one.licence };
writeFileSync(list, `${JSON.stringify(notes, null, 1)}\n`);
console.log(`episodes/${film}/sounds/${name}.wav  ${long.toFixed(2)} s from "${one.title}" by ${one.by}, ${one.licence}${one.concern ? `\nThe library asks you to listen first: ${one.concern}` : ''}`);
