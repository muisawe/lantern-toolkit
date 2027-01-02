// Did a change in the engine change a film that was finished? Keep pictures of it before the
// change, and compare with them afterwards.
//   node tools/gold.mjs my-film --save before        keep three pictures of every shot
//   node tools/gold.mjs my-film --with before        draw them again and compare
//   node tools/gold.mjs my-film --video film.mp4     compare with an exported film instead
//   node tools/gold.mjs my-film --speed              how long a picture takes, and what takes it
//        [--only wise,coming]   these shots; they may be named with any of the above
//
// 42 dB and more is the same to the eye. An exported film was squeezed, so there 33 is the limit.
// A picture that differs is not a fault: it says where to look. The worst of them is put
// beside the old one, with the difference eight times stronger, in out/gold/<film>/differs.jpg

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { openFilm } from '../montage/tools/open.mjs';
import { ROOT } from './serve.mjs';

const FPS = 24;
const SAME = { pictures: 42, video: 33 };
const args = process.argv.slice(2);
const valueOf = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const name = args.find((a, i) => !a.startsWith('--') && !['--save', '--with', '--video', '--only'].includes(args[i - 1]));
const [save, against, video] = ['--save', '--with', '--video'].map(valueOf);
const only = valueOf('--only')?.split(',');
const speed = args.includes('--speed');
if (!name || (!save && !against && !video && !speed)) {
  console.log('Say which film and what to do: node tools/gold.mjs my-film --save before');
  process.exit(1);
}

const home = path.join(ROOT, 'out', 'gold', name);
const now = path.join(home, '.now');
const old = against ? path.join(home, against) : path.join(home, '.video');
if (against && !existsSync(path.join(old, 'moments.json'))) {
  console.log(`Nothing is kept under "${against}". Kept for ${name}: ${(await readdir(home).catch(() => [])).filter((d) => !/^\.|\./.test(d)).join(', ') || 'nothing yet'}`);
  process.exit(1);
}
const ffmpeg = (a) => {
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...a], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr);
};
const file = (dir, i) => path.join(dir, `${String(i).padStart(4, '0')}.png`);

