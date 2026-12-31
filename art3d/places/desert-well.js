//
// Beside it lies the wet mud the dog eats, and the stones next to it are splashed:
//   p.mud    Object3D on the ground: position, rotation.y, visible. Its long side
//            is along x (about 0.62 x 0.42 m); the paw prints lead away toward +x,
//            which is the dog's side. It lies flat, so keep it off the dunes.
//   p.damp   the splashes on the lowest stones. They turn to face p.mud by
//            themselves, wherever it is put. Set visible with p.mud.
//   p.wayside  a heap of way stones and a few tufts beside the road. Off unless the film shows it.
//   p.footprints  the man's prints along the path, up to the well. Off by default:
//            set visible, or give a camera footprints: true.
import { THREE, mesh, painted, rng } from '/engine3d/kit.js';
import { Place } from '/engine3d/place.js';
import { sand } from '/engine3d/surface.js';

// Flat where people act and all the way to the camera; dunes rise behind them.
const dunes = (x, z) => {
  const back = Math.min(1, Math.max(0, (-1.6 - z) / 7));
  const side = Math.min(1, Math.max(0, (Math.abs(x) - 2.2) / 5)) * Math.min(1, Math.max(0, (2.5 - z) / 3));
  return Math.max(back, side) * (0.42 + 0.36 * Math.sin(x * 0.42 + z * 0.2 + 0.6) + 0.2 * Math.sin(x * 0.83 - z * 0.35));
};

export const MARKS = {
  traveller: { at: [0.44, 0, 0.75], turn: -30, tall: 1.08 },
  road: { at: [0.1, 0, -0.2], turn: 14, tall: 1.08 },
  dog: { at: [-0.02, 0, 1.35], turn: -58, tall: 0.42, color: '#7A5A44' },
  mud: { at: [-0.16, 0, 1.0], turn: 0 },
};

// The page's window shows x 62-1018 and y 596-1796 of the picture. Act inside
// x 74-888 and y 608-1248: the app covers what is lower.
export const CAMERAS = {
  well: { at: [0, 1.05, 9.1], look: [0, 0.62, 0.7], lens: 28, sun: [[800, 690]], who: { traveller: 'stand-in', dog: 'stand-in' } },
  prints: { at: [-4.2, 0.72, 5.4], look: [0.35, 0.86, -1.4], lens: 28, picture: { brush: 0.55 }, hide: ['well', 'palm-trunk', 'palm-crown', 'shrub'], who: { road: 'stand-in' }, footprints: true },
  road: { at: [0.35, 0.62, 10.4], look: [0.12, 0.92, -0.2], lens: 28, sun: [[770, 700]], who: { road: 'stand-in' } },
  mouth: { at: [0.5, 1.9, 5.2], look: [-0.36, 0.05, 0.42], lens: 28, who: { dog: 'stand-in' }, marks: { dog: { at: [0.05, 0, 0.86], turn: -80, tall: 0.42, color: '#7A5A44' } } },
  // The end of the story: the far bushes and rocks, and then the palms.
  after: { at: [-1.55, 0.8, 7.3], look: [0.3, 0.56, 0.95], lens: 28, who: { road: 'stand-in' }, marks: { road: { at: [0.9, 0, 0.9], turn: 60, tall: 1.08 } } },
  every: { at: [-0.15, 0.7, 6.4], look: [-0.15, 0.62, 0.9], lens: 28, sun: [[790, 640]] },
  // The dog eats the mud: as the film shows it, and from low down.
  eating: { at: [-0.01, 2.1, 7.4], look: [-0.32, 0.45, 0.6], lens: 28, picture: { brush: 0.55 }, hide: ['palm-trunk', 'palm-crown'], who: { dog: 'mud' }, marks: { dog: { at: [0.12, 0, 0.92], turn: -76 } } },
  mud: { at: [0.9, 0.62, 4.4], look: [0, 0.18, 0.95], lens: 28, picture: { brush: 0.55 }, who: { dog: 'mud' }, marks: { dog: { at: [0.12, 0, 0.92], turn: -76 } } },
};

