// A place: sky, light, ground, sculpted pieces, people and the finished picture.
//
//   const p = new Place({ scene, renderer, light: 'dusk' });
//   await p.load('courtyard');                       models/places/courtyard.glb
//   p.put('bench', { at: [0, 0, -1.4] });            a sculpted piece
//   await p.person('elder', 'tell', { at: [0, 0, 1] });
//   p.draw(camera);
//
// See art3d/places/courtyard.js for a complete example, and
// tools/new_place.mjs, which writes a working place to start from.

import { THREE, mesh, painted, rng } from './kit.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { actor } from './actor.js';
import { contactShadow, material, rimLight, surroundings } from './look.js';
import { Picture } from './picture.js';
import { skyOf } from './sky.js';
import { Air, sculpted } from './surface.js';
import { handLantern } from '/art3d/props3d.js';
import { sun as sunDisc } from '/montage/places/sun.js';
import { strike } from '/art3d/poses.js';
import { scaleOf } from '/art3d/cast/_world.js';

const dice = (i) => {
  const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

// ------------------------------------------------------------------ times of day
// sky: colours from top to bottom, the horizon at about 0.5
// sun: the light that throws shadows; at dusk it is the moon, from behind
// key, fill: light on faces, from the camera side; key also throws soft shadows
// far: colour pairs [top, foot] for hills or roofs, near to distant
export const LIGHTS = {
  dusk: {
    sky: [[0, '#171A45'], [0.2, '#2C2D6C'], [0.34, '#5E4A8C'], [0.47, '#D98A78'], [0.6, '#F2B885'], [1, '#F2B885']],
    stars: 90, moon: [0.76, 0.155, 22], skyLight: 1.9,
    dome: ['#8FA0E8', '#7A5040', 0.85],
    sun: ['#B9C8FF', 1.7, [3.5, 6.5, -4.5]],
    key: ['#FFF0E0', 1.7, [-2.6, 3.4, 6.2]],
    fill: ['#FFEFE2', 0.75, [2.2, 0.7, 6]],
    room: { sky: '#7C82C4', horizon: '#E8B48C', ground: '#8A5A40', windows: [[-3, 4, 4, 3, 9, '#FFE2BC'], [4, 4, -3, 2.4, 7, '#B9C8FF']] }, roomLight: 0.42,
    rim: { color: '#C9DCFF', strength: 0.7, from: [0.5, 0.5, -0.7] },
    haze: ['#8A6590', 9, 38], far: [['#4A3E7E', '#7C5A92'], ['#6A5090', '#A27498'], ['#8D6597', '#C38C9A']],
    exposure: 1.06, picture: { castColour: 1.0, castLight: 1.06, setLight: 0.94, glow: 3.2 },
  },
  day: {
    sky: [[0, '#6FB1D8'], [0.28, '#9ED0E4'], [0.46, '#EFE6C8'], [0.6, '#F7E9C6'], [1, '#F7E9C6']],
    sunDisc: [0.74, 0.15, 60], clouds: true, skyLight: 1,
    dome: ['#C4DFF2', '#E2BE84', 0.72],
    sun: ['#FFE2AE', 3.3, [-3.2, 6.2, -2.5]],
    key: ['#FFF3DE', 1.75, [-2.6, 3.6, 5.6]],
    fill: ['#DCEBFF', 0.42, [2.6, 1, 6]],
    room: { sky: '#BFE0F0', horizon: '#F7E9C6', ground: '#C9A57A', windows: [[-3, 4, 4, 3, 5, '#FFF4E2'], [4, 4, -3, 2.4, 4, '#DCE8FF']] }, roomLight: 0.55,
    rim: { color: '#FFF1D0', strength: 0.55, from: [-0.5, 0.6, -0.5] },
    haze: ['#E9D9B6', 9, 38], far: [['#B9B49A', '#E2D2AE'], ['#C3C6B4', '#E8DDBD'], ['#CFD6CC', '#EEE3C6']],
    exposure: 1.0, picture: { castColour: 1.02, castLight: 1.04, setLight: 0.97, setColour: 0.92, glow: 0 },
  },
  // Indoors by day, or on a grey afternoon: soft light from one window, a warm room.
  indoor: {
    sky: [[0, '#8FA6B8'], [0.5, '#C9D2D2'], [1, '#C9D2D2']], skyLight: 1,
    dome: ['#C9D4E6', '#9A6A4C', 0.75],
    sun: ['#CFE0FF', 1.1, [-2.6, 4.2, 3.0]],
    key: ['#FFEBD2', 1.45, [2.4, 3.0, 5.6]],
    fill: ['#FFEFE2', 0.6, [-2.4, 0.9, 6]],
    room: { sky: '#D9CDBE', horizon: '#E2C09C', ground: '#8A5A40', windows: [[-4, 3, 2, 3, 9, '#E6F0FF'], [3, 4, 4, 2.4, 6, '#FFE2BC']] }, roomLight: 0.5,
    rim: { color: '#DCE8FF', strength: 0.7, from: [-0.3, 0.6, -0.7] },
    haze: ['#8F93A8', 12, 60], far: [],
    exposure: 1.04, picture: { castColour: 1.0, castLight: 1.05, setLight: 0.93, glow: 2.4, from: 1.2, to: 4.6, blur: 0.85 },
  },
  // The same room in the evening: dim blue air, warm where the lamp reaches.
  lamplight: {
    sky: [[0, '#141A40'], [1, '#141A40']], skyLight: 1,
    dome: ['#6F78B8', '#5A3A36', 0.7],
    sun: ['#A9BCFF', 0.55, [-2.6, 4.2, 3.0]],
    key: ['#FFDDB4', 1.4, [2.0, 2.4, 5.6]],
    fill: ['#E0D4F0', 0.65, [-2.4, 0.9, 6]],
    room: { sky: '#7C82C4', horizon: '#E8B48C', ground: '#8A5A40', windows: [[-3, 4, 4, 3, 9, '#FFE2BC'], [4, 4, -3, 2.4, 7, '#B9C8FF']] }, roomLight: 0.3,
    rim: { color: '#C4D4FF', strength: 1.4, from: [-0.3, 0.6, -0.7] },
    haze: ['#3A2F58', 12, 60], far: [],
    exposure: 1.06, picture: { castColour: 1.0, castLight: 1.05, setLight: 0.9, glow: 3.2, from: 1.2, to: 4.6, blur: 0.85 },
  },
  // The story world: colours of an old painted page, clearer and calmer than home.
  noon: {
    sky: [[0, '#7FBCC4'], [0.3, '#B4D8CF'], [0.45, '#F2EDCF'], [0.55, '#FAF3D8'], [1, '#FAF3D8']], skyLight: 1,
    dome: ['#DDEBE8', '#E0B679', 1.05],
    sun: ['#FFF0CC', 2.5, [-2.6, 7.5, 2.2]],
    key: ['#FFF6E2', 0.95, [-2.2, 3.8, 6]],
    fill: ['#F3F4EA', 0.4, [2.6, 1, 6]],
    room: { sky: '#CDE6E4', horizon: '#FBF0CE', ground: '#D9B27A', windows: [[-3, 5, 4, 3, 5, '#FFF7E2'], [4, 4, -3, 2.4, 3, '#E4F0EE']] }, roomLight: 0.62,
    rim: { color: '#FFF6DA', strength: 0.5, from: [-0.4, 0.75, -0.45] },
    haze: ['#F1E4BE', 8, 34], far: [['#C99F6C', '#E2C48E'], ['#D3B183', '#EAD3A2'], ['#D9C39B', '#F1E2B8']],
    exposure: 1.0, picture: { castColour: 1.04, castLight: 1.02, setLight: 0.98, setColour: 0.94, glow: 0, from: 4, to: 22, blur: 0.8, ink: 0.55, brush: 1, clearSky: 1 },
  },
  // setTint colours the set alone, so night falls on the land and not on faces.
  // Haze and far hills are therefore given in grey.
  night: {
    sky: [[0, '#16225A'], [0.3, '#22357A'], [0.4, '#3E5EA2'], [0.48, '#7C97C4'], [1, '#7C97C4']],
    stars: 260, starsAt: [0.3, 0.46], skyLight: 1.1,
    dome: ['#90A6EA', '#4A4A78', 0.85],
    sun: ['#C6D4FF', 1.9, [3.2, 6.8, -3.2]],
    key: ['#FFEBD6', 1.25, [-2.4, 3.6, 6]],
    fill: ['#FFDDB8', 0.5, [2.4, 0.8, 6]],
    room: { sky: '#6F82BC', horizon: '#8FA0C0', ground: '#4A4A6A', windows: [[-3, 4, 4, 3, 7, '#DCE4FF'], [4, 4, -3, 2.4, 6, '#B9C8FF']] }, roomLight: 0.45,
    rim: { color: '#D6E2FF', strength: 0.85, from: [0.5, 0.6, -0.6] },
    haze: ['#A9AFC4', 9, 40], far: [['#5B6280', '#7F88A6'], ['#727A98', '#949CB6'], ['#8D95AF', '#A9B0C4']],
    exposure: 1.06, picture: { castColour: 1.0, castLight: 1.12, setLight: 0.98, setColour: 0.95, setTint: '#8398E4', glow: 3, from: 4, to: 22, blur: 0.8, ink: 0.55, brush: 1, clearSky: 1 },
  },
};

const loader = new GLTFLoader();
const rad = THREE.MathUtils.degToRad;

function shadowCaster([color, power, from], { target = [0, 0, 0], reach = 5, map = 2048, radius = 6, normalBias = 0.02 } = {}) {
  const light = new THREE.DirectionalLight(color, power);
  light.position.set(...from);
  light.target.position.set(...target);
  light.castShadow = true;
  light.shadow.mapSize.set(map, map);
  light.shadow.radius = radius;
  light.shadow.blurSamples = 18;
  light.shadow.bias = -0.0002;
  light.shadow.normalBias = normalBias;
  Object.assign(light.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: 30 });
  return light;
}

