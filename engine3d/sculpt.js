// Sculpting in code.
//
// A shape is a function (x, y, z) => distance to its surface, negative inside.
// Shapes are joined with soft blends, the way clay is pressed together, and
// then turned into a smooth mesh. The same functions also tell us where the
// surface is (to lay eyes and a mouth on a face) and how enclosed a point is
// (to darken creases), so one description drives everything.
//
// This file has no browser code: the build tool runs it in node, and the
// stage runs it in the page.

const { sqrt, abs, min, max, sin, cos, floor, ceil } = Math;

// ------------------------------------------------------------------ solids
export const ball = (cx, cy, cz, r) => (x, y, z) => {
  const dx = x - cx;
  const dy = y - cy;
  const dz = z - cz;
  return sqrt(dx * dx + dy * dy + dz * dz) - r;
};

// Ellipsoid. The distance is approximate but exact at the surface.
export const egg = (cx, cy, cz, rx, ry, rz) => {
  const ix = 1 / rx;
  const iy = 1 / ry;
  const iz = 1 / rz;
  const inner = -min(rx, ry, rz);
  return (x, y, z) => {
    const px = (x - cx) * ix;
    const py = (y - cy) * iy;
    const pz = (z - cz) * iz;
    const k0 = sqrt(px * px + py * py + pz * pz);
    if (k0 < 1e-5) return inner;
    const qx = px * ix;
    const qy = py * iy;
    const qz = pz * iz;
    return (k0 * (k0 - 1)) / sqrt(qx * qx + qy * qy + qz * qz);
  };
};

