// Six legs that stand on whatever ground there is, and crowds of one insect.
//
//   const body = insect(actor, { ground: (x, z) => place.height(x, z) });
//   body.set({ at: [1.2, -3], yaw: 40 });                       she stands there, feet on the ground
//   body.set({ path, s: 1.7 });                                 she has walked 1.7 metres along a path
//   body.set({ at, yaw, rear: 1, hands: { k: 1 } });            up on four legs, calling through her hands
//
// Nothing is posed bone by bone. A foot is set down at a spot of the ground and stays
// there until it is lifted, so it never slides, and on a pebble it stands on the pebble; the
// trunk rides on the feet, higher, lower, tilted, as they are. The legs go the insect way:
// front and hind of one side with the middle one of the other.
//
// Everything is a function of the numbers given: the same numbers, the same picture.
// Lengths marked "her units" are measured before the actor is scaled.
//
//   at, yaw       where she stands, in the space of whatever holds actor.root; degrees, 0 looks along +z
//   path, s       path(s) => [x, z, yaw] and the way she has gone on it, in metres. See track()
//   high          body up (above 0) or crouching (below), her units: -0.09 lies on the ground
//   shift         [x, z] the body over its feet, her units
//   pitch, roll, twist   degrees of the trunk on top of what the ground asks for; pitch below 0 lifts the front
//   rear          0 to 1: up on the four hind legs, the front ones free
//   head          [nod, yaw, lean] degrees; nod below 0 looks up
//   feel          { raise, out, wave, l, r }: feelers, raise -1 laid back … 0 at rest … 1 straight up;
//                 out spreads them (degrees); wave a time in seconds for the small feeling about;
//                 l and r add { raise, out } to one of them
//   belly         [nod, yaw] degrees of the belly
//   hands         { k, p, l: [x, y, z], r } front feet off the ground, k 0 to 1. Without places they are held
//                 round the mouth, to call; with places they are there, or p of the way from the mouth to them
//   tap           0 to 1: one front foot taps the ground, by the time in `wave`

import { THREE } from './kit.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const rad = THREE.MathUtils.degToRad;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (u) => u * u * (3 - 2 * u);
const UP = new THREE.Vector3(0, 1, 0);
const plain = (n) => n.replace(/[[\].:/]/g, '');

export const STRIDE = 0.3; // how far one whole step of every leg carries her, her units
const DUTY = 0.6; // share of a step that a foot spends on the ground

