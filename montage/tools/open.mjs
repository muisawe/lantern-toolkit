// Open a film page in Chrome, ready to be stepped frame by frame.

import { chromium } from 'playwright-core';
import { startServer } from '../../tools/serve.mjs';
import { chromeArgs } from '../../tools/system.mjs';
import { quiet, turn } from '../../tools/turn.mjs';
import { guard } from '../../tools/weight.mjs';
import { soundLength } from '../sound/mix.mjs';

export const W = 1080;
export const H = 1920;
export const FPS = 24;

// This computer has two graphics cards, and Chrome takes the weaker one unless it is told not to.
//   GPU=strong node tools/gold.mjs my-film --speed
const STRONG = process.env.GPU === 'strong';

// Of how many drawings each picture is gathered (engine3d/picture.js). One is enough to work with.
//   FINE=16 node tools/gold.mjs my-film --speed
const FINE = Math.max(1, Number(process.env.FINE) || 1);

// queue: in the quiet hours (tools/turn.mjs) wait for a turn first; false for a program that queues by itself
export async function openFilm(name, { scale = 1, query = '', wait = 240, queue = true, fine = FINE, strong = STRONG } = {}) {
  if (queue && quiet()) await turn();
  const server = await startServer(0);
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: chromeArgs(strong),
  });
  // A picture that fills the memory of the whole computer is stopped (tools/weight.mjs).
  let heavy = null;
  const watch = guard((text) => {
    heavy = text;
    console.error(`${name}: ${text}.`);
  });
  const close = async () => {
    watch.stop();
    await browser.close();
    server.close();
  };
  try {
    const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: scale })).newPage();
    page.setDefaultTimeout(wait * 1000); // the first picture of a rich place may take a minute while the computer is busy
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text().slice(0, 500)));
    // A module that is not there stops the page without a word, and we would wait to the end for nothing.
    const lost = new Promise((_, no) => page.on('response', (r) => r.status() === 404 && r.request().resourceType() === 'script' && no(new Error(`${new URL(r.url()).pathname} is not there, and the film asks for it`))));
    lost.catch(() => {}); // it may also come after the film is open
    await page.goto(`http://127.0.0.1:${server.address().port}/episodes/${name}/?render=1&fine=${fine}${query}`);
    const ready = page.waitForFunction('window.__ready === true', null, { timeout: wait * 1000 });
    const failed = new Promise((_, no) => page.once('pageerror', (e) => no(e)));
    await Promise.race([ready, failed, lost]).catch((e) => {
      throw new Error(`${name} did not open: ${heavy ?? ([...new Set([...errors, e.message])].join(' | '))}`);
    });
    const sheet = await page.evaluate('window.__sheet');
    if (!sheet) throw new Error(`${name} has no cut sheet (window.__sheet)`);
    const seek = (t) => page.evaluate((x) => window.__seek(x), t);
    // PNG keeps every point as it is. Packed quickly rather than small, for it is read again at once.
    const eye = await page.context().newCDPSession(page);
    const whole = async () => Buffer.from((await eye.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: { x: 0, y: 0, width: W, height: H, scale: 1 } })).data, 'base64');
    const grab = (type = 'jpeg', quality = 95) => (type === 'png' ? whole() : page.screenshot({ type, quality, clip: { x: 0, y: 0, width: W, height: H } }));
    const survey = () => page.evaluate('window.__film.survey()');
    const sides = () => page.evaluate((long) => window.__film.sides(long), sheet.sounds.map((s) => (s.bed ? 0 : soundLength(s.name))));
    return { page, sheet, seek, grab, survey, sides, close, errors };
  } catch (e) {
    await close();
    throw e;
  }
}
