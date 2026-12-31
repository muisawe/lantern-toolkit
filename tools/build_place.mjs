// Build the sculpted pieces of a place into one GLB with baked soft shade.
//
//   node tools/build_place.mjs courtyard           final quality
//   node tools/build_place.mjs courtyard --draft   fast and coarse
//   node tools/build_place.mjs courtyard --only jug,bench   replace only these pieces
//   node tools/build_place.mjs courtyard --again   build every piece afresh
//
// Reads art3d/places/<name>.sculpt.js, writes models/places/<name>.glb.
// A piece that has not changed since is kept as it is.

import os from 'node:os';
import path from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { mesh, openness } from '../engine3d/sculpt.js';
import { blend, times, tone } from '../engine3d/paint.js';
import { turn } from './turn.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const POINTS = 20000; // places at which a piece is asked for its mark
const args = isMainThread ? process.argv.slice(2) : workerData;
const draft = args.includes('--draft');
const name = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--only');
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
if (!name) throw new Error('Usage: node tools/build_place.mjs <place> [--draft] [--only piece,piece]');

function build(piece, title) {
  const cell = piece.cell * (draft ? 1.7 : 1);
  const room = cell * 2.5;
  let g;
  try {
    g = mesh(piece.shape, [piece.bounds[0].map((v) => v - room), piece.bounds[1].map((v) => v + room)], cell, { relax: draft ? 1 : 2 });
  } catch (error) {
    // mesh() names the side. Under the base, the usual cause is not the bounds.
    const arch = /its -y side/.test(error.message) ? '. An arch wider than its straight part hangs below the base: cut it at y 0, Math.max(shape(x, y, z), -y), as casement does' : '';
    const wider = /too tight/.test(error.message) ? `${arch}. Otherwise widen its bounds on that side` : '';
    throw new Error(`${title}: ${error.message}${wider}`);
  }
  const count = g.position.length / 3;
  if (!count) throw new Error(draft
    ? `${title}: empty in this draft. It is thinner than 1.7 x its cell (${piece.cell}), so the coarse grid misses it: make it thicker than ${cell.toFixed(4)} or its cell smaller. If not that, check its bounds`
    : `${title}: empty. It is thinner than its cell (${piece.cell}), or outside its bounds`);
  const paint = typeof piece.paint === 'function' ? piece.paint : () => tone(piece.paint);
  const strength = piece.strength ?? 1;
  const at = (array, i) => [array[i * 3], array[i * 3 + 1], array[i * 3 + 2]];
  let bare = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) bare.set(paint(...at(g.position, i), ...at(g.normal, i)), i * 3);
  // feather: how many times to let neighbouring colours run into each other, for
  // pieces whose colours meet at hard borders.
  for (let round = 0; round < (piece.feather ?? 0); round++) {
    const sum = new Float64Array(count * 3);
    const links = new Uint16Array(count);
    for (let t = 0; t < g.index.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const [a, b] = [g.index[t + e], g.index[t + ((e + 1) % 3)]];
        for (let k = 0; k < 3; k++) {
          sum[a * 3 + k] += bare[b * 3 + k];
          sum[b * 3 + k] += bare[a * 3 + k];
        }
        links[a]++;
        links[b]++;
      }
    bare = bare.map((v, i) => v * 0.4 + (0.6 * sum[i]) / links[Math.floor(i / 3)]);
  }
  const color = new Uint16Array(count * 4);
  for (let i = 0; i < count; i++) {
    let c = at(bare, i);
    if (strength > 0) {
      const open = openness(piece.shape, ...at(g.position, i), ...at(g.normal, i), piece.reach ?? 0.3);
      c = blend(c, times(c, piece.shade ?? '#5E4A6C'), Math.min(1, Math.max(0, (1 - open) * 1.25)) * strength);
    }
    for (let k = 0; k < 3; k++) color[i * 4 + k] = Math.round(Math.min(1, Math.max(0, c[k])) * 65535);
    color[i * 4 + 3] = 65535;
  }
  return { position: g.position, normal: g.normal, color, index: g.index };
}

