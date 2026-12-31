// sitting-room: the indoor sitting corner of the family's home, a low seat under
//
//   const room = await build({ scene, renderer, light: 'day' | 'night' });
//   room.tick(seconds);   the rain runs down the window (day only)

import { THREE, box, painted, rng } from '/engine3d/kit.js';
import { Place } from '/engine3d/place.js';
import { plaster, rug, wood } from '/engine3d/surface.js';

const WALL_Z = 0; // the middle of the window wall; its face is 0.2 nearer
const WINDOW = { x: 0.05, y: 0.52, w: 0.9, h: 0.92 };
const SEAT = { y: 0.2, z: 0.45 };
const RUG = { at: [0.1, 2.3], size: [3, 3.1], medallion: 0.42 }; // the middle lies in the foreground, so it is quiet

// Where people belong. The family sits as it does in the courtyard.
export const MARKS = {
  elder: { at: [0, 0.022, 1.12], turn: 0 },
  girl: { at: [-0.45, 0.022, 1.8], turn: 24 },
  boy: { at: [0.45, 0.022, 1.84], turn: -22 },
  cat: { at: [0.2, 0.022, 2.26], turn: -34 },
  table: { at: [-0.04, 0.022, 1.88] },
  sill: { at: [0.08, WINDOW.y + 0.006, 0.2] },
};

export const CAMERAS = {
  family: { at: [0.115, 1.0, 7.3], look: [0.115, 0.45, 1.6], lens: 28 },
  // on the window seat, so this shot has its own action and is not the family frame
  // seen closer. The seat is upholstered: nobody brings a cushion.
  window: {
    at: [0.95, 1.05, 5.15], look: [0.13, 0.73, 0.35], lens: 31, focus: [0.1, 0.5, 0.6],
    who: { elder: 'tell', boy: 'listen' },
    marks: {
      table: null,
      lantern: { at: MARKS.sill.at, turn: 20 },
      elder: { at: [-0.25, SEAT.y, 0.48], turn: 26, cushion: false },
      boy: { at: [0.46, SEAT.y, 0.56], turn: -30, cushion: false },
    },
  },
};

