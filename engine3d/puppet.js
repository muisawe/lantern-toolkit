// Characters assembled from rigged glTF parts.
//
// A puppet is one or more "layers". Each layer is a model file from which we
// show only some parts (say, the head of one character and the body of
// another). All layers share the same bone names, so one pose or animation
// drives them together and they read as a single character.
//
// Three kinds of change turn a base model into ours, all done at load time
// without touching the downloaded files:
//   paint  repaint cells of the colour atlas, per body part
//   cut    drop separate pieces of a part (a belt buckle, a strap, the eyebrows)
//   shape  scale bones (a bigger head for a child, a smaller one for an adult)

import { THREE } from './kit.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const loader = new GLTFLoader();
const files = new Map();

export function loadModel(url) {
  if (!files.has(url)) files.set(url, loader.loadAsync(url));
  return files.get(url);
}

const GRID = [8, 4]; // KayKit atlas: 8 columns by 4 rows of gradient cells
const repainted = new Map();

// paint: { "column,row": "#colour" | ["#top", "#bottom"] }
function repaint(texture, paint) {
  const key = texture.uuid + JSON.stringify(paint);
  if (repainted.has(key)) return repainted.get(key);
  const image = texture.image;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const w = canvas.width / GRID[0];
  const h = canvas.height / GRID[1];
  for (const [cell, colors] of Object.entries(paint)) {
    const [cx, cy] = cell.split(',').map(Number);
    const [top, bottom] = Array.isArray(colors) ? colors : [colors, colors];
    const gradient = ctx.createLinearGradient(0, cy * h, 0, (cy + 1) * h);
    gradient.addColorStop(0, top);
    gradient.addColorStop(1, bottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(cx * w, cy * h, w, h);
  }
  const out = new THREE.CanvasTexture(canvas);
  out.flipY = false;
  out.colorSpace = THREE.SRGBColorSpace;
  out.wrapS = texture.wrapS;
  out.wrapT = texture.wrapT;
  repainted.set(key, out);
  return out;
}

// Split a mesh into its separate pieces: groups of touching triangles that use
// the same atlas cell. Each piece reports its cell, triangle count, centre and
// size, measured in the space given by `matrix`.
function piecesOf(meshObject, matrix) {
  const geometry = meshObject.geometry;
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const index = geometry.index.array;
  const point = new THREE.Vector3();
  const where = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(matrix);
    where[i * 3] = point.x;
    where[i * 3 + 1] = point.y;
    where[i * 3 + 2] = point.z;
  }
  const raw = (i) => `${position.getX(i).toFixed(4)},${position.getY(i).toFixed(4)},${position.getZ(i).toFixed(4)}`;
  const cellOf = (i) => `${Math.floor(uv.getX(i) * GRID[0])},${Math.floor(uv.getY(i) * GRID[1])}`;
  const parent = new Map();
  const find = (k) => {
    while (parent.get(k) !== k) {
      parent.set(k, parent.get(parent.get(k)));
      k = parent.get(k);
    }
    return k;
  };
  const triangles = [];
  for (let t = 0; t < index.length; t += 3) {
    const cell = cellOf(index[t]);
    const keys = [0, 1, 2].map((n) => `${cell}|${raw(index[t + n])}`);
    for (const k of keys) if (!parent.has(k)) parent.set(k, k);
    parent.set(find(keys[0]), find(keys[1]));
    parent.set(find(keys[1]), find(keys[2]));
    triangles.push({ t, key: keys[0], cell });
  }
  const groups = new Map();
  for (const triangle of triangles) {
    const rootKey = find(triangle.key);
    let piece = groups.get(rootKey);
    if (!piece) {
      piece = { cell: triangle.cell, tris: 0, start: [], box: new THREE.Box3() };
      groups.set(rootKey, piece);
    }
    piece.tris += 1;
    piece.start.push(triangle.t);
    for (let n = 0; n < 3; n++) {
      const v = index[triangle.t + n];
      piece.box.expandByPoint(point.set(where[v * 3], where[v * 3 + 1], where[v * 3 + 2]));
    }
  }
  return [...groups.values()].map((piece) => ({
    ...piece,
    center: piece.box.getCenter(new THREE.Vector3()),
    size: piece.box.getSize(new THREE.Vector3()),
  }));
}

