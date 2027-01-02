// From one pose to another, the way a body does it. The use is described in motion.js.
//
// What makes a movement look alive, and what show() does about it:
//   order    The eyes go first, then the head and the back, then the arm, the hand last.
//   weight   Before a large movement the body gathers itself a little the other way, and an arm
//            that arrives goes a little too far and comes back.
//   flow     A pose that is only passed on the way to the next one is not a stop.
//   holding  A foot on the floor and a hand on a knee stay where they are while the body moves.
//   face     It changes faster than the body, and the eyes blink when the head turns far.
//   hands    One shape becomes another at the fastest moment, by way of the relaxed hand.
//
// Every pose is still reached at its own second, and the same t always gives the same picture.

import { THREE } from './kit.js';
import { manner } from './manner.js';
import { posesOf, strike } from '/art3d/poses.js';

const V3 = THREE.Vector3;
const Q4 = THREE.Quaternion;
const RAD = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// A way from 0 to 1 that starts and ends at rest, and the two pieces that are added to it when
// it starts or ends with some speed. None of them has a corner.
const ease = (x) => { const u = clamp(x); return u * u * u * (u * (6 * u - 15) + 10); };
const leaving = (u) => u * (1 + u * u * (-6 + u * (8 - 3 * u)));
const arriving = (u) => u * u * u * (-4 + u * (7 - 3 * u));
// A body goes off quickly and lands softly: its fastest moment is before the middle of the way.
const soft = (x) => ease(clamp(x) ** 0.72);

// ------------------------------------------------------------------ numbers
// The part of the move in which each piece of the body goes its way.
const WHEN = { head: [0, 0.78], core: [0, 0.82], leg: [0, 0.86], upper: [0.04, 0.87], fore: [0.08, 0.91], hand: [0.13, 0.95], other: [0.04, 0.92] };
const pieceOf = (name) =>
  /^(head|neck)/.test(name) ? 'head'
    : /^(root|hips|spine|chest)/.test(name) ? 'core'
      : /^(upperleg|lowerleg|foot|toes)/.test(name) ? 'leg'
        : /^upperarm/.test(name) ? 'upper'
          : /^lowerarm/.test(name) ? 'fore'
            : /^(wrist|hand)/.test(name) ? 'hand' : 'other';
// How far a piece may go past its pose, in degrees, and how far it gathers itself before.
const PAST = { head: 5, core: 2.8, leg: 0, upper: 5, fore: 6, hand: 10, other: 4 };
const GATHER = { head: 3, core: 3.4, leg: 0, upper: 5, fore: 4, hand: 0, other: 0 };
const [SPRING, DAMP] = [9, 0.5]; // how quickly what went too far comes back
const SWING = SPRING * Math.sqrt(1 - DAMP * DAMP);
const PEAK = 0.547 / SPRING; // the furthest point of a spring that passes its rest at speed 1
const GATHERS = 0.2; // seconds
// What stands on four feet, or on two thin ones, has nobody to keep its feet in place: only its head
// and its tail may go too far.
const steady = (human, bone) => !human && !/^(head|neck|tail|ear)/.test(bone);
const BIG = 22; // degrees: from here on a movement is a large one
const PASSED = 0.08; // seconds: a stop shorter than this is none
const back = (t) => (t <= 0 ? 0 : (Math.exp(-DAMP * SPRING * t) * Math.sin(SWING * t)) / SWING);

// A turn as a vector (its axis, as long as its angle), and back.
const log = (q, out) => {
  const s = q.w < 0 ? -1 : 1;
  const n = Math.hypot(q.x, q.y, q.z);
  const k = n < 1e-9 ? 2 * s : (2 * Math.atan2(n, q.w * s) * s) / n;
  return out.set(q.x * k, q.y * k, q.z * k);
};
const exp = (x, y, z, out) => {
  const a = Math.hypot(x, y, z);
  const k = a < 1e-9 ? 0.5 : Math.sin(a / 2) / a;
  return out.set(x * k, y * k, z * k, Math.cos(a / 2));
};

