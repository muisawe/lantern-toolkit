// "The Branch on the Path". Cameras: road (shots 3, 6, 7, 8), thorns (4), aside (5).
import { THREE } from '/engine3d/kit.js';
import { LIGHTS, Place } from '/engine3d/place.js';
import { ink, surface } from '/engine3d/surface.js';

// The road winds away from the camera. centre(z) is its middle, HALF its half width.
const [SWING, BEND, HALF] = [0.9, 0.55, 0.56];
export const centre = (z) => SWING * Math.sin(-z * BEND);
// Which way the road runs toward the camera at z, in degrees, as `turn` wants it.
const heading = (z) => (Math.atan(-SWING * BEND * Math.cos(z * BEND)) * 180) / Math.PI;
const on = (z, aside = 0) => [centre(z) + aside, z];

// Where the branch lies. across: right over the road (shots 3 and 4). held: lifted
// by its smooth end and carried (5). down: being set down on the verge (5).
// aside: lying there, well off the road (6 to 8).
export const BRANCH = {
  across: { on: on(0.45), y: 0, turn: heading(0.45), tilt: 0 },
  held: { on: on(0.3, 0.45), y: 0.34, turn: -150, tilt: 12 },
  down: { on: on(0.05, 1.12), y: 0.17, turn: -146, tilt: 19 }, // its far end already lies on the grass
  aside: { on: on(0.25, 1.2), y: 0.015, turn: -116, tilt: 0 },
};

const COAT = '#9C4A40';
const man = (z, aside, turn, more = {}) => ({ at: [centre(z) + aside, 0, z], turn, tall: 1.08, color: COAT, ...more });
export const MARKS = { man: man(0.55, 0, heading(0.55)) };

export const CAMERAS = {
  // Shots 3, 6, 7 and 8, as written here: shot 6. Shot 3 (he has not seen it yet):
  // branch: 'none'. Shot 7: warm running from 0 to 1. Shots 7 and 8: no man,
  // p.shot(view, { only: [] }).
  road: { at: [0.16, 1.42, 9.2], look: [0.22, 0.74, 0], lens: 29, sun: [[262, 668]], who: { man: 'stand-in' }, branch: 'aside', picture: { brush: 0.6 } },
  // Shot 4: he slows before it. Less brush, so that the thorns stay sharp.
  thorns: { at: [-0.14, 1.3, 7.6], look: [-0.24, 0.58, 0.25], lens: 25, sun: [[800, 660]], who: { man: 'stand-in' }, marks: { man: man(-0.55, -0.24, heading(-0.55), { lean: 12 }) }, branch: 'across', picture: { brush: 0.55 } },
  // Shot 5: he bends and sets it down off the road, holding the smooth end.
  aside: { at: [0.42, 1.55, 7.85], look: [0.68, 0.64, 0.3], lens: 27, sun: [[250, 660]], who: { man: 'stand-in' }, marks: { man: man(0.5, 0.3, 84, { lean: 46, tall: 1.05, reach: [[0.62, 0.43, 0.38], [0.71, 0.39, 0.31]] }) }, branch: 'down', focus: [0.55, 0.3, 0.4], picture: { brush: 0.55 } },
};