// Capsule from a to b whose radius changes from ra to rb.
export const pill = (a, b, ra, rb = ra) => {
  const [ax, ay, az] = a;
  const bx = b[0] - ax;
  const by = b[1] - ay;
  const bz = b[2] - az;
  const l2 = bx * bx + by * by + bz * bz;
  if (l2 < 1e-10) return ball(ax, ay, az, max(ra, rb));
  const rr = ra - rb;
  const a2 = l2 - rr * rr;
  if (a2 <= 0) return ra > rb ? ball(ax, ay, az, ra) : ball(b[0], b[1], b[2], rb);
  const il2 = 1 / l2;
  const srr = rr === 0 ? 0 : rr > 0 ? rr * rr : -rr * rr;
  return (x, y, z) => {
    const px = x - ax;
    const py = y - ay;
    const pz = z - az;
    const t = px * bx + py * by + pz * bz;
    const u = t - l2;
    const vx = px * l2 - bx * t;
    const vy = py * l2 - by * t;
    const vz = pz * l2 - bz * t;
    const x2 = vx * vx + vy * vy + vz * vz;
    const y2 = t * t * l2;
    const z2 = u * u * l2;
    const k = srr * x2;
    if ((u > 0 ? 1 : -1) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - rb;
    if ((t > 0 ? 1 : -1) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - ra;
    return (sqrt(x2 * a2 * il2) + t * rr) * il2 - ra;
  };
};

// Box with rounded edges. half = half sizes, r = edge radius (included).
export const slab = (cx, cy, cz, hx, hy, hz, r = 0.02) => (x, y, z) => {
  const qx = abs(x - cx) - hx + r;
  const qy = abs(y - cy) - hy + r;
  const qz = abs(z - cz) - hz + r;
  const ox = max(qx, 0);
  const oy = max(qy, 0);
  const oz = max(qz, 0);
  return sqrt(ox * ox + oy * oy + oz * oz) + min(max(qx, qy, qz), 0) - r;
};

// Ring lying in the plane whose normal is the given axis.
export const ring = (cx, cy, cz, R, r, axis = 'y') => (x, y, z) => {
  const px = x - cx;
  const py = y - cy;
  const pz = z - cz;
  const [u, v, w] = axis === 'y' ? [px, pz, py] : axis === 'z' ? [px, py, pz] : [py, pz, px];
  const q = sqrt(u * u + v * v) - R;
  return sqrt(q * q + w * w) - r;
};

// Everything on the far side of a plane from its normal is inside.
export const under = (nx, ny, nz, d) => {
  const l = 1 / sqrt(nx * nx + ny * ny + nz * nz);
  return (x, y, z) => (x * nx + y * ny + z * nz) * l - d;
};

// Smooth curve through points, as evenly spaced samples.
export function curve(points, count = 16) {
  const n = points.length;
  const out = [];
  const dims = points[0].length;
  for (let i = 0; i < count; i++) {
    const f = (i / (count - 1)) * (n - 1);
    const k = min(n - 2, floor(f));
    const t = f - k;
    const p0 = points[max(0, k - 1)];
    const p1 = points[k];
    const p2 = points[k + 1];
    const p3 = points[min(n - 1, k + 2)];
    const q = [];
    for (let d = 0; d < dims; d++) {
      const a = p0[d];
      const b = p1[d];
      const c = p2[d];
      const e = p3[d];
      q.push(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t * t * t));
    }
    out.push(q);
  }
  return out;
}

// Bent, tapering strand through [x, y, z, radius] points: a lock of hair, a tail.
export function strand(points, count = 26) {
  const path = curve(points, count);
  const parts = [];
  for (let i = 0; i < path.length - 1; i++) {
    parts.push(pill(path[i], path[i + 1], max(0.001, path[i][3]), max(0.001, path[i + 1][3])));
  }
  return near(boxOf(path, 0), (x, y, z) => {
    let d = 1e9;
    for (let i = 0; i < parts.length; i++) d = min(d, parts[i](x, y, z));
    return d;
  });
}

function boxOf(path) {
  const lo = [1e9, 1e9, 1e9];
  const hi = [-1e9, -1e9, -1e9];
  for (const p of path) {
    for (let d = 0; d < 3; d++) {
      lo[d] = min(lo[d], p[d] - p[3]);
      hi[d] = max(hi[d], p[d] + p[3]);
    }
  }
  return [lo, hi];
}

// Upright vessel with an oval cross-section that changes with height: torsos,
// skirts, robes, cuffs. stops: [[y, rx, rz, cx = 0, cz = 0], ...] from bottom to top.
// Ends are flat with edges rounded by `round`.
export function vessel(stops, { round = 0.03 } = {}) {
  const N = 96;
  const y0 = stops[0][0];
  const y1 = stops[stops.length - 1][0];
  const table = new Float64Array((N + 1) * 5);
  const at = (y) => {
    let k = 0;
    while (k < stops.length - 2 && y > stops[k + 1][0]) k++;
    const p0 = stops[max(0, k - 1)];
    const p1 = stops[k];
    const p2 = stops[k + 1];
    const p3 = stops[min(stops.length - 1, k + 2)];
    const h = p2[0] - p1[0];
    const t = min(1, max(0, (y - p1[0]) / h));
    const out = [];
    for (let d = 1; d < 5; d++) {
      const v1 = p1[d] ?? 0;
      const v2 = p2[d] ?? 0;
      // Tangents limited so the profile never overshoots a stop.
      const s = (v2 - v1) / h;
      const sa = p1 === p0 ? s : (v1 - (p0[d] ?? 0)) / (p1[0] - p0[0]);
      const sb = p3 === p2 ? s : ((p3[d] ?? 0) - v2) / (p3[0] - p2[0]);
      const m1 = p1 === p0 ? s : sa * s <= 0 ? 0 : (2 * sa * s) / (sa + s);
      const m2 = p3 === p2 ? s : sb * s <= 0 ? 0 : (2 * sb * s) / (sb + s);
      const t2 = t * t;
      const t3 = t2 * t;
      out.push((2 * t3 - 3 * t2 + 1) * v1 + (t3 - 2 * t2 + t) * h * m1 + (-2 * t3 + 3 * t2) * v2 + (t3 - t2) * h * m2);
    }
    return out;
  };
  const step = (y1 - y0) / N;
  for (let i = 0; i <= N; i++) {
    const v = at(y0 + i * step);
    for (let d = 0; d < 4; d++) table[i * 5 + d] = v[d];
  }
  for (let i = 0; i <= N; i++) {
    const a = max(0, i - 1);
    const b = min(N, i + 1);
    const slope = (table[b * 5] - table[a * 5]) / ((b - a) * step);
    table[i * 5 + 4] = 1 / sqrt(1 + slope * slope);
  }
  return (x, y, z) => {
    const f = min(N - 1e-6, max(0, (y - y0) / step));
    const i = floor(f);
    const t = f - i;
    const o = i * 5;
    const rx = table[o] + (table[o + 5] - table[o]) * t - round;
    const rz = table[o + 1] + (table[o + 6] - table[o + 1]) * t - round;
    const cx = table[o + 2] + (table[o + 7] - table[o + 2]) * t;
    const cz = table[o + 3] + (table[o + 8] - table[o + 3]) * t;
    const lean = table[o + 4] + (table[o + 9] - table[o + 4]) * t;
    const px = (x - cx) / rx;
    const pz = (z - cz) / rz;
    const k0 = sqrt(px * px + pz * pz);
    let side;
    if (k0 < 1e-5) side = -min(rx, rz);
    else {
      const qx = px / rx;
      const qz = pz / rz;
      side = (k0 * (k0 - 1)) / sqrt(qx * qx + qz * qz);
    }
    side *= lean;
    const cap = max(y0 + round - y, y - y1 + round);
    const sx = max(side, 0);
    const sy = max(cap, 0);
    return sqrt(sx * sx + sy * sy) + min(max(side, cap), 0) - round;
  };
}

// ------------------------------------------------------------------ joining
export const softMin = (a, b, k) => {
  const h = k - abs(a - b);
  return h > 0 ? min(a, b) - (h * h) / (4 * k) : min(a, b);
};
export const softMax = (a, b, k) => -softMin(-a, -b, k);

// Press shapes together. k is the width of the blend; 0 gives a hard join.
export const join = (k, ...shapes) => {
  const list = shapes.flat().filter(Boolean);
  if (list.length === 1) return list[0];
  if (!k)
    return (x, y, z) => {
      let d = list[0](x, y, z);
      for (let i = 1; i < list.length; i++) d = min(d, list[i](x, y, z));
      return d;
    };
  return (x, y, z) => {
    let d = list[0](x, y, z);
    for (let i = 1; i < list.length; i++) d = softMin(d, list[i](x, y, z), k);
    return d;
  };
};

// Scoop shapes out of the first one.
export const carve = (k, base, ...tools) => {
  const list = tools.flat().filter(Boolean);
  return (x, y, z) => {
    let d = base(x, y, z);
    for (let i = 0; i < list.length; i++) d = k ? softMax(d, -list[i](x, y, z), k) : max(d, -list[i](x, y, z));
    return d;
  };
};

// Keep only where all shapes overlap.
export const overlap = (k, ...shapes) => (x, y, z) => {
  let d = shapes[0](x, y, z);
  for (let i = 1; i < shapes.length; i++) d = k ? softMax(d, shapes[i](x, y, z), k) : max(d, shapes[i](x, y, z));
  return d;
};

// ------------------------------------------------------------------ changing
export const mirror = (shape) => (x, y, z) => shape(abs(x), y, z);
export const flip = (shape) => (x, y, z) => shape(-x, y, z);
export const swell = (shape, r) => (x, y, z) => shape(x, y, z) - r;
export const shell = (shape, t) => (x, y, z) => abs(shape(x, y, z)) - t;
// Push the surface out by amount(x, y, z): folds, ribs, waves. Keep it small.
export const ripple = (shape, amount, limit = 0.08) => (x, y, z) => {
  const d = shape(x, y, z);
  return d > limit || d < -limit * 2 ? d : d - amount(x, y, z);
};

// Move, turn (radians, x then y then z) and scale a shape.
export function placed(shape, { move = [0, 0, 0], turn = [0, 0, 0], scale = 1 } = {}) {
  const [a, b, c] = turn;
  const ca = cos(a);
  const sa = sin(a);
  const cb = cos(b);
  const sb = sin(b);
  const cc = cos(c);
  const sc = sin(c);
  // Rows of the inverse of Rz * Ry * Rx.
  const m = [
    cb * cc, cb * sc, -sb,
    sa * sb * cc - ca * sc, sa * sb * sc + ca * cc, sa * cb,
    ca * sb * cc + sa * sc, ca * sb * sc - sa * cc, ca * cb,
  ];
  const [mx, my, mz] = move;
  const s = 1 / scale;
  return (x, y, z) => {
    const px = (x - mx) * s;
    const py = (y - my) * s;
    const pz = (z - mz) * s;
    return shape(m[0] * px + m[1] * py + m[2] * pz, m[3] * px + m[4] * py + m[5] * pz, m[6] * px + m[7] * py + m[8] * pz) * scale;
  };
}

// Stretch a shape around a centre, by a different amount in each direction.
export const stretch = (shape, [sx, sy, sz], [cx, cy, cz] = [0, 0, 0]) => {
  const k = min(sx, sy, sz);
  return (x, y, z) => shape(cx + (x - cx) / sx, cy + (y - cy) / sy, cz + (z - cz) / sz) * k;
};

// Skip the detailed shape when the point is clearly far from its box.
export const near = ([lo, hi], shape, margin = 0.12) => (x, y, z) => {
  const dx = max(lo[0] - x, 0, x - hi[0]);
  const dy = max(lo[1] - y, 0, y - hi[1]);
  const dz = max(lo[2] - z, 0, z - hi[2]);
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > margin * margin) return sqrt(d2);
  return shape(x, y, z);
};

