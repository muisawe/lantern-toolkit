// Which way hair lies.
//
// A lock of hair is long one way and round the other. Wherever the modelled surface bends, its strands run the way
// it bends least; where it is even they run the way they would be combed (`comb`, a direction for each
// point). Both are weighed against each other and smoothed along the surface, once, when a character is loaded.
//
//   lie(geometry, (x, y, z, nx, ny, nz) => [dx, dy, dz], { trust: 0.35, rounds: 14 })
//
// trust: how much the comb counts beside the shape. The geometry gets two attributes in its rest
// pose: `flow`, and `flowBend`, how that way turns as it goes on.

import * as THREE from 'three';

// How people comb themselves: hair from the crown down, a beard down and a little outward, a moustache to
// both sides. A cast file with other wishes exports COMB = (part, info, variant) => (x, y, z) => direction.
export function usualComb(part, { headAt = [0, 0, 0], headScale = 1, crown = [-0.3, 0.95, -0.1] }) {
  const at = crown.map((v, i) => headAt[i] + v * headScale);
  if (/moustache/.test(part)) return (x) => [x < 0 ? -1 : 1, -0.25, 0];
  if (/beard/.test(part)) return (x) => [(x - headAt[0]) * 0.5, -1, 0];
  return (x, y, z) => [x - at[0], y - at[1] - 0.05, z - at[2]];
}

// A point of the rest pose in head units, the way a face is described.
export function headPlace({ headAt, headScale, headTurn }) {
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(headTurn ?? [0, 0, 0]), 'ZYX'));
  const back = turn.clone().invert();
  const v = new THREE.Vector3();
  return {
    to: (x, y, z) => v.set(x - headAt[0], y - headAt[1], z - headAt[2]).applyQuaternion(back).divideScalar(headScale).toArray(),
    from: (p) => v.set(...p).multiplyScalar(headScale).applyQuaternion(turn).add(new THREE.Vector3(...headAt)).toArray(),
  };
}