export function insect(a, { ground = null, stride = STRIDE, lift = 0.075, seed = 0 } = {}) {
  const J = a.info.rig.joint;
  const { LEGS, SOLE } = a.module;
  const V = (p) => new THREE.Vector3(...p);
  // Every leg: its bones, its joints at rest and how they lie to each other.
  const legs = [];
  for (const [side, k] of [['l', 1], ['r', -1]])
    LEGS.forEach((points, i) => {
      const [hip, knee, ankle, toe] = points.map(([x, y, z]) => V([x * k, y, z]));
      legs.push({
        side, i, k,
        hip: hip.clone().sub(V(J.hips)),
        thigh: knee.clone().sub(hip), shin: ankle.clone().sub(knee), foot: toe.clone().sub(ankle),
        toe,
        phase: (i + (k > 0 ? 0 : 1)) % 2 ? 0.5 : 0,
        bones: ['thigh', 'shin', 'foot'].map((b) => a.bone(`${b}${i + 1}.${side}`)),
      });
    });
  const hips = a.bone('hips');
  const rest = V(J.hips);
  const [chest, neck, head, waist, gaster] = ['chest', 'neck', 'head', 'waist', 'gaster'].map((n) => a.bone(n));
  const feelers = ['l', 'r'].map((s, n) => ({ k: n ? -1 : 1, bones: ['feeler', 'feelmid', 'feeltip'].map((b) => a.bone(`${b}.${s}`)), s }));

  const e = new THREE.Euler();
  const quat = (x, y, z, order = 'YXZ') => new THREE.Quaternion().setFromEuler(e.set(rad(x), rad(y), rad(z), order));
  const level = (x, z) => (ground ? ground(x, z) : 0);
  const normal = (x, z, d) => new THREE.Vector3(level(x - d, z) - level(x + d, z), 2 * d, level(x, z - d) - level(x, z + d)).normalize();

  // Where a foot is after s metres: on its spot, or on its way to the next one.
  function step(leg, path, s, size) {
    const S = stride * size;
    const cycle = s / S + leg.phase;
    const n = Math.floor(cycle);
    const f = cycle - n;
    const spot = (m) => {
      const [x, z, yaw] = path((m - leg.phase + DUTY / 2) * S);
      const [c, w] = [Math.cos(rad(yaw)), Math.sin(rad(yaw))];
      return [x + (leg.toe.x * c + leg.toe.z * w) * size, z + (-leg.toe.x * w + leg.toe.z * c) * size];
    };
    const from = spot(n);
    if (f < DUTY) return { x: from[0], z: from[1], y: level(...from), up: 0 };
    const u = (f - DUTY) / (1 - DUTY);
    const to = spot(n + 1);
    const w = ease(u);
    const [h0, h1] = [level(...from), level(...to)];
    return { x: from[0] + (to[0] - from[0]) * w, z: from[1] + (to[1] - from[1]) * w, y: h0 + (h1 - h0) * w, up: Math.sin(Math.PI * u) * lift * size + Math.max(0, Math.sin(Math.PI * u)) * Math.abs(h1 - h0) * 0.6 };
  }

  const inverse = new THREE.Matrix4();
  const place = new THREE.Matrix4();

  function set({ at = [0, 0], yaw = 0, path = null, s = 0, high = 0, shift = [0, 0], pitch = 0, roll = 0, twist = 0, rear = 0, head: look = [0, 0, 0], feel = {}, belly = [0, 0], hands = null, tap = 0 } = {}) {
    const { root } = a;
    const size = root.scale.x;
    const [x, z, turn] = path ? path(s) : [at[0], at[1], yaw];
    const [c, w] = [Math.cos(rad(turn)), Math.sin(rad(turn))];
    const feet = legs.map((leg) => {
      if (path) return step(leg, path, s, size);
      const [fx, fz] = [x + (leg.toe.x * c + leg.toe.z * w) * size, z + (-leg.toe.x * w + leg.toe.z * c) * size];
      return { x: fx, z: fz, y: level(fx, fz), up: 0 };
    });
    // The trunk rides on the feet.
    const mean = (list) => list.reduce((t, v) => t + v, 0) / list.length;
    const y = mean(feet.map((f) => f.y));
    const slope = (rowA, rowB, wide) => (mean(rowA) - mean(rowB)) / (wide * size);
    const rise = slope(feet.filter((_, i) => legs[i].i === 0).map((f) => f.y), feet.filter((_, i) => legs[i].i === 2).map((f) => f.y), 0.56);
    const side = slope(feet.filter((_, i) => legs[i].k > 0).map((f) => f.y), feet.filter((_, i) => legs[i].k < 0).map((f) => f.y), 0.62);
    const beat = path ? (s / (stride * size)) * Math.PI * 4 : 0;
    root.position.set(x, y, z);
    root.rotation.set(0, rad(turn), 0);

    const q = quat(pitch - 40 * rear - THREE.MathUtils.radToDeg(Math.atan(rise)) * 0.9, twist, roll + THREE.MathUtils.radToDeg(Math.atan(side)) * 0.9);
    const p = rest.clone().add(new THREE.Vector3(shift[0], high + 0.085 * rear + (path ? 0.006 * Math.cos(beat) : 0), shift[1] - 0.05 * rear));
    hips.position.copy(p);
    hips.quaternion.copy(q);
    // The belly hangs level behind, whatever the front does.
    waist.quaternion.copy(quat(0.45 * (40 * rear - pitch), 0, 0));
    gaster.quaternion.copy(quat(belly[0] + 0.3 * (40 * rear - pitch), belly[1], 0));
    chest.quaternion.identity();
    neck.quaternion.copy(quat(look[0] * 0.3 + 20 * rear, look[1] * 0.3, look[2] * 0.3));
    head.quaternion.copy(quat(look[0] * 0.7 + 14 * rear - 0.5 * pitch, look[1] * 0.7, look[2] * 0.7));

    // Feelers: they lead every movement of the mind.
    const { raise = 0, out = 0, wave = null } = feel;
    for (const f of feelers) {
      const own = feel[f.s] ?? {};
      const up = clamp(raise + (own.raise ?? 0), -1.2, 1.2);
      const t = wave === null ? 0 : wave;
      const n = wave === null ? 0 : 1;
      const life = n * (4.5 * Math.sin(t * 2.6 + f.k * 1.1 + seed) + 3 * Math.sin(t * 4.3 + f.k * 2 + seed * 1.7));
      const drift = n * 4 * Math.sin(t * 1.7 + f.k * 1.9 + seed * 0.6);
      const wide = (out + (own.out ?? 0) + drift) * f.k;
      const back = up > 0 ? -8 * up : -46 * up; // laid back along the head when it is low
      f.bones[0].quaternion.copy(quat((up > 0 ? back : up * 58) + life, 0, -wide));
      f.bones[1].quaternion.copy(quat((up > 0 ? -48 * up : up * 8) + life * 1.4, 0, -wide * 0.5));
      f.bones[2].quaternion.copy(quat((up > 0 ? -22 * up : 12 * up) + life * 1.6, 0, 0));
    }

    root.updateMatrix();
    inverse.copy(root.matrix).invert();
    place.compose(p, q, new THREE.Vector3(1, 1, 1));
    const back = q.clone().invert();
    legs.forEach((leg, n) => {
      const f = feet[n];
      let lifted = f.up;
      if (tap && leg.i === 0 && leg.k > 0) lifted += tap * 0.06 * size * Math.max(0, Math.sin((feel.wave ?? 0) * 14));
      const target = new THREE.Vector3(f.x, f.y + lifted, f.z).applyMatrix4(inverse);
      target.y += SOLE;
      const N = ground ? normal(f.x, f.z, 0.03 * size).applyQuaternion(root.quaternion.clone().invert()) : UP;
      // How the foot lies: along the ground, its tip a little down while it is in the air.
      const flat = new THREE.Quaternion().setFromUnitVectors(UP, N);
      if (f.up) flat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.5 * clamp(f.up / (lift * size), 0, 1)));
      const H = leg.hip.clone().applyMatrix4(place);
      let A = target.clone().sub(leg.foot.clone().applyQuaternion(flat));
      let bend = new THREE.Vector3(leg.k * (0.55 + 0.1 * leg.i), 1.15, [0.45, 0, -0.45][leg.i]);
      let free = 0;
      if (leg.i === 0 && (hands || rear > 0)) {
        // A front foot that has left the ground: hanging before the chest, or where it is asked to be.
        const k = clamp(hands ? hands.k ?? 1 : rear, 0, 1);
        let goal = H.clone().add(new THREE.Vector3(leg.k * 0.09, -0.1, 0.13));
        if (hands) {
          const place = hands[leg.side];
          const gone = place ? clamp(hands.p ?? 1, 0, 1) : 0;
          goal = V(mouthSide(leg.k));
          if (gone) goal.lerp(V(place), gone);
        }
        A = A.lerp(goal, ease(k));
        A.y += Math.sin(Math.PI * k) * 0.04;
        bend.lerp(new THREE.Vector3(leg.k * 1.3, 0.1, 0.1), k);
        free = k;
      }
      // Two bones to a point: the knee goes toward `bend`.
      const [l1, l2] = [leg.thigh.length(), leg.shin.length()];
      const line = A.clone().sub(H);
      const d = clamp(line.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-4);
      line.normalize();
      const far = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
      const side = Math.sqrt(Math.max(0, l1 * l1 - far * far));
      bend.addScaledVector(line, -bend.dot(line)).normalize();
      const knee = H.clone().addScaledVector(line, far).addScaledVector(bend, side);
      const ankle = H.clone().addScaledVector(line, d);
      const Qt = new THREE.Quaternion().setFromUnitVectors(leg.thigh.clone().normalize(), knee.clone().sub(H).normalize());
      const Qs = new THREE.Quaternion().setFromUnitVectors(leg.shin.clone().normalize(), ankle.clone().sub(knee).normalize());
      const Qf = flat;
      if (free) {
        // In the air it goes on in the line of the shin, curled a little toward her face.
        const dir = ankle.clone().sub(knee).normalize().add(new THREE.Vector3(-leg.k * 0.7, 0.15, 0.35)).normalize();
        Qf.slerp(new THREE.Quaternion().setFromUnitVectors(leg.foot.clone().normalize(), dir), free);
      }
      const [thigh, shin, foot] = leg.bones;
      thigh.quaternion.copy(back).multiply(Qt);
      shin.quaternion.copy(Qt.invert()).multiply(Qs);
      foot.quaternion.copy(Qs.invert()).multiply(Qf);
    });
    return api;

    // Beside the corners of the mouth, wherever the head is now.
    function mouthSide(k) {
      const m = new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
      for (const b of [chest, neck, head]) m.multiply(new THREE.Matrix4().compose(b.position, b.quaternion, b.scale));
      const h = a.info.headScale;
      const at = V(a.info.headAt).sub(V(J.head)).add(new THREE.Vector3(k * 0.72 * h, -0.5 * h, 0.62 * h));
      return at.applyMatrix4(m).toArray();
    }
  }

  const api = {
    set,
    // The way after which all six feet are down, at s or a little later: a good place to stop.
    halt: (s) => {
      const S = stride * a.root.scale.x;
      return Math.ceil((s / S - 0.05) * 2) * 0.5 * S + 0.05 * S;
    },
    stride: () => stride * a.root.scale.x,
  };
  return api;
}

