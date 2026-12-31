// The props we made ourselves, because the free ones formed crosses (a roofed well, a post-and-rail fence)
// or did not suit the clay look (a photographed basket). Each function returns a THREE.Group, about 1 unit tall.
// tools/own_models.mjs writes them to assets/models/<id>.glb.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const mat = (name, color, roughness = 0.85) => Object.assign(new THREE.MeshStandardMaterial({ color, roughness }), { name });
const join = (list) => mergeVertices(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g))), 1e-4);
const mesh = (name, geo, material) => Object.assign(new THREE.Mesh(geo, material), { name });
// Repeatable small variation: the same number in always gives the same number out.
const vary = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const torus = (r, tube, y, seg = 72, around = 8) => new THREE.TorusGeometry(r, tube, around, seg).rotateX(Math.PI / 2).translate(0, y, 0);

/** A ring of rounded stones, each course shifted by half a stone so joints never line up. No posts, no roof. */
export function well() {
  const g = new THREE.Group(); const R = 0.52, rows = 4, n = 11, h = 0.17;
  const tones = [mat('stone light', '#CDB28E'), mat('stone mid', '#BD9F7A'), mat('stone warm', '#B08E6B')], parts = [[], [], []];
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
    const k = r * n + i, a = ((i + (r % 2) / 2) / n) * Math.PI * 2, w = (2 * Math.PI * R) / n;
    const geo = new RoundedBoxGeometry(w * 0.99, h * 0.99, 0.19 + vary(k) * 0.025, 3, 0.042);
    geo.translate(0, h * (r + 0.5), R + vary(k + 50) * 0.014); geo.rotateY(a); parts[Math.floor(vary(k + 9) * 3)].push(geo);
  }
  parts.forEach((p, i) => g.add(mesh(`stones ${i + 1}`, join(p), tones[i])));
  const cap = [], c = 9;
  for (let i = 0; i < c; i++) { const geo = new RoundedBoxGeometry(((2 * Math.PI * R) / c) * 1.02, 0.1, 0.27, 3, 0.045); geo.translate(0, rows * h + 0.045, R); geo.rotateY(((i + 0.25) / c) * Math.PI * 2); cap.push(geo); }
  g.add(mesh('rim', join(cap), mat('rim stone', '#D9C2A0')));
  g.add(mesh('inside', new THREE.CylinderGeometry(R - 0.085, R - 0.085, rows * h, 40, 1, true).translate(0, (rows * h) / 2, 0), Object.assign(mat('inside', '#4A382C', 1), { side: THREE.BackSide })));
  g.add(mesh('water', new THREE.CircleGeometry(R - 0.08, 40).rotateX(-Math.PI / 2).translate(0, 0.2, 0), mat('water', '#2F5A60', 0.12)));
  return g;
}

/** A wooden pail with a rope handle. */
export function bucket() {
  const g = new THREE.Group(), wood = [], n = 12;
  for (let i = 0; i < n; i++) { const s = new RoundedBoxGeometry(0.205, 0.78, 0.06, 2, 0.022); s.translate(0, 0.39, 0.36); const p = s.attributes.position; for (let v = 0; v < p.count; v++) { const k = 0.8 + 0.2 * (p.getY(v) / 0.78); p.setX(v, p.getX(v) * k); p.setZ(v, p.getZ(v) * k); } s.computeVertexNormals(); s.rotateY((i / n) * Math.PI * 2); wood.push(s); }
  g.add(mesh('staves', join(wood), mat('pail wood', '#A8743F')));
  g.add(mesh('bottom', new THREE.CylinderGeometry(0.29, 0.29, 0.05, 32).translate(0, 0.05, 0), mat('pail floor', '#7E5530')));
  g.add(mesh('hoops', join([torus(0.348, 0.024, 0.2), torus(0.386, 0.024, 0.6)]), mat('hoop', '#6B4A33')));
  g.add(mesh('handle', new THREE.TorusGeometry(0.37, 0.024, 8, 40, Math.PI).scale(1, 0.9, 1).translate(0, 0.72, 0), mat('rope', '#D8BE8C')));
  return g;
}

