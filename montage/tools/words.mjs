// Find when each word of a voice line is spoken.
//   node montage/tools/words.mjs my-film        writes episodes/my-film/words.json, and lips.json for the mouths
//
// A speaker pauses at punctuation. The tool measures the pauses in the recording,
// matches them to the punctuation in the text, and spreads the words between two
// pauses by their length. No speech recognition and nothing to install. It is
// exact at the pauses and close in between, which is what lighting up a caption or
// landing a cut on a word needs.

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../../tools/serve.mjs';
import { voicePath } from '../../tools/timing.mjs';
import { writeLips } from './lips.mjs';

const round = (x) => Math.round(x * 1000) / 1000;

// Roughly how long a word takes: its vowel groups, plus a little for its letters.
const weight = (word) => {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  const vowels = (w.replace(/e$/, '').match(/[aeiouy]+/g) || ['x']).length;
  return 0.45 + vowels + w.length * 0.09;
};

export function pauses(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'silencedetect=noise=-38dB:d=0.12', '-f', 'null', '-'], { encoding: 'utf8' });
  const starts = [...r.stderr.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Math.max(0, +m[1]));
  const ends = [...r.stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  return starts.map((s, i) => [s, ends[i]]).filter(([, e]) => e !== undefined);
}

export function align(text, duration, gaps) {
  const words = text.replaceAll('*', '').replace(/\s+/g, ' ').trim().split(' ');
  const w = words.map(weight);
  const breaks = []; // word index after which a pause is expected
  words.forEach((word, i) => i < words.length - 1 && /[.,!?:;]["'”’]?$/.test(word) && breaks.push(i));
  let inner = gaps.filter(([s, e]) => s > 0.05 && e < duration - 0.05);

  // Choose which pause belongs to which punctuation mark: keep the order, stay close
  // to where the mark should fall, and prefer the long pauses.
  const speech = duration - inner.reduce((n, [s, e]) => n + e - s, 0);
  const total = w.reduce((a, b) => a + b, 0);
  const spoken = (t) => t - inner.reduce((n, [s, e]) => n + Math.max(0, Math.min(t, e) - s), 0);
  const expected = breaks.map((i) => (w.slice(0, i + 1).reduce((a, b) => a + b, 0) / total) * speech);
  const n = breaks.length;
  const m = inner.length;
  const SKIP = 0.6;
  const cost = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(Infinity));
  const from = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
  cost[0][0] = 0;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      const c = cost[i][j];
      if (c === Infinity) continue;
      const go = (a, b, v, how) => {
        if (v < cost[a][b]) {
          cost[a][b] = v;
          from[a][b] = how;
        }
      };
      if (i < n) go(i + 1, j, c + SKIP, 'mark');
      if (j < m) go(i, j + 1, c + (inner[j][1] - inner[j][0]) * 2, 'gap');
      if (i < n && j < m) go(i + 1, j + 1, c + Math.abs(expected[i] - spoken(inner[j][0])), 'both');
    }
  }
  const anchors = [];
  for (let i = n, j = m; i || j; ) {
    const how = from[i][j];
    if (how === 'both') anchors.unshift([breaks[i - 1], inner[j - 1]]);
    if (how !== 'gap') i--;
    if (how !== 'mark') j--;
  }

  const out = [];
  let first = 0;
  let t = gaps[0] && gaps[0][0] <= 0.05 ? gaps[0][1] : 0;
  const tail = gaps.at(-1) && gaps.at(-1)[1] >= duration - 0.05 ? gaps.at(-1)[0] : duration;
  for (const [last, [s, e]] of [...anchors, [words.length - 1, [tail, duration]]]) {
    const part = w.slice(first, last + 1);
    const sum = part.reduce((a, b) => a + b, 0);
    for (let i = first; i <= last; i++) {
      const d = ((s - t) * w[i]) / sum;
      const at = i === first ? t : out.at(-1).to;
      out.push({ word: words[i], from: round(at), to: round(at + d) });
    }
    first = last + 1;
    t = e;
  }
  return { words: out, matched: anchors.length, marks: breaks.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ep = process.argv[2] || 'my-film';
  const dir = path.join(ROOT, 'episodes', ep);
  const lines = JSON.parse(await readFile(path.join(dir, 'lines.json'), 'utf8'));
  const result = {};
  for (const line of lines) {
    const file = voicePath(line.audio ?? ep, line.id);
    if (!existsSync(file)) {
      console.log(`${line.id}: no recording yet`);
      continue;
    }
    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
    const long = parseFloat(probe.stdout);
    const gaps = pauses(file);
    if (gaps.some(([a, b]) => a < 0.05 && b > long - 0.05)) {
      console.log(`${line.id}: a silent stand-in, its words are spread evenly`);
      continue;
    }
    const { words, matched, marks } = align(line.text, long, gaps);
    result[line.id] = words;
    console.log(`${line.id}: ${words.length} words, ${matched} of ${marks} marks found in the recording`);
  }
  await writeFile(path.join(dir, 'words.json'), JSON.stringify(result, null, 1) + '\n');
  await writeLips(ep);
}