export function lie(geometry, comb, { trust = 0.35, rounds = 14 } = {}) {
  const p = geometry.attributes.position.array;
  const n = geometry.attributes.normal.array;
  const index = geometry.index.array;
  const N = p.length / 3;
  // xx yy zz xy xz yz of a direction without a sign, for every point.
  let D = new Float32Array(N * 6);
  const count = new Float32Array(N);
  const add = (i, x, y, z, w) => {
    const k = i * 6;
    D[k] += w * x * x; D[k + 1] += w * y * y; D[k + 2] += w * z * z;
    D[k + 3] += w * x * y; D[k + 4] += w * x * z; D[k + 5] += w * y * z;
  };
  const edges = [];
  for (let t = 0; t < index.length; t += 3)
    for (let c = 0; c < 3; c++) {
      const [i, j] = [index[t + c], index[t + ((c + 1) % 3)]];
      if (i < j) edges.push(i, j); // each edge has two triangles and is met once in this order
    }
  for (let e = 0; e < edges.length; e += 2) {
    const [i, j] = [edges[e], edges[e + 1]];
    const [a, b] = [i * 3, j * 3];
    let [x, y, z] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const long = Math.hypot(x, y, z) || 1e-9;
    x /= long; y /= long; z /= long;
    const bend = ((n[b] - n[a]) * x + (n[b + 1] - n[a + 1]) * y + (n[b + 2] - n[a + 2]) * z) / long;
    const w = Math.min(bend * bend, 2500);
    for (const k of [a, b]) {
      // Along the surface, across this edge.
      const [cx, cy, cz] = [n[k + 1] * z - n[k + 2] * y, n[k + 2] * x - n[k] * z, n[k] * y - n[k + 1] * x];
      add(k / 3, cx, cy, cz, w);
      count[k / 3]++;
    }
  }
  const way = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const k = i * 3;
    let [x, y, z] = comb(p[k], p[k + 1], p[k + 2], n[k], n[k + 1], n[k + 2]);
    const off = x * n[k] + y * n[k + 1] + z * n[k + 2];
    x -= off * n[k]; y -= off * n[k + 1]; z -= off * n[k + 2];
    const long = Math.hypot(x, y, z);
    const size = Math.hypot(...comb(p[k], p[k + 1], p[k + 2], n[k], n[k + 1], n[k + 2])) || 1;
    way.set([x, y, z], k);
    for (let c = 0; c < 6; c++) D[i * 6 + c] /= count[i] || 1;
    // A gentle bend, one over ten hundredths of a unit, counts as much as the comb.
    if (long > 1e-5) add(i, x / long, y / long, z / long, trust * 100 * (long / size));
  }
  const near = new Float32Array(N);
  for (const i of edges) near[i]++;
  for (let r = 0; r < rounds; r++) {
    const next = D.slice();
    for (let e = 0; e < edges.length; e += 2) {
      const [a, b] = [edges[e] * 6, edges[e + 1] * 6];
      for (let c = 0; c < 6; c++) {
        next[a + c] += D[b + c];
        next[b + c] += D[a + c];
      }
    }
    for (let i = 0; i < N; i++) for (let c = 0; c < 6; c++) next[i * 6 + c] /= near[i] + 1;
    D = next;
  }
  const flow = new Float32Array(N * 3);
  const [u, v, m] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const ask = (k, a, b) => a.x * b.x * D[k] + a.y * b.y * D[k + 1] + a.z * b.z * D[k + 2] + (a.x * b.y + a.y * b.x) * D[k + 3] + (a.x * b.z + a.z * b.x) * D[k + 4] + (a.y * b.z + a.z * b.y) * D[k + 5];
  for (let i = 0; i < N; i++) {
    m.fromArray(n, i * 3).normalize();
    u.set(Math.abs(m.y) < 0.9 ? 0 : 1, Math.abs(m.y) < 0.9 ? 1 : 0, 0).cross(m).normalize();
    v.crossVectors(m, u);
    const k = i * 6;
    const angle = 0.5 * Math.atan2(2 * ask(k, u, v), ask(k, u, u) - ask(k, v, v));
    u.multiplyScalar(Math.cos(angle)).addScaledVector(v, Math.sin(angle));
    if (u.x * way[i * 3] + u.y * way[i * 3 + 1] + u.z * way[i * 3 + 2] < 0) u.negate();
    u.toArray(flow, i * 3);
  }
  // How the way turns from one point to the next one along it.
  const bend = new Float32Array(N * 3);
  const sum = new Float32Array(N);
  for (let e = 0; e < edges.length; e += 2)
    for (const [i, j] of [[edges[e] * 3, edges[e + 1] * 3], [edges[e + 1] * 3, edges[e] * 3]]) {
      const far = (p[j] - p[i]) * flow[i] + (p[j + 1] - p[i + 1]) * flow[i + 1] + (p[j + 2] - p[i + 2]) * flow[i + 2];
      const same = flow[i] * flow[j] + flow[i + 1] * flow[j + 1] + flow[i + 2] * flow[j + 2] < 0 ? -1 : 1;
      for (let c = 0; c < 3; c++) bend[i + c] += far * (same * flow[j + c] - flow[i + c]);
      sum[i / 3] += far * far;
    }
  for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) bend[i * 3 + c] = Math.max(-30, Math.min(30, bend[i * 3 + c] / (sum[i] || 1)));
  let even = bend;
  for (let r = 0; r < 6; r++) {
    const next = even.slice();
    for (let e = 0; e < edges.length; e += 2) for (let c = 0; c < 3; c++) {
      next[edges[e] * 3 + c] += even[edges[e + 1] * 3 + c];
      next[edges[e + 1] * 3 + c] += even[edges[e] * 3 + c];
    }
    for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) next[i * 3 + c] /= near[i] + 1;
    even = next;
  }
  geometry.setAttribute('flow', new THREE.BufferAttribute(flow, 3));
  geometry.setAttribute('flowBend', new THREE.BufferAttribute(even, 3));
}
