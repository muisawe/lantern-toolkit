// The look of the series: materials, light and the final picture.
//
// Skin has a warm, soft edge between light and shade, as if a little light
// passes through it. Cloth has a faint velvet sheen. Every character carries a
// rim of light on the side away from the key, which lifts it off the set.

import { THREE } from './kit.js';
import { FOLDS, withFolds } from './folds.js';
import { grainOf } from './grain.js';
import { IN_WAY, LAMP, shadedLights } from './lampshade.js';

// ------------------------------------------------------------------ shader additions
const DIRECT = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';

// Shared by every material of a scene, so one call re-lights the whole cast.
export function rimLight({ color = '#FFFFFF', strength = 0.5, power = 2.6, from = [-0.4, 0.55, -0.6] } = {}) {
  return {
    rimColor: { value: new THREE.Color(color) },
    rimStrength: { value: strength },
    rimPower: { value: power },
    rimFrom: { value: new THREE.Vector3(...from).normalize() },
  };
}

// Rows of little V-shaped stitches, raised in the light. They are laid out on the
// character's rest pose, so they stay in place when it moves, and fade out when
// they become too small to draw.
const KNIT = `
	uniform vec3 knit; // stitch size, where the sleeves begin, height of the arms
	float stitch( vec2 q ) {
		// Two slanted loops side by side make one V.
		float side = abs( fract( q.x ) - 0.5 );
		float y = fract( q.y + side * 1.2 ) - 0.5;
		float across = ( side - 0.25 ) / 0.25;
		return exp( - y * y * 9.0 ) * ( 1.0 - across * across );
	}
	vec3 knitted( vec3 n, vec3 toSurface ) {
		vec2 body = vec2( atan( vRest.x, vRest.z ) * 0.3, vRest.y ) / knit.x;
		vec2 arm = vec2( atan( vRest.z, vRest.y - knit.z ) * 0.115, vRest.x ) / knit.x;
		vec2 q = abs( vRest.x ) > knit.y ? arm : body;
		vec2 qx = dFdx( q );
		vec2 qy = dFdy( q );
		float size = max( length( qx ), length( qy ) );
		if ( size > 0.7 ) return n;
		float strength = 1.0 - smoothstep( 0.16, 0.5, size );
		const float e = 0.03;
		float h = stitch( q );
		vec2 slope = vec2( stitch( q + vec2( e, 0.0 ) ) - h, stitch( q + vec2( 0.0, e ) ) - h ) / e;
		vec3 px = dFdx( toSurface );
		vec3 py = dFdy( toSurface );
		vec3 a = cross( py, n );
		vec3 b = cross( n, px );
		vec3 t = a * qx.x + b * qy.x;
		vec3 u = a * qx.y + b * qy.y;
		float k = inversesqrt( max( dot( t, t ), dot( u, u ) ) );
		return normalize( n - ( t * k * slope.x + u * k * slope.y ) * 0.17 * strength );
	}`;

// pattern: { name, code } where code defines vec3 patterned( vec3 colour, vec3 rest ),
// a drawing on the cloth in the character's rest pose.
// grain: what it is made of, seen from close by (grain.js).
// lit: always takes the light of the lantern, whoever stands in the way, and hardly any shade from its own folds.
function enrich(material, rim, { wrap = null, rimScale = 1, knit = null, pattern = null, grain = null, lit = false } = {}) {
  grain = grainOf(grain);
  if (grain?.anisotropy) material.anisotropy = grain.anisotropy;
  const own = { rimScale: { value: rimScale }, wrapWidth: { value: new THREE.Vector3(...(wrap || [0, 0, 0])) } };
  if (knit) own.knit = { value: new THREE.Vector3(knit.size, knit.split, knit.arm) };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, rim, own, FOLDS, lit ? {} : LAMP, grain?.uniforms);
    let f = withFolds(shader.fragmentShader, lit ? 0.3 : 1);
    // The way from the flame, in the world: the material knows only where the eye sees the point.
    if (!lit) f = f.replace('#include <common>', `#include <common>\n${IN_WAY}`).replace('#include <lights_fragment_begin>', shadedLights('( - vViewPosition - ( viewMatrix * vec4( lampAt.xyz, 1.0 ) ).xyz ) * mat3( viewMatrix )'));
    let lights = THREE.ShaderChunk.lights_physical_pars_fragment;
    if (wrap) {
      if (!lights.includes(DIRECT)) throw new Error('three.js changed its light function: update look.js');
      // Let the light reach past the edge of shade, red furthest, as in skin.
      lights = lights.replace(
        DIRECT,
        `float softNL = dot( geometryNormal, directLight.direction );
	vec3 past = saturate( ( vec3( softNL ) + wrapWidth ) / ( 1.0 + wrapWidth ) );
	reflectedLight.directDiffuse += past * past * directLight.color * diffuseBRDF * ( 1.0 - F );`
      );
    }
    f = f.replace('#include <lights_physical_pars_fragment>', `uniform vec3 wrapWidth;\n${lights}${knit || pattern || grain ? '\nvarying vec3 vRest;' : ''}${knit ? KNIT : ''}${pattern ? `\n${pattern.code}` : ''}${grain ? grain.pars : ''}`);
    if (knit || pattern || grain) {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
      if (knit) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = knitted( normal, - vViewPosition );');
      if (pattern) f = f.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = patterned( diffuseColor.rgb, vRest );');
    }
    if (grain) {
      shader.vertexShader = grain.vertex(shader.vertexShader);
      f = grain.fragment(f);
    }
    f = f.replace(
      '#include <opaque_fragment>',
      `{
		vec3 toEye = normalize( vViewPosition );
		float edge = pow( 1.0 - saturate( dot( normal, toEye ) ), rimPower );
		float side = smoothstep( -0.25, 0.65, dot( normal, normalize( ( viewMatrix * vec4( rimFrom, 0.0 ) ).xyz ) ) );
		outgoingLight += rimColor * rimStrength * rimScale * edge * side * ( 0.35 + 0.65 * diffuseColor.rgb );
	}
	#include <opaque_fragment>`
    );
    shader.fragmentShader = `uniform vec3 rimColor;\nuniform float rimStrength;\nuniform float rimPower;\nuniform vec3 rimFrom;\nuniform float rimScale;\n${f}`;
  };
  material.customProgramCacheKey = () => `look-${lit ? 'lit-' : ''}${wrap ? 'wrap' : 'plain'}-${knit ? 'knit' : 'smooth'}-${pattern ? pattern.name : ''}-${grain ? grain.name : ''}`;
  return material;
}

