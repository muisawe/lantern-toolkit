// A wide sea of soft dunes in a clear morning: rose and gold, blue in the
// with the letter toward green hills).
//
//   const p = await dunes({ scene, renderer });
//   const shot = p.shot(CAMERAS.far);          the camera stands still ...
//   in update(t):  p.run(t);                   ... and the land runs under him
//   in update(t):  p.run(null);                the land rests (every shot says one of the two)
//
// Why the land runs and not the camera: his drawings change 12 times a second.
// A camera that flew with him would move 24 times a second while he moves 12,
// and he would shake against the picture by about 60 pixels. Here he stays in
// one place and the land slides 24 (or 60) times a second: run() notes the
// speed, and the place reads the film's own clock each time it is drawn
// (globalThis.__film, set by montage/film.js; on a test page, the t of run()).
// The land repeats every PERIOD metres, so any second of the film gives a land
// without an end. The camera then does not move at all, which also keeps the
// montage's speed limit for cameras.
//
//   p.height(x, z)     the ground under a point, as it is drawn now
//   p.onRun.push(fn)   called after the land has moved (the bird's soft shadow)
//   p.green(true)      the far hills toward -z turn green (the camera `away` does it)
import { THREE, rng } from '/engine3d/kit.js';
import { Place } from '/engine3d/place.js';
import { surface, ink } from '/engine3d/surface.js';
import { behind } from '/montage/moves.js';

export const PERIOD = 18; // metres: after so far the land is the same again
export const SPEED = 0.85;

export const LIGHT = {
  sky: [[0, '#A8C2E6'], [0.3, '#C3D5EC'], [0.5, '#E9E2E4'], [0.62, '#F6E2D6'], [1, '#F6E2D6']],
  skyLight: 1,
  dome: ['#DCE4F4', '#DDA67C', 0.95],
  sun: ['#FFE0B8', 1.9, [-6, 4.2, 2.6]],
  key: ['#FFF1E2', 1.15, [-2.4, 3.2, 6]],
  fill: ['#E4ECFF', 0.5, [2.6, 0.8, 6]],
  room: { sky: '#C3D8F4', horizon: '#F8E0D0', ground: '#D9A67E', windows: [[-3, 5, 4, 3, 5, '#FFF1E0'], [4, 4, -3, 2.4, 3, '#DCE8FF']] }, roomLight: 0.6,
  rim: { color: '#FFEFD8', strength: 0.6, from: [-0.5, 0.65, -0.45] },
  haze: ['#F1DCD6', 8, 72], far: [],
  exposure: 1.0, picture: { castColour: 1.04, castLight: 1.02, setLight: 0.98, setColour: 0.97, glow: 0, from: 5, to: 30, blur: 0.65, ink: 0.55, brush: 1, clearSky: 1, vignette: 0.08 },
};

export const MARKS = {
  flier: { at: [0, 1.42, 0] },
};

// The page's window shows x 62-1018 and y 596-1796; heads within x 74-888, y 608-1248.
export const CAMERAS = {
  // Level with him, looking a little up, so that the horizon lies below his head.
  far: { at: [0.03, 1.25, 2.72], look: [0.03, 1.4, 0], lens: 28, focus: [0, 1.42, 0] },
  // Behind him and beside: he leaves toward the upper left, over green hills.
  away: { at: [0, 1.25, 3.0], look: [0, 1.5, -3.0], lens: 28, focus: [0.3, 1.2, 1.0], green: true },
};

// ------------------------------------------------------------------ the land
const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const TAU = Math.PI * 2;
const wave = (x, n, phase = 0) => Math.sin((TAU * n * x) / PERIOD + phase); // repeats with the land

// One row of dunes: a long gentle back, a crest, and a short steep face.
const profile = (f) => {
  const top = 0.7;
  if (f < top) return (f / top) ** 1.7;
  const u = (f - top) / (1 - top);
  return (1 - u) ** 1.5 * 0.93 + 0.07 * (1 - smooth(0, 1, u));
};
const row = (x, z, { n, gap, warp, seed }) => {
  // crests run slantwise: n whole crossings in one period
  const p = (n * x) / PERIOD + z / gap + warp * wave(x, 1, seed + z * 0.11) + 0.5 * warp * wave(x, 2, seed * 3 - z * 0.23);
  const f = p - Math.floor(p);
  const which = Math.floor(p);
  const tall = 0.72 + 0.28 * wave(x, 1, which * 2.4 + seed) * Math.cos(which * 1.7 + z * 0.05);
  return profile(f) * tall;
};
export const relief = (x, z) => {
  const near = row(x, z, { n: 3, gap: 3.4, warp: 0.34, seed: 1.2 });
  const small = row(x, z, { n: -5, gap: 2.1, warp: 0.25, seed: 4.1 });
  const big = row(x, z, { n: 1, gap: 13, warp: 0.3, seed: 2.6 });
  const far = smooth(-7, -24, z);
  const ground = 0.34 * near + 0.07 * small + far * 0.75 * big;
  // Right before the lens and at the very back it lies lower.
  return ground * (1 - 0.3 * smooth(-0.5, 2.5, z));
};

