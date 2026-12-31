// The builder's yard: walls, trees, pots and furniture that fit any place in
// the series. Each function returns a sculpt for tools/build_place.mjs:
//   { shape, bounds, cell, paint, shade, reach, strength }
//
// Rules that make them ours: thick rounded edges, nothing perfectly straight or
// level, few and large details, colour that deepens in the creases. Sizes are in
// metres on the set, where Boy is 0.7 tall and Elder 1.12.
//
// Runs in node. If a place needs something new, add it here with options.

import { ball, carve, egg, join, mirror, near, overlap, pill, placed, ring, ripple, slab, strand, stretch, swell, under, vessel } from '../../engine3d/sculpt.js';
import { blend, step, times, tone } from '../../engine3d/paint.js';

const pad = ([lo, hi], r) => [lo.map((v) => v - r), hi.map((v) => v + r)];
const dice = (i) => {
  const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
// Smooth unevenness between -1 and 1 that never repeats in rows, unlike sines.
export const uneven = (x, y, z) => {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const ease = (v) => v * v * (3 - 2 * v);
  const [u, v, w] = [ease(x - i), ease(y - j), ease(z - k)];
  const at = (a, b, c) => dice(i + a + (j + b) * 57 + (k + c) * 113);
  const mix = (a, b, t) => a + (b - a) * t;
  const layer = (c) => mix(mix(at(0, 0, c), at(1, 0, c), u), mix(at(0, 1, c), at(1, 1, c), u), v);
  return mix(layer(0), layer(1), w) * 2 - 1;
};
// The same shape many times around the upright axis. It must fit its slice.
export const around = (n, shape, offset = 0) => (x, y, z) => {
  const slice = (Math.PI * 2) / n;
  const a = Math.atan2(x, z) - offset;
  const back = -Math.round(a / slice) * slice - offset;
  const [c, s] = [Math.cos(back), Math.sin(back)];
  return shape(x * c + z * s, y, z * c - x * s);
};
const slice = (n, x, z, offset = 0) => ((Math.round((Math.atan2(x, z) - offset) / ((Math.PI * 2) / n)) % n) + n) % n;

// ------------------------------------------------------------------ walls
// One bay of a thick mud-plaster wall, standing on the ground, facing +z.
// opening: { kind: 'window' | 'door' | 'niche', x, y, w, h } with a round top.
export function wallBay({ w = 1.8, h = 1.5, d = 0.4, opening = null, coping = true, plinth = true, color = '#6C5784', light = '#F6E2D2', shade = '#5E4A6C', lean = 0.006, seed = 0 } = {}) {
  const parts = [slab(0, h / 2, 0, w / 2 + 0.005, h / 2, d / 2, 0.055)];
  if (plinth) parts.push(slab(0, 0.07, 0.03, w / 2 + 0.015, 0.07, d / 2 + 0.025, 0.055));
  if (coping) parts.push(placed(slab(0, 0, 0, w / 2 + 0.045, 0.08, d / 2 + 0.085, 0.075), { move: [0, h + 0.065, 0], turn: [0, 0, 0.012 * (seed % 2 ? -1 : 1)] }));
  let wall = join(0.06, ...parts);
  if (opening) {
    const { kind = 'window', x = 0, y = kind === 'door' ? 0 : 0.42, w: ow = 0.55, h: oh = 0.9 } = opening;
    const r = ow / 2;
    const deep = kind === 'niche' ? d * 0.28 : 1;
    const z = kind === 'niche' ? d / 2 : 0;
    const low = y - (kind === 'door' ? 0.2 : 0);
    wall = carve(0.045, wall, join(0, slab(x, (low + y + oh - r) / 2, z, r, (y + oh - r - low) / 2, deep, 0.02), pill([x, y + oh - r, z - deep], [x, y + oh - r, z + deep], r)));
    if (kind === 'window') wall = join(0.03, wall, slab(x, y - 0.03, d / 2, r + 0.1, 0.035, 0.09, 0.03));
  }
  const phase = seed * 1.7;
  wall = placed(ripple(wall, (x, y) => 0.0045 * Math.sin(x * 6.5 + y * 3.1 + phase) + 0.003 * Math.sin(y * 11 - x * 2.7 + phase), 0.1), { turn: [0, 0, lean * (seed % 2 ? -1 : 1)] });
  return {
    shape: wall,
    bounds: [[-w / 2 - 0.13, -0.05, -d / 2 - 0.14], [w / 2 + 0.13, h + 0.22, d / 2 + 0.18]],
    cell: 0.032,
    reach: 0.3,
    shade,
    paint: (x, y, z, nx, ny) => {
      const base = tone(color);
      const warm = blend(base, times(base, '#FFD9B8'), 0.25 * (1 - step(0, 0.5, y)));
      return blend(warm, light, 0.35 * step(0.55, 1, ny) * step(h * 0.86, h, y));
    },
  };
}

// A built-in bench along a wall. Its seat is 0.34 high.
export const bench = ({ w = 3, d = 0.5, h = 0.34, color = '#7C6794', top = '#D9C3C0', shade = '#5E4A6C' } = {}) => ({
  shape: ripple(join(0.03, slab(0, (h - 0.03) / 2, 0, w / 2, (h - 0.03) / 2, d / 2, 0.07), slab(0, h - 0.03, 0, w / 2 + 0.04, 0.03, d / 2 + 0.04, 0.03)), (x, y) => 0.003 * Math.sin(x * 5 + y * 8), 0.1),
  bounds: [[-w / 2 - 0.08, -0.05, -d / 2 - 0.08], [w / 2 + 0.08, h + 0.04, d / 2 + 0.08]],
  cell: 0.032,
  reach: 0.25,
  shade,
  paint: (x, y) => blend(color, top, step(h - 0.07, h - 0.01, y) * 0.75),
});

// A round column with a soft foot and head, for halls and porches.
export const column = ({ h = 2, r = 0.13, color = '#D9B58E', light = '#F2DCBC', band = '#B0573F', shade = '#5E4456' } = {}) => ({
  shape: join(0.02, vessel([[0, r * 1.5, r * 1.5], [r * 0.5, r * 1.45, r * 1.45], [r * 0.9, r * 1.05, r * 1.05], [h * 0.5, r, r], [h - r * 1.5, r * 0.9, r * 0.9], [h - r * 0.6, r * 1.3, r * 1.3], [h - r * 0.2, r * 1.55, r * 1.55]], { round: 0.02 }), slab(0, h - r * 0.15, 0, r * 1.7, r * 0.2, r * 1.7, 0.02), ring(0, h - r * 1.9, 0, r * 0.93, 0.018)),
  bounds: [[-r * 1.85, -0.02, -r * 1.85], [r * 1.85, h + r * 0.12, r * 1.85]],
  cell: 0.017,
  reach: 0.25,
  shade,
  paint: (x, y) => (Math.abs(y - h + r * 1.9) < 0.026 ? tone(band) : blend(color, light, step(0, h, y) * 0.6)),
});

// Broad, worn steps rising toward -z.
export const steps = ({ w = 1.2, count = 3, rise = 0.13, run = 0.26, color = '#B98A6E', top = '#D9B394', shade = '#6E4A4E' } = {}) => ({
  shape: join(0.02, ...Array.from({ length: count }, (_, i) => slab(0, (rise * (i + 1)) / 2, -run * i, w / 2, (rise * (i + 1)) / 2, run / 2 + 0.03, 0.035))),
  bounds: [[-w / 2 - 0.05, -0.04, -run * count - 0.05], [w / 2 + 0.05, rise * count + 0.05, run / 2 + 0.09]],
  cell: 0.028,
  reach: 0.2,
  shade,
  paint: (x, y, z, nx, ny) => blend(color, top, step(0.5, 0.95, ny) * 0.8),
});

// ------------------------------------------------------------------ clay and baskets
const potter = (stops, opts) => vessel(stops, { round: 0.012, ...opts });

// A water jug with one handle, 0.47 tall.
export const jug = ({ color = '#D98A5C', deep = '#B8603E', shade = '#4E2A30' } = {}) => ({
  shape: join(0.03, carve(0.015, join(0.05, egg(0, 0.17, 0, 0.13, 0.17, 0.13), pill([0, 0.3, 0], [0, 0.42, 0], 0.055, 0.045), egg(0, 0.45, 0, 0.065, 0.02, 0.065)), pill([0, 0.44, 0], [0, 0.5, 0], 0.04)), strand([[0.045, 0.41, 0, 0.017], [0.13, 0.38, 0, 0.017], [0.155, 0.29, 0, 0.017], [0.125, 0.2, 0, 0.018]])),
  bounds: [[-0.18, -0.02, -0.18], [0.22, 0.5, 0.18]],
  cell: 0.011,
  reach: 0.15,
  shade,
  paint: (x, y) => blend(deep, color, step(0.05, 0.3, y)),
});

// A tall storage jar with two ears and a wooden lid, 0.72 tall.
export const jar = ({ color = '#C9794E', deep = '#9A5138', lid = '#8A5C3A', shade = '#4A2A30' } = {}) => ({
  shape: join(0.012, ripple(potter([[0, 0.12, 0.12], [0.1, 0.18, 0.18], [0.34, 0.25, 0.25], [0.52, 0.2, 0.2], [0.6, 0.12, 0.12], [0.65, 0.14, 0.14]], { round: 0.02 }), (x, y) => 0.003 * Math.sin(y * 42)), mirror(strand([[0.12, 0.6, 0, 0.018], [0.2, 0.59, 0, 0.018], [0.22, 0.5, 0, 0.018]])), slab(0, 0.67, 0, 0.13, 0.016, 0.13, 0.016), ball(0, 0.705, 0, 0.026)),
  bounds: [[-0.29, -0.02, -0.29], [0.29, 0.75, 0.29]],
  cell: 0.014,
  reach: 0.2,
  shade,
  paint: (x, y) => (y > 0.652 ? tone(lid) : blend(deep, color, step(0.03, 0.4, y))),
});

// A planter with an earth top, ready for a plant.
export const planter = ({ r = 0.17, h = 0.26, color = '#C46A46', deep = '#8E4530', earth = '#4A3428', shade = '#46262C' } = {}) => ({
  shape: carve(0.012, join(0.015, potter([[0, r * 0.62, r * 0.62], [h * 0.8, r * 0.98, r * 0.98], [h * 0.82, r * 1.1, r * 1.1], [h, r * 1.12, r * 1.12]], { round: 0.02 })), potter([[h * 0.86, r * 0.95, r * 0.95], [h * 1.2, r * 0.97, r * 0.97]])),
  bounds: [[-r * 1.2, -0.02, -r * 1.2], [r * 1.2, h + 0.03, r * 1.2]],
  cell: 0.011,
  reach: 0.14,
  shade,
  paint: (x, y, z, nx, ny) => (Math.hypot(x, z) < r * 0.94 && ny > 0.6 && y > h * 0.7 ? tone(earth) : blend(deep, color, step(0, h * 0.8, y))),
});

// A woven basket, open, with bands you can see.
export const basket = ({ r = 0.2, h = 0.14, color = '#D3AC72', deep = '#A97F48', shade = '#5A4030' } = {}) => ({
  shape: carve(0.01, ripple(potter([[0, r * 0.72, r * 0.72], [h * 0.6, r, r], [h, r * 1.05, r * 1.05]], { round: 0.018 }), (x, y, z) => 0.0045 * Math.sin(y * 150) * Math.sign(Math.sin(Math.atan2(x, z) * 22 + Math.floor(y / 0.021) * 3.14159))), potter([[h * 0.18, r * 0.62, r * 0.62], [h * 0.6, r * 0.88, r * 0.88], [h * 1.4, r * 0.95, r * 0.95]])),
  bounds: [[-r * 1.12, -0.02, -r * 1.12], [r * 1.12, h + 0.03, r * 1.12]],
  cell: 0.0085,
  reach: 0.12,
  shade,
  paint: (x, y) => blend(deep, color, 0.4 + 0.6 * step(0, h, y)),
});

// A heap of fruit to sit in a basket or bowl: figs, dates or olives.
export const fruit = ({ r = 0.05, count = 11, spread = 0.12, color = '#6B3F5C', light = '#8E5A78', shade = '#2E1A30', seed = 3 } = {}) => {
  let s = seed;
  const random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pieces = Array.from({ length: count }, (_, i) => {
    const a = random() * 6.283;
    const out = i < 7 ? spread * (0.55 + 0.45 * random()) : spread * 0.45 * random();
    return egg(Math.cos(a) * out, i < 7 ? r : r * 2.3, Math.sin(a) * out, r, r * 1.14, r);
  });
  return { shape: join(0.004, ...pieces), bounds: [[-spread - r * 1.2, -r * 0.3, -spread - r * 1.2], [spread + r * 1.2, r * 3.7, spread + r * 1.2]], cell: 0.0095, reach: 0.08, shade, paint: (x, y, z, nx, ny) => blend(color, light, step(0.2, 1, ny) * 0.6) };
};

// ------------------------------------------------------------------ trees and plants
// Trunk and crown are separate so that the crown can sway.
export const trunk = ({ h = 0.9, r = 0.17, branches = [[0.5, 1.55, 0.1, 0.07], [-0.45, 1.5, -0.05, 0.06]], color = '#5B3F30', light = '#7A5842', shade = '#2E2030' } = {}) => {
  const knee = [r * 0.3, h, 0];
  const shape = ripple(join(0.14, pill([0, -0.02, 0], knee, r, r * 0.7), egg(0, 0, 0, r * 1.5, r * 0.55, r * 1.4), ...branches.map(([x, y, z, end]) => pill(knee, [x, y, z], r * 0.6, end))), (x, y, z) => 0.006 * Math.sin(Math.atan2(x, z) * 9 + y * 5), 0.1);
  const reach = Math.max(...branches.map(([x]) => Math.abs(x))) + 0.2;
  const top = Math.max(...branches.map(([, y]) => y)) + 0.15;
  return { shape, bounds: [[-reach, -0.14, -0.5], [reach, top, 0.5]], cell: 0.026, reach: 0.25, shade, paint: (x, y, z, nx, ny) => blend(color, light, Math.min(1, 0.5 * step(0.2, 0.9, ny) + 0.2 * step(0, h * 2, y))) };
};

// A crown of leaves as one soft mass with clumps. lumps: [x, y, z, radius].
export const crown = ({ lumps = [[0.55, 2.05, 0.1, 0.62], [-0.45, 2.1, -0.1, 0.6], [0.1, 2.6, 0, 0.66], [1.0, 1.85, 0.15, 0.48], [-0.9, 1.9, 0.1, 0.46], [0.65, 2.6, -0.2, 0.52], [-0.45, 2.7, 0.15, 0.48], [0.25, 1.95, 0.5, 0.44]], dark = '#2F4A3C', color = '#5F8450', light = '#9DB45C', shade = '#1E2D4A', flat = 0.86, clump = 0.045, leaf = 0.016 } = {}) => {
  const span = [0, 1, 2].map((d) => [Math.min(...lumps.map((l) => l[d] - l[3])), Math.max(...lumps.map((l) => l[d] + l[3]))]);
  return {
    shape: ripple(join(0.3, ...lumps.map(([x, y, z, r]) => egg(x, y, z, r, r * flat, r))), (x, y, z) => clump * Math.sin(x * 8.5 + 1) * Math.sin(y * 7.5) * Math.sin(z * 8.5 + 2) + leaf * Math.sin(x * 27 + z * 9) * Math.sin(y * 25 + x * 7) * Math.sin(z * 26 + y * 5), 0.14),
    bounds: pad([span.map((s) => s[0]), span.map((s) => s[1])], 0.1),
    cell: 0.038,
    reach: 0.5,
    shade,
    paint: (x, y, z, nx, ny) => blend(blend(dark, color, step(-0.3, 0.9, ny)), light, 0.4 * step(0.6, 1, ny)),
  };
};

// Thick leaves rising from a pot. They bend outward and end round.
export const plant = ({ count = 9, h = 0.42, r = 0.034, spread = 0.2, color = '#5E8A52', dark = '#35583F', shade = '#20342F', seed = 31 } = {}) => {
  let s = seed;
  const random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const blades = Array.from({ length: count }, (_, i) => {
    const a = (i / count) * 6.283 + random() * 0.4;
    const tall = h * (0.7 + 0.45 * random());
    const out = spread * (0.6 + 0.6 * random());
    const leaf = strand([[0, 0, 0, r * 0.55], [out * 0.35, tall * 0.5, 0, r * 1.15], [out * 0.8, tall * 0.88, 0, r], [out * 1.12, tall * 0.96, 0, r * 0.42]], 12);
    return placed(stretch(leaf, [1, 1, 0.42]), { turn: [0, a, 0] });
  });
  return { shape: join(0.012, ...blades), bounds: [[-spread * 1.6, -r, -spread * 1.6], [spread * 1.6, h * 1.2, spread * 1.6]], cell: 0.0095, reach: 0.16, shade, paint: (x, y, z, nx, ny) => blend(dark, color, Math.min(1, step(0, h * 0.8, y) * 0.7 + step(0.1, 0.9, ny) * 0.4)) };
};

// A weathered boulder. Turn and scale copies so that no two look alike.
export const rock = ({ r = 0.3, color = '#B9A084', light = '#DCC7A6', shade = '#5E4C56', seed = 1 } = {}) => {
  const k = seed * 1.37;
  return { shape: overlap(0.05, ripple(join(0.12, egg(0, r * 0.42, 0, r, r * 0.62, r * 0.82), egg(r * 0.5, r * 0.26, r * 0.2, r * 0.6, r * 0.42, r * 0.6), egg(-r * 0.45, r * 0.3, -r * 0.15, r * 0.62, r * 0.5, r * 0.56)), (x, y, z) => r * 0.045 * Math.sin((x / r) * 5 + k) * Math.sin((y / r) * 6) * Math.sin((z / r) * 5 + k * 2), 0.15), under(0, -1, 0, 0.0)), bounds: [[-r * 1.35, -0.04, -r * 1.2], [r * 1.35, r * 1.2, r * 1.2]], cell: Math.max(0.012, r * 0.07), reach: r, shade, paint: (x, y, z, nx, ny) => blend(color, light, step(0.1, 0.95, ny) * 0.75) };
};

// ------------------------------------------------------------------ furniture
// A low table with round corners. Its top is at h.
export const lowTable = ({ w = 0.34, d = 0.26, h = 0.153, color = '#9A6238', light = '#C08850', shade = '#4A2A26' } = {}) => ({
  shape: join(0.014, slab(0, h - 0.022, 0, w / 2, 0.022, d / 2, 0.022), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => pill([a * (w / 2 - 0.045), 0.022, b * (d / 2 - 0.04)], [a * (w / 2 - 0.055), h - 0.03, b * (d / 2 - 0.05)], 0.019, 0.023))),
  bounds: [[-w / 2 - 0.03, -0.01, -d / 2 - 0.03], [w / 2 + 0.03, h + 0.02, d / 2 + 0.03]],
  cell: 0.0088,
  reach: 0.12,
  shade,
  paint: (x, y, z, nx, ny) => blend(color, light, step(0.5, 1, ny) * 0.6),
});

