// A drawn face that lives on a sculpted head.
//
// Eyes and mouth are drawings on thin patches laid exactly on the surface, so
// they can take any shape an animator would draw while the head keeps its form.
// Brows are soft strips that follow the forehead. The same sculpt function that
// built the head tells us where its surface is.
//
// Everything is set by numbers, so an expression can be tweened:
//   open   0 closed … 1 open … 1.2 wide       squint  0 … 1 cheeks push the lower lid
//   look   [x, y] from -1 to 1                 arc     curve of a closed eye: 1 happy, -1 asleep
//   brow   { raise, tilt, arch }               tilt > 0 worried, tilt < 0 stern
//   mouth  a shape name, smile and jaw move the cheeks and chin. 'AI 0.8': the same shape less far open

import { THREE } from './kit.js';
import { manner } from './manner.js';
import { cast, slope } from './sculpt.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ------------------------------------------------------------------ surface patches
// A frame on the surface at (x, y): origin, outward normal, and two directions
// along the surface.
function frameAt(shape, x, y, lean = 0.45) {
  const hit = cast(shape, [x, y, 2.4], [0, 0, -1], 4) || [x, y, 0.9];
  const n = new THREE.Vector3(...slope(shape, hit[0], hit[1], hit[2], [0, 0, 0], 0.03));
  n.lerp(new THREE.Vector3(0, 0, 1), lean).normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(n).normalize();
  const up = n.clone().cross(right).normalize();
  return { origin: new THREE.Vector3(...hit), n, right, up };
}

class Patch {
  constructor(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    const count = (cols + 1) * (rows + 1);
    const uv = new Float32Array(count * 2);
    const index = [];
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const o = i + j * (cols + 1);
        uv[o * 2] = i / cols;
        uv[o * 2 + 1] = j / rows;
        if (i < cols && j < rows) index.push(o, o + 1, o + cols + 2, o, o + cols + 2, o + cols + 1);
      }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geometry.setIndex(index);
  }

  // Lay the patch on a shape. lift(u, v) raises it off the surface; u, v in -1…1.
  lay(shape, x, y, halfWidth, halfHeight, lift, { lean, tilt = 0 } = {}) {
    const f = frameAt(shape, x, y, lean);
    const dir = [-f.n.x, -f.n.y, -f.n.z];
    const position = this.geometry.attributes.position;
    const normal = this.geometry.attributes.normal;
    const p = new THREE.Vector3();
    const g = [0, 0, 0];
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    for (let j = 0; j <= this.rows; j++)
      for (let i = 0; i <= this.cols; i++) {
        const o = i + j * (this.cols + 1);
        const u = (i / this.cols) * 2 - 1;
        const v = (j / this.rows) * 2 - 1;
        const a = (u * ct - v * st) * halfWidth;
        const b = (u * st + v * ct) * halfHeight;
        p.copy(f.origin).addScaledVector(f.right, a).addScaledVector(f.up, b).addScaledVector(f.n, 0.7);
        const hit = cast(shape, [p.x, p.y, p.z], dir, 1.6);
        if (hit) p.set(hit[0], hit[1], hit[2]);
        else p.addScaledVector(f.n, -0.7);
        slope(shape, p.x, p.y, p.z, g, 0.012);
        const l = lift(u, v);
        p.x += g[0] * l;
        p.y += g[1] * l;
        p.z += g[2] * l;
        position.setXYZ(o, p.x, p.y, p.z);
      }
    position.needsUpdate = true;
    // Normals from the lifted surface, so a bulging eye catches the light.
    const at = (i, j, out) => out.fromBufferAttribute(position, clamp(i, 0, this.cols) + clamp(j, 0, this.rows) * (this.cols + 1));
    const l = new THREE.Vector3();
    const r = new THREE.Vector3();
    const d = new THREE.Vector3();
    const t = new THREE.Vector3();
    for (let j = 0; j <= this.rows; j++)
      for (let i = 0; i <= this.cols; i++) {
        at(i - 1, j, l);
        at(i + 1, j, r);
        at(i, j - 1, d);
        at(i, j + 1, t);
        r.sub(l).cross(t.sub(d)).normalize();
        normal.setXYZ(i + j * (this.cols + 1), r.x, r.y, r.z);
      }
    normal.needsUpdate = true;
    return this;
  }
}

