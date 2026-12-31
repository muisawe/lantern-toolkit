// The finished picture. The set is thrown softly out of focus and made a little
// quieter, the cast stays crisp and a little brighter, and only flames glow.
//
//   const picture = new Picture(renderer, 1080, 1920);
//   picture.draw(scene, camera, { cast: [...], ground: [...], glow: [...] });
//
// cast   whatever must stand out: characters and what they hold
// ground marks on the floor that belong to the cast (contact shadows)
// glow   flames and lit glass
//
// For the story world two settings turn the picture into a painted page:
// brush  0 to 1: colours gather into small strokes, stronger in the set
// ink    0 to 1: a fine warm line around the cast and the edges of near things
// clearSky 1 keeps stars and the sun's disc sharp and free of setTint

import { THREE } from './kit.js';

const FLAT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const USUAL = { castLight: 1.05, castColour: 1.08, setLight: 0.88, setColour: 0.84, vignette: 0.16 }; // what a place does not say

export class Picture {
  constructor(renderer, width, height, { samples = 4 } = {}) {
    this.renderer = renderer;
    this.width = width;
    this.height = height;
    const half = { type: THREE.HalfFloatType };
    const target = (k, more) => new THREE.WebGLRenderTarget(Math.round(width / k), Math.round(height / k), { ...half, ...more });
    const depth = new THREE.DepthTexture(width, height);
    depth.type = THREE.UnsignedIntType;
    this.full = target(1, { samples, depthTexture: depth });
    this.mask = target(1, { samples });
    this.set = target(2, { samples: 2 });
    this.lamp = target(2);
    this.soft = [target(4, { depthBuffer: false }), target(4, { depthBuffer: false })];
    this.wide = [target(8, { depthBuffer: false }), target(8, { depthBuffer: false })];
    this.white = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
    this.black = new THREE.MeshBasicMaterial({ color: '#000000' });

    this.done = null; // made when a picture is painted
    this.painting = new THREE.ShaderMaterial({
      uniforms: { map: { value: null }, mask: { value: null }, depth: { value: null }, size: { value: new THREE.Vector2(width, height) }, near: { value: 0.1 }, far: { value: 100 }, brush: { value: 0 }, ink: { value: 0 }, line: { value: new THREE.Color('#4A2E22') } },
      vertexShader: FLAT,
      fragmentShader: `
	#include <common>
	#include <packing>
	uniform sampler2D map, mask, depth;
	uniform vec2 size;
	uniform float near, far, brush, ink;
	uniform vec3 line;
	varying vec2 vUv;
	float hash( vec2 q ) { return fract( sin( dot( q, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
	float noise( vec2 q ) { vec2 i = floor( q ), f = fract( q ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + 1.0 ), f.x ), f.y ); }
	float away( vec2 uv ) { return - perspectiveDepthToViewZ( texture2D( depth, uv ).x, near, far ); }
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
		float m = texture2D( mask, vUv ).r;
		vec3 c = texture2D( map, vUv ).rgb;
		if ( brush > 0.0 ) {
			// The hand is never quite steady.
			vec2 wander = ( vec2( noise( at * 0.045 ), noise( at * 0.045 + 50.0 ) ) - 0.5 ) * 3.2 * brush * ( 1.0 - 0.75 * m ) / size;
			vec3 painted = dab( vUv + wander, mix( 7.0, 2.6, m ) );
			float sky = smoothstep( 0.9, 0.98, away( vUv ) / far );
			c = mix( c, painted, brush * mix( 0.92, 0.45, m ) * ( 1.0 - sky ) );
		}
		if ( ink > 0.0 ) {
			float wide = 1.6 + 1.1 * noise( at * 0.012 + 7.0 );
			vec2 px = wide / size;
			float edge = 0.0;
			float here = away( vUv );
			float step0 = 0.0;
			for ( int i = 0; i < 8; i ++ ) {
				float a = float( i ) * 0.7853982;
				vec2 q = vUv + vec2( cos( a ), sin( a ) ) * px;
				edge = max( edge, abs( texture2D( mask, q ).r - m ) );
				float there = away( q );
				step0 = max( step0, ( here - there ) / max( there, 0.1 ) );
			}
			// Around people the line is whole; around the things near them it is lighter.
			float thing = smoothstep( 0.05, 0.16, step0 ) * ( 1.0 - smoothstep( 9.0, 17.0, here ) ) * 0.6;
			float broken = 0.72 + 0.28 * noise( at * 0.03 + 21.0 );
			c = mix( c, line * ( 0.55 + 0.45 * c ), clamp( max( edge, thing ), 0.0, 1.0 ) * ink * broken );
		}
		gl_FragColor = vec4( c, 1.0 );
	}`,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      toneMapped: false,
    });

    this.view = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.sheet.frustumCulled = false;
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
    const u = (value) => ({ value });
    const uniforms = {
      full: u(null), soft: u(null), mask: u(null), depth: u(null), lamp: u(null),
      near: u(0.1), far: u(100), focus: u(6), from: u(0.5), to: u(2.5), blur: u(1),
      setTint: u(new THREE.Color('#FFFFFF')), glow: u(0.55), clearSky: u(0), ...Object.fromEntries(Object.entries(USUAL).map(([k, v]) => [k, u(v)])),
    };
    // three.js does the last two colour steps only when it draws to the screen.
    // On the way to a sheet, where the brush takes over, they are done by hand.
    const finishing = (toSheet) => new THREE.ShaderMaterial({
      uniforms,
      vertexShader: FLAT,
      fragmentShader: `
	#include <common>
	#include <packing>
	${toSheet ? '#include <tonemapping_pars_fragment>' : ''}
	uniform sampler2D full, soft, mask, depth, lamp;
	uniform float near, far, focus, from, to, blur, castLight, castColour, setLight, setColour, glow, vignette, clearSky;
	uniform vec3 setTint;
	varying vec2 vUv;
	vec3 vivid( vec3 c, float k ) { return max( vec3( 0.0 ), mix( vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), c, k ) ); }
	void main() {
		float m = texture2D( mask, vUv ).r;
		float d = - perspectiveDepthToViewZ( texture2D( depth, vUv ).x, near, far );
		float sky = clearSky * smoothstep( 0.9, 0.98, d / far );
		float w = blur * smoothstep( from, to, abs( d - focus ) ) * ( 1.0 - sky );
		vec3 crisp = texture2D( full, vUv ).rgb;
		// Around the cast the soft copy, which was taken without them, is used at once,
		// so no colour of theirs bleeds into the blur.
		vec3 behind = mix( crisp, texture2D( soft, vUv ).rgb, w );
		behind = vivid( behind, setColour ) * setLight * mix( setTint, vec3( 1.0 ), sky );
		vec3 front = vivid( crisp, castColour ) * castLight;
		vec3 c = mix( behind, front, m );
		c += texture2D( lamp, vUv ).rgb * glow;
		vec2 v = ( vUv - vec2( 0.5, 0.52 ) ) * vec2( 0.9, 1.0 );
		c *= 1.0 - vignette * smoothstep( 0.12, 0.6, dot( v, v ) * 2.0 );
		gl_FragColor = vec4( c, 1.0 );
		${toSheet ? 'gl_FragColor = sRGBTransferOETF( vec4( NeutralToneMapping( gl_FragColor.rgb ), 1.0 ) );' : '#include <tonemapping_fragment>\n\t\t#include <colorspace_fragment>'}
	}`,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      toneMapped: !toSheet,
    });
    this.finish = finishing(false);
    this.finishToSheet = finishing(true);
  }

