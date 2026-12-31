// Take a picture of any page of the project.
//   node tools/snap.mjs "/sheets/lab.html?c=boy" out/lab.png --size 1600x900 [--scale 1] [--wait 60]
// The page sets window.__ready = true when it has finished drawing, and may set
// window.__size = [w, h] when its picture needs more room than it was given.

import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { done, openBrowser } from './browser.mjs';
import { ROOT } from './serve.mjs';

const args = process.argv.slice(2);
const valueOf = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const [page0, out0] = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
if (!page0 || !out0) throw new Error('Usage: node tools/snap.mjs "/page?query" output.png [--size WxH] [--scale N]');
const [width, height] = valueOf('--size', '1600x900').split('x').map(Number);
const scale = Number(valueOf('--scale', 1));

const { browser, base } = await openBrowser();
let failed = false;
try {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale })).newPage();
  let broken;
  const breaks = new Promise((resolve, reject) => (broken = reject));
  breaks.catch(() => {});
  page.on('pageerror', (error) => broken(new Error(`Page error: ${error.message}`))); // no use waiting for this page

  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type()) && !/404|GPU stall/.test(message.text())) console.error(`${message.type()}:`, message.text().slice(0, 600));
  });
  const join = page0.includes('?') ? '&' : '?';
  await page.goto(`${base}${page0}${join}w=${width}&h=${height}`);
  await Promise.race([breaks, page.waitForFunction('window.__ready === true', null, { timeout: Number(valueOf('--wait', 90)) * 1000 })]);
  const [wide, high] = (await page.evaluate('window.__size')) ?? [width, height];
  if (wide !== width || high !== height) await page.setViewportSize({ width: wide, height: high });
  const out = path.resolve(ROOT, out0);
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, await page.screenshot({ type: out.endsWith('.jpg') ? 'jpeg' : 'png', fullPage: args.includes('--full') }));
  console.log(`${path.relative(ROOT, out)}  ${wide * scale}x${high * scale}`);
} catch (error) {
  failed = true;
  console.error(error.message);
}
await done(failed ? 1 : 0);
