// Movement: from one pose to another, and walking without sliding feet.
//
//   const act = await moves(actor, { rim }, ['sit', 'explain', 'laugh']);
//   act.show([[0, 'sit'], [1.2, 'explain'], [4, 'laugh']], t);   poses at these seconds
//
// A pose changed for one shot only goes in the list with a name of its own:
//   { as: 'reach', from: 'tell', adjust: (a) => a.reach('r', [...]) }
//
//   const step = await walker(actor, { swing: 0.6 });
//   step.show(t);                               a moment of the walk, in place
//   actor.root.position.z = step.travel(t);     and this carries it along the ground
// travel() follows the foot that stands on the ground, so the slide stays under 3% of a step.
//
//   const live = alive(actor, { seed: 2 });
//   live(t, { mouth: lips(t), yaw: 12 });       after show(): breath, blinks, a head that
//                                               is never quite still, lips that speak
//
//   const climb = climber(actor, { rungs });    hand over hand up the stones of a wall
//   climb(3.4);                                 after 3.4 steps; backwards climbs down
//
// Everything is a function of time: the same t always gives the same picture.

import { THREE } from './kit.js';
import { clip } from './actor.js';
import { posesOf, strike } from '/art3d/poses.js';

const smooth = (x) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * u * (u * (6 * u - 15) + 10);
};

// What an actor looks like at this moment: bones, clothes, face, things in hand.
function record(a) {
  const bones = {};
  a.root.traverse((o) => {
    if (o.isBone) bones[o.uuid] = [o, o.position.clone(), o.quaternion.clone()];
  });
  return {
    bones: Object.values(bones),
    parts: Object.values(a.parts).map((p) => [p, p.visible]),
    face: a.face ? structuredClone(a.face.state) : null,
    cut: ['seated', 'kneeling'].find((c) => Object.entries(a.parts).some(([n, p]) => n.endsWith(`-${c}`) && p.visible)) ?? 'standing', // which cut of its clothes
    added: a.added ?? [],
  };
}

const between = (p, q, k) => (typeof p === 'number' && typeof q === 'number' ? p + (q - p) * k : Array.isArray(p) && Array.isArray(q) && p.length === q.length ? p.map((v, i) => between(v, q[i], k)) : k < 0.5 ? p : q);

// Things a pose brings along only until there is a real one (stoneRing in props3d.js)
// carry userData.standIn. On a set they are left out.
export async function moves(a, { rim, standIns = false }, names) {
  const book = await posesOf(a.name);
  const poses = {};
  // Everything this person ever holds, whichever helper put it there: one person can act
  // in many shots, and only what the pose of this moment holds may be seen.
  const things = (a.things ??= new Set());
  for (const entry of new Set(names)) {
    const { as: name, from, adjust } = typeof entry === 'string' ? { as: entry, from: entry } : entry;
    if (book[from]?.variant && book[from].variant !== a.variant && a.module.VARIANTS?.length > 1) throw new Error(`${a.name}'s pose "${from}" uses its body "${book[from].variant}": load that body for it`);
    await strike(a, from, { rim });
    adjust?.(a);
    if (!standIns) {
      for (const o of a.added) if (o.userData.standIn) o.removeFromParent();
      a.added = a.added.filter((o) => !o.userData.standIn);
    }
    // Keep what this pose holds; strike() would take it away at the next pose.
    poses[name] = record(a);
    for (const o of a.added) things.add(o);
    a.added = [];
  }
  const api = {
    poses,
    // Between two poses, k from 0 to 1. A little lead for the head and a little
    // delay for the hands, as in life.
    blend(from, to, k, { lead = 0.12 } = {}) {
      const [p, q] = [poses[from], poses[to]];
      if (!p || !q) throw new Error(`${a.name}: ask for "${!p ? from : to}" in moves() first`);
      if (p.cut !== q.cut && k > 0 && k < 1) throw new Error(`${a.name}: "${from}" and "${to}" wear different cuts of the same clothes (${p.cut} and ${q.cut}). Cut between them.`);
      p.bones.forEach(([bone, at, turn], i) => {
        const [, at2, turn2] = q.bones[i];
        const early = /^(head|neck|hips|spine)/.test(bone.name) ? lead : /^(hand|wrist|lowerarm)/.test(bone.name) ? -lead : 0;
        const u = smooth(k * (1 + 2 * lead) - lead + early);
        bone.position.lerpVectors(at, at2, u);
        bone.quaternion.slerpQuaternions(turn, turn2, u);
      });
      const half = k < 0.5 ? p : q;
      for (const [part, on] of half.parts) part.visible = on;
      for (const o of things) o.visible = half.added.includes(o);
      if (a.face) {
        const u = smooth(k);
        a.face.set(Object.fromEntries(Object.keys(q.face).map((key) => [key, between(p.face[key], q.face[key], u)])));
      }
      return api;
    },
    // plan: [[seconds, pose], ...]. Each pose is reached at its time, after a move
    // of `take` seconds, and held until the next one begins. A move never starts before
    // the one before it has ended: where the times are closer than `take`, it is quicker.
    show(plan, t, { take = 0.7 } = {}) {
      const starts = (n) => Math.max(plan[n][0] - take, n ? plan[n - 1][0] : -Infinity);
      const i = plan.findLastIndex((_, n) => starts(n) <= t);
      if (i <= 0) return api.blend(plan[0][1], plan[0][1], 1);
      return api.blend(plan[i - 1][1], plan[i][1], Math.min(1, (t - starts(i)) / Math.max(1e-6, plan[i][0] - starts(i))));
    },
  };
  return api;
}

