// Small helpers that bring a posed character to life from the voice track.

import { THREE } from '/engine3d/kit.js';
import { manner } from '/engine3d/manner.js';
import { spread, steps } from './speech.js';

// The mouth for every moment of a line: returns shape(t), t from the start of the line. Before and
// after the line it is null, which leaves the pose's own mouth, and 'pause' where the voice waits.
// Which sound comes when, and how loud it is, was heard in the recording (lips.json). Without
// that file the sounds of each word are spread over its time.
// A louder sound opens the mouth further, an unstressed one less: 'AI 1.1', 'E 0.8'.
const LEAD = 0.04; // lips are there a moment before their sound, as in life
const OPENS = new Set(['AI', 'E', 'O', 'L']);
const wide = ({ mouth, weight, loud }) => {
  const db = (loud - 1) * 30;
  const k = (db > 0 ? 1 + db * 0.06 : 1 + db * 0.045) * (weight >= 3 || mouth === 'L' ? 1 : 0.86);
  return Math.round(Math.min(1.2, Math.max(0.5, k)) * 10) / 10;
};
export function mouths(film, id) {
  const words = film.words[id];
  if (!words) return () => null; // not recorded yet: node montage/tools/words.mjs <film>
  const till = words.at(-1).to;
  const heard = film.lips?.[id];
  const known = heard && Math.abs(heard.till - till) < 0.002; // or it belongs to an older recording
  if (heard && !known) console.warn(`lips.json is older than words.json for ${id}: node montage/tools/lips.mjs <film>`);
  const said = steps(known ? heard.sounds : spread(words), till).map((s) => (s.mouth === 'N' ? { ...s, mouth: 'E', wide: 0.6 } : { ...s, wide: OPENS.has(s.mouth) ? wide(s) : 1 }));
  return (t) => {
    const at = t + LEAD + 1e-6;
    if (at < 0 || at > till) return null;
    const s = said.findLast((p) => p.from <= at);
    if (!s?.mouth) return 'pause';
    const far = manner.quiet ? Math.min(1, s.wide) : s.wide; // in a sacred shot nobody raises his voice
    return far === 1 ? s.mouth : `${s.mouth} ${far}`;
  };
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
      const shape = mouth && t <= mouth.to + 0.05 && mouth.mouth(t - mouth.from);
      c.a.face.set({ mouth: shape && shape !== 'pause' ? shape : 'smile', look: [yaw / 32, 0.02 * drift(t, c.k + 2)], open: shut(t, c.blinks) ? 0 : 1 });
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