// Low seating along a wall: a long mattress with a row of back cushions, facing +z.
// The seat is at h.
// A stuffed cushion around 0, 0, 0 facing +z, with a cord along its edge.
function cushion(w, h, t, cord = 0.0085) {
  const [a, b] = [w / 2, h / 2];
  // The sides draw in between the corners.
  const across = (x, y) => [Math.abs(x) / (a - 0.055 * w * (1 - Math.min(1, Math.abs(y) / b) ** 2)), Math.abs(y) / (b - 0.055 * h * (1 - Math.min(1, Math.abs(x) / a) ** 2))];
  const edge = (x, y) => {
    const [u, v] = across(x, y);
    const [qx, qy] = [(u - 1) * a + 0.03, (v - 1) * b + 0.03];
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - 0.03;
  };
  const body = (x, y, z) => {
    const e = edge(x, y);
    if (e > 0) return Math.hypot(e, z);
    const [u, v] = across(x, y);
    return (Math.abs(z) - (t / 2) * (Math.max(0, 1 - u ** 2.6) * Math.max(0, 1 - v ** 2.6)) ** 0.55) * 0.6;
  };
  const seam = (x, y, z) => Math.hypot(edge(x, y), z) - cord;
  return { shape: join(0.005, body, seam), seam };
}