// One finishing room for each renderer: its pictures are large, places share them.
const rooms = new WeakMap();

export class Place {
  // focus: the middle of the action on the floor, where the family sits.
  // world: 'home', or 'story' for pictures that lie on the manuscript page.
  constructor({ scene = new THREE.Scene(), renderer, light = 'dusk', world = 'home', focus = [0, 0, 1.8], air = {} }) {
    this.scene = scene;
    this.renderer = renderer;
    this.world = world;
    this.light = typeof light === 'string' ? LIGHTS[light] : light;
    if (!this.light) throw new Error(`No light "${light}". Choose from: ${Object.keys(LIGHTS).join(', ')}`);
    this.focus = focus;
    this.library = {};
    this.people = {};
    this.cast = []; // what must stand out in the picture
    this.glow = []; // what shines
    this.over = []; // what may step out over the edge of the page
    this.hidden = new Set(); // pieces that some camera leaves out
    // What moves by itself: rain, a swaying palm, smoke. A place may set
    //   p.tick = (seconds) => { ... }
    // and it runs with the film. The same time must always give the same picture.
    this.tick = null;
    this.relief = null; // the height of the ground, once ground() has one
    const L = this.light;
    this.air = new Air({ hazeColor: L.haze[0], ...air });
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = L.exposure;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;

    scene.background = this.sky();
    scene.backgroundIntensity = L.skyLight;
    scene.fog = new THREE.Fog(...L.haze);
    scene.environment = surroundings(renderer, L.room);
    scene.environmentIntensity = L.roomLight;
    scene.add(new THREE.HemisphereLight(...L.dome));
    this.sun = shadowCaster(L.sun);
    this.key = shadowCaster(L.key, { target: [focus[0], 0.4, focus[2]], reach: 1.7, normalBias: 0.012 });
    this.fill = new THREE.DirectionalLight(L.fill[0], L.fill[1]);
    this.fill.position.set(...L.fill[2]);
    scene.add(this.sun, this.sun.target, this.key, this.key.target, this.fill);
    this.rim = rimLight(L.rim);
    this.marks = contactShadow(renderer, { size: 2.8, height: 0.1, color: '#1E0F2B', opacity: 0.6, resolution: 1024, y: 0.004 });
    scene.add(this.marks.plane);
  }

