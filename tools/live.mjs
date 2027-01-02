// Keep a film open and ask it for pictures, again and again. Opening one takes half a minute,
// on a busy computer some minutes; a picture of an open one takes half a second.
//   node tools/live.mjs my-film                  open it and wait: run this in the background
//   node tools/live.mjs --at dog:1.2,dog:3,62.5       pictures: seconds inside a shot, or of the film
//        [--across 6] [--width 270] [--crop x,y,w,h] [--out out/look/live.jpg]
//   node tools/live.mjs --strip dog:0-3.5/0.25        one movement: from, to, every so many seconds
//   node tools/live.mjs --where dog:0.6,dog:3         where every actor ends in the picture, in pixels
//   node tools/live.mjs --jumps dog,well              does a joint jump? (what tools/jumps.mjs measures)
//   node tools/live.mjs --twice inside,call           is a moment the same picture whatever was drawn before it?
//        (without names: every shot, a minute) The export must never flash what a still did not show
//   node tools/live.mjs --js "F.duration"             anything else: F the film, shot(id), T three.js, and the
//        helpers of tools/camera-kit.js: tell(seen('dog',1.2))  fit(…) finds a camera  gaps() captions  eyes() cuts
//   node tools/live.mjs --reload                      after a change in the film, a pose or a place
//   node tools/live.mjs --stop
// Two films open? Name the one you ask with --film my-film.

import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { openFilm } from '../montage/tools/open.mjs';
import { jumpWords, jumps, where } from './measure.mjs';
import { ROOT } from './serve.mjs';
import { borrow } from './turn.mjs';

const DESK = path.join(os.tmpdir(), 'lantern-live');
const args = process.argv.slice(2);
const valueOf = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const asks = ['--at', '--strip', '--where', '--jumps', '--twice', '--js', '--reload', '--stop'].find((n) => args.includes(n));