// ------------------------------------------------------------------ the wet mud
// Look at it with picture: { brush: 0.55 } on the camera: the full brush turns its
// paw prints into little blocks.
// The painted sheet, in metres round the middle of the patch. It reaches further
// to +x than the mud itself, for the prints that lead away.
const SHEET = { x0: -0.52, x1: 0.64, z0: -0.42, z1: 0.42 };
const PER_METRE = 1000;
// Never the same radius all round: a puddle is not an ellipse.
const outline = (a, seed) => 1 + 0.11 * Math.sin(2 * a + seed) + 0.09 * Math.sin(3 * a + seed * 2.3) + 0.05 * Math.sin(5 * a + seed * 4.1) + 0.025 * Math.sin(9 * a + seed);
// rough: how far the outline wanders from an ellipse. A large patch takes little,
// or one side comes out straight, as if it had been cut off.
const blob = (c, x, z, rx, rz, seed, turn = 0, rough = 1) => {
  c.beginPath();
  for (let i = 0; i <= 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    const k = 1 + (outline(a, seed) - 1) * rough;
    const [u, v] = [Math.cos(a) * rx * k, Math.sin(a) * rz * k];
    const [px, pz] = [x + u * Math.cos(turn) - v * Math.sin(turn), z + u * Math.sin(turn) + v * Math.cos(turn)];
    c[i ? 'lineTo' : 'moveTo']((px - SHEET.x0) * PER_METRE, (pz - SHEET.z0) * PER_METRE);
  }
  c.closePath();
};
const sheet = (draw) => painted(Math.round((SHEET.x1 - SHEET.x0) * PER_METRE), Math.round((SHEET.z1 - SHEET.z0) * PER_METRE), draw);
const soft = (c, px, color, draw) => {
  c.save();
  c.filter = `blur(${px}px)`;
  c.fillStyle = color;
  draw();
  c.fill();
  c.restore();
};
// One paw: a broad pad and four toes, pointing toward -x (the way the dog came).
const paw = (c, x, z, turn, size, color) => {
  c.save();
  c.translate((x - SHEET.x0) * PER_METRE, (z - SHEET.z0) * PER_METRE);
  // Drawn long toward the camera: seen from this low, the ground is squeezed.
  c.scale(1, 1.55);
  c.rotate(turn);
  const s = size * PER_METRE;
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(0.17 * s, 0, 0.27 * s, 0.31 * s, 0, 0, 6.29);
  c.fill();
  for (const [u, v] of [[-0.13, -0.38], [-0.37, -0.14], [-0.37, 0.14], [-0.13, 0.38]]) {
    c.beginPath();
    c.ellipse(u * s, v * s, 0.15 * s, 0.12 * s, 0, 0, 6.29);
    c.fill();
  }
  c.restore();
};
// How the mud lies: one thick wet mass that swells here and there. Each swell: where, how far
// across, how deep, and how strongly its wet top shines. Lumps in it, painted or real, were taken
// for pebbles, and a child asks why the dog eats stones; long folds were taken for wood.
// The light on it is warm and thin, the colour of the sand: anything pale or blue that mirrors the
// sky is taken for water, and then the child asks why the dog is thirsty beside it.
const SWELLS = [
  [-0.09, -0.125, 0.13, 0.052, 0], [0.12, -0.115, 0.12, 0.055, 0], [-0.2, -0.035, 0.1, 0.068, 1], [0.0, -0.03, 0.12, 0.06, 0.8],
  [0.19, 0.02, 0.09, 0.06, 0], [-0.12, 0.06, 0.13, 0.066, 0.95], [0.06, 0.1, 0.13, 0.062, 1], [-0.06, 0.15, 0.12, 0.045, 0],
];

