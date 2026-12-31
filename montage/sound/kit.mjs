// Our own sounds, made from noise and struck partials. Nothing is recorded or
// downloaded, so there is no licence to track. No sound here has a melody or a
// steady pitch that could be taken for an instrument.
//
// Every entry returns an array of numbers. loop: true marks beds that repeat.

import { add, brown, by, db, filter, level, loop, rng, shape, silence, struck, white } from './wave.mjs';

const mix = (length, ...parts) => {
  const out = silence(length);
  for (const [x, at = 0, gain = 1] of parts) add(out, x, at, gain);
  return out;
};
const puff = (length, seed, kind, freq, q, points) => shape(filter(white(length, seed), kind, freq, q), points);

// Tiny dry ticks scattered in time: embers, pebbles, sand.
function ticks(length, count, { seed = 1, low = 1800, high = 5200, fade = 0.006, level: loud = 0.5, when = (u) => u } = {}) {
  const r = rng(seed);
  const out = silence(length);
  for (let i = 0; i < count; i++) {
    const n = 0.03;
    const x = filter(white(n, seed * 977 + i), 'band', low + r() * (high - low), 2.5);
    shape(x, [[0, 0], [0.0008, 1], [fade * (0.6 + r()), 0.25], [n, 0]]);
    add(out, x, when(r()) * (length - n), loud * (0.25 + r() * 0.75));
  }
  return out;
}

const step = (seed, low, high, soft) => {
  const crunch = shape(filter(filter(white(0.26, seed), 'high', low), 'low', high), [[0, 0], [0.018, 0.8], [0.05, 0.35], [0.09, 0.7], [0.15, 0.3], [0.26, 0]]);
  return level(mix(0.3, [crunch], [ticks(0.22, 16, { seed: seed + 5, low: 1500, high: 4200, level: 0.4 }), 0.03], [filter(shape(white(0.1, seed + 9), [[0, 0], [0.006, 1], [0.08, 0]]), 'low', 160), 0, soft]), 0.42);
};