// ------------------------------------------------------------------ measuring
const E = 0.0012;

// Direction in which the distance grows: the surface normal.
export function slope(shape, x, y, z, out, e = E) {
  const a = shape(x + e, y - e, z - e);
  const b = shape(x - e, y - e, z + e);
  const c = shape(x - e, y + e, z - e);
  const d = shape(x + e, y + e, z + e);
  const nx = a - b - c + d;
  const ny = -a - b + c + d;
  const nz = -a + b - c + d;
  const l = sqrt(nx * nx + ny * ny + nz * nz) || 1;
  out[0] = nx / l;
  out[1] = ny / l;
  out[2] = nz / l;
  return out;
}

// March from a point along a direction until the surface is reached.
// Returns [x, y, z] or null.
export function cast(shape, from, dir, reach = 4) {
  let t = 0;
  for (let i = 0; i < 160 && t < reach; i++) {
    const x = from[0] + dir[0] * t;
    const y = from[1] + dir[1] * t;
    const z = from[2] + dir[2] * t;
    const d = shape(x, y, z);
    if (d < 0.0004) return [x, y, z];
    t += max(0.0006, d * 0.8);
  }
  return null;
}

// How open a surface point is, 0 (deep in a crease) to 1 (fully exposed):
// wide cones are followed outward and narrowed by whatever they meet.
const CONES = (() => {
  const out = [[0, 1, 0, 0.25]];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    out.push([cos(a) * 0.82, 0.57, sin(a) * 0.82, 0.125]);
  }
  return out;
})();