// ------------------------------------------------------------------ the view
// What is seen through the window, painted: the world outside, not a picture.
function outside(night) {
  return painted(512, 512, (c, w, h) => {
    const sky = c.createLinearGradient(0, 0, 0, h);
    for (const [at, color] of night ? [[0, '#0E1440'], [0.45, '#1F2C68'], [1, '#4A5C9A']] : [[0, '#4A6078'], [0.4, '#7690A4'], [1, '#BCCDD2']]) sky.addColorStop(at, color);
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    const random = rng(7);
    const blob = (x, y, rx, ry, color) => {
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(x, y, rx, ry, 0, 0, 6.29);
      c.fill();
    };
    if (night) {
      // Spread one to a cell, so that no stars gather into a smudge.
      for (let i = 0; i < 24; i++) {
        const r = 1.5 + random() ** 2 * 2.5;
        blob((w * ((i % 6) + 0.15 + random() * 0.7)) / 6, h * (0.12 + (Math.floor(i / 6) + 0.15 + random() * 0.7) * 0.13), r, r, 'rgba(255,244,214,0.85)');
      }
      // A crescent, high in the right pane.
      const [x, y, r] = [w * 0.77, h * 0.49, 30];
      const m = document.createElement('canvas');
      m.width = m.height = r * 4;
      const d = m.getContext('2d');
      d.fillStyle = '#FFF0C8';
      d.beginPath();
      d.arc(r * 2, r * 2, r, 0, 6.29);
      d.fill();
      d.globalCompositeOperation = 'destination-out';
      d.beginPath();
      d.arc(r * 2.48, r * 1.76, r * 0.9, 0, 6.29);
      d.fill();
      c.drawImage(m, x - r * 2, y - r * 2);
    } else {
      // Soft heaps of cloud, without edges.
      for (let i = 0; i < 16; i++) {
        const [x, y, r] = [random() * w, random() * h * 0.3, 60 + random() * 70];
        const heap = c.createRadialGradient(x, y, 0, x, y, r);
        heap.addColorStop(0, 'rgba(46,60,84,0.6)');
        heap.addColorStop(1, 'rgba(46,60,84,0)');
        c.fillStyle = heap;
        c.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    // Far roofs with a dome, then a wet tree at one side.
    c.fillStyle = night ? '#1B2150' : '#68798A';
    for (let x = -20; x < w; ) {
      const wide = 70 + random() * 80;
      const top = h * (0.66 + random() * 0.13);
      c.fillRect(x, top, wide - 6, h - top);
      if (random() > 0.6) blob(x + wide / 2 - 3, top, wide * 0.26, wide * 0.2, c.fillStyle);
      x += wide;
    }
    const leaf = night ? '#111637' : '#43594F';
    for (const [x, y, r] of [[30, 330, 70], [85, 372, 62], [12, 415, 80], [95, 440, 55]]) blob(x, y, r, r * 0.85, leaf);
    c.fillStyle = night ? '#0E1230' : '#3E4858';
    c.fillRect(0, h * 0.86, w, h * 0.14);
  });
}

// Falling rain, on a clear sheet that can be slid down for ever. Each streak
// fades away behind itself, as a falling drop looks to the eye.
function rainSheet({ seed, count, long, wide, alpha }) {
  const map = painted(512, 512, (c, w, h) => {
    const random = rng(seed);
    c.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      // One to a column, so that the rain has no bald patches.
      const x = (w * (i + random())) / count;
      const y = random() * h;
      const l = long * (0.6 + random() * 0.8);
      const a = alpha * (0.6 + random() * 0.4);
      // Drawn again across every edge, so that the sheet joins itself.
      for (const ox of [-w, 0, w])
        for (const oy of [-h, 0, h]) {
          const [x0, y0, x1, y1] = [x + ox, y + oy, x + ox - l * 0.14, y + oy + l];
          const fade = c.createLinearGradient(x0, y0, x1, y1);
          fade.addColorStop(0, 'rgba(232,242,255,0)');
          fade.addColorStop(1, `rgba(236,245,255,${a.toFixed(2)})`);
          c.strokeStyle = fade;
          c.lineWidth = wide;
          c.beginPath();
          c.moveTo(x0, y0);
          c.lineTo(x1, y1);
          c.stroke();
        }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

// Drops resting on the glass, a few with the short wet way they have run.
function dropSheet() {
  return painted(512, 512, (c, w, h) => {
    const random = rng(57);
    const drop = (x, y, r) => {
      c.fillStyle = 'rgba(30,46,70,0.3)';
      c.beginPath();
      c.ellipse(x, y, r, r * 1.25, 0, 0, 6.29);
      c.fill();
      c.fillStyle = 'rgba(240,248,255,0.85)';
      c.beginPath();
      c.ellipse(x, y + r * 0.45, r * 0.65, r * 0.55, 0, 0, 6.29);
      c.fill();
    };
    // Most gather low on the pane.
    for (let i = 0; i < 70; i++) drop(random() * w, h * (1 - random() ** 1.6), 2 + random() ** 3 * 5);
    for (let i = 0; i < 6; i++) {
      const x = (w * (i + 0.2 + random() * 0.6)) / 6;
      const y = h * (0.15 + random() * 0.55);
      const l = 50 + random() * 80;
      const way = c.createLinearGradient(x, y, x, y + l);
      way.addColorStop(0, 'rgba(225,238,252,0)');
      way.addColorStop(1, 'rgba(225,238,252,0.55)');
      c.strokeStyle = way;
      c.lineWidth = 4;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + (random() - 0.5) * 10, y + l / 2, x, y + l);
      c.stroke();
      drop(x, y + l, 7);
    }
  });
}

export default async function sittingRoom({ scene, renderer, light = 'day' } = {}) {
  const night = light === 'night' || light === 'dusk';
  const p = new Place({ scene, renderer, light: night ? 'lamplight' : 'indoor', focus: [0, 0, 1.6], air: { shadeColor: '#9C9CDA' } });
  await p.load('sitting-room');

  p.ground(wood(p.air, { color: '#94603F', plank: 0.2, along: 'z' }));
  const walls = plaster(p.air, { vertexColors: true, height: 2.4 });
  p.put('wall-window', { at: [WINDOW.x, 0, WALL_Z], material: walls });
  for (const k of [-1, 1]) p.put('wall', { at: [WINDOW.x + 1.8 * k, 0, WALL_Z], material: walls });

  // The window: the world outside, the rain, the frame.
  const pane = (map, z, opacity = 1) => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(WINDOW.w + 0.06, WINDOW.h + 0.06), new THREE.MeshBasicMaterial({ map, transparent: z > -0.14, opacity, fog: false, depthWrite: z <= -0.14 }));
    o.position.set(WINDOW.x, WINDOW.y + WINDOW.h / 2, z);
    p.scene.add(o);
    return o;
  };
  pane(outside(night), -0.15);
  if (!night) {
    // Fine slow rain far off, brighter quick rain close to the glass.
    const far = rainSheet({ seed: 31, count: 150, long: 40, wide: 2, alpha: 0.5 });
    const near = rainSheet({ seed: 8, count: 34, long: 95, wide: 3.5, alpha: 0.9 });
    pane(far, -0.12);
    pane(near, -0.08);
    pane(dropSheet(), 0.02);
    p.tick = (seconds) => {
      for (const [map, speed] of [[far, 0.9], [near, 1.5]]) map.offset.set((0.14 * speed * seconds) % 1, (speed * seconds) % 1);
    };
  }
  p.put('casement', { at: [WINDOW.x, WINDOW.y, 0.06] });

  // The window seat, curtains tied back, the things of the room.
  p.put('seat', { at: [WINDOW.x, 0, SEAT.z] });
  for (const [name, k] of [['curtain-left', -1], ['curtain-right', 1]]) p.put(name, { at: [WINDOW.x + 0.6 * k, 0.5, 0.25] });
  // A long shelf above the window: it fills the bare top of the wall, clear of
  // every head and above the captions.
  // The board stays out of the soft shadows: it throws one long hard wedge.
  p.put('shelf', { at: [0.1, 1.74, 0.2], shadow: false });
  p.put('books', { at: [-0.22, 1.74, 0.27] });
  p.put('jar', { at: [0.2, 1.74, 0.27], scale: 0.3 });
  p.put('jug', { at: [0.4, 1.74, 0.27], scale: 0.36, turn: -10 });
  p.put('pillow', { at: [-0.86, 0.2, 0.52], turn: 14, tilt: 4 });
  p.put('planter', { at: [1.02, 0.2, 0.54] });
  p.put('plant', { at: [1.02, 0.37, 0.54] });

  box(RUG.size[0], 0.022, RUG.size[1], 0.011, rug(p.air, RUG), { parent: p.scene, pos: [RUG.at[0], 0.011, RUG.at[1]], cast: false });
  p.marks.plane.position.y = 0.0265;
  return p;
}
