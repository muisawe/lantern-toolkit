// The old and the new version of a shot side by side, to judge by eye.
//   node montage/tools/render.mjs my-film --shot wise,coming     first draw the new ones
//   node tools/beside.mjs my-film wise,coming --before "<project>/out/montage"
//        [--draft] the new pieces are drafts   [--slow] once more at half speed   [--crop x,y,w,h] only this part
//
// --before is a folder with an earlier export: <film>.mp4 (for the sound) and its .pieces.
// Old on the left, new on the right: out/beside/<film>-<shot>.mp4

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { ROOT } from './serve.mjs';
import { turn } from './turn.mjs';

const args = process.argv.slice(2);
const has = (n) => args.includes(n);
const valueOf = (n) => (has(n) ? args[args.indexOf(n) + 1] : undefined);
const [name, shots] = args.filter((a, i) => !a.startsWith('--') && !['--before', '--crop'].includes(args[i - 1]));
const before = valueOf('--before');
if (!name || !shots || !before) {
  console.log('Which film, which shots, and where is the earlier export? See the top of tools/beside.mjs');
  process.exit(1);
}
const run = (tool, a) => {
  const r = spawnSync(tool, a, { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr);
  return r.stdout.trim();
};
await turn(); // it squeezes video, so it waits like every other job
const home = path.join(ROOT, 'out', 'beside');
await mkdir(home, { recursive: true });

// This ffmpeg cannot write letters, so the two words are a picture.
const label = path.join(home, 'label.png');
if (!existsSync(label)) {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1088, height: 72 } });
  await page.setContent('<body style="margin:0;background:#111;color:#fff;font:600 38px/72px system-ui;display:grid;grid-template-columns:1fr 1fr;text-align:center"><div>قبل</div><div style="color:#ffd27a">بعد</div>');
  await page.screenshot({ path: label });
  await browser.close();
}

const frames = (file) => Number(run('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', file]).replace(',', ''));
for (const shot of shots.split(',')) {
  const old = path.join(before, '.pieces', name, `${shot}.mp4`);
  const now = path.join(ROOT, 'out', 'montage', '.pieces', `${name}${has('--draft') ? '-draft' : ''}`, `${shot}.mp4`);
  for (const f of [old, now]) if (!existsSync(f)) throw new Error(`Not there: ${f}`);
  const [a, b] = [frames(old), frames(now)];
  if (a !== b) console.log(`${shot}: ${a} pictures before, ${b} now; compared as far as both go`);
  const { start } = JSON.parse(readFileSync(path.join(before, '.pieces', name, 'sheet.json'), 'utf8')).shots.find((s) => s.id === shot);
  const long = Math.min(a, b) / 24;
  const crop = valueOf('--crop')?.split(',');
  const cut = crop ? `crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]},` : '';
  const pair = `[0:v]scale=1080:1920,${cut}scale=540:-2,setsar=1[a];[1:v]scale=1080:1920:flags=lanczos,${cut}scale=540:-2,setsar=1,pad=iw+8:ih:8:0:0x111111[b];[a][b]hstack=shortest=1[p];[2:v][p]vstack=shortest=1,format=yuv420p`;
  const out = path.join(home, `${name}-${shot}.mp4`);
  const slow = has('--slow');
  run('ffmpeg', [
    '-y', '-v', 'error', '-i', old, '-i', now, '-loop', '1', '-framerate', '24', '-i', label,
    '-ss', String(start), '-t', String(long), '-i', path.join(before, `${name}.mp4`),
    '-filter_complex', slow
      ? `${pair},trim=duration=${long},split[n][m];[m]setpts=2*PTS,fps=24[s];[n][s]concat=n=2:v=1[v];[3:a]apad=whole_dur=${3 * long}[s1]`
      : `${pair}[v];[3:a]anull[s1]`,
    '-map', '[v]', '-map', '[s1]', '-t', String(slow ? 3 * long : long),
    '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out,
  ]);
  console.log(`${path.relative(ROOT, out)}  ${long.toFixed(2)} s${slow ? ', then at half speed' : ''}`);
}
