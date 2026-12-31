// Make a temporary voice track with the macOS `say` command, for timing only.
// These voices are placeholders. They are not for publishing: replace the files
// in audio/<ep>/vo/ with the real recordings and run tools/timing.mjs.
// Usage: node tools/scratch_vo.mjs my-film

import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { ROOT } from './serve.mjs';
import { voicePath, writeTiming } from './timing.mjs';

const VOICES = {
  ELDER: { voice: 'Daniel', rate: 150 },
  BOY: { voice: 'Junior', rate: 180 },
  GIRL: { voice: 'Samantha', rate: 175 },
};

const TRIM =
  'silenceremove=start_periods=1:start_threshold=-50dB,areverse,' +
  'silenceremove=start_periods=1:start_threshold=-50dB,areverse';

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`${command} failed: ${result.stderr || result.stdout}`);
}

const ep = process.argv[2] || 'my-film';
const lines = JSON.parse(await readFile(path.join(ROOT, 'episodes', ep, 'lines.json'), 'utf8'));
await mkdir(path.dirname(voicePath(ep, 'x')), { recursive: true });

for (const line of lines) {
  const setup = VOICES[line.speaker];
  if (!setup) throw new Error(`No scratch voice for speaker "${line.speaker}"`);
  const temp = path.join(os.tmpdir(), `scratch_${ep}_${line.id}.aiff`);
  run('say', ['-v', setup.voice, '-r', String(setup.rate), '-o', temp, line.say || line.text]);
  run('ffmpeg', ['-y', '-v', 'error', '-i', temp, '-af', TRIM, '-ar', '48000', '-ac', '1', voicePath(ep, line.id)]);
  await rm(temp, { force: true });
}

const { timing } = await writeTiming(ep);
for (const [id, seconds] of Object.entries(timing)) console.log(`${id}: ${seconds.toFixed(2)} s`);
console.log('Scratch voices written. Placeholder audio only, not for publishing.');
