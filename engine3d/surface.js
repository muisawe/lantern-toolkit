// Surfaces for places: tiles, plaster, wood, sand and woven rugs, drawn by the
// shader in the world's own space. They stay sharp from any camera, never
// repeat visibly, and need no image files.
//
// Every surface shares one Air: the lantern's pool of light, the shadow of
// leaves, and the haze that grows with distance. Change the Air once and the
// whole place changes with it.

import { THREE, painted, rng } from './kit.js';
import { FOLDS, withFolds } from './folds.js';
import { IN_WAY, LAMP, shadedLights } from './lampshade.js';
import { tone } from './paint.js';

// ------------------------------------------------------------------ what all surfaces share
export class Air {
  constructor({ pool = 0, poolAt = [0, 0.3, 0], poolColor = '#FFB35C', poolReach = 0.95, leaves = 0, leavesFrom = [0.9, -1.2], haze = 0, hazeColor = '#A9779A', shadeColor = '#9E9EDB' } = {}) {
    const random = rng(99);
    const data = new Uint8Array(64 * 64 * 4).map(() => Math.floor(random() * 256));
    const noise = new THREE.DataTexture(data, 64, 64, THREE.RGBAFormat);
    noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
    noise.minFilter = noise.magFilter = THREE.LinearFilter;
    noise.needsUpdate = true;
    this.uniforms = {
      uNoise: { value: noise },
      uLeafMap: { value: leafShadows() },
      uTime: { value: 0 },
      uPoolAt: { value: new THREE.Vector3(...poolAt) },
      uPoolColor: { value: new THREE.Color(poolColor) },
      uPool: { value: pool },
      uPoolReach: { value: poolReach },
      uLeaves: { value: leaves },
      uLeavesFrom: { value: new THREE.Vector2(...leavesFrom) },
      uShade: { value: new THREE.Color(shadeColor) },
      uHaze: { value: haze },
      uHazeColor: { value: new THREE.Color(hazeColor) },
    };
  }
  // seconds: moves the leaf shadows a little, always the same for the same second
  at(seconds) {
    this.uniforms.uTime.value = seconds;
  }
}

function leafShadows() {
  const map = painted(512, 512, (c, w) => {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, w, w);
    const random = rng(21);
    c.fillStyle = '#000';
    for (let i = 0; i < 95; i++) {
      const [x, y, turn, long] = [random() * w, random() * w, random() * 6.283, 22 + random() * 26];
      for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, w], [0, -w]]) {
        c.save();
        c.translate(x + ox, y + oy);
        c.rotate(turn);
        c.beginPath();
        c.ellipse(0, 0, long, long * 0.5, 0, 0, 6.29);
        c.fill();
        c.restore();
      }
    }
    c.filter = 'blur(2px)';
    c.globalAlpha = 0.5;
    c.drawImage(c.canvas, 0, 0);
  });
  map.colorSpace = THREE.NoColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

const COMMON = `
	varying vec3 vWorld;
	${IN_WAY}
	uniform sampler2D uNoise, uLeafMap;
	uniform float uTime, uPool, uPoolReach, uLeaves, uHaze;
	uniform vec3 uPoolAt, uPoolColor, uShade, uHazeColor;
	uniform vec2 uLeavesFrom;
	float dice( vec2 id ) { return texelFetch( uNoise, ivec2( mod( id, 64.0 ) ), 0 ).a; }
	float mist( vec2 p ) { return texture2D( uNoise, p / 64.0 ).r; }
	float cloud( vec2 p ) { return 0.6 * texture2D( uNoise, p / 64.0 ).g + 0.4 * texture2D( uNoise, p * 2.1 / 64.0 + 0.37 ).b; }
	float roundBox( vec2 p, vec2 b, float r ) { vec2 q = abs( p ) - b + r; return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - r; }
	vec3 underLeaves( vec3 c, vec2 p, float along ) {
		if ( uLeaves <= 0.0 ) return c;
		float a = texture2D( uLeafMap, p * 0.5 + vec2( sin( uTime * 0.6 ), uTime * 0.1 ) * 0.02 ).r;
		float b = texture2D( uLeafMap, p * 0.33 + 0.5 + vec2( cos( uTime * 0.5 ), 0.0 ) * 0.02 ).r;
		float dark = ( 1.0 - 0.5 * ( a + b ) ) * smoothstep( uLeavesFrom.x, uLeavesFrom.y, along );
		return c * mix( vec3( 1.0 ), uShade, dark * uLeaves );
	}`;
