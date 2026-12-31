// Stage, camera, layers and animatable nodes.
//
// Every moving thing is a plain object of numbers that GSAP tweens. Nothing
// reaches the SVG until stage.render() writes those numbers out, so the browser
// preview and the frame-by-frame export always show the same picture.

const NS = 'http://www.w3.org/2000/svg';

export const W = 1080;
export const H = 1920;
export const FPS = 24;

// Area left clear by the Shorts interface. Faces, text and action stay inside.
export const SAFE = { x0: 48, y0: 288, x1: 888, y1: 1248 };
export const SAFE_CX = (SAFE.x0 + SAFE.x1) / 2;

const CX = W / 2;
const CY = H / 2;
const REF_DEPTH = 5; // depth of the character layer: moves 1:1 with the camera

const px = (n) => Math.round(n * 100) / 100;
const fine = (n) => Math.round(n * 100000) / 100000;

export function el(tag, attrs = {}, parent) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (parent) parent.appendChild(node);
  return node;
}

// Parse a string of SVG markup into a <g> appended to parent.
export function frag(markup, parent) {
  const doc = new DOMParser().parseFromString(`<svg xmlns="${NS}">${markup}</svg>`, 'image/svg+xml');
  const error = doc.querySelector('parsererror');
  if (error) throw new Error('Invalid SVG markup: ' + error.textContent.slice(0, 300));
  const g = el('g', {}, parent);
  for (const child of [...doc.documentElement.childNodes]) g.appendChild(document.importNode(child, true));
  return g;
}

// Seeded random numbers, so "random" art and motion are identical on every run.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// An element that can move, turn around a pivot, scale and fade.
export class Node {
  constructor(element, pivot = [0, 0]) {
    this.el = element;
    this.px = pivot[0];
    this.py = pivot[1];
    const base = element.getAttribute('transform');
    this.base = base ? base + ' ' : '';
    this.s = { x: 0, y: 0, rot: 0, sx: 1, sy: 1, o: 1 };
    this._t = null;
    this._o = null;
  }

  apply() {
    const s = this.s;
    const t =
      `${this.base}translate(${px(this.px + s.x)} ${px(this.py + s.y)}) rotate(${px(s.rot)}) ` +
      `scale(${fine(s.sx)} ${fine(s.sy)}) translate(${-this.px} ${-this.py})`;
    if (t !== this._t) {
      this.el.setAttribute('transform', t);
      this._t = t;
    }
    const o = s.o < 0.004 ? 0 : Math.min(1, px(s.o));
    if (o !== this._o) {
      this.el.setAttribute('display', o === 0 ? 'none' : 'inline');
      this.el.setAttribute('opacity', o);
      this._o = o;
    }
  }
}

// A group whose children are alternatives (mouth shapes, eye states).
// Exactly one child with a data-key is visible at a time.
export class Switch {
  constructor(element) {
    this.el = element;
    this.items = [...element.children].filter((c) => c.hasAttribute('data-key'));
    this.keys = this.items.map((c) => c.getAttribute('data-key'));
    this.s = { i: 0 };
    this._i = null;
  }

  index(key) {
    const i = this.keys.indexOf(key);
    if (i < 0) throw new Error(`Unknown key "${key}". Available: ${this.keys.join(', ')}`);
    return i;
  }

  apply() {
    const i = Math.round(this.s.i);
    if (i === this._i) return;
    this.items.forEach((c, k) => c.setAttribute('display', k === i ? 'inline' : 'none'));
    this._i = i;
  }
}

// One shot's world: depth layers seen through one camera.
export class Scene {
  constructor(stage, name) {
    this.name = name;
    this.g = el('g', { 'data-scene': name, display: 'none' }, stage.world);
    this.cam = { x: 0, y: 0, zoom: 1 };
    this.s = { on: 0 };
    this.layers = [];
    this._on = null;
  }

  // depth 5 is the character plane. Larger = further away = moves less.
  layer(name, depth, { blur = 0 } = {}) {
    const g = el('g', { 'data-layer': name }, this.g);
    if (blur) g.style.filter = `blur(${blur}px)`;
    this.layers.push({ g, p: REF_DEPTH / depth, t: null });
    return g;
  }

  apply() {
    const on = this.s.on > 0.5;
    if (on !== this._on) {
      this.g.setAttribute('display', on ? 'inline' : 'none');
      this._on = on;
    }
    if (!on) return;
    const { x, y, zoom } = this.cam;
    for (const layer of this.layers) {
      const scale = 1 + (zoom - 1) * layer.p;
      const t = `translate(${px(CX - x * layer.p)} ${px(CY - y * layer.p)}) scale(${fine(scale)}) translate(${-CX} ${-CY})`;
      if (t !== layer.t) {
        layer.g.setAttribute('transform', t);
        layer.t = t;
      }
    }
  }
}

export class Stage {
  // background: a colour behind everything, or null when the SVG is only an
  // overlay (captions and effects) on top of a 3D canvas.
  constructor(svg, { background = '#1b1c3a' } = {}) {
    this.svg = svg;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    this.defs = el('defs', {}, svg);
    if (background) el('rect', { width: W, height: H, fill: background }, svg);
    this.world = el('g', { 'data-group': 'world' }, svg); // scenes
    this.fx = el('g', { 'data-group': 'fx' }, svg); // paper grain, transitions
    this.ui = el('g', { 'data-group': 'ui' }, svg); // captions, source tag
    this.scenes = [];
    this.items = [];
  }

  scene(name) {
    const scene = new Scene(this, name);
    this.scenes.push(scene);
    return scene;
  }

  node(element, pivot) {
    return this.track(new Node(element, pivot));
  }

  sw(element) {
    return this.track(new Switch(element));
  }

  // Anything with an apply() method can be rendered with the stage.
  track(item) {
    this.items.push(item);
    return item;
  }

  // Add a gradient or other definition once, by id.
  def(id, markup) {
    if (this.defs.querySelector(`#${id}`)) return;
    const g = frag(markup, this.defs);
    while (g.firstChild) this.defs.appendChild(g.firstChild);
    g.remove();
  }

  render() {
    for (const scene of this.scenes) scene.apply();
    for (const item of this.items) item.apply();
  }
}

// Back-and-forth motion between two values from t0 to t1. `half` is the time
// of one swing; it is adjusted slightly so the motion ends exactly at t1.
export function osc(tl, target, prop, from, to, half, t0, t1, ease = 'sine.inOut') {
  const count = Math.max(1, Math.round((t1 - t0) / half));
  tl.fromTo(
    target,
    { [prop]: from },
    { [prop]: to, duration: (t1 - t0) / count, repeat: count - 1, yoyo: true, ease, immediateRender: false },
    t0
  );
}