  sky() {
    const L = this.light;
    const K = 2; // drawn on a sheet of 540 x 960, twice as fine
    const things = painted(540 * K, 960 * K, (c) => {
      const [w, h] = [540, 960];
      c.scale(K, K);
      const random = rng(11);
      const [high, low] = L.starsAt ?? [0, 0.42];
      for (let i = 0; i < (L.stars ?? 0); i++) {
        c.fillStyle = `rgba(255,246,221,${(0.35 + random() * 0.6).toFixed(2)})`;
        c.beginPath();
        c.arc(random() * w, h * (high + random() * (low - high)), 0.6 + random() * 1.3, 0, 6.29);
        c.fill();
      }
      if (L.moon) {
        const [x, y, r] = [L.moon[0] * w, L.moon[1] * h, L.moon[2]];
        const halo = c.createRadialGradient(x, y, r * 0.8, x, y, r * 2.6);
        halo.addColorStop(0, 'rgba(255,240,200,0.35)');
        halo.addColorStop(1, 'rgba(255,240,200,0)');
        c.fillStyle = halo;
        c.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
        // A clean crescent: the disc less another disc.
        const m = document.createElement('canvas');
        m.width = m.height = r * 4 * K;
        const d = m.getContext('2d');
        d.scale(K, K);
        d.fillStyle = '#FFF2CC';
        d.beginPath();
        d.arc(r * 2, r * 2, r, 0, 6.29);
        d.fill();
        d.globalCompositeOperation = 'destination-out';
        d.beginPath();
        d.arc(r * 2 + r * 0.46, r * 2 - r * 0.22, r * 0.87, 0, 6.29);
        d.fill();
        c.drawImage(m, x - r * 2, y - r * 2, r * 4, r * 4);
      }
      if (L.sunDisc) {
        const [x, y, r] = [L.sunDisc[0] * w, L.sunDisc[1] * h, L.sunDisc[2]];
        const disc = c.createRadialGradient(x, y, 0, x, y, r * 2.5);
        for (const [at, color] of [[0, 'rgba(255,252,232,1)'], [0.18, 'rgba(255,248,215,0.95)'], [0.24, 'rgba(255,244,205,0.45)'], [1, 'rgba(255,244,205,0)']]) disc.addColorStop(at, color);
        c.fillStyle = disc;
        c.fillRect(0, 0, w, h);
      }
      if (L.clouds) {
        c.fillStyle = 'rgba(255,255,255,0.55)';
        for (const [x, y, r] of [[0.2, 0.2, 40], [0.3, 0.22, 30], [0.12, 0.23, 28], [0.5, 0.1, 34], [0.58, 0.115, 24]]) {
          c.beginPath();
          c.ellipse(w * x, h * y, r * 2, r * 0.7, 0, 0, 6.29);
          c.fill();
        }
      }
    });
    return skyOf(this.renderer, L.sky, things);
  }

