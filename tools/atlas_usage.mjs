// For a character that is coloured from a palette atlas: list which colour
// swatches each mesh uses, how many triangles use each, and where on the body
// they sit. This is the map needed to repaint the character.
// Usage: node tools/atlas_usage.mjs model.glb [cellSizePx=16 | COLSxROWS]
//   16    square swatches of 16 px (Quaternius palette atlases)
//   8x4   a grid of 8 columns and 4 rows (KayKit gradient atlases)

import zlib from 'node:zlib';
import path from 'node:path';
import { readFileSync } from 'node:fs';

const [file, cellArg] = process.argv.slice(2);
if (!file) throw new Error('Usage: node tools/atlas_usage.mjs model.glb [cellSizePx]');
const GRID = /^\d+x\d+$/.test(cellArg || '') ? cellArg.split('x').map(Number) : null;
const CELL = GRID ? 0 : Number(cellArg || 16);

const data = readFileSync(file);
const jsonLength = data.readUInt32LE(12);
const gltf = JSON.parse(data.toString('utf8', 20, 20 + jsonLength));
const bin = data.subarray(20 + jsonLength + 8);

function accessor(index) {
  const a = gltf.accessors[index];
  const view = gltf.bufferViews[a.bufferView];
  const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const Type = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
  const bytes = Type.BYTES_PER_ELEMENT;
  const stride = view.byteStride || size * bytes;
  const start = (view.byteOffset || 0) + (a.byteOffset || 0);
  const out = new Type(a.count * size);
  const dv = new DataView(bin.buffer, bin.byteOffset + start);
  const read = { 5121: 'getUint8', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
  for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = dv[read](i * stride + k * bytes, true);
  return out;
}

// Minimal PNG reader: 8-bit, non-interlaced, RGB / RGBA / palette.
function png(buffer) {
  let p = 8;
  let width, height, type, palette;
  const chunks = [];
  while (p < buffer.length) {
    const length = buffer.readUInt32BE(p);
    const name = buffer.toString('latin1', p + 4, p + 8);
    const body = buffer.subarray(p + 8, p + 8 + length);
    if (name === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      type = body[9];
      if (body[8] !== 8 || body[12] !== 0) throw new Error('Unsupported PNG (needs 8-bit, non-interlaced)');
    } else if (name === 'PLTE') palette = body;
    else if (name === 'IDAT') chunks.push(body);
    p += 12 + length;
  }
  const channels = { 2: 3, 6: 4, 3: 1, 0: 1 }[type];
  const raw = zlib.inflateSync(Buffer.concat(chunks));
  const stride = width * channels;
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const value = raw[y * (stride + 1) + 1 + x];
      const a = x >= channels ? pixels[y * stride + x - channels] : 0;
      const b = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const c = x >= channels && y > 0 ? pixels[(y - 1) * stride + x - channels] : 0;
      let out = value;
      if (filter === 1) out += a;
      else if (filter === 2) out += b;
      else if (filter === 3) out += (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        out += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      pixels[y * stride + x] = out & 255;
    }
  }
  return {
    width,
    height,
    at(x, y) {
      const i = y * stride + x * channels;
      if (type === 3) return [palette[pixels[i] * 3], palette[pixels[i] * 3 + 1], palette[pixels[i] * 3 + 2]];
      if (type === 0) return [pixels[i], pixels[i], pixels[i]];
      return [pixels[i], pixels[i + 1], pixels[i + 2]];
    },
  };
}

const imageInfo = (gltf.images || [])[0];
let atlas = null;
if (imageInfo && imageInfo.bufferView !== undefined) {
  const view = gltf.bufferViews[imageInfo.bufferView];
  atlas = png(Buffer.from(bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength)));
} else if (imageInfo && imageInfo.uri && !imageInfo.uri.startsWith('data:')) {
  atlas = png(readFileSync(path.join(path.dirname(file), decodeURIComponent(imageInfo.uri))));
}
const size = atlas ? atlas.width : 512;
const cellW = GRID ? size / GRID[0] : CELL;
const cellH = GRID ? (atlas ? atlas.height : size) / GRID[1] : CELL;
const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();

for (const mesh of gltf.meshes || []) {
  const cells = new Map();
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const primitive of mesh.primitives) {
    if (primitive.attributes.TEXCOORD_0 === undefined) continue;
    const position = accessor(primitive.attributes.POSITION);
    const uv = accessor(primitive.attributes.TEXCOORD_0);
    const index = primitive.indices !== undefined ? accessor(primitive.indices) : Uint32Array.from({ length: position.length / 3 }, (_, i) => i);
    for (let t = 0; t < index.length; t += 3) {
      const corners = [index[t], index[t + 1], index[t + 2]];
      const u = corners.reduce((s, i) => s + uv[i * 2], 0) / 3;
      const v = corners.reduce((s, i) => s + uv[i * 2 + 1], 0) / 3;
      const cx = Math.floor(((((u % 1) + 1) % 1) * size) / cellW);
      const cy = Math.floor(((((v % 1) + 1) % 1) * (atlas ? atlas.height : size)) / cellH);
      const key = `${cx},${cy}`;
      const cell = cells.get(key) || { cx, cy, triangles: 0, yMin: Infinity, yMax: -Infinity, xAbs: 0 };
      for (const i of corners) {
        const y = position[i * 3 + 1];
        cell.yMin = Math.min(cell.yMin, y);
        cell.yMax = Math.max(cell.yMax, y);
        cell.xAbs += Math.abs(position[i * 3]) / 3;
        yMin = Math.min(yMin, y);
        yMax = Math.max(yMax, y);
      }
      cell.triangles += 1;
      cells.set(key, cell);
    }
  }
  if (!cells.size) continue;
  const span = yMax - yMin || 1;
  const pct = (y) => Math.round(((y - yMin) / span) * 100);
  console.log(`\n== mesh "${mesh.name}"  (height range in file units: ${yMin.toFixed(2)} to ${yMax.toFixed(2)})`);
  console.log('cell     colour    triangles  height band (0 = feet, 100 = top)');
  for (const cell of [...cells.values()].sort((a, b) => b.yMax - a.yMax)) {
    const color = atlas ? hex(atlas.at(Math.floor(cell.cx * cellW + cellW / 2), Math.floor(cell.cy * cellH + cellH / 2))) : '?';
    console.log(`${`${cell.cx},${cell.cy}`.padEnd(8)} ${color}   ${String(cell.triangles).padStart(6)}     ${String(pct(cell.yMin)).padStart(3)} to ${String(pct(cell.yMax)).padStart(3)}`);
  }
}
