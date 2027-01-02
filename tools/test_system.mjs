// What we promise about other computers, as far as a Mac can test it.   node tools/test_system.mjs

import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { ROOT, startServer } from './serve.mjs';
import { chromeArgs, noCard, pngByFfmpeg, smallerByFfmpeg } from './system.mjs';
import { readWindows } from './weight.mjs';

// On a Mac Chrome starts exactly as it always did: finished films were drawn that way.
const MAC = ['--force-color-profile=srgb', '--hide-scrollbars', '--font-render-hinting=none', '--ignore-gpu-blocklist', '--use-angle=metal'];
assert.deepEqual(chromeArgs(false, 'darwin'), MAC);
assert.deepEqual(chromeArgs(true, 'darwin'), [...MAC, '--force_high_performance_gpu']);
for (const strong of [true, false]) {
  const args = chromeArgs(strong, 'win32');
  assert(args.includes('--use-angle=d3d11') && args.includes('--force_high_performance_gpu') && !args.some((a) => a.includes('metal')));
}

assert(noCard('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'));
assert(noCard('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)'));
assert(!noCard('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Ti Direct3D11 vs_5_0 ps_5_0, D3D11)'));
assert(!noCard('ANGLE (AMD, ANGLE Metal Renderer: AMD Radeon Pro 555, Unspecified Version)'));

// The memory guard on Windows: our own browser and nobody else's, the card's memory counted, over all cards.
const sample = [
  'chrome 100 42 300000000 "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --headless --use-angle=d3d11',
  'chrome 101 100 900000000 "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --type=gpu-process --headless',
  'chrome 102 100 400000000 "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --type=renderer',
  'chrome 200 7 300000000 "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"',
  'chrome 201 200 9000000000 "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --type=gpu-process',
  'chrome 202 200  ',
  'card pid_101_luid_0x00000000_0x0000D1F7_phys_0 2000000000',
  'card pid_101_luid_0x00000000_0x0000E001_phys_0 100000000',
  'card pid_201_luid_0x00000000_0x0000D1F7_phys_0 5000000000',
].join('\r\n');
assert.deepEqual(readWindows(sample, 42), [{ browser: 100, pid: 101, GB: 3 }]);
assert.deepEqual(readWindows('', 42), []);

// A link carried to Windows is a small file. The server follows it, but never out of the project.
mkdirSync(path.join(ROOT, 'out'), { recursive: true });
const dir = mkdtempSync(path.join(ROOT, 'out', 'test-system-'));
const server = await startServer(0);
try {
  const get = async (name) => (await fetch(`http://127.0.0.1:${server.address().port}/${path.basename(path.dirname(dir))}/${path.basename(dir)}/${name}`)).text();
  writeFileSync(path.join(dir, 'real.json'), '[1]');
  writeFileSync(path.join(dir, 'link.json'), './real.json');
  writeFileSync(path.join(dir, 'disk.json'), `XSym\n0011\n0123456789abcdef0123456789abcdef\n./real.json\n`.padEnd(1067, ' '));
  writeFileSync(path.join(dir, 'away.json'), '../../../away.json');
  assert.equal(await get('link.json'), '[1]');
  assert.equal(await get('disk.json'), '[1]');
  assert.equal(await get('real.json'), '[1]');
  assert.equal(await get('away.json'), '../../../away.json');

  // Pictures by ffmpeg, where macOS would do them: the right size, 8 bits with four channels, and not laced.
  const at = (n) => path.join(dir, n);
  spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=640x400:d=1', '-frames:v', '1', at('a.jpg')]);
  pngByFfmpeg(at('a.jpg'), at('a.png'));
  const head = readFileSync(at('a.png'));
  assert.deepEqual([head.readUInt32BE(16), head.readUInt32BE(20), head[24], head[25], head[28]], [640, 400, 8, 6, 0]);
  smallerByFfmpeg(at('a.jpg'), at('b.jpg'), 320);
  const size = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', at('b.jpg')], { encoding: 'utf8' }).stdout.trim();
  assert.equal(size, '320,200');
} finally {
  server.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log('Other computers: every promise kept.');
process.exit(0);