// A low sitting corner: a long mattress with cushions leaning on the wall behind.
// The mattress top is at h. backs: the colours of the cushions, in turn.
export const seat = ({ w = 2.4, d = 0.5, h = 0.2, cushions = 4, color = '#7A4450', trim = '#E4D3B0', backs = ['#B08A54', '#8A5560'], shade = '#3A2536' } = {}) => {
  const cw = (w - 0.04) / cushions;
  const back = Array.from({ length: cushions }, (_, i) => {
    const c = cushion(cw - 0.012, 0.3, 0.18, 0.012);
    const at = { move: [-w / 2 + 0.02 + cw * (i + 0.5), h + 0.125, -d / 2 + 0.11], turn: [-0.24, 0.05 * (dice(i) - 0.5), 0.07 * (dice(i + 9) - 0.5)] };
    return { shape: placed(c.shape, at), seam: placed(c.seam, at) };
  });
  const parts = Math.max(1, Math.round(w / 0.8));
  // Seams that divide the mattress into parts.
  const tuck = (x) => {
    const k = (x / w + 0.5) * parts;
    const off = ((k - Math.round(k)) * w) / parts / 0.014;
    return Math.abs(x) < w / 2 - 0.1 ? -0.012 * Math.exp(-off * off) : 0;
  };
  return {
    shape: join(0.006, ripple(slab(0, h / 2, 0, w / 2, h / 2, d / 2, 0.075), (x) => tuck(x)), ...back.map((b) => b.shape)),
    bounds: [[-w / 2 - 0.05, -0.02, -d / 2 - 0.12], [w / 2 + 0.05, h + 0.34, d / 2 + 0.05]],
    cell: 0.0135,
    reach: 0.16,
    shade,
    paint: (x, y, z) => {
      const i = Math.min(cushions - 1, Math.max(0, Math.floor((x + w / 2 - 0.02) / cw)));
      if (back[i].shape(x, y, z) < 0.006) return back[i].seam(x, y, z) < 0.003 ? tone(trim) : tone(backs[i % backs.length]);
      return blend(color, trim, 1 - step(0.007, 0.016, Math.abs(y - h * 0.62)));
    },
    feather: 1,
  };
};

// A plump cushion with a cord along its edge, standing or lying (tilt it when you put it).
export const pillow = ({ w = 0.34, h = 0.28, t = 0.16, color = '#B08A54', trim = '#E4D3B0', shade = '#4A3040' } = {}) => {
  const c = cushion(w, h, t);
  const at = { move: [0, h / 2, 0] };
  const seam = placed(c.seam, at);
  return {
    shape: placed(c.shape, at),
    bounds: [[-w / 2 - 0.02, -0.02, -t / 2 - 0.02], [w / 2 + 0.02, h + 0.02, t / 2 + 0.02]],
    cell: 0.0082,
    reach: 0.1,
    shade,
    paint: (x, y, z) => (seam(x, y, z) < 0.0025 ? tone(trim) : tone(color)),
    feather: 1,
  };
};

