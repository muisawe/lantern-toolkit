// Report what is inside glTF / GLB character files: size, triangles, rig,
// animations, face shapes and materials. Reads files only; no dependencies.
// Usage: node tools/inspect_glb.mjs path/to/a.glb path/to/b.gltf ...

import path from 'node:path';
import { readFileSync, statSync } from 'node:fs';

function load(file) {
  const data = readFileSync(file);
  if (data.toString('latin1', 0, 4) === 'glTF') {
    const jsonLength = data.readUInt32LE(12);
    return JSON.parse(data.toString('utf8', 20, 20 + jsonLength));
  }
  return JSON.parse(data.toString('utf8'));
}

export function inspect(file) {
  const gltf = load(file);
  const accessors = gltf.accessors || [];
  let triangles = 0;
  let vertices = 0;
  let primitives = 0;
  const morphs = new Set();
  for (const mesh of gltf.meshes || []) {
    for (const name of (mesh.extras && mesh.extras.targetNames) || []) morphs.add(name);
    for (const primitive of mesh.primitives || []) {
      primitives += 1;
      const position = accessors[primitive.attributes.POSITION];
      vertices += position ? position.count : 0;
      const count = primitive.indices !== undefined ? accessors[primitive.indices].count : position ? position.count : 0;
      triangles += Math.floor(count / 3);
      if (primitive.targets && !morphs.size) for (let i = 0; i < primitive.targets.length; i++) morphs.add(`target${i}`);
    }
  }
  const nodes = gltf.nodes || [];
  const skins = (gltf.skins || []).map((skin) => skin.joints.length);
  const bones = (gltf.skins || []).flatMap((skin) => skin.joints.map((j) => nodes[j].name || ''));
  const animations = (gltf.animations || []).map((a) => a.name || '(unnamed)');
  const materials = (gltf.materials || []).map((m) => {
    const pbr = m.pbrMetallicRoughness || {};
    const color = pbr.baseColorFactor ? pbr.baseColorFactor.slice(0, 3).map((v) => v.toFixed(2)).join(',') : '';
    return `${m.name || '(unnamed)'}${pbr.baseColorTexture ? ' [texture]' : color ? ` [${color}]` : ''}`;
  });
  return {
    file: path.basename(file),
    sizeKB: Math.round(statSync(file).size / 1024),
    generator: (gltf.asset && gltf.asset.generator) || '',
    meshes: (gltf.meshes || []).length,
    meshNames: (gltf.meshes || []).map((m) => m.name || '(unnamed)'),
    primitives,
    triangles,
    vertices,
    bones: skins.reduce((a, b) => a + b, 0),
    boneNames: bones,
    animations,
    morphTargets: [...morphs],
    materials,
    textures: (gltf.images || []).length,
    extensions: gltf.extensionsUsed || [],
  };
}

if (process.argv[1] && process.argv[1].endsWith('inspect_glb.mjs')) {
  const short = (list, n) => (list.length > n ? `${list.slice(0, n).join(', ')} ... (+${list.length - n})` : list.join(', ') || 'none');
  for (const file of process.argv.slice(2)) {
    const r = inspect(file);
    console.log(`\n== ${file}`);
    console.log(`size ${r.sizeKB} KB | meshes ${r.meshes} | triangles ${r.triangles} | vertices ${r.vertices} | bones ${r.bones} | textures ${r.textures}`);
    console.log(`mesh names: ${short(r.meshNames, 14)}`);
    console.log(`animations (${r.animations.length}): ${short(r.animations, 30)}`);
    console.log(`face shapes (${r.morphTargets.length}): ${short(r.morphTargets, 20)}`);
    console.log(`materials (${r.materials.length}): ${short(r.materials, 14)}`);
    console.log(`bones: ${short(r.boneNames, 70)}`);
    if (r.extensions.length) console.log(`extensions: ${r.extensions.join(', ')}`);
    if (r.generator) console.log(`made with: ${r.generator}`);
  }
}
