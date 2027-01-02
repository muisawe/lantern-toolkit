// The projector: draws shots and joins two of them into one picture.
//
// A shot is any object with { scene, camera } and, optionally:
//   update(t)          place everything for time t (seconds from the start of the shot)
//   draw(projector)    draw it another way than a plain render
//   page               the story world's page around it (see page.js)
// Whatever way a shot draws itself, it ends on the canvas. The projector copies
// the canvas into a texture, so a transition works on finished pictures and
// never has to know how they were made.
//
// Nothing here keeps time by itself: the same t always gives the same picture.

import { THREE } from '/engine3d/kit.js';
import { fine } from '/engine3d/picture.js';
import { TRANSITIONS } from './transitions/index.js';
import { PAGE } from './page.js';

const smear = Number(new URLSearchParams(globalThis.location?.search ?? '').get('smear')) || 0;
const FLAT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

export class Projector {
  constructor(canvas, { width = 1080, height = 1920, tone = THREE.NeutralToneMapping } = {}) {
    this.width = width;
    this.height = height;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = tone;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
    this.renderer = renderer;

    const copy = () => {
      const t = new THREE.FramebufferTexture(width, height);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      return t;
    };
    this.pictures = [copy(), copy(), copy()];
    // Where every visible point of a shot is in the world, at half size.
    const depth = () => {
      const w = Math.round(width / 2);
      const h = Math.round(height / 2);
      const texture = new THREE.DepthTexture(w, h);
      texture.type = THREE.UnsignedIntType;
      return new THREE.WebGLRenderTarget(w, h, { depthTexture: texture });
    };
    this.depths = [depth(), depth()];
    this.solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    this.inks = ['#FF0000', '#00FF00', '#0000FF'].map((color) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    this.black = new THREE.MeshBasicMaterial({ color: '#000000', side: THREE.DoubleSide });
    this.stencil = null;

    this.view = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.sheet.frustumCulled = false;
    this.materials = new Map();
  }

  // Draw one shot on the canvas, finished.
  show(shot, t = 0) {
    this.raw(shot, t);
    if (shot.page) this.page(shot);
  }

  // Lay the story world's page around what is on the canvas now.
  // still: 1 lets things step out over the margin, 0 keeps them inside.
  page(shot, still = 1) {
    const page = typeof shot.page === 'function' ? shot.page() : shot.page;
    const { over = [], ...settings } = page;
    const material = this.material('page', PAGE);
    const u = material.uniforms;
    u.A.value = this.keep(2);
    const popping = over.length > 0 && still > 0.001 && (settings.open ?? 0) < 0.999;
    u.mask.value = popping ? this.mark(shot, [over]) : null;
    this.set(material, 'page', { ...PAGE.settings, ...settings, pop: popping ? still : 0 });
    this.paint(material);
  }

  raw(shot, t = 0) {
    // While the shutter is open things go on moving. The drawings a picture is gathered from are then taken
    // one after the other in that time, and what moves fast leaves a soft trace. Only on request
    // (?smear=0.5, half the time of a picture), and never in the story world: a drawing has no shutter.
    const of = smear && shot.draw && !shot.twos ? fine : 1;
    for (let i = 0; i < of; i++) {
      if (shot.update) shot.update(t, of > 1 ? (((i + 0.5) / of - 0.5) * smear) / 24 : 0);
      shot.scene.updateMatrixWorld(true);
      shot.camera.updateMatrixWorld(true);
      this.renderer.setRenderTarget(null);
      this.renderer.toneMappingExposure = shot.exposure ?? 1;
      if (shot.draw) shot.draw(of > 1 ? { width: this.width, height: this.height, part: i, of } : this);
      else this.renderer.render(shot.scene, shot.camera);
    }
  }

  keep(slot) {
    this.renderer.setRenderTarget(null);
    this.renderer.copyFramebufferToTexture(this.pictures[slot]);
    return this.pictures[slot];
  }

  // Solid things only: glows and other see-through sheets have no place in space.
  measure(shot, slot) {
    const { renderer } = this;
    const { scene, camera } = shot;
    const hidden = [];
    scene.traverse((o) => {
      if ((o.isMesh || o.isPoints || o.isSprite || o.isLine) && o.visible && (o.material.transparent || o.material.depthWrite === false)) {
        o.visible = false;
        hidden.push(o);
      }
    });
    const was = { background: scene.background, over: scene.overrideMaterial, auto: renderer.shadowMap.autoUpdate };
    scene.background = null;
    scene.overrideMaterial = this.solid;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.depths[slot]);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    scene.background = was.background;
    scene.overrideMaterial = was.over;
    renderer.shadowMap.autoUpdate = was.auto;
    for (const o of hidden) o.visible = true;
    return this.depths[slot].depthTexture;
  }