// The lantern's pool: soft, in two steps, like light painted on a page.
const POOL = `
	if ( uPool > 0.0 ) {
		float far = length( vWorld - uPoolAt );
		float pool = exp( - far * far / uPoolReach );
		float band = smoothstep( 0.05, 0.5, pool ) * 0.6 + smoothstep( 0.45, 0.9, pool ) * 0.4;
		outgoingLight += uPoolColor * band * ( 0.3 + 0.7 * diffuseColor.rgb ) * 0.55 * uPool * inWay( vWorld - lampAt.xyz );
	}`;

// name must be unique for each different code. code sees diffuseColor and vWorld.
export function surface(air, name, code, { vertexColors = false, roughness = 0.94, map = null, side } = {}) {
  const material = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness, vertexColors, map });
  if (side) material.side = side;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, air.uniforms, LAMP, FOLDS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = withFolds(shader.fragmentShader)
      .replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{\n${code}\n}`)
      .replace('#include <lights_fragment_begin>', shadedLights('vWorld - lampAt.xyz'))
      .replace('#include <opaque_fragment>', `${POOL}\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `surface-${name}`;
  return material;
}

// A hex colour as the shader works with it.
export const ink = (hex) => `vec3( ${tone(hex).map((v) => v.toFixed(4)).join(', ')} )`;

// ------------------------------------------------------------------ the surfaces
// Square fired tiles with rounded corners and sunken joints, on a floor.
export const tiles = (air, { color = '#C0644A', size = 0.3, joint = 0.03 } = {}) =>
  surface(air, `tiles-${color}-${size}`, `
	vec2 p = vWorld.xz / ${size.toFixed(3)};
	vec2 id = floor( p );
	float d = roundBox( fract( p ) - 0.5, vec2( ${(0.5 - joint).toFixed(3)} ), 0.07 );
	float soft = max( fwidth( d ), 0.002 );
	float one = dice( id );
	vec3 c = ${ink(color)} * ( 0.88 + 0.24 * one );
	c = mix( c, c * vec3( 1.07, 0.95, 0.9 ), dice( id + 17.0 ) );
	c *= 1.05 - 0.2 * smoothstep( - 0.2, 0.0, d );
	c *= 0.93 + 0.14 * cloud( vWorld.xz * 2.6 );
	vec3 seam = ${ink(color)} * vec3( 0.42, 0.34, 0.38 );
	c = mix( seam, c, 1.0 - smoothstep( - soft, soft, d ) );
	// Far away the joints would shimmer, so they melt into the tile.
	c = mix( c, ${ink(color)} * 0.8, smoothstep( 0.18, 0.5, max( fwidth( p.x ), fwidth( p.y ) ) ) );
	diffuseColor.rgb = underLeaves( c, vWorld.xz * 2.1 + vec2( 3.0, 1.0 ), vWorld.x - vWorld.z * 0.25 );`);

// Hand-trowelled plaster: warmer near the ground, a darker foot, brushed unevenly.
// With vertexColors it paints over the baked shade of a sculpted wall.
export const plaster = (air, { color = '#6C5784', height = 1.5, vertexColors = false } = {}) =>
  surface(air, `plaster-${color}-${height}-${vertexColors}`, `
	float y = vWorld.y;
	vec2 on = vec2( vWorld.x + vWorld.z, y );
	vec3 c = ${vertexColors ? 'diffuseColor.rgb' : ink(color)} * ( 0.9 + 0.2 * cloud( on * vec2( 1.3, 0.9 ) + 3.0 ) );
	c *= 0.97 + 0.06 * mist( vec2( on.x * 9.0, y * 1.2 ) );
	c = mix( c * vec3( 1.1, 0.96, 0.88 ), c * vec3( 0.9, 0.94, 1.08 ), smoothstep( 0.0, ${height.toFixed(2)}, y ) );
	c *= 1.0 - 0.3 * exp( - max( y, 0.0 ) * 5.0 );
	c = mix( c, uHazeColor, uHaze * 0.35 * exp( - max( y, 0.0 ) * 2.2 ) * ( 0.6 + 0.4 * cloud( on * 1.6 ) ) );
	diffuseColor.rgb = underLeaves( c, on * 2.3 + vec2( 1.0, 5.0 ), vWorld.x + y * 0.2 );`, { vertexColors });