// Fields on both sides of a dusty way: plots of young green, ripe wheat and
// turned earth in furrows, a grassy verge, two pale wheel tracks.
const country = (air, glow) => {
  const m = surface(air, 'field-road', `
	vec2 p = vWorld.xz;
	float middle = ${SWING.toFixed(3)} * sin( - p.y * ${BEND.toFixed(3)} );
	float slope = ${(SWING * BEND).toFixed(3)} * cos( p.y * ${BEND.toFixed(3)} );
	float side = ( p.x - middle ) / sqrt( 1.0 + slope * slope );
	float off = abs( side ) + 0.11 * ( cloud( p * 2.3 + 3.0 ) - 0.5 );
	float near = 1.0 - smoothstep( 0.02, 0.1, fwidth( p.y ) );
	// The fields, in long plots beside the road.
	float along = ( p.y + 0.35 * p.x * sign( side ) + ( side > 0.0 ? 1.3 : 0.0 ) ) / 2.3;
	float plot = floor( along );
	float kind = mod( plot + ( side > 0.0 ? 1.0 : 0.0 ), 3.0 );
	vec3 c = kind < 0.5 ? ${ink('#8DAE52')} : ( kind < 1.5 ? ${ink('#D2B45A')} : ${ink('#6F9648')} );
	float furrow = sin( ( p.x * 1.0 - p.y * 0.35 * sign( side ) ) * 21.0 + 2.0 * cloud( p * 1.5 ) );
	c *= 1.0 + 0.17 * furrow * ( 1.0 - smoothstep( 0.04, 0.16, fwidth( p.x ) ) );
	c *= 0.9 + 0.2 * cloud( p * 0.8 );
	// A grassy balk between one plot and the next, so that no border is a ruled line.
	float balk = 1.0 - smoothstep( 0.03, 0.09, abs( fract( along + 0.5 ) - 0.5 ) + 0.07 * ( cloud( p * 2.6 ) - 0.5 ) );
	c = mix( c, ${ink('#A3B458')} * ( 0.85 + 0.3 * mist( p * 9.0 ) ), balk );
	// Grass along the way.
	vec3 verge = mix( ${ink('#789A48')}, ${ink('#A9BC5C')}, cloud( p * 2.0 ) );
	verge = mix( verge, ${ink('#C9CF72')}, 0.5 * smoothstep( 0.6, 0.85, mist( vec2( p.x * 22.0, p.y * 7.0 ) ) ) * near );
	c = mix( verge, c, smoothstep( 1.0, 1.12, off ) );
	// The road: pale dust, two wheel tracks, small stones.
	vec3 dust = mix( ${ink('#D9B27C')}, ${ink('#EED6A4')}, 0.3 + 0.7 * cloud( p * 1.1 + 7.0 ) );
	float track = 1.0 - smoothstep( 0.04, 0.17, abs( abs( side ) - 0.27 + 0.06 * ( cloud( p * 3.0 ) - 0.5 ) ) );
	dust = mix( dust, ${ink('#F7E7BC')}, 0.7 * track );
	dust *= 0.95 + 0.1 * mist( p * 14.0 ) * near;
	float road = 1.0 - smoothstep( ${(HALF - 0.035).toFixed(3)}, ${(HALF + 0.035).toFixed(3)}, off );
	float brim = smoothstep( ${(HALF - 0.09).toFixed(3)}, ${HALF.toFixed(3)}, off ) * ( 1.0 - smoothstep( ${HALF.toFixed(3)}, ${(HALF + 0.12).toFixed(3)}, off ) );
	c = mix( c, dust, road );
	c *= 1.0 - 0.2 * brim;
	// Shot 7: warm light runs along the road, from near to far.
	float run = smoothstep( 0.0, 1.0, uGlow * 22.0 - ( 4.0 - p.y ) );
	float lit = run * ( 0.5 * road + 0.16 * ( 1.0 - smoothstep( ${HALF.toFixed(3)}, 1.5, off ) ) );
	c = mix( c, ${ink('#FFDF85')} * 1.06, lit );
	diffuseColor.rgb = underLeaves( c, p * 2.0, p.x );`, { roughness: 1 });
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (shader) => {
    compile(shader);
    shader.uniforms.uGlow = glow;
    shader.fragmentShader = `uniform float uGlow;\n${shader.fragmentShader}`;
  };
  return m;
};