const between = (p, q, k) => {
  if (typeof p === 'number' && typeof q === 'number') return p + (q - p) * k;
  if (Array.isArray(p) && Array.isArray(q) && p.length === q.length) return p.map((v, i) => between(v, q[i], k));
  if (p && q && typeof p === 'object' && typeof q === 'object' && !Array.isArray(p)) return Object.fromEntries(Object.keys(q).map((n) => [n, between(p[n] ?? q[n], q[n], k)]));
  return k < 0.5 ? p : q;
};

// ------------------------------------------------------------------ hands and feet in their place
const LIMBS = { 'arm.l': ['upperarm.l', 'lowerarm.l', 'wrist.l'], 'arm.r': ['upperarm.r', 'lowerarm.r', 'wrist.r'], 'leg.l': ['upperleg.l', 'lowerleg.l', 'foot.l'], 'leg.r': ['upperleg.r', 'lowerleg.r', 'foot.r'] };

// Where a bone is, in the character's own space.
const local = new THREE.Matrix4();
const placed = (a, bone, out) => {
  out.identity();
  for (let n = bone; n && n !== a.root; n = n.parent) out.premultiply(local.compose(n.position, n.quaternion, n.scale));
  return out;
};
const M = Array.from({ length: 4 }, () => new THREE.Matrix4());
const [S, E, W, P0, X, Y, Z] = Array.from({ length: 7 }, () => new V3());
const [A, B, C, D, F, G] = Array.from({ length: 6 }, () => new Q4());
const one = new V3();

