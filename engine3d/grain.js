// What things are made of, seen from close by: threads, felt, leather, strands of hair, fur, skin.
//
// A material has a colour and a shine (look.js). Here it gets the small relief that lets the eye tell linen from
// plastic. Nothing is modelled and no colour changes: the relief leans the surface a little to and fro in the
// light, and its valleys are as much darker as its hills are lighter.
//
// It is laid out on the character's rest pose, so it stays on the cloth when the body moves. Where it
// becomes too small to draw it fades by itself (mipmaps), so nothing flickers from afar.
//
//   grain: { kind: 'weave', size: 0.012, deep: 1, tone: 1 }     in MATERIALS of a cast file, by part or by material
//   kind   weave    plain linen; size: the width of a thread, in rig units
//          twill    slanting ribs, thicker stuff
//          felt     pressed wool; size: the width of a hair
//          leather  size: a grain of it
//          strands  hair and beards, laid the way the locks run (flow.js); size: the width of a strand
//          fur      short and dense, laid the way an animal is stroked
//          skin     no relief: here a little more shine, there a little less
//   deep   1 is usual, 0 flat        tone   how much darker the valleys are, 1 is usual
//   grain: null  leaves the material smooth. ?plain in the address leaves all of them smooth (before and after).

import { THREE } from './kit.js';

export const plain = new URLSearchParams(globalThis.location?.search ?? '').has('plain');

const dice = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// ------------------------------------------------------------------ tiles
// A square that repeats without a seam. r, g: how it slopes to the right and up; b: its height, 0.5 on average.
const SIDE = 512;
function tile(height, steep) {
  const h = new Float32Array(SIDE * SIDE);
  height(h);
  let mean = 0;
  for (const v of h) mean += v;
  mean /= h.length;
  const data = new Uint8Array(SIDE * SIDE * 4);
  const at = (x, y) => h[((y + SIDE) % SIDE) * SIDE + ((x + SIDE) % SIDE)];
  const byte = (v) => Math.max(1, Math.min(255, Math.round(128 + 127 * v)));
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      const i = (y * SIDE + x) * 4;
      data[i] = byte((at(x + 1, y) - at(x - 1, y)) * steep);
      data[i + 1] = byte((at(x, y + 1) - at(x, y - 1)) * steep);
      data[i + 2] = byte((at(x, y) - mean) * 0.9);
      data[i + 3] = 255;
    }
  const map = new THREE.DataTexture(data, SIDE, SIDE, THREE.RGBAFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}