export function openness(shape, x, y, z, nx, ny, nz, reach = 0.45) {
  // Any two directions across the normal.
  let tx = abs(ny) < 0.9 ? -nz : 0;
  let ty = abs(ny) < 0.9 ? 0 : nz;
  let tz = abs(ny) < 0.9 ? nx : -ny;
  const l = sqrt(tx * tx + ty * ty + tz * tz) || 1;
  tx /= l;
  ty /= l;
  tz /= l;
  const bx = ny * tz - nz * ty;
  const by = nz * tx - nx * tz;
  const bz = nx * ty - ny * tx;
  let sum = 0;
  let weight = 0;
  for (const [a, b, c, w] of CONES) {
    const dx = tx * a + nx * b + bx * c;
    const dy = ty * a + ny * b + by * c;
    const dz = tz * a + nz * b + bz * c;
    let open = 1;
    let t = 0.02;
    while (t < reach) {
      const d = shape(x + nx * 0.006 + dx * t, y + ny * 0.006 + dy * t, z + nz * 0.006 + dz * t);
      const width = t * 0.58;
      const fade = 1 - t / reach;
      open = min(open, 1 - (1 - max(0, min(1, d / width))) * fade);
      t *= 1.6;
    }
    sum += open * w;
    weight += w;
  }
  return sum / weight;
}

