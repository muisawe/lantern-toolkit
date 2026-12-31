// Does anybody jump or stretch in a film? Still pictures cannot show it: they are drawn
// one by one, while a film is drawn frame after frame.
//   node tools/jumps.mjs my-film                     every shot
//   node tools/jumps.mjs my-film --only tag,dog      only these shots, after a small change
//   node tools/jumps.mjs my-film --limit 40          pixels a joint may travel in one frame
// While you try things in one film, ask the open one: node tools/live.mjs --jumps tag,dog
// It moves every actor of every shot through its frames without drawing them, and says
// which joint travels furthest between two frames, and which bone leaves its place in
// the body, as a neck does when something small is added to it again and again.
// Figures of the story world move on every second frame, so their steps are twice as long.

import { openFilm } from '../montage/tools/open.mjs';
import { jumpWords, jumps } from './measure.mjs';
import { turn } from './turn.mjs';

const args = process.argv.slice(2);
const option = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const limit = Number(option('--limit') ?? 60);
const only = option('--only')?.split(',');
const name = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
if (!name) {
  console.log('Say which film: node tools/jumps.mjs my-film');
  process.exit(1);
}

await turn();
const films = [await openFilm(name, { scale: 0.25 })];
const all = await films[0].page.evaluate(() => window.__film.items.map((s) => ({ id: s.id, long: s.over ?? s.len })));
for (const id of only ?? []) {
  if (all.some((s) => s.id === id)) continue;
  console.log(`There is no shot "${id}". The shots: ${all.map((s) => s.id).join(', ')}`);
  await films[0].close();
  process.exit(1);
}
const wanted = all.filter((s) => !only || only.includes(s.id));
// A whole film is shared out over two pages, the longest shots first, so that it takes half the time.
if (wanted.length > 6) films.push(await openFilm(name, { scale: 0.25 }));
const parts = films.map(() => ({ long: 0, ids: [] }));
for (const s of [...wanted].sort((a, b) => b.long - a.long)) {
  const part = parts.reduce((x, y) => (y.long < x.long ? y : x));
  part.long += s.long;
  part.ids.push(s.id);
}
const done = (await Promise.all(films.map((f, i) => f.page.evaluate(jumps, parts[i].ids)))).flat();
const shots = wanted.map((s) => done.find((d) => d.id === s.id));
let found = 0;
for (const s of shots) {
  const words = jumpWords(s, limit);
  found += words.found;
  if (words.line) console.log(words.line);
}
for (const e of new Set(films.flatMap((f) => f.errors))) console.log('page error:', e);
console.log(found ? `\n${found} to look at: draw both sides with  node montage/tools/stills.mjs ${name} --at ...` : '\nNobody jumps and nobody stretches.');
await Promise.all(films.map((f) => f.close()));
process.exit(0);