// Threads over and under each other. Each is a little thicker here and thinner there, and never quite straight.
const THREADS = 32;
function woven(h, over) {
  const roll = dice(7);
  const set = () => Array.from({ length: THREADS }, () => ({ thick: 0.86 + 0.24 * roll(), a: roll() * 6.283, b: roll() * 6.283, high: 0.9 + 0.2 * roll() }));
  const [warp, weft] = [set(), set()];
  const round = (d) => Math.sqrt(Math.max(0, 1 - d * d));
  const TAU = Math.PI * 2;
  const thread = (list, across, along, lift) => {
    // The nearest thread and its neighbour: they wander, so either may be on top here.
    let best = 0;
    const k = Math.floor(across);
    for (const i of [k - 1, k, k + 1]) {
      const t = list[((i % THREADS) + THREADS) % THREADS];
      const turn = (along / THREADS) * TAU;
      const middle = i + 0.5 + 0.07 * Math.sin(turn * 2 + t.a) + 0.05 * Math.sin(turn * 5 + t.b);
      const wide = 0.53 * t.thick * (1 + 0.12 * Math.sin(turn * 3 + t.b));
      best = Math.max(best, round((across - middle) / wide) * t.high * (0.3 + 0.7 * lift(i, along)));
    }
    return best;
  };
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      const [u, v] = [(x / SIDE) * THREADS, (y / SIDE) * THREADS];
      h[y * SIDE + x] = Math.max(thread(warp, u, v, (i, s) => over(i, s)), thread(weft, v, u, (i, s) => 1 - over(s - 0.5, i + 0.5)));
    }
}
const soft = (k) => k * k * (3 - 2 * k);
const TILES = {
  weave: () => tile((h) => woven(h, (i, s) => 0.5 + 0.5 * Math.cos(Math.PI * (s - 0.5 + i))), 2.2),
  // Two over, two under, each thread one step further than the last.
  twill: () => tile((h) => woven(h, (i, s) => soft(Math.min(1, Math.max(0, 0.5 + 0.9 * Math.cos((Math.PI / 2) * (s - 1 + i)))))), 2.2),
  felt: () =>
    tile((h) => {
      const roll = dice(23);
      for (let n = 0; n < 15000; n++) {
        let [x, y, a] = [roll() * SIDE, roll() * SIDE, roll() * 6.283];
        const [bend, high, long] = [(roll() - 0.5) * 0.13, 0.3 + 0.7 * roll(), 12 + 30 * roll()];
        for (let s = 0; s < long; s++) {
          const ends = Math.min(1, s / 6, (long - s) / 6) * high;
          for (let j = -2; j <= 2; j++)
            for (let i = -2; i <= 2; i++) {
              const [px, py] = [Math.floor(x) + i, Math.floor(y) + j];
              const d = Math.hypot(px + 0.5 - x, py + 0.5 - y);
              const at = ((py + SIDE) % SIDE) * SIDE + ((px + SIDE) % SIDE);
              // The later hair lies on the earlier ones, hardly higher than they.
              h[at] = Math.max(h[at] * (d < 1.8 ? 0.97 : 1), ends * Math.exp(-d * d * 0.55));
            }
          x = (x + Math.cos(a) + SIDE) % SIDE;
          y = (y + Math.sin(a) + SIDE) % SIDE;
          a += bend;
        }
      }
    }, 1.3),
  leather: () =>
    tile((h) => {
      // Small cushions with creases between them.
      const roll = dice(41);
      const N = 40;
      const spots = Array.from({ length: N * N }, (_, i) => [(i % N) + 0.15 + 0.7 * roll(), Math.floor(i / N) + 0.15 + 0.7 * roll(), 0.8 + 0.4 * roll()]);
      for (let y = 0; y < SIDE; y++)
        for (let x = 0; x < SIDE; x++) {
          const [u, v] = [(x / SIDE) * N, (y / SIDE) * N];
          let [one, two] = [9, 9];
          for (let j = -2; j <= 2; j++)
            for (let i = -2; i <= 2; i++) {
              const [cx, cy] = [Math.floor(u) + i, Math.floor(v) + j];
              const [sx, sy, k] = spots[((cy + N) % N) * N + ((cx + N) % N)];
              const d = Math.hypot(cx + (sx % 1) - u, cy + (sy % 1) - v) / k;
              if (d < one) [one, two] = [d, one];
              else if (d < two) two = d;
            }
          h[y * SIDE + x] = Math.min(1, soft(Math.min(1, (two - one) * 2.4)));
        }
    }, 2.0),
};
const made = {};
const tileOf = (name) => (made[name] ??= TILES[name]());

// Chance in a cube, for hair and fur: wherever a surface runs through it, it finds its own spots.
const CUBE = 64;
let cube = null;
export function chance() {
  if (cube) return cube;
  const roll = dice(5);
  // Each spot takes from its neighbours, or the straight way the computer goes from spot to spot would show as steps.
  let spots = Float32Array.from({ length: CUBE ** 3 }, roll);
  for (const step of [1, CUBE, CUBE * CUBE]) {
    const from = spots;
    const turn = (i, k) => { const at = Math.floor(i / step) % CUBE; return i + (((at + k + CUBE) % CUBE) - at) * step; };
    spots = from.map((v, i) => v / 2 + (from[turn(i, 1)] + from[turn(i, -1)]) / 4);
  }
  cube = new THREE.Data3DTexture(Uint8Array.from(spots, (v) => Math.max(0, Math.min(255, Math.round(127.5 + (v - 0.5) * 3 * 255)))), CUBE, CUBE, CUBE);
  cube.format = THREE.RedFormat;
  cube.type = THREE.UnsignedByteType;
  cube.wrapS = cube.wrapT = cube.wrapR = THREE.RepeatWrapping;
  cube.minFilter = THREE.LinearMipmapLinearFilter;
  cube.magFilter = THREE.LinearFilter;
  cube.generateMipmaps = true;
  cube.unpackAlignment = 1;
  cube.needsUpdate = true;
  return cube;
}

