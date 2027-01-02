// Make a temporary voice track, for timing only: with the `say` command on a Mac, with the voices
// of Windows on Windows. The two do not speak equally fast, so a film keeps the track it was timed with.
// These voices are placeholders. They are not for publishing: replace the files
// in audio/<ep>/vo/ with the real recordings and run tools/timing.mjs.
// Usage: node tools/scratch_vo.mjs my-film

import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { ROOT } from './serve.mjs';
import { powershell, WINDOWS } from './system.mjs';
import { voicePath, writeTiming } from './timing.mjs';

const VOICES = {
  ELDER: { voice: 'Daniel', rate: 150, windows: 'David', pace: -2 },
  BOY: { voice: 'Junior', rate: 180, windows: 'Mark', pace: 0 },
  GIRL: { voice: 'Samantha', rate: 175, windows: 'Zira', pace: 0 },
};

// All lines in one go, for Windows needs a second to begin. A voice that is not there is replaced by any English one.
const SPEAK = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voices = @($speaker.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en*' } | ForEach-Object { $_.VoiceInfo.Name })
if ($voices.Count -eq 0) { [Console]::Error.WriteLine('NO ENGLISH VOICE'); exit 3 }
$lines = Get-Content -Raw -Encoding UTF8 -LiteralPath $env:LANTERN_LINES | ConvertFrom-Json
foreach ($line in $lines) {
  $voice = @($voices | Where-Object { $_ -like ('*' + $line.voice + '*') }) + $voices | Select-Object -First 1
  $speaker.SelectVoice($voice)
  $speaker.Rate = $line.pace
  $speaker.SetOutputToWaveFile($line.file)
  $speaker.Speak($line.text)
}
$speaker.Dispose()`;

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

for (const line of lines) if (!VOICES[line.speaker]) throw new Error(`No scratch voice for speaker "${line.speaker}"`);
const desk = await mkdtemp(path.join(os.tmpdir(), 'scratch-'));
const spoken = (line) => path.join(desk, `${line.id}.${WINDOWS ? 'wav' : 'aiff'}`);
try {
  if (WINDOWS) {
    const list = path.join(desk, 'lines.json');
    await writeFile(list, JSON.stringify(lines.map((line) => ({ text: line.say || line.text, file: spoken(line), voice: VOICES[line.speaker].windows, pace: VOICES[line.speaker].pace }))));
    try {
      powershell(SPEAK, { LANTERN_LINES: list });
    } catch (e) {
      throw new Error(/NO ENGLISH VOICE/.test(e.stderr) ? 'Windows has no English voice yet. Settings > Time & language > Language > Add a language > English (United States), with Text-to-speech. Then run this again.' : e.stderr || e.message);
    }
  }
  for (const line of lines) {
    const setup = VOICES[line.speaker];
    if (!WINDOWS) run('say', ['-v', setup.voice, '-r', String(setup.rate), '-o', spoken(line), line.say || line.text]);
    run('ffmpeg', ['-y', '-v', 'error', '-i', spoken(line), '-af', TRIM, '-ar', '48000', '-ac', '1', voicePath(ep, line.id)]);
  }
} finally {
  await rm(desk, { recursive: true, force: true });
}

const { timing } = await writeTiming(ep);
for (const [id, seconds] of Object.entries(timing)) console.log(`${id}: ${seconds.toFixed(2)} s`);
console.log('Scratch voices written. Placeholder audio only, not for publishing.');
