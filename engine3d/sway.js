// What hangs loose comes a little later: the end of a hijab, a tuft of hair, a long beard,
// the tail of a turban. The head turns, they follow, go a little too far and come to rest.
//
// A character that wants it exports SWAY (see art3d/cast/<name>.js), places in model space:
//   export const SWAY = [{ parts: ['hijab'], on: 'chest', from: [0, 1.4, 0.1], to: [0, 0.85, 0.2], hz: 2, most: 5 }]
//   parts  what moves; only as far as it hangs on the bone `on`
//   from   where it is held, and `to` where it is loosest: in between more and more of it moves
//   head   true: the two places are in head units, like the parts of a face
//   wide   only what lies within this distance of the line between them (one tuft of the hair)
//   hz     how quickly it swings: 1.5 heavy cloth, 3 a stiff tuft
//   damp   0 to 1: how soon it is still again
//   most   degrees it can be behind
//
// At rest nothing changes: the loose part gets a bone of its own that stands exactly where
// the old one does, so the model and its picture stay the same.
//
// It has a past, and a film must be able to show any moment without the ones before it. So
// the way of a whole shot is worked out once, when the shot is first seen (montage/film.js):
//   const trail = follow(actors, length, step, (t) => pose(t));
//   trail(t)     after the pose of that moment

import { THREE } from './kit.js';

const V3 = THREE.Vector3;
const Q4 = THREE.Quaternion;
const smooth = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };

export function sways(a, list) {
  const { rig } = a.info;
  a.sways = list.map(({ parts, on, from, to, head = false, wide = Infinity, hz = 2.2, damp = 0.32, most = 6 }) => {
    const { headAt, headScale } = a.info;
    const [pivot, tip] = [from, to].map((v) => (head ? new V3(...v).multiplyScalar(headScale).add(new V3(...headAt)) : new V3(...v)));
    const way = tip.clone().sub(pivot);
    const reach = head ? wide * headScale : wide;
    const carrier = a.bone(on);
    const old = rig.bones[rig.index[on]].world;
    const bone = new THREE.Bone();
    bone.name = `loose${parts[0]}`;
    bone.userData.sways = true; // no part of a pose (moves.js)
    bone.position.copy(pivot).applyMatrix4(old.clone().invert());
    const still = new Q4().setFromRotationMatrix(new THREE.Matrix4().extractRotation(old)).invert(); // its axes are the model's
    bone.quaternion.copy(still);
    carrier.add(bone);
    const inverse = new THREE.Matrix4().makeTranslation(...pivot.toArray()).invert();
    for (const name of parts) {
      const mesh = a.parts[name];
      if (!mesh) continue;
      const { skeleton, geometry: { attributes: { position, skinIndex, skinWeight } } } = mesh;
      const own = skeleton.bones.indexOf(carrier);
      const mine = skeleton.bones.length;
      const p = new V3();
      for (let i = 0; i < position.count; i++) {
        const along = p.fromBufferAttribute(position, i).sub(pivot).dot(way) / way.lengthSq();
        const aside = reach === Infinity ? 0 : p.addScaledVector(way, -along).length() / reach;
        const share = smooth(along) * smooth((1.15 - aside) / 0.45);
        if (share < 0.004) continue;
        const slots = [0, 1, 2, 3];
        const k = slots.find((n) => skinIndex.getComponent(i, n) === own && skinWeight.getComponent(i, n) > 0);
        if (k === undefined) continue;
        const free = slots.find((n) => skinWeight.getComponent(i, n) === 0);
        const w = skinWeight.getComponent(i, k);
        if (free === undefined) continue; // four bones already: this point stays with them
        skinWeight.setComponent(i, k, w * (1 - share));
        skinIndex.setComponent(i, free, mine);
        skinWeight.setComponent(i, free, w * share);
      }
      mesh.bind(new THREE.Skeleton([...skeleton.bones, bone], [...skeleton.boneInverses, inverse.clone()]), mesh.bindMatrix);
    }
    return { bone, carrier, still, hold: pivot.clone().applyMatrix4(old.clone().invert()), end: tip.clone().applyMatrix4(old.clone().invert()), way, hz, damp, most: THREE.MathUtils.degToRad(most) };
  });
}

// The world matrix of a bone from the turns as they are now, without touching anything else.
const local = new THREE.Matrix4();
const inWorld = (bone, out) => {
  out.identity();
  for (let n = bone; n; n = n.parent) out.premultiply(n.matrixAutoUpdate ? local.compose(n.position, n.quaternion, n.scale) : n.matrix);
  return out;
};

const M = new THREE.Matrix4();
const [P, S, D, W] = Array.from({ length: 4 }, () => new V3());
const [Q, R] = [new Q4(), new Q4()];

export function follow(actors, length, step, pose) {
  const loose = actors.flatMap((a) => a.sways ?? []);
  if (!loose.length) return () => {};
  const n = Math.max(1, Math.ceil(length / step - 1e-6));
  // Where the loose end would be if it were stiff.
  const stiff = loose.map(() => []);
  for (let i = 0; i <= n; i++) {
    pose(i * step);
    loose.forEach((l, k) => stiff[k].push(l.end.clone().applyMatrix4(inWorld(l.carrier, M))));
  }
  // The end follows that place on a spring.
  const FINE = Math.max(4, Math.round(step * 240));
  const h = step / FINE;
  const behind = loose.map((l, k) => {
    const pull = (2 * Math.PI * l.hz) ** 2;
    const drag = 2 * l.damp * 2 * Math.PI * l.hz;
    const x = stiff[k][0].clone();
    const v = new V3();
    const lag = [new V3()];
    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= FINE; j++) {
        W.lerpVectors(stiff[k][i - 1], stiff[k][i], j / FINE);
        v.addScaledVector(D.subVectors(W, x), pull * h).multiplyScalar(Math.max(0, 1 - drag * h));
        x.addScaledVector(v, h);
      }
      lag.push(x.clone().sub(stiff[k][i]));
    }
    return lag;
  });
  return (t) => {
    const at = Math.min(n, Math.max(0, t / step));
    const i = Math.min(n - 1, Math.floor(at));
    loose.forEach((l, k) => {
      D.lerpVectors(behind[k][i], behind[k][i + 1], at - i);
      inWorld(l.carrier, M).decompose(P, Q, S);
      D.applyQuaternion(R.copy(Q).multiply(l.still).invert()).divideScalar(S.x || 1);
      const [from, to] = [W.copy(l.way).normalize(), D.add(l.way).normalize()];
      const angle = from.angleTo(to);
      l.bone.quaternion.copy(l.still);
      if (angle < 1e-5) return;
      const axis = P.crossVectors(from, to).normalize();
      l.bone.quaternion.multiply(R.setFromAxisAngle(axis, l.most * Math.tanh(angle / l.most)));
    });
  };
}

// Back where it is held: for a shot in which nothing may move by itself.
export const settle = (actors) => { for (const a of actors) for (const l of a.sways ?? []) l.bone.quaternion.copy(l.still); };