// A wall shelf on two brackets, or with sides when it has more boards. Its board
// tops are at y 0, -gap, -2 gap.
export const shelf = ({ w = 0.9, d = 0.2, boards = 1, gap = 0.34, color = '#8A5C3A', light = '#A87850', shade = '#3E2630' } = {}) => {
  const tall = gap * (boards - 1);
  const parts = Array.from({ length: boards }, (_, i) => slab(0, -0.02 - gap * i, d / 2, w / 2, 0.02, d / 2, 0.016));
  for (const k of [-1, 1]) {
    if (boards > 1) parts.push(slab((k * (w - 0.04)) / 2, -(tall + 0.02) / 2, d / 2, 0.018, tall / 2 + 0.02, d / 2 - 0.01, 0.014));
    else parts.push(pill([k * w * 0.36, -0.13, 0.022], [k * w * 0.36, -0.035, d * 0.72], 0.02), pill([k * w * 0.36, -0.14, 0.02], [k * w * 0.36, -0.02, 0.02], 0.02));
  }
  return {
    shape: join(0.012, ...parts),
    bounds: [[-w / 2 - 0.03, -tall - 0.17, -0.02], [w / 2 + 0.03, 0.02, d + 0.02]],
    cell: 0.0095,
    reach: 0.14,
    shade,
    paint: (x, y, z, nx, ny) => blend(color, light, step(0.5, 1, ny) * 0.7),
  };
};

// A row of closed books with plain spines, facing +z, standing on y 0.
export const books = ({ count = 6, h = 0.2, d = 0.13, colors = ['#7A4450', '#4F6F6B', '#B08A54', '#5C4B6E', '#8A5C3A'], page = '#EADFC4', shade = '#3A2630' } = {}) => {
  let x = 0;
  const list = Array.from({ length: count }, (_, i) => {
    const [t, tall] = [0.028 + 0.02 * dice(i + 3), h * (0.78 + 0.22 * dice(i + 7))];
    const lean = i === count - 1 ? 0.16 : 0;
    const book = { x: x + t / 2 + lean * tall * 0.5, t, tall, lean };
    x += t + 0.0025 + lean * tall * 0.6;
    return book;
  });
  const mid = x / 2;
  for (const b of list) b.x -= mid;
  const solids = list.map((b) => placed(slab(0, b.tall / 2, 0, b.t / 2, b.tall / 2, d / 2, 0.008), { move: [b.x, 0, 0], turn: [0, 0, b.lean] }));
  return {
    shape: join(0, ...solids),
    bounds: [[-mid - 0.03, -0.012, -d / 2 - 0.01], [mid + 0.03, h + 0.02, d / 2 + 0.01]],
    cell: 0.0062,
    reach: 0.06,
    shade,
    paint: (px, y, z, nx, ny) => {
      let best = 0;
      for (let i = 1; i < count; i++) if (solids[i](px, y, z) < solids[best](px, y, z)) best = i;
      const b = list[best];
      return ny > 0.55 && Math.abs(px - b.x - b.lean * -b.tall) < b.t * 0.36 && z < d / 2 - 0.012 ? tone(page) : tone(colors[best % colors.length]);
    },
  };
};

// Heavy cloth hanging from a rod, gathered in soft folds. Hangs from y h to 0.
// tie: how high (0 to 1) a band gathers it; side 1 pulls it to the right, -1 to the left.
export const curtain = ({ w = 0.5, h = 1.2, folds = 4, depth = 0.026, tie = 0, side = 1, color = '#8A5560', light = '#A8707A', band = '#D9B36A', rod = '#5B3F30', shade = '#3A2030' } = {}) => {
  const knot = tie * h;
  const narrow = (y) => (!tie ? 1 : y > knot ? 0.36 + 0.64 * step(knot, h, y) : 0.36 + 0.24 * step(knot, 0, y));
  const parts = (x, y, z, more = 0) => {
    const s = narrow(y);
    const half = (w * s) / 2;
    const off = x - (side * (w / 2 - half));
    const steep = (depth * folds * 6.283) / (w * s);
    const front = (z - 0.018 - depth * Math.sin((off / (2 * half)) * folds * 6.283 + 0.35 * Math.sin(y * 3.1)) - more) / Math.hypot(1, steep);
    return Math.max(front, -0.03 - more - z, Math.abs(off) - half - more);
  };
  const cloth = (x, y, z) => Math.max(parts(x, y, z), y - h, 0.006 * Math.sin(x * 40) - y) - 0.004;
  const strap = (x, y, z) => Math.max(parts(x, y, z, 0.007), Math.abs(y - knot) - 0.022) - 0.003;
  return {
    shape: join(0.004, cloth, tie && strap, pill([-w / 2 - 0.09, h + 0.02, 0], [w / 2 + 0.09, h + 0.02, 0], 0.018), ball(-w / 2 - 0.1, h + 0.02, 0, 0.032), ball(w / 2 + 0.1, h + 0.02, 0, 0.032)),
    bounds: [[-w / 2 - 0.14, -0.03, -0.06], [w / 2 + 0.14, h + 0.06, depth + 0.05]],
    cell: 0.0115,
    reach: 0.1,
    shade,
    paint: (x, y, z) => {
      if (y > h + 0.003 || Math.abs(x) > w / 2 + 0.012) return tone(rod);
      if (tie && Math.abs(y - knot) < 0.024) return tone(band);
      return blend(color, light, step(-depth, depth, z - 0.018) * 0.75);
    },
  };
};

// A turned-wood window screen (mashrabiya): light comes through, eyes do not.
export const lattice = ({ w = 0.55, h = 0.9, step: gap = 0.092, round = true, color = '#7A5038', light = '#9A6C4A', shade = '#2E1C26' } = {}) => {
  const r = w / 2;
  const top = round ? h - r : h;
  const outline = round ? join(0, slab(0, top / 2, 0, r, top / 2, 0.2, 0.004), pill([0, top, -0.2], [0, top, 0.2], r)) : slab(0, h / 2, 0, r, h / 2, 0.2, 0.004);
  const bars = (x, y, z) => {
    const fx = x - Math.round(x / gap) * gap;
    const fy = y - Math.round(y / gap) * gap;
    const upright = Math.sqrt(fx * fx + z * z) - 0.0115;
    const level = Math.sqrt(fy * fy + z * z) - 0.0115;
    const bead = Math.sqrt(fx * fx + fy * fy + z * z) - 0.0235;
    return Math.min(upright, level, bead);
  };
  return {
    shape: join(0.006, overlap(0.004, bars, outline), carve(0.004, overlap(0.006, outline, slab(0, h / 2, 0, w, h, 0.028, 0.012)), swell(outline, -0.035))),
    bounds: [[-r - 0.01, -0.01, -0.04], [r + 0.01, h + 0.01, 0.04]],
    cell: 0.0088,
    reach: 0.05,
    shade,
    paint: (x, y, z) => blend(color, light, step(0, 0.03, z)),
  };
};

// The wooden frame of an arched window, facing +z, standing on y 0. It has two
// upright bars and no cross bar, so that the panes never make a cross.
export const casement = ({ w = 0.9, h = 0.92, frame = 0.05, bar = 0.016, color = '#8A5C3A', light = '#B07C52', shade = '#2E1C26' } = {}) => {
  const r = w / 2;
  const arch = join(0, slab(0, (h - r) / 2, 0, r, (h - r) / 2, 0.2, 0.004), pill([0, h - r, -0.2], [0, h - r, 0.2], r));
  const outline = (x, y, z) => Math.max(arch(x, y, z), -y); // a wide arch must not hang below the sill
  const rim = carve(0.004, overlap(0.008, outline, slab(0, h / 2, 0, w, h, 0.032, 0.012)), swell(outline, -frame));
  const bars = overlap(0.004, outline, join(0, ...[-1, 1].map((k) => pill([(k * w) / 6, 0, 0], [(k * w) / 6, h, 0], bar))));
  return {
    shape: join(0.008, rim, bars),
    bounds: [[-r - 0.02, -0.02, -0.05], [r + 0.02, h + 0.02, 0.05]],
    cell: 0.0095,
    reach: 0.06,
    shade,
    paint: (x, y, z) => blend(color, light, step(0, 0.03, z)),
  };
};