// A walk made from a KayKit clip, fitted to this body and its clothes.
//   swing   0 to 1: how far the arms go
//   stride  0 to 1: how far the legs go. Above 0.8 knees push through hems, and above
//           0.6 through a sweater or a robe, which therefore start at 0.58
//   weary   0 to 1: bent back, hanging head, dragging arms
export async function walker(a, { name = 'Walking_A', file = 'MovementBasic', swing = 0.7, stride = a.parts.robe || a.parts.sweater ? 0.58 : 0.78, weary = 0, pace = 1 } = {}) {
  const c = await clip(name, file);
  const legs = ['upperleg.l', 'upperleg.r', 'lowerleg.l', 'lowerleg.r'];
  a.reset();
  a.sit(false);
  a.hands({ l: 'relaxed', r: 'relaxed' });
  const dressed = Object.values(a.parts).map((p) => [p, p.visible]); // standing clothes, both shoes on
  const pose = (t, stands = 0) => {
    a.reset(); // nothing is left of the pose before
    for (const [part, on] of dressed) part.visible = on;
    for (const o of a.things ?? []) o.visible = false;
    a.play(c, t * pace);
    if (stride < 1) a.soften(legs, 1 - stride).soften(['foot.l', 'foot.r'], a.parts.robe ? 0.55 : 0.3); // no kicked-up heels under a long hem
    // Arms hang by the body and swing with the opposite leg.
    const u = ((t * pace) / c.duration) * Math.PI * 2;
    for (const [side, k] of [['l', 1], ['r', -1]]) {
      const s = Math.sin(u + pose.phase) * k * 0.55 * swing * (1 - stands);
      a.arm(side, [0.3 * k, -1, s], [0.17 * k, -1, s + 0.24 + 0.12 * swing]);
    }
    if (weary) {
      const heavy = Math.sin(u * 2 + pose.phase);
      a.turn('spine', 9 * weary).turn('chest', 10 * weary, 0, 2.5 * weary * Math.sin(u)).turn('head', (14 + 3 * heavy) * weary, 0, -3 * weary * Math.sin(u));
    }
    if (stands) a.soften([...legs, 'foot.l', 'foot.r', 'toes.l', 'toes.r'], stands);
    // The clip was made for another body: keep the lower foot on the floor.
    const floor = Math.min(a.where('foot.l').y, a.where('foot.r').y) - rest;
    a.bone('hips').position.y -= floor;
  };
  a.reset();
  const rest = a.where('foot.l').y;
  // Where in the cycle the left leg is furthest forward, so arms go against legs,
  // and how far the standing foot goes back: that is the way over the ground.
  pose.phase = 0;
  const n = 96;
  const length = c.duration / pace;
  const feet = Array.from({ length: n + 1 }, (_, i) => {
    pose((i / n) * length);
    return ['foot.l', 'foot.r'].map((f) => a.where(f));
  });
  const front = feet.reduce((best, f, i) => (f[0].z - f[1].z > feet[best][0].z - feet[best][1].z ? i : best), 0);
  pose.phase = -Math.PI / 2 - (front / n) * Math.PI * 2;
  const way = [0];
  for (let i = 0; i < n; i++) {
    const f = feet[i][0].y + feet[i + 1][0].y <= feet[i][1].y + feet[i + 1][1].y ? 0 : 1; // the lower one carries
    way.push(way[i] + Math.max(0, feet[i][f].z - feet[i + 1][f].z));
  }
  // Metres walked after t seconds. The body slows and hurries a little, as in life.
  const travel = (t) => {
    const u = (((t / length) % 1) + 1) % 1;
    const i = Math.min(n - 1, Math.floor(u * n));
    return (Math.floor(t / length) * way[n] + way[i] + (way[i + 1] - way[i]) * (u * n - i)) * a.root.scale.x;
  };
  // To stop on the way, slow down to such a moment, where one foot passes the other, while the second
  // number of show(t, stands) goes from 0 to 1: the lifted foot comes down beside the one that stands.
  // Stopped anywhere else he balances on one leg, with the sole of the other shoe turned to us.
  const apart = feet.map((f) => f[0].z - f[1].z);
  const meet = apart.slice(0, n).flatMap((d, i) => (d === 0 || d * apart[i + 1] < 0 ? [((i + d / (d - apart[i + 1] || 1)) / n) * length] : []));
  const passing = (t) => { // the first one at t or later
    for (let c = Math.floor(t / length); ; c++) for (const m of meet) if (c * length + m >= t) return c * length + m;
  };
  return { show: pose, length, travel, passing, speed: (way[n] / length) * a.root.scale.x };
}

