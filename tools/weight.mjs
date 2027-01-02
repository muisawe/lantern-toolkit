// Keep an eye on the memory our own browser takes for its pictures. On 2026-12-31 one film that opened took 35 GB
// in under two minutes, and the whole computer began to swap. Now such a browser is ended, and one is told why.
//
//   const watch = guard((text) => { ... });      // from the moment the browser is started; ends it over LIMIT GB
//   watch.stop();
//   await weights()                              // [{ browser, pid, GB }] of the browsers this program has started
//
// Only browsers that this very program has started are looked at and ended. A look takes 0.05 s on a Mac.

import { execFile } from 'node:child_process';
import { powershellLater, WINDOWS } from './system.mjs';

// GB for one browser; a whole film with all its places stays under 3. Windows counts the card's own memory
// too, and nobody has measured a film there yet (tools/ready.mjs does), so it gets more room.
export const LIMIT = WINDOWS ? 12 : 7;
const run = (cmd, args) => new Promise((resolve) => execFile(cmd, args, { timeout: 8000 }, (error, out) => resolve(error ? '' : String(out))));

// The memory a program really holds, that of the graphics card included ("top" says the same, twenty times slower).
const FOOTPRINT = `import ctypes, sys
lib = ctypes.CDLL('/usr/lib/libproc.dylib')
buf = (ctypes.c_uint64 * 64)()
for pid in sys.argv[1:]:
    print(pid, buf[9] if lib.proc_pid_rusage(int(pid), 2, ctypes.byref(buf)) == 0 else -1)`;

const known = new Map(); // the graphics process → its browser
async function find() {
  const rows = (await run('ps', ['-Ao', 'pid=,ppid=,command='])).split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean);
  const own = new Set(rows.filter(([, , parent, command]) => Number(parent) === process.pid && command.includes('--headless')).map(([, pid]) => pid));
  for (const [, pid, parent, command] of rows) if (own.has(parent) && command.includes('--type=gpu-process')) known.set(Number(pid), Number(parent));
}

// Windows: what each Chrome holds itself, and what it holds on the card. Asked by class and not by the names of the
// counters, which are translated in an Arabic Windows.
const ASK = `
Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | ForEach-Object { 'chrome ' + $_.ProcessId + ' ' + $_.ParentProcessId + ' ' + (Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue).PrivateMemorySize64 + ' ' + $_.CommandLine }
Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -ErrorAction SilentlyContinue | ForEach-Object { 'card ' + $_.Name + ' ' + $_.TotalCommitted }`;
export function readWindows(text, self) {
  const rows = text.split(/\r?\n/);
  const chromes = rows.map((l) => /^chrome (\d+) (\d+) (\d*) (.*)$/.exec(l)).filter(Boolean).map(([, pid, parent, bytes, command]) => ({ pid: Number(pid), parent: Number(parent), bytes: Number(bytes), command }));
  const card = new Map(); // one program may stand there once for every card
  for (const l of rows) {
    const m = /^card pid_(\d+)_\S* (\d+)$/.exec(l);
    if (m) card.set(Number(m[1]), (card.get(Number(m[1])) ?? 0) + Number(m[2]));
  }
  const own = new Set(chromes.filter((c) => c.parent === self && c.command.includes('--headless')).map((c) => c.pid));
  return chromes.filter((c) => own.has(c.parent) && c.command.includes('--type=gpu-process')).map((c) => ({ browser: c.parent, pid: c.pid, GB: (c.bytes + (card.get(c.pid) ?? 0)) / 1e9 }));
}

export async function weights({ fresh = true } = {}) {
  if (WINDOWS) return readWindows(await powershellLater(ASK), process.pid);
  if (fresh || !known.size) await find();
  if (!known.size) return [];
  const list = [];
  for (const line of (await run('python3', ['-ISE', '-c', FOOTPRINT, ...[...known.keys()].map(String)])).trim().split('\n')) {
    const [pid, bytes] = line.split(' ').map(Number);
    if (!(bytes >= 0)) known.delete(pid);
    else if (known.has(pid)) list.push({ browser: known.get(pid), pid, GB: bytes / 1e9 });
  }
  return list;
}

// Closely while a film opens, now and then afterwards.
export function guard(tell, { limit = LIMIT } = {}) {
  const from = Date.now();
  let timer = null;
  let over = false;
  const look = async () => {
    const opening = Date.now() - from < 120000;
    for (const { browser, GB } of await weights({ fresh: opening })) {
      if (over || GB < limit) continue;
      over = true;
      try { process.kill(browser, 'SIGKILL'); } catch { /* it has just ended */ }
      tell(`the browser was ended: its graphics process had taken ${GB.toFixed(0)} GB (more than ${limit}). Something is sent to the graphics card far too large or again and again`);
    }
    if (over) return;
    timer = setTimeout(look, opening ? 3000 : 15000);
    timer.unref?.();
  };
  timer = setTimeout(look, 3000);
  timer.unref?.();
  return { stop: () => { over = true; clearTimeout(timer); } };
}
