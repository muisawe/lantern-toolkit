// Paper grain and a soft vignette for the story world, multiplied over the 3D
// picture. It lives in its own element because a blend mode inside the SVG
// overlay cannot reach the canvas underneath.

import { rng } from './kit.js';

export function paperLayer(element, seed = 7) {
  const canvas = document.createElement('canvas');
  canvas.width = 270;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(canvas.width, canvas.height);
  const random = rng(seed);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = 226 + Math.floor(random() * 29);
    image.data[i] = v;
    image.data[i + 1] = v - 3;
    image.data[i + 2] = v - 11;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  element.style.backgroundImage =
    `radial-gradient(ellipse 75% 62% at 50% 42%, rgba(255,255,255,0) 55%, rgba(150,120,90,0.45) 100%), url(${canvas.toDataURL('image/png')})`;
  element.style.backgroundSize = '100% 100%, 100% 100%';
  return {
    set(amount) {
      element.style.opacity = String(Math.max(0, Math.min(1, amount)));
    },
  };
}
