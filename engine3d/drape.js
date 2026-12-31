// Cloth that lies on the legs.
//
// A garment follows the bones with fixed weights. What is right for a step is not enough
// for a knee that comes up to the belt: the leg goes through the cloth. So whenever the legs
// have moved, every point of the cloth that is inside a leg, or almost, is laid on the
// outside of it. The cloth then bulges over the knee and hangs from it.
//
// It changes the points of the garment itself, so outlines and shadows follow, and it
// depends on the pose alone: the same pose always gives the same cloth.
//
// A character that wants it exports DRAPE (see art3d/cast/traveller.js):
//   parts  { name: [inner, outer] }: the garment and its border, and how far the two faces of
//          each stay off the leg; a border a little farther than the cloth it is sewn on
//   legs   radius of thigh, knee and ankle, trousers included
//   soft   within this distance of the leg the cloth begins to give way
//   under  height at rest below which cloth is looked at

import { THREE } from './kit.js';

const BONES = ['spine', 'chest', 'upperlegl', 'upperlegr', 'lowerlegl', 'lowerlegr'];
const smooth = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };

export function drape(a, { parts, legs: [thigh, knee, ankle], soft = 0.014, under = Infinity }) {
  const J = a.info.rig.joint;
  const bones = BONES.map((n) => a.bone(n));

  // The legs as they are modelled: two tapering limbs each, carried by their bones.
  const limbs = ['l', 'r'].flatMap((side) => [
    { bone: a.bone(`upperleg.${side}`), from: J[`upperleg.${side}`], to: J[`lowerleg.${side}`], r: [thigh, knee] },
    { bone: a.bone(`lowerleg.${side}`), from: J[`lowerleg.${side}`], to: J[`foot.${side}`], r: [knee, ankle] },
  ]).map((l) => ({ ...l, move: new THREE.Matrix4(), a: new THREE.Vector3(), b: new THREE.Vector3(), ab: new THREE.Vector3() }));

  const cloth = Object.entries(parts).filter(([n]) => a.parts[n]).map(([n, [inner, outer]]) => {
    const mesh = a.parts[n];
    const { position, normal, skinIndex, skinWeight } = mesh.geometry.attributes;
    const [p, m] = [position.array.slice(), normal.array.slice()];
    const [own, off] = [[], []];
    for (let i = 0; i < position.count; i++) {
      if (p[i * 3 + 1] > under) continue;
      own.push(i);
      // Which face of the cloth is it: the one toward the leg, or the one that is seen?
      const out = (p[i * 3] * m[i * 3] + p[i * 3 + 2] * m[i * 3 + 2]) / (Math.hypot(p[i * 3], p[i * 3 + 2]) || 1);
      off.push(inner + (outer - inner) * smooth(0.5 + out));
    }
    return { mesh, p, m, own, off, index: skinIndex.array, weight: skinWeight.array, changed: false };
  });

  const back = new THREE.Matrix4();
  const M = new THREE.Matrix4();
  const [Q, P, D, N, F] = Array.from({ length: 5 }, () => new THREE.Vector3());

  // S is what the weights make of the bones for one point: three columns and a shift.
  const S = new Float64Array(12);
  const weigh = (c, moves, i) => {
    S.fill(0);
    for (let k = 0; k < 4; k++) {
      const w = c.weight[i * 4 + k];
      if (!w) continue;
      const e = moves[c.index[i * 4 + k]];
      for (let r = 0; r < 3; r++) for (let col = 0; col < 4; col++) S[col * 3 + r] += w * e[col * 4 + r];
    }
  };
  const turned = (v, x, y, z) => v.set(S[0] * x + S[3] * y + S[6] * z, S[1] * x + S[4] * y + S[7] * z, S[2] * x + S[5] * y + S[8] * z);
  // The way back: what at rest is carried by S to the vector v.
  const undone = (v) => {
    const [c0, c1, c2] = [S[4] * S[8] - S[5] * S[7], S[5] * S[6] - S[3] * S[8], S[3] * S[7] - S[4] * S[6]];
    const det = S[0] * c0 + S[1] * c1 + S[2] * c2;
    if (Math.abs(det) < 1e-4) return false;
    return v.set(
      (c0 * v.x + c1 * v.y + c2 * v.z) / det,
      ((S[2] * S[7] - S[1] * S[8]) * v.x + (S[0] * S[8] - S[2] * S[6]) * v.y + (S[1] * S[6] - S[0] * S[7]) * v.z) / det,
      ((S[1] * S[5] - S[2] * S[4]) * v.x + (S[2] * S[3] - S[0] * S[5]) * v.y + (S[0] * S[4] - S[1] * S[3]) * v.z) / det,
    );
  };

  // Lays the point P on the legs. x, y, z: where it is at rest. N: the way out of the leg.
  const lift = (off, x, y, z) => {
    let deep = 0;
    N.set(0, 0, 0);
    for (let round = 0; round < 2; round++) for (const l of limbs) {
      const t = Math.min(1, Math.max(0, Q.subVectors(P, l.a).dot(l.ab) / l.long));
      Q.copy(l.a).addScaledVector(l.ab, t);
      const r = l.r[0] + (l.r[1] - l.r[0]) * t + off;
      D.subVectors(P, Q);
      const far = D.length();
      const d = far - r;
      if (d >= soft) continue;
      const by = d < -soft ? -d : (soft - d) ** 2 / (4 * soft);
      D.multiplyScalar(1 / Math.max(far, 1e-6));
      // Deep inside, the side is no longer clear: the point goes to the side of the leg on
      // which it lay when he stood.
      const lost = smooth((-d / r - 0.35) / 0.5);
      if (lost > 0) {
        F.set(x, y, z).applyMatrix4(l.move).sub(Q);
        F.addScaledVector(l.ab, -F.dot(l.ab) / l.long);
        if (F.lengthSq() > 1e-8) D.lerp(F.normalize(), lost).normalize();
      }
      P.copy(Q).addScaledVector(D, far + by);
      deep = Math.max(deep, by);
      N.addScaledVector(D, by);
    }
    return deep;
  };

  const write = (array, i, v) => { array[i * 3] = v.x; array[i * 3 + 1] = v.y; array[i * 3 + 2] = v.z; };

  const lay = () => {
    back.copy(a.root.matrixWorld).invert();
    const { bones: list, boneInverses } = cloth[0].mesh.skeleton;
    for (const l of limbs) {
      l.move.multiplyMatrices(back, l.bone.matrixWorld).multiply(boneInverses[list.indexOf(l.bone)]);
      l.a.set(...l.from).applyMatrix4(l.move);
      l.b.set(...l.to).applyMatrix4(l.move);
      l.long = l.ab.subVectors(l.b, l.a).lengthSq();
    }

    for (const c of cloth) {
      const { mesh, p, m, own, off } = c;
      const { skeleton, geometry: { attributes: { position, normal } } } = mesh;
      const moves = skeleton.bones.map((b, i) => M.multiplyMatrices(back, b.matrixWorld).multiply(skeleton.boneInverses[i]).toArray());
      if (c.changed) { position.array.set(p); normal.array.set(m); }
      let touched = false;
      for (let j = 0; j < own.length; j++) {
        const i = own[j];
        const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
        weigh(c, moves, i);
        turned(P, x, y, z);
        const [px, py, pz] = [P.x, P.y, P.z];
        P.x += S[9]; P.y += S[10]; P.z += S[11];
        const deep = lift(off[j], x, y, z);
        if (deep < 1e-5) continue;
        touched = true;
        P.x -= px + S[9]; P.y -= py + S[10]; P.z -= pz + S[11];
        if (!undone(P)) continue;
        write(position.array, i, P.set(x + P.x, y + P.y, z + P.z));
        // It faces the way the leg does there, or the light would still show the old fold.
        turned(F, m[i * 3], m[i * 3 + 1], m[i * 3 + 2]).normalize();
        const same = F.dot(N.normalize());
        F.lerp(N.multiplyScalar(Math.sign(same) || 1), 0.9 * smooth(deep / (2 * soft)) * smooth(Math.abs(same) * 2)).normalize();
        if (undone(F)) write(normal.array, i, F.normalize());
      }
      if (touched || c.changed) position.needsUpdate = normal.needsUpdate = true;
      c.changed = touched;
    }
  };

  // After every change of the legs, just before something is drawn or measured.
  let last = '';
  const update = a.root.updateMatrixWorld;
  a.root.updateMatrixWorld = function (force) {
    update.call(this, force);
    let now = '';
    for (const b of bones) now += `${b.quaternion.x.toFixed(5)},${b.quaternion.y.toFixed(5)},${b.quaternion.z.toFixed(5)},${b.quaternion.w.toFixed(5)};`;
    if (now === last) return;
    last = now;
    lay();
  };
}