// A path over the ground through points [x, z], measured in metres along its curve. Before
// the first and after the last point it goes straight on.
export function track(points, { closed = false } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), closed, 'centripetal');
  const N = 240;
  const at = curve.getPoints(N);
  const way = [0];
  for (let i = 1; i <= N; i++) way.push(way[i - 1] + at[i].distanceTo(at[i - 1]));
  const long = way[N];
  const heading = (i) => {
    const [p, q] = [at[Math.max(0, i - 2)], at[Math.min(N, i + 2)]];
    return Math.atan2(q.x - p.x, q.z - p.z);
  };
  const angles = at.map((_, i) => heading(i));
  for (let i = 1; i <= N; i++) while (angles[i] - angles[i - 1] > Math.PI) angles[i] -= 2 * Math.PI;
  for (let i = 1; i <= N; i++) while (angles[i] - angles[i - 1] < -Math.PI) angles[i] += 2 * Math.PI;
  const path = (s) => {
    if (s <= 0 || s >= long) {
      const [end, a, over] = s <= 0 ? [at[0], angles[0], s] : [at[N], angles[N], s - long];
      return [end.x + Math.sin(a) * over, end.z + Math.cos(a) * over, THREE.MathUtils.radToDeg(a)];
    }
    let [lo, hi] = [0, N];
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (way[m] <= s) lo = m;
      else hi = m;
    }
    const u = (s - way[lo]) / Math.max(1e-9, way[hi] - way[lo]);
    return [at[lo].x + (at[hi].x - at[lo].x) * u, at[lo].z + (at[hi].z - at[lo].z) * u, THREE.MathUtils.radToDeg(angles[lo] + (angles[hi] - angles[lo]) * u)];
  };
  Object.defineProperty(path, 'long', { value: long });
  return path;
}

// Another body of the same animal: it shares surfaces, colours and the drawn face with the
// first one, so whatever the first one's face does, they all do. Make two or three first
// ones for a crowd, each with its own tint and blink.
export function twin(a) {
  const root = clone(a.root);
  const bones = {};
  const parts = {};
  root.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (o.isSkinnedMesh) {
      parts[o.name] = o;
      o.frustumCulled = false;
    }
  });
  const bone = (n) => {
    const b = bones[plain(n)];
    if (!b) throw new Error(`${a.name} has no bone "${n}"`);
    return b;
  };
  return { name: a.name, variant: a.variant, root, parts, info: a.info, module: a.module, face: null, leader: a, bone };
}

// One surface instead of six, for crowds: fewer things to draw. Parts that are switched on
// and off stay apart.
export function welded(a, { apart = ['pincers'] } = {}) {
  const list = Object.values(a.parts).filter((p) => p.visible && !apart.includes(p.name) && !p.morphTargetDictionary);
  const [first] = list;
  first.geometry = mergeGeometries(list.map((p) => p.geometry));
  for (const p of list.slice(1)) {
    p.removeFromParent();
    delete a.parts[p.name];
  }
  return a;
}
