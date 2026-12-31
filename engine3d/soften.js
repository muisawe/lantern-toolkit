// Turn an outside CC0 model into one of ours.
//
// The model is read as a solid, its edges are rounded and thickened like clay,
// it is meshed again, and its colours are laid back on, recoloured to our
// palette if asked. The result is an ordinary piece for a place's sculpt file,
// so it gets the same baked shade as everything we sculpt ourselves:
//
//   import { soften } from '../../engine3d/soften.js';
//   export default {
//     kettle: soften('models/cc0/tiny-treats-kitchen/kettle.gltf', { height: 0.22, round: 0.01, recolor: { '#6fa8dc': '#C9794E' } }),
//   };
//
// It refuses a file whose folder has no CC0 record in models/SOURCES.md. Files
// of the shared library (assets/models/) need theirs in assets/catalog.json.
// Look at a model first with: node tools/soften.mjs <file>
//
// Runs in node only.

import path from 'node:path';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { tone } from './paint.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ------------------------------------------------------------------ the licence comes first
export function licensed(file) {
  // The shared library records every file with its licence and its fingerprint.
  if (path.dirname(file) === path.join(ROOT, 'assets', 'models')) {
    const name = path.basename(file);
    const record = JSON.parse(readFileSync(path.join(ROOT, 'assets', 'catalog.json'), 'utf8')).models.find((m) => path.basename(m.file) === name);
    if (!record) throw new Error(`assets/catalog.json has no record for ${name} yet, so its licence is not known. Without one it may not be used.`);
    if (!record.own && !/^CC0\b/.test(record.licence ?? '')) throw new Error(`${name} is recorded as "${record.licence}", not CC0.`);
    if (record.sha256?.[name] !== createHash('sha256').update(readFileSync(file)).digest('hex')) throw new Error(`${name} is not the file that was recorded: its fingerprint is different.`);
    return true;
  }
  const inside = path.relative(path.join(ROOT, 'models'), file);
  const [shelf, pack] = inside.split(path.sep);
  if (inside.startsWith('..') || !pack || pack === path.basename(file)) throw new Error(`Keep an outside model in its pack's folder, models/cc0/<pack>/, with a record in models/SOURCES.md: ${file}`);
  // The part of the record that names the pack's folder must say CC0.
  const parts = readFileSync(path.join(ROOT, 'models', 'SOURCES.md'), 'utf8').split(/\n(?=#{2,3} )|\n(?=\| )/);
  if (parts.some((p) => p.includes(`${shelf}/${pack}`) && /CC0|public domain/i.test(p))) return true;
  throw new Error(`No CC0 record for ${shelf}/${pack} in models/SOURCES.md. Add the folder, its author, page, licence words and date first. Without a CC0 licence it may not be used at all.`);
}

// ------------------------------------------------------------------ pictures and models
function png(data) {
  let p = 8;
  let head;
  let palette;
  let clear;
  const parts = [];
  while (p < data.length) {
    const n = data.readUInt32BE(p);
    const type = data.toString('latin1', p + 4, p + 8);
    const body = data.subarray(p + 8, p + 8 + n);
    if (type === 'IHDR') head = { w: body.readUInt32BE(0), h: body.readUInt32BE(4), bits: body[8], kind: body[9], laced: body[12] };
    if (type === 'PLTE') palette = body;
    if (type === 'tRNS') clear = body;
    if (type === 'IDAT') parts.push(body);
    p += 12 + n;
  }
  if (head.bits !== 8 || head.laced) return null;
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[head.kind];
  const raw = inflateSync(Buffer.concat(parts));
  const line = head.w * channels;
  const out = new Uint8Array(head.w * head.h * 4);
  let before = new Uint8Array(line);
  for (let y = 0; y < head.h; y++) {
    const filter = raw[y * (line + 1)];
    const row = Uint8Array.from(raw.subarray(y * (line + 1) + 1, (y + 1) * (line + 1)));
    for (let i = 0; i < line; i++) {
      const a = i >= channels ? row[i - channels] : 0;
      const b = before[i];
      const c = i >= channels ? before[i - channels] : 0;
      const guess = a + b - c;
      const [pa, pb, pc] = [Math.abs(guess - a), Math.abs(guess - b), Math.abs(guess - c)];
      row[i] += [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
    }
    for (let x = 0; x < head.w; x++) {
      const s = x * channels;
      const o = (y * head.w + x) * 4;
      const [r, g, b] = head.kind === 3 ? palette.subarray(row[s] * 3, row[s] * 3 + 3) : channels < 3 ? [row[s], row[s], row[s]] : [row[s], row[s + 1], row[s + 2]];
      out.set([r, g, b, head.kind === 3 ? (clear?.[row[s]] ?? 255) : channels === 4 ? row[s + 3] : channels === 2 ? row[s + 1] : 255], o);
    }
    before = row;
  }
  return { w: head.w, h: head.h, data: out };
}

function read(file) {
  const raw = readFileSync(file);
  let json;
  let own;
  if (raw.toString('latin1', 0, 4) === 'glTF') {
    const n = raw.readUInt32LE(12);
    json = JSON.parse(raw.toString('utf8', 20, 20 + n));
    own = raw.subarray(28 + n);
  } else json = JSON.parse(raw.toString('utf8'));
  const near = (uri) => (uri.startsWith('data:') ? Buffer.from(uri.split(',')[1], 'base64') : readFileSync(path.join(path.dirname(file), decodeURIComponent(uri))));
  const buffers = json.buffers.map((b) => (b.uri ? near(b.uri) : own));
  const get = (i) => {
    const a = json.accessors[i];
    const v = json.bufferViews[a.bufferView];
    const [T, size] = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] }[a.componentType];
    const wide = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const step = v.byteStride || size * wide;
    const from = buffers[v.buffer].byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out = new Float64Array(a.count * wide);
    const source = buffers[v.buffer].buffer;
    const most = { 5121: 255, 5123: 65535 }[a.componentType];
    for (let k = 0; k < a.count; k++) {
      const piece = new T(source.slice(from + k * step, from + k * step + size * wide));
      for (let d = 0; d < wide; d++) out[k * wide + d] = a.normalized ? piece[d] / most : piece[d];
    }
    return { data: out, wide, count: a.count };
  };
  const images = (json.images ?? []).map((image) => {
    let bytes = image.uri ? near(image.uri) : (() => {
      const v = json.bufferViews[image.bufferView];
      return buffers[v.buffer].subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    })();
    if (bytes.toString('latin1', 1, 4) === 'PNG') {
      const decoded = png(bytes);
      if (decoded) return decoded;
    }
    if (!image.uri || image.uri.startsWith('data:')) return null;
    // Anything else is converted by macOS first.
    const temp = path.join(path.dirname(file), `.${path.basename(image.uri)}.png`);
    execFileSync('sips', ['-s', 'format', 'png', path.join(path.dirname(file), decodeURIComponent(image.uri)), '--out', temp], { stdio: 'ignore' });
    bytes = readFileSync(temp);
    return png(bytes);
  });

  // Every triangle in the model's own space, with a colour at each corner.
  const corners = [];
  const colors = [];
  const visit = (index, parent) => {
    const node = json.nodes[index];
    const here = new THREE.Matrix4();
    if (node.matrix) here.fromArray(node.matrix);
    else here.compose(new THREE.Vector3(...(node.translation ?? [0, 0, 0])), new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1])), new THREE.Vector3(...(node.scale ?? [1, 1, 1])));
    here.premultiply(parent);
    if (node.mesh !== undefined)
      for (const part of json.meshes[node.mesh].primitives) {
        if ((part.mode ?? 4) !== 4) continue;
        const position = get(part.attributes.POSITION);
        const uv = part.attributes.TEXCOORD_0 !== undefined ? get(part.attributes.TEXCOORD_0) : null;
        const tint = part.attributes.COLOR_0 !== undefined ? get(part.attributes.COLOR_0) : null;
        const material = json.materials?.[part.material]?.pbrMetallicRoughness ?? {};
        const factor = material.baseColorFactor ?? [1, 1, 1, 1];
        const picture = material.baseColorTexture ? images[json.textures[material.baseColorTexture.index].source] : null;
        const order = part.indices !== undefined ? get(part.indices).data : Float64Array.from({ length: position.count }, (_, i) => i);
        const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        const p = new THREE.Vector3();
        for (const i of order) {
          p.fromArray(position.data, i * 3).applyMatrix4(here);
          corners.push(p.x, p.y, p.z);
          const c = [factor[0], factor[1], factor[2]];
          if (picture && uv) {
            const x = Math.min(picture.w - 1, Math.floor((((uv.data[i * 2] % 1) + 1) % 1) * picture.w));
            const y = Math.min(picture.h - 1, Math.floor((((uv.data[i * 2 + 1] % 1) + 1) % 1) * picture.h));
            for (let d = 0; d < 3; d++) c[d] *= linear(picture.data[(y * picture.w + x) * 4 + d] / 255);
          }
          if (tint) for (let d = 0; d < 3; d++) c[d] *= tint.data[i * tint.wide + d];
          colors.push(...c);
        }
      }
    for (const child of node.children ?? []) visit(child, here);
  };
  for (const root of json.scenes[json.scene ?? 0].nodes) visit(root, new THREE.Matrix4());
  return { corners: Float64Array.from(corners), colors: Float64Array.from(colors) };
}