// Bring the end of a limb to a place without changing the way it bends. share: 0 to 1.
function pin(a, limb, at, turn, share) {
  const [upper, lower, end] = LIMBS[limb].map((n) => a.bone(n));
  placed(a, upper.parent, M[0]).decompose(P0, A, one);
  placed(a, upper, M[1]).decompose(S, B, one);
  placed(a, lower, M[2]).decompose(E, C, one);
  placed(a, end, M[3]).decompose(W, D, one);
  const goal = X.copy(W).lerp(at, share);
  F.copy(D).slerp(turn, share);
  if (goal.distanceToSquared(W) > 1e-9) {
    const [l1, l2] = [S.distanceTo(E), E.distanceTo(W)];
    const line = Y.copy(goal).sub(S);
    const d = clamp(line.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    line.normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const bend = Z.copy(E).sub(S);
    bend.addScaledVector(line, -bend.dot(line));
    if (bend.lengthSq() < 1e-8) return; // a straight limb: nothing says where it would bend
    const joint = bend.normalize().multiplyScalar(out).addScaledVector(line, along); // from the shoulder
    G.setFromUnitVectors(P0.copy(E).sub(S).normalize(), one.copy(joint).normalize());
    const fore = P0.copy(W).sub(E).applyQuaternion(G).normalize();
    B.premultiply(G);
    C.premultiply(G);
    const want = line.multiplyScalar(d).sub(joint).normalize();
    C.premultiply(G.setFromUnitVectors(fore, want));
    upper.quaternion.copy(A.invert()).multiply(B);
    lower.quaternion.copy(B.invert()).multiply(C);
  }
  end.quaternion.copy(C.invert()).multiply(F);
}

// Is this hand lying on something: the body, the other hand, the floor, or a thing that
// another part of him carries? Then it neither swings nor goes too far. The numbers are in
// lengths of his back; they were read off every pose we have.
function resting(a, side, cut) {
  const J = a.info.rig.joint;
  const size = Math.abs(J['upperarm.l'][1] - J['upperleg.l'][1]);
  const palm = a.where(`handslot.${side}`);
  const high = palm.y / size;
  const near = (from, to) => {
    const [p, q] = [a.where(from), a.where(to)];
    const way = q.sub(p);
    return p.addScaledVector(way, clamp(palm.clone().sub(p).dot(way) / Math.max(1e-9, way.lengthSq()))).distanceTo(palm) / size;
  };
  if (high < (cut === 'seated' ? 0.8 : 0.16)) return true; // the floor, or the lap under a long robe
  if (a.where('handslot.l').distanceTo(a.where('handslot.r')) < 0.55 * size) return true;
  for (const s of ['l', 'r']) {
    const thigh = a.where(`lowerleg.${s}`).sub(a.where(`upperleg.${s}`)).normalize();
    if (Math.abs(thigh.y) < 0.75 && (near(`upperleg.${s}`, `lowerleg.${s}`) < 0.72 || near(`lowerleg.${s}`, `foot.${s}`) < 0.55)) return true;
  }
  if (high > 1.05 && near('hips', 'head') < 0.66) return true;
  const world = a.root.localToWorld(palm.clone());
  const scale = a.root.getWorldScale(one).x;
  if (a.face && a.face.group.localToWorld(new V3()).distanceTo(world) < 1.4 * a.info.headScale * scale) return true;
  const hand = a.bone(`hand.${side}`);
  return (a.added ?? []).some((o) => {
    if (/^gesture-/.test(o.name)) return false; // that is the hand itself, in a shape of its own
    let carried = false;
    for (let n = o; n && n !== a.root; n = n.parent) {
      if (n === hand) return false; // it is in this very hand
      carried ||= n.isBone;
    }
    const box = new THREE.Box3().setFromObject(o);
    // What no bone carries is furniture when it is large, and otherwise most likely what this hand holds.
    const large = Math.max(...box.getSize(new V3()).toArray()) > 1.2 * size * scale;
    return (carried || large) && box.expandByScalar(0.06 * size * scale).containsPoint(world);
  });
}

// ------------------------------------------------------------------ a pose, kept
// What an actor looks like at this moment: bones, clothes, face, things in hand.
function record(a) {
  const bones = [];
  a.root.traverse((o) => {
    if (o.isBone && !o.userData.sways) bones.push([o, o.position.clone(), o.quaternion.clone()]);
  });
  const human = a.info.rig.index['upperarm.l'] !== undefined;
  const cut = ['seated', 'kneeling'].find((c) => Object.entries(a.parts).some(([n, p]) => n.endsWith(`-${c}`) && p.visible)) ?? 'standing'; // which cut of its clothes
  const hands = {};
  for (const [n, p] of Object.entries(a.parts)) {
    const m = n.match(/^hand(\w+)([lr])$/);
    if (m && p.visible) hands[m[2]] = m[1];
  }
  const ends = human ? Object.fromEntries(Object.entries(LIMBS).map(([limb, [, , end]]) => {
    const [at, turn] = [new V3(), new Q4()];
    placed(a, a.bone(end), M[0]).decompose(at, turn, one);
    return [limb, { at, turn, rests: limb.startsWith('leg') || resting(a, limb.at(-1), cut) }];
  })) : null;
  return {
    bones,
    ends,
    hands,
    parts: Object.values(a.parts).map((p) => [p, p.visible]),
    face: a.face ? structuredClone(a.face.state) : null,
    cut,
    added: a.added ?? [],
  };
}

// Things a pose brings along only until there is a real one (stoneRing in props3d.js)
// carry userData.standIn. On a set they are left out.
export async function moves(a, { rim, standIns = false }, names) {
  const book = await posesOf(a.name);
  const poses = {};
  // Everything this person ever holds, whichever helper put it there: one person can act
  // in many shots, and only what the pose of this moment holds may be seen.
  const things = (a.things ??= new Set());
  for (const entry of new Set(names)) {
    const { as: name, from, adjust, rests = book[from]?.rests } = typeof entry === 'string' ? { as: entry, from: entry, rests: book[entry]?.rests } : entry;
    if (book[from]?.variant && book[from].variant !== a.variant && a.module.VARIANTS?.length > 1) throw new Error(`${a.name}'s pose "${from}" uses its body "${book[from].variant}": load that body for it`);
    await strike(a, from, { rim });
    adjust?.(a);
    a.root.updateMatrixWorld(true);
    // Keep what this pose holds; strike() would take it away at the next pose.
    const kept = record(a);
    if (rests !== undefined && kept.ends) for (const side of ['l', 'r']) kept.ends[`arm.${side}`].rests = String(rests || '').includes(side);
    if (!standIns) {
      for (const o of a.added) if (o.userData.standIn) o.removeFromParent();
      kept.added = a.added = a.added.filter((o) => !o.userData.standIn);
    }
    poses[name] = kept;
    for (const o of a.added) things.add(o);
    a.added = [];
  }
  const find = (n) => {
    if (!poses[n]) throw new Error(`${a.name}: ask for "${n}" in moves() first`);
    return poses[n];
  };
  const fits = (from, to) => {
    const [p, q] = [find(from), find(to)];
    if (p.cut !== q.cut) throw new Error(`${a.name}: "${from}" and "${to}" wear different cuts of the same clothes (${p.cut} and ${q.cut}). Cut between them.`);
  };
  // Clothes, hands and things. k: how far the hand is on its way.
  const relaxed = !!a.parts.handrelaxedl;
  const wear = (p, q, k) => {
    const half = k < 0.5 ? p : q;
    for (const [part, on] of half.parts) part.visible = on;
    for (const o of things) o.visible = half.added.includes(o);
    // Who takes a thing or lets go of it does so in one moment. Otherwise the fingers
    // pass through the relaxed hand.
    if (!relaxed || p === q || p.added.length !== q.added.length || p.added.some((o) => !q.added.includes(o))) return;
    for (const side of ['l', 'r']) {
      const [x, y] = [p.hands[side], q.hands[side]];
      if (x === y || x === 'relaxed' || y === 'relaxed' || Math.abs(k - 0.5) >= 0.13) continue;
      for (const shape of [x, y]) if (shape) a.parts[`hand${shape}${side}`].visible = false;
      a.parts[`handrelaxed${side}`].visible = true;
    }
  };

  // ---------------------------------------------------------------- a plan, thought through once
  const plans = new Map();
  const think = (plan, take) => {
    const key = `${take}|${plan.map(([at, n]) => `${at},${n}`).join('|')}`;
    if (plans.has(key)) return plans.get(key);
    const ways = [];
    for (let i = 1; i < plan.length; i++) {
      const [from, to] = [plan[i - 1][1], plan[i][1]];
      if (from === to) continue;
      const [p, q] = [find(from), find(to)];
      const start = Math.max(plan[i][0] - take, plan[i - 1][0]);
      const d = Math.max(1e-6, plan[i][0] - start);
      if (d > 0.01) fits(from, to);
      let far = 0;
      let head = 0;
      const bones = p.bones.map(([bone, at, turn], n) => {
        const [, at2, turn2] = q.bones[n];
        const r = log(A.copy(turn).invert().multiply(turn2), new V3());
        const piece = pieceOf(bone.name);
        const angle = r.length() / RAD;
        if (piece !== 'leg' && piece !== 'hand') far = Math.max(far, angle);
        if (piece === 'head' || piece === 'core') head += angle;
        const side = bone.name.at(-1);
        const arm = piece === 'upper' || piece === 'fore' || piece === 'hand' ? `arm.${side}` : null;
        return { bone, at, turn, r, shift: at2.clone().sub(at), piece, angle, when: steady(p.ends, bone.name) ? [0, 1] : [...WHEN[piece]], in: new V3(), out: new V3(), past: 0, gather: 0, free: [!arm || !p.ends?.[arm].rests, !arm || !q.ends?.[arm].rests] };
      });
      ways.push({ p, q, start, d, end: start + d, bones, far, head });
    }
    ways.forEach((w, i) => {
      const [before, next] = [ways[i - 1], ways[i + 1]];
      const waits = w.start - (before ? before.end : plan[0][0]);
      // Passed on the way: whatever goes on in the same direction does not stop here.
      if (next && next.start - w.end < PASSED) w.bones.forEach((b, n) => {
        const c = next.bones[n];
        const [x, y] = [b.r.clone().divideScalar(w.d), c.r.clone().divideScalar(next.d)];
        const [m, k] = [x.length(), y.length()];
        const same = m > 0.05 && k > 0.05 ? x.dot(y) / (m * k) : 0;
        if (same <= 0.1) return;
        const speed = x.divideScalar(m).add(y.divideScalar(k)).normalize().multiplyScalar(((2 * m * k) / (m + k)) * same);
        b.when[1] = 1;
        c.when[0] = 0;
        b.out.copy(speed);
        c.in.copy(speed);
        b.flows = c.flowed = true;
      });
      w.gathers = waits > GATHERS + 0.12 && w.far > BIG && w.d > 0.34;
      for (const b of w.bones) {
        const length = (b.when[1] - b.when[0]) * w.d;
        if (b.angle < 0.5 || steady(w.p.ends, b.bone.name)) continue;
        // Speed at the end, in shares of the way a second, so that it goes past by no more than this.
        if (!b.flows && b.free[1]) b.past = Math.min(0.95 / length, PAST[b.piece] / b.angle / PEAK) * ease(b.angle / 18);
        if (w.gathers && !b.flowed && b.free[0]) b.gather = Math.min(0.12, GATHER[b.piece] / b.angle);
      }
      // A head that turns far dips a little on its way.
      const turned = w.bones.find((b) => /^head/.test(b.bone.name));
      w.dip = turned && turned.angle > 20 ? Math.min(4.5, turned.angle * 0.09) : 0;
      if (w.p.face) {
        const [x, y] = [w.p.face.look, w.q.face.look];
        w.blinks = w.p.face.open > 0.5 && w.q.face.open > 0.5 && (w.head > 24 || Math.hypot(x[0] - y[0], x[1] - y[1]) > 0.7);
      }
    });
    if (plans.size > 400) plans.clear();
    plans.set(key, ways);
    return ways;
  };

  // The nod of a head, about its own body.
  const headBone = a.info.rig.index.head !== undefined ? a.bone('head') : null;
  const nodding = headBone && (() => {
    const rest = new Q4().setFromRotationMatrix(new THREE.Matrix4().extractRotation(a.info.rig.bones[a.info.rig.index.head].world));
    return new V3(1, 0, 0).applyQuaternion(rest.invert());
  })();

  const api = {
    poses,
    // Between two poses, k from 0 to 1, for a movement whose clock is the shot's own: a beat,
    // a lap, a tap. A little lead for the head and a little delay for the hands.
    blend(from, to, k, { lead = 0.12 } = {}) {
      const [p, q] = [find(from), find(to)];
      if (k > 0 && k < 1) fits(from, to);
      p.bones.forEach(([bone, at, turn], i) => {
        const [, at2, turn2] = q.bones[i];
        const early = /^(head|neck|hips|spine)/.test(bone.name) ? lead : /^(hand|wrist|lowerarm)/.test(bone.name) ? -lead : 0;
        const u = ease(k * (1 + 2 * lead) - lead + early);
        bone.position.lerpVectors(at, at2, u);
        bone.quaternion.slerpQuaternions(turn, turn2, u);
      });
      wear(p, q, k);
      if (a.face) a.face.set(between(p.face, q.face, ease(k)));
      a.free = p.ends && { l: 1 - ease(k) * +q.ends['arm.l'].rests - (1 - ease(k)) * +p.ends['arm.l'].rests, r: 1 - ease(k) * +q.ends['arm.r'].rests - (1 - ease(k)) * +p.ends['arm.r'].rests };
      return api;
    },

    // plan: [[seconds, pose], ...]. Each pose is reached at its time, after a move
    // of `take` seconds, and held until the next one begins. A move never starts before
    // the one before it has ended: where the times are closer than `take`, it is quicker.
    show(plan, t, { take = 0.7 } = {}) {
      const ways = think(plan, take);
      const i = ways.findLastIndex((w) => w.start <= t);
      const [last, now, next] = [ways[i - 1], ways[i], ways[i + 1]];
      if (!now && !next) return api.blend(plan[0][1], plan[0][1], 1);
      const calm = manner.quiet;
      const gathering = next?.gathers && !calm ? ease((t - next.start + GATHERS) / GATHERS) : 0;
      const base = now ?? next;
      base.bones.forEach((b, n) => {
        const { bone } = b;
        if (!now) {
          bone.position.copy(b.at);
          bone.quaternion.copy(b.turn);
        } else {
          const length = (b.when[1] - b.when[0]) * now.d;
          const from = now.start + b.when[0] * now.d;
          const u = clamp((t - from) / length);
          const gone = now.gathers && !calm ? b.gather : 0;
          const way = steady(now.p.ends, bone.name) ? ease(u) : soft(u);
          const k = way * (1 + gone) - gone + (calm ? 0 : b.past * length * arriving(u));
          const [x, y] = [length * leaving(u), length * arriving(u)];
          bone.position.copy(b.at).addScaledVector(b.shift, way);
          bone.quaternion.copy(b.turn).multiply(exp(b.r.x * k + b.in.x * x + b.out.x * y, b.r.y * k + b.in.y * x + b.out.y * y, b.r.z * k + b.in.z * x + b.out.z * y, A));
        }
        const ahead = gathering && next.bones[n].gather * gathering;
        if (ahead) { const { r } = next.bones[n]; bone.quaternion.multiply(exp(-r.x * ahead, -r.y * ahead, -r.z * ahead, A)); }
        if (!calm) for (const w of [now, last]) {
          if (!w) continue;
          const c = w.bones[n];
          const over = c.past && c.past * back(t - w.start - c.when[1] * w.d);
          if (over) bone.quaternion.multiply(exp(c.r.x * over, c.r.y * over, c.r.z * over, A));
        }
      });
      if (now?.dip && !calm) {
        const u = clamp((t - now.start) / (now.d * WHEN.head[1]));
        const down = now.dip * 16 * u * u * (1 - u) * (1 - u) * RAD;
        if (down) headBone.quaternion.multiply(A.setFromAxisAngle(nodding, down));
      }

      // Feet on the floor and hands on a knee keep their place.
      const k = now ? clamp((t - now.start) / now.d) : 0;
      if (base.p.ends) {
        a.free ??= {};
        for (const limb of Object.keys(LIMBS)) {
          const [p, q] = now ? [now.p.ends[limb], now.q.ends[limb]] : [next.p.ends[limb], next.p.ends[limb]];
          const arm = limb.startsWith('arm');
          if (arm) a.free[limb.at(-1)] = 1 - (p.rests ? 1 - ease(k) : 0) - (q.rests ? ease(k) : 0);
          if (!p.rests && !q.rests) continue;
          const stays = p.rests && q.rests && p.at.distanceTo(q.at) < 0.03;
          if (stays) {
            const u = soft(k / WHEN.core[1]);
            pin(a, limb, X.lerpVectors(p.at, q.at, u).clone(), D.slerpQuaternions(p.turn, q.turn, u).clone(), 1);
          } else {
            const [lets, takes] = [p.rests ? 1 - ease(k / 0.25) : 0, q.rests ? ease((k - 0.75) / 0.25) : 0];
            if (lets) pin(a, limb, p.at, p.turn, lets);
            else if (takes) pin(a, limb, q.at, q.turn, takes);
          }
        }
      }

      const { p, q } = now ?? { p: next.p, q: next.p };
      wear(p, q, clamp((k - WHEN.hand[0]) / (1 - WHEN.hand[0])));
      if (a.face) {
        const d = now?.d ?? 1;
        const at = now ? t - now.start - 0.12 * d : 0;
        const u = now ? ease(at / Math.min(0.26, 0.8 * d)) : 0;
        const face = between(p.face, q.face, u);
        // The eyes jump to the new place; they do not travel there.
        face.look = between(p.face.look, q.face.look, now ? ease((t - now.start - 0.02) / Math.min(0.13, 0.5 * d)) : 0);
        if (now?.blinks && !calm) {
          const lid = at + 0.03;
          if (lid >= 0 && lid < 0.2) face.open *= lid < 0.04 || lid > 0.16 ? 0.4 : 0;
        }
        a.face.set(face);
      }
      return api;
    },
  };
  return api;
}