const SUN = new THREE.Vector3(-6, 3.0, 2.0).normalize(); // as the light stands, a little lower for long shadows

function land(air) {
  // Fine where the camera is near, coarse far away.
  const steps = (from, to, size) => {
    const list = [from];
    while (list[list.length - 1] < to) list.push(Math.min(to, list[list.length - 1] + size(list[list.length - 1])));
    return list;
  };
  const xs = steps(-72, 48, (x) => 0.075 + 0.012 * Math.max(0, Math.abs(x) - 7));
  const zs = steps(-72, 6, (z) => 0.075 + 0.009 * Math.max(0, -z - 5));
  const [nx, nz] = [xs.length, zs.length];
  const position = new Float32Array(nx * nz * 3);
  const normal = new Float32Array(nx * nz * 3);
  const color = new Float32Array(nx * nz * 3);
  const gold = new THREE.Color('#FBD48E');
  const rose = new THREE.Color('#F0A588');
  const shade = new THREE.Color('#8793C6');
  const hollow = new THREE.Color('#BE93A6');
  const c = new THREE.Color();
  const d = new THREE.Color();
  const n = new THREE.Vector3();
  const e = 0.05;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const [x, z] = [xs[i], zs[j]];
      const h = relief(x, z);
      const k = (j * nx + i) * 3;
      position.set([x, h, z], k);
      n.set(relief(x - e, z) - relief(x + e, z), 2 * e, relief(x, z - e) - relief(x, z + e)).normalize();
      normal.set([n.x, n.y, n.z], k);
      // Does a crest toward the sun throw its shadow here?
      let dark = 0;
      for (let s = 0.12; s < 2.6 && dark < 1; s *= 1.35) {
        const over = relief(x + SUN.x * s, z + SUN.z * s) - (h + SUN.y * s * 0.62);
        dark = Math.max(dark, smooth(-0.012, 0.03, over));
      }
      const facing = smooth(0.02, 0.44, n.dot(SUN));
      const lit = facing * (1 - 0.8 * dark);
      const patch = 0.5 + 0.3 * wave(x, 2, z * 0.31) + 0.2 * wave(x, 5, z * -0.57 + 2);
      c.copy(rose).lerp(gold, clamp(patch * 0.6 + 0.55 * smooth(0.25, 0.95, h / 0.4) + 0.1, 0, 1));
      d.copy(shade).lerp(hollow, smooth(0.1, 0.0, h));
      d.lerp(c, lit);
      color.set([d.r, d.g, d.b], k);
    }
  }
  const index = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let at = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      index.set([a, a + nx, a + 1, a + 1, a + nx, a + nx + 1], at);
      at += 6;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  // Ripples combed by the wind, near the lens only; they repeat with the land,
  // and ride with it (uRun is how far it has moved).
  const material = surface(air, 'dune-sand', `
	vec2 p = vec2( vWorld.x - uRun, vWorld.z );
	float a = 6.2831853 / ${PERIOD.toFixed(1)};
	float bend = sin( p.x * a * 4.0 + p.y * 1.3 ) * 1.4 + sin( p.x * a * 9.0 - p.y * 2.1 );
	float ripple = sin( p.y * 34.0 + p.x * a * 14.0 + bend * 2.2 );
	float near = 1.0 - smoothstep( 0.25, 1.4, fwidth( p.y * 34.0 ) );
	float drift = sin( p.x * a * 2.0 + p.y * 0.7 + 1.0 ) * sin( p.x * a * 3.0 - p.y * 1.9 );
	diffuseColor.rgb *= 1.0 + ${'0.045'} * ripple * near + 0.05 * drift;
	diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * ${ink('#FFE9D2')} * 1.12, 0.25 * smoothstep( 0.6, 1.0, ripple ) * near );`, { vertexColors: true, roughness: 1 });
  const run = { value: 0 };
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    before(shader);
    shader.uniforms.uRun = run;
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRun;');
  };
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'dunes';
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  return { mesh, run };
}

