// Start a new place from the nearest finished one, and see it at once.
//
//   node tools/new_place.mjs                                    what there is to start from
//   node tools/new_place.mjs cave-road --like desert-well
//   node tools/new_place.mjs night-camp --like desert-well --light night
//
// Writes art3d/places/<name>.sculpt.js and <name>.js, then runs look_place.
// Take out what the new place does not need, then change one thing at a time.

import path from 'node:path';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { ROOT } from './serve.mjs';

const args = process.argv.slice(2);
const takes = ['--like', '--light'];
const name = args.find((a, i) => !a.startsWith('--') && !takes.includes(args[i - 1]));
const valueOf = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
const dir = path.join(ROOT, 'art3d', 'places');
const file = (n, end = '.js') => path.join(dir, `${n}${end}`);

const ready = readdirSync(dir)
  .filter((f) => f.endsWith('.sculpt.js') && !f.startsWith('_') && existsSync(file(f.slice(0, -10))))
  .map((f) => {
    const text = readFileSync(file(f.slice(0, -10)), 'utf8');
    const about = text.match(/^((?:\/\/[^\n]*\n)+)/)?.[1].replace(/\/\/ ?/g, '').replace(/\n/g, ' ').trim() ?? '';
    return { name: f.slice(0, -10), about, world: /world: 'story'/.test(text) ? 'story' : 'home', light: text.match(/light = '(\w+)'/)?.[1] ?? '', cameras: [...(text.match(/CAMERAS = \{([\s\S]*?)\n\};/)?.[1] ?? '').matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]) };
  });
const list = ready.map((r) => `  ${r.name.padEnd(16)} ${r.world.padEnd(6)} ${r.light.padEnd(7)} cameras ${r.cameras.join(', ')}\n  ${' '.repeat(16)} ${r.about}`).join('\n');
if (!name) {
  console.log(`Finished places:\n${list}\n\nStart one: node tools/new_place.mjs <name> --like <place> [--light dusk|day|indoor|lamplight|noon|night]`);
  process.exit(0);
}
const like = valueOf('--like');
const stop = (text) => {
  console.error(text);
  process.exit(1);
};
if (!/^[a-z][a-z0-9-]*$/.test(name)) stop('Name the place in small letters and hyphens, such as cave-road');
if (!like) stop(`Say which place it is most like: --like <place>\n${list}`);
if (!ready.some((r) => r.name === like)) stop(`There is no finished place "${like}".\n${list}`);
if (existsSync(file(name)) || existsSync(file(name, '.sculpt.js'))) stop(`art3d/places/${name} exists already`);

const camel = (t) => t.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const own = (text) => text.replaceAll(like, name).replaceAll(camel(like), camel(name));
writeFileSync(file(name, '.sculpt.js'), own(readFileSync(file(like, '.sculpt.js'), 'utf8')));
let scene = own(readFileSync(file(like), 'utf8')).replace(/^(?:\/\/[^\n]*\n)+/, `// ${name}: started from ${like}. Say here in one line what it is, and for which episode.\n`);
const light = valueOf('--light');
if (light) scene = scene.replace(/light = '\w+'/, `light = '${light}'`);
writeFileSync(file(name), scene);
console.log(`art3d/places/${name}.sculpt.js   its pieces\nart3d/places/${name}.js          where they stand, the light, MARKS and CAMERAS`);
const { status } = spawnSync('node', ['tools/look_place.mjs', name], { cwd: ROOT, stdio: 'inherit' });
process.exit(status ?? 1);