// ------------------------------------------------------------------ GLB in, GLB out
const out = path.join(ROOT, 'models', 'places', `${name}.glb`);
function read(file) {
  const data = readFileSync(file);
  const n = data.readUInt32LE(12);
  const json = JSON.parse(data.toString('utf8', 20, 20 + n));
  const bin = data.subarray(28 + n);
  const get = (i) => {
    const a = json.accessors[i];
    const v = json.bufferViews[a.bufferView];
    const T = { 5125: Uint32Array, 5126: Float32Array, 5123: Uint16Array }[a.componentType];
    const length = a.count * { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
    return new T(bin.buffer.slice(bin.byteOffset + v.byteOffset, bin.byteOffset + v.byteOffset + length * T.BYTES_PER_ELEMENT));
  };
  return Object.fromEntries(json.meshes.map((m) => {
    const { attributes: a, indices } = m.primitives[0];
    return [m.name, { ...m.extras, position: get(a.POSITION), normal: get(a.NORMAL), color: get(a.COLOR_0), index: get(indices) }];
  }));
}
function write(pieces) {
  const chunks = [];
  let offset = 0;
  const json = { asset: { version: '2.0', generator: "Lantern place builder", copyright: "Original sculpts for Lantern" }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [{ name: 'sculpted' }], accessors: [], bufferViews: [], buffers: [{}] };
  const add = (array, type, componentType, target, extra = {}) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
    json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    chunks.push(bytes);
    offset += bytes.length;
    const gap = (4 - (offset % 4)) % 4;
    if (gap) chunks.push(Buffer.alloc(gap));
    offset += gap;
    json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType, count: array.length / { SCALAR: 1, VEC3: 3, VEC4: 4 }[type], type, ...extra });
    return json.accessors.length - 1;
  };
  for (const [title, g] of Object.entries(pieces)) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    g.position.forEach((v, i) => {
      min[i % 3] = Math.min(min[i % 3], v);
      max[i % 3] = Math.max(max[i % 3], v);
    });
    json.meshes.push({ name: title, extras: { source: g.source, draft: g.draft }, primitives: [{ attributes: { POSITION: add(g.position, 'VEC3', 5126, 34962, { min, max }), NORMAL: add(g.normal, 'VEC3', 5126, 34962), COLOR_0: add(g.color, 'VEC4', 5123, 34962, { normalized: true }) }, indices: add(g.index, 'SCALAR', 5125, 34963), material: 0 }] });
    json.nodes.push({ name: title, mesh: json.meshes.length - 1 });
    json.scenes[0].nodes.push(json.nodes.length - 1);
  }
  json.buffers[0].byteLength = offset;
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks);
  const head = Buffer.alloc(20);
  head.write('glTF', 0, 'latin1');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + bin.length, 8);
  head.writeUInt32LE(text.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const middle = Buffer.alloc(8);
  middle.writeUInt32LE(bin.length, 0);
  middle.writeUInt32LE(0x004e4942, 4);
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, Buffer.concat([head, text, middle, bin]));
  return 28 + text.length + bin.length;
}

const file = path.join(ROOT, 'art3d', 'places', `${name}.sculpt.js`);
if (!existsSync(file)) throw new Error(`There is no art3d/places/${name}.sculpt.js`);
const { default: sculpts } = await import(pathToFileURL(file).href);

// The mark of a piece: what its shape and its paint answer at points all over its box.
// Two pieces with one mark look the same, however their code is written, so a new piece
// or a remark in _pieces.js does not rebuild a finished place, and any real change does.
const maker = readFileSync(path.join(ROOT, 'engine3d', 'sculpt.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '') + build;
function markOf(piece) {
  const { shape, paint, bounds: [low, high], ...rest } = piece;
  const hash = createHash('sha1').update(maker).update(JSON.stringify([low, high, rest, typeof paint === 'function' ? '' : paint]));
  const room = piece.cell * 3;
  // An even spread (the golden ratio in three directions), the same in every run.
  const spread = [0.8191725133961645, 0.6710436067037893, 0.5497004779019703];
  const seen = new Float32Array(POINTS * 4);
  for (let i = 0; i < POINTS; i++) {
    const at = spread.map((g, k) => low[k] - room + ((0.5 + g * (i + 1)) % 1) * (high[k] - low[k] + room * 2));
    seen[i * 4] = shape(...at);
    if (typeof paint === 'function') seen.set(paint(...at, ...[1, 2, 3].map((k) => Math.sin(i * k + k))), i * 4 + 1);
  }
  return hash.update(seen).digest('hex').slice(0, 16);
}

if (isMainThread) {
  const marks = {};
  const source = (title) => (marks[title] ??= markOf(sculpts[title]));
  const before = existsSync(out) ? read(out) : {};
  const same = (title) => !args.includes('--again') && before[title]?.source === source(title) && (draft || !before[title].draft);
  const queue = Object.keys(sculpts).filter((title) => (only ? only.includes(title) : !same(title)));
  const pieces = Object.fromEntries(Object.entries(before).filter(([title]) => sculpts[title] && !queue.includes(title)));
  const count = queue.length;
  if (count) await turn();
  const crew = Math.min(4, Math.max(1, Math.floor(os.cpus().length / 2)), count);
  let total = 0;
  // Several pieces at a time, each worker taking the next one when it is free.
  await Promise.all(Array.from({ length: crew }, () => new Promise((resolve, reject) => {
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: args });
    const next = () => (queue.length ? worker.postMessage(queue.shift()) : worker.terminate().then(resolve));
    worker.on('message', ({ title, piece, seconds, error }) => {
      if (error) return worker.terminate().then(() => reject(new Error(error)));
      pieces[title] = { ...piece, source: source(title), draft };
      const triangles = piece.index.length / 3;
      total += triangles;
      console.log(`  ${title.padEnd(16)} ${String(Math.round(triangles)).padStart(7)} triangles  ${seconds.toFixed(1)} s`);
      next();
    });
    worker.on('error', reject);
    next();
  }))).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
  const ordered = Object.fromEntries(Object.keys(sculpts).filter((title) => pieces[title]).map((title) => [title, pieces[title]]));
  const size = (write(ordered) / 1048576).toFixed(1);
  const coarse = Object.values(ordered).filter((piece) => piece.draft).length;
  console.log(`${name}: ${Object.keys(ordered).length} pieces, ${count} new, ${size} MB${coarse ? ` (${coarse} still coarse: add --full or build without --draft for the film)` : ''}`);
} else {
  parentPort.on('message', (title) => {
    const started = performance.now();
    try {
      parentPort.postMessage({ title, piece: build(sculpts[title], title), seconds: (performance.now() - started) / 1000 });
    } catch (error) {
      parentPort.postMessage({ title, error: error.message });
    }
  });
}