// ---------------------------------------------------------------- the open film
const serve = async (name, scale) => {
  mkdirSync(DESK, { recursive: true });
  const card = path.join(DESK, `${name}.json`);
  let film = null;
  let opened = 0;
  const open = async () => {
    // A slip of the pen in the cut: say it at once, and keep the film that is open. The browser would wait for minutes.
    const copy = path.join(DESK, `${name}-cut.mjs`);
    writeFileSync(copy, readFileSync(path.join(ROOT, 'episodes', name, 'cut.js')));
    const slip = spawnSync(process.execPath, ['--check', copy], { encoding: 'utf8' });
    rmSync(copy, { force: true });
    if (slip.status) throw new Error(`episodes/${name}/cut.js cannot be read:\n${slip.stderr.split('\n').slice(0, 5).join('\n').replaceAll(copy, 'cut.js')}`);
    const old = film;
    film = null;
    await old?.close().catch(() => {});
    opened = Date.now();
    film = await openFilm(name, { scale, queue: false });
    await film.page.evaluate(async () => {
      window.T = await import('three');
      window.F = window.__film;
      window.shot = (id) => window.__film.items.find((s) => s.id === id);
    });
    await film.page.evaluate(readFileSync(path.join(ROOT, 'tools', 'camera-kit.js'), 'utf8'));
  };
  // Which of the files that the page has loaded were written since?
  const changed = async () => {
    const urls = await film.page.evaluate(() => [`${location.pathname}index.html`, ...performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname)]);
    return [...new Set(urls)].map(decodeURIComponent).filter((u) => statSync(path.join(ROOT, u), { throwIfNoEntry: false })?.mtimeMs > opened);
  };
  const moments = async (list) => {
    const starts = Object.fromEntries(await film.page.evaluate(() => window.__film.items.map((s) => [s.id, s.start])));
    return list.map((m) => {
      const [id, t] = m.split(':');
      if (t === undefined) return { t: Number(m) };
      if (starts[id] === undefined) throw new Error(`There is no shot "${id}". The shots: ${Object.keys(starts).join(', ')}`);
      return { id, inside: Number(t), t: starts[id] + Number(t) };
    });
  };
  const pictures = async ({ at, across = 6, width = 270, crop = [0, 0, 1080, 1920], out }) => {
    const times = await moments(at);
    const dir = await mkdtemp(path.join(os.tmpdir(), 'live-'));
    try {
      const [x, y, w, h] = crop;
      for (const [i, { t }] of times.entries()) {
        await film.seek(t);
        await writeFile(path.join(dir, `${String(i).padStart(3, '0')}.jpg`), await film.page.screenshot({ type: 'jpeg', quality: 92, clip: { x, y, width: w, height: h } }));
      }
      const wide = Math.min(times.length, across);
      await mkdir(path.dirname(out), { recursive: true });
      const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', path.join(dir, '%03d.jpg'), '-vf', `scale=${width}:-2:flags=lanczos,tile=${wide}x${Math.ceil(times.length / wide)}:padding=6:color=0x222222`, '-frames:v', '1', '-q:v', '3', out], { encoding: 'utf8' });
      if (r.status) throw new Error(r.stderr);
      return `${path.relative(ROOT, out)}  ${times.length} pictures at ${times.map((m) => m.t.toFixed(2)).join(' ')} s`;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };
  // Every shot forwards and then backwards, the moments round its cuts above all.
  const twice = async (names) => {
    const shots = (await film.page.evaluate(() => window.__film.items.map((s) => [s.id, s.start, s.len]))).filter(([id]) => !names.length || names.includes(id));
    if (!shots.length) throw new Error(`There is no shot called ${names.join(' or ')}.`);
    const frame = (t) => Math.round(t * 24) / 24;
    const times = shots.flatMap(([id, start, len]) => [0, 2 / 24, len * 0.4, len - 1 / 24].map((d) => ({ id, d, t: frame(start + d) })));
    const dir = await mkdtemp(path.join(os.tmpdir(), 'live-'));
    try {
      const draw = async (kind, order) => {
        for (const i of order) {
          await film.seek(times[i].t);
          await writeFile(path.join(dir, `${kind}${String(i).padStart(4, '0')}.png`), await film.page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1080, height: 1920 } }));
        }
      };
      const all = times.map((_, i) => i);
      await draw('a', all);
      await draw('b', all.toReversed());
      const log = path.join(dir, 'psnr.txt'); // ffmpeg is started in that folder: the ":" of a Windows path would end the name inside a filter
      const r = spawnSync('ffmpeg', ['-v', 'error', '-start_number', '0', '-i', path.join(dir, 'a%04d.png'), '-start_number', '0', '-i', path.join(dir, 'b%04d.png'), '-lavfi', 'psnr=stats_file=psnr.txt', '-f', 'null', '-'], { cwd: dir, encoding: 'utf8' });
      if (r.status) throw new Error(r.stderr);
      const off = readFileSync(log, 'utf8').trim().split('\n').map((l) => Number(l.match(/psnr_avg:(\S+)/)?.[1] === 'inf' ? 99 : l.match(/psnr_avg:(\S+)/)?.[1])).map((v, i) => [v, times[i]]).filter(([v]) => v < 42);
      if (off.length) { // the worst of it as a picture: forwards, backwards, and what differs
        const n = String(times.indexOf(off.toSorted((x, y) => x[0] - y[0])[0][1])).padStart(4, '0');
        spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', path.join(dir, `a${n}.png`), '-i', path.join(dir, `b${n}.png`), '-filter_complex', '[0]format=gbrp,split[a][c];[1]format=gbrp,split[b][d];[a][b]blend=all_mode=difference,lutrgb=r=val*8:g=val*8:b=val*8[e];[c][d][e]hstack=3,format=yuvj420p', '-frames:v', '1', '-q:v', '3', path.join(ROOT, 'out', 'look', 'twice.jpg')]);
      }
      return off.length
        ? `Another picture when it is reached from behind (42 and more is the same to the eye; the worst is in out/look/twice.jpg):\n${off.map(([v, m]) => `  ${`${m.id}:${m.d.toFixed(3)}`.padEnd(18)} ${v.toFixed(1)}`).join('\n')}`
        : `The same pictures in any order: ${shots.length} shots, ${times.length} moments.`;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };
  const answer = async (q) => {
    if (q.stop) {
      setTimeout(() => process.exit(0), 50);
      return 'Closed.';
    }
    if (q.reload || !film) await open();
    const lines = [];
    if (q.js !== undefined) {
      const x = await film.page.evaluate(`(async () => (${q.js}))()`);
      lines.push(typeof x === 'string' ? x : JSON.stringify(x));
    }
    if (q.at) lines.push(await pictures(q));
    if (q.where) {
      const list = (await moments(q.where)).map((m) => {
        if (!m.id) throw new Error('--where needs moments like dog:1.2, seconds inside a shot.');
        return [m.id, m.inside];
      });
      for (const { id, t, actors } of await film.page.evaluate(where, list)) for (const [who, b] of actors) lines.push(`${`${id}:${t}`.padEnd(22)} ${who.padEnd(12)} x ${b[0]}–${b[2]}   y ${b[1]}–${b[3]}`);
      lines.push('(The page of a story shows x 62–1018, y 596–1796. The title of the app lies below y 1248, its buttons right of x 888.)');
    }
    if (q.twice) lines.push(await twice(q.twice));
    if (q.jumps) for (const s of await film.page.evaluate(jumps, q.jumps)) lines.push(jumpWords(s).line);
    if (q.reload) lines.push(`${name} is open, ${(await film.page.evaluate('window.__film.duration')).toFixed(2)} s long.`);
    const late = await changed();
    if (late.length) lines.push(`Changed since the film was opened, so not seen here yet: ${late.join(', ')}. Ask with --reload.`);
    if (film.errors.length) lines.push(`The page reported: ${[...new Set(film.errors)].join(' | ')}`);
    return lines.join('\n');
  };
  // In the quiet hours every answer waits for its turn, and the film stays open meanwhile.
  const inTurn = async (q) => {
    const back = q.stop ? () => {} : await borrow();
    try {
      return await answer(q);
    } finally {
      back();
    }
  };
  let chain = Promise.resolve();
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      chain = chain.then(() => inTurn(JSON.parse(body))).then((x) => res.end(`${x}\n`), (e) => { res.statusCode = 500; res.end(`${e.message}\n`); });
    });
  });
  const back = await borrow();
  await open();
  back();
  await new Promise((yes) => server.listen(0, '127.0.0.1', yes));
  writeFileSync(card, JSON.stringify({ film: name, port: server.address().port, pid: process.pid }));
  process.on('exit', () => rmSync(card, { force: true }));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(0));
  console.log(`${name} is open, ${film.sheet.duration.toFixed(2)} s long. Ask it with  node tools/live.mjs --at ...`);
};

