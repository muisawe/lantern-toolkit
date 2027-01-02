// The finished picture. The set is thrown softly out of focus and made a little
// quieter, the cast stays crisp and a little brighter, and only flames glow.
//
//   const picture = new Picture(renderer, 1080, 1920);
//   picture.draw(scene, camera, { cast: [...], ground: [...], glow: [...] });
//
// cast   whatever must stand out: characters and what they hold
// ground marks on the floor that belong to the cast (contact shadows)
// glow   flames and lit glass
// lamp   { light, cast }: a lantern whose light these bodies stand in the way of
//
// For the story world two settings turn the picture into a painted page:
// brush  0 to 1: colours gather into small strokes, stronger in the set
// ink    0 to 1: a fine warm line around the cast and the edges of near things
// clearSky 1 keeps stars and the sun's disc sharp and free of setTint
//
// Depth: what lies further from `focus` than `from` metres is out of focus, fully from `to` on,
// and every point of it spreads over a disc, as in a camera. blur 0 to 1 is how far the lens is open.
// touch  0 to 1: how dark it gets where bodies meet and in folds; reach: how far that goes, in metres.
//
// One picture is gathered from several drawings (`fine`), each a fraction of a pixel aside, each with
// the sun and the key light a little aside: edges become soft, and shadows soft the way they are
// in the world, sharp where a body touches and wider away from it. One drawing is enough to work with;
// the export asks for more (montage/tools/render.mjs, or ?fine=16 in the address of a film).
// The drawings differ the same way every time, so the same moment is always the same picture.

import { THREE } from './kit.js';
import { FOLDS } from './folds.js';
import { LampShade } from './lampshade.js';

const FLAT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const USUAL = { castLight: 1.05, castColour: 1.08, setLight: 0.88, setColour: 0.84, vignette: 0.16, touch: 0.62, blur: 1, clearSky: 0, setTint: '#FFFFFF' }; // what a place does not say
const OPEN = 36; // the widest disc of a point out of focus, its radius in pixels of a picture 1080 wide
const SPREAD = { sun: 0.02, key: 0.035 }; // how large the lights are, as seen from the ground: radius over distance

export const fine = Math.max(1, Math.round(Number(new URLSearchParams(globalThis.location?.search ?? '').get('fine')) || 1));

// Numbers that lie evenly, without a pattern the eye could find.
const even = (i, step) => (0.5 + i * step) % 1;

// What several steps need to know about the lens.
const LENS = `
	uniform float near, far, focus, from, to, blur, clearSky, open;
	float away( float z ) { return - perspectiveDepthToViewZ( z, near, far ); }
	float skyAt( float d ) { return clearSky * smoothstep( 0.9, 0.98, d / far ); }
	// The disc of a point at this distance, its radius in pixels.
	float disc( float d ) { return open * pow( blur * smoothstep( from, to, abs( d - focus ) ), 1.6 ) * ( 1.0 - skyAt( d ) ); }`;
// Different at every pixel, evenly spread over any small patch.
const GRAIN = `
	float grain( vec2 at ) { return fract( 52.9829189 * fract( dot( at, vec2( 0.06711056, 0.00583715 ) ) ) ); }`;
// A picture has 256 steps for each colour; a calm sky would show them as bands. Half a step of grain hides them.
const DITHER = `
	vec3 dithered( vec3 c ) { return c + ( grain( gl_FragCoord.xy ) + grain( gl_FragCoord.yx + 37.0 ) - 1.0 ) / 255.0; }`;