export const KIT = {
  // ---------------------------------------------------------------- the lantern
  // The lantern's little door: the first sound of every crossing.
  latch: {
    note: 'مزلاج باب الفانوس: طقّة نحاسية صغيرة من جزأين',
    make: () =>
      level(
        mix(0.42,
          [struck(0.2, [[1873, 0.5, 0.018], [3127, 0.36, 0.013], [4691, 0.22, 0.008], [6983, 0.12, 0.005]], 3)],
          [puff(0.02, 4, 'high', 2500, 0.7, [[0, 1], [0.004, 0.3], [0.02, 0]]), 0, 0.7],
          [struck(0.3, [[1291, 0.42, 0.03], [2347, 0.3, 0.022], [3889, 0.2, 0.012], [5717, 0.1, 0.008]], 7), 0.115],
          [puff(0.03, 5, 'band', 1400, 0.8, [[0, 1], [0.008, 0.35], [0.03, 0]]), 0.113, 0.8]
        ), 0.5),
  },
  // The wick takes the flame.
  wick: {
    note: 'اشتعال الفتيل: نفخة قصيرة ثم فرقعات خفيفة',
    make: () =>
      level(mix(1.1, [puff(0.5, 11, 'band', (t) => 420 + 900 * Math.exp(-t / 0.09), 0.8, [[0, 0], [0.035, 1], [0.12, 0.45], [0.5, 0]])], [ticks(0.9, 26, { seed: 12, low: 2200, high: 6200, level: 0.32, when: (u) => u * u }), 0.08]), 0.42),
  },
  // Light travels out into the room: a long warm breath of air that rises and opens.
  cross: {
    note: 'عبور الضوء: نَفَس دافئ يتّسع مع انتشار الضوء. بصمة السلسلة الصوتية',
    make: () => {
      const n = 2.6;
      const air = filter(white(n, 21), 'band', (t) => 260 + 1500 * Math.sin((Math.PI * Math.min(t, 2.1)) / 2.1 / 2) ** 2, 0.55);
      const body = filter(brown(n, 22), 'low', (t) => 140 + 260 * Math.min(1, t / 1.6));
      shape(air, [[0, 0], [0.35, 0.3], [1.5, 1], [1.95, 0.5], [n, 0]]);
      shape(body, [[0, 0], [0.5, 0.6], [1.5, 1], [n, 0]]);
      return level(mix(n, [air], [body, 0, 0.8], [ticks(1.7, 60, { seed: 23, low: 3500, high: 8200, fade: 0.01, level: 0.16 }), 0.4]), 0.5);
    },
  },
  // The way home: the same breath drawn back in, closing on the latch.
  gather: {
    note: 'عودة الضوء إلى الفانوس: النَّفَس نفسه معكوسًا وينتهي بالمزلاج',
    make: () => {
      const back = KIT.cross.make().slice().reverse();
      return level(mix(2.9, [by(back, 0.85)], [KIT.latch.make(), 2.42, 0.75]), 0.5);
    },
  },

  // ---------------------------------------------------------------- hands and cloth
  cloth: {
    note: 'حركة ثوب',
    make: () => level(puff(0.55, 31, 'band', (t) => 900 + 1100 * Math.sin((t / 0.55) * Math.PI), 0.6, [[0, 0], [0.12, 0.8], [0.22, 0.45], [0.34, 1], [0.55, 0]]), 0.3),
  },
  page: {
    note: 'قلب صفحة دفتر',
    make: () => level(mix(0.7, [puff(0.5, 41, 'high', (t) => 1400 + 2600 * (t / 0.5), 0.7, [[0, 0], [0.1, 0.5], [0.3, 1], [0.36, 0.25], [0.5, 0]])], [puff(0.12, 42, 'band', 1100, 0.7, [[0, 0], [0.008, 1], [0.12, 0]]), 0.42, 0.7]), 0.36),
  },
  setdown: {
    note: 'وضع شيء على خشب',
    make: () => level(mix(0.35, [filter(shape(white(0.12, 51), [[0, 0], [0.003, 1], [0.05, 0.2], [0.12, 0]]), 'low', 420)], [struck(0.25, [[187, 0.5, 0.035], [331, 0.28, 0.024], [617, 0.14, 0.014]], 52)]), 0.42),
  },
  paw: { note: 'خطوة القطة', make: () => level(filter(shape(white(0.12, 61), [[0, 0], [0.012, 1], [0.05, 0.3], [0.12, 0]]), 'low', 520), 0.2) },

  // ---------------------------------------------------------------- the story world
  sand1: { note: 'خطوة على الرمل', make: () => step(71, 500, 3600, 0.8) },
  sand2: { note: 'خطوة على الرمل', make: () => step(78, 560, 3200, 0.7) },
  sand3: { note: 'خطوة على الرمل', make: () => step(85, 460, 3900, 0.9) },
  pebbles: { note: 'حصى يرتجف', make: () => level(ticks(2.4, 170, { seed: 91, low: 900, high: 3600, fade: 0.01, level: 0.5, when: (u) => 0.5 - 0.5 * Math.cos(Math.PI * u) }), 0.34) },
  ants: { note: 'مشي النمل: خشخشة دقيقة جدًا', loop: true, make: () => level(loop(ticks(7, 520, { seed: 97, low: 3200, high: 7600, fade: 0.004, level: 0.5 }), 1), 0.16) },
  far: {
    note: 'جيش بعيد: ارتجاج منخفض تسمعه السماعة الصغيرة',
    loop: true,
    make: () => {
      const n = 9;
      const r = rng(101);
      const low = filter(brown(n, 102), 'low', 190);
      const body = filter(white(n, 103), 'band', 260, 0.9);
      const steps = silence(n);
      for (let t = 0.1; t < n - 0.3; t += 0.52 + r() * 0.05) add(steps, filter(shape(white(0.2, 104 + Math.round(t * 9)), [[0, 0], [0.03, 1], [0.2, 0]]), 'low', 340), t, 0.7 + r() * 0.3);
      return level(loop(mix(n, [low, 0, 0.9], [body, 0, 0.25], [steps, 0, 0.8]), 1.04), 0.42);
    },
  },
  // The same distance without a single step in it. For any army or crowd that a prophet is with.
  rumble: {
    note: 'ارتجاج بعيد بلا خطوات: لأي جمع فيه نبي',
    loop: true,
    make: () => {
      const n = 12;
      const swell = (t) => 0.8 + 0.2 * Math.sin((6.283 * t) / 6); // far slower than any walk
      return level(loop(mix(n, [by(filter(brown(n, 112), 'low', 190), swell), 0, 0.9], [by(filter(white(n, 113), 'band', 240, 0.9), swell), 0, 0.3]), 1.04), 0.42);
    },
  },
  wings: {
    note: 'أجنحة قريبة',
    make: () => {
      const n = 1.3;
      const x = filter(white(n, 111), 'band', 780, 0.7);
      return level(by(x, (t) => Math.max(0, Math.sin(6.283 * 7.2 * t)) ** 1.6 * Math.sin((Math.PI * t) / n)), 0.32);
    },
  },
  gust: { note: 'هبّة ريح تمسح الشاشة', make: () => level(puff(1.8, 121, 'band', (t) => 300 + 900 * Math.sin((Math.PI * t) / 1.8) ** 2, 0.6, [[0, 0], [0.7, 0.8], [1.0, 1], [1.8, 0]]), 0.42) },
  drop: {
    note: 'قطرة ماء',
    make: () => {
      const n = 0.3;
      const out = silence(n);
      let phase = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / 48000;
        phase += (6.283185 * (620 + 1500 * Math.min(1, t / 0.05))) / 48000;
        out[i] = Math.sin(phase) * Math.exp(-t / 0.035) * Math.min(1, t / 0.002);
      }
      return level(out, 0.3);
    },
  },

  // ---------------------------------------------------------------- places (beds)
  night: {
    note: 'فناء البيت وقت الغروب: هواء هادئ وصراصير بعيدة',
    loop: true,
    make: () => {
      const n = 13;
      const out = by(filter(filter(brown(n, 131), 'high', 120), 'low', 900), 0.5);
      const r = rng(132);
      // Three crickets, each with its own habit, never in step with each other.
      for (const [freq, every, loud, seed] of [[4310, 1.13, 0.05, 1], [4720, 1.61, 0.034, 2], [3960, 2.27, 0.026, 3]]) {
        for (let t = r() * every; t < n - 0.4; t += every * (0.85 + r() * 0.4)) {
          const pulses = 3 + Math.floor(r() * 2);
          for (let k = 0; k < pulses; k++) {
            const chirp = filter(white(0.03, seed * 100 + Math.round(t * 50) + k), 'band', freq, 28);
            add(out, shape(chirp, [[0, 0], [0.007, 1], [0.022, 0.7], [0.03, 0]]), t + k * 0.047, loud * 26);
          }
        }
      }
      return level(loop(out, 1), 0.22);
    },
  },
  room: { note: 'سكون داخل البيت', loop: true, make: () => level(loop(filter(filter(brown(8, 141), 'high', 90), 'low', 480), 1), 0.1) },
  wind: {
    note: 'ريح وادٍ مفتوح',
    loop: true,
    make: () => {
      const n = 14;
      const slow = (t) => 0.55 + 0.25 * Math.sin((6.283 * t) / 6.5) + 0.2 * Math.sin((6.283 * t) / 3.25 + 1.1);
      const a = by(filter(white(n, 151), 'band', (t) => 330 + 260 * slow(t), 0.7), slow);
      const b = by(filter(brown(n, 152), 'low', 260), 0.7);
      return level(loop(mix(n, [a], [b, 0, 0.7]), 1), 0.26);
    },
  },
  sea: {
    note: 'بحر هادئ',
    loop: true,
    make: () => {
      const n = 17;
      const wave = (t) => 0.25 + 0.75 * Math.sin((Math.PI * t) / 8) ** 4;
      return level(loop(mix(n, [by(filter(white(n, 161), 'low', (t) => 500 + 1500 * wave(t)), wave)], [filter(brown(n, 162), 'low', 220), 0, 0.5]), 1), 0.28);
    },
  },
  deep: { note: 'أعماق البحر', loop: true, make: () => level(loop(filter(filter(brown(10, 171), 'low', 240), 'high', 70), 1), 0.3) },
};

export const quiet = db(-60);