// ------------------------------------------------------------------ shader
// feel() is asked once for each point, before its colour is used. It leaves two answers:
//   grainLean  how the relief slopes, in the directions of the rest pose    grainHigh  its height, 0 on average
const FEEL = {
  cloth: `
	uniform sampler2D grainMap;
	void feel() {
		// From three sides, each where it faces the surface.
		vec3 w = pow( abs( normalize( vRestNormal ) ), vec3( 8.0 ) );
		w /= w.x + w.y + w.z;
		vec3 p = vRest * grainHow.x;
		vec3 x = ( texture2D( grainMap, p.zy ).rgb * 255.0 - 128.0 ) / 127.0;
		vec3 y = ( texture2D( grainMap, p.xz ).rgb * 255.0 - 128.0 ) / 127.0;
		vec3 z = ( texture2D( grainMap, p.xy ).rgb * 255.0 - 128.0 ) / 127.0;
		grainLean = ( vec3( 0.0, x.g, x.r ) * w.x + vec3( y.r, 0.0, y.g ) * w.y + vec3( z.r, z.g, 0.0 ) * w.z ) * grainHow.y;
		grainHigh = dot( w, vec3( x.b, y.b, z.b ) );
	}`,
  strands: `
	uniform highp sampler3D grainCube;
	varying vec3 vFlow;
	varying vec3 vFlowBend;
	varying vec3 vFlowEye;
	// Chance drawn out along the hair: what is alike along a strand, and different from the next one.
	// The way bends with the lock (k), or what should be one strand would fall into patches.
	float lay( vec3 p, vec3 d, vec3 k ) {
		float s = 0.0;
		for ( int i = - 6; i <= 6; i ++ ) { float t = float( i ); s += texture( grainCube, p + ( d + k * t ) * t ).r; }
		return s / 13.0 - 0.5;
	}
	void feel() {
		vec3 d = normalize( vFlow );
		vec3 side = normalize( cross( normalize( vRestNormal ), d ) );
		// Strands, and the small locks they gather in.
		vec3 p = vRest * grainHow.x / float( ${CUBE} );
		float far = grainHow.w / grainHow.x; // from one look to the next, in rig units
		vec3 k = vFlowBend * 0.5 * far * far * grainHow.x / float( ${CUBE} );
		d *= grainHow.w / float( ${CUBE} );
		side /= float( ${CUBE} );
		float a = lay( p + side * 0.5, d, k ), b = lay( p - side * 0.5, d, k );
		float c = lay( p * 0.37 + 0.37 + side * 0.5, d * 0.37, k * 0.37 ), e = lay( p * 0.37 + 0.37 - side * 0.5, d * 0.37, k * 0.37 );
		grainLean = vec3( ( a - b ) + ( c - e ) * 0.6 * grainLocks, 0.0, 0.0 ) * grainHow.y; // to the side of the strand only
		grainHigh = ( a + b ) * 1.6 + ( c + e ) * 0.8 * grainLocks;
	}`,
  skin: `
	uniform highp sampler3D grainCube;
	void feel() {
		vec3 p = vRest * grainHow.x / float( ${CUBE} );
		grainLean = vec3( 0.0 );
		grainHigh = ( texture( grainCube, p ).r - 0.5 ) + 0.5 * ( texture( grainCube, p * 2.7 + 0.4 ).r - 0.5 );
	}`,
};

const LEAN = `
	// Lean the surface by a slope given in the directions of the rest pose.
	vec3 leaned( vec3 n, vec3 at, vec3 g ) {
		vec3 px = dFdx( at ), py = dFdy( at );
		vec3 rx = dFdx( vRest ), ry = dFdy( vRest );
		float grown = sqrt( ( dot( px, px ) + dot( py, py ) ) / max( dot( rx, rx ) + dot( ry, ry ), 1e-12 ) );
		vec3 a = cross( py, n ), b = cross( n, px );
		float det = dot( px, a );
		vec3 slope = sign( det ) * grown * ( dot( g, rx ) * a + dot( g, ry ) * b );
		return normalize( abs( det ) * n - slope );
	}`;