export class Picture {
  constructor(renderer, width, height, { samples = 4, drawings = fine } = {}) {
    this.renderer = renderer;
    this.width = width;
    this.height = height;
    this.drawings = drawings;
    const half = { type: THREE.HalfFloatType };
    const target = (k, more) => new THREE.WebGLRenderTarget(Math.round(width / k), Math.round(height / k), { ...half, ...more });
    const depth = (k) => {
      const t = new THREE.DepthTexture(Math.round(width / k), Math.round(height / k));
      t.type = THREE.UnsignedIntType;
      return t;
    };
    this.full = target(1, { samples, depthTexture: depth(1) });
    this.mask = target(1, { samples, depthTexture: depth(1) });
    this.set = target(2, { samples: 2, depthTexture: depth(2) });
    this.lamp = target(2);
    this.wide = [target(8, { depthBuffer: false }), target(8, { depthBuffer: false })];
    const sheet = { depthBuffer: false };
    const exact = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.back = target(2, { ...sheet, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); // the set alone: its colours, and how far away each point is
    this.most = [target(32, { ...sheet, ...exact }), target(32, sheet)]; // the widest disc near each spot
    this.soft = target(2, sheet);
    this.folds = [target(2, { ...sheet, ...exact }), target(2, { ...sheet, ...exact })]; // where bodies meet; see folds.js
    // Sums of several drawings want more steps than a half float has.
    const long = renderer.extensions.has('EXT_float_blend') ? THREE.FloatType : THREE.HalfFloatType;
    this.sum = target(1, { ...sheet, ...exact, type: long });
    this.lines = null; // made when a picture is painted
    this.done = null;
    this.white = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
    this.black = new THREE.MeshBasicMaterial({ color: '#000000' });

    this.view = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.sheet.frustumCulled = false;

    const u = (value) => ({ value });
    const size = u(new THREE.Vector2(width, height));
    // One set of numbers for all the steps.
    this.u = {
      size, near: u(0.1), far: u(100), slope: u(new THREE.Vector2()), turn: u(0), share: u(1),
      focus: u(6), from: u(0.5), to: u(2.5), open: u(OPEN), reach: u(0.2), glow: u(0.55), brush: u(0), ink: u(0), line: u(new THREE.Color('#4A2E22')),
      ...Object.fromEntries(Object.entries(USUAL).map(([k, v]) => [k, u(typeof v === 'string' ? new THREE.Color(v) : v)])),
    };
    const step = (own, body, { adds = false, defines = {} } = {}) => new THREE.ShaderMaterial({
      uniforms: { ...this.u, ...Object.fromEntries(own.map((k) => [k, u(null)])) },
      defines,
      vertexShader: FLAT,
      fragmentShader: `
	#include <common>
	#include <packing>
	uniform vec2 size;
	uniform float turn, share;
	varying vec2 vUv;
	${own.map((k) => `uniform sampler2D ${k};`).join(' ')}
	${LENS}
	${GRAIN}
	${body}`,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      ...(adds ? { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor } : { blending: THREE.NoBlending }),
    });

    this.blurring = new THREE.ShaderMaterial({
      uniforms: { map: { value: null }, dir: { value: new THREE.Vector2() } },
      vertexShader: FLAT,
      fragmentShader: `uniform sampler2D map; uniform vec2 dir; varying vec2 vUv;
	void main() {
		vec4 c = texture2D( map, vUv ) * 0.227027;
		c += ( texture2D( map, vUv + dir * 1.384615 ) + texture2D( map, vUv - dir * 1.384615 ) ) * 0.316216;
		c += ( texture2D( map, vUv + dir * 3.230769 ) + texture2D( map, vUv - dir * 3.230769 ) ) * 0.070270;
		gl_FragColor = c;
	}`,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      toneMapped: false,
    });

    // Where bodies meet, and in folds, less of the sky's light arrives. Around each point
    // the room above its surface is searched for whatever stands close ("scalable ambient obscurance").
    this.folding = step(['depth'], `
	uniform vec2 slope;
	uniform float reach;
	// Exactly the middle of a point of the depth picture: this step is drawn at half its size, and
	// halfway between two points the computer would take now the one, now the other.
	vec3 spot( vec2 uv ) {
		vec2 all = vec2( textureSize( depth, 0 ) );
		vec2 at = clamp( floor( uv * all + 0.25 ), vec2( 0.0 ), all - 1.0 );
		float d = away( texelFetch( depth, ivec2( at ), 0 ).x );
		return vec3( ( ( at + 0.5 ) / all * 2.0 - 1.0 ) * slope * d, d );
	}
	void main() {
		vec3 p = spot( vUv );
		gl_FragColor = vec4( 1.0, p.z, 0.0, 1.0 );
		if ( p.z > far * 0.5 || p.z > focus * 3.0 ) return;
		// The surface itself, from its nearer neighbours on either side.
		vec2 px = 1.0 / vec2( textureSize( depth, 0 ) );
		vec3 r = spot( vUv + vec2( px.x, 0.0 ) ) - p, l = p - spot( vUv - vec2( px.x, 0.0 ) );
		vec3 t = spot( vUv + vec2( 0.0, px.y ) ) - p, b = p - spot( vUv - vec2( 0.0, px.y ) );
		vec3 n = - normalize( cross( abs( r.z ) < abs( l.z ) ? r : l, abs( t.z ) < abs( b.z ) ? t : b ) );
		float hid = 0.0;
		float begin = ( grain( gl_FragCoord.xy ) + turn ) * PI2;
		vec2 wide = min( reach / ( slope.y * p.z ) * 0.5, 0.05 ) * vec2( slope.y / slope.x, 1.0 ); // what stands right before the eye would be searched all over
		for ( int i = 0; i < 16; i ++ ) {
			float k = ( float( i ) + 0.5 ) / 16.0;
			float a = begin + float( i ) * 2.3999632;
			vec3 v = spot( vUv + vec2( cos( a ), sin( a ) ) * k * wide ) - p;
			float vv = dot( v, v );
			float f = max( reach * reach - vv, 0.0 );
			hid += f * f * f * max( ( dot( v, n ) - 0.0024 * p.z - 0.11 * reach ) / ( 0.0001 * p.z + vv ), 0.0 );
		}
		float open0 = max( 0.0, 1.0 - hid * 5.0 / ( 16.0 * pow( reach, 6.0 ) ) * reach * 1.1 );
		gl_FragColor.r = mix( open0, 1.0, smoothstep( focus * 2.0, focus * 3.0, p.z ) );
	}`);
    // One drawing alone is grainy; 4 by 4 neighbours on the same body calm it.
    this.calming = step(['map'], `
	void main() {
		vec2 px = 1.0 / vec2( textureSize( map, 0 ) );
		float here = texture2D( map, vUv ).g;
		vec2 sum = vec2( 0.0001 );
		for ( int i = 0; i < 4; i ++ ) for ( int j = 0; j < 4; j ++ ) {
			vec2 s = texture2D( map, vUv + ( vec2( float( i ), float( j ) ) - 1.5 ) * px ).rg;
			sum += vec2( s.r, 1.0 ) * ( 1.0 - smoothstep( 0.01, 0.04, abs( s.g - here ) / here ) );
		}
		gl_FragColor = vec4( sum.x / sum.y, here, 0.0, 1.0 );
	}`);
    this.laying = step(['map', 'depth'], `
	void main() {
		gl_FragColor = vec4( texture2D( map, vUv ).rgb, min( away( texture2D( depth, vUv ).x ), 60000.0 ) );
	}`);
    this.widest = step(['map'], `
	void main() {
		float w = 0.0;
		vec2 px = 1.0 / vec2( textureSize( map, 0 ) );
		for ( int i = 0; i < 16; i ++ ) for ( int j = 0; j < 16; j ++ ) w = max( w, disc( texture2D( map, vUv + ( vec2( float( i ), float( j ) ) - 7.5 ) * px ).a ) );
		gl_FragColor = vec4( w );
	}`);
    this.around = step(['map'], `
	void main() {
		float w = 0.0;
		vec2 px = 1.0 / vec2( textureSize( map, 0 ) );
		for ( int i = - 2; i <= 2; i ++ ) for ( int j = - 2; j <= 2; j ++ ) w = max( w, texture2D( map, vUv + vec2( float( i ), float( j ) ) * px ).r );
		gl_FragColor = vec4( w );
	}`);
    // Out of focus. Each point of the set gives its colour to all the points its disc covers;
    // a thing behind never spreads over a thing in front that is sharp. The set is drawn without the
    // cast, so nothing of them bleeds into it. a: how much of a nearer blur lies over a sharp point.
    this.softening = step(['map', 'most'], `
	void main() {
		vec4 here = texture2D( map, vUv );
		float own = disc( here.a );
		float wide = max( texture2D( most, vUv ).r, own );
		// A point far out of focus counts little in its own middle, or a star would keep a spark there.
		float n = mix( 1.0, 0.03, smoothstep( 1.0, 5.0, own ) );
		vec3 sum = here.rgb * n;
		float over = 0.0;
		if ( wide > 0.4 ) {
			float begin = ( grain( gl_FragCoord.xy ) + turn ) * PI2;
			for ( int i = 0; i < TAPS; i ++ ) {
				float r = wide * sqrt( ( float( i ) + fract( turn * 7.0 + 0.5 ) ) / float( TAPS ) );
				float a = begin + float( i ) * 2.3999632;
				vec2 q = vUv + vec2( cos( a ), sin( a ) ) * r / size;
				vec4 s = textureLod( map, q, 0.0 );
				float w = disc( s.a );
				// A wide disc is asked at few spots, so each answers for a small patch: a star becomes a soft disc, not a ring of dots.
				s.rgb = textureLod( map, q, max( 0.0, log2( w * 0.9 / sqrt( float( TAPS ) ) ) ) ).rgb;
				if ( s.a > here.a ) w = min( w, own * 1.5 );
				float m = smoothstep( r - 1.0, r + 1.0, w );
				sum += mix( sum / n, s.rgb, m );
				n += 1.0;
				over += m * step( s.a, here.a * 0.97 ) * wide * wide / max( w * w, 1.0 );
			}
		}
		gl_FragColor = vec4( sum / n, clamp( over / float( TAPS ), 0.0, 1.0 ) );
	}`, { defines: { TAPS: drawings > 4 ? 40 : 96 } });

    // One drawing, in its own light, added to the others.
    this.adding = step(['full', 'soft', 'mask', 'depth'], `
	uniform float castLight, castColour, setLight, setColour;
	uniform vec3 setTint;
	vec3 vivid( vec3 c, float k ) { return max( vec3( 0.0 ), mix( vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), c, k ) ); }
	void main() {
		float m = texture2D( mask, vUv ).r;
		float d = away( texture2D( depth, vUv ).x );
		vec3 crisp = texture2D( full, vUv ).rgb;
		vec4 blurred = texture2D( soft, vUv );
		vec3 behind = mix( crisp, blurred.rgb, max( smoothstep( 0.6, 2.4, disc( d ) ), blurred.a ) );
		behind = vivid( behind, setColour ) * setLight * mix( setTint, vec3( 1.0 ), skyAt( d ) );
		vec3 front = vivid( crisp, castColour ) * castLight;
		gl_FragColor = vec4( mix( behind, front, m ), m ) * share;
	}`, { adds: true });
    // The ink line of one drawing (r), and where the open sky is (g).
    this.inking = step(['mask', 'depth'], `
	float noise( vec2 q );
	float hash( vec2 q ) { return fract( sin( dot( q, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
	float noise( vec2 q ) { vec2 i = floor( q ), f = fract( q ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + 1.0 ), f.x ), f.y ); }
	void main() {
		float m = texture2D( mask, vUv ).r;
		float here = away( texture2D( depth, vUv ).x );
		vec2 px = ( 1.6 + 1.1 * noise( vUv * size * 0.012 + 7.0 ) ) / size;
		float edge = 0.0;
		float step0 = 0.0;
		for ( int i = 0; i < 8; i ++ ) {
			float a = float( i ) * 0.7853982;
			vec2 q = vUv + vec2( cos( a ), sin( a ) ) * px;
			edge = max( edge, abs( texture2D( mask, q ).r - m ) );
			float there = away( texture2D( depth, q ).x );
			step0 = max( step0, ( here - there ) / max( there, 0.1 ) );
		}
		// Around people the line is whole; around the things near them it is lighter.
		float thing = smoothstep( 0.05, 0.16, step0 ) * ( 1.0 - smoothstep( 9.0, 17.0, here ) ) * 0.6;
		gl_FragColor = vec4( clamp( max( edge, thing ), 0.0, 1.0 ), smoothstep( 0.9, 0.98, here / far ), 0.0, 1.0 ) * share;
	}`, { adds: true });

    // three.js does the last two colour steps only when it draws to the screen with its own materials.
    // Here they are done by hand, the same for the screen and for a sheet the brush takes over.
    const finishing = (toSheet) => step(['sum', 'lamp'], `
	#include <tonemapping_pars_fragment>
	${DITHER}
	uniform float glow, vignette;
	void main() {
		vec4 all = texture2D( sum, vUv );
		vec3 c = all.rgb + texture2D( lamp, vUv ).rgb * glow;
		vec2 v = ( vUv - vec2( 0.5, 0.52 ) ) * vec2( 0.9, 1.0 );
		c *= 1.0 - vignette * smoothstep( 0.12, 0.6, dot( v, v ) * 2.0 );
		c = sRGBTransferOETF( vec4( NeutralToneMapping( c ), 1.0 ) ).rgb;
		gl_FragColor = ${toSheet ? 'vec4( c, all.a )' : 'vec4( dithered( c ), 1.0 )'};
	}`);
    this.finish = finishing(false);
    this.finishToSheet = finishing(true);

    this.painting = step(['map', 'lines'], `
	${DITHER}
	uniform float brush, ink;
	uniform vec3 line;
	float hash( vec2 q ) { return fract( sin( dot( q, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
	float noise( vec2 q ) { vec2 i = floor( q ), f = fract( q ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + 1.0 ), f.x ), f.y ); }
	// The calmest of four corners around a point: small patches of one colour with
	// clean edges, like dabs of gouache.
	vec3 dab( vec2 uv, float r ) {
		vec2 px = r / 3.0 / size;
		vec3 best = vec3( 0.0 );
		float least = 1e9;
		for ( int k = 0; k < 4; k ++ ) {
			vec2 dir = vec2( k == 0 || k == 3 ? - 1.0 : 1.0, k < 2 ? - 1.0 : 1.0 );
			vec3 sum = vec3( 0.0 );
			vec3 square = vec3( 0.0 );
			for ( int i = 0; i <= 3; i ++ ) for ( int j = 0; j <= 3; j ++ ) {
				vec3 c = texture2D( map, uv + dir * vec2( float( i ), float( j ) ) * px ).rgb;
				sum += c;
				square += c * c;
			}
			sum /= 16.0;
			vec3 spread = abs( square / 16.0 - sum * sum );
			float s = spread.r + spread.g + spread.b;
			if ( s < least ) { least = s; best = sum; }
		}
		return best;
	}
	void main() {
		vec2 at = vUv * size;
		vec4 all = texture2D( map, vUv );
		vec2 drawn = texture2D( lines, vUv ).rg;
		float m = all.a;
		vec3 c = all.rgb;
		if ( brush > 0.0 ) {
			// The hand is never quite steady.
			vec2 wander = ( vec2( noise( at * 0.045 ), noise( at * 0.045 + 50.0 ) ) - 0.5 ) * 3.2 * brush * ( 1.0 - 0.75 * m ) / size;
			c = mix( c, dab( vUv + wander, mix( 7.0, 2.6, m ) ), brush * mix( 0.92, 0.45, m ) * ( 1.0 - drawn.g ) );
		}
		float broken = 0.72 + 0.28 * noise( at * 0.03 + 21.0 );
		c = mix( c, line * ( 0.55 + 0.45 * c ), drawn.r * ink * broken );
		gl_FragColor = vec4( dithered( c ), 1.0 );
	}`);
  }

  pass(material, target, maps = {}) {
    for (const [name, map] of Object.entries(maps)) material.uniforms[name].value = map.texture ?? map;
    this.sheet.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.sheet, this.view);
  }