// ------------------------------------------------------------------ far hills
// Soft ridges all round, painted in the colour of the air; each layer paler.
function ridge({ radius, high, low, seed, top, foot, from = 0, to = TAU }) {
  const random = rng(seed);
  const bumps = Array.from({ length: 5 }, (_, i) => [3 + Math.floor(random() * 6) + i * 5, random() * TAU, 1 / (1 + i * 0.9)]);
  const n = Math.ceil((900 * (to - from)) / TAU);
  const position = [];
  const color = [];
  const index = [];
  const [a, b] = [new THREE.Color(top), new THREE.Color(foot)];
  const levels = 12;
  for (let i = 0; i <= n; i++) {
    const u = from + ((to - from) * i) / n;
    let h = 0;
    for (const [f, ph, amp] of bumps) h += amp * Math.abs(Math.sin((u * f) / 2 + ph));
    const ends = to - from < TAU ? smooth(0, 0.18, u - from) * smooth(0, 0.18, to - u) : 1;
    const tall = (low + (high - low) * clamp(h / 2.2, 0, 1)) * ends;
    for (let k = 0; k <= levels; k++) {
      const v = k / levels;
      const y = -0.3 + (tall + 0.3) * v;
      position.push(Math.sin(u) * radius, y, -Math.cos(u) * radius);
      const c = b.clone().lerp(a, smooth(0, 1, v) ** 0.8);
      color.push(c.r, c.g, c.b);
    }
    if (i) {
      for (let k = 0; k < levels; k++) {
        const p = (i - 1) * (levels + 1) + k;
        const q = i * (levels + 1) + k;
        index.push(p, q, p + 1, p + 1, q, q + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  mesh.name = 'far-hills';
  mesh.frustumCulled = false;
  return mesh;
}

export default async function dunes({ scene, renderer, light = LIGHT } = {}) {
  const p = new Place({ scene, renderer, light, world: 'story', focus: [0, 0, 0] });
  const ground = land(p.air);
  p.scene.add(ground.mesh);

  // Rose and lavender hills all round; green ones stand before them toward -z when asked.
  const hills = new THREE.Group();
  hills.name = 'hills';
  hills.add(ridge({ radius: 68, high: 3.3, low: 1.5, seed: 5, top: '#CDBBD4', foot: '#EFDAD6' }));
  hills.add(ridge({ radius: 60, high: 2.1, low: 0.8, seed: 9, top: '#C7A6BE', foot: '#EBD0CC' }));
  const green = new THREE.Group();
  green.name = 'green-hills';
  green.add(ridge({ radius: 56, high: 2.2, low: 1.3, seed: 21, top: '#7FAE86', foot: '#CFDCC0', from: -0.75, to: 0.55 }));
  green.add(ridge({ radius: 48, high: 1.4, low: 0.55, seed: 33, top: '#6E9A58', foot: '#C2C9A2', from: -0.6, to: 0.4 }));
  green.visible = false;
  p.scene.add(hills, green);
  p.green = (on) => { green.visible = !!on; };

  // ---------------------------------------------------------------- running
  p.onRun = [];
  p.offset = 0;
  let speed = 0;
  let clock = 0;
  const slide = () => {
    const t = speed ? (globalThis.__film?.master.time() ?? clock) : 0;
    const x = -((((t * speed) % PERIOD) + PERIOD) % PERIOD);
    p.offset = x;
    ground.mesh.position.x = x;
    ground.run.value = x;
    ground.mesh.updateMatrixWorld(true);
    for (const fn of p.onRun) fn();
  };
  p.run = (t, v = SPEED) => {
    speed = t === null || t === undefined ? 0 : v;
    clock = t ?? 0;
    slide();
  };
  p.relief = (x, z) => relief(x - p.offset, z);
  // Where his soft shadow falls: metres along x and z for each metre of height.
  // The morning sun stands a little behind the lens, so the shadow lies on the
  // dunes beyond him, where it is seen to run over them.
  p.shadowSlant = [0.6, -7.5];
  p.scene.onBeforeRender = () => slide();

  // The way he leaves in `away`, as seen by that camera: from near, lower
  // right, to a dot above the green hills at pixel (440, 1050). Take it with
  // bird.flying(t, { curve, k, byParam: true }): k in even steps of time then
  // shrinks him at one even rate, not fast at first.
  p.awayPath = (view = CAMERAS.away) => {
    const seen = { at: view.at, look: view.look, fov: view.lens ?? 28 };
    const way = [[[730, 1215], 2.3], [[610, 1140], 4.3], [[520, 1090], 8], [[468, 1062], 15], [[440, 1050], 28]];
    return new THREE.CatmullRomCurve3(way.map(([px, far]) => behind(seen, px, far)), false, 'centripetal');
  };

  // Every shot starts with the land at rest and the hills as its camera asks.
  const shot = p.shot.bind(p);
  p.shot = (view, opts) => {
    const s = shot(view, opts);
    const reset = () => {
      s.reset();
      p.green(view.green);
      p.run(null);
    };
    return { ...s, reset };
  };
  return p;
}
