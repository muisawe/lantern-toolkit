// What is sculpted for the family courtyard. Built by tools/build_place.mjs.

import { basket, bench, crown, fruit, jar, jug, lowTable, planter, plant, steps, trunk, uneven, wallBay } from './_pieces.js';
import { carve, egg, join, overlap, pill, ripple, stretch, under } from '../../engine3d/sculpt.js';
import { blend, step } from '../../engine3d/paint.js';

const { sin, cos, hypot, min, max, atan2, PI } = Math;

// The home of the ants of the house: sand that they carried up through a joint of the tiles. A wide low heap, its
// top a little aside, that runs out flat, with a burrow in its flank: the way to the door is worn into the slope,
// and nothing stands out round it. Measured in ants: put it down at 0.085. The door looks along +z.
//
// Three hills before this one were read as something else. A clay pot: steep walls, a cap set on them with a hard
// edge. Melted wax: deep hollows and a thin flat rim. A jar that spills chickpeas: round lumps as large as an eye
// of the ants, all of one colour, and a mouth like a tube with a ring round it. A grain of sand is smaller than
// anything that can be sculpted here, so the heap itself is only uneven, and its grains lie on it one by one:
// grit() in art3d/props/home-floor.js.
export const HILL_DOOR = { r: 0.42, y: 0.35, front: 0.72, deep: 1.0 };
const sandHill = ({ R = 1.95, h = 1.5, door = HILL_DOOR, seed = 3, color = '#B78A58', light = '#DDBB86', dark = '#24110F', damp = '#8A5F40', shade = '#5E3A3C' } = {}) => {
  const { r: d, y, front, deep } = door;
  const [px, pz] = [0.12, -0.22]; // the top, not over the middle
  const reach = (a) => R * (1 + 0.08 * sin(2 * a + 1) + 0.05 * sin(3 * a + 2.2) + 0.025 * sin(7 * a));
  const high = (x, z) => {
    const u = min(1.25, hypot(x - px * 0.5, z - pz * 0.5) / reach(atan2(x, z)));
    const peak = hypot(x - px, z - pz) / R;
    return h * (0.5 + 0.5 * cos(PI * min(1, u))) * (0.86 + 0.14 * cos(PI * min(1, peak * 1.6))) - 0.1 - 0.75 * step(0.8, 1.2, u);
  };
  const rough = (x, y0, z) => 0.075 * uneven(x * 1.7 + seed, y0 * 1.7, z * 1.7) + 0.03 * uneven(x * 4.3, y0 * 4.3 + 9, z * 4.3) + 0.014 * uneven(x * 10 + 5, y0 * 10, z * 10);
  // The slope swells a little over the door, or its roof would be as thin as paper there.
  const slope = join(0.4, (x, y0, z) => (y0 - high(x, z)) * 0.62, egg(0, 0.46, front - 0.36, 0.8, 0.56, 0.5));
  // The burrow, and the way to it: wider and wider toward the floor.
  const way = overlap(0.03, stretch(pill([0, y, 3.4], [0, y, front], d * 2.1, d), [1, 0.96, 1], [0, y, 0]), under(0, -1, 0, 0.07));
  const hole = overlap(0.03, stretch(pill([0, y, front + 0.1], [0, y, front - deep], d), [1, 0.96, 1], [0, y, 0]), under(0, -1, 0, 0.07));
  // Uneven all over, the walls of the burrow too: smooth, they were a pipe that lies in the sand.
  const all = ripple(carve(0.1, slope, way, hole), rough, 0.3);
  const E = R * 1.24;
  return {
    shape: (x, y0, z) => max(all(x, y0, z), -(y0 + 0.24)),
    bounds: [[-E, -0.3, -E], [E, h + 0.15, E]],
    cell: 0.03,
    reach: 0.6,
    shade,
    strength: 1,
    feather: 1,
    paint: (x, py, z, nx, ny) => {
      const inside = hypot(x, (py - y) / 0.96) < d * 1.12 ? 1 - step(front - 0.42, front + 0.1, z) : 0;
      const patch = 0.5 + 0.5 * uneven(x * 1.6 + 4, py * 1.6, z * 1.6 + seed);
      const fine = uneven(x * 24, py * 24, z * 24 + seed);
      const sand = blend(blend(color, damp, 0.4 * patch), light, max(0, 0.5 * step(0, 0.95, ny) + 0.2 * fine));
      return blend(blend(sand, damp, 0.5 * step(0.3, 0.0, py)), dark, inside);
    },
  };
};

const WALL = { color: '#6C5784' };
export default {
  'wall-window': wallBay({ ...WALL, opening: { kind: 'window', w: 0.55, h: 0.9, y: 0.42 }, seed: 1 }),
  'wall-door': wallBay({ ...WALL, opening: { kind: 'door', w: 0.68, h: 1.2 }, seed: 2 }),
  'wall-niche': wallBay({ ...WALL, opening: { kind: 'niche', w: 0.42, h: 0.56, y: 0.62 }, seed: 3 }),
  wall: wallBay({ ...WALL, seed: 4 }),
  bench: bench({ w: 3 }),
  step: steps({ w: 0.86, count: 1, rise: 0.07, run: 0.3 }),
  'fig-trunk': trunk({}),
  'fig-crown': crown({}),
  jug: jug({}),
  jar: jar({}),
  basket: basket({}),
  figs: fruit({}),
  planter: planter({}),
  plant: plant({}),
  table: lowTable({}),
  'ant-hill': sandHill(),
};
