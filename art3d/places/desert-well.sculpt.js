// The pieces of desert-well.js. Build: node tools/build_place.mjs desert-well
import { palmCrown, palmTrunk, pebble, rock, shrub, well } from './_pieces.js';

export default {
  // Darker and cooler than the sand, so that the well and whoever stands by it show.
  well: well({ r: 0.46, h: 0.34, color: '#857266', light: '#BBA48D', shade: '#43344A' }),
  'palm-trunk': palmTrunk({ h: 2.3, lean: -0.34 }),
  'palm-crown': palmCrown({ h: 2.3, lean: -0.34, color: '#6E8C4E', light: '#B7BE68', dark: '#46603F' }),
  rock: rock({ r: 0.34, color: '#BE9A72', light: '#E3C99C' }),
  'rock-tall': rock({ r: 0.26, seed: 4, color: '#B28D69', light: '#DCBF93' }),
  pebble: pebble({ color: '#B8956F', light: '#E3CBA0' }),
  shrub: shrub({ r: 0.24, tall: 0.75, color: '#94985C', light: '#C9C07A', dark: '#666B45' }),
};