const mudColour = () => sheet((c) => {
  const random = rng(31);
  const at = (x, z) => [(x - SHEET.x0) * PER_METRE, (z - SHEET.z0) * PER_METRE];
  // A short stroke that bends: the dog's tongue, or the lit top of a wet ridge.
  const lick = (x, z, long, bend, turn, wide, color, blur = 2) => {
    c.save();
    c.filter = `blur(${blur}px)`;
    c.strokeStyle = color;
    c.lineWidth = wide * PER_METRE;
    c.lineCap = 'round';
    const [dx, dz] = [(Math.cos(turn) * long) / 2, (Math.sin(turn) * long) / 2];
    c.beginPath();
    c.moveTo(...at(x - dx, z - dz));
    c.quadraticCurveTo(...at(x - Math.sin(turn) * bend, z + Math.cos(turn) * bend), ...at(x + dx, z + dz));
    c.stroke();
    c.restore();
  };
  // Damp sand going out into dry sand, and the mud itself with a clear edge.
  // Round bulges along the rim make it irregular without any straight side.
  const BULGES = [[-0.2, 0.085, 0.085, 0.07], [-0.205, -0.08, 0.08, 0.062], [0.09, -0.14, 0.1, 0.066], [0.02, 0.15, 0.11, 0.06], [0.2, 0.03, 0.085, 0.08]];
  const patch = (grow, color, blur, rx, rz) => {
    soft(c, blur, color, () => blob(c, -0.008, 0, rx, rz, 2.1, 0, 0.4));
    for (const [i, [x, z, a, b]] of BULGES.entries()) soft(c, blur, color, () => blob(c, x, z, a + grow, b + grow, i * 1.9, 0, 0.5));
  };
  patch(0.052, 'rgba(160,108,64,0.6)', 20, 0.33, 0.258);
  patch(0.022, 'rgba(120,78,44,0.92)', 7, 0.3, 0.228);
  patch(0, '#5E3A21', 3, 0.272, 0.2);
  c.save();
  blob(c, -0.01, 0, 0.275, 0.202, 2.1, 0, 0.4);
  c.clip();
  soft(c, 14, 'rgba(70,41,22,0.9)', () => blob(c, -0.01, -0.01, 0.25, 0.175, 2.1));
  for (const [i, [x, z, wide, deep]] of SWELLS.entries()) {
    soft(c, 13, 'rgba(38,20,9,0.7)', () => blob(c, x + 0.006, z + deep * 0.4, wide * 0.94, deep * 0.86, i * 1.7, 0, 0.5));
    soft(c, 12, '#6A442B', () => blob(c, x, z, wide * 0.88, deep * 0.8, i * 1.7, 0, 0.5));
    soft(c, 14, 'rgba(138,94,60,0.7)', () => blob(c, x - wide * 0.08, z - deep * 0.22, wide * 0.6, deep * 0.4, i * 2.3, 0, 0.5));
  }
  // Wet light on the tops: one bent stroke, and a dot behind it.
  for (const [x, z, wide, deep, shines] of SWELLS) if (shines) {
    lick(x - wide * 0.22, z - deep * 0.2, wide * 0.6, -0.016, -0.05, 0.014, `rgba(244,214,172,${0.88 * shines})`, 3);
    lick(x + wide * 0.32, z - deep * 0.2, wide * 0.08, 0, 0, 0.013, `rgba(244,214,172,${0.75 * shines})`, 3);
  }
  // Where the tongue has been: scoops in the earth, dark, with a low brown edge.
  for (const [x, z, long, bend, turn] of [[0.085, 0.052, 0.12, 0.034, -0.25], [0.05, 0.004, 0.09, 0.026, -0.4], [-0.02, -0.05, 0.1, -0.02, 0.1]]) {
    lick(x, z - 0.012, long, bend, turn, 0.028, 'rgba(30,14,6,0.92)', 2);
    lick(x, z + 0.012, long * 0.6, bend, turn, 0.008, 'rgba(112,74,44,0.7)');
  }
  c.restore();
  // Prints pressed in: deep and wet on the dog's side, then damp ones leading off.
  // Big and few: the brush turns small marks into crumbs. The near lip of each
  // catches the sun, so they are dents and not black spots.
  const print = (x, z, turn, size, lip, hole) => {
    paw(c, x + 0.004, z + 0.008, turn, size * 1.08, lip);
    paw(c, x, z, turn, size, hole);
  };
  for (const [x, z, turn, size] of [[0.19, 0.078, 0.1, 0.096], [0.18, -0.105, -0.25, 0.08], [0.19, 0.228, 0.3, 0.088]]) print(x, z, turn, size, 'rgba(116,76,44,0.8)', '#321A0C');
  for (const [i, [x, z, turn]] of [[0.345, 0.11, 0.15], [0.44, 0.23, 0.38], [0.525, 0.11, 0.25]].entries()) print(x, z, turn, 0.094 - i * 0.004, `rgba(196,146,94,${0.8 - i * 0.14})`, `rgba(108,68,36,${0.95 - i * 0.12})`);
  // A few drops flung out.
  for (let i = 0; i < 9; i++) {
    const a = 1.2 + 0.62 * i + 0.3 * random();
    const k = 1.14 + 0.16 * random();
    const r = 0.012 + 0.008 * random();
    soft(c, 2, 'rgba(112,72,40,0.82)', () => blob(c, Math.cos(a) * 0.29 * k, Math.sin(a) * 0.215 * k, r * 1.3, r * 0.9, i + 3, a));
  }
});

