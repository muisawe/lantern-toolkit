// The cast's skeleton: the KayKit rig with each character's own proportions,
// and the rules that tie a sculpted surface to its bones.
//
// Runs in node (build tool) and in the page.

import * as THREE from 'three';
import { RIG_MEDIUM } from './rig_medium.js';

const ANKLE = 0.144; // height of the ankle: feet keep their size when legs grow

// proportions: 1 = as in the base rig.
//   legs, torso, neck, shoulders, arms, hips (width between the legs)
export function skeleton({ legs = 1, torso = 1, neck = 1, shoulders = 1, arms = 1, hips = 1 } = {}) {
  const bones = RIG_MEDIUM.map(([name, parent, t, r]) => {
    const move = [...t];
    const base = name.replace(/\.[lr]$/, '');
    if (name === 'hips') move[1] = ANKLE + (0.227 + 0.149) * legs - 0.114;
    if (name === 'spine' || name === 'chest') move[1] *= torso;
    if (name === 'head') move[1] *= neck;
    if (base === 'upperarm') move[0] *= shoulders;
    if (base === 'lowerarm' || base === 'wrist') move[1] *= arms;
    if (base === 'upperleg') move[0] *= hips;
    if (base === 'lowerleg' || base === 'foot') move[1] *= legs;
    return { name, parent, move, turn: [...r] };
  });
  const byName = Object.fromEntries(bones.map((b) => [b.name, b]));
  for (const bone of bones) {
    const local = new THREE.Matrix4().compose(new THREE.Vector3(...bone.move), new THREE.Quaternion(...bone.turn), new THREE.Vector3(1, 1, 1));
    bone.world = bone.parent ? byName[bone.parent].world.clone().multiply(local) : local;
  }
  const joint = {};
  for (const bone of bones) joint[bone.name] = new THREE.Vector3().setFromMatrixPosition(bone.world).toArray();
  return { bones, joint, index: Object.fromEntries(bones.map((b, i) => [b.name, i])), hipsScale: byName.hips.move[1] / 0.406 };
}

// A skeleton of our own, for characters the base rig does not fit (the cat).
// rows: [name, parent, [x, y, z] in model space]. Bones rest without rotation.
export function plainSkeleton(rows) {
  const at = Object.fromEntries(rows.map(([name, , p]) => [name, p]));
  const bones = rows.map(([name, parent, p]) => ({
    name,
    parent,
    move: parent ? p.map((v, i) => v - at[parent][i]) : [...p],
    turn: [0, 0, 0, 1],
    world: new THREE.Matrix4().makeTranslation(p[0], p[1], p[2]),
  }));
  return { bones, joint: at, index: Object.fromEntries(rows.map(([name], i) => [name, i])), hipsScale: 1 };
}

// ------------------------------------------------------------------ weights
const smooth = (t) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

// The whole piece follows one bone.
export const rigid = (bone) => () => [[bone, 1]];

// Blend from bone to bone along one coordinate. stops: [[value, bone], ...] in
// rising order; between two stops the influence passes smoothly from one to the
// next. axis: 0 = x, 1 = y, 2 = z.
export function along(axis, stops) {
  return (x, y, z) => {
    const v = axis === 0 ? x : axis === 1 ? y : z;
    if (v <= stops[0][0]) return [[stops[0][1], 1]];
    for (let i = 1; i < stops.length; i++) {
      if (v > stops[i][0]) continue;
      const [v0, b0] = stops[i - 1];
      const [v1, b1] = stops[i];
      if (b0 === b1) return [[b0, 1]];
      const t = smooth((v - v0) / (v1 - v0));
      return [
        [b0, 1 - t],
        [b1, t],
      ];
    }
    return [[stops[stops.length - 1][1], 1]];
  };
}

// Arm of either side, for geometry modelled along +x (left) or -x (right).
export function arm(rig, side, { chest = 0.05 } = {}) {
  const J = rig.joint;
  const s = J[`upperarm.${side}`][0];
  const e = J[`lowerarm.${side}`][0];
  const w = J[`wrist.${side}`][0];
  const h = J[`hand.${side}`][0];
  const k = Math.sign(s);
  const stops = [
    [Math.abs(s) - chest, 'chest'],
    [Math.abs(s) + 0.07, `upperarm.${side}`],
    [Math.abs(e) - 0.07, `upperarm.${side}`],
    [Math.abs(e) + 0.07, `lowerarm.${side}`],
    [Math.abs(w) - 0.03, `lowerarm.${side}`],
    [Math.abs(w) + 0.03, `wrist.${side}`],
    [Math.abs(h) + 0.02, `hand.${side}`],
  ];
  const f = along(0, stops);
  return (x, y, z) => f(x * k, y, z);
}

