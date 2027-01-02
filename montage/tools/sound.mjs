// Only the sound of a film: no picture is drawn, so it is ready in a minute and can be judged by ear.
//
//   node montage/tools/sound.mjs my-film            out/montage/<film>-sound.wav, and what was done to every sound
//   node montage/tools/sound.mjs my-film --plain    the same without cleaning, echo and sides: -sound-plain.wav
//   node montage/tools/sound.mjs my-film --both     the two of them, to compare
//   node montage/tools/sound.mjs my-film --on out/montage/my-film-draft.mp4    and laid under a film that is drawn already
//
// Listen with headphones once, for the sides, and once on a phone: most children will hear it there.

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { ROOT } from '../../tools/serve.mjs';
import { mix } from '../sound/mix.mjs';
import { openFilm } from './open.mjs';

const args = process.argv.slice(2);
const has = (n) => args.includes(n);
const film = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--on');
if (!film) throw new Error('Which film? node montage/tools/sound.mjs <folder in episodes>');
const on = has('--on') ? path.resolve(ROOT, args[args.indexOf('--on') + 1]) : null;
const dir = path.join(ROOT, 'out', 'montage');
await mkdir(dir, { recursive: true });

const page = await openFilm(film, { scale: 0.25 });
let sheet;
try {
  const sides = await page.sides();
  sheet = { ...page.sheet, sounds: page.sheet.sounds.map((x, i) => (sides[i] ? { ...x, way: sides[i] } : x)) };
} finally {
  await page.close();
}
await writeFile(path.join(dir, `${film}-sound.json`), JSON.stringify(sheet, null, 1));

const short = (n) => path.basename(n, '.wav');
const where = (p) => (Math.abs(p) < 0.08 ? 'middle' : `${Math.round(Math.abs(p) * 100)}% ${p < 0 ? 'left' : 'right'}`);
for (const plain of has('--both') ? [true, false] : [has('--plain')]) {
  const out = path.join(dir, `${film}-sound${plain ? '-plain' : ''}.wav`);
  const m = mix(sheet, { voices: sheet.voices ?? film, out, plain });
  if (m.missing.length) console.log(`No recording yet for: ${m.missing.join(', ')}`);
  if (!plain) {
    for (const x of sheet.sounds.filter((s) => !s.bed).sort((a, b) => a.at - b.at)) {
      const [a, b] = [x.way?.[0][1], x.way?.at(-1)[1]];
      const side = m.alone.includes(x) ? 'middle and dry: holy words, or a sacred shot' : !x.way ? 'middle, no thing given' : Math.abs(a - b) < 0.15 ? where(a) : `${where(a)} to ${where(b)}`;
      console.log(`${x.at.toFixed(2).padStart(6)}  ${short(x.name).padEnd(16)} ${x.shot.padEnd(16)} ${side}`);
    }
  }
  if (!plain) console.log(`${m.cleaned} lines cleaned, ${m.sides} effects with a side, ${m.answered} answered by their place`);
  console.log(`${path.relative(ROOT, out)}  ${m.lufs} LUFS, true peak ${m.truePeak} dB, range ${m.range} LU`);
  if (on && !plain) {
    const file = on.replace(/\.mp4$/, '-sound.mp4');
    const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', on, '-i', out, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', file], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr);
    console.log(path.relative(ROOT, file));
  }
}