/** A garden gate: boards side by side with no gaps, between two rounded clay posts. The leaf opens around its hinge. */
export function gate() {
  const g = new THREE.Group(), clay = mat('clay', '#D9B08A'), W = 0.86, n = 6, bw = W / n;
  for (const s of [-1, 1]) { const post = new THREE.LatheGeometry([[0, 1.18], [0.06, 1.172], [0.115, 1.13], [0.135, 1.06], [0.14, 0.9], [0.15, 0.4], [0.165, 0.03], [0.16, 0], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 32); g.add(mesh(s < 0 ? 'post left' : 'post right', post, clay)); g.children.at(-1).position.x = s * (W / 2 + 0.15); }
  const leaf = new THREE.Group(); leaf.name = 'leaf'; leaf.position.x = -W / 2; const a = [], b = [];
  for (let i = 0; i < n; i++) { const x = (i + 0.5) / n, h = 0.78 + 0.17 * Math.sin(x * Math.PI); const s = new RoundedBoxGeometry(bw * 0.985, h, 0.055, 3, 0.022); s.translate(x * W, h / 2 + 0.05, 0); (i % 2 ? b : a).push(s); }
  leaf.add(mesh('boards 1', join(a), mat('board light', '#B98350')), mesh('boards 2', join(b), mat('board dark', '#A9743F')));
  leaf.add(mesh('knob', new THREE.SphereGeometry(0.033, 20, 14).translate(W * 0.9, 0.52, 0.055), mat('knob', '#6B4A33')));
  g.add(leaf); return g;
}

/** A round woven basket with one arched handle. */
export function basket() {
  const g = new THREE.Group(), rows = 9, stakes = 26, weave = [[], []];
  class Ring extends THREE.Curve { constructor(r, y, o) { super(); Object.assign(this, { r, y, o }); } getPoint(t, p = new THREE.Vector3()) { const a = t * Math.PI * 2, r = this.r + 0.013 * Math.sin((a * stakes) / 2 * 1 + this.o); return p.set(Math.cos(a) * r, this.y, Math.sin(a) * r); } }
  for (let i = 0; i < rows; i++) { const k = i / (rows - 1), r = 0.3 + 0.14 * Math.sin(k * Math.PI * 0.62); weave[i % 2].push(new THREE.TubeGeometry(new Ring(r, 0.05 + i * 0.056, i % 2 ? Math.PI : 0), 260, 0.032, 7, true)); }
  g.add(mesh('weave 1', join(weave[0]), mat('straw light', '#D9B36C')), mesh('weave 2', join(weave[1]), mat('straw dark', '#C2974F')));
  const top = 0.3 + 0.14 * Math.sin(0.62 * Math.PI);
  g.add(mesh('rim', torus(top, 0.044, 0.05 + rows * 0.056), mat('rim', '#A97B3C')));
  g.add(mesh('floor', new THREE.CylinderGeometry(0.3, 0.29, 0.04, 36).translate(0, 0.035, 0), mat('floor', '#A97B3C')));
  g.add(mesh('handle', new THREE.TorusGeometry(top, 0.034, 10, 48, Math.PI).scale(1, 1.02, 1).translate(0, 0.05 + rows * 0.056, 0), mat('handle', '#C2974F')));
  return g;
}

/** An oval cradle woven like the basket, with a folded cloth inside. No slats. */
export function cradle() {
  const g = basket(); g.remove(g.getObjectByName('handle')); g.scale.set(1.45, 0.72, 0.95);
  const cloth = new THREE.SphereGeometry(0.4, 40, 20); cloth.scale(1, 0.32, 1).translate(0, 0.46, 0); g.add(mesh('cloth', cloth, mat('cloth', '#EFE3CC', 1)));
  const pillow = new RoundedBoxGeometry(0.26, 0.12, 0.42, 5, 0.058); pillow.translate(-0.2, 0.6, 0); g.add(mesh('pillow', pillow, mat('pillow', '#A9BBA8', 1)));
  const out = new THREE.Group(); out.add(g); return out;
}

/** A straw skep: rings of rope that close into a dome, with a small dark door. */
export function hive() {
  const g = new THREE.Group(), rows = 13, a = [], b = [];
  for (let i = 0; i < rows; i++) { const f = (i / (rows - 1)) * 1.45; (i % 2 ? b : a).push(torus(0.42 * Math.pow(Math.cos(f), 0.8), 0.052, 0.05 + 0.78 * Math.sin(f), 64, 10)); }
  g.add(mesh('straw 1', join(a), mat('straw light', '#DDB56B')), mesh('straw 2', join(b), mat('straw dark', '#CBA056')));
  g.add(mesh('top', new THREE.SphereGeometry(0.1, 24, 16).scale(1, 0.7, 1).translate(0, 0.83, 0), mat('top', '#CBA056')));
  const door = new THREE.SphereGeometry(0.105, 28, 18); door.scale(1, 1.05, 0.5).translate(0, 0.14, 0.445); g.add(mesh('door', door, mat('door', '#3A2618', 1)));
  return g;
}

/** A round cloth tent with soft folds and an open door. The one pole is inside, so no poles cross at the top. */
export function tent() {
  const g = new THREE.Group(), seg = 160, rows = 30, open = 0.5, pos = [], uv = [], idx = [];
  for (let r = 0; r <= rows; r++) for (let s = 0; s <= seg; s++) {
    const v = r / rows, u = s / seg, part = open * (1 - Math.pow(v, 1.5)) * 0.62, a = Math.PI / 2 + part + u * (Math.PI * 2 - 2 * part);
    const wall = v < 0.36, y = wall ? (v / 0.36) * 0.46 : 0.46 + ((v - 0.36) / 0.64) * 0.6;
    const base = wall ? 0.72 - 0.03 * (v / 0.36) : 0.69 * Math.pow(1 - (v - 0.36) / 0.64, 1.18) + 0.012;
    const fold = 0.022 * Math.sin(a * 16) * (1 - v) + (Math.abs(v - 0.36) < 0.03 ? 0.03 : 0), rad = base + fold;
    pos.push(Math.cos(a) * rad, y, Math.sin(a) * rad); uv.push(u, v);
  }
  for (let r = 0; r < rows; r++) for (let s = 0; s < seg; s++) { const i = r * (seg + 1) + s, j = i + seg + 1; idx.push(i, j, i + 1, i + 1, j, j + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  g.add(mesh('cloth', geo, Object.assign(mat('tent cloth', '#C9A77C', 0.95), { side: THREE.DoubleSide })));
  g.add(mesh('cap', new THREE.SphereGeometry(0.05, 24, 16).translate(0, 1.07, 0), mat('cap', '#8A5F3C')));
  g.add(mesh('rug', new THREE.CylinderGeometry(0.62, 0.62, 0.015, 48).translate(0, 0.008, 0), mat('rug', '#8E4A3B', 1)));
  return g;
}

export const OURS = { 'mdl-well': well, 'mdl-bucket': bucket, 'mdl-gate': gate, 'mdl-basket': basket, 'mdl-cradle': cradle, 'mdl-hive': hive, 'mdl-tent': tent };