// A plank door with two rails, round studs and a ring, facing +z, hinged where you put it.
export const doorLeaf = ({ w = 0.62, h = 1.14, planks = 4, round = true, color = '#7A5038', light = '#9A6C4A', stud = '#C99A4A', shade = '#2E1C26' } = {}) => {
  const r = w / 2;
  const top = round ? h - r : h;
  const outline = round ? join(0, slab(0, top / 2, 0, r, top / 2, 0.3, 0.004), pill([0, top, -0.3], [0, top, 0.3], r)) : slab(0, h / 2, 0, r, h / 2, 0.3, 0.004);
  const flat = overlap(0.014, outline, (x, y, z) => Math.abs(z) - 0.028);
  const groove = (x) => 0.007 * Math.exp(-(((x / w) * planks - Math.round((x / w) * planks)) ** 2) * 160) * (Math.abs(x) < r - 0.05 ? 1 : 0);
  const rails = [0.2, 0.62];
  const studs = rails.flatMap((k) => Array.from({ length: planks }, (_, i) => ball(-r + (w / planks) * (i + 0.5), h * k, 0.042, 0.02)));
  const knock = join(0.004, ring(r * 0.58, h * 0.43, 0.047, 0.036, 0.0085, 'z'), ball(r * 0.58, h * 0.43 + 0.036, 0.036, 0.018));
  return {
    shape: join(0.005, (x, y, z) => flat(x, y, z) + groove(x), ...rails.map((k) => slab(0, h * k, 0.026, r - 0.03, 0.042, 0.018, 0.012)), ...studs, knock),
    bounds: [[-r - 0.02, -0.02, -0.05], [r + 0.02, h + 0.02, 0.08]],
    cell: 0.0088,
    reach: 0.08,
    shade,
    paint: (x, y, z) => (z > 0.0465 || knock(x, y, z) < 0.003 ? tone(stud) : blend(color, light, 0.7 * dice(Math.floor((x / w) * planks) + 4))),
  };
};

// ------------------------------------------------------------------ open land
// A stone well, low enough to climb into. No bucket: some stories depend on that.
export const well = ({ r = 0.42, h = 0.36, rows = 3, stones = 11, floor = true, color = '#A89078', light = '#D6C0A0', dark = '#1F1A2A', shade = '#4A3A4A' } = {}) => {
  const rowH = h / rows;
  const wide = r * Math.sin(Math.PI / stones) * 0.95;
  const offset = (row) => (row % 2) * (Math.PI / stones) + row * 0.13;
  const ringOf = (row) => around(stones, slab(0, rowH * (row + 0.5), r, wide, rowH * 0.485, 0.085, 0.05), offset(row));
  const wall = join(0.006, ...Array.from({ length: rows }, (_, row) => ringOf(row)), carve(0, vessel([[0, r + 0.045, r + 0.045], [floor ? h - 0.03 : h, r + 0.045, r + 0.045]]), vessel([[-0.1, r - 0.045, r - 0.045], [h + 0.1, r - 0.045, r - 0.045]])), ...(floor ? [vessel([[-0.02, r, r], [0.012, r, r]], { round: 0.004 })] : []));
  return {
    shape: ripple(wall, (x, y, z) => 0.004 * Math.sin(x * 21 + y * 13) * Math.sin(z * 19 - y * 9), 0.05),
    bounds: [[-r - 0.12, -0.05, -r - 0.12], [r + 0.12, h + 0.03, r + 0.12]],
    cell: 0.0165,
    reach: 0.2,
    shade,
    paint: (x, y, z, nx, ny) => {
      const out = Math.hypot(x, z);
      if (floor && out < r - 0.05 && y < 0.05) return tone(dark);
      const row = Math.min(rows - 1, Math.max(0, Math.floor(y / rowH)));
      const own = dice(slice(stones, x, z, offset(row)) + row * 17);
      const stone = blend(blend(color, light, 0.15 + 0.6 * own), light, 0.5 * step(0.4, 1, ny));
      return blend(dark, stone, out > r - 0.03 || !floor ? 1 : step(0, h, y) ** 1.4);
    },
    feather: 1,
  };
};

// The back half of a stone shaft, cut open toward the camera: the inside of a well or a
// cistern. Stack a few, every other one with scale [-1, 1, 1], and no pattern shows.
export const shaft = ({ r = 0.5, h = 0.7, rows = 6, stones = 13, cut = 0.04, ...colors } = {}) => {
  const whole = well({ r, h, rows, stones, floor: false, ...colors });
  const [low, [x, y]] = whole.bounds;
  return { ...whole, shape: overlap(0.012, whole.shape, under(0, 0, 1, cut)), bounds: [low, [x, y, cut + 0.03]] };
};

// A date palm in two pieces, so that the crown can sway. Put both at the same spot;
// the crown is made around the top of the trunk with the same h and lean.
export const palmTrunk = ({ h = 2.1, r = 0.1, lean = 0.28, color = '#7A5A42', light = '#A07C5A', shade = '#33222E' } = {}) => ({
  shape: ripple(strand([[0, -0.05, 0, r * 1.5], [lean * 0.12, h * 0.22, 0, r * 1.08], [lean * 0.5, h * 0.62, 0, r * 0.9], [lean, h, 0, r * 1.05]], 24), (x, y) => 0.018 * Math.abs(Math.sin(y * 19)) - 0.004, 0.08),
  bounds: [[Math.min(0, lean) - r * 1.8, -0.24, -r * 1.8], [Math.max(0, lean) + r * 1.8, h + r * 1.4, r * 1.8]],
  cell: 0.02,
  reach: 0.12,
  shade,
  paint: (x, y) => blend(color, light, Math.abs(Math.sin(y * 19)) * 0.7),
});
export const palmCrown = ({ h = 2.1, lean = 0.28, fronds = 9, young = 5, long = 1.05, wide = 0.15, droop = 0.4, dates = true, color = '#64894F', light = '#A9BD62', dark = '#38593F', date = '#A8622F', shade = '#1E2D3A' } = {}) => {
  const flat = 0.2;
  // Each frond is made lying down, then tilted, so that it stays thin at any angle.
  const frond = (l, bend, a, tilt) => {
    const leaf = strand([[0, 0, 0, 0.03], [l * 0.3, 0.1 / flat, 0, wide * 0.8], [l * 0.68, (0.1 - bend * 0.3) / flat, 0, wide], [l * 0.92, (0.04 - bend * 0.75) / flat, 0, wide * 0.6], [l, -bend / flat, 0, wide * 0.14]], 9);
    const cut = (x, y, z) => leaf(x, y / flat, z) * flat * 1.6 - 0.007 * Math.sin((x - Math.abs(z) * 0.9) * 62) * step(0.03, 0.09, Math.abs(z)) - 0.012 * Math.exp(-((z / 0.02) ** 2));
    const whole = placed(placed(cut, { turn: [0, 0, tilt] }), { turn: [0, a, 0], move: [lean, h + 0.03, 0] });
    // Far to the side of a frond its exact distance does not matter; this is a safe guess.
    const [c, s] = [Math.cos(a), -Math.sin(a)];
    return (x, y, z) => {
      const [u, v] = [x - lean, z];
      const [along, beside] = [u * c + v * s, Math.abs(v * c - u * s)];
      const clear = (along < 0 ? Math.hypot(along, beside) : beside) - wide * 1.25;
      return clear > 0.1 ? clear : whole(x, y, z);
    };
  };
  const leaves = [
    ...Array.from({ length: fronds }, (_, i) => frond(long * (0.88 + 0.22 * dice(i + 11)), droop * (0.85 + 0.3 * dice(i + 3)), (i / fronds) * 6.283 + 0.3 * (dice(i) - 0.5), 0.04 + 0.22 * dice(i + 5))),
    ...Array.from({ length: young }, (_, i) => frond(long * (0.6 + 0.12 * dice(i + 21)), droop * 0.55, ((i + 0.5) / young) * 6.283 + 0.4 * (dice(i + 30) - 0.5), 0.6 + 0.25 * dice(i + 41))),
  ];
  // Three bunches of dates, each on its stalk: few, big and round, so that they
  // still look like fruit at the size of a fingertip.
  const hung = dates ? [-0.7, 0.55, 1.75].map((a) => {
    const [sx, sz] = [Math.sin(a), Math.cos(a)];
    const [bx, bz] = [lean + sx * 0.23, sz * 0.23];
    const fruit = [[0, -0.14, 0], [0.058, -0.2, 0], [-0.03, -0.205, 0.05], [-0.03, -0.2, -0.05], [0.03, -0.285, 0.04], [0.025, -0.28, -0.045], [-0.045, -0.29, 0], [0, -0.365, 0]].map(([x, y, z]) => egg(bx + x, h + y, bz + z, 0.044, 0.056, 0.044));
    return {
      fruit: near([[bx - 0.13, h - 0.44, bz - 0.13], [bx + 0.13, h - 0.07, bz + 0.13]], join(0.006, ...fruit), 0.05),
      stalk: strand([[lean, h, 0, 0.028], [lean + sx * 0.17, h, sz * 0.17, 0.022], [bx, h - 0.13, bz, 0.02]], 8),
    };
  }) : [];
  const bunch = hung.flatMap((b) => [b.fruit, b.stalk]);
  const dateShape = dates ? join(0, ...hung.map((b) => b.fruit)) : null;
  const R = long * 1.18 + 0.05;
  return {
    shape: join(0.012, ball(lean, h, 0, 0.1), ...leaves, ...bunch),
    bounds: [[lean - R, h - droop - 0.5, -R], [lean + R, h + long * 0.8, R]],
    cell: 0.021,
    reach: 0.3,
    shade,
    paint: (x, y, z, nx, ny) => {
      const out = Math.hypot(x - lean, z);
      if (dates && dateShape(x, y, z) < 0.008) return blend(date, '#E3A24E', step(-0.2, 0.9, ny) * 0.75);
      return blend(blend(dark, color, step(-0.4, 0.8, ny)), light, 0.6 * step(0.2, 1, out / long) * step(0.1, 1, ny));
    },
  };
};