// ------------------------------------------------------------------ meshing
// Turn a shape into triangles: one vertex per grid cell that the surface
// crosses, moved onto the exact surface. bounds: [[x, y, z], [x, y, z]].
export function mesh(shape, bounds, cell, { relax = 2 } = {}) {
  const [lo, hi] = bounds;
  const nx = ceil((hi[0] - lo[0]) / cell) + 1;
  const ny = ceil((hi[1] - lo[1]) / cell) + 1;
  const nz = ceil((hi[2] - lo[2]) / cell) + 1;
  const total = nx * ny * nz;
  if (total > 2.4e7) throw new Error(`Grid too large: ${nx} x ${ny} x ${nz}`);
  const field = new Float32Array(total).fill(NaN);
  const sx = 1;
  const sy = nx;
  const sz = nx * ny;

  // Sample only the blocks the surface can reach.
  const B = 6;
  const half = (B * cell * sqrt(3)) / 2;
  for (let bz = 0; bz < nz - 1; bz += B)
    for (let by = 0; by < ny - 1; by += B)
      for (let bx = 0; bx < nx - 1; bx += B) {
        const d = shape(lo[0] + (bx + B / 2) * cell, lo[1] + (by + B / 2) * cell, lo[2] + (bz + B / 2) * cell);
        if (abs(d) > half * 1.45 + cell) continue;
        const ex = min(nx - 1, bx + B);
        const ey = min(ny - 1, by + B);
        const ez = min(nz - 1, bz + B);
        for (let k = bz; k <= ez; k++)
          for (let j = by; j <= ey; j++)
            for (let i = bx; i <= ex; i++) {
              const o = i + j * sy + k * sz;
              if (field[o] !== field[o]) field[o] = shape(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
            }
      }

  // The box must hold the whole shape, or the mesh would have a hole there.
  const cutBy = (o, side) => {
    if (field[o] < 0) throw new Error(`The box is too tight: the shape passes through its ${side} side`);
  };
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++) {
      cutBy(j * sy + k * sz, '-x');
      cutBy(nx - 1 + j * sy + k * sz, '+x');
    }
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      cutBy(i + k * sz, '-y');
      cutBy(i + (ny - 1) * sy + k * sz, '+y');
    }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      cutBy(i + j * sy, '-z');
      cutBy(i + j * sy + (nz - 1) * sz, '+z');
    }

  const id = new Int32Array(total).fill(-1);
  const pos = [];
  const corner = [0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz];
  const edges = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  const v = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const o = i + j * sy + k * sz;
        let inside = 0;
        let known = true;
        for (let c = 0; c < 8; c++) {
          v[c] = field[o + corner[c]];
          if (v[c] !== v[c]) {
            known = false;
            break;
          }
          if (v[c] < 0) inside++;
        }
        if (!known || inside === 0 || inside === 8) continue;
        let px = 0;
        let py = 0;
        let pz = 0;
        let n = 0;
        for (const [a, b] of edges) {
          if (v[a] < 0 === v[b] < 0) continue;
          const t = v[a] / (v[a] - v[b]);
          px += (a & 1) + ((b & 1) - (a & 1)) * t;
          py += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          pz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          n++;
        }
        id[o] = pos.length / 3;
        pos.push(lo[0] + (i + px / n) * cell, lo[1] + (j + py / n) * cell, lo[2] + (k + pz / n) * cell);
      }

  const index = [];
  const quad = (a, b, c, d, turned) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    // Split along the shorter diagonal for rounder triangles.
    const dist = (p, q) => (pos[p * 3] - pos[q * 3]) ** 2 + (pos[p * 3 + 1] - pos[q * 3 + 1]) ** 2 + (pos[p * 3 + 2] - pos[q * 3 + 2]) ** 2;
    const tris = dist(a, c) <= dist(b, d) ? [a, b, c, a, c, d] : [a, b, d, b, c, d];
    if (turned) for (let t = 0; t < 6; t += 3) index.push(tris[t], tris[t + 2], tris[t + 1]);
    else index.push(...tris);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const o = i + j * sy + k * sz;
        const here = field[o];
        if (here !== here) continue;
        const inX = field[o + sx];
        const inY = field[o + sy];
        const inZ = field[o + sz];
        if (inX === inX && here < 0 !== inX < 0) quad(id[o - sy - sz], id[o - sz], id[o], id[o - sy], here >= 0);
        if (inY === inY && here < 0 !== inY < 0) quad(id[o - sx - sz], id[o - sx], id[o], id[o - sz], here >= 0);
        if (inZ === inZ && here < 0 !== inZ < 0) quad(id[o - sx - sy], id[o - sy], id[o], id[o - sx], here >= 0);
      }

  const count = pos.length / 3;
  const position = new Float32Array(pos);
  const normal = new Float32Array(count * 3);
  const g = [0, 0, 0];
  const settle = (steps) => {
    for (let i = 0; i < count; i++) {
      let x = position[i * 3];
      let y = position[i * 3 + 1];
      let z = position[i * 3 + 2];
      for (let s = 0; s < steps; s++) {
        const d = shape(x, y, z);
        slope(shape, x, y, z, g);
        const move = max(-cell * 0.6, min(cell * 0.6, d));
        x -= g[0] * move;
        y -= g[1] * move;
        z -= g[2] * move;
      }
      position[i * 3] = x;
      position[i * 3 + 1] = y;
      position[i * 3 + 2] = z;
    }
  };
  settle(2);

  // Even out the triangles by sliding vertices along the surface.
  if (relax) {
    const links = new Float64Array(count * 3);
    const number = new Uint16Array(count);
    for (let r = 0; r < relax; r++) {
      links.fill(0);
      number.fill(0);
      for (let t = 0; t < index.length; t += 3) {
        for (let e = 0; e < 3; e++) {
          const a = index[t + e];
          const b = index[t + ((e + 1) % 3)];
          for (let d = 0; d < 3; d++) {
            links[a * 3 + d] += position[b * 3 + d];
            links[b * 3 + d] += position[a * 3 + d];
          }
          number[a]++;
          number[b]++;
        }
      }
      for (let i = 0; i < count; i++) {
        if (!number[i]) continue;
        const x = position[i * 3];
        const y = position[i * 3 + 1];
        const z = position[i * 3 + 2];
        slope(shape, x, y, z, g);
        let mx = links[i * 3] / number[i] - x;
        let my = links[i * 3 + 1] / number[i] - y;
        let mz = links[i * 3 + 2] / number[i] - z;
        const along = mx * g[0] + my * g[1] + mz * g[2];
        mx -= g[0] * along;
        my -= g[1] * along;
        mz -= g[2] * along;
        position[i * 3] = x + mx * 0.6;
        position[i * 3 + 1] = y + my * 0.6;
        position[i * 3 + 2] = z + mz * 0.6;
      }
      settle(1);
    }
  }
  settle(1);
  for (let i = 0; i < count; i++) {
    slope(shape, position[i * 3], position[i * 3 + 1], position[i * 3 + 2], g, cell * 0.35);
    normal[i * 3] = g[0];
    normal[i * 3 + 1] = g[1];
    normal[i * 3 + 2] = g[2];
  }
  return { position, normal, index: new Uint32Array(index) };
}