// Leg of either side, for geometry modelled downward.
export function leg(rig, side, { hips = 0.06 } = {}) {
  const J = rig.joint;
  const top = J[`upperleg.${side}`][1];
  const knee = J[`lowerleg.${side}`][1];
  const ankle = J[`foot.${side}`][1];
  return along(1, [
    [ankle - 0.02, `foot.${side}`],
    [ankle + 0.05, `lowerleg.${side}`],
    [knee - 0.05, `lowerleg.${side}`],
    [knee + 0.05, `upperleg.${side}`],
    [top - 0.02, `upperleg.${side}`],
    [top + hips, 'hips'],
  ]);
}

export function torso(rig) {
  const J = rig.joint;
  return along(1, [
    [J.hips[1] + (J.spine[1] - J.hips[1]) * 0.4, 'hips'],
    [J.spine[1] + (J.chest[1] - J.spine[1]) * 0.35, 'spine'],
    [J.spine[1] + (J.chest[1] - J.spine[1]) * 0.55, 'spine'],
    [J.chest[1] + 0.02, 'chest'],
  ]);
}

// Cloth hanging below the hips: near the waist it follows the hips, lower down
// it is carried by whichever leg is closer, and by both in the middle, so a
// skirt sways with a step and does not split. hang: how far above the knee the
// shin begins to carry it, and over what length it takes over. A hem that is tied
// to the thigh flies up to the belt with every step; a short one needs [0.17, 0.2].
// behind: how much of all this counts for the back of the cloth, which hangs from the
// hips when a knee comes up, and curls under them if it goes along. fade: from which z
// backward, and over what length, the front becomes the back. The wider, the calmer the
// hem runs down the side; a narrow one is torn by a knee that comes up high.
export function skirt(rig, { reach = 0.75, spread = 0.2, shin = 0.6, hang = [0.1, 0.3], behind = 1, fade = [0.06, 0.16] } = {}) {
  const J = rig.joint;
  const top = J['upperleg.l'][1] + 0.05;
  const knee = J['lowerleg.l'][1];
  const upper = torso(rig);
  return (x, y, z) => {
    if (y >= top) return upper(x, y, z);
    const goes = 1 - (1 - behind) * smooth((fade[0] - z) / fade[1]);
    const down = smooth((top - y) / Math.max(0.05, top - knee)) * reach * goes;
    const low = smooth((knee + hang[0] - y) / hang[1]) * shin * goes;
    const left = smooth((x + spread) / (2 * spread));
    return [
      ['hips', 1 - down],
      ['upperleg.l', down * left * (1 - low)],
      ['upperleg.r', down * (1 - left) * (1 - low)],
      ['lowerleg.l', down * left * low],
      ['lowerleg.r', down * (1 - left) * low],
    ];
  };
}

// Down on the left knee, the right foot flat in front: thigh and shin of each leg. A pose
// (actor.kneel) and the cut of a long garment made for it (kneelingDrape in
// art3d/cast/_human.js) go by the same directions.
export const KNEEL = { l: [[0.12, -1, -0.08], [0.04, -0.06, -1]], r: [[-0.3, -0.25, 1], [-0.06, -1, 0.04]] };
// Where that puts the joints while the hips stay where they are at rest, and how high the
// ground is then.
export function kneeling(rig) {
  const J = rig.joint;
  const along = (from, names, dir) => {
    const long = Math.hypot(...J[names[0]].map((v, i) => v - J[names[1]][i])) / Math.hypot(...dir);
    return from.map((v, i) => v + dir[i] * long);
  };
  const legs = Object.fromEntries(['l', 'r'].map((side) => {
    const hip = J[`upperleg.${side}`];
    const knee = along(hip, [`upperleg.${side}`, `lowerleg.${side}`], KNEEL[side][0]);
    return [side, { hip, knee, ankle: along(knee, [`lowerleg.${side}`, `foot.${side}`], KNEEL[side][1]) }];
  }));
  return { ...legs, floor: legs.r.ankle[1] - J['foot.r'][1] };
}

// Mix two weight rules: t(x, y, z) = 0 uses a, 1 uses b.
export const mixed = (a, b, t) => (x, y, z) => {
  const k = Math.min(1, Math.max(0, t(x, y, z)));
  if (k === 0) return a(x, y, z);
  if (k === 1) return b(x, y, z);
  return [...a(x, y, z).map(([n, w]) => [n, w * (1 - k)]), ...b(x, y, z).map(([n, w]) => [n, w * k])];
};

// Sum repeated bones, keep the strongest four, and normalise.
export function four(list) {
  const sum = new Map();
  for (const [bone, w] of list) if (w > 0.0005) sum.set(bone, (sum.get(bone) || 0) + w);
  const best = [...sum.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const total = best.reduce((s, [, w]) => s + w, 0) || 1;
  return best.map(([bone, w]) => [bone, w / total]);
}
