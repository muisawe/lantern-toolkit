// Measure every voice line of an episode and write episodes/<ep>/timing.json.
// The animation reads that file, so re-recording a line only needs this re-run.
// Usage: node tools/timing.mjs my-film

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ROOT } from './serve.mjs';

export function voicePath(ep, id) {
  return path.join(ROOT, 'audio', ep, 'vo', `${id}.wav`);
}

export async function writeTiming(ep) {
  const dir = path.join(ROOT, 'episodes', ep);
  const lines = JSON.parse(await readFile(path.join(dir, 'lines.json'), 'utf8'));
  const timing = {};
  const missing = [];
  for (const line of lines) {
    const file = voicePath(ep, line.id);
    if (!existsSync(file)) {
      missing.push(line.id);
      continue;
    }
    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
      encoding: 'utf8',
    });
    if (probe.status !== 0) throw new Error(`ffprobe failed for ${file}: ${probe.stderr}`);
    timing[line.id] = Math.round(parseFloat(probe.stdout) * 1000) / 1000;
  }
  await writeFile(path.join(dir, 'timing.json'), JSON.stringify(timing, null, 2) + '\n');
  return { timing, missing };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ep = process.argv[2] || 'my-film';
  const { timing, missing } = await writeTiming(ep);
  for (const [id, seconds] of Object.entries(timing)) console.log(`${id}: ${seconds.toFixed(2)} s`);
  if (missing.length) console.log(`No audio yet for: ${missing.join(', ')} (the episode will estimate these)`);
}
