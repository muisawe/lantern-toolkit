// Small helpers that bring a posed character to life from the voice track.

import { THREE } from '/engine3d/kit.js';
import { visemes } from '/engine/lipsync.js';

// The mouth for every moment of a line: returns shape(t), t from the start of the line.
export function mouths(film, id) {
  const words = film.words[id];
  if (!words) return () => null; // not recorded yet: node montage/tools/words.mjs <film>
  const steps = [];
  words.forEach(({ word, from, to }, i) => {
    const room = Math.max(1, Math.floor((to - from) * 12)); // no mouth shape shorter than two frames
    const all = visemes(word);
    const shapes = all.length <= room ? all : Array.from({ length: room }, (_, k) => all[Math.round((k * (all.length - 1)) / Math.max(1, room - 1))]);
    const speech = Math.min(to - from, 0.1 + shapes.length * 0.14);
    shapes.forEach((s, k) => steps.push([from + (speech * k) / shapes.length, s]));
    if ((words[i + 1]?.from ?? Infinity) - (from + speech) > 0.07) steps.push([from + speech, null]);
  });
  return (t) => (t < 0 ? null : steps.findLast(([at]) => at <= t + 1e-6)?.[1] ?? null);
}

// Everything people do while they talk and listen, without writing a single key:
// mouths follow the voice, heads turn to whoever speaks, everybody breathes and blinks,
// each in their own time. Returns update(t) for a shot. Add the acting that matters on top.
//   who   { elder: actor, ... }, named like the speakers in lines.json
//   ids   the lines spoken in this shot
export function perform(film, s, who, ids = []) {
  const says = ids.map((id) => ({ who: (film.lines.get(id).speaker ?? '').toLowerCase(), from: s.at(id), to: s.end(id), mouth: mouths(film, id) }));
  const cast = Object.entries(who).map(([name, a], k) => {
    const blinks = [];
    for (let t = 1.1 + chance(k, 0) * 1.6, i = 1; t < s.over; t += 2.5 + chance(k, i++) * 2.6) blinks.push(t);
    return { name, a, k: k * 3 + 1, head: nudge(a, 'head'), blinks, x: a.root.position.x };
  });
  const during = (l, t) => ease((t - l.from + 0.4) / 0.5) * (1 - ease((t - l.to - 0.1) / 0.5));
  return (t) => {
    for (const c of cast) {
      let [yaw, nod] = [0, 0];
      for (const l of says) {
        const w = during(l, t);
        if (l.who === c.name) nod += w * drift(t, c.k + 5, 2.2) * 1.6;
        else if (who[l.who]) yaw += w * Math.max(-15, Math.min(15, (who[l.who].root.position.x - c.x) * 24));
      }
      c.head(drift(t, c.k) * 0.9 + nod, drift(t, c.k + 1) * 1.4 + yaw, 0);
      if (!c.a.face || c.name === 'cat') continue;
      const mouth = says.filter((l) => l.who === c.name && t >= l.from).at(-1);
      c.a.face.set({ mouth: (mouth && t <= mouth.to + 0.05 && mouth.mouth(t - mouth.from)) || 'smile', look: [yaw / 32, 0.02 * drift(t, c.k + 2)], open: shut(t, c.blinks) ? 0 : 1 });
    }
  };
}
const ease = (x) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};
// The same pair of numbers always gives the same answer between 0 and 1.
const chance = (a, b) => {
  const x = Math.sin(a * 127.1 + b * 311.7 + 7.3) * 43758.5453;
  return x - Math.floor(x);
};

// Turn a bone a little away from the pose it was put in, in degrees.
export function nudge(actor, bone) {
  const b = actor.bone(bone);
  const base = b.quaternion.clone();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  return (x = 0, y = 0, z = 0) => b.quaternion.copy(base).multiply(q.setFromEuler(e.set(...[x, y, z].map(THREE.MathUtils.degToRad), 'YXZ')));
}

// Slow, never quite regular movement between -1 and 1. The same seed moves the same way.
export const drift = (t, seed = 0, speed = 1) => 0.6 * Math.sin(t * 0.9 * speed + seed * 1.7) + 0.4 * Math.sin(t * 1.63 * speed + seed * 2.9 + 1);

// Closed for three frames at each time in the list.
export const shut = (t, times) => times.some((at) => t >= at - 1e-6 && t < at + 3 / 24 - 1e-6);
