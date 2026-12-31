// The family courtyard at dusk: a thick plaster wall with a lit window and an
// open door, a fig tree over the rug, a built-in bench with the things of the
// day still on it. Nearly every home scene happens here.
//
// The wall is a cool plum so that warm faces stand out, the only strong light is
// the lantern, and the family sits on a wine-red rug: Boy keeps the blue.

import { THREE, box } from '/engine3d/kit.js';
import { Place } from '/engine3d/place.js';
import { plaster, rug, tiles } from '/engine3d/surface.js';

const WALL_Z = -1.9;
const RUG = { at: [0.1, 1.75], size: [3, 2] };

// Where people belong. The lantern stands in the middle, where all eyes meet.
export const MARKS = {
  elder: { at: [0, 0.022, 1.12], turn: 0 },
  girl: { at: [-0.45, 0.022, 1.8], turn: 24 },
  boy: { at: [0.45, 0.022, 1.84], turn: -22 },
  cat: { at: [0.2, 0.022, 2.26], turn: -34 },
  table: { at: [-0.04, 0.022, 1.88] },
  door: { at: [0.9, 0, -1.2], turn: 0 },
  bench: { at: [-0.2, 0.34, -1.32], turn: 0 },
};

// Framed for captions at y 400-540 and the action between y 560 and 1248.
// who and marks: the people that shot is for, when it is not the whole family.
export const CAMERAS = {
  family: { at: [0.115, 1.0, 7.3], look: [0.115, 0.42, 1.6], lens: 28 },
  wide: { at: [2.1, 1.25, 7.6], look: [0.06, 0.54, 0.6], lens: 34 },
  ground: { at: [-0.5, 0.44, 4.3], look: [0.12, 0.27, 1.4], lens: 32, who: { boy: 'prone', cat: 'walk' }, marks: { table: null, boy: { at: [0.05, 0.022, 1.7], turn: -20 }, cat: { at: [0.46, 0.022, 1.05], turn: -52 } } },
  // Elder close, as he tells: the figs stand in the corner above him.
  teller: { at: [0.03, 0.9, 4.1], look: [0.03, 0.715, 1.12], lens: 28, who: { elder: 'tell' } },
  door: { at: [-0.6, 0.85, 3.6], look: [0.75, 0.62, -1.8], lens: 34, who: { elder: 'stand' }, marks: { elder: { at: [0.9, 0, -1.2], turn: -14 } } },
};