  // ---------------------------------------------------------------- building
  async load(name) {
    const gltf = await loader.loadAsync(`/models/places/${name}.glb`);
    gltf.scene.traverse((o) => {
      if (o.isMesh) this.library[o.name] = o.geometry;
    });
    return this;
  }

  // The height of the ground at a spot.
  height(x, z) {
    return this.relief?.(x, z) ?? 0;
  }

  // Set down a sculpted piece. The same piece can be used many times.
  // at: [x, y, z]. on: [x, z] stands it on the ground, whatever its height there.
  // over: in a story, let it step out over the edge of the page.
  // shadow: false for a thing high on a wall, whose soft shadow would be a hard wedge.
  put(name, { on, at = on ? [on[0], this.height(...on), on[1]] : [0, 0, 0], turn = 0, scale = 1, tilt = 0, material, wash, roughness, over = false, shadow = true, parent = this.scene } = {}) {
    const geometry = this.library[name];
    if (!geometry) throw new Error(`No piece "${name}". Available: ${Object.keys(this.library).join(', ') || 'none, call load() first'}`);
    this.plainMaterial ??= sculpted(this.air);
    const o = mesh(geometry, material ?? (wash !== undefined || roughness !== undefined ? sculpted(this.air, { wash, roughness }) : this.plainMaterial), { parent });
    o.position.set(...at);
    o.rotation.set(0, rad(turn), rad(tilt));
    if (Array.isArray(scale)) o.scale.set(...scale);
    else o.scale.setScalar(scale);
    o.name = name;
    if (over) this.over.push(o);
    if (!shadow) o.castShadow = o.receiveShadow = false; // a receiver is drawn into these soft shadows too
    return o;
  }