// How each kind is usually made: size in rig units, slope, tone (how far the colour of a valley sinks and of a
// hill rises), gloss (how much duller a valley is), and for hair how long a strand keeps its look and how plainly
// strands gather in locks. Short fur hardly does: locks there would read as spots, and change the animal.
const KINDS = {
  weave: { feel: 'cloth', size: 0.0096, deep: 0.52, tone: 0.38, gloss: 0 },
  twill: { feel: 'cloth', size: 0.0125, deep: 0.5, tone: 0.26, gloss: 0 },
  felt: { feel: 'cloth', size: 0.0046, deep: 0.36, tone: 0.34, gloss: 0 },
  leather: { feel: 'cloth', size: 0.0085, deep: 0.24, tone: 0.12, gloss: 0.35 },
  strands: { feel: 'strands', size: 0.0046, deep: 2.6, tone: 0.5, gloss: 0, long: 2, stretch: 0.55 },
  fur: { feel: 'strands', size: 0.0036, deep: 0.9, tone: 0.24, gloss: 0, long: 1, stretch: 0, locks: 0.25 },
  skin: { feel: 'skin', size: 0.055, deep: 0, tone: 0, gloss: 0.3 },
};
// How many of its units a tile is wide.
const ACROSS = { weave: THREADS, twill: THREADS, felt: SIDE / 3, leather: 40 };

// What look.js weaves into a material. null when there is nothing to add.
export function grainOf(grain) {
  if (!grain || plain) return null;
  const usual = KINDS[grain.kind];
  if (!usual) throw new Error(`There is no grain "${grain.kind}": ${Object.keys(KINDS).join(', ')}`);
  const { still = false, size = usual.size, deep = 1, tone = 1, gloss = 1, long = usual.long ?? 1, stretch = usual.stretch ?? 0, locks = usual.locks ?? 1 } = grain;
  const hairy = usual.feel === 'strands';
  const how = new THREE.Vector4(1 / (size * (ACROSS[grain.kind] ?? 1)), usual.deep * deep, usual.tone * tone, long);
  return {
    name: `${usual.feel}${stretch ? '-stretched' : ''}${still ? '-still' : ''}`,
    hairy,
    anisotropy: stretch,
    uniforms: {
      grainHow: { value: how },
      grainGloss: { value: usual.gloss * gloss },
      grainStretch: { value: stretch },
      grainLocks: { value: locks },
      ...(usual.feel === 'cloth' ? { grainMap: { value: tileOf(grain.kind) } } : { grainCube: { value: chance() } }),
    },
    pars: `
	varying vec3 vRestNormal;
	uniform vec4 grainHow;
	uniform float grainGloss, grainStretch, grainLocks;
	vec3 grainLean;
	float grainHigh;
	${FEEL[usual.feel]}
	${hairy ? '' : LEAN}`,
    vertex: (code) =>
      (still ? code.replace('#include <common>', '#include <common>\nattribute vec3 restAt;').replace('vRest = position;', 'vRest = restAt;') : code)
        .replace('#include <common>', `#include <common>\nvarying vec3 vRestNormal;${hairy ? '\nattribute vec3 flow;\nattribute vec3 flowBend;\nvarying vec3 vFlow;\nvarying vec3 vFlowBend;\nvarying vec3 vFlowEye;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRestNormal = normal;${hairy ? `
	vFlow = flow;
	vFlowBend = flowBend;
	#ifdef USE_SKINNING
		vFlowEye = ( modelViewMatrix * skinMatrix * vec4( flow, 0.0 ) ).xyz;
	#else
		vFlowEye = ( modelViewMatrix * vec4( flow, 0.0 ) ).xyz;
	#endif` : ''}`),
    fragment: (code) =>
      code
        .replace('#include <color_fragment>', '#include <color_fragment>\nfeel();\ndiffuseColor.rgb *= max( 0.0, 1.0 + grainHow.z * grainHigh );')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp( roughnessFactor * ( 1.0 - grainGloss * grainHigh ), 0.05, 1.0 );')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${hairy
          ? 'vec3 strandSide = normalize( cross( normal, normalize( vFlowEye ) ) );\nnormal = normalize( normal - strandSide * grainLean.x );'
          : usual.deep ? 'normal = leaned( normal, - vViewPosition, grainLean );' : ''}`)
        // A lock of hair throws the light in a band across its strands.
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${stretch ? `#ifdef USE_ANISOTROPY
		material.anisotropy = grainStretch;
		material.alphaT = mix( pow2( material.roughness ), 1.0, pow2( grainStretch ) );
		material.anisotropyT = normalize( cross( normal, normalize( vFlowEye ) ) );
		material.anisotropyB = normalize( cross( material.anisotropyT, normal ) );
	#endif` : ''}`),
  };
}