// Remove the pieces for which drop(piece) is true. The geometry is copied
// first, because clones of a model share one geometry.
function cutPieces(meshObject, pieces, drop) {
  const gone = new Set();
  for (const piece of pieces) if (drop(piece)) for (const t of piece.start) gone.add(t);
  if (!gone.size) return 0;
  const index = meshObject.geometry.index.array;
  const kept = [];
  for (let t = 0; t < index.length; t += 3) if (!gone.has(t)) kept.push(index[t], index[t + 1], index[t + 2]);
  const geometry = meshObject.geometry.clone();
  geometry.setIndex(kept);
  meshObject.geometry = geometry;
  return gone.size;
}

const forPart = (rules, name) => {
  const out = [];
  for (const [suffix, rule] of Object.entries(rules || {})) if (suffix === '*' || name.endsWith(suffix)) out.push(rule);
  return out;
};

// layers: [{ file, show, hide, paint, cut }]
//   show   keep only parts whose name ends with one of these
//   hide   drop parts whose name contains one of these
//   paint  { partEnding | '*': { cell: colour } }
//   cut    { partEnding | '*': (piece) => true to remove it }  (piece in model space)
export async function puppet(layers) {
  const root = new THREE.Group();
  const built = [];

  for (const layer of layers) {
    const gltf = await loadModel(layer.file);
    const scene = cloneSkinned(gltf.scene);
    scene.updateMatrixWorld(true);
    const bones = {};
    const parts = [];
    scene.traverse((object) => {
      if (object.isBone) bones[object.name] = object;
      if (!object.isMesh) return;
      const shown =
        (!layer.show || layer.show.some((name) => object.name.endsWith(name))) &&
        !(layer.hide || []).some((name) => object.name.includes(name));
      object.visible = shown;
      object.castShadow = shown;
      object.receiveShadow = true;
      object.frustumCulled = false;
      if (!shown) return;
      parts.push(object);

      const cuts = forPart(layer.cut, object.name);
      if (cuts.length) cutPieces(object, piecesOf(object, object.matrixWorld), (piece) => cuts.some((rule) => rule(piece)));

      const cells = Object.assign({}, ...forPart(layer.paint, object.name));
      object.material = object.material.clone();
      object.material.roughness = 0.82;
      object.material.metalness = 0;
      if (object.material.map && Object.keys(cells).length) object.material.map = repaint(object.material.map, cells);
    });
    root.add(scene);
    built.push({ scene, bones, parts, mixer: new THREE.AnimationMixer(scene) });
  }

  // A frame on the head with +y up and +z forward, whatever the bone's own
  // axes are. Our face, hats and glasses are attached to it.
  root.updateMatrixWorld(true);
  const headLayer = built.find((layer) => layer.parts.some((part) => part.name.endsWith('Head'))) || built[0];
  const headBone = headLayer.bones.head;
  const anchor = new THREE.Group();
  headBone.add(anchor);
  const boneQuat = headBone.getWorldQuaternion(new THREE.Quaternion());
  anchor.quaternion.copy(boneQuat.invert().multiply(root.getWorldQuaternion(new THREE.Quaternion())));
  anchor.updateMatrixWorld(true);

  // Measure the head in that frame.
  const headMesh = headLayer.parts.find((part) => part.name.endsWith('Head'));
  const toAnchor = anchor.matrixWorld.clone().invert().multiply(headMesh.matrixWorld);
  let headPieces = piecesOf(headMesh, toAnchor);
  const headIndex = Array.from(headMesh.geometry.index.array);
  const removedFromHead = new Set();
  const skull = headPieces.filter((piece) => piece.cell === '0,0').sort((a, b) => b.tris - a.tris)[0];
  const eyePieces = headPieces
    .filter((piece) => piece.cell === '2,0')
    .sort((a, b) => b.tris - a.tris)
    .slice(0, 2)
    .sort((a, b) => a.center.x - b.center.x);
  const radius = skull.size.clone().multiplyScalar(0.5);
  // The skull's triangles in head space, for looking up points on the face.
  const skullTriangles = [];
  {
    const position = headMesh.geometry.attributes.position;
    const index = headMesh.geometry.index.array;
    const corner = (i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(toAnchor);
    for (const t of skull.start) skullTriangles.push([corner(index[t]), corner(index[t + 1]), corner(index[t + 2])]);
  }

  const head = {
    anchor,
    skull: { center: skull.center, radius },
    eyes: eyePieces.map((piece) => ({ center: piece.center, size: piece.size, front: piece.box.max.z })),
    get pieces() {
      return headPieces;
    },
    // Point on the face: x and y measured from the middle of the head, in the
    // head's own units. The real surface of the head is looked up, so details
    // sit on the skin and not inside it. Returns the position and the outward
    // direction there.
    surface(x, y, lift = 0) {
      const px = skull.center.x + x;
      const py = skull.center.y + y;
      let bestZ = -Infinity;
      let bestNormal = null;
      for (const tri of skullTriangles) {
        const [a, b, c] = tri;
        const d = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
        if (Math.abs(d) < 1e-9) continue;
        const u = ((b.y - c.y) * (px - c.x) + (c.x - b.x) * (py - c.y)) / d;
        const v = ((c.y - a.y) * (px - c.x) + (a.x - c.x) * (py - c.y)) / d;
        const w = 1 - u - v;
        if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue;
        const z = u * a.z + v * b.z + w * c.z;
        if (z > bestZ) {
          bestZ = z;
          bestNormal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
        }
      }
      if (!bestNormal) {
        bestZ = skull.center.z + radius.z;
        bestNormal = new THREE.Vector3(0, 0, 1);
      }
      if (bestNormal.z < 0) bestNormal.negate();
      // Lean the direction toward straight ahead, so features face the viewer.
      const normal = bestNormal.add(new THREE.Vector3(0, 0, 1)).normalize();
      const p = new THREE.Vector3(px, py, bestZ).addScaledVector(normal, lift);
      return { p, normal };
    },
    // Remove pieces of the head for which drop(piece) is true (piece in head space).
    // May be called more than once: the index is rebuilt from the original each time.
    cut(drop) {
      for (const piece of headPieces) if (drop(piece)) for (const t of piece.start) removedFromHead.add(t);
      headPieces = headPieces.filter((piece) => !drop(piece));
      const kept = [];
      for (let t = 0; t < headIndex.length; t += 3) {
        if (!removedFromHead.has(t)) kept.push(headIndex[t], headIndex[t + 1], headIndex[t + 2]);
      }
      const geometry = headMesh.geometry.clone();
      geometry.setIndex(kept);
      headMesh.geometry = geometry;
    },
  };

  let shapes = {};
  const applyShape = () => {
    for (const [name, scale] of Object.entries(shapes)) {
      for (const bone of api.bones(name)) {
        if (Array.isArray(scale)) bone.scale.set(scale[0], scale[1], scale[2]);
        else bone.scale.setScalar(scale);
      }
    }
  };

  const api = {
    root,
    layers: built,
    head,
    // Bone names as in the model files ("handslot.r"). The loader drops the
    // dots, so both spellings are accepted here.
    bones(name) {
      const key = name.replace(/\./g, '');
      return built.map((layer) => layer.bones[key] || layer.bones[name]).filter(Boolean);
    },
    // Scale bones to change proportions: { head: 1.15, spine: [1, 1.1, 1] }.
    // Kept through every pose.
    shape(scales) {
      shapes = { ...shapes, ...scales };
      applyShape();
      return api;
    },
    // Put every layer in the same frame of an animation clip.
    pose(clip, time = 0) {
      for (const layer of built) {
        layer.mixer.stopAllAction();
        layer.mixer.clipAction(clip).play();
        layer.mixer.setTime(time);
      }
      applyShape();
    },
    // Add a rotation on top of the current pose (radians).
    turn(name, x = 0, y = 0, z = 0) {
      for (const bone of api.bones(name)) {
        bone.rotation.x += x;
        bone.rotation.y += y;
        bone.rotation.z += z;
      }
    },
    // Attach an object to the head frame (+y up, +z forward).
    wear(object) {
      anchor.add(object);
      return object;
    },
  };
  return api;
}