// Planks with soft grain. along: 'x' or 'z', the way they run on a floor, or 'y' for a door.
export const wood = (air, { color = '#8A5C3A', plank = 0.16, along = 'x', vertexColors = false } = {}) => {
  const [run, across] = { x: ['vWorld.x', 'vWorld.z'], z: ['vWorld.z', 'vWorld.x'], y: ['vWorld.y', 'vWorld.x'] }[along];
  return surface(air, `wood-${color}-${plank}-${along}-${vertexColors}`, `
	float row = ${across} / ${plank.toFixed(3)};
	float id = floor( row );
	float slide = ${run} + dice( vec2( id, 3.0 ) ) * 5.0;
	float grain = sin( ( ${across} * 60.0 + 2.5 * cloud( vec2( slide * 1.2, id * 7.0 + ${across} * 6.0 ) ) * 6.0 ) );
	vec3 c = ${vertexColors ? 'diffuseColor.rgb' : ink(color)} * ( 0.9 + 0.2 * dice( vec2( id, 1.0 ) ) );
	c *= 0.955 + 0.05 * grain;
	float edge = abs( fract( row ) - 0.5 );
	float soft = max( fwidth( row ), 0.004 );
	c *= 1.0 - 0.5 * smoothstep( 0.478 - soft, 0.49, edge ) * ( 1.0 - smoothstep( 0.2, 0.5, fwidth( row ) ) );
	diffuseColor.rgb = underLeaves( c, vWorld.xz * 2.1, vWorld.x );`, { vertexColors, roughness: 0.8 });
};

// Wind-combed sand: soft ripples that fade with distance.
export const sand = (air, { color = '#E9CC93', deep = '#C99F66', path } = {}) =>
  surface(air, `sand-${color}-${deep}-${wayName(path)}`, `
	vec2 p = vWorld.xz;
	float bend = cloud( p * 0.5 ) * 4.0;
	float ripple = sin( p.y * 9.0 + p.x * 2.2 + bend * 3.0 );
	float near = 1.0 - smoothstep( 0.05, 0.4, fwidth( p.y * 9.0 ) );
	vec3 c = mix( ${ink(deep)}, ${ink(color)}, 0.72 + 0.16 * ripple * near + 0.3 * ( cloud( p * 0.35 ) - 0.5 ) );${trodden(path)}
	diffuseColor.rgb = underLeaves( c, p * 2.0, p.x );`, { roughness: 1 });

// A trodden way over sand, earth or grass, running away from the camera.
// path: { x, sway, bend, turn, width, color }: its middle is at
// x + sway * sin(z * bend + turn), so give a turn that leads the eye to the actors.
const trodden = (path) => {
  if (!path) return '';
  const { x = 0, sway = 0.7, bend = 0.4, turn = 0, width = 0.42, color = '#F0DDB0' } = path;
  const f = (v) => `( ${Number(v).toFixed(3)} )`;
  return `
	{
		float middle = ${f(x)} + ${f(sway)} * sin( p.y * ${f(bend)} + ${f(turn)} );
		float off = abs( p.x - middle ) + 0.2 * ( cloud( p * 1.9 + 3.0 ) - 0.5 );
		float on = 1.0 - smoothstep( ${f(width * 0.72)}, ${f(width)}, off );
		float brim = smoothstep( ${f(width * 0.6)}, ${f(width * 0.95)}, off ) * ( 1.0 - smoothstep( ${f(width)}, ${f(width * 1.35)}, off ) );
		c = mix( c, ${ink(color)} * ( 0.95 + 0.09 * cloud( p * 2.6 ) ), on * 0.8 );
		c *= 1.0 - 0.13 * brim;
	}`;
};
const wayName = (path) => (path ? JSON.stringify(path) : '');

