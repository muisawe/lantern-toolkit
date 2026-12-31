// Write our sound kit to montage/sound/files and print what each sound measures.
//   node montage/tools/kit.mjs            all sounds
//   node montage/tools/kit.mjs latch      only these

import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { ROOT } from '../../tools/serve.mjs';
import { KIT } from '../sound/kit.mjs';
import { RATE, peak, writeSound } from '../sound/wave.mjs';

const only = process.argv.slice(2);
const dir = path.join(ROOT, 'montage', 'sound', 'files');
await mkdir(dir, { recursive: true });
const names = Object.keys(KIT).filter((n) => !only.length || only.includes(n));
for (const name of names) {
  const x = KIT[name].make();
  if (![...x.subarray(0, 100)].every(Number.isFinite) || !(peak(x) > 0.02)) throw new Error(`${name}: the sound is empty or broken`);
  writeSound(path.join(dir, `${name}.wav`), x);
  console.log(`${name.padEnd(9)} ${(x.length / RATE).toFixed(2)} s  peak ${(20 * Math.log10(peak(x))).toFixed(1)} dB${KIT[name].loop ? '  loop' : ''}`);
}
if (!only.length) await writeFile(path.join(dir, 'index.json'), JSON.stringify(Object.fromEntries(names.map((n) => [n, { note: KIT[n].note, loop: !!KIT[n].loop }])), null, 1));
