// Open a film page in Chrome, ready to be stepped frame by frame.

import { chromium } from 'playwright-core';
import { startServer } from '../../tools/serve.mjs';

export const W = 1080;
export const H = 1920;
export const FPS = 24;

export async function openFilm(name, { scale = 1, query = '', wait = 240 } = {}) {
  const server = await startServer(0);
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--force-color-profile=srgb', '--hide-scrollbars', '--font-render-hinting=none', '--ignore-gpu-blocklist', '--use-angle=metal'],
  });
  const close = async () => {
    await browser.close();
    server.close();
  };
  try {
    const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: scale })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text().slice(0, 500)));
    await page.goto(`http://127.0.0.1:${server.address().port}/episodes/${name}/?render=1${query}`);
    const ready = page.waitForFunction('window.__ready === true', null, { timeout: wait * 1000 });
    const failed = new Promise((_, no) => page.once('pageerror', (e) => no(e)));
    await Promise.race([ready, failed]).catch((e) => {
      throw new Error(`${name} did not open: ${errors.join(' | ') || e.message}`);
    });
    const sheet = await page.evaluate('window.__sheet');
    if (!sheet) throw new Error(`${name} has no cut sheet (window.__sheet)`);
    const seek = (t) => page.evaluate((x) => window.__seek(x), t);
    const grab = (type = 'jpeg', quality = 95) => page.screenshot({ type, ...(type === 'jpeg' ? { quality } : {}), clip: { x: 0, y: 0, width: W, height: H } });
    const survey = () => page.evaluate('window.__film.survey()');
    return { page, sheet, seek, grab, survey, close, errors };
  } catch (e) {
    await close();
    throw e;
  }
}
