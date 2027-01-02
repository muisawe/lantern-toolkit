// What differs from one computer to another. The project grew up on a Mac, and there everything stays
// exactly as it was; on Windows the same work is done with what Windows has. Nothing else in the
// project should ask which computer it runs on. To see whether a computer is ready: node tools/ready.mjs

import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';

export const WINDOWS = process.platform === 'win32';
export const MAC = process.platform === 'darwin';

// How Chrome is started: the colours and the graphics the film needs.
// A Mac has two cards and little memory, so it takes the stronger one only when it is told to. A Windows
// computer is used for its card, so there it is always asked for. Its first picture of a rich place may
// keep the card busy for longer than Chrome has patience; the watchdog would end it in the middle.
export const chromeArgs = (strong = false, system = process.platform) => [
  '--force-color-profile=srgb', '--hide-scrollbars', '--font-render-hinting=none', '--ignore-gpu-blocklist',
  ...(system === 'darwin' ? ['--use-angle=metal'] : system === 'win32' ? ['--use-angle=d3d11', '--disable-gpu-watchdog'] : []),
  ...(strong || system === 'win32' ? ['--force_high_performance_gpu'] : []),
];
// Chrome draws with the processor when it cannot use the card: the film would take days.
export const noCard = (name) => /swiftshader|llvmpipe|basic render|software/i.test(name);

// A path as it is written in an address or in a program: always with "/".
export const slashes = (file) => file.split(path.sep).join('/');

// Run a few lines of PowerShell; `env` hands values over, so that no quotation mark can break them.
const coded = (script) => ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(`$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; ${script}`, 'utf16le').toString('base64')];
export const powershell = (script, env = {}) => execFileSync('powershell.exe', coded(script), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env }, windowsHide: true, maxBuffer: 1 << 26 });
export const powershellLater = (script, env = {}) => new Promise((resolve) => execFile('powershell.exe', coded(script), { timeout: 20000, env: { ...process.env, ...env }, windowsHide: true, maxBuffer: 1 << 26 }, (error, out) => resolve(error ? '' : String(out))));

// Any picture as a PNG with 8 bits for a colour.
export function asPng(from, to) {
  if (MAC) execFileSync('sips', ['-s', 'format', 'png', from, '--out', to], { stdio: 'ignore' });
  else pngByFfmpeg(from, to);
}
export const pngByFfmpeg = (from, to) => execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', from, '-frames:v', '1', '-pix_fmt', 'rgba', to]);

// A small JPEG copy, its longer side `size` points.
export function smaller(from, to, size) {
  if (MAC) execFileSync('sips', ['-Z', String(size), '-s', 'format', 'jpeg', '-s', 'formatOptions', '78', from, '--out', to], { stdio: 'ignore' });
  else smallerByFfmpeg(from, to, size);
}
export const smallerByFfmpeg = (from, to, size) => execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', from, '-frames:v', '1', '-vf', `scale=w='if(gt(iw,ih),${size},-2)':h='if(gt(iw,ih),-2,${size})':flags=lanczos`, '-q:v', '4', to]);