// Climbing a wall by the stones that stand out of it. The wall is before the climber, and we
// look on from the side. One hand and the foot across from it move at a time; everything that
// holds stays exactly on its stone while the body passes it. That, more than any pose, makes a
// climb believable: a body that slides along a wall looks lifted by a string.
//   rungs  { z, x, gap, y } in metres: the front edges of the stones lie z before the middle of
//          the body, x to its left and to its right, one every gap on each side, the right ones
//          half a gap higher; y is the top of the lowest one on the left.
//          A gap of about a third of the length of a leg and foot is a comfortable step
//   hands  how many half gaps above the lower foot the lower hand holds; an odd number
//   lean   degrees the body hangs back on its arms: a big head needs that room before the wall
//   twist  degrees the shoulders turn to the left (below zero to the right): toward us
//   grab   how high a hand goes over the next stone before it comes down on it: 1 is quiet, 3 is
//          seen on a phone. From 2 on it opens on the way and closes on the stone. A hand needs
//          four drawings for its way: no more than 1.7 steps a second at twelve drawings a second
// The function it returns takes a number of steps: at whole numbers the body rests. It sets
// the body, arms, legs and root.position.y, so strike or show() a pose first: the head, the
// face, the clothes and what is carried are taken from there.
export function climber(a, { rungs: { z, x, gap, y = 0 }, hands = 5, lean = 16, twist = -16, grab = 1 }) {
  const J = a.info.rig.joint;
  const long = (p, q) => Math.hypot(...J[p].map((v, i) => v - J[q][i]));
  const [hip, knee, ankle, toes] = ['upperleg.l', 'lowerleg.l', 'foot.l', 'toes.l'];
  const half = gap / 2;
  // Which stone a hand or foot holds after n steps, counted in half gaps from the lowest
  // one: the left side has the even ones, the right side the odd ones.
  const stone = (side, n, above = 0) => {
    const at = n + above;
    return Math.abs(at % 2) === (side === 'l' ? 0 : 1) ? at : at + 1;
  };
  return (k) => {
    const S = a.root.scale.y;
    const n = Math.floor(k + 1e-6);
    const u = Math.max(0, k - n);
    // The hand goes first, the foot across from it follows, and then the body.
    const risen = n + smooth((u - 0.16) / 0.84);
    a.root.position.y = y + risen * half;
    const level = (at) => (y + at * half - a.root.position.y) / S;
    const busy = Math.sin(Math.PI * u);
    const s = n % 2 === 0 ? -1 : 1; // the side of the hand on its way, -1 the right one
    const [edge, wide] = [z / S, x / S];
    const step = [Math.min(wide, 0.15), edge - 0.12]; // the ball of the foot on the edge of the stone
    const near = 0.1; // the hips come to the wall, the shoulders hang back
    const leg = 0.97 * (long(hip, knee) + long(knee, ankle));
    const high = J[ankle][1] + Math.sqrt(Math.max(0.01, leg ** 2 - (step[0] - J[hip][0]) ** 2 - (step[1] - near) ** 2));
    a.shift(0.03 * s * busy, high - J[hip][1], near);
    a.turn('spine', -0.5 * lean, 0.4 * twist, 2 * s * busy).turn('chest', -0.5 * lean, 0.6 * twist - 6 * s * busy, 4 * s * busy);
    for (const [side, d] of [['l', 1], ['r', -1]]) {
      const way = (above, from, to) => {
        const [p, q] = [stone(side, n, above), stone(side, n + 1, above)];
        const v = p === q ? 0 : smooth((u - from) / (to - from));
        return { at: level(p + (q - p) * v), lift: Math.sin(Math.PI * v) };
      };
      // The palm lies on the stone, the elbow hangs beside the ribs.
      const h = way(hands, 0, 0.55);
      // A hand that is to be seen goes over the next stone and comes down on it, close to the
      // wall all the way: what he carries in his teeth hangs right behind it.
      const seen = grab >= 2;
      a.reach(side, [d * (wide + 0.05 * h.lift), h.at + 0.075 + 0.05 * grab * h.lift, edge - 0.02 - (seen ? 0.03 : 0.14) * h.lift], [d, -0.9, -0.5]);
      if (seen) a.hands({ [side]: h.lift > 0.35 ? 'open' : 'hold' });
      a.palm(side, [-0.12 * d, -0.05 + 0.9 * h.lift, 1], [0, -1, 0.1 + 0.7 * h.lift]);
      const f = way(0, 0.1, 0.66);
      a.reach(side, [d * step[0], f.at + J[ankle][1] + 0.05 * f.lift, step[1] - 0.14 * f.lift], [0.6 * d, 0.5, 1], 'leg');
      a.aim(`foot.${side}`, [0.12 * d, J[toes][1] - J[ankle][1] - 0.05 * f.lift, J[toes][2] - J[ankle][2]]); // flat on the stone
    }
  };
}

