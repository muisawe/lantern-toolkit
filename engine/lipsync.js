// Mouth shapes and blinks, written onto the timeline as discrete steps.
//
// The mouth shapes are estimated from the letters of each word and spread over
// the measured length of the audio line. It is an approximation that suits a
// simple cartoon style. A phoneme tool can replace speak() later without
// touching the rest of the episode.

import { FPS } from './stage.js';

const VOWELS = { a: 'AI', i: 'AI', e: 'E', o: 'O', u: 'U', y: 'E' };
const PUNCT = /[.,!?:;]["']?$/;

export function visemes(word) {
  const letters = word.toLowerCase().replace(/[^a-z]/g, '');
  const out = [];
  for (const c of letters) {
    let v = null;
    if ('mbp'.includes(c)) v = 'MBP';
    else if ('fv'.includes(c)) v = 'FV';
    else if (c === 'w') v = 'U';
    else if (VOWELS[c]) v = VOWELS[c];
    if (v && out[out.length - 1] !== v) out.push(v);
  }
  return out.length ? out : ['E'];
}

function thin(list, max) {
  if (list.length <= max) return list;
  const out = [];
  for (let k = 0; k < max; k++) out.push(list[Math.round((k * (list.length - 1)) / Math.max(1, max - 1))]);
  return out;
}

// Animate a mouth Switch through `text` from t0 for `dur` seconds.
export function speak(tl, mouth, text, t0, dur) {
  const words = text.split(/\s+/).filter(Boolean);
  const weights = words.map((w) => Math.max(2, w.replace(/[^A-Za-z]/g, '').length) + (PUNCT.test(w) ? 3 : 0));
  const total = weights.reduce((a, b) => a + b, 0);
  const minStep = 2 / FPS;
  const rest = mouth.index('rest');
  let t = t0;

  words.forEach((word, n) => {
    const span = (dur * weights[n]) / total;
    const pause = PUNCT.test(word) ? Math.min(span * 0.4, 0.28) : 0;
    const shapes = thin(visemes(word), Math.max(1, Math.floor((span - pause) / minStep)));
    const step = (span - pause) / shapes.length;
    shapes.forEach((shape, k) => tl.set(mouth.s, { i: mouth.index(shape) }, t + k * step));
    if (pause) tl.set(mouth.s, { i: rest }, t + span - pause);
    t += span;
  });
  tl.set(mouth.s, { i: rest }, t0 + dur);
}

// Close the eyes for three frames at each given time.
export function blink(tl, eyes, times, open = 'open') {
  for (const t of times) {
    tl.set(eyes.s, { i: eyes.index('closed') }, t);
    tl.set(eyes.s, { i: eyes.index(open) }, t + 3 / FPS);
  }
}

// Evenly spaced blink times between t0 and t1, with a fixed offset per character.
export function blinkTimes(t0, t1, every = 3.6, offset = 0.9) {
  const out = [];
  for (let t = t0 + offset; t < t1 - 0.3; t += every) out.push(t);
  return out;
}