function wetMud() {
  const mud = new THREE.Group();
  mud.name = 'mud';
  mud.scale.set(1.18, 1, 1.18); // large enough to read as earth on a phone
  const [wide, deep] = [SHEET.x1 - SHEET.x0, SHEET.z1 - SHEET.z0];
  // Transparent and writing no depth: its soft edge melts into the sand, and the
  // contact shadow of whoever stands in it still lies on top.
  const flat = new THREE.MeshStandardMaterial({ map: mudColour(), roughness: 1, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, envMapIntensity: 0.15 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(wide, deep).rotateX(-Math.PI / 2), flat);
  ground.position.set((SHEET.x0 + SHEET.x1) / 2, 0.0025, (SHEET.z0 + SHEET.z1) / 2);
  ground.receiveShadow = true;
  mud.add(ground);
  return mud;
}

// Dark splashes on the stones next to the mud: the well's own surface once more,
// seen only where it is wet. It turns to where the mud lies each time it is drawn.
function splashes(well, mud) {
  const map = painted(1024, 128, (c, w, h) => {
    // Across: the whole way round the well. Up: 0 to 0.2 m.
    c.filter = 'blur(1px)';
    // A wet foot that has soaked up the stones in round tongues, highest where it
    // faces the mud. Each entry: across, how high it reaches, half its width.
    const tongues = [[-0.13, 0.05, 0.03], [-0.095, 0.085, 0.022], [-0.062, 0.066, 0.026], [-0.028, 0.122, 0.022], [0.006, 0.08, 0.028], [0.04, 0.108, 0.02], [0.072, 0.07, 0.026], [0.103, 0.092, 0.018], [0.132, 0.045, 0.026]];
    c.fillStyle = 'rgba(84,62,43,0.8)'; // wet earth: any redder and it is taken for blood
    c.beginPath();
    c.moveTo(w * 0.34, h);
    for (let i = 0; i <= 200; i++) {
      const u = -0.16 + (0.32 * i) / 200;
      const up = Math.max(0.016, ...tongues.map(([at, high, wide]) => high * Math.max(0, 1 - ((u - at) / wide) ** 2) ** 0.5));
      c.lineTo(w * (0.5 + u), h * (1 - (1.22 * up * Math.min(1, (0.16 - Math.abs(u)) / 0.04)) / 0.2));
    }
    c.lineTo(w * 0.66, h);
    c.fill();
    // Drops that flew higher: each one drawn out along the way it flew.
    for (const [u, y, r, lean] of [[-0.104, 0.108, 0.014, -0.7], [-0.047, 0.108, 0.018, -0.25], [0.022, 0.125, 0.02, 0.15], [0.052, 0.148, 0.01, 0.25], [0.076, 0.118, 0.016, 0.45]]) {
      c.fillStyle = 'rgba(78,57,40,0.86)';
      for (const [dx, dy, k] of [[0, 0, 1], [lean * r * 1.15, r * 1.1, 0.55]]) {
        c.beginPath();
        c.ellipse(w * (0.5 + u) + dx * (w / 3.14), h * (1 - (y + dy) / 0.2), k * r * (w / 3.14), k * r * 1.2 * (h / 0.2), lean, 0, 6.29);
        c.fill();
      }
    }
  });
  const aim = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.9, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAim = aim;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOwn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOwn;\nuniform float uAim;').replace('#include <map_fragment>', `
	vec2 at = vec2( fract( ( atan( vOwn.x, vOwn.z ) - uAim ) / 6.2831853 + 0.5 ), clamp( vOwn.y / 0.2, 0.0, 1.0 ) );
	diffuseColor *= textureGrad( map, at, vec2( 0.002, 0.0 ), vec2( 0.0, 0.01 ) );
	if ( diffuseColor.a < 0.01 || vOwn.y > 0.19 || length( vOwn.xz ) < 0.47 ) discard;`);
  };
  material.customProgramCacheKey = () => 'well-splashes';
  const o = new THREE.Mesh(well.geometry, material);
  o.name = 'damp';
  o.receiveShadow = true;
  const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
  o.onBeforeRender = () => {
    // At the puddle, a little to -x of the middle: the dog stands on the other side.
    well.worldToLocal(mud.localToWorld(a.set(-0.22, 0, 0)));
    well.worldToLocal(o.getWorldPosition(b));
    aim.value = Math.atan2(a.x - b.x, a.z - b.z);
  };
  well.add(o);
  return o;
}

// The man's prints along the trodden way, one foot after the other.
function footprints(p) {
  const map = painted(128, 256, (c, w, h) => {
    const sole = (dx, dy, color) => {
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(w / 2 + dx, h * 0.34 + dy, w * 0.27, h * 0.21, 0, 0, 6.29);
      c.ellipse(w / 2 + dx, h * 0.74 + dy, w * 0.2, h * 0.13, 0, 0, 6.29);
      c.fill();
    };
    c.filter = 'blur(2px)';
    sole(0, -10, 'rgba(255,240,200,0.75)');
    sole(0, 0, 'rgba(120,74,34,0.96)');
  });
  const material = new THREE.MeshStandardMaterial({ map, roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const group = new THREE.Group();
  group.name = 'footprints';
  const way = (z) => 0.35 + 0.85 * Math.sin(0.42 * z + 0.4); // the middle of the path, as in ground()
  for (let i = 0; i < 18; i++) {
    const z = -3.4 + i * 0.22;
    const turn = Math.atan(0.357 * Math.cos(0.42 * z + 0.4));
    const side = i % 2 ? 1 : -1;
    const x = way(z) + side * 0.085;
    const o = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.32).rotateX(-Math.PI / 2).rotateY(Math.PI), material);
    o.position.set(x, p.height(x, z) + 0.005, z);
    // Laid on the slope where the dunes begin, or the sand swallows them.
    const e = 0.08;
    const normal = new THREE.Vector3(p.height(x - e, z) - p.height(x + e, z), 2 * e, p.height(x, z - e) - p.height(x, z + e)).normalize();
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn + side * 0.08));
    o.receiveShadow = true;
    group.add(o);
  }
  group.visible = false;
  p.scene.add(group);
  return group;
}

export default async function desertWell({ scene, renderer, light = 'noon' } = {}) {
  const p = new Place({ scene, renderer, light, world: 'story', focus: [0, 0, 0.8] });
  await p.load('desert-well');
  p.ground(sand(p.air, { color: '#E8C98A', deep: '#C9955A', path: { x: 0.35, sway: 0.85, bend: 0.42, turn: 0.4, width: 0.5 } }), { size: 60, at: [0, 0, -14], relief: dunes });
  p.distance({ kind: 'hills', from: 26, high: 0.42 });

  const well = p.put('well', { on: [-0.55, 0.45], turn: 20 });
  p.mud = wetMud();
  p.mud.position.set(MARKS.mud.at[0], p.height(MARKS.mud.at[0], MARKS.mud.at[2]), MARKS.mud.at[2]);
  p.scene.add(p.mud);
  p.damp = splashes(well, p.mud);
  p.footprints = footprints(p);
  // What a walker passes on the long road: a heap of stones that marks the way, and tufts.
  p.wayside = new THREE.Group();
  p.wayside.visible = false;
  p.scene.add(p.wayside);
  const beside = (name, x, z, scale, turn, up = 0) => p.put(name, { at: [x, p.height(x, z) + up, z], scale, turn, parent: p.wayside });
  beside('rock-tall', -0.42, -1.45, 0.34, 30).scale.y = 0.95; // the milestone halfway, which he walks past: slim and upright
  for (const [x, z, scale] of [[0.62, -2.6, 0.55], [-0.75, -4.2, 0.8], [1.25, -3.6, 0.6], [1.36, 0.8, 0.36]]) beside('shrub', x, z, scale, 70 * z);
  // Stones along both edges, so that the road is seen winding away to the horizon.
  for (let i = 0; i < 44; i++) {
    const [z, side] = [1.6 - 0.36 * i - 0.1 * (i % 3), i % 2 ? 1 : -1];
    beside('pebble', 0.35 + 0.85 * Math.sin(0.42 * z + 0.4) + side * (0.52 + 0.06 * (i % 5)), z, 0.55 + 0.12 * (i % 4), 97 * i);
  }
  // A camera that asks for the prints gets them; the next camera without them does not.
  const shot = p.shot.bind(p);
  let asked = false;
  p.shot = (view, opts) => {
    const s = shot(view, opts);
    const reset = () => {
      s.reset();
      if (view.footprints || asked) p.footprints.visible = !!view.footprints;
      asked = !!view.footprints;
    };
    return { ...s, reset };
  };
  // Far enough and small enough for their crowns to be inside the window.
  // The middle one stands right of where people act: left of it its crown sat on the man's turban like a hat.
  // The nearest and the one on the left have names of their own, for the one camera that has to leave them out.
  const [near, left] = ['near-palm', 'left-palm'].map((name) => Object.assign(new THREE.Group(), { name }));
  p.scene.add(near, left);
  p.palms = [[-1.3, -5.6, 0.51, 0], [0.9, -8.4, 0.55, 160], [-2.3, -9.6, 0.58, 60]].map(([x, z, scale, turn], i) => {
    const parent = [near, p.scene, left][i];
    p.put('palm-trunk', { on: [x, z], scale, turn, parent });
    return p.put('palm-crown', { on: [x, z], scale, turn, parent });
  });
  p.put('rock', { on: [1.35, -0.7], turn: 30 });
  p.put('rock-tall', { on: [1.72, -0.5], turn: 100, scale: 0.8 });
  p.put('shrub', { on: [1.05, -0.35], scale: 0.7 });
  // Small things spread about, away from where people act and walk.
  const clear = [[0, 0.9, 1.35], [0.1, -0.2, 0.8], [0.1, 4, 1.4]];
  p.scatter('pebble', { count: 26, area: [-3.4, 3.4, -4, 3.4], clear, scale: [0.3, 0.8] });
  p.scatter(['rock', 'rock-tall', 'shrub'], { count: 12, area: [-6, 6, -11, -3.5], clear, scale: [0.6, 1.3], seed: 5, sink: 0.05 });
  return p;
}