const hexOf = (c) => `#${c.map((v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))).toString(16).padStart(2, '0')).join('')}`;
const oklab = ([r, g, b]) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};

const fromOklab = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => Math.min(1, Math.max(0, v)));
};

// The model's main colours by area, for choosing what to recolour.
export function inspect(file) {
  const full = path.resolve(ROOT, file);
  const { corners, colors } = read(full);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  corners.forEach((v, i) => {
    lo[i % 3] = Math.min(lo[i % 3], v);
    hi[i % 3] = Math.max(hi[i % 3], v);
  });
  const groups = [];
  let whole = 0;
  for (let t = 0; t < corners.length; t += 9) {
    const [a, b, c] = [0, 3, 6].map((o) => new THREE.Vector3().fromArray(corners, t + o));
    const area = b.sub(a).cross(c.sub(a)).length() / 2;
    const color = [0, 1, 2].map((d) => (colors[t + d] + colors[t + 3 + d] + colors[t + 6 + d]) / 3);
    const place = oklab(color);
    whole += area;
    const same = groups.find((g) => Math.hypot(...g.place.map((v, d) => v - place[d])) < 0.07);
    if (same) {
      same.color = same.color.map((v, d) => (v * same.area + color[d] * area) / (same.area + area));
      same.area += area;
    } else groups.push({ place, color, area });
  }
  return { triangles: corners.length / 9, size: hi.map((v, i) => v - lo[i]), colors: groups.sort((a, b) => b.area - a.area).map((g) => ({ hex: hexOf(g.color), share: g.area / whole })) };
}

