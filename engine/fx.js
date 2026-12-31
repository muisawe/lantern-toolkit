// Screen-wide effects: the story world's paper look and the lantern transition.

import { el, W, H, rng } from './stage.js';

// Paper grain and a soft vignette, multiplied over the picture.
// Returns a node; fade its opacity in for story-world shots.
export function paper(stage, seed = 7) {
  const canvas = document.createElement('canvas');
  canvas.width = 270;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(canvas.width, canvas.height);
  const random = rng(seed);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = 222 + Math.floor(random() * 33);
    image.data[i] = v;
    image.data[i + 1] = v - 3;
    image.data[i + 2] = v - 12;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);

  stage.def(
    'paperVignette',
    `<radialGradient id="paperVignette" gradientUnits="userSpaceOnUse" cx="${W / 2}" cy="${H * 0.42}" r="${H * 0.72}">
       <stop offset="0.55" stop-color="#ffffff"/>
       <stop offset="1" stop-color="#b89b7c"/>
     </radialGradient>`
  );

  const g = el('g', { 'data-fx': 'paper' }, stage.fx);
  g.style.mixBlendMode = 'multiply';
  el('image', { href: canvas.toDataURL('image/png'), x: 0, y: 0, width: W, height: H, preserveAspectRatio: 'none' }, g);
  const vignette = el('rect', { width: W, height: H, fill: 'url(#paperVignette)' }, g);
  vignette.style.mixBlendMode = 'multiply';
  const node = stage.node(g);
  node.s.o = 0;
  return node;
}

// The series transition: the lantern's glow grows until it fills the frame,
// the scenes swap behind it, and the light clears to reveal the new world.
export function glowWipe(stage) {
  stage.def(
    'wipeGlow',
    `<radialGradient id="wipeGlow">
       <stop offset="0" stop-color="#FFF6D8"/>
       <stop offset="0.5" stop-color="#FFDD8F"/>
       <stop offset="1" stop-color="#F5B041" stop-opacity="0"/>
     </radialGradient>`
  );
  const g = el('g', { 'data-fx': 'wipe' }, stage.fx);
  const circle = stage.node(el('circle', { cx: 0, cy: 0, r: 100, fill: 'url(#wipeGlow)' }, g));
  const veil = stage.node(el('rect', { width: W, height: H, fill: '#FFE7AE' }, g));
  circle.s.o = 0;
  veil.s.o = 0;

  return {
    // t: start time. (x, y): where the glow starts. from/to: scenes to swap.
    // Returns the time at which the new scene is fully visible.
    play(tl, t, x, y, from, to) {
      const grow = 0.9;
      const clear = 0.9;
      tl.set(circle.s, { x, y, sx: 0.3, sy: 0.3, o: 0 }, t);
      tl.to(circle.s, { o: 1, duration: 0.15, ease: 'none' }, t);
      tl.to(circle.s, { sx: 32, sy: 32, duration: grow, ease: 'power2.in' }, t);
      tl.to(veil.s, { o: 1, duration: 0.25, ease: 'none' }, t + grow - 0.25);
      tl.set(from.s, { on: 0 }, t + grow);
      tl.set(to.s, { on: 1 }, t + grow);
      tl.set(circle.s, { o: 0 }, t + grow);
      tl.to(veil.s, { o: 0, duration: clear, ease: 'power1.out' }, t + grow + 0.1);
      return t + grow + 0.1 + clear;
    },
  };
}