// ------------------------------------------------------------------ materials
// kinds: skin, hair, knit, cloth, felt, glossy, metal, eye
export function material(kind, rim, { knit = null, pattern = null, grain = null, ...options } = {}) {
  const base = { vertexColors: true, metalness: 0, ...options };
  switch (kind) {
    case 'skin':
      return enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.58, specularIntensity: 0.55, sheen: 0.25, sheenRoughness: 0.6, sheenColor: '#FF9E80', ...base }), rim, { wrap: [0.42, 0.2, 0.14], rimScale: 0.9, grain, lit: true });
    case 'hair':
      return enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.5, specularIntensity: 0.7, sheen: 0.4, sheenRoughness: 0.45, sheenColor: '#A8785A', ...base }), rim, { wrap: [0.2, 0.18, 0.16], rimScale: 1.25, grain });
    case 'beard':
      return enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.85, specularIntensity: 0.3, sheen: 0.5, sheenRoughness: 0.7, sheenColor: '#FFFFFF', ...base }), rim, { wrap: [0.4, 0.36, 0.32], grain });
    case 'knit':
      return enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.95, specularIntensity: 0.2, sheen: 0.15, sheenRoughness: 0.5, sheenColor: '#BFD0FF', ...base }), rim, { wrap: [0.25, 0.22, 0.2], knit, pattern, grain });
    case 'fur':
      return enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.9, specularIntensity: 0.25, sheen: 0.8, sheenRoughness: 0.5, sheenColor: '#FFD3A0', ...base }), rim, { wrap: [0.38, 0.28, 0.22], rimScale: 1.2, grain });
    case 'felt':
      return enrich(new THREE.MeshPhysicalMaterial({ roughness: 1, specularIntensity: 0.15, sheen: 0.4, sheenRoughness: 0.6, sheenColor: '#E8C3A0', ...base }), rim, { wrap: [0.2, 0.18, 0.16], grain });
    case 'glossy':
      return enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.2, ...base }), rim, { rimScale: 0.7 });
    case 'metal':
      return enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.34, ...base, metalness: 0.85 }), rim, { rimScale: 0.6 });
    default:
      return enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.88, specularIntensity: 0.25, sheen: 0.14, sheenRoughness: 0.5, sheenColor: '#FFFFFF', ...base }), rim, { wrap: [0.22, 0.2, 0.18], grain });
  }
}

// ------------------------------------------------------------------ surroundings
// A small gradient room with soft windows. It gives eyes and metal something to
// reflect and fills the shade with gentle colour.
export function surroundings(renderer, { sky = '#FFF6E8', horizon = '#EADFCF', ground = '#B79C84', windows = [[-3, 4, 4, 3.2, 14, '#FFF4E2'], [4, 3, 3, 2, 6, '#DCE8FF']] } = {}) {
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(12, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { a: { value: new THREE.Color(sky) }, b: { value: new THREE.Color(horizon) }, c: { value: new THREE.Color(ground) } },
      vertexShader: 'varying vec3 p; void main() { p = normalize( position ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'uniform vec3 a; uniform vec3 b; uniform vec3 c; varying vec3 p; void main() { float h = normalize( p ).y; vec3 k = h > 0.0 ? mix( b, a, smoothstep( 0.0, 0.7, h ) ) : mix( b, c, smoothstep( 0.0, 0.5, -h ) ); gl_FragColor = vec4( k, 1.0 ); }',
    })
  );
  scene.add(dome);
  for (const [x, y, z, size, power, color] of windows) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 1.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    panel.position.set(x, y, z);
    panel.lookAt(0, 0.5, 0);
    scene.add(panel);
  }
  const maker = new THREE.PMREMGenerator(renderer);
  const map = maker.fromScene(scene, 0.02).texture;
  maker.dispose();
  return map;
}