// ------------------------------------------------------------------ softening
// height  in metres on the set; or scale to multiply its own size
// round   how far edges are softened, in metres
// thick   grows the whole shape a little; thin sheets (leaves, cloth) become this thick
// recolor { '#old': '#new' } matched to the nearest of the model's main colours
// turn    degrees around the upright, applied first
// cell    size of our mesh; detail: grid lines along its longest side
export function soften(file, { height, scale, round = 0.012, thick = 0.006, recolor = {}, turn = 0, cell, detail = 112, shade = '#5E4A6C', reach, strength } = {}) {
  const full = path.resolve(ROOT, file);
  if (!existsSync(full)) throw new Error(`No such model: ${file}`);
  licensed(full);
  let ready = null;

  function prepare() {
    const { corners, colors } = read(full);
    const spin = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(turn));
    const v = new THREE.Vector3();
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < corners.length; i += 3) {
      v.fromArray(corners, i).applyMatrix4(spin).toArray(corners, i);
      for (let d = 0; d < 3; d++) {
        lo[d] = Math.min(lo[d], corners[i + d]);
        hi[d] = Math.max(hi[d], corners[i + d]);
      }
    }
    // Stand it on the floor, centred.
    const k = height ? height / (hi[1] - lo[1]) : scale ?? 1;
    const middle = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
    for (let i = 0; i < corners.length; i++) corners[i] = (corners[i] - middle[i % 3]) * k;
    const size = hi.map((h, d) => (h - lo[d]) * k);

    const pad = round * 3 + thick + 0.01;
    const h = Math.max((Math.max(...size) + pad * 2) / detail, round / 3);
    const origin = [-size[0] / 2 - pad, -pad, -size[2] / 2 - pad];
    const n = size.map((s) => Math.ceil((s + pad * 2) / h) + 1);
    const total = n[0] * n[1] * n[2];
    if (total > 1.6e7) throw new Error(`${file}: ${n.join(' x ')} is too fine a grid. Lower detail or raise round.`);
    const at = (x, y, z) => x + n[0] * (y + n[1] * z);
    const T = corners.length / 9;

    // The model's separate parts: closed solids, solids whose underside was left
    // out (common in game models), and open sheets such as leaves and cloth.
    const key = (i) => `${Math.round(corners[i] / (h * 0.02))},${Math.round(corners[i + 1] / (h * 0.02))},${Math.round(corners[i + 2] / (h * 0.02))}`;
    const names = new Map();
    const id = new Int32Array(T * 3);
    for (let i = 0; i < T * 3; i++) {
      const name = key(i * 3);
      if (!names.has(name)) names.set(name, names.size);
      id[i] = names.get(name);
    }
    const parent = Int32Array.from({ length: names.size }, (_, i) => i);
    const find = (i) => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]];
      return i;
    };
    const edges = new Map();
    for (let t = 0; t < T; t++)
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
        const [p, q] = [id[t * 3 + a], id[t * 3 + b]];
        if (p === q) continue;
        parent[find(p)] = find(q);
        const e = p < q ? p * 1e7 + q : q * 1e7 + p;
        const seen = edges.get(e) ?? { count: 0, y: 0 };
        seen.count++;
        seen.y = Math.max(corners[(t * 3 + a) * 3 + 1], corners[(t * 3 + b) * 3 + 1]);
        edges.set(e, seen);
      }
    const pieces = new Map();
    const pieceOf = (t) => {
      const g = find(id[t * 3]);
      if (!pieces.has(g)) pieces.set(g, { all: 0, loose: 0, low: Infinity, high: -Infinity, looseTop: -Infinity, columns: new Map() });
      return pieces.get(g);
    };
    for (let t = 0; t < T; t++) {
      const s = pieceOf(t);
      for (let c = 0; c < 3; c++) {
        s.low = Math.min(s.low, corners[t * 9 + c * 3 + 1]);
        s.high = Math.max(s.high, corners[t * 9 + c * 3 + 1]);
      }
    }
    for (const [e, { count, y }] of edges) {
      const s = pieces.get(find(Math.floor(e / 1e7)));
      if (!s) continue;
      s.all++;
      if (count % 2) {
        s.loose++;
        s.looseTop = Math.max(s.looseTop, y);
      }
    }
    for (const s of pieces.values()) s.solid = s.loose / Math.max(1, s.all) <= 0.02 || (s.high - s.low > h * 4 && s.looseTop < s.low + (s.high - s.low) * 0.03 + h * 0.5);

    // Distance to the nearest triangle around the surface: solids and sheets apart.
    const band = Math.max(round * 2.5 + thick, h * 3);
    const body = new Float32Array(total).fill(1e3);
    const cloth = new Float32Array(total).fill(1e3);
    const nearest = new Int32Array(total).fill(-1);
    const best = new Float32Array(total).fill(1e3);
    const tri = new THREE.Triangle();
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    let sheets = 0;
    for (let t = 0; t < T; t++) {
      tri.a.fromArray(corners, t * 9);
      tri.b.fromArray(corners, t * 9 + 3);
      tri.c.fromArray(corners, t * 9 + 6);
      if (tri.getArea() < 1e-12) continue;
      const piece = pieceOf(t);
      const own = piece.solid ? body : cloth;
      if (!piece.solid) sheets++;
      const box = [0, 1, 2].map((d) => {
        const c = [corners[t * 9 + d], corners[t * 9 + 3 + d], corners[t * 9 + 6 + d]];
        return [Math.max(0, Math.floor((Math.min(...c) - band - origin[d]) / h)), Math.min(n[d] - 1, Math.ceil((Math.max(...c) + band - origin[d]) / h))];
      });
      for (let z = box[2][0]; z <= box[2][1]; z++)
        for (let y = box[1][0]; y <= box[1][1]; y++)
          for (let x = box[0][0]; x <= box[0][1]; x++) {
            p.set(origin[0] + x * h, origin[1] + y * h, origin[2] + z * h);
            tri.closestPointToPoint(p, q);
            const d = p.distanceTo(q);
            const o = at(x, y, z);
            if (d < own[o]) own[o] = d;
            if (d < best[o]) {
              best[o] = d;
              nearest[o] = t;
            }
          }
      if (!piece.solid) continue;
      // Where upright lines pass through this part. Slightly off the grid, so a
      // line never runs exactly along an edge.
      const [ax, az, bx, bz, cx, cz] = [tri.a.x, tri.a.z, tri.b.x, tri.b.z, tri.c.x, tri.c.z];
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(area) < 1e-14) continue;
      const x0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - origin[0]) / h - 1));
      const x1 = Math.min(n[0] - 1, Math.floor((Math.max(ax, bx, cx) - origin[0]) / h + 1));
      const z0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - origin[2]) / h - 1));
      const z1 = Math.min(n[2] - 1, Math.floor((Math.max(az, bz, cz) - origin[2]) / h + 1));
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const px = origin[0] + x * h + h * 0.00137;
          const pz = origin[2] + z * h + h * 0.00291;
          const u = ((bx - px) * (cz - pz) - (cx - px) * (bz - pz)) / area;
          const w = ((cx - px) * (az - pz) - (ax - px) * (cz - pz)) / area;
          const s = 1 - u - w;
          if (u < 0 || w < 0 || s < 0) continue;
          const column = x + n[0] * z;
          if (!piece.columns.has(column)) piece.columns.set(column, []);
          piece.columns.get(column).push(u * tri.a.y + w * tri.b.y + s * tri.c.y);
        }
    }
    // Carry the distances on to the rest of the grid, so that creases can be
    // told from open space.
    const sides = [];
    for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (c * 9 + b * 3 + a < 0) sides.push([a, b, c, h * Math.hypot(a, b, c)]);
    for (const field of sheets ? [body, cloth] : [body])
      for (const way of [1, -1])
        for (let k = 0; k < n[2]; k++)
          for (let j = 0; j < n[1]; j++)
            for (let i = 0; i < n[0]; i++) {
              const [x, y, z] = way > 0 ? [i, j, k] : [n[0] - 1 - i, n[1] - 1 - j, n[2] - 1 - k];
              const o = at(x, y, z);
              let least = field[o];
              for (const [a, b, c, d] of sides) {
                const [u, v, w] = [x + a * way, y + b * way, z + c * way];
                if (u < 0 || v < 0 || w < 0 || u >= n[0] || v >= n[1] || w >= n[2]) continue;
                const other = field[at(u, v, w)] + d;
                if (other < least) least = other;
              }
              field[o] = least;
            }
    // Inside a solid: between the first and second crossing from above, and so
    // on. A last one alone goes down to the missing underside.
    const within = new Uint8Array(total);
    for (const piece of pieces.values())
      for (const [column, list] of piece.columns) {
        list.sort((a, b) => b - a);
        for (let i = 0; i < list.length; i += 2) {
          const top = list[i];
          const bottom = list[i + 1] ?? piece.low;
          const y0 = Math.max(0, Math.ceil((bottom - origin[1]) / h));
          const y1 = Math.min(n[1] - 1, Math.floor((top - origin[1]) / h));
          for (let y = y0; y <= y1; y++) within[at(column % n[0], y, Math.floor(column / n[0]))] = 1;
        }
      }
    for (let o = 0; o < total; o++) if (within[o]) body[o] *= -1;

    // Round every edge: blur the distances along each axis, three times.
    const reachCells = Math.max(1, Math.round((round / h) * 0.8));
    let from = body;
    let to = new Float32Array(total);
    for (let again = 0; again < 3; again++)
      for (const [step, count] of [[1, n[0]], [n[0], n[1]], [n[0] * n[1], n[2]]]) {
        for (let o = 0; o < total; o++) {
          const place = Math.floor(o / step) % count;
          let sum = 0;
          let w = 0;
          for (let r = Math.max(-reachCells, -place); r <= reachCells && place + r < count; r++) {
            sum += from[o + r * step];
            w++;
          }
          to[o] = sum / w;
        }
        [from, to] = [to, from];
      }
    // Sheets get their thickness instead; that alone rounds their edges.
    const smooth = from;
    const skin = Math.max(thick, h * 1.3);
    if (sheets)
      for (let o = 0; o < total; o++) {
        const [a, b] = [smooth[o] - thick, cloth[o] - skin];
        const k = Math.max(0, round - Math.abs(a - b));
        smooth[o] = Math.min(a, b) - (k * k) / (4 * round) + thick;
      }

    // Main colours, and what each becomes.
    const { colors: main } = inspect(file);
    const change = Object.entries(recolor).map(([old, fresh]) => ({ place: oklab(tone(old)), to: oklab(tone(fresh)) }));
    const anchors = main.slice(0, 14).map(({ hex }) => {
      const c = tone(hex);
      const place = oklab(c);
      let best = null;
      for (const r of change) {
        const d = Math.hypot(...r.place.map((x, i) => x - place[i]));
        if (d < 0.14 && (!best || d < best.d)) best = { d, ...r, from: r.place };
      }
      return { place, change: best };
    });
    return { corners, colors, origin, h, n, at, smooth, nearest, anchors, size };
  }
  const data = () => (ready ??= prepare());

  // Smooth lookup between grid points, so the surface shows no steps.
  const shape = (x, y, z) => {
    const { origin, h, n, smooth } = data();
    const g = [(x - origin[0]) / h, (y - origin[1]) / h, (z - origin[2]) / h];
    let outside = 0;
    for (let d = 0; d < 3; d++) {
      const c = Math.min(n[d] - 2.01, Math.max(1.01, g[d]));
      outside += ((g[d] - c) * h) ** 2;
      g[d] = c;
    }
    const i = g.map((v) => Math.round(v));
    const w = g.map((v, d) => {
      const t = v - i[d];
      return [0.5 * (0.5 - t) ** 2, 0.75 - t * t, 0.5 * (0.5 + t) ** 2];
    });
    let sum = 0;
    for (let c = 0; c < 3; c++)
      for (let b = 0; b < 3; b++) {
        const o = i[0] - 1 + n[0] * (i[1] - 1 + b + n[1] * (i[2] - 1 + c));
        sum += w[2][c] * w[1][b] * (w[0][0] * smooth[o] + w[0][1] * smooth[o + 1] + w[0][2] * smooth[o + 2]);
      }
    return sum + Math.sqrt(outside) - thick;
  };

  const tri = new THREE.Triangle();
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const bary = new THREE.Vector3();
  const paint = (x, y, z) => {
    const { corners, colors, origin, h, n, at, nearest, anchors } = data();
    const g = [x, y, z].map((v, d) => Math.min(n[d] - 1, Math.max(0, Math.round((v - origin[d]) / h))));
    const tried = new Set();
    let t = -1;
    let least = Infinity;
    p.set(x, y, z);
    for (let r = 1; r < 5 && t < 0; r++)
      for (let c = -r; c <= r; c++)
        for (let b = -r; b <= r; b++)
          for (let a = -r; a <= r; a++) {
            const [i, j, k] = [g[0] + a, g[1] + b, g[2] + c];
            if (i < 0 || j < 0 || k < 0 || i >= n[0] || j >= n[1] || k >= n[2]) continue;
            const other = nearest[at(i, j, k)];
            if (other < 0 || tried.has(other)) continue;
            tried.add(other);
            tri.a.fromArray(corners, other * 9);
            tri.b.fromArray(corners, other * 9 + 3);
            tri.c.fromArray(corners, other * 9 + 6);
            tri.closestPointToPoint(p, q);
            const d = p.distanceToSquared(q);
            if (d < least) [least, t] = [d, other];
          }
    if (t < 0) return tone('#C9B59C');
    tri.a.fromArray(corners, t * 9);
    tri.b.fromArray(corners, t * 9 + 3);
    tri.c.fromArray(corners, t * 9 + 6);
    tri.closestPointToPoint(p, q);
    if (!tri.getBarycoord(q, bary)) bary.set(1 / 3, 1 / 3, 1 / 3);
    const color = [0, 1, 2].map((d) => bary.x * colors[t * 9 + d] + bary.y * colors[t * 9 + 3 + d] + bary.z * colors[t * 9 + 6 + d]);
    const place = oklab(color);
    let best = anchors[0];
    let far = Infinity;
    for (const a of anchors) {
      const d = Math.hypot(...a.place.map((v, i) => v - place[i]));
      if (d < far) [far, best] = [d, a];
    }
    // The new colour keeps the old one's lights and darks, but little of its tint.
    const change = best?.change;
    return change ? fromOklab(change.to.map((v, i) => v + (place[i] - change.from[i]) * (i ? 0.25 : 0.85))) : color;
  };
  const finest = () => cell ?? Math.max(0.0045, Math.max(...data().size) / 74);

  return {
    shape,
    paint,
    get bounds() {
      const { size } = data();
      const r = thick + round * 0.6 + 0.004;
      return [[-size[0] / 2 - r, -r, -size[2] / 2 - r], [size[0] / 2 + r, size[1] + r, size[2] / 2 + r]];
    },
    get cell() {
      return finest();
    },
    get reach() {
      return reach ?? Math.max(0.06, Math.max(...data().size) * 0.4);
    },
    feather: 4, // colours meet softly, as if painted by hand
    shade,
    strength,
  };
}