  spread(source, [a, b], rounds, step) {
    let from = source.texture;
    for (let i = 0; i < rounds; i++) {
      const k = step; // small steps, many times: large ones leave a woven pattern
      this.blurring.uniforms.map.value = from;
      this.blurring.uniforms.dir.value.set(k / a.width, 0);
      this.pass(this.blurring, a);
      this.blurring.uniforms.map.value = a.texture;
      this.blurring.uniforms.dir.value.set(0, k / a.height);
      this.pass(this.blurring, b);
      from = b.texture;
    }
    return from;
  }

  // Draw only these things, white or in their own colours, with everything else
  // black but still in the way.
  trace(scene, camera, keep, target, own) {
    const { renderer } = this;
    const swapped = [];
    const hidden = [];
    const members = new Set();
    for (const o of keep) o.traverse((n) => members.add(n));
    scene.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      if (o.material.transparent && !(own && members.has(o))) {
        o.visible = false;
        hidden.push(o);
      } else if (!(own && members.has(o))) {
        swapped.push([o, o.material]);
        o.material = members.has(o) ? o.userData.white ?? this.white : o.userData.black ?? this.black; // fur brings its own (fuzz.js)
      }
    });
    const { background, fog, environment } = scene;
    scene.background = null;
    scene.fog = null;
    if (!own) scene.environment = null;
    const colour = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setClearColor(colour, alpha);
    Object.assign(scene, { background, fog, environment });
    for (const [o, m] of swapped) o.material = m;
    for (const o of hidden) o.visible = true;
  }

  // Show only where these things are, white on black.
  silhouette(scene, camera, keep) {
    this.copying ??= new THREE.ShaderMaterial({ uniforms: { map: { value: null } }, vertexShader: FLAT, fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = vec4( texture2D( map, vUv ).rgb, 1.0 ); }', depthTest: false, depthWrite: false, toneMapped: false });
    this.trace(scene, camera, keep, this.mask, false);
    this.copying.uniforms.map.value = this.mask.texture;
    this.pass(this.copying, null);
  }

  // settings: numbers of the last steps, by name (see the top).
  // part, of: draw only this one of so many drawings, for somebody who moves the scene between them.
  draw(scene, camera, { cast = [], ground = [], glow = [], lamp = null, plain = false, settings = {}, part, of = this.drawings } = {}) {
    const { renderer, u } = this;
    renderer.shadowMap.autoUpdate = true;
    if (plain) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    // Every number starts afresh: what one place asks for (darker corners, a tint) must not stay for the next.
    for (const [key, value] of Object.entries({ glow: glow.length ? 0.55 : 0, brush: 0, ink: 0, reach: (settings.focus ?? 6) * 0.045, ...USUAL, ...settings })) {
      if (!u[key]) throw new Error(`Picture has no setting "${key}"`);
      if (u[key].value?.isColor) u[key].value.set(value);
      else u[key].value = value;
    }
    u.near.value = camera.near;
    u.far.value = camera.far;
    u.open.value = (OPEN * this.width) / 1080;
    const tall = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom;
    u.slope.value.set(tall * camera.aspect, tall);
    const painted = u.brush.value || u.ink.value;
    if (painted) {
      this.lines ??= new THREE.WebGLRenderTarget(this.width, this.height, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      this.done ??= new THREE.WebGLRenderTarget(this.width, this.height, { type: THREE.HalfFloatType, depthBuffer: false });
    }

    const lights = [];
    if (of > 1) scene.traverseVisible((o) => o.isDirectionalLight && o.castShadow && lights.push(o));
    for (let i = part ?? 0; i < (part === undefined ? of : part + 1); i++) {
      if (i === 0) this.empty(painted ? [this.sum, this.lines] : [this.sum]);
      const back = of > 1 ? this.aside(i, of, camera, lights) : null;
      this.one(scene, camera, { cast, glow: i === 0 ? glow : [], lamp, painted, i, of });
      back?.();
    }
    renderer.shadowMap.autoUpdate = true;
    if (part < of - 1) return; // the others follow

    if (!painted) return this.pass(this.finish, null, { sum: this.sum, lamp: this.shine ?? this.lamp });
    // The finished picture goes to a sheet of its own first, then under the brush.
    this.pass(this.finishToSheet, this.done, { sum: this.sum, lamp: this.shine ?? this.lamp });
    this.pass(this.painting, null, { map: this.done, lines: this.lines });
  }

  empty(targets) {
    const { renderer } = this;
    const colour = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    for (const target of targets) {
      renderer.setRenderTarget(target);
      renderer.clear();
    }
    renderer.setClearColor(colour, alpha);
  }

  // Move the eye by a part of a pixel and the lights within their size. Returns the way back.
  aside(i, of, camera, lights) {
    const eye = camera.projectionMatrix.clone();
    const e = camera.projectionMatrix.elements;
    e[8] += ((even(i, 0.7548777) - 0.5) * 2.2) / this.width;
    e[9] += ((even(i, 0.5698403) - 0.5) * 2.2) / this.height;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const r = Math.sqrt((i + 0.5) / of);
    const a = i * 2.3999632;
    const were = lights.map((light) => {
      const was = [light, light.position.clone()];
      const way = light.position.clone().sub(light.target.position);
      const size = way.length() * (light.userData.size ?? (way.z > 0.5 * way.y ? SPREAD.key : SPREAD.sun)) * r;
      const x = new THREE.Vector3(0, 1, 0).cross(way).normalize();
      const y = way.clone().normalize().cross(x);
      light.position.addScaledVector(x, Math.cos(a) * size).addScaledVector(y, Math.sin(a) * size);
      light.updateMatrixWorld(true);
      return was;
    });
    return () => {
      camera.projectionMatrix.copy(eye);
      camera.projectionMatrixInverse.copy(eye).invert();
      for (const [light, at] of were) {
        light.position.copy(at);
        light.updateMatrixWorld(true);
      }
    };
  }

  // One drawing, added to the sum.
  one(scene, camera, { cast, glow, lamp, painted, i, of }) {
    const { renderer, u } = this;
    u.share.value = 1 / of;
    u.turn.value = of > 1 ? even(i, 0.618034) : 0;
    renderer.shadowMap.autoUpdate = false;
    FOLDS.foldTouch.value = 0;
    if (lamp) (this.shade ??= new LampShade(renderer)).update(scene, lamp, of > 1 ? even(i, 0.618034) : null);
    else LampShade.off();

    // Where the cast is, and how far away everything solid. From that: where bodies meet.
    this.trace(scene, camera, cast, this.mask, false);
    this.pass(this.folding, this.folds[0], { depth: this.mask.depthTexture });
    if (of <= 4) this.pass(this.calming, this.folds[1], { map: this.folds[0] }); // many drawings calm each other
    FOLDS.foldMap.value = this.folds[of <= 4 ? 1 : 0].texture;
    FOLDS.foldTouch.value = u.touch.value;

    renderer.shadowMap.autoUpdate = true;
    FOLDS.foldSize.value.set(this.full.width, this.full.height);
    renderer.setRenderTarget(this.full);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = false;

    // The set alone.
    const away = cast.filter((o) => o.visible);
    for (const o of away) o.visible = false;
    FOLDS.foldSize.value.set(this.set.width, this.set.height);
    renderer.setRenderTarget(this.set);
    renderer.clear();
    renderer.render(scene, camera);
    for (const o of away) o.visible = true;
    FOLDS.foldTouch.value = 0; // nobody else draws with it

    // What glows.
    if (i === 0) this.shine = null;
    if (glow.length) {
      this.trace(scene, camera, glow, this.lamp, true);
      this.shine = this.spread(this.lamp, this.wide, 9, 1.3);
    }

    // The set out of focus.
    this.pass(this.laying, this.back, { map: this.set, depth: this.set.depthTexture });
    this.pass(this.widest, this.most[0], { map: this.back });
    this.pass(this.around, this.most[1], { map: this.most[0] });
    this.pass(this.softening, this.soft, { map: this.back, most: this.most[1] });

    const before = renderer.autoClear;
    const maps = { full: this.full, soft: this.soft, mask: this.mask, depth: this.full.depthTexture };
    renderer.autoClear = false;
    this.pass(this.adding, this.sum, maps);
    if (painted) this.pass(this.inking, this.lines, { mask: this.mask, depth: this.full.depthTexture });
    renderer.autoClear = before;
  }
}