// ---------------------------------------------------------------- asking it
const openFilms = () => {
  mkdirSync(DESK, { recursive: true });
  return readdirSync(DESK).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(DESK, f), 'utf8'))).filter(({ pid, film }) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      rmSync(path.join(DESK, `${film}.json`), { force: true });
      return false;
    }
  });
};
const ask = async () => {
  const films = openFilms();
  const named = valueOf('--film');
  const one = named ? films.find((f) => f.film === named) : films[0];
  if (!one || (!named && films.length > 1)) {
    console.log(one ? `Several films are open: ${films.map((f) => f.film).join(', ')}. Say which with --film.` : `${named ?? 'No film'} is not open. Open one first, in the background:  node tools/live.mjs ${named ?? 'my-film'}`);
    return 1;
  }
  const numbers = (n) => valueOf(n)?.split(',').map(Number);
  const strip = valueOf('--strip')?.match(/^([\w-]+):([\d.]+)-([\d.]+)\/([\d.]+)$/);
  if (asks === '--strip' && !strip) throw new Error('A strip is written  shot:from-to/step , for example  dog:0-3.5/0.25');
  const q = {
    at: valueOf('--at')?.split(',') ?? (strip && Array.from({ length: Math.floor((strip[3] - strip[2]) / strip[4] + 1e-6) + 1 }, (_, i) => `${strip[1]}:${(Number(strip[2]) + i * strip[4]).toFixed(3)}`)),
    across: Number(valueOf('--across') ?? 6),
    width: Number(valueOf('--width') ?? 270),
    crop: numbers('--crop'),
    out: path.resolve(ROOT, valueOf('--out') ?? 'out/look/live.jpg'),
    where: valueOf('--where')?.split(','),
    jumps: valueOf('--jumps')?.split(','),
    twice: args.includes('--twice') ? (valueOf('--twice') ?? '').split(',').filter((x) => x && !x.startsWith('--')) : undefined,
    js: valueOf('--js'),
    reload: args.includes('--reload'),
    stop: args.includes('--stop'),
  };
  // http rather than fetch: an answer may take minutes on a busy computer, and fetch gives up.
  const { status, text } = await new Promise((yes, no) => {
    const r = http.request({ host: '127.0.0.1', port: one.port, method: 'POST' }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => yes({ status: res.statusCode, text: body.trim() }));
    });
    r.on('error', no);
    r.end(JSON.stringify(q));
  });
  console.log(text);
  return status === 200 ? 0 : 1;
};

if (asks) process.exit(await ask().catch((e) => (console.log(e.message), 1)));
const name = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
if (!name) {
  console.log('Say which film to open: node tools/live.mjs my-film');
  process.exit(1);
}
await serve(name, Number(valueOf('--scale') ?? 0.5));
