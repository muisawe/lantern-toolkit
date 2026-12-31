// What is sculpted for the sitting corner. Built by tools/build_place.mjs.

import { books, casement, curtain, jar, jug, lowTable, pillow, plant, planter, seat, shelf, wallBay } from './_pieces.js';

// Indoors: no coping, a high wall, the same plum as the courtyard.
const WALL = { color: '#6C5784', h: 2.6, coping: false };
export default {
  'wall-window': wallBay({ ...WALL, opening: { kind: 'window', w: 0.9, h: 0.92, y: 0.52 }, seed: 1 }),
  wall: wallBay({ ...WALL, seed: 4 }),
  casement: casement({ w: 0.9, h: 0.92, color: '#6E4630', light: '#946240' }),
  seat: seat({ w: 2.4, d: 0.5, h: 0.2, cushions: 4, backs: ['#8A5560', '#5F5290'] }),
  'curtain-left': curtain({ w: 0.3, h: 1.0, folds: 3, tie: 0.34, side: -1, color: '#744450', light: '#93606A' }),
  'curtain-right': curtain({ w: 0.3, h: 1.0, folds: 3, tie: 0.34, side: 1, color: '#744450', light: '#93606A' }),
  shelf: shelf({ w: 0.86, d: 0.14 }),
  books: books({ count: 6, h: 0.15, d: 0.1 }),
  jar: jar({}),
  jug: jug({}),
  pillow: pillow({ w: 0.3, h: 0.24, color: '#8A5560' }),
  table: lowTable({}),
  planter: planter({ r: 0.12, h: 0.18 }),
  plant: plant({ h: 0.3, spread: 0.11 }),
};