// Small life on top of a pose or a walk. Call it every frame, after show(); on a
// body that is not posed again each frame it starts from the pose it found.
//   seed    another number for each person, or a family blinks together
//   breath  1 is quiet; more after running or crying
// and at each moment:
//   mouth   a shape for speech (mouths() in montage/acting.js); null leaves the pose's own
//   look    where the eyes go, instead of the pose's own look
//   nod, yaw, lean   degrees added to the head
//   wag     0 to 1, for a tail
//   pant    0 to 1: quick, shallow breath with the mouth going, after a run or in the heat
//   calm    0 to 1: less of everything, for sleep and for awe
const chance = (p, q) => {
  const x = Math.sin(p * 127.1 + q * 311.7 + 7.3) * 43758.5453;
  return x - Math.floor(x);
};
const sway = (t, p) => 0.6 * Math.sin(t * 0.9 + p * 1.7) + 0.4 * Math.sin(t * 1.63 + p * 2.9 + 1);

// Breath that is seen, k from -1 to 1, for panting and gasping: from the side one breath turns no
// bone far enough, the chest only grows and shrinks. What hangs on the chest keeps its size.
// Call it in every picture, also with 0: a pose puts back a bone's place and turn, not its size.
export function breathes(a, k, by = 0.05) {
  const chest = a.bone('chest');
  const wide = 1 + by * k;
  chest.scale.setScalar(wide);
  for (const o of chest.children) if (o.isBone) o.scale.setScalar(1 / wide);
}

// A glad tail for a picture from the side. Left and right would be toward us and away, so its tip
// goes round, each joint a little later than the one before. k: 0 still, 1 a wag, 1.4 joy.
// Call it after alive(), which sways the tail too. GLAD_TAIL: how the joints stand at rest then.
export const GLAD_TAIL = [58, 26, 22, 18];
export function wags(a, t, k = 1, { up = GLAD_TAIL, times = 2.4 } = {}) {
  up.forEach((high, i) => {
    const w = (t * times - i * 0.09) * Math.PI * 2;
    a.turn(`tail${i + 1}`, high + k * (7 + 2 * i) * Math.sin(w), k * (20 + 5 * i) * Math.cos(w), 0);
  });
}