  // Where chosen things are seen: the first group in red, the second in green, the
  // third in blue, black elsewhere.
  mark(shot, groups) {
    const { renderer } = this;
    this.stencil ??= new THREE.WebGLRenderTarget(this.width, this.height, { samples: 4 });
    const chosen = new Map();
    groups.forEach((things, i) => things.forEach((thing) => thing.traverse((o) => chosen.set(o, this.inks[i]))));
    const swapped = [];
    const hidden = [];
    shot.scene.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      if (o.material.transparent && !chosen.has(o)) {
        o.visible = false;
        hidden.push(o);
        return;
      }
      swapped.push([o, o.material]);
      o.material = chosen.get(o) ?? this.black;
    });
    const { background, fog } = shot.scene;
    Object.assign(shot.scene, { background: null, fog: null });
    const auto = renderer.shadowMap.autoUpdate;
    const colour = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(this.stencil);
    renderer.clear();
    renderer.render(shot.scene, shot.camera);
    renderer.setRenderTarget(null);
    renderer.setClearColor(colour, alpha);
    renderer.shadowMap.autoUpdate = auto;
    Object.assign(shot.scene, { background, fog });
    for (const [o, m] of swapped) o.material = m;
    for (const o of hidden) o.visible = true;
    return this.stencil.texture;
  }

  set(material, kind, values) {
    const u = material.uniforms;
    for (const [name, value] of Object.entries(values)) {
      if (!u[name]) throw new Error(`"${kind}" has no setting "${name}"`);
      const spot = u[name].value;
      if (spot?.isColor) spot.setStyle(value, THREE.LinearSRGBColorSpace);
      else if (spot?.isVector2 || spot?.isVector3 || spot?.isVector4) Array.isArray(value) ? spot.set(...value) : spot.copy(value);
      else u[name].value = value;
    }
  }

  paint(material) {
    this.sheet.material = material;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.sheet, this.view);
  }

  material(kind, def = TRANSITIONS[kind]) {
    if (this.materials.has(kind)) return this.materials.get(kind);
    if (!def) throw new Error(`No transition "${kind}". Available: ${Object.keys(TRANSITIONS).join(', ')}`);
    const u = (value) => ({ value });
    const uniforms = {
      A: u(null), B: u(null), depthA: u(null), depthB: u(null), mask: u(null), p: u(0), time: u(0), size: u(new THREE.Vector2(1080, (1080 * this.height) / this.width)), // layouts are measured in film pixels, whatever the canvas is
      unviewA: u(new THREE.Matrix4()), unviewB: u(new THREE.Matrix4()),
    };
    for (const name of Object.keys(def.spots ?? {})) uniforms[name] = u(new THREE.Vector2());
    if (def.spots) Object.assign(uniforms, { hasSun: u(0), hasMask: u(0) });
    for (const [name, value] of Object.entries(def.settings || {})) {
      uniforms[name] = u(typeof value === 'string' && value.startsWith('#') ? new THREE.Color().setStyle(value, THREE.LinearSRGBColorSpace) : Array.isArray(value) ? new THREE[`Vector${value.length}`](...value) : value);
    }
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader: FLAT, fragmentShader: HEAD + def.shader, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });
    this.materials.set(kind, material);
    return material;
  }

  // Join two shots. p runs from 0 (only `from`) to 1 (only `to`).
  // settings.keep:   things of `from` that stay in the picture longest.
  // settings.people: things of `from` that stay a little longer than the place they are in.
  join(kind, { from, to, tFrom = 0, tTo = 0, p, settings: { keep = [], people = [], ...settings } = {}, time = 0 }) {
    if (p <= 0) return this.show(from, tFrom);
    if (p >= 1) return this.show(to, tTo);
    const def = TRANSITIONS[kind];
    const material = this.material(kind);
    const u = material.uniforms;
    const unview = (camera, m) => m.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    // Inside the story world the page stays where it is and only the picture on it changes.
    let inside = def.inside && from.page && to.page;
    if (inside) {
      // Only while both pages look the same; otherwise each shot keeps its own.
      const frame = (shot, t) => {
        shot.update?.(t);
        const { open = 0, window = PAGE.settings.window } = typeof shot.page === 'function' ? shot.page() : shot.page;
        return `${open}|${window}`;
      };
      inside = frame(from, tFrom) === frame(to, tTo);
    }
    [[from, tFrom, 'A', 0], [to, tTo, 'B', 1]].forEach(([shot, t, name, slot]) => {
      if (inside) this.raw(shot, t);
      else this.show(shot, t);
      u[name].value = this.keep(slot);
      if (def.space?.includes(name)) {
        u[`depth${name}`].value = this.measure(shot, slot);
        unview(shot.camera, u[`unview${name}`].value);
      }
    });
    // Points of either world that the transition needs to find on the screen.
    for (const [name, [side, point]] of Object.entries(def.spots ?? {})) {
      const seen = this.spot(side === 'A' ? from.camera : to.camera, settings[point] ?? def.settings[point]);
      u[name].value.set(...seen);
    }
    if (def.spots) {
      u.hasSun.value = settings.sun ? 1 : 0;
      const staying = keep.length + people.length > 0;
      u.hasMask.value = staying ? 1 : 0;
      u.mask.value = staying ? this.mark(from, [keep, people]) : null;
    }
    u.p.value = p;
    u.time.value = time;
    this.set(material, kind, { ...def.settings, ...settings });
    this.paint(material);
    if (inside) this.page(p < 0.5 ? from : to, Math.max(0, Math.abs(p - 0.5) * 2 - 0.8) * 5);
  }

  // Where a point of the world is seen, 0..1 from the bottom left.
  spot(camera, point) {
    const v = (Array.isArray(point) ? new THREE.Vector3(...point) : point.clone()).project(camera);
    return [v.x / 2 + 0.5, v.y / 2 + 0.5];
  }

  gpu() {
    const gl = this.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
  }
}

