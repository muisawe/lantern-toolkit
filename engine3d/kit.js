// Building blocks for the 3D look: soft matte materials, rounded primitives,
// simple two-bone arms and painted textures. Units are roughly metres.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export { THREE };

// Soft, slightly rough "clay toy" surface.
export function mat(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0, ...options });
}

function place(object, { pos, rot, scale, parent, name } = {}) {
  if (pos) object.position.set(pos[0], pos[1], pos[2]);
  if (rot) object.rotation.set(rot[0], rot[1], rot[2]);
  if (scale !== undefined) {
    if (Array.isArray(scale)) object.scale.set(scale[0], scale[1], scale[2]);
    else object.scale.setScalar(scale);
  }
  if (name) object.name = name;
  if (parent) parent.add(object);
  return object;
}

export function group(options) {
  return place(new THREE.Group(), options);
}

export function mesh(geometry, material, options = {}) {
  const object = new THREE.Mesh(geometry, material);
  object.castShadow = options.cast ?? true;
  object.receiveShadow = options.receive ?? true;
  return place(object, options);
}

export const sphere = (r, material, options) => mesh(new THREE.SphereGeometry(r, 48, 32), material, options);
export const capsule = (r, length, material, options) => mesh(new THREE.CapsuleGeometry(r, length, 10, 24), material, options);
export const box = (w, h, d, radius, material, options) => mesh(new RoundedBoxGeometry(w, h, d, 5, radius), material, options);
export const cylinder = (rTop, rBottom, h, material, options) => mesh(new THREE.CylinderGeometry(rTop, rBottom, h, 40), material, options);
export const cone = (r, h, material, options) => mesh(new THREE.ConeGeometry(r, h, 32), material, options);
export const torus = (r, tube, material, options) => mesh(new THREE.TorusGeometry(r, tube, 16, 48), material, options);

// Shape spun around the vertical axis. profile: [[radius, y], ...] from bottom to top.
// A smooth curve is drawn through the points.
export function lathe(profile, material, options = {}) {
  const curve = new THREE.SplineCurve(profile.map(([r, y]) => new THREE.Vector2(r, y)));
  const points = options.sharp ? profile.map(([r, y]) => new THREE.Vector2(r, y)) : curve.getPoints(40);
  for (const p of points) p.x = Math.max(0, p.x);
  const geometry = new THREE.LatheGeometry(points, 56, options.phiStart ?? 0, options.phiLength ?? Math.PI * 2);
  if (options.doubleSide) material.side = THREE.DoubleSide;
  return mesh(geometry, material, options);
}

// Flat outline pushed into depth. points: [[x, y], ...].
export function extrude(points, depth, material, options = {}) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: (options.bevel ?? 0) > 0,
    bevelSize: options.bevel ?? 0,
    bevelThickness: options.bevel ?? 0,
    bevelSegments: 3,
    curveSegments: 24,
  });
  return mesh(geometry, material, options);
}

// Outline of a door or window with a round top. Bottom centre at (0, 0).
export function archPoints(width, height, steps = 20) {
  const r = width / 2;
  const points = [[-r, 0], [r, 0], [r, height - r]];
  for (let i = 1; i < steps; i++) {
    const a = (Math.PI * i) / steps;
    points.push([Math.cos(a) * r, height - r + Math.sin(a) * r]);
  }
  points.push([-r, height - r]);
  return points;
}

// A capsule stretched between two points.
export function limb(a, b, radius, material, options = {}) {
  const A = new THREE.Vector3(a[0], a[1], a[2]);
  const B = new THREE.Vector3(b[0], b[1], b[2]);
  const object = capsule(radius, Math.max(0.0001, A.distanceTo(B)), material, options);
  object.position.copy(A).add(B).multiplyScalar(0.5);
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return object;
}

// Two-bone arm solved from where the hand should be. Animate `hand` (a
// position in the arm's parent space) and call update(): the elbow follows.
export class Arm {
  constructor(parent, { shoulder, upper, fore, radius, handRadius, sleeve, skin, pole = [0, -1, 0.2], hand }) {
    this.shoulder = new THREE.Vector3(...shoulder);
    this.upper = upper;
    this.fore = fore;
    this.pole = new THREE.Vector3(...pole).normalize();
    this.hand = new THREE.Vector3(...(hand || [shoulder[0], shoulder[1] - upper - fore + 0.02, shoulder[2]]));
    this.upperMesh = capsule(radius, upper, sleeve, { parent });
    this.foreMesh = capsule(radius * 0.92, fore, sleeve, { parent });
    this.elbowMesh = sphere(radius, sleeve, { parent });
    this.handMesh = sphere(handRadius, skin, { parent });
    this.update();
  }

  update() {
    const up = new THREE.Vector3(0, 1, 0);
    const toHand = this.hand.clone().sub(this.shoulder);
    const reach = THREE.MathUtils.clamp(toHand.length(), Math.abs(this.upper - this.fore) + 0.001, this.upper + this.fore - 0.001);
    const dir = toHand.normalize();
    const along = (this.upper * this.upper - this.fore * this.fore + reach * reach) / (2 * reach);
    const out = Math.sqrt(Math.max(0, this.upper * this.upper - along * along));
    const side = this.pole.clone().sub(dir.clone().multiplyScalar(this.pole.dot(dir)));
    if (side.lengthSq() < 1e-6) side.set(0, 0, 1);
    side.normalize();
    const elbow = this.shoulder.clone().add(dir.clone().multiplyScalar(along)).add(side.multiplyScalar(out));
    const wrist = this.shoulder.clone().add(dir.multiplyScalar(reach));

    this.upperMesh.position.copy(this.shoulder).add(elbow).multiplyScalar(0.5);
    this.upperMesh.quaternion.setFromUnitVectors(up, elbow.clone().sub(this.shoulder).normalize());
    this.foreMesh.position.copy(elbow).add(wrist).multiplyScalar(0.5);
    this.foreMesh.quaternion.setFromUnitVectors(up, wrist.clone().sub(elbow).normalize());
    this.elbowMesh.position.copy(elbow);
    this.handMesh.position.copy(wrist);
  }
}

// Seeded random numbers, so scattered details are identical on every run.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Texture painted with the 2D canvas API. draw(ctx, width, height).
export function painted(width, height, draw, { repeat, srgb = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
  }
  return texture;
}

// A flat picture standing in the scene (face details, soft glows).
export function decal(width, height, texture, options = {}) {
  // lit: shaded by the scene's lights like the surface it sits on (face details).
  // Otherwise it keeps its own brightness (glows, dust).
  const material = options.lit
    ? new THREE.MeshStandardMaterial({ map: texture, transparent: true, depthWrite: false, roughness: 0.9, opacity: options.opacity ?? 1 })
    : new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        toneMapped: options.toneMapped ?? true,
        opacity: options.opacity ?? 1,
        blending: options.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
  return mesh(new THREE.PlaneGeometry(width, height), material, { cast: false, receive: false, ...options });
}