// Bare earth: slow patches of light and dark, a few small stones.
export const earth = (air, { color = '#C39A6B', deep = '#94694A', stone = '#E2C79B', path } = {}) =>
  surface(air, `earth-${color}-${deep}-${wayName(path)}`, `
	vec2 p = vWorld.xz;
	float near = 1.0 - smoothstep( 0.02, 0.12, fwidth( p.y ) );
	float patches = 0.55 * cloud( p * 0.42 ) + 0.45 * cloud( p * 1.6 + 9.0 );
	vec3 c = mix( ${ink(deep)}, ${ink(color)}, smoothstep( 0.22, 0.72, patches ) );
	c *= 0.95 + 0.1 * mist( p * 13.0 ) * near;
	vec2 cell = p * 3.4;
	vec2 id = floor( cell );
	vec2 f = fract( cell ) - 0.5 - ( vec2( dice( id ), dice( id + 31.0 ) ) - 0.5 ) * 0.55;
	float r = 0.05 + 0.11 * dice( id + 7.0 );
	float one = ( 1.0 - smoothstep( r * 0.82, r, length( f * vec2( 1.0, 1.3 ) ) ) ) * step( 0.7, dice( id + 13.0 ) );
	c = mix( c, ${ink(stone)} * ( 0.8 + 0.3 * dice( id + 3.0 ) ), one * near * 0.75 );${trodden(path)}
	diffuseColor.rgb = underLeaves( c, p * 2.0, p.x );`, { roughness: 1 });

// Short grass: drifts of colour with small upright strokes.
export const meadow = (air, { color = '#8FA65A', deep = '#5F7F4B', light = '#C9C878', path } = {}) =>
  surface(air, `meadow-${color}-${deep}-${wayName(path)}`, `
	vec2 p = vWorld.xz;
	float near = 1.0 - smoothstep( 0.015, 0.09, fwidth( p.y ) );
	float patches = 0.6 * cloud( p * 0.36 ) + 0.4 * cloud( p * 1.3 + 4.0 );
	vec3 c = mix( ${ink(deep)}, ${ink(color)}, smoothstep( 0.2, 0.75, patches ) );
	float stroke = mist( vec2( p.x * 21.0 + 2.0 * mist( p * 3.0 ), p.y * 5.0 ) );
	c = mix( c, ${ink(light)}, 0.42 * smoothstep( 0.62, 0.86, stroke ) * near );
	c = mix( c, ${ink(deep)} * 0.8, 0.45 * smoothstep( 0.4, 0.16, stroke ) * near );${trodden(path)}
	diffuseColor.rgb = underLeaves( c, p * 2.0, p.x );`, { roughness: 1 });

// Calm water. It lies beyond the line z = shore (smaller z is out to sea) and
// breaks there in two soft lines of foam. Give the ground a slope into it.
export const water = (air, { color = '#5FA9A8', deep = '#2F6F86', foam = '#F4EFDC', shore = null } = {}) =>
  surface(air, `water-${color}-${shore}`, `
	vec2 p = vWorld.xz;
	float out0 = ${shore === null ? '2.0 + cloud( p * 0.3 ) * 3.0' : `( ${Number(shore).toFixed(2)} ) - p.y + 0.35 * ( cloud( vec2( p.x * 0.7, uTime * 0.05 ) ) - 0.5 )`};
	vec3 c = mix( ${ink(color)}, ${ink(deep)}, smoothstep( 0.0, 7.0, out0 ) );
	float far = smoothstep( 0.03, 0.4, fwidth( p.y ) );
	float swell = sin( p.y * 5.2 + 2.6 * cloud( p * 0.55 + uTime * 0.04 ) * 3.0 + uTime * 0.7 );
	c = mix( c, ${ink(foam)}, 0.2 * smoothstep( 0.72, 0.98, swell ) * ( 1.0 - far ) * smoothstep( 0.35, 0.7, cloud( p * 0.9 + 5.0 ) ) );
	c = mix( c, c * 0.84, 0.5 * smoothstep( - 0.6, - 0.98, swell ) * ( 1.0 - far ) );
	${shore === null ? '' : `float wash = 0.16 * sin( uTime * 0.8 + p.x * 0.6 );
	float line = 1.0 - smoothstep( 0.03, 0.09, abs( out0 - 0.2 - wash ) );
	float second = 1.0 - smoothstep( 0.02, 0.07, abs( out0 - 0.75 + wash * 0.7 ) );
	c = mix( c, ${ink(foam)}, max( line * 0.9, second * 0.45 * smoothstep( 0.3, 0.6, cloud( p * 2.0 ) ) ) );`}
	diffuseColor.rgb = c;`, { roughness: 0.38 });