// A round, low bush: a few big soft clumps of leaves, painted light on top and dark
// below. No small bumps: at the size of a phone the brush turns them into blocks.
// berry: a colour, for fruit on it.
export const shrub = ({ r = 0.32, tall = 1, clumps = 16, color = '#7E8F55', light = '#B3B36A', dark = '#4B5A3E', berry = null, shade = '#2E3A3C', seed = 0 } = {}) => {
  const list = Array.from({ length: clumps }, (_, i) => {
    const up = 1 - (i + 0.5) / clumps;
    const a = i * 2.39996 + seed;
    const out = Math.sqrt(1 - up * up) * r * (0.9 + 0.2 * (dice(i + seed * 7) - 0.5));
    return [Math.sin(a) * out, r * (0.2 + 0.68 * up * tall), Math.cos(a) * out * 0.88, r * (0.33 + 0.11 * dice(i + seed * 5 + 50))];
  });
  const balls = list.map(([x, y, z, q]) => egg(x, y, z, q, q * 0.86, q));
  const leafy = join(r * 0.07, egg(0, r * 0.4 * tall, 0, r * 0.84, r * 0.62 * tall, r * 0.74), ...balls);
  // Leaves are painted, not sculpted: long soft dabs that fan down over the upper
  // side of each clump. [where on the clump, the way the leaf runs, its length]
  const unit = (v) => v.map((x) => x / (Math.hypot(...v) || 1));
  const leaves = list.map(([, , , q], i) => Array.from({ length: 9 }, (_, k) => {
    const a = i * 1.7 + k * 0.72 + 0.6 * dice(i * 7 + k);
    const high = 0.05 + 0.85 * dice(i * 11 + k * 3 + 1);
    const out = unit([Math.sin(a) * Math.sqrt(1 - high * high), high, Math.cos(a) * Math.sqrt(1 - high * high)]);
    const down = unit([out[0] * out[1] + 0.5 * (dice(i + k * 13) - 0.5), out[1] * out[1] - 1, out[2] * out[1] + 0.5 * (dice(i * 5 + k) - 0.5)]);
    return [out, down, q * (0.46 + 0.12 * dice(i + k * 17))];
  }));
  const fruit = berry ? list.filter((_, i) => i % 2 === 0).map(([x, y, z, q]) => ball(x * 1.08, y + q * 0.6, z + q * 0.66, r * 0.085)) : [];
  const dots = fruit.length ? join(0, ...fruit) : null;
  return {
    shape: overlap(0.02, dots ? join(0.002, leafy, dots) : leafy, under(0, -1, 0, 0.01)),
    bounds: [[-r * 1.55, -0.03, -r * 1.45], [r * 1.55, r * (0.75 + 0.95 * tall), r * 1.45]],
    cell: Math.max(0.0085, r * (berry ? 0.03 : 0.036)),
    reach: r * 0.5,
    shade,
    paint: (x, y, z, nx, ny) => {
      if (dots && dots(x, y, z) < 0.003) return tone(berry);
      // Each clump has its own light on top and its own shadow under it, broad and
      // soft, so that the clumps read as clumps from far away.
      let own = 0;
      for (let i = 1; i < clumps; i++) if (balls[i](x, y, z) < balls[own](x, y, z)) own = i;
      const [cx, cy, cz, q] = list[own];
      // How far inside the nearest leaf, and inside the shadow just below one.
      let [leaf, below] = [0, 0];
      for (const [out, down, long] of leaves[own]) {
        const d = [x - cx - out[0] * q, y - cy - out[1] * q * 0.86, z - cz - out[2] * q];
        const dot = d[0] * down[0] + d[1] * down[1] + d[2] * down[2];
        const square = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
        for (const [slip, grow] of [[0, 1], [long * 0.3, 1.08]]) {
          const along = dot - slip;
          const size = long * grow;
          if (Math.abs(along) > size) continue;
          const beside = Math.sqrt(Math.max(0, square - 2 * slip * dot + slip * slip - along * along));
          const half = size * 0.5 * (1 - (along / size) ** 2); // pointed at both ends
          const here = 1 - step(half * 0.75, half * 1.1, beside);
          if (slip) below = Math.max(below, here);
          else leaf = Math.max(leaf, here);
        }
      }
      const high = step(-0.8, 0.9, (y - cy) / q);
      const whole = step(0.05 * r, r * (0.5 + 0.6 * tall), y);
      const base = blend(blend(dark, color, Math.min(1, 0.7 * high + 0.45 * whole)), light, 0.45 * step(0.35, 1, high * 0.5 + ny * 0.5) * (0.35 + 0.65 * whole));
      const leafed = blend(base, dark, 0.55 * below * (1 - leaf));
      return blend(leafed, light, leaf * (0.15 + 0.55 * step(-0.3, 0.9, ny) * (0.5 + 0.5 * whole)));
    },
  };
};

// A small fishing boat along x, resting on its keel. Its rim is at h, its ends rise.
export const boat = ({ long = 2.2, wide = 0.84, h = 0.46, color = '#8A5C3A', light = '#B58452', stripe = '#3F7F86', rim = '#D9B36A', shade = '#3A2530' } = {}) => {
  const [a, b] = [long / 2, wide / 2];
  const rise = (x) => 0.62 * h * Math.min(1.2, Math.abs(x) / a) ** 2.6;
  const bent = (shape) => (x, y, z) => shape(x, y - rise(x), z) * 0.72;
  const hull = bent(overlap(0.03, egg(0, h, 0, a, h, b), slab(0, 0, 0, a * 2, h, b * 2, 0.01)));
  const hollow = bent(egg(0, h * 1.06, 0, a - 0.09, h - 0.05, b - 0.06));
  const edge = bent((x, y, z) => {
    const q = Math.hypot(x / a, z / b);
    return Math.hypot(((q - 0.985) * a * b) / Math.max(0.01, Math.hypot((x / a) * b, (z / b) * a)), y - h) - 0.026;
  });
  const plank = (y) => 0.006 * Math.max(0, Math.sin((y / h) * 6.283 * 2.5)) ** 8;
  const seats = [-0.36, 0.3].map((k) => overlap(0.01, slab(k * a, h * 0.8, 0, 0.09, 0.02, b, 0.015), bent(egg(0, h, 0, a - 0.02, h, b - 0.02))));
  return {
    shape: join(0.008, carve(0.02, (x, y, z) => hull(x, y, z) + plank(y - rise(x)), hollow), edge, ...seats),
    bounds: [[-a - 0.06, -0.03, -b - 0.06], [a + 0.06, h * 1.9, b + 0.06]],
    cell: 0.0175,
    reach: 0.25,
    shade,
    paint: (x, y, z, nx, ny) => {
      if (edge(x, y, z) < 0.006) return tone(rim);
      if (hollow(x, y, z) < 0.012) return blend(light, color, 0.35);
      const up = (y - rise(x)) / h;
      return up > 0.66 ? tone(stripe) : blend(color, light, 0.55 * step(0, 0.7, up));
    },
    feather: 1,
  };
};

