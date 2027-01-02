// Is this computer ready to make our films, and how fast is it? Run it first on a new computer.
//   node tools/ready.mjs            programs, packages, files, and whether Chrome reaches the card
//   node tools/ready.mjs my-film    the same, and how long a finished picture of episodes/my-film takes
// It changes nothing. What is missing is named together with the way to get it (docs/windows.md).

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { ROOT } from './serve.mjs';
import { MAC, noCard, powershell, WINDOWS } from './system.mjs';

const FILM = process.argv[2];
let failed = 0;
const say = (mark, what, more = '') => {
  if (mark === 'FAIL') failed++;
  console.log(`${mark.padEnd(5)} ${what}${more ? `\n      ${more}` : ''}`);
};
const check = (good, yes, no, way, mark = 'FAIL') => (good ? say('ok', yes) : say(mark, no, way));
const first = (tool, args) => {
  const r = spawnSync(tool, args, { encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? r.stdout : null;
};

const [major] = process.versions.node.split('.').map(Number);
check(major >= 20, `Node ${process.versions.node}`, `Node ${process.versions.node} is too old`, 'Version 20 or later: https://nodejs.org');

const encoders = first('ffmpeg', ['-hide_banner', '-encoders']);
check(encoders, 'ffmpeg', 'ffmpeg is not there, or not on the PATH', WINDOWS ? 'winget install Gyan.FFmpeg   and then open a new window' : 'brew install ffmpeg');
if (encoders) for (const e of ['libx264', ' aac ']) if (!encoders.includes(e)) say('FAIL', `This ffmpeg cannot write ${e.trim()}`, 'Take the full build');
check(first('ffprobe', ['-version']), 'ffprobe', 'ffprobe is not there', 'It comes together with ffmpeg');

const installed = ['three', 'gsap', 'playwright-core', '@fontsource/nunito'].filter((n) => !existsSync(path.join(ROOT, 'node_modules', n)));
check(!installed.length, 'The packages', `Packages are missing: ${installed.join(', ')}`, WINDOWS ? 'In the project folder: npm.cmd ci' : 'In the project folder: npm ci');

const count = (...p) => (existsSync(path.join(ROOT, ...p)) ? readdirSync(path.join(ROOT, ...p)).length : 0);
const lost = [['models', 'places'], ['assets', 'sfx'], ...(FILM ? [['episodes', FILM]] : [])].filter((p) => !count(...p));
check(!lost.length, 'Places, sounds and the film', `Empty or not there: ${lost.map((p) => p.join('/')).join(', ')}`, 'Clone the repository again, and name a film that has a folder in episodes/');

if (WINDOWS) {
  let voices = '';
  try {
    voices = powershell("Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en*' } | ForEach-Object { $_.VoiceInfo.Name }").trim();
  } catch { /* none, then */ }
  check(voices, `English voices for drafts: ${voices.split(/\r?\n/).join(', ')}`, 'No English voice for drafts', 'Settings > Time & language > Language > Add a language > English (United States), with Text-to-speech', 'note');
} else if (MAC) check(first('say', ['-v', '?']), 'English voices for drafts', 'The command "say" does not answer', '', 'note');

if (!FILM && !installed.length) {
  const { openBrowser } = await import('./browser.mjs');
  try {
    const { browser } = await openBrowser();
    const gpu = await (await browser.newPage()).evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const more = gl?.getExtension('WEBGL_debug_renderer_info');
      return more ? gl.getParameter(more.UNMASKED_RENDERER_WEBGL) : 'software';
    });
    check(!noCard(gpu), `The card: ${gpu}`, `Chrome draws with the processor: ${gpu}`, 'Install the newest driver of the card, and plug the screen into the card and not into the board');
  } catch (e) {
    say('FAIL', 'Chrome does not open', `${e.message.split('\n')[0]}   https://www.google.com/chrome`);
  }
}

if (FILM && !installed.length && !lost.length) {
  const [{ openFilm, FPS }, { card, turn }, { LIMIT, weights }] = await Promise.all([import('../montage/tools/open.mjs'), import('./turn.mjs'), import('./weight.mjs')]);
  let film = null;
  try {
    await card();
    await turn();
    const from = performance.now();
    film = await openFilm(FILM, { fine: 16, strong: true });
    say('ok', `Chrome opens ${FILM} in ${((performance.now() - from) / 1000).toFixed(0)} s`);
    const gpu = await film.page.evaluate('window.__film.projector.gpu()');
    check(!noCard(gpu), `The card: ${gpu}`, `Chrome draws with the processor: ${gpu}`, 'Install the newest driver of the card, and plug the screen into the card and not into the board');

    // As an export does it: one picture after the other, kept whole. The first of each place is not counted.
    const { shots, duration } = film.sheet;
    const spent = [];
    for (let i = 0; i < 7; i++) {
      const shot = shots[Math.round((i * (shots.length - 1)) / 6)];
      const at = Math.round((shot.start + shot.len * 0.5) * FPS);
      for (let k = 0; k < 3; k++) {
        const began = performance.now();
        await film.seek((at + k) / FPS);
        await film.grab('png');
        if (k) spent.push(performance.now() - began);
      }
    }
    const one = (spent.reduce((a, b) => a + b, 0) / spent.length) * 1.1; // the encoder takes a tenth more
    const film90 = (one * duration * FPS) / 60000;
    say('ok', `One finished picture: ${(one / 1000).toFixed(2)} s. This film of ${duration.toFixed(0)} s: about ${film90.toFixed(0)} minutes`, `That is ${((duration / 60) * (1440 / film90)).toFixed(0)} minutes of film in 24 hours, with one pair of hands (--hands 1)`);

    const [weight] = await weights();
    check(weight, `Memory of the film: ${weight?.GB.toFixed(1)} GB (an export is stopped at ${LIMIT})`, 'The memory guard cannot see Chrome', 'Exports work, but nothing stops a picture that fills the memory (tools/weight.mjs)', 'note');
    if (film.errors.length) say('FAIL', `The page reported: ${[...new Set(film.errors)].join(' | ')}`);
  } catch (e) {
    say('FAIL', `${FILM} does not open or draw`, e.message);
  } finally {
    await film?.close().catch(() => {});
  }
}

console.log(failed ? `\nNot ready yet: ${failed} to mend.` : `\nReady.${FILM ? '' : ' Name a film and it also measures the card.'}`);
process.exit(failed ? 1 : 0);
