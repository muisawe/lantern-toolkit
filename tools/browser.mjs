// Chrome for the tools, with the colours and graphics settings the film needs.
//
//   const { browser, base } = await openBrowser();
//   ...
//   done(failed ? 1 : 0);
//
// Chrome takes ten seconds to close politely. Nothing in it needs saving, so a
// tool simply ends: playwright then stops Chrome and clears its folder at once.

import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';
import { turn } from './turn.mjs';

export async function openBrowser() {
  await turn();
  const server = await startServer(0);
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--force-color-profile=srgb', '--hide-scrollbars', '--font-render-hinting=none', '--ignore-gpu-blocklist', '--use-angle=metal'],
  });
  return { browser, server, base: `http://127.0.0.1:${server.address().port}` };
}

export function done(code = process.exitCode ?? 0) {
  process.stdout.write('', () => process.exit(code));
  return new Promise(() => {});
}