// A woven tent of the desert, low and wide, open toward +z. Its poles stand
// upright inside and never cross.
export const tent = ({ w = 2.4, d = 1.5, h = 1.25, color = '#6B4A3C', light = '#8A6450', stripe = '#D8BE96', pole = '#8A5C3A', shade = '#2E1C26' } = {}) => {
  const [a, b] = [w / 2, d / 2];
  const roof = (x, z) => {
    const peaks = 0.5 + 0.5 * Math.cos((x / a) * 6.283);
    return h * (0.72 + 0.28 * peaks * (1 - Math.min(1, Math.abs(z) / b) ** 1.4)) - 0.42 * h * Math.min(1.1, Math.abs(z) / b) ** 1.7 - 0.1 * h * Math.min(1.1, Math.abs(x) / a) ** 4;
  };
  const inside = (x, z) => Math.max(Math.abs(x) - a, Math.abs(z) - b);
  const cloth = (x, y, z) => Math.max((Math.abs(y - roof(x, z)) - 0.03) * 0.6, inside(x, z)) - 0.006;
  const fold = (u) => 0.02 * Math.sin(u * 17) + 0.01 * Math.sin(u * 31 + 1);
  const hang = (x, y, z) => Math.max(y - roof(x, z) * 0.99, -y);
  const back = (x, y, z) => Math.max((Math.abs(z + b - 0.02 - fold(x)) - 0.018) * 0.8, Math.abs(x) - a, hang(x, y, z)) - 0.006;
  const sides = (x, y, z) => Math.max((Math.abs(Math.abs(x) - a + 0.02 - fold(z)) - 0.018) * 0.8, Math.abs(z) - b, hang(x, y, z)) - 0.006;
  const posts = [[-a * 0.5, b - 0.06], [a * 0.5, b - 0.06], [0, 0]].map(([x, z]) => pill([x, 0, z], [x, roof(x, z) - 0.01, z], 0.026));
  return {
    shape: join(0.012, cloth, back, sides, ...posts),
    bounds: [[-a - 0.07, -0.04, -b - 0.08], [a + 0.07, h + 0.06, b + 0.05]],
    cell: 0.0215,
    reach: 0.4,
    shade,
    paint: (x, y, z) => {
      if (posts.some((q) => q(x, y, z) < 0.006) && y < roof(x, z) - 0.03) return tone(pole);
      const band = y < roof(x, z) - 0.05 ? Math.abs(y / h - 0.3) < 0.035 : Math.abs(Math.abs(z) / b - 0.62) < 0.05;
      return band ? tone(stripe) : blend(color, light, 0.5 * step(0.3 * h, h, y));
    },
    feather: 1,
  };
};

// ------------------------------------------------------------------ an ant's world
// Sizes here are for a camera close to the ground: a blade taller than Boy.
export const blade = ({ h = 1.3, lean = 0.45, w = 0.07, color = '#6F9058', light = '#B7C573', dark = '#3F6243', shade = '#26402F' } = {}) => {
  const flat = 0.24;
  const leaf = strand([[0, -0.03, 0, w * 0.75], [lean * 0.12, h * 0.36, 0, w], [lean * 0.45, h * 0.72, 0, w * 0.78], [lean, h, 0, w * 0.14]], 18);
  return {
    shape: (x, y, z) => leaf(x, y, z / flat) * flat * 1.7 + 0.5 * w * flat * Math.exp(-(((x - lean * (Math.max(0, y) / h) ** 2.1) / (w * 0.22)) ** 2)) * (z > 0 ? 1 : 0),
    bounds: [[Math.min(0, lean) - w * 1.3, -w * 0.9, -w * 0.5], [Math.max(0, lean) + w * 1.3, h + w * 0.4, w * 0.5]],
    cell: 0.0125,
    reach: 0.2,
    shade,
    paint: (x, y) => blend(blend(dark, color, step(0, h * 0.5, y)), light, 0.8 * step(h * 0.45, h, y)),
  };
};

// A dry stalk with a head of seeds, nodding toward +x: what makes a valley golden.
export const seedStalk = ({ h = 1.5, lean = 0.3, r = 0.016, grains = 9, color = '#C79A45', light = '#F0CF7C', dark = '#8C7436', shade = '#6A4A2A' } = {}) => {
  const at = (t) => [lean * t * t, h * t, 0];
  const stem = strand([at(0), at(0.35), at(0.7), at(1)], 18);
  const stemR = strand([[...at(0), r * 1.3], [...at(0.35), r], [...at(0.7), r * 0.85], [...at(1), r * 0.7]], 18);
  const seeds = Array.from({ length: grains }, (_, i) => {
    const t = 1 + 0.02 - i * 0.024;
    const [x, y] = at(Math.min(1, t));
    const k = i === 0 ? 0 : i % 2 ? 1 : -1;
    return egg(x + k * r * 2, y + (i === 0 ? r * 2 : 0), 0, r * 1.55, r * 2.9, r * 1.55);
  });
  return {
    shape: join(0.008, stemR, ...seeds),
    bounds: [[Math.min(0, lean) - r * 6, -r * 2, -r * 3], [Math.max(0, lean) + r * 6, h + r * 7, r * 3]],
    cell: r * 0.75,
    reach: 0.1,
    shade,
    paint: (x, y) => blend(blend(dark, color, step(0, h * 0.45, y)), light, step(h * 0.72, h * 0.9, y)),
  };
};

// A small clump of grass, to strew over the ground.
export const tuft = ({ h = 0.42, spread = 0.22, r = 0.02, count = 7, color = '#A8A24C', light = '#E0CD72', dark = '#6E7234', shade = '#4A4A26' } = {}) => {
  const blades = Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2 + dice(i + 5);
    const out = spread * (0.4 + 0.6 * dice(i + 21));
    const high = h * (0.55 + 0.45 * dice(i + 9));
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return strand([[c * r, -0.02, s * r, r], [c * out * 0.45, high * 0.7, s * out * 0.45, r * 0.75], [c * out, high, s * out, r * 0.2]], 10);
  });
  return { shape: join(0.008, ...blades), bounds: [[-spread - r, -0.05, -spread - r], [spread + r, h + r, spread + r]], cell: r * 0.6, reach: 0.12, shade, paint: (x, y) => blend(blend(dark, color, step(0, h * 0.4, y)), light, step(h * 0.4, h, y)) };
};