  pass(material, target) {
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
        o.material = members.has(o) ? this.white : this.black;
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

  // settings: any of the uniforms of the last step, by name.
  draw(scene, camera, { cast = [], ground = [], glow = [], plain = false, settings = {} } = {}) {
    const { renderer } = this;
    const u = this.finish.uniforms;
    renderer.shadowMap.autoUpdate = true;
    if (plain) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    renderer.setRenderTarget(this.full);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = false;

    // The set alone, blurred.
    const away = [...cast, ...ground].filter((o) => o.visible);
    for (const o of away) o.visible = false;
    renderer.setRenderTarget(this.set);
    renderer.clear();
    renderer.render(scene, camera);
    for (const o of away) o.visible = true;
    u.soft.value = this.spread(this.set, this.soft, 7, 1.2);

    // Where the cast is, and what glows.
    this.trace(scene, camera, cast, this.mask, false);
    if (glow.length) {
      this.trace(scene, camera, glow, this.lamp, true);
      u.lamp.value = this.spread(this.lamp, this.wide, 9, 1.3);
    }
    renderer.shadowMap.autoUpdate = true;

    Object.assign(u.full, { value: this.full.texture });
    u.mask.value = this.mask.texture;
    u.depth.value = this.full.depthTexture;
    u.near.value = camera.near;
    u.far.value = camera.far;
    const { brush = 0, ink = 0, ...plainly } = settings;
    // Every number starts afresh: what one place asks for (darker corners, a tint) must not stay for the next.
    for (const [key, value] of Object.entries({ glow: glow.length ? 0.55 : 0, blur: 1, setTint: '#FFFFFF', clearSky: 0, ...USUAL, ...plainly })) {
      if (!u[key]) throw new Error(`Picture has no setting "${key}"`);
      if (u[key].value?.isColor) u[key].value.set(value);
      else u[key].value = value;
    }
    if (!brush && !ink) return this.pass(this.finish, null);
    // The finished picture goes to a sheet of its own first, then under the brush.
    this.done ??= new THREE.WebGLRenderTarget(this.width, this.height, { depthBuffer: false });
    this.pass(this.finishToSheet, this.done);
    const v = this.painting.uniforms;
    v.map.value = this.done.texture;
    v.mask.value = this.mask.texture;
    v.depth.value = this.full.depthTexture;
    v.near.value = camera.near;
    v.far.value = camera.far;
    v.brush.value = brush;
    v.ink.value = ink;
    this.pass(this.painting, null);
  }
}