  // relief: (x, z) => height, for dunes and slopes. Keep it 0 where people act.
  ground(material, { size = 30, at = [0, 0, 0], relief = null } = {}) {
    if (relief) {
      const n = 230;
      const g = new THREE.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2).translate(...at);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, at[1] + relief(p.getX(i), p.getZ(i)));
      g.computeVertexNormals();
      this.relief = (x, z) => at[1] + relief(x, z);
      return mesh(g, material, { parent: this.scene, cast: false });
    }
    const o = mesh(new THREE.PlaneGeometry(size, size), material, { parent: this.scene, cast: false });
    o.rotation.x = -Math.PI / 2;
    o.position.set(...at);
    return o;
  }

  // Spread small things about, the same way every time.
  // area: [x from, x to, z from, z to]. clear: circles [x, z, radius] to keep free,
  // where people stand and walk and between them and the camera.
  scatter(names, { count = 12, area = [-4, 4, -6, 3], clear = [], scale = [0.7, 1.25], seed = 1, sink = 0 } = {}) {
    const list = [names].flat();
    const spots = [];
    for (let i = 0; i < count * 14 && spots.length < count; i++) {
      const k = i * 5 + seed * 101;
      const [x, z] = [area[0] + (area[1] - area[0]) * dice(k), area[2] + (area[3] - area[2]) * dice(k + 1)];
      const size = scale[0] + (scale[1] - scale[0]) * dice(k + 2);
      if (clear.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r)) continue;
      if (spots.some((s) => Math.hypot(x - s.x, z - s.z) < 0.3 * (size + s.size))) continue;
      spots.push({ x, z, size });
      this.put(list[Math.floor(dice(k + 3) * list.length)], { at: [x, this.height(x, z) - sink * size, z], turn: 360 * dice(k + 4), scale: size });
    }
    return this;
  }

  // The sun as a thing in the sky, where this view sees the pixel at: the
  // lantern's flame turns into it when a story begins. size: radius in pixels.
  // Every shot has its own, and a shot shows only that one.
  hangSun(view, at = [800, 662], size = 36) {
    this.disc = sunDisc({ view: { at: view.at, look: view.look, fov: view.lens ?? 28 }, at, size, distance: 70 });
    this.disc.lookAt(...view.at); // round from a slanting view too
    this.scene.add(this.disc);
    (this.discs ??= []).push(this.disc);
    for (const disc of this.discs) disc.visible = disc === this.disc;
    return this.disc;
  }

  // An opening with light behind it: a lit room, or daylight in a window.
  // colors run from top to bottom, plain or as [where, color] with where 0 to 1.
  // Where captions cross an opening, let its top be dark.
  lit(width, height, at, colors, { turn = 0 } = {}) {
    const map = painted(8, 128, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      colors.forEach((color, i) => (Array.isArray(color) ? g.addColorStop(...color) : g.addColorStop(i / (colors.length - 1), color)));
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    });
    const o = mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map, fog: false }), { parent: this.scene, cast: false, receive: false });
    o.position.set(...at);
    o.rotation.y = rad(turn);
    return o;
  }

  // Layers of soft roofs or hills that grow paler with distance.
  distance({ kind = 'roofs', from = 9, seed = 100, high = 1 } = {}) {
    const steps = [0, 7, 17];
    this.light.far.forEach(([top, foot], layer) => {
      const random = rng(seed + layer);
      const group = new THREE.Group();
      group.position.z = -(from + steps[layer]);
      this.scene.add(group);
      const paint = (geometry, h) => {
        const p = geometry.attributes.position;
        const color = new Float32Array(p.count * 3);
        const [a, b, c] = [new THREE.Color(top), new THREE.Color(foot), new THREE.Color()];
        for (let i = 0; i < p.count; i++) c.copy(b).lerp(a, THREE.MathUtils.clamp((p.getY(i) + h / 2) / h, 0, 1) ** 0.8).toArray(color, i * 3);
        geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
        return geometry;
      };
      const flat = new THREE.MeshBasicMaterial({ vertexColors: true });
      for (let x = -22; x < 22; ) {
        const w = (kind === 'roofs' ? 2.4 : 6) + random() * (kind === 'roofs' ? 2.6 : 7);
        const h = ((kind === 'roofs' ? 1.4 : 1.1) + random() * 1.5 + layer * 0.5) * high;
        if (kind === 'roofs') {
          const g = new THREE.BoxGeometry(w, h, 0.8, 8, 8, 1);
          const p = g.attributes.position;
          for (let i = 0; i < p.count; i++) {
            const up = (p.getY(i) + h / 2) / h;
            p.setY(i, p.getY(i) - Math.abs(p.getX(i) / (w / 2)) ** 4 * 0.28 * up * up);
          }
          mesh(paint(g, h), flat, { parent: group, pos: [x + w / 2, h / 2, random() * 0.6], cast: false, receive: false });
          if (random() > 0.55) mesh(paint(new THREE.SphereGeometry(w * 0.3, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2), w * 0.6), flat, { parent: group, pos: [x + w / 2, h, 0], cast: false, receive: false });
          x += w + 0.1 + random() * 0.8;
        } else {
          mesh(paint(new THREE.SphereGeometry(1, 48, 24).scale(w * 0.75, h, 1.2), h * 2), flat, { parent: group, pos: [x + w / 2, 0, random()], cast: false, receive: false });
          x += w * 0.62;
        }
      }
    });
    return this;
  }

  // Out-of-focus leaves at the edges of the frame, placed by where they land in
  // the picture. Keep them above y 330 or beside the faces, clear of captions.
  // list: [[x, y, size, roll], ...] in pixels of a 1080 x 1920 frame.
  framing(camera, list, { color = ['#24402F', '#3F6A43', '#6E9A52'], distance = 3.3 } = {}) {
    camera.updateMatrixWorld(true);
    const map = painted(256, 256, (c, w) => {
      c.translate(w / 2, w * 0.95);
      const g = c.createLinearGradient(0, 0, 0, -w * 0.9);
      color.forEach((tone, i) => g.addColorStop(i / (color.length - 1), tone));
      c.fillStyle = g;
      for (const [turn, long, wide] of [[-1.2, 0.5, 0.15], [-0.62, 0.74, 0.19], [0, 0.9, 0.21], [0.62, 0.74, 0.19], [1.2, 0.5, 0.15]]) {
        c.save();
        c.rotate(turn);
        c.beginPath();
        c.ellipse(0, (-long * w) / 2, wide * w, (long * w) / 2, 0, 0, 6.29);
        c.fill();
        c.restore();
      }
    });
    const ahead = camera.getWorldDirection(new THREE.Vector3());
    for (const [x, y, size, roll] of list) {
      const ray = new THREE.Vector3((x / 1080) * 2 - 1, 1 - (y / 1920) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, fog: false, depthWrite: false }));
      leaf.position.copy(camera.position).addScaledVector(ray, distance / ray.dot(ahead));
      leaf.quaternion.copy(camera.quaternion);
      leaf.rotateZ(roll);
      leaf.scale.setScalar(size);
      leaf.renderOrder = 5;
      this.scene.add(leaf);
    }
    return this;
  }

  // the lantern: the only thing that glows. It lights its surroundings and
  // sets the pool of light on every surface.
  lantern({ at = [0, 0, 0], scale = 0.44, level = 1, door = 0, turn = 0 } = {}) {
    const lamp = handLantern(this.rim, { level, door });
    lamp.scale.setScalar(scale);
    lamp.position.set(at[0], at[1] + 0.62 * scale, at[2]);
    lamp.rotation.y = rad(turn);
    lamp.name = 'lantern';
    this.scene.add(lamp);
    const { light, glass, flame } = lamp.userData;
    Object.assign(light, { distance: 2.2, decay: 1.2 });
    const wide = flame.scale.clone();
    const { uPool, uPoolAt } = this.air.uniforms;
    uPoolAt.value.set(at[0], at[1] + 0.1, at[2]);
    // For acting: 0 asleep, 1 lit, a little above 1 when it opens.
    this.lamp = {
      body: lamp, glass, flame, glow: light,
      at: new THREE.Vector3(at[0], at[1] + 0.2 * scale, at[2]),
      set(v) {
        light.intensity = 1.3 * v;
        glass.emissiveIntensity = 0.12 + 1.13 * v;
        uPool.value = v * 0.75;
        flame.visible = v > 0.02;
        flame.scale.copy(wide).multiplyScalar(0.55 + 0.45 * Math.min(1.2, v));
      },
    };
    this.lamp.set(level);
    this.cast.push(lamp);
    this.glow.push(lamp.children.find((c) => c.material === glass), flame);
    return lamp;
  }

  // as: a second name, for somebody who is needed twice, like the cat with two bodies.
  async person(name, pose, { at = [0, 0, 0], turn = 0, variant, as = name, cushion = true } = {}) {
    const a = await actor(name, { rim: this.rim, variant });
    a.onSeat = !cushion;
    if (this.world === 'story') for (const o of a.fuzz) o.removeFromParent(); // a drawing shows fur by its strokes
    a.root.scale.setScalar(scaleOf(name));
    a.root.position.set(...at);
    a.root.rotation.y = rad(turn);
    this.scene.add(a.root);
    await strike(a, pose, { rim: this.rim });
    for (const o of a.added) if (o.userData.standIn) o.removeFromParent(); // the set has the real thing
    this.people[as] = a;
    this.cast.push(a.root);
    return a;
  }

  // A plain clay figure for framing a shot before its character exists. It is
  // measured like a person. tall: 0.7 a child, 1.0 to 1.12 a grown-up.
  //   lean    degrees it bends forward, from the hips
  //   reach   [[x, y, z], ...] places in the world its hands go to, one or two:
  //           { ...MARKS.man, lean: 30, reach: [[0.9, 0.4, 0.2], [0.8, 0.42, 0.2]] }
  standIn(name, { at = [0, 0, 0], turn = 0, tall = 1.05, color = '#A9654A', lean = 0, reach = [] } = {}) {
    const root = new THREE.Group();
    const head = tall * 0.21;
    const clay = material('felt', this.rim, { vertexColors: false, color });
    const skin = material('skin', this.rim, { vertexColors: false, color: '#D9A079' });
    const body = [[0, 0.2], [0.02, 0.215], [0.3, 0.17], [0.52, 0.13], [0.6, 0.07], [0.62, 0]].map(([y, r]) => new THREE.Vector2(r * tall, y * tall));
    // Above the hips everything turns about them; the robe below stays on the ground.
    const hips = tall * 0.26;
    const bend = (v) => {
      const a = rad(lean) * THREE.MathUtils.smoothstep(v.y, hips * 0.5, hips * 1.5);
      const [y, z] = [v.y - hips, v.z];
      return v.set(v.x, hips + y * Math.cos(a) - z * Math.sin(a), z * Math.cos(a) + y * Math.sin(a));
    };
    const robe = new THREE.LatheGeometry([new THREE.Vector2(0, 0), ...body.flatMap((q, i) => (i ? [0.25, 0.5, 0.75, 1].map((k) => body[i - 1].clone().lerp(q, k)) : [q]))], 40);
    if (lean) {
      const p = robe.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) p.setXYZ(i, ...bend(v.fromBufferAttribute(p, i)).toArray());
      robe.computeVertexNormals();
    }
    mesh(robe, clay, { parent: root });
    const face = new THREE.Group();
    face.position.copy(bend(new THREE.Vector3(0, tall - head, 0)));
    face.rotation.x = rad(lean) * 0.8;
    root.add(face);
    mesh(new THREE.SphereGeometry(head, 40, 28), skin, { parent: face });
    mesh(new THREE.SphereGeometry(head * 0.14, 16, 12), skin, { parent: face, pos: [0, -head * 0.12, head * 0.98] });
    root.position.set(...at);
    root.rotation.y = rad(turn);
    this.scene.add(root);
    root.updateMatrixWorld(true);
    reach.forEach((point, i) => {
      const from = bend(new THREE.Vector3((reach.length === 1 || i ? -1 : 1) * tall * 0.125, tall * 0.5, tall * 0.03));
      const way = root.worldToLocal(new THREE.Vector3(...point)).sub(from);
      const arm = mesh(new THREE.CylinderGeometry(tall * 0.032, tall * 0.045, way.length(), 16), clay, { parent: root });
      arm.position.copy(from).addScaledVector(way, 0.5);
      arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize());
      mesh(new THREE.SphereGeometry(tall * 0.042, 20, 14), skin, { parent: root }).position.copy(from).add(way);
    });
    this.people[name] = { root, face: { group: face, state: {}, set() {} }, info: { headScale: head } };
    this.cast.push(root);
    return this.people[name];
  }

  // ---------------------------------------------------------------- the picture
  // at, look: places in metres. lens: vertical angle in degrees (24 to 32 suits faces).
  static camera({ at, look, lens = 27, width = 1080, height = 1920 }) {
    const camera = new THREE.PerspectiveCamera(lens, width / height, 0.3, 80);
    camera.position.set(...at);
    camera.lookAt(...look);
    camera.updateMatrixWorld(true);
    return camera;
  }

  // This place as a shot for the cut sheet (montage/film.js):
  //   const yard = p.shot(CAMERAS.family);
  //   film.shot('lamp', { ...yard, move: push(yard.view), say: 'l02' })
  // only: the people this shot is about. Everybody else waits unseen, so ten shots can
  // share one place: p.shot(CAMERAS.well, { only: ['traveller'] }).
  // A camera may also carry
  //   hide     pieces to leave out, by name: what looks right in one frame can be a sliver
  //            at the edge of another
  //   focus    [x, y, z], what is sharp when it is not the middle of the place
  //   picture  settings of the finished picture for this camera alone
  shot(view, { only = null, ...more } = {}) {
    const camera = Place.camera(view);
    const seen = Object.entries(this.people).map(([name, a]) => [a.root, !only || only.includes(name)]);
    const missing = (only ?? []).filter((name) => !this.people[name]);
    if (missing.length) throw new Error(`Nobody called ${missing.join(', ')} is in this place. There are: ${Object.keys(this.people).join(', ')}`);
    const faces = Object.values(this.people).filter((a) => a.face).map((a) => [a.face, structuredClone(a.face.state)]);
    const disc = view.sun ? this.hangSun(view, ...view.sun) : null;
    const left = new Set();
    for (const name of view.hide ?? []) {
      let found = false;
      this.scene.traverse((o) => o.name === name && (left.add(o), this.hidden.add(o), (found = true)));
      if (!found) throw new Error(`This camera hides "${name}", but no piece has that name`);
    }
    return {
      scene: this.scene, camera, place: this, who: only ? Object.fromEntries(only.map((name) => [name, this.people[name]])) : this.people, light: this.lamp ?? null, disc, world: this.world, exposure: this.light.exposure,
      view: { at: view.at, look: view.look, fov: view.lens ?? 28 },
      people: this.cast.filter((o) => o !== this.lamp?.body),
      // Story figures move twelve times a second, like drawings.
      ...(this.world === 'story' ? { page: { over: this.over }, twos: true } : {}),
      // Several shots share a place, so each starts from the same faces and light.
      reset: () => {
        for (const [root, on] of seen) root.visible = on;
        for (const other of this.discs ?? []) other.visible = other === disc;
        if (disc) disc.material.opacity = 1;
        for (const o of this.hidden) o.visible = !left.has(o);
        const now = globalThis.__film?.master.time() ?? this.time ?? 0;
        this.tick?.(this.world === 'story' ? Math.floor(now * 12) / 12 : now);
        this.lamp?.set(1);
        for (const [face, state] of faces) face.set(structuredClone(state));
      },
      draw: (p) => this.draw(camera, { width: p?.width, height: p?.height, focus: view.focus, settings: view.picture, part: p?.part, of: p?.of }),
      ...more,
    };
  }

  draw(camera, { width = 1080, height = 1920, plain = false, focus = null, settings = {}, part, of } = {}) {
    if (!rooms.has(this.renderer)) rooms.set(this.renderer, new Picture(this.renderer, width, height));
    this.picture = rooms.get(this.renderer);
    this.scene.updateMatrixWorld(true);
    this.marks.update(this.scene, this.cast, [this.focus[0], this.focus[2]]);
    const middle = focus ? new THREE.Vector3(...focus) : new THREE.Vector3(this.focus[0], 0.4, this.focus[2]);
    this.picture.draw(this.scene, camera, {
      cast: this.cast,
      ground: [this.marks.plane],
      glow: this.glow,
      lamp: this.lamp ? { light: this.lamp.glow, cast: this.cast.filter((o) => o !== this.lamp.body && o.name !== 'table' && o.visible) } : null,
      plain,
      part,
      of,
      settings: { focus: camera.position.distanceTo(middle), from: 0.9, to: 3.6, setColour: 0.84, touch: this.world === 'story' ? 0.34 : 0.66, ...this.light.picture, ...(this.glow.length ? {} : { glow: 0 }), ...settings },
    });
  }
}
