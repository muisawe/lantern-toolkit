// Draws the list a recipe returns onto a 2D canvas. Used by three-layer.js, and the
// reference page carries the same few lines so that it also opens without a server.

export function loadSprites(fx, base) {
  const { SPRITES } = globalThis.LanternFX;
  const names = new Set();
  for (let k = 0; k <= 24; k++) for (const d of fx.at((fx.dur * k) / 24.001, 100, 178)) names.add(d[0]);
  return Promise.all(
    [...names].map(async (n) => {
      const img = new Image();
      img.src = base + SPRITES[n];
      await img.decode();
      return [n, img];
    })
  ).then(Object.fromEntries);
}

// White pictures take the colour of the effect. Each pair is tinted once.
const tinted = new Map();
export function tint(img, colour) {
  const key = `${img.src}|${colour}`;
  if (!tinted.has(key)) {
    const o = document.createElement('canvas');
    o.width = img.naturalWidth;
    o.height = img.naturalHeight;
    const c = o.getContext('2d');
    c.drawImage(img, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = colour;
    c.fillRect(0, 0, o.width, o.height);
    tinted.set(key, o);
  }
  return tinted.get(key);
}

export function paint(c, list, sprites) {
  for (const [name, x, y, w, h, turn, opacity, colour, add] of list) {
    if (opacity < 0.004 || !sprites[name]) continue;
    c.save();
    c.globalAlpha = Math.min(1, opacity);
    c.globalCompositeOperation = add ? 'lighter' : 'source-over';
    c.translate(x, y);
    if (turn) c.rotate(turn);
    c.drawImage(tint(sprites[name], colour), -w / 2, -h / 2, w, h);
    c.restore();
  }
}