function drawing(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { canvas, ctx: canvas.getContext('2d'), texture };
}

// ------------------------------------------------------------------ eyes
const EYE_PX = 512;
const SPAN = 0.74; // share of the patch taken by the eye itself; the rest is room for lashes

// side: 1 for the character's left eye (viewer's right), -1 for the right one.
function drawEye(ctx, glow, style, s, side) {
  const S = EYE_PX;
  const half = S / 2;
  const R = half * SPAN;
  for (const c of [ctx, glow]) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, S, S);
  }
  // Drawing space: x right, y up, the eye fills -1…1. "out" is toward the ear.
  const X = (x) => half + x * R;
  const Y = (y) => half - y * R;
  const out = side;

  const N = 44;
  const roundness = style.squareness ?? 2.25; // 2 = ellipse, higher = squarer
  const rim = (x) => Math.max(0, 1 - Math.abs(x) ** roundness) ** (1 / roundness);
  const o = clamp(s.open, 0, 1.25);
  const rest = style.restLid ?? 0.86; // a relaxed upper lid covers a sliver of the eye
  const topAt = Math.min(1.04, o * rest + Math.max(0, o - 1) * 0.6);
  const tilt = (s.lid ?? 0) * 0.32; // > 0 lowers the outer corner (sad), < 0 the inner one (stern)
  const shut = (x) => -0.2 + (s.arc ?? -0.6) * 0.34 * (1 - x * x) * (1 - o) - 0.06 * (1 - o);
  const upper = (x) => {
    const full = rim(x) * topAt + (topAt < 1 ? 0 : (topAt - 1) * 0.4);
    const cut = lerp(shut(x), 1.05, clamp(o * rest, 0, 1)) - tilt * (x * out) - Math.abs(tilt) * 0.35;
    return Math.min(full, o < 0.999 ? Math.max(shut(x), Math.min(full, cut)) : cut);
  };
  const push = clamp(s.squint ?? 0, 0, 1);
  const lower = (x) => {
    const raised = -rim(x) * (1 - 0.82 * push) - 0.04 * push + 0.1 * push * (1 - x * x);
    return Math.min(upper(x), lerp(shut(x), raised, clamp(o * 1.6, 0, 1)));
  };
  const xs = Array.from({ length: N + 1 }, (_, i) => -1 + (2 * i) / N);
  const outline = (c) => {
    c.beginPath();
    xs.forEach((x, i) => (i ? c.lineTo(X(x), Y(upper(x))) : c.moveTo(X(x), Y(upper(x)))));
    for (let i = N; i >= 0; i--) c.lineTo(X(xs[i]), Y(lower(xs[i])));
    c.closePath();
  };

  const visible = o > 0.06;
  if (visible) {
    ctx.save();
    outline(ctx);
    ctx.clip();
    // White of the eye, shaded under the lid.
    const white = ctx.createLinearGradient(0, Y(1), 0, Y(-1));
    white.addColorStop(0, style.whiteShade ?? '#CDBFB4');
    white.addColorStop(0.34, style.white ?? '#FFFCF6');
    white.addColorStop(1, style.white ?? '#FFFCF6');
    ctx.fillStyle = white;
    ctx.fillRect(0, 0, S, S);

    // Iris and pupil.
    const lx = clamp(s.look?.[0] ?? 0, -1, 1);
    const ly = clamp(s.look?.[1] ?? 0, -1, 1);
    const ir = (style.irisSize ?? 0.66) * (s.iris ?? 1);
    const aspect = style.aspect ?? 1; // width / height of the eye on the head: keeps the iris round
    const ix = lx * (1 - ir * 0.72) * 0.9 - out * (style.cross ?? 0.05);
    const iy = ly * 0.36 - 0.02;
    const cx = X(ix);
    const cy = Y(iy);
    const rx = ir * R;
    const ry = ir * R * aspect;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const iris = ctx.createLinearGradient(0, -rx, 0, rx);
    iris.addColorStop(0, style.irisDark);
    iris.addColorStop(0.55, style.iris);
    iris.addColorStop(1, style.irisLight);
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    // Light gathered in the lower half, as light does inside an eye.
    const pool = ctx.createRadialGradient(0, rx * 0.62, rx * 0.05, 0, rx * 0.5, rx * 0.8);
    pool.addColorStop(0, style.irisLight);
    pool.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = pool;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = rx * 0.13;
    ctx.strokeStyle = style.irisRim ?? style.irisDark;
    ctx.beginPath();
    ctx.arc(0, 0, rx * 0.94, 0, Math.PI * 2);
    ctx.stroke();
    const pr = rx * (style.pupilSize ?? 0.52) * (s.pupil ?? 1);
    ctx.fillStyle = style.pupil ?? '#160C08';
    ctx.beginPath();
    ctx.ellipse(0, 0, pr * (style.pupilWidth ?? 1), pr, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Shadow the lid drops on the eyeball.
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.lineWidth = R * 0.34;
    ctx.strokeStyle = 'rgba(110,70,60,0.26)';
    ctx.filter = `blur(${R * 0.07}px)`;
    ctx.beginPath();
    xs.forEach((x, i) => (i ? ctx.lineTo(X(x), Y(upper(x))) : ctx.moveTo(X(x), Y(upper(x)))));
    ctx.stroke();
    ctx.restore();

    // Catch-lights: the window above, and a small one below on the other side.
    const lit = (c) => {
      c.save();
      outline(c);
      c.clip();
      c.fillStyle = '#FFFFFF';
      c.beginPath();
      c.ellipse(cx - rx * 0.32, cy - ry * 0.4, rx * 0.27, ry * 0.32, -0.35, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 0.72;
      c.beginPath();
      c.ellipse(cx + rx * 0.36, cy + ry * 0.36, rx * 0.12, ry * 0.12, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    };
    if (s.shine !== 0) {
      lit(ctx);
      lit(glow);
    }
    ctx.restore();
  }

  // Lash line: thickest above the middle, drawn along the lid.
  const line = style.line ?? '#33201A';
  const thick = (style.lineWidth ?? 0.105) * R * (visible ? 1 : 1.12);
  const lid = visible ? upper : shut;
  const reach = visible ? 1 : 0.94;
  ctx.fillStyle = line;
  ctx.beginPath();
  const ends = xs.map((x) => x * reach);
  ends.forEach((x, i) => {
    const w = thick * (0.32 + 0.68 * Math.sqrt(Math.max(0, 1 - (x / reach) ** 2)));
    const y = Y(lid(x)) - w * 0.62;
    if (i) ctx.lineTo(X(x), y);
    else ctx.moveTo(X(x), y);
  });
  for (let i = N; i >= 0; i--) {
    const x = ends[i];
    const w = thick * (0.32 + 0.68 * Math.sqrt(Math.max(0, 1 - (x / reach) ** 2)));
    ctx.lineTo(X(x), Y(lid(x)) + w * 0.38);
  }
  ctx.closePath();
  ctx.fill();
  if (visible && style.lowerLine !== 0) {
    ctx.strokeStyle = style.lowerColor ?? 'rgba(120,66,48,0.55)';
    ctx.lineWidth = R * 0.028;
    ctx.beginPath();
    xs.slice(4, N - 3).forEach((x, i) => (i ? ctx.lineTo(X(x), Y(lower(x))) : ctx.moveTo(X(x), Y(lower(x)))));
    ctx.stroke();
  }
  // Eyelashes at the outer corner.
  for (const [at, len, bend] of style.lashes ?? []) {
    const x = at * out * reach;
    const y = lid(x);
    ctx.strokeStyle = line;
    ctx.lineCap = 'round';
    ctx.lineWidth = thick * 0.62;
    ctx.beginPath();
    ctx.moveTo(X(x), Y(y) - thick * 0.2);
    ctx.quadraticCurveTo(X(x + out * len * 0.6), Y(y + (visible ? 0.02 : -0.06)), X(x + out * len), Y(y + bend * (visible ? 1 : -0.5)));
    ctx.stroke();
  }
}

// ------------------------------------------------------------------ mouths
// Drawn in a space where the resting mouth runs from x = -1 to 1, y up.
const M = { w: 512, h: 512 };
const LIP = 0.06;
const LINE = '#7A3A2C';
const INSIDE = '#6B1F26';
const TONGUE = '#DB6E6C';
const TEETH = '#FFFAF1';

// wide: how far a speaking mouth opens, 1 as it is drawn. The upper lip stays, the lower one moves.
function mouthPen(ctx, style, wide = 1) {
  const unit = M.w / 4.2;
  const X = (x) => M.w / 2 + x * unit;
  const Y = (y) => M.h * 0.42 - (y > LIP ? y : LIP + (y - LIP) * wide) * unit;
  const path = (points, close) => {
    ctx.beginPath();
    ctx.moveTo(X(points[0][0]), Y(points[0][1]));
    for (let i = 1; i < points.length; i++) {
      const p = points[i];
      if (p.length === 2) ctx.lineTo(X(p[0]), Y(p[1]));
      else if (p.length === 4) ctx.quadraticCurveTo(X(p[0]), Y(p[1]), X(p[2]), Y(p[3]));
      else ctx.bezierCurveTo(X(p[0]), Y(p[1]), X(p[2]), Y(p[3]), X(p[4]), Y(p[5]));
    }
    if (close) ctx.closePath();
  };
  const width = (style.line ?? 0.15) * unit;
  return {
    line(points, k = 1) {
      path(points);
      ctx.strokeStyle = style.color ?? LINE;
      ctx.lineWidth = width * k;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    },
    // An open mouth: outline points, then teeth and tongue clipped inside it.
    // tip: only the tip of the tongue, up behind the teeth, with the dark of the mouth on both sides.
    open(points, { teeth = 0.3, tongue = -0.7, tip = 1, bottom = 0, gap = style.gap } = {}) {
      ctx.save();
      path(points, true);
      ctx.fillStyle = INSIDE;
      ctx.fill();
      ctx.clip();
      const deep = ctx.createLinearGradient(0, Y(0.3), 0, Y(-1.4));
      deep.addColorStop(0, 'rgba(40,6,12,0.55)');
      deep.addColorStop(1, 'rgba(40,6,12,0)');
      ctx.fillStyle = deep;
      ctx.fillRect(0, 0, M.w, M.h);
      if (tongue !== null) {
        ctx.fillStyle = TONGUE;
        ctx.beginPath();
        ctx.ellipse(X(0), Y(tongue - 0.42), unit * 0.74 * tip, unit * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(160,50,58,0.35)';
        ctx.beginPath();
        ctx.ellipse(X(0), Y(tongue - 0.1), unit * 0.05, unit * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (teeth) {
        ctx.fillStyle = TEETH;
        ctx.beginPath();
        ctx.moveTo(X(-2), Y(0.8));
        ctx.lineTo(X(2), Y(0.8));
        ctx.lineTo(X(2), Y(-teeth + 0.16));
        ctx.quadraticCurveTo(X(0), Y(-teeth - 0.12), X(-2), Y(-teeth + 0.16));
        ctx.closePath();
        ctx.fill();
        // A milk tooth that has fallen out: a gap one tooth wide between its neighbours.
        if (gap) {
          ctx.save();
          ctx.clip();
          ctx.fillStyle = INSIDE;
          ctx.fillRect(X(gap[0]), Y(0.8), gap[1] * unit, unit * 1.6);
          ctx.fillStyle = 'rgba(190,96,92,0.9)'; // gum
          ctx.fillRect(X(gap[0]), Y(0.8), gap[1] * unit, Math.max(0, Y(0.8 - 0.66) - Y(0.8)));
          ctx.strokeStyle = 'rgba(150,110,90,0.4)';
          ctx.lineWidth = unit * 0.022;
          for (const k of [-2, -1, 2, 3]) {
            const x = X(gap[0] + k * gap[1]);
            ctx.beginPath();
            ctx.moveTo(x, Y(0.8));
            ctx.lineTo(x, Y(-1));
            ctx.stroke();
          }
          ctx.restore();
        }
      }
      if (bottom) {
        ctx.fillStyle = TEETH;
        ctx.fillRect(0, Y(-bottom), M.w, unit);
      }
      ctx.restore();
      path(points, true);
      ctx.strokeStyle = style.rim ?? style.color ?? LINE;
      ctx.lineWidth = width * 0.62;
      ctx.lineJoin = 'round';
      ctx.stroke();
    },
  };
}

export const MOUTHS = {
  // resting shapes
  rest: (p) => p.line([[-0.82, 0.04], [0, -0.28, 0.82, 0.04]]),
  smile: (p) => {
    p.line([[-1.12, 0.2], [0, -0.66, 1.12, 0.2]]);
    p.line([[-1.24, 0.28], [-1.16, 0.16, -1.02, 0.12]], 0.8);
    p.line([[1.24, 0.28], [1.16, 0.16, 1.02, 0.12]], 0.8);
  },
  grin: (p) => p.open([[-1.2, 0.26], [0, -0.1, 1.2, 0.26], [1.02, -0.78, 0, -0.84], [-1.02, -0.78, -1.2, 0.26]], { teeth: 0.62, tongue: null }),
  laugh: (p) => p.open([[-1.18, 0.34], [0, 0.04, 1.18, 0.34], [1.24, -1.36, 0, -1.4], [-1.24, -1.36, -1.18, 0.34]], { teeth: 0.24, tongue: -0.78 }),
  sad: (p) => p.line([[-0.72, -0.2], [0, 0.3, 0.72, -0.2]]),
  worried: (p) => p.line([[-0.78, -0.12], [-0.5, 0.16, -0.22, -0.02], [0.04, -0.18, 0.28, -0.02], [0.52, 0.14, 0.78, -0.12]]),
  think: (p) => p.line([[-0.36, -0.04], [0.18, -0.18, 0.7, 0.14]]),
  surprise: (p) => p.open([[0, 0.24], [0.56, 0.24, 0.56, -0.4], [0.54, -1.02, 0, -1.02], [-0.54, -1.02, -0.56, -0.4], [-0.56, 0.24, 0, 0.24]], { teeth: 0, tongue: -0.98 }),
  proud: (p) => {
    p.line([[-0.9, 0.0], [0.1, -0.44, 0.98, 0.18]]);
    p.line([[0.9, 0.24], [1.04, 0.16, 1.08, 0.02]], 0.8);
  },
  // speaking shapes
  MBP: (p) => p.line([[-0.7, -0.02], [0, -0.1, 0.7, -0.02]], 1.25),
  AI: (p) => p.open([[-0.84, 0.16], [0, 0.3, 0.84, 0.16], [0.86, -1.06, 0, -1.12], [-0.86, -1.06, -0.84, 0.16]], { teeth: 0.14, tongue: -0.7 }),
  E: (p) => p.open([[-1.04, 0.14], [0, 0.04, 1.04, 0.14], [0.92, -0.62, 0, -0.66], [-0.92, -0.62, -1.04, 0.14]], { teeth: 0.24, tongue: -0.44 }),
  S: (p) => p.open([[-0.92, 0.1], [0, 0.06, 0.92, 0.1], [0.84, -0.4, 0, -0.42], [-0.84, -0.4, -0.92, 0.1]], { teeth: 0.2, bottom: 0.27, tongue: null }),
  O: (p) => p.open([[0, 0.22], [0.62, 0.22, 0.62, -0.34], [0.6, -0.9, 0, -0.9], [-0.6, -0.9, -0.62, -0.34], [-0.62, 0.22, 0, 0.22]], { teeth: 0, tongue: -0.86 }),
  U: (p) => p.open([[0, 0.06], [0.36, 0.06, 0.36, -0.24], [0.36, -0.56, 0, -0.56], [-0.36, -0.56, -0.36, -0.24], [-0.36, 0.06, 0, 0.06]], { teeth: 0, tongue: null }),
  FV: (p) => {
    p.open([[-0.72, 0.1], [0, 0.18, 0.72, 0.1], [0.6, -0.34, 0, -0.36], [-0.6, -0.34, -0.72, 0.1]], { teeth: 0.5, tongue: null });
    p.line([[-0.5, -0.4], [0, -0.52, 0.5, -0.4]], 0.7);
  },
  L: (p) => p.open([[-0.88, 0.14], [0, 0.18, 0.88, 0.14], [0.8, -0.7, 0, -0.74], [-0.8, -0.7, -0.88, 0.14]], { teeth: 0.24, tongue: -0.26, tip: 0.5 }),
};

// Which cheeks and jaw each mouth asks for.
const MOVE = {
  smile: [0.75, 0], grin: [1, 0.05], laugh: [1, 0.75], proud: [0.45, 0], surprise: [0, 0.6],
  AI: [0.15, 0.6], E: [0.3, 0.25], S: [0.3, 0.08], O: [0, 0.4], U: [0, 0.12], L: [0.1, 0.4], rest: [0.15, 0],
};

// ------------------------------------------------------------------ expressions
// Each entry changes only what differs from the resting face.
export const EXPRESSIONS = {
  neutral: { mouth: 'rest' },
  happy: { mouth: 'smile', squint: 0.32, brow: { raise: 0.25, arch: 0.3 } },
  laugh: { mouth: 'laugh', open: 0, arc: 1, brow: { raise: 0.6, arch: 0.6 } },
  grin: { mouth: 'grin', squint: 0.4, brow: { raise: 0.35, arch: 0.4 } },
  surprised: { mouth: 'surprise', open: 1.18, iris: 0.84, pupil: 0.85, brow: { raise: 1, arch: 0.8 } },
  curious: { mouth: 'U', open: 1.14, look: [0.18, 0.1], pupil: 1.1, brow: { raise: 0.7, arch: 0.5, uneven: 0.12 } },
  thinking: { mouth: 'think', open: 0.94, look: [0.8, 0.62], squint: 0.2, brow: { raise: 0.05, tilt: -0.12, uneven: 0.75 } },
  worried: { mouth: 'worried', open: 1.02, lid: 0.35, brow: { raise: 0.35, tilt: 0.85 } },
  sad: { mouth: 'sad', open: 0.74, lid: 0.6, look: [0, -0.4], brow: { raise: 0.05, tilt: 1 } },
  sleepy: { mouth: 'O', open: 0, arc: -0.4, brow: { raise: 0.6, tilt: 0.3, arch: 0.4 } }, // a yawn
  asleep: { mouth: 'rest', open: 0, arc: -0.8, brow: { raise: -0.1 } },
  proud: { mouth: 'smile', open: 0, arc: 0.75, brow: { raise: 0.45, arch: 0.5 } },
  stern: { mouth: 'MBP', open: 0.84, lid: -0.4, brow: { raise: -0.35, tilt: -0.7 } },
  gentle: { mouth: 'smile', open: 0.8, squint: 0.3, brow: { raise: 0.1, tilt: 0.25, arch: 0.3 } },
};

// ------------------------------------------------------------------ the face
// setup: {
//   shape(params)      head sculpt in head units; params { smile, jaw }
//   mouthShape         surface the mouth lies on, if not the head (a beard)
//   eye: { x, y, rx, ry, bulge, tilt, ...drawing style }
//   brow: { inner: [x, y], outer: [x, y], thick, color, arch }
//   mouth: { y, size, line, color, rim (the lips of an open mouth), shapes (own drawings), ... }
// }
export function makeFace(setup, materials) {
  const group = new THREE.Group();
  const state = { open: 1, squint: 0, lid: 0, arc: -0.6, look: [0, 0], iris: 1, pupil: 1, mouth: 'rest', wide: 1, brow: { raise: 0, tilt: 0, arch: 0, uneven: 0 }, smile: 0, jaw: 0 };

  const eyes = [1, -1].map((side) => {
    const map = drawing(EYE_PX, EYE_PX);
    const glow = drawing(EYE_PX, EYE_PX);
    const patch = new Patch(40, 40);
    const material = materials.eye({ map: map.texture, emissiveMap: glow.texture });
    const object = new THREE.Mesh(patch.geometry, material);
    object.renderOrder = 3;
    object.castShadow = false;
    object.receiveShadow = false;
    object.name = side > 0 ? 'eye.l' : 'eye.r';
    group.add(object);
    return { side, map, glow, patch, object };
  });

  const mouth = (() => {
    const map = drawing(M.w, M.h);
    const patch = new Patch(26, 26);
    const material = materials.mouth({ map: map.texture });
    const object = new THREE.Mesh(patch.geometry, material);
    object.renderOrder = 4;
    object.castShadow = false;
    object.receiveShadow = false;
    object.name = 'mouth';
    group.add(object);
    return { map, patch, object };
  })();

  const STEPS = 30;
  const AROUND = 14;
  const brows = setup.brow
    ? [1, -1].map((side) => {
        const geometry = new THREE.BufferGeometry();
        const count = (STEPS + 1) * (AROUND + 1);
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
        const index = [];
        for (let i = 0; i < STEPS; i++)
          for (let j = 0; j < AROUND; j++) {
            const a = i * (AROUND + 1) + j;
            const b = a + AROUND + 1;
            index.push(a, a + 1, b + 1, a, b + 1, b);
          }
        geometry.setIndex(index);
        const object = new THREE.Mesh(geometry, materials.brow(setup.brow.color));
        object.castShadow = false;
        object.receiveShadow = true;
        object.name = side > 0 ? 'brow.l' : 'brow.r';
        group.add(object);
        return { side, geometry, object };
      })
    : [];

  let laid = '';
  function lay() {
    const key = `${state.smile.toFixed(3)}|${state.jaw.toFixed(3)}`;
    if (key === laid) return;
    laid = key;
    const shape = setup.shape({ smile: state.smile, jaw: state.jaw });
    lay.shape = shape;
    const e = setup.eye;
    for (const eye of eyes) {
      const bulge = e.bulge ?? 0.05;
      eye.patch.lay(shape, e.x * eye.side, e.y, e.rx / SPAN, e.ry / SPAN, (u, v) => {
        const r2 = (u * u + v * v) / (SPAN * SPAN);
        return 0.009 + bulge * Math.max(0, 1 - r2 * 0.9) ** 0.85;
      }, { lean: e.lean ?? 0.45, tilt: (e.tilt ?? 0) * eye.side });
    }
    const m = setup.mouth;
    const base = setup.mouthShape ? setup.mouthShape({ smile: state.smile, jaw: state.jaw }) : shape;
    const half = m.size * 2.1;
    // The drawing's own centre line sits a little above the middle of the patch.
    mouth.patch.lay(base, m.x ?? 0, m.y + state.smile * (m.rise ?? 0.02) - half * 0.16, half, half, () => m.lift ?? 0.006, { lean: 0.7 });
  }

  function layBrows() {
    const b = setup.brow;
    if (!b) return;
    const shape = lay.shape;
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    const t = new THREE.Vector3();
    const n = new THREE.Vector3();
    const c = new THREE.Vector3();
    const g = [0, 0, 0];
    for (const brow of brows) {
      const s = state.brow;
      const uneven = (s.uneven ?? 0) * (brow.side > 0 ? 1 : -0.35);
      const raise = ((s.raise ?? 0) + uneven) * (b.travel ?? 0.12);
      const tilt = (s.tilt ?? 0) * 0.13;
      const arch = (b.arch ?? 0.05) + (s.arch ?? 0) * 0.04 + uneven * 0.02;
      const point = (k) => {
        const x = lerp(b.inner[0], b.outer[0], k);
        const y = lerp(b.inner[1], b.outer[1], k) + arch * Math.sin(Math.PI * Math.min(1, k * 0.92 + 0.08)) + raise + tilt * (1 - k * (b.fall ?? 1.7));
        return cast(shape, [x * brow.side, y, 2.4], [0, 0, -1], 4) || [x * brow.side, y, 0.8];
      };
      const position = brow.geometry.attributes.position;
      for (let i = 0; i <= STEPS; i++) {
        const k = 0.5 - 0.5 * Math.cos((Math.PI * i) / STEPS); // close together at the rounded tips
        p.set(...point(k));
        q.set(...point(Math.min(1, k + 0.02)));
        t.set(...point(Math.max(0, k - 0.02)));
        t.subVectors(q, t).normalize();
        slope(shape, p.x, p.y, p.z, g, 0.02);
        n.set(g[0], g[1], g[2]);
        c.crossVectors(n, t).normalize();
        // Full at the inner end, thinning outward, rounded at both tips.
        const body = lerp(1, b.taper ?? 0.45, k ** 1.3);
        const round = Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - k / 0.16) ** 2)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (k - 0.84) / 0.16) ** 2));
        const r = b.thick * body * Math.max(0.02, round);
        for (let j = 0; j <= AROUND; j++) {
          const a = (j / AROUND) * Math.PI * 2;
          const up = Math.cos(a) * r;
          const high = Math.sin(a) * r * (b.flat ?? 0.6);
          position.setXYZ(i * (AROUND + 1) + j, p.x + c.x * up + n.x * (high + r * 0.12), p.y + c.y * up + n.y * (high + r * 0.12), p.z + c.z * up + n.z * (high + r * 0.12));
        }
      }
      position.needsUpdate = true;
      brow.geometry.computeVertexNormals();
      // Triangles are listed for the left brow; the mirrored one faces inward.
      brow.object.material.side = THREE.DoubleSide;
    }
  }

  let drawnEyes = '';
  let drawnMouth = '';
  let laidBrows = '';
  function refresh() {
    lay();
    const eyeKey = JSON.stringify([state.open, state.squint, state.lid, state.arc, state.look, state.iris, state.pupil, state.shine, state.wink]);
    if (eyeKey !== drawnEyes) {
      drawnEyes = eyeKey;
      for (const eye of eyes) {
        const shut = state.wink && (state.wink === 'l') === (eye.side > 0);
        // look x is in the viewer's frame for both eyes.
        drawEye(eye.map.ctx, eye.glow.ctx, setup.eye, shut ? { ...state, open: 0, arc: 0.8 } : state, eye.side);
        eye.map.texture.needsUpdate = true;
        eye.glow.texture.needsUpdate = true;
      }
    }
    if (`${state.mouth} ${state.wide}` !== drawnMouth) {
      drawnMouth = `${state.mouth} ${state.wide}`;
      const { ctx, texture } = mouth.map;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, M.w, M.h);
      const draw = (setup.mouth.shapes && setup.mouth.shapes[state.mouth]) || MOUTHS[state.mouth];
      if (!draw) throw new Error(`Unknown mouth "${state.mouth}"`);
      draw(mouthPen(ctx, setup.mouth, state.wide));
      texture.needsUpdate = true;
    }
    const browKey = `${laid}|${JSON.stringify(state.brow)}`;
    if (browKey !== laidBrows) {
      laidBrows = browKey;
      layBrows();
    }
  }

  const face = {
    group,
    state,
    // Set any of the numbers above. Cheeks and jaw follow the mouth unless given.
    set(changes) {
      const { brow, ...rest } = changes;
      Object.assign(state, rest);
      if (brow) state.brow = { ...state.brow, ...brow };
      if (changes.mouth) {
        const [shape, wide] = changes.mouth.split(' ');
        state.mouth = shape === 'pause' ? 'rest' : shape;
        state.wide = wide ? Number(wide) : 1;
      }
      if (changes.mouth && MOVE[state.mouth]) {
        if (changes.smile === undefined) state.smile = MOVE[state.mouth][0];
        if (changes.jaw === undefined) state.jaw = MOVE[state.mouth][1] * state.wide;
      } else if (changes.mouth) {
        if (changes.smile === undefined) state.smile = 0;
        if (changes.jaw === undefined) state.jaw = 0;
      }
      if (manner.sketch) return face;
      refresh();
      if (face.onChange) face.onChange(state);
      return face;
    },
    // A named expression, with optional changes on top.
    express(name, extra = {}) {
      const preset = (setup.expressions && setup.expressions[name]) || EXPRESSIONS[name];
      if (!preset) throw new Error(`Unknown expression "${name}"`);
      const base = { open: 1, squint: 0, lid: 0, arc: -0.6, look: [0, 0], iris: 1, pupil: 1, wink: null, mouth: 'rest', ears: [0, 0] };
      state.brow = { raise: 0, tilt: 0, arch: 0, uneven: 0 };
      return face.set({ ...base, ...(setup.resting || {}), ...preset, ...extra, brow: { ...(preset.brow || {}), ...(extra.brow || {}) } });
    },
  };
  face.express('neutral');
  return face;
}
