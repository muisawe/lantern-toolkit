// The pieces of field-road.js. Build: node tools/build_place.mjs field-road
import { crown, join, pebble, pill, ripple, shrub, strand, trunk, tuft, uneven } from './_pieces.js';
import { near } from '../../engine3d/sculpt.js';
import { blend, step, tone } from '../../engine3d/paint.js';

// A dry thorny branch lying along x, about 1.3 long. The +x end is bare and
// smooth: that is where it is lifted. The thorns are long needles, dark against the
// sand and with room between them: thick ones close together read as leaves or claws.
export const thornBranch = ({ long = 1.3, bark = '#7B5538', light = '#AC8259', thorn = '#5E4230', tip = '#3A281E', cut = '#E3C193', shade = '#3A2A22' } = {}) => {
  const h = long / 2;
  const main = [[-h, 0.1, 0.05, 0.016], [-h * 0.55, 0.065, -0.03, 0.028], [0, 0.085, 0.025, 0.034], [h * 0.5, 0.05, -0.015, 0.036], [h, 0.055, 0.01, 0.04]];
  // Side twigs: from the main stem out and up, only on the thorny two thirds.
  const twigs = [
    [[-h * 0.78, 0.08, 0.01], [-h * 0.92, 0.13, 0.13], [-h * 1.02, 0.22, 0.17]],
    [[-h * 0.55, 0.065, -0.03], [-h * 0.68, 0.13, -0.14], [-h * 0.88, 0.17, -0.22]],
    [[-h * 0.3, 0.075, 0], [-h * 0.45, 0.19, 0.08], [-h * 0.52, 0.31, 0.11]],
    [[-h * 0.05, 0.085, 0.025], [-h * 0.2, 0.08, 0.17], [-h * 0.42, 0.075, 0.25]],
    [[h * 0.12, 0.075, 0.01], [-h * 0.02, 0.18, -0.09], [-h * 0.06, 0.27, -0.16]],
    [[h * 0.3, 0.06, -0.01], [h * 0.17, 0.09, 0.12], [h * 0.06, 0.16, 0.17]],
  ];
  const stem = strand(main, 22);
  const sides = twigs.map(([a, b, c]) => strand([[...a, 0.022], [...b, 0.017], [...c, 0.01]], 10));
  // Thorns stand along the stem and the twigs, turned this way and that.
  const spots = [];
  const along = (path, t) => {
    const f = t * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(f));
    const k = f - i;
    return [0, 1, 2].map((d) => path[i][d] + (path[i + 1][d] - path[i][d]) * k);
  };
  let n = 0;
  const prick = (at, radius, length) => {
    const a = n * 2.39996;
    n++;
    // Every other one stands up, where it is seen against the road.
    const up = n % 2 ? 1.3 : Math.sin(a);
    const dir = [-0.45, Math.max(-0.2, up), Math.cos(a) * 0.9];
    const size = Math.hypot(...dir);
    const u = dir.map((v) => v / size);
    const base = at.map((v, d) => v + u[d] * radius * 0.5);
    const end = at.map((v, d) => v + u[d] * (radius + length));
    end[1] = Math.max(0.012, end[1]);
    spots.push([base, end]);
  };
  for (const t of [0.03, 0.12, 0.21, 0.3, 0.39, 0.48, 0.57, 0.66]) prick(along(main, t), 0.03, 0.14);
  for (const twig of twigs) for (const t of [0.38, 0.72, 1]) prick(along(twig, t), 0.014, 0.12);
  const thorns = spots.map(([a, b]) => pill(a, b, 0.0125, 0.0035));
  const prickles = near([[-h - 0.18, -0.02, -0.38], [h, 0.48, 0.38]], (x, y, z) => {
    let d = 1;
    for (const one of thorns) d = Math.min(d, one(x, y, z));
    return d;
  }, 0.1);
  const wood = ripple(join(0.015, stem, ...sides), (x, y, z) => 0.0035 * uneven(x * 30, y * 70, z * 70), 0.05);
  return {
    shape: join(0.004, wood, prickles),
    bounds: [[-h - 0.18, -0.02, -0.38], [h + 0.07, 0.48, 0.38]],
    cell: 0.0046,
    reach: 0.09,
    shade,
    strength: 0.7,
    paint: (x, y, z, nx, ny) => {
      if (x > h - 0.004) return tone(cut);
      if (prickles(x, y, z) < wood(x, y, z)) {
        const far = Math.min(...spots.map(([, e]) => Math.hypot(x - e[0], y - e[1], z - e[2])));
        return blend(tip, thorn, step(0.012, 0.045, far));
      }
      const base = blend(bark, light, step(0.1, 0.9, ny) * 0.8);
      // The smooth end: paler, where the bark has worn off.
      return blend(base, cut, 0.55 * step(h * 0.62, h * 0.8, x));
    },
  };
};

export default {
  branch: thornBranch(),
  // Standing crops and grass: a few blunt blades each, used many times in rows.
  wheat: tuft({ h: 0.34, spread: 0.11, r: 0.017, count: 9, color: '#CDA63E', light: '#F2D87A', dark: '#8A7430' }),
  grass: tuft({ h: 0.17, spread: 0.13, r: 0.018, count: 8, color: '#789A45', light: '#B9C864', dark: '#4F6E34' }),
  bush: shrub({ r: 0.26, tall: 0.8, color: '#6F8E47', light: '#AEBB62', dark: '#47603A', seed: 2 }),
  pebble: pebble({ r: 0.06, color: '#B8936A', light: '#E6CFA2' }),
  'tree-trunk': trunk({ color: '#6A4A36', light: '#8A664A' }),
  'tree-crown': crown({ dark: '#3E5E3C', color: '#66874A', light: '#A9BC60', clump: 0.07, leaf: 0.004 }), // round clumps: small leaves turn blocky under the brush
};
