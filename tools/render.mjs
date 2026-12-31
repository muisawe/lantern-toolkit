// Render an episode by stepping its timeline frame by frame in headless Chrome.
//
//   node tools/render.mjs my-film                      full video  -> out/my-film.mp4
//   node tools/render.mjs my-film --out out/name.mp4   choose the output file
//   node tools/render.mjs my-film --from 14 --to 20    silent excerpt, for a quick look at one shot
//   node tools/render.mjs my-film --png                capture lossless PNG frames (about 6x slower)
//   node tools/render.mjs my-film --stills 1,4.5,12    PNG stills  -> out/stills/
//   add --guide to draw the safe-area overlay, --sheet to tile stills into one image,
//   --full for stills at 1080x1920 (they are half size by default)
//
// Frames are captured as JPEG at quality 95 by default. On this machine that
// took 0.10 s per frame against 1.09 s for PNG in the story shots, whose paper
// grain is expensive to compress losslessly.
//
// Uses the Chrome already installed on this machine (no browser download).

import path from 'node:path';
import { once } from 'node:events';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer, ROOT } from './serve.mjs';
import { voicePath } from './timing.mjs';

const W = 1080;
const H = 1920;
const FPS = 24;

const args = process.argv.slice(2);
const has = (name) => args.includes(name);
const valueOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const ep = args.find((a) => /^ep\d+[\w-]*$/.test(a)) || 'my-film';
const stills = valueOf('--stills');
const guide = has('--guide');

const server = await startServer(0);
const port = server.address().port;
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--force-color-profile=srgb', '--hide-scrollbars', '--font-render-hinting=none'],
});

try {
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: stills && !has('--full') ? 0.5 : 1,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.error('Page error:', error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') console.error('Console error:', message.text());
  });
  await page.goto(`http://127.0.0.1:${port}/episodes/${ep}/?render=1${guide ? '&guide=1' : ''}`);
  await page.waitForFunction('window.__ready === true', null, { timeout: 30000 });
  const duration = await page.evaluate('window.__duration');
  const cues = await page.evaluate('window.__cues');
  const clip = { x: 0, y: 0, width: W, height: H };
  const seek = (t) => page.evaluate((time) => window.__seek(time), t);

  if (stills) {
    const dir = path.join(ROOT, 'out', 'stills');
    await mkdir(dir, { recursive: true });
    const files = [];
    for (const t of stills.split(',').map(Number)) {
      await seek(t);
      const file = path.join(dir, `${ep}_${t.toFixed(2).padStart(6, '0')}.png`);
      await writeFile(file, await page.screenshot({ type: 'png', clip }));
      files.push(file);
      console.log(`still ${t.toFixed(2)} s -> ${path.relative(ROOT, file)}`);
    }
    if (has('--sheet')) {
      const sheet = path.join(dir, `${ep}_sheet.png`);
      const columns = Math.min(4, files.length);
      const rows = Math.ceil(files.length / columns);
      const inputs = files.flatMap((file) => ['-i', file]);
      const filter =
        files.map((_, i) => `[${i}:v]scale=360:640[v${i}]`).join(';') +
        ';' +
        files.map((_, i) => `[v${i}]`).join('') +
        `xstack=inputs=${files.length}:layout=` +
        files.map((_, i) => `${(i % columns) * 360}_${Math.floor(i / columns) * 640}`).join('|') +
        `:fill=black[out]`;
      const result =
        files.length === 1
          ? spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', files[0], '-vf', 'scale=360:640', sheet])
          : spawnSync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', filter, '-map', '[out]', '-frames:v', '1', sheet], {
              encoding: 'utf8',
            });
      if (result.status !== 0) throw new Error('Sheet failed: ' + result.stderr);
      console.log(`sheet (${columns}x${rows}) -> ${path.relative(ROOT, sheet)}`);
    }
  } else {
    const out = path.resolve(ROOT, valueOf('--out') || path.join('out', `${ep}.mp4`));
    await mkdir(path.dirname(out), { recursive: true });
    const excerpt = has('--from') || has('--to');
    const first = Math.max(0, Math.round(Number(valueOf('--from') ?? 0) * FPS));
    const last = Math.min(Math.round(duration * FPS), Math.round(Number(valueOf('--to') ?? duration) * FPS));
    const frames = last - first;
    if (frames <= 0) throw new Error('Nothing to render: check --from and --to');
    const lossless = has('--png');
    const shot = lossless ? { type: 'png' } : { type: 'jpeg', quality: 95 };
    const voices = excerpt ? [] : cues.filter((cue) => existsSync(voicePath(ep, cue.id)));
    if (excerpt) console.log('Excerpt: rendered without sound.');
    else if (voices.length < cues.length) console.log(`Audio missing for ${cues.length - voices.length} line(s); those stay silent.`);

    const audioInputs = voices.flatMap((cue) => ['-i', voicePath(ep, cue.id)]);
    const audioArgs = [];
    if (voices.length) {
      const delayed = voices
        .map((cue, i) => `[${i + 1}:a]aresample=48000,adelay=${Math.round(cue.start * 1000)}:all=1[a${i}]`)
        .join(';');
      const mix =
        voices.length === 1
          ? '[a0]apad[aout]'
          : voices.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${voices.length}:normalize=0:duration=longest,apad[aout]`;
      audioArgs.push('-filter_complex', `${delayed};${mix}`, '-map', '0:v', '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000');
    }

    const ffmpeg = spawn(
      'ffmpeg',
      [
        '-y', '-v', 'error',
        '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', lossless ? 'png' : 'mjpeg', '-i', 'pipe:0',
        ...audioInputs,
        ...audioArgs,
        '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-r', String(FPS),
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
        '-t', (frames / FPS).toFixed(3), '-movflags', '+faststart',
        out,
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] }
    );
    const closed = once(ffmpeg, 'close');
    const started = Date.now();
    for (let n = 0; n < frames; n++) {
      await seek((first + n) / FPS);
      const image = await page.screenshot({ ...shot, clip });
      if (!ffmpeg.stdin.write(image)) await once(ffmpeg.stdin, 'drain');
      if ((n + 1) % FPS === 0 || n === frames - 1) {
        const elapsed = (Date.now() - started) / 1000;
        const left = (elapsed / (n + 1)) * (frames - n - 1);
        console.log(
          `${String(Math.round(((n + 1) / frames) * 100)).padStart(3)}%  frame ${n + 1}/${frames}  elapsed ${elapsed.toFixed(0)} s  about ${left.toFixed(0)} s left`
        );
      }
    }
    ffmpeg.stdin.end();
    const [code] = await closed;
    if (code !== 0) throw new Error(`ffmpeg exited with code ${code}`);
    const total = (Date.now() - started) / 1000;
    console.log(`Rendered ${frames} frames (${(frames / FPS).toFixed(2)} s of video) in ${total.toFixed(0)} s -> ${path.relative(ROOT, out)}`);
  }
} finally {
  await browser.close();
  server.close();
}
