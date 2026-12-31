// Save the images embedded in a GLB file, so a character's colour atlas can
// be looked at and repainted. Reads the model, writes only into the output folder.
// Usage: node tools/extract_textures.mjs path/to/model.glb path/to/output-folder

import path from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const [file, outDir] = process.argv.slice(2);
if (!file || !outDir) throw new Error('Usage: node tools/extract_textures.mjs model.glb output-folder');

const data = readFileSync(file);
if (data.toString('latin1', 0, 4) !== 'glTF') throw new Error('Not a GLB file');
const jsonLength = data.readUInt32LE(12);
const gltf = JSON.parse(data.toString('utf8', 20, 20 + jsonLength));
const binStart = 20 + jsonLength + 8;

mkdirSync(outDir, { recursive: true });
(gltf.images || []).forEach((image, i) => {
  if (image.bufferView === undefined) return;
  const view = gltf.bufferViews[image.bufferView];
  const start = binStart + (view.byteOffset || 0);
  const ext = image.mimeType === 'image/jpeg' ? 'jpg' : 'png';
  const name = `${(image.name || `image${i}`).replace(/[^\w.-]+/g, '_')}.${ext}`;
  writeFileSync(path.join(outDir, name), data.subarray(start, start + view.byteLength));
  console.log(`${name}  ${view.byteLength} bytes`);
});