const film = await openFilm(name, { wait: 900 }); // a rich film takes minutes when the computer is busy
let code = 0;
try {
  const shots = film.sheet.shots.filter((s) => !only || only.includes(s.id));
  const lost = (only ?? []).filter((id) => !shots.some((s) => s.id === id));
  if (lost.length) throw new Error(`There is no shot "${lost.join(', ')}". The shots: ${film.sheet.shots.map((s) => s.id).join(', ')}`);
  // Whole frames, so that an exported film has exactly the same moment.
  const moments = shots.flatMap((s) => [0.15, 0.5, 0.85].map((u) => ({ id: s.id, frame: Math.round((s.start + s.len * u) * FPS) })));

  if (speed) {
    // The page says how long it thinks (poses, faces, cloth); waiting for one point of the
    // finished picture says how long the graphics card then needs.
    const spent = [];
    const ms = async (f) => {
      const from = performance.now();
      await f();
      return performance.now() - from;
    };
    for (const m of moments.filter((_, i) => i % 3 === 1)) {
      await film.seek((m.frame - 1) / FPS); // whatever a shot makes when it is first seen
      const [think, draw] = await film.page.evaluate((t) => {
        const { renderer } = window.__film.projector;
        const gl = renderer.getContext();
        const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        renderer.setRenderTarget(null);
        wait();
        const a = performance.now();
        window.__seek(t);
        const b = performance.now();
        renderer.setRenderTarget(null);
        wait();
        return [b - a, performance.now() - b];
      }, m.frame / FPS);
      spent.push({ id: m.id, think, draw, jpeg: await ms(() => film.grab('jpeg')), png: await ms(() => film.grab('png')) });
    }
    const mean = (k) => spent.reduce((n, x) => n + x[k], 0) / spent.length;
    const line = (x) => `${x.id.padEnd(16)} ${[x.think, x.draw, x.jpeg, x.png].map((v) => `${v.toFixed(0)} ms`.padStart(9)).join('')}`;
    console.log(`${await film.page.evaluate('window.__film.projector.gpu()')}\n${'shot'.padEnd(16)}${['page', 'card', 'as JPEG', 'as PNG'].map((w) => w.padStart(9)).join(' ').replace(/^ /, '')}`);
    for (const x of spent) console.log(line(x));
    console.log(line({ id: 'on average', think: mean('think'), draw: mean('draw'), jpeg: mean('jpeg'), png: mean('png') }));
  }

  if (save || against || video) {
    const dir = save ? path.join(home, save) : now;
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    for (const [i, m] of moments.entries()) {
      await film.seek(m.frame / FPS);
      await writeFile(file(dir, i), await film.grab('png'));
    }
    await writeFile(path.join(dir, 'moments.json'), JSON.stringify(moments));
    if (save) console.log(`${path.relative(ROOT, dir)}: ${moments.length} pictures of ${shots.length} shots`);
    if (against || video) {
      let at = moments.map((_, i) => i); // where each moment lies among the old pictures
      if (video) {
        await rm(old, { recursive: true, force: true });
        await mkdir(old, { recursive: true });
        for (const [i, m] of moments.entries()) ffmpeg(['-ss', ((m.frame - 0.4) / FPS).toFixed(4), '-i', path.resolve(ROOT, video), '-frames:v', '1', file(old, i)]);
      } else {
        const kept = JSON.parse(readFileSync(path.join(old, 'moments.json'), 'utf8'));
        at = moments.map((m) => kept.findIndex((k) => k.id === m.id && k.frame === m.frame));
      }
      const limit = video ? SAME.video : SAME.pictures;
      const found = moments.map((m, i) => {
        if (at[i] < 0) return { ...m, i, db: null };
        const r = spawnSync('ffmpeg', ['-hide_banner', '-i', file(old, at[i]), '-i', file(dir, i), '-lavfi', '[0]format=gbrp[a];[1]format=gbrp[b];[a][b]psnr', '-f', 'null', '-'], { encoding: 'utf8' });
        const db = r.stderr.match(/average:(\S+)/)?.[1];
        return { ...m, i, db: db === 'inf' ? 99 : Number(db) };
      });
      for (const s of shots) {
        const three = found.filter((f) => f.id === s.id);
        const words = three.map((f) => (f.db === null ? 'moved' : f.db.toFixed(1).padStart(5))).join('  ');
        console.log(`${three.every((f) => f.db >= limit) ? 'same   ' : 'differs'} ${s.id.padEnd(16)} ${words}`);
      }
      const off = found.filter((f) => f.db !== null && f.db < limit).toSorted((a, b) => a.db - b.db);
      if (off.length) {
        const worst = off[0];
        const sheet = path.join(home, 'differs.jpg');
        ffmpeg(['-i', file(old, at[worst.i]), '-i', file(dir, worst.i), '-filter_complex', '[0]format=gbrp,split[a][c];[1]format=gbrp,split[b][d];[a][b]blend=all_mode=difference,lutrgb=r=val*8:g=val*8:b=val*8[e];[c][d][e]hstack=3,scale=1620:-2,format=yuvj420p', '-frames:v', '1', '-q:v', '3', sheet]);
        console.log(`The worst is ${worst.id} at ${(worst.frame / FPS).toFixed(2)} s: before, now and the difference in ${path.relative(ROOT, sheet)}`);
      }
      const moved = found.filter((f) => f.db === null).length;
      if (moved) console.log(`${moved} moments are not among the kept pictures: a shot became longer or shorter.`);
      code = off.length || moved ? 1 : 0;
    }
  }
  if (film.errors.length) console.log(`The page reported: ${[...new Set(film.errors)].join(' | ')}`);
} finally {
  await film.close();
}
process.exit(code);