// Shared by every transition. Pictures arrive finished (sRGB), so they are mixed
// as they look and written out unchanged.
const HEAD = `
	uniform sampler2D A, B, depthA, depthB, mask;
	uniform float p, time;
	uniform vec2 size;
	uniform mat4 unviewA, unviewB;
	varying vec2 vUv;
	#define TAU 6.2831853
	vec4 placeOf( sampler2D depth, mat4 unview, vec2 uv ) { // xyz in the world, w = 1 for open sky
		float d = texture2D( depth, uv ).x;
		vec4 v = unview * vec4( vec3( uv, d ) * 2.0 - 1.0, 1.0 );
		return vec4( v.xyz / v.w, step( 0.99999, d ) );
	}
	float hash( vec2 q ) { return fract( sin( dot( q, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
	float noise( vec2 q ) {
		vec2 i = floor( q ), f = fract( q );
		f = f * f * ( 3.0 - 2.0 * f );
		return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + 1.0 ), f.x ), f.y );
	}
	float cloud( vec2 q ) { return noise( q ) * 0.5 + noise( q * 2.03 + 7.1 ) * 0.27 + noise( q * 4.1 + 3.7 ) * 0.15 + noise( q * 8.3 + 1.3 ) * 0.08; }
	mat2 turn( float a ) { float c = cos( a ), s = sin( a ); return mat2( c, -s, s, c ); }
	// The eight-pointed star (khatam): two squares, one turned by 45 degrees.
	float khatam( vec2 q, float r ) {
		vec2 a = abs( q );
		vec2 b = abs( turn( TAU / 8.0 ) * q );
		return min( max( a.x, a.y ), max( b.x, b.y ) ) - r;
	}
`;
