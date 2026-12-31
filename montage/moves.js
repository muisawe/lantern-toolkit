// Camera moves: the few we allow, with a speed limit built in.
//
// A move is { at, look, fov } at the start and at the end of the shot, both as
// plain numbers. Every move eases in and out, so a cut never lands on a camera at
// full speed, and none of them shakes.
//
//   still(view)                    the camera rests
//   push(view, { by: 0.06 })       comes closer by a share of the distance
//   pull(view, { by: 0.06 })       moves away
//   drift(view, { x: 0.12 })       slides sideways, looking at the same thing
//   rise(view, { y: 0.8 })         lifts or sinks; the move of the tall frame
//   follow(view, { to: view2 })    from one view to another
//
// view: { at: [x, y, z], look: [x, y, z], fov }

import { THREE } from '/engine3d/kit.js';

const copy = (v) => ({ at: [...v.at], look: [...v.look], fov: v.fov ?? 28 });
const lerp = (a, b, u) => a + (b - a) * u;
const along = (v, k) => v.at.map((a, i) => a + (v.look[i] - a) * k);

// Slow start, slow end, steady middle.
export const settle = (u) => {
  const e = 0.22;
  const x = Math.min(1, Math.max(0, u));
  const v = 1 / (1 - e);
  if (x < e) return (v * x * x) / (2 * e);
  if (x > 1 - e) return 1 - (v * (1 - x) ** 2) / (2 * e);
  return v * (x - e / 2);
};

const make = (name, a, b, { from = 0, to = 1, ease = settle } = {}) => ({ name, a, b, from, to, ease });

export const still = (v) => make('still', copy(v), copy(v));
export const push = (v, { by = 0.06, ...o } = {}) => make('push', copy(v), { ...copy(v), at: along(v, by) }, o);
export const pull = (v, { by = 0.06, ...o } = {}) => make('pull', { ...copy(v), at: along(v, by) }, copy(v), o);
export const drift = (v, { x = 0.12, ...o } = {}) => {
  const [a, b] = [copy(v), copy(v)];
  a.at[0] -= x / 2;
  b.at[0] += x / 2;
  return make('drift', a, b, o);
};
export const rise = (v, { y = 0.8, look = true, ...o } = {}) => {
  const [a, b] = [copy(v), copy(v)];
  a.at[1] -= y;
  if (look) a.look[1] -= y;
  return make('rise', a, b, o);
};
export const follow = (v, { to, ...o }) => make('follow', copy(v), copy(to), o);

// Place the camera for a share u (0..1) of the shot.
export function place(camera, move, u) {
  const k = move.ease(Math.min(1, Math.max(0, (u - move.from) / Math.max(1e-6, move.to - move.from))));
  const { a, b } = move;
  camera.position.set(...a.at.map((v, i) => lerp(v, b.at[i], k)));
  const fov = lerp(a.fov, b.fov, k);
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  camera.lookAt(...a.look.map((v, i) => lerp(v, b.look[i], k)));
  camera.updateMatrixWorld(true);
}

// The point of the world that is seen at a pixel, so many units away from the lens.
// Use it to hang the sun, a bird or a star exactly where the picture needs it.
export function behind(view, [x, y], distance, [w, h] = [1080, 1920]) {
  const probe = new THREE.PerspectiveCamera(view.fov ?? 28, w / h, 0.1, 1000);
  probe.position.set(...view.at);
  probe.lookAt(...view.look);
  probe.updateMatrixWorld(true);
  const ray = new THREE.Vector3((x / w) * 2 - 1, 1 - (y / h) * 2, 0.5).unproject(probe).sub(probe.position).normalize();
  return probe.position.clone().addScaledVector(ray, distance);
}

// How fast the picture itself moves, in frame widths per second: what slides past at
// the middle and near the corners of the frame, at the depth of the thing being looked
// at. The checker compares it with the limit in rules.js.
export function speed(move, seconds, aspect = 1080 / 1920) {
  const probe = new THREE.PerspectiveCamera(move.a.fov, aspect, 0.1, 1000);
  const steps = 48;
  const each = (seconds * (move.to - move.from)) / steps;
  let fastest = 0;
  for (let i = 0; i < steps; i++) {
    const u = (n) => move.from + ((move.to - move.from) * n) / steps;
    place(probe, move, u(i));
    const k = move.ease(i / steps);
    const depth = Math.hypot(...move.a.at.map((v, j) => lerp(v, move.b.at[j], k) - lerp(move.a.look[j], move.b.look[j], k)));
    const spots = [[0, 0], [0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]];
    const things = spots.map(([x, y]) => new THREE.Vector3(x, y, 0.5).unproject(probe).sub(probe.position).normalize().multiplyScalar(depth).add(probe.position));
    place(probe, move, u(i + 1));
    things.forEach((v, j) => {
      v.project(probe);
      fastest = Math.max(fastest, Math.hypot(v.x - spots[j][0], (v.y - spots[j][1]) / aspect) / 2 / each);
    });
  }
  return fastest;
}

// The match: put the camera of the next shot where one thing sits exactly where
// another thing sat at the end of the last shot, at the same place and size.
//   from: { camera, point: Vector3, size }   what the eye is on now (world size)
//   to:   { view, point: Vector3, size }     what it should find after the cut
// Returns a view for the next shot.
export function match(from, to) {
  const { camera } = from;
  camera.updateMatrixWorld(true);
  const spot = from.point.clone().project(camera);
  const depth = from.point.clone().applyMatrix4(camera.matrixWorldInverse).z * -1;
  const fov = to.view.fov ?? 28;
  const tan = (deg) => Math.tan(THREE.MathUtils.degToRad(deg / 2));
  const share = from.size / (2 * tan(camera.fov) * depth); // of the frame's height
  const far = to.size / (2 * tan(fov) * share);
  // Keep the direction the next shot was planned from; only distance and aim change.
  const dir = new THREE.Vector3(...to.view.look).sub(new THREE.Vector3(...to.view.at)).normalize();
  const probe = new THREE.PerspectiveCamera(fov, camera.aspect, 0.1, 1000);
  probe.position.set(0, 0, 0);
  probe.lookAt(dir);
  probe.updateMatrixWorld(true);
  const h = 2 * tan(fov) * far;
  const right = new THREE.Vector3().setFromMatrixColumn(probe.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(probe.matrixWorld, 1);
  const at = to.point.clone().addScaledVector(dir, -far).addScaledVector(right, (-spot.x * h * camera.aspect) / 2).addScaledVector(up, (-spot.y * h) / 2);
  return { at: at.toArray(), look: at.clone().addScaledVector(dir, far).toArray(), fov };
}