// A woven rug on the ground: borders, a row of diamonds, visible weave. Pass the
// same size to the slab it lies on. No figures and no script, only geometry.
// medallion: how strongly the diamonds in the middle show; below 1 for a quiet foreground.
export const rug = (air, { at = [0, 0], size = [3, 2], field = '#6E3B47', deep = '#4E2833', edge = '#E9DDBF', accent = '#C98B3E', accent2 = '#4F7F78', medallion = 1 } = {}) =>
  surface(air, `rug-${field}-${accent}-${size.join('x')}-${at.join('x')}-${medallion}`, `
	vec2 half0 = vec2( ${(size[0] / 2).toFixed(3)}, ${(size[1] / 2).toFixed(3)} );
	vec2 p = vWorld.xz - vec2( ${at.map((v) => v.toFixed(3)).join(', ')} );
	vec2 in0 = half0 - abs( p );
	float rim = min( in0.x, in0.y );
	float aa = max( fwidth( p.x ), fwidth( p.y ) ) * 0.8 + 0.0015;
	#define BAND( a, b ) ( smoothstep( a - aa, a + aa, rim ) * ( 1.0 - smoothstep( b - aa, b + aa, rim ) ) )
	vec3 c = mix( ${ink(field)}, ${ink(deep)}, smoothstep( 0.2 - aa, 0.2 + aa, rim ) );
	c = mix( c, ${ink(edge)}, BAND( 0.07, 0.095 ) );
	c = mix( c, ${ink(accent)}, BAND( 0.12, 0.16 ) );
	// Diamonds: one large in the middle, smaller ones on either side.
	float w = half0.x * 0.62;
	float i = clamp( floor( p.x / w + 0.5 ), - 1.0, 1.0 );
	float s = i == 0.0 ? 1.0 : 0.66;
	vec2 q = vec2( p.x - i * w, p.y ) / ( vec2( 0.4, 0.42 ) * s * half0.y );
	float dd = abs( q.x ) + abs( q.y );
	// Not fwidth( dd ): it jumps where one diamond's strip ends, and leaves dots there.
	float a2 = max( 1.4 * aa / ( 0.4 * s * half0.y ), 0.004 );
	vec3 m = mix( c, ${ink(accent)}, 1.0 - smoothstep( 1.0 - a2, 1.0 + a2, dd ) );
	m = mix( m, ${ink(edge)}, 1.0 - smoothstep( 0.62 - a2, 0.62 + a2, dd ) );
	m = mix( m, ${ink(accent2)}, 1.0 - smoothstep( 0.4 - a2, 0.4 + a2, dd ) );
	m = mix( m, ${ink(deep)}, 1.0 - smoothstep( 0.18 - a2, 0.18 + a2, dd ) );
	c = mix( c, m, ${medallion.toFixed(3)} );
	// The weave, close up only.
	vec2 t = p * 95.0;
	float thread = 0.5 + 0.5 * sin( t.y * 3.1416 ) * ( mod( floor( t.x ), 2.0 ) < 1.0 ? 1.0 : - 1.0 );
	c *= mix( 1.0, 0.92 + 0.13 * thread, 1.0 - smoothstep( 0.25, 0.7, fwidth( t.y ) ) );
	c *= 0.95 + 0.1 * cloud( p * 3.0 );
	diffuseColor.rgb = underLeaves( c, vWorld.xz * 2.1 + vec2( 3.0, 1.0 ), vWorld.x - vWorld.z * 0.25 );`, { roughness: 1 });

// For sculpted pieces: their baked colours, plus the shared air.
export const sculpted = (air, { roughness = 0.9, wash = 0.1 } = {}) =>
  surface(air, `sculpted-${wash}`, `
	diffuseColor.rgb *= ${(1 - wash / 2).toFixed(3)} + ${wash.toFixed(3)} * cloud( ( vWorld.xy + vWorld.z ) * 2.2 );`, { vertexColors: true, roughness });