// ------------------------------------------------------------------ standing on the ground
// The soft dark patch where a body meets the floor. The scene is seen from
// below, whatever is close to the floor leaves a mark, and the mark is blurred.
// It works for any pose. Call update() after posing.
const FLAT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const BLUR = `uniform sampler2D map; uniform vec2 dir; varying vec2 vUv;
	void main() {
		vec4 c = texture2D( map, vUv ) * 0.227027;
		c += ( texture2D( map, vUv + dir * 1.384615 ) + texture2D( map, vUv - dir * 1.384615 ) ) * 0.316216;
		c += ( texture2D( map, vUv + dir * 3.230769 ) + texture2D( map, vUv - dir * 3.230769 ) ) * 0.070270;
		gl_FragColor = c;
	}`;

export function contactShadow(renderer, { size = 3, height = 0.3, color = '#2A1230', opacity = 0.55, resolution = 512, softness = 1.6, y = 0.003 } = {}) {
  const options = { type: THREE.HalfFloatType, depthBuffer: true };
  const a = new THREE.WebGLRenderTarget(resolution, resolution, options);
  const b = new THREE.WebGLRenderTarget(resolution, resolution, { ...options, depthBuffer: false });
  const eye = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0, height);
  // Dark where the body touches the floor, nothing at the given height.
  const mark = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  mark.onBeforeCompile = (shader) => {
    const line = 'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );';
    if (!shader.fragmentShader.includes(line)) throw new Error('three.js changed its depth material: update look.js');
    shader.fragmentShader = shader.fragmentShader.replace(line, 'float near01 = 1.0 - fragCoordZ;\n\t\tgl_FragColor = vec4( vec3( 1.0 ), near01 * near01 );');
  };
  mark.blending = THREE.NoBlending;
  const blur = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, dir: { value: new THREE.Vector2() } }, vertexShader: FLAT, fragmentShader: BLUR, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur);
  quad.frustumCulled = false;
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.ShaderMaterial({
      uniforms: { map: { value: a.texture }, color: { value: new THREE.Color(color) }, opacity: { value: opacity } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'uniform sampler2D map; uniform vec3 color; uniform float opacity; varying vec2 vUv; void main() { gl_FragColor = vec4( color, texture2D( map, vec2( vUv.x, 1.0 - vUv.y ) ).a * opacity );\n#include <colorspace_fragment>\n}',
      transparent: true,
      depthWrite: false,
    })
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = y;
  plane.renderOrder = 1;
  plane.castShadow = false;
  plane.receiveShadow = false;

  // Seen from below, near and far trade places: the shader above turns the mark back.
  // bodies: the objects that press on the floor. Everything else is left out.
  function update(scene, bodies, at = [0, 0]) {
    plane.position.x = at[0];
    plane.position.z = at[1];
    eye.position.set(at[0], 0, at[1]);
    eye.up.set(0, 0, 1);
    eye.lookAt(at[0], 1, at[1]);
    const was = { target: renderer.getRenderTarget(), alpha: renderer.getClearAlpha(), color: renderer.getClearColor(new THREE.Color()), auto: renderer.shadowMap.autoUpdate, back: scene.background, over: scene.overrideMaterial };
    const hidden = [];
    const keep = new Set();
    for (const body of bodies) body.traverse((o) => keep.add(o));
    scene.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      // Drawings on faces are transparent sheets and would leave square marks.
      if (!keep.has(o) || o.material.transparent) {
        o.visible = false;
        hidden.push(o);
      }
    });
    renderer.shadowMap.autoUpdate = false;
    scene.background = null;
    scene.overrideMaterial = mark;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(a);
    renderer.clear();
    renderer.render(scene, eye);
    scene.overrideMaterial = was.over;
    scene.background = was.back;
    for (const o of hidden) o.visible = true;
    for (let i = 0; i < 3; i++) {
      const step = (softness * (i + 1)) / resolution;
      for (const [from, to, dir] of [[a, b, [step, 0]], [b, a, [0, step]]]) {
        blur.uniforms.map.value = from.texture;
        blur.uniforms.dir.value.set(...dir);
        renderer.setRenderTarget(to);
        renderer.render(quad, flat);
      }
    }
    renderer.setRenderTarget(was.target);
    renderer.setClearColor(was.color, was.alpha);
    renderer.shadowMap.autoUpdate = was.auto;
  }
  return { plane, update };
}
