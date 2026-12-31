// Colour for sculpted surfaces. Colours are written as hex and mixed in linear
// light, which is what the renderer and the GLB format expect in vertex colours.

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

const cache = new Map();
export function tone(hex) {
  if (Array.isArray(hex)) return hex;
  let out = cache.get(hex);
  if (!out) {
    const n = parseInt(hex.slice(1), 16);
    out = [toLinear(((n >> 16) & 255) / 255), toLinear(((n >> 8) & 255) / 255), toLinear((n & 255) / 255)];
    cache.set(hex, out);
  }
  return out;
}

export const step = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function blend(a, b, t) {
  const p = tone(a);
  const q = tone(b);
  const k = Math.min(1, Math.max(0, t));
  return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
}

// Multiply a colour by another: used to tint shaded creases.
export const times = (a, b) => {
  const p = tone(a);
  const q = tone(b);
  return [p[0] * q[0], p[1] * q[1], p[2] * q[2]];
};

// Vertical gradient between two heights.
export const fade = (low, high, y0, y1) => (x, y) => blend(low, high, step(y0, y1, y));

// Soft round spot: 1 at the centre, 0 at the radius.
export const spot = (x, y, z, cx, cy, cz, r) => 1 - step(r * 0.25, r, Math.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2));
