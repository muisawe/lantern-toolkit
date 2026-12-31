#!/usr/bin/env node
// Writes the props of assets/models/ours/build.js to assets/models/<id>.glb.
//   node tools/own_models.mjs
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';

const port = 5197, server = await startServer(port), browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage(); page.on('pageerror', (e) => { console.error(e.message); process.exitCode = 1; });
  await page.route('**/__own', (r) => r.fulfill({ contentType: 'text/html', body: `<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><script type="module">
import { OURS } from '/assets/models/ours/build.js'; import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
window.make = async (id) => { const b = new Uint8Array(await new GLTFExporter().parseAsync(OURS[id](), { binary: true })); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
window.ids = Object.keys(OURS);</script>` }));
  await page.goto(`http://localhost:${port}/__own`); await page.waitForFunction('window.ids', null, { timeout: 30000 });
  for (const id of await page.evaluate('window.ids')) { const buf = Buffer.from(await page.evaluate((i) => window.make(i), id), 'base64'); await writeFile(new URL(`../assets/models/${id}.glb`, import.meta.url), buf); console.log(id, `${Math.round(buf.length / 1024)} KB`); }
} finally { await browser.close(); server?.close?.(); }
process.exit();