export function alive(a, { seed = 1, breath = 1 } = {}) {
  const { rig } = a.info;
  const human = rig.index['upperarm.l'] !== undefined;
  // One breath in seconds: the small breathe faster.
  const length = human ? (rig.joint.head[1] > 1.5 ? 3.9 : 3.1) : 2.1;
  // Moments chosen once: blinks, small steps of the eyes, a flick of an ear.
  const list = (first, gap, more, n = 90) => Array.from({ length: n }, (_, i) => i).reduce((all, i) => [...all, (all[i - 1] ?? first - gap) + gap + chance(seed + first, i) * more], []);
  const blinks = list(1.3, 2.4, 2.8);
  const steps = list(0.6, 0.9, 1.9);
  const flicks = list(2.2, 3.1, 4.2);
  const since = (times, t) => t - (times.findLast((at) => at <= t) ?? -9);

  const turns = new Map();
  const mine = new Map();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  // Turn a bone a little further, about its own body: x nods, y turns, z leans.
  const add = (n, x = 0, y = 0, z = 0, rise = 0) => {
    const b = a.bone(n);
    if (!turns.has(n)) turns.set(n, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(rig.bones[rig.index[n]].world)));
    const last = mine.get(n);
    // What the pose gave, apart from what this function added the last time. The two are
    // told apart one by one: a walk sets the turn of a chest and never its place, and
    // the breath would lift it a little higher with every frame.
    const from = {
      turn: last && b.quaternion.equals(last.turn) ? last.from.turn : b.quaternion.clone(),
      at: last && b.position.equals(last.at) ? last.from.at : b.position.clone(),
    };
    const r = turns.get(n);
    q.setFromEuler(e.set(...[x, y, z].map(THREE.MathUtils.degToRad), 'YXZ')).premultiply(r.clone().invert()).multiply(r);
    b.quaternion.copy(from.turn).multiply(q);
    b.position.copy(from.at);
    b.position.y += rise;
    mine.set(n, { from, turn: b.quaternion.clone(), at: b.position.clone() });
  };

  // A tail swings toward its left and right, whichever way it points.
  const tail = Object.keys(rig.index).filter((n) => /^tail/.test(n));
  const axis = tail.map((n, i) => {
    const [p, r] = [rig.joint[n], rig.joint[tail[i + 1]]];
    const [from, to] = r ? [p, r] : [rig.joint[tail[i - 1]] ?? p, p];
    return new THREE.Vector3(...to.map((v, k) => v - from[k])).cross(new THREE.Vector3(1, 0, 0)).normalize();
  });

  let shown = null;
  return (t, { mouth, look, nod = 0, yaw = 0, lean = 0, wag = 0, pant = 0, calm = 0 } = {}) => {
    const k = 1 - calm;
    const air = Math.sin((t / length + seed * 0.37) * Math.PI * 2) * breath * (1 - 0.7 * pant);
    const gasp = Math.sin(t * (human ? 1.5 : 2.6) * Math.PI * 2) * pant;
    if (rig.index.chest !== undefined) add('chest', -0.8 * air - 1.3 * gasp, 0, 0, 0.005 * (1 + air) + 0.006 * gasp);
    add('head', nod + 0.8 * sway(t, seed) * k + 0.5 * air + 1.6 * gasp, yaw + 1.3 * sway(t, seed + 3) * k, lean + 0.7 * sway(t, seed + 6) * k);
    tail.forEach((n, i) => {
      const angle = 4 * Math.sin((t * 0.23 - i * 0.13 + seed) * Math.PI * 2) * k + 13 * wag * Math.sin((t * 2.3 - i * 0.09) * Math.PI * 2);
      add(n, axis[i].x * angle, axis[i].y * angle, axis[i].z * angle);
    });
    if (!a.face) return;
    // The face as the pose left it, not as this function did.
    const s = a.face.state;
    const at = (x) => JSON.stringify([x.open, x.look, x.mouth, x.smile, x.jaw, x.ears]);
    const base = shown && at(s) === shown.key ? shown.base : { open: s.open, look: [...s.look], mouth: s.mouth, smile: s.smile, jaw: s.jaw, ears: s.ears && [...s.ears] };
    const lid = since(blinks, t);
    const shut = base.open < 0.3 || lid > 0.2 ? 1 : lid < 0.04 || lid > 0.16 ? 0.4 : 0;
    const step = steps.findLastIndex((v) => v <= t);
    const wander = [0, 1].map((i) => (chance(seed + 11 + i, step) - 0.5) * (i ? 0.08 : 0.16) * k);
    const ear = since(flicks, t) < 0.16 ? Math.floor(t) % 2 : -1;
    const gasps = human && pant > 0.3 && base.mouth === 'O' && gasp < 0 ? 'U' : base.mouth; // it opens and nearly closes with each short breath
    const speaks = mouth ? { mouth } : { mouth: gasps, smile: base.smile, jaw: base.jaw === undefined ? undefined : base.jaw + 0.12 * (gasp - pant) };
    a.face.set({ open: base.open * shut, look: (look ?? base.look).map((v, i) => v + wander[i]), ...speaks, ...(base.ears && !human ? { ears: base.ears.map((v, i) => v - (i === ear ? 14 * k : 0)) } : {}) });
    shown = { base, key: at(a.face.state) };
  };
}