// An ants' home: a heap of crumbs of earth with a doorway in front.
export const mound = ({ r = 0.62, h = 0.42, door = 0.1, color = '#C99F66', light = '#E6C78C', dark = '#2E2028', shade = '#6E4A3E' } = {}) => {
  const [f, g] = [5.2 / r, 15 / r];
  const heap = ripple(vessel([[-0.05, r, r * 0.92], [h * 0.22, r * 0.8, r * 0.74], [h * 0.62, r * 0.47, r * 0.44], [h, r * 0.2, r * 0.19]], { round: 0.05 }), (x, y, z) => r * (0.05 * uneven(x * f, y * f, z * f + 3) + 0.022 * uneven(x * g, y * g + 9, z * g)), 0.1);
  const front = r * 0.66;
  const y = door * 0.95;
  // Crumbs the ants carried out, thickest near the door.
  const crumbs = Array.from({ length: 34 }, (_, i) => {
    const a = (dice(i + 3) - 0.5) * (i < 16 ? 1.7 : 6.283);
    const out = r * (0.98 + 0.32 * dice(i + 40));
    const q = r * (0.028 + 0.04 * dice(i + 80));
    return egg(Math.sin(a) * out, q * 0.55, Math.cos(a) * out * 0.95, q * 1.2, q * 0.85, q);
  });
  const R = r * 1.42;
  return {
    shape: join(0.006, carve(0.02, join(0.05, heap, ring(0, y, front, door * 1.3, door * 0.36, 'z')), pill([0, y, front + 0.4], [0, y * 1.15, front - 0.24], door)), ...crumbs),
    bounds: [[-R, -0.14, -R], [R, h + 0.07, Math.max(R, front + door * 0.5) + 0.06]],
    cell: 0.0165,
    reach: 0.2,
    shade,
    paint: (x, py, z, nx, ny) => {
      const inside = Math.hypot(x, py - y) < door * 1.06 && z < front + door * 0.2 && z > front - 0.4;
      if (inside) return blend(dark, color, step(front - 0.06, front + door * 0.25, z) * 0.6);
      return blend(blend(color, light, step(0, 1, ny) * 0.75), light, 0.35 * (0.5 + 0.5 * uneven(x * f * 2, py * f * 2, z * f * 2)));
    },
  };
};

// A smooth pebble.
// grain: 1 speckles it like stone. lumps: how uneven (1 is a smooth river pebble).
export const pebble = ({ r = 0.1, flat = 0.62, color = '#B09A84', light = '#D8C5A8', shade = '#5E4C56', grain = 0, lumps = 1 } = {}) => ({
  shape: ripple(egg(0, r * flat * 0.22, 0, r * 1.22, r * flat, r), (x, y, z) => r * 0.05 * lumps * Math.sin((x / r) * 2.4 + 1) * Math.sin((z / r) * 2.9), 0.05 * lumps),
  bounds: [[-r * 1.35, -r * flat * 0.95, -r * 1.12], [r * 1.35, r * flat * 1.4, r * 1.12]],
  cell: Math.max(0.006, r * 0.09),
  reach: r,
  shade,
  paint: (x, y, z, nx, ny) => {
    const base = blend(color, light, step(0, 1, ny) * 0.8);
    if (!grain) return base;
    const f = 9 / r;
    const spot = uneven(x * f, y * f, z * f);
    return blend(blend(base, shade, 0.55 * grain * step(0.25, 0.7, spot)), light, 0.7 * grain * step(0.25, 0.7, -spot));
  },
});

// ------------------------------------------------------------------ houses seen from outside
// One soft block of a village, for the middle distance. Its front faces +z.
// beams: ends of the roof timbers. lit: a colour for windows with a lamp inside.
export const house = ({ w = 1.7, h = 1.35, d = 1.3, dome = false, door = true, windows = 2, beams = 5, lit = null, color = '#D9B58E', light = '#F2DCBC', dark = '#3A2A3A', wood = '#7A5038', shade = '#6A4C5A' } = {}) => {
  const f = d / 2;
  const at = -w * 0.18;
  const gate = door ? join(0, slab(at, 0.28, f, 0.15, 0.28, 0.12, 0.02), pill([at, 0.56, f - 0.12], [at, 0.56, f + 0.12], 0.15)) : null;
  const holes = Array.from({ length: windows }, (_, i) => slab(w * (0.14 + 0.2 * i), h * 0.64, f, 0.075, 0.11, 0.12, 0.05));
  const cut = [gate, ...holes].filter(Boolean);
  const solid = join(0.05, slab(0, h / 2, 0, w / 2, h / 2, d / 2, 0.07), slab(0, h, 0, w / 2 + 0.03, 0.07, d / 2 + 0.03, 0.06), dome && overlap(0.03, ball(w * 0.1, h * 0.94, 0, w * 0.3), under(0, -1, 0, -h * 0.9)));
  const ends = Array.from({ length: beams }, (_, i) => pill([-w / 2 + (w / beams) * (i + 0.5), h - 0.13, f - 0.1], [-w / 2 + (w / beams) * (i + 0.5), h - 0.13, f + 0.07], 0.03));
  const timber = ends.length ? join(0, ...ends) : null;
  const leaf = door ? overlap(0.01, swell(gate, 0.03), slab(at, 0.4, f - 0.1, 0.3, 0.45, 0.025, 0.01)) : null;
  const wall = ripple(cut.length ? carve(0.02, solid, ...cut) : solid, (x, y, z) => 0.006 * Math.sin(x * 5 + y * 4) * Math.sin(z * 4 + 1), 0.08);
  return {
    shape: join(0.008, wall, leaf, timber),
    bounds: [[-w / 2 - 0.12, -0.05, -d / 2 - 0.12], [w / 2 + 0.12, h + (dome ? w * 0.27 : 0.12), d / 2 + 0.14]],
    cell: 0.027,
    reach: 0.35,
    shade,
    paint: (x, y, z, nx, ny) => {
      if ((timber && timber(x, y, z) < 0.008) || (leaf && leaf(x, y, z) < 0.01 && z < f - 0.06)) return tone(wood);
      const base = blend(color, light, Math.min(1, step(0.3, 1, ny) * 0.8 + step(0, h, y) * 0.25));
      const deep = holes.some((o) => o(x, y, z) < 0.03) ? 1 - step(f - 0.12, f - 0.02, z) : 0;
      return deep > 0 ? blend(base, lit ?? dark, deep) : base;
    },
    feather: 1,
  };
};

// Striped cloth over a market stall, on four poles, open toward +z.
export const awning = ({ w = 1.4, d = 0.9, h = 1.35, stripes = 7, colors = ['#B0573F', '#EFE0C2'], pole = '#7A5038', shade = '#4A2A36' } = {}) => {
  const sag = (x) => 0.05 * Math.cos((x / w) * 6.283);
  const cloth = (x, y, z) => {
    const t = (z + d / 2) / d;
    return slab(0, 0, 0, w / 2, 0.013, d / 2 + 0.05, 0.012)(x, y - (h + 0.16 - 0.3 * t + sag(x) * 0.5), z) * 0.8;
  };
  const front = (x, y, z) => {
    const scallop = 0.06 * Math.abs(Math.cos((x / w) * stripes * 3.1416));
    return slab(0, h - 0.225 - scallop / 2, d / 2 + 0.045, w / 2, 0.075 + scallop / 2, 0.012, 0.011)(x, y - sag(x) * 0.5, z) * 0.6;
  };
  return {
    shape: join(0.01, cloth, front, ...[[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, b]) => pill([a * (w / 2 - 0.05), 0, b * (d / 2 - 0.03)], [a * (w / 2 - 0.05), h + 0.13 - 0.15 * (b + 1), b * (d / 2 - 0.03)], 0.034))),
    bounds: [[-w / 2 - 0.05, -0.04, -d / 2 - 0.1], [w / 2 + 0.05, h + 0.24, d / 2 + 0.1]],
    cell: 0.0155,
    reach: 0.25,
    shade,
    paint: (x, y, z) => (y < h - 0.38 || (Math.abs(Math.abs(x) - w / 2 + 0.05) < 0.043 && Math.abs(Math.abs(z) - d / 2 + 0.03) < 0.043 && y < h - 0.02 - 0.3 * ((z + d / 2) / d) + 0.1) ? tone(pole) : tone(colors[Math.abs(Math.floor(((x + w / 2) / w) * stripes)) % colors.length])),
    feather: 1,
  };
};

export { ball, carve, egg, join, mirror, overlap, pill, placed, ring, ripple, slab, strand, stretch, swell, under, vessel };