export default async function fieldRoad({ scene, renderer, light = 'noon' } = {}) {
  // Green hills in place of the noon light's sandy ones.
  const named = typeof light === 'string' ? LIGHTS[light] : light;
  // A clearer day than usual, so that the fields stay green into the distance.
  const green = light === 'noon' ? { ...named, haze: ['#EDEBC8', 11, 44], far: [['#8DA468', '#C3C98E'], ['#A3B78D', '#D6D9AE'], ['#BDCBB4', '#E6E5C4']] } : named;
  const p = new Place({ scene, renderer, light: green, world: 'story', focus: [0, 0, 0.45] });
  await p.load('field-road');
  const glow = { value: 0 };
  p.ground(country(p.air, glow), { size: 70, at: [0, 0, -18] });
  p.distance({ kind: 'hills', from: 24, high: 0.34 });

  const branch = p.put('branch', { on: BRANCH.across.on });

  // Trees at the far ends of the fields, small enough to be whole in the window.
  for (const [x, z, scale, turn] of [[-1.75, -7.2, 0.46, 0], [2.0, -9.5, 0.55, 140], [-0.55, -13.5, 0.5, 60], [3.4, -15, 0.6, 250], [-3.8, -14, 0.65, 190]]) {
    p.put('tree-trunk', { on: [x, z], scale, turn });
    p.put('tree-crown', { on: [x, z], scale, turn });
  }

  // Standing crops in rows beside the road, only where the plot is wheat or green.
  const dice = (i) => {
    const v = Math.sin(i * 91.7 + 3.1) * 43758.5453;
    return v - Math.floor(v);
  };
  let i = 0;
  for (const side of [-1, 1])
    for (let row = 0; row < 6; row++)
      for (let z = -9; z < 2.6; z += 0.2) {
        i++;
        const off = side * (1.22 + row * 0.27);
        const x = centre(z) + off * Math.hypot(1, SWING * BEND * Math.cos(z * BEND));
        const plot = Math.floor((z + 0.35 * x * side + (side > 0 ? 1.3 : 0)) / 2.3);
        const kind = (((plot + (side > 0 ? 1 : 0)) % 3) + 3) % 3;
        if (kind !== 1 || (side > 0 && z > -0.9 && z < 1.4)) continue;
        p.put('wheat', { on: [x + 0.08 * (dice(i) - 0.5), z + 0.1 * (dice(i + 7) - 0.5)], turn: 360 * dice(i + 3), scale: 0.75 + 0.3 * dice(i + 5) });
      }
  // Grass and small stones along the two edges of the road.
  for (let z = -11; z < 4; z += 0.3)
    for (const side of [-1, 1]) {
      i++;
      const off = side * (HALF + 0.17 + 0.34 * dice(i));
      // The verge where the branch is set down stays low and clear.
      if (side > 0 && z > -0.6 && z < 1.1) continue;
      // Near the camera only a few, small: a row of them there reads as a hedge.
      if (z > 0.9 && dice(i + 11) < 0.7) continue;
      p.put('grass', { on: [centre(z) + off, z + 0.2 * dice(i + 2)], turn: 360 * dice(i + 4), scale: (z > 0.9 ? 0.45 : 0.6) + 0.55 * dice(i + 6) });
      if (dice(i + 9) > 0.72) p.put('pebble', { on: [centre(z) + side * (HALF - 0.03), z], turn: 360 * dice(i), scale: 0.5 + 0.6 * dice(i + 1) });
    }
  for (const [z, aside, scale] of [[-1.3, 1.15, 0.9], [-3.4, -1.1, 1.1], [-5.6, 1.05, 1], [-0.7, -1.25, 0.7]]) p.put('bush', { on: on(z, aside), scale, turn: z * 90 });

  let view = {};
  // What a camera or a cut sheet may set: branch, and warm, 0 to 1, how far the warm
  // light has spread along the road.
  const stage = (next) => {
    view = next;
    const b = BRANCH[view.branch ?? 'across'];
    branch.visible = view.branch !== 'none';
    if (b) {
      branch.position.set(b.on[0], b.y, b.on[1]);
      branch.rotation.set(0, THREE.MathUtils.degToRad(b.turn), THREE.MathUtils.degToRad(b.tilt));
    }
    const k = view.warm ?? 0;
    glow.value = k;
    // The light on the road is a warm hour, not a painted road: land and sky go with it.
    if (k > 0 || view.picture?.setTint) {
      view.picture = { ...view.picture, setTint: `#${new THREE.Color('#FFFFFF').lerp(new THREE.Color('#FFF1CF'), k).getHexString()}`, setLight: 0.98 + 0.1 * k, clearSky: 1 - 0.6 * k };
    }
  };
  // In a cut sheet, from update(): place.stage({ warm: smooth(t / 4), branch: 'aside' })
  p.stage = (changes) => stage(Object.assign(view, changes));
  const shoot = p.shot.bind(p);
  p.shot = (view, more) => {
    stage(view);
    const s = shoot(view, more);
    return { ...s, reset: () => { s.reset(); stage(view); } };
  };
  return p;
}