// Today's figs still on the tree. They hang low in the front of the crown, on a
// short stalk, with leaves behind them: a fig seen against the wall floats. The
// place for each is found on the crown itself, and they are its children, so they
// sway with it.
function hangFigs(tree, crown) {
  const skin = new THREE.MeshStandardMaterial({ color: '#784263', roughness: 0.55 });
  const wood = new THREE.MeshStandardMaterial({ color: '#6E8040', roughness: 0.8 });
  // A fig, narrow at the stalk and full below. Its top is at y 0.
  const shape = new THREE.LatheGeometry(new THREE.SplineCurve([[0.001, -0.128], [0.034, -0.122], [0.056, -0.094], [0.052, -0.062], [0.028, -0.034], [0.016, -0.012], [0.001, 0]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(32), 24);
  const stalk = new THREE.CylinderGeometry(0.009, 0.012, 0.05, 10).translate(0, 0.018, -0.008).rotateX(-0.3);
  tree.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const back = new THREE.Vector3(0, 0, -1);
  for (const [x, up, size] of [[0.3, 0.3, 1], [0.66, 0.24, 0.92], [0.95, 0.33, 0.95], [-0.35, 0.27, 0.9]]) {
    // The lowest leaves at this x, seen from the front; the fig hangs a little above.
    let hit = null;
    for (let y = 1.2; y < 2.2 && !hit; y += 0.02) {
      ray.set(tree.localToWorld(new THREE.Vector3(x, y, 3)), back);
      if (ray.intersectObject(crown, true).length) {
        ray.set(tree.localToWorld(new THREE.Vector3(x, y + up, 3)), back);
        [hit] = ray.intersectObject(crown, true);
      }
    }
    if (!hit) continue;
    const fig = new THREE.Group();
    fig.position.copy(crown.worldToLocal(hit.point.clone()));
    fig.position.z += 0.05;
    fig.scale.setScalar(size);
    for (const [geometry, material] of [[shape, skin], [stalk, wood]]) {
      const o = new THREE.Mesh(geometry, material);
      o.castShadow = true;
      fig.add(o);
    }
    crown.add(fig);
  }
}

export default async function courtyard({ scene, renderer, light = 'dusk' } = {}) {
  const day = light === 'day';
  const p = new Place({
    scene, renderer, light, focus: [0, 0, 1.8],
    air: { leaves: day ? 0.75 : 0.55, leavesFrom: [0.9, -1.2], haze: 1, shadeColor: day ? '#A9B6C9' : '#9C9CDA' },
  });
  await p.load('courtyard');

  p.ground(tiles(p.air, { color: day ? '#CF7A55' : '#C0644A' }));
  const walls = plaster(p.air, { vertexColors: true });
  const bay = (name, x) => p.put(name, { at: [x, 0, WALL_Z - 0.2], material: walls });
  bay('wall-window', -0.9);
  bay('wall-door', 0.9);
  bay('wall-niche', 2.7);
  for (const x of [-2.7, -4.5, -6.3, 4.5, 6.3]) bay('wall', x);

  // Light in the house. The doorway is brighter than the wall, so it frames a
  // head; its top is dark, because the captions stand in front of it.
  p.lit(0.62, 1.0, [-0.9, 0.87, WALL_Z - 0.26], day ? [[0, '#5E7F96'], [0.34, '#86AFC4'], [1, '#8FC3D6']] : [[0, '#6E4350'], [0.3, '#9C6048'], [0.55, '#F2B85E'], [1, '#FFB04D']]);
  p.lit(0.8, 1.3, [0.9, 0.62, WALL_Z - 0.3], day ? [[0, '#4F6650'], [0.4, '#6F8A6A'], [1, '#5E7A5A']] : [[0, '#6E4350'], [0.18, '#A0644C'], [0.42, '#FFD39A'], [1, '#E39A5C']]);
  const bar = new THREE.MeshStandardMaterial({ color: '#6E4A36', roughness: 0.8 });
  for (const x of [-0.14, 0, 0.14]) box(0.028, 0.88, 0.028, 0.01, bar, { parent: p.scene, pos: [-0.9 + x, 0.85, WALL_Z - 0.06], cast: false });
  for (const y of [0.7, 0.98]) box(0.55, 0.028, 0.028, 0.01, bar, { parent: p.scene, pos: [-0.9, y, WALL_Z - 0.06], cast: false });
  if (!day) {
    const spill = new THREE.PointLight('#FFB04D', 2.2, 5, 1.7);
    spill.position.set(-0.9, 0.9, WALL_Z + 0.7);
    p.scene.add(spill);
  }

  // The fig tree leans in over the family.
  const tree = new THREE.Group();
  tree.position.set(-1.62, 0, -1.2);
  p.scene.add(tree);
  p.put('fig-trunk', { parent: tree });
  p.crown = p.put('fig-crown', { parent: tree });
  hangFigs(tree, p.crown);

  // Who lives here: water, today's figs, plants that somebody waters.
  p.put('bench', { at: [0.1, 0, -1.4] });
  // Bright things stay out of the space behind the heads.
  p.put('jug', { at: [-1.28, 0.34, -1.36], turn: 25 });
  p.put('basket', { at: [1.36, 0.34, -1.34] });
  p.put('figs', { at: [1.36, 0.385, -1.34] });
  p.put('jar', { at: [2.02, 0, -1.42], turn: -20 });
  p.put('step', { at: [0.9, 0, -1.56] });
  for (const [x, z, s, turn] of [[2.62, -1.36, 1.15, 0], [-2.55, -1.3, 1.0, 80]]) {
    p.put('planter', { at: [x, 0, z], scale: s });
    p.put('plant', { at: [x, 0.2 * s, z], scale: s * 1.15, turn });
  }

  box(RUG.size[0], 0.022, RUG.size[1], 0.011, rug(p.air, RUG), { parent: p.scene, pos: [RUG.at[0], 0.011, RUG.at[1]], cast: false });
  p.marks.plane.position.y = 0.0265;
  p.distance({ kind: 'roofs' });
  return p;
}
