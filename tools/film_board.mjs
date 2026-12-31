// One page for the owner and the reviewer: a picture of every shot of an exported film, with the words that are said in it.
//   node tools/film_board.mjs my-film        writes out/review/my-film-board.jpg
//   node tools/film_board.mjs my-film --rows 4 [--out approvals/stills/my-film-shots]
//                                                 writes my-film-shots-1.jpg, -2.jpg …: four shots in each, large enough to read
//                                                 in a window, without the notes (for the approvals page)
//
// It reads the film and the sheet of its last full export (out/montage). Which second of a shot tells most, and what the
// shot is called on the page, stands in episodes/<film>/board.json:
//   { "title": "الحلقة 1: …", "shots": { "paw": [3.55, "السؤال"] },      seconds count from the start of the shot
//     "notes": [["الجيش", "…"]] }                                    what the film adds to the script, for the reviewer
// Without an entry a shot gives its middle and its own name; without notes the page ends with the pictures.

import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { done, openBrowser } from './browser.mjs';
import { ROOT } from './serve.mjs';

const [film, ...rest] = process.argv.slice(2);
if (!film || film.startsWith('--')) throw new Error('Which film? For example: node tools/film_board.mjs my-film');
const option = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
const rows = option('--rows') === undefined ? 0 : Number(option('--rows'));
if (!Number.isInteger(rows) || rows < 0 || (rest.includes('--rows') && !rows)) throw new Error('--rows wants the number of shots in one picture, for example --rows 4');
const video = path.join(ROOT, 'out', 'montage', `${film}.mp4`);
const sheet = JSON.parse(await readFile(path.join(ROOT, 'out', 'montage', '.pieces', film, 'sheet.json'), 'utf8'));
const { title = film, shots = {}, notes = [] } = JSON.parse(await readFile(path.join(ROOT, 'episodes', film, 'board.json'), 'utf8').catch(() => '{}'));
const unknown = Object.keys(shots).filter((id) => !sheet.shots.some((s) => s.id === id));
if (unknown.length) console.warn(`board.json names shots the film does not have: ${unknown.join(', ')}`);

const dir = await mkdtemp(path.join(tmpdir(), 'board-'));
const cells = [];
for (const [i, s] of sheet.shots.entries()) {
  const end = sheet.shots[i + 1]?.start ?? sheet.duration;
  const [at = (end - s.start) / 2, name = s.id] = shots[s.id] ?? [];
  const file = path.join(dir, `${s.id}.jpg`);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', (s.start + at).toFixed(3), '-i', video, '-frames:v', '1', '-vf', `scale=${rows ? 540 : 432}:-1`, '-q:v', '3', file]);
  const said = sheet.words.filter((w) => w.from >= s.start - 0.02 && w.from < end - 0.02).map((w) => w.word).join(' ').replace(/\s+/g, ' ').trim();
  cells.push(`<figure><img src="data:image/jpeg;base64,${(await readFile(file)).toString('base64')}"><figcaption><b>${i + 1}. ${name}</b><span dir=ltr>${said || '—'}</span></figcaption></figure>`);
}
await rm(dir, { recursive: true });

const css = `body{margin:0;background:#F6EEDF;color:#33241B;font:400 20px "SF Arabic","Geeza Pro",sans-serif;padding:34px 34px 30px;width:2160px;box-sizing:border-box}
h1{margin:0 0 4px;font-size:40px}p{margin:0 0 22px;font-size:22px;color:#6B5647}main{display:grid;grid-template-columns:repeat(7,1fr);gap:22px 16px}
figure{margin:0}img{width:100%;border-radius:14px;display:block}figcaption{padding:8px 4px 0;line-height:1.35}b{display:block;font-size:22px}
span{display:block;text-align:left;font:600 17px/1.3 "Nunito","Avenir Next",sans-serif;color:#6B5647}
h2{margin:34px 0 4px;font-size:32px}ol{margin:0;padding:0 34px 0 0;columns:2;column-gap:56px;font-size:23px;line-height:1.5}li{margin:0 0 12px;break-inside:avoid}li b{display:inline;font-size:23px}`;
const added = notes.length
  ? `<h2>ما أضافته الصور والأصوات إلى النص</h2><p>للمراجع: هذه الأشياء ليست في النص، وتحتاج نظرته.</p><ol>${notes.map(([name, text]) => `<li><b>${name}:</b> ${text}</li>`).join('')}</ol>`
  : '';
const html = `<!doctype html><meta charset=utf8><html dir=rtl><style>${css}</style><h1>${title}</h1><p>صورة من كل لقطة في الفيلم، وتحتها ما يُقال فيها. ${new Date().toISOString().slice(0, 10)}</p><main>${cells.join('')}</main>${added}`;
// A few shots in one picture. A last picture with fewer of them is narrower, so that every shot keeps its size.
const [GAP, EDGE] = [20, 20], one = rows ? (1600 - 2 * EDGE - (rows - 1) * GAP) / rows : 0;
const wide = (n) => Math.round(2 * EDGE + n * one + (n - 1) * GAP);
const strip = (some) => `<!doctype html><meta charset=utf8><html dir=rtl><style>${css}
body{padding:${EDGE}px;width:${wide(some.length)}px}main{grid-template-columns:repeat(${some.length},1fr);gap:${GAP}px}
figcaption{padding:10px 4px 0}b{font-size:27px}span{font-size:23px;line-height:1.35}</style><main>${some.join('')}</main>`;

const { browser } = await openBrowser();
try {
  const page = await (await browser.newContext({ viewport: { width: 2160, height: 400 }, deviceScaleFactor: 1 })).newPage();
  const shoot = async (what, out, width) => {
    await page.setViewportSize({ width, height: 400 });
    await page.setContent(what, { waitUntil: 'load' });
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, await page.screenshot({ fullPage: true, type: 'jpeg', quality: rows ? 94 : 88 }));
    console.log(path.relative(ROOT, out));
  };
  if (rows) {
    const to = path.resolve(ROOT, option('--out') ?? path.join('out', 'review', `${film}-shots`));
    for (let i = 0; i < cells.length; i += rows) {
      const some = cells.slice(i, i + rows);
      await shoot(strip(some), `${to}-${i / rows + 1}.jpg`, wide(some.length));
    }
  } else await shoot(html, path.join(ROOT, 'out', 'review', `${film}-board.jpg`), 2160);
} catch (error) {
  process.exitCode = 1;
  console.error(error);
}
await done();
