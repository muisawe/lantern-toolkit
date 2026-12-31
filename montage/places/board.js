// A board: a stand-in for a shot that has not been built yet. It shows what the
// picture will be, in words or as a sketch, and behaves like any other shot, so a
// film can be timed, heard and reviewed before anything is drawn.
//
//   board({ number: 5, note: 'A small bird lands on the empty perch' })
//   board({ number: 5, note: '...', dark: true })                night: a dark sky and no sun
//   board({ number: 5, note: '...', image: './boards/05.jpg' })   a sketch, 1080 x 1920

import { THREE, painted } from '/engine3d/kit.js';
import { sun } from './sun.js';

export const BOARD = { at: [0, 0, 4.01], look: [0, 0, 0], fov: 28 }; // sees exactly 2 units of height
const SPARE = 1.3; // picture beyond the frame, for camera moves

const LOOKS = {
  home: { sky: ['#2B2D5B', '#7A5470', '#C98A66'], ground: '#A65A42', ink: '#FFF1D8' },
  story: { sky: ['#8CC0C6', '#D6E3CB', '#F1E3B8'], ground: '#DDBE84', ink: '#4A3221' },
  dark: { sky: ['#131C38', '#1F2F57', '#2E466F'], ground: '#182544', ink: '#E9E2CC' }, // night, deep water, the inside of a cave
};

export async function board({ number = '', note = '', image = null, world = 'story', dark = false }) {
  const look = LOOKS[dark ? 'dark' : world];
  let sketch = null;
  if (image) {
    sketch = new Image();
    sketch.src = image;
    await sketch.decode().catch(() => {
      throw new Error(`The sketch ${image} could not be opened`);
    });
  }
  await document.fonts.load('800 60px Nunito');
  const [w, h] = [Math.round(1080 * SPARE), Math.round(1920 * SPARE)];
  const map = painted(w, h, (c) => {
    const g = c.createLinearGradient(0, 0, 0, h * 0.62);
    look.sky.forEach((colour, i) => g.addColorStop(i / 2, colour));
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.fillStyle = look.ground;
    c.beginPath();
    c.moveTo(0, h * 0.6);
    c.bezierCurveTo(w * 0.3, h * 0.55, w * 0.6, h * 0.63, w, h * 0.57);
    c.lineTo(w, h);
    c.lineTo(0, h);
    c.fill();
    c.translate((w - 1080) / 2, (h - 1920) / 2);
    if (sketch) c.drawImage(sketch, 0, 0, 1080, 1920);
    c.fillStyle = look.ink;
    c.textAlign = 'center';
    if (sketch) return;
    c.font = '800 34px Nunito';
    c.globalAlpha = 0.7;
    c.fillText(`BOARD ${number}`, 540, 800);
    c.globalAlpha = 1;
    c.font = '800 46px Nunito';
    const lines = [''];
    for (const word of note.split(/\s+/)) {
      if (c.measureText(`${lines.at(-1)} ${word}`).width > 740 && lines.at(-1)) lines.push('');
      lines[lines.length - 1] = `${lines.at(-1)} ${word}`.trim();
    }
    lines.forEach((line, i) => c.fillText(line, 540, 900 + i * 62));
  });
  const scene = new THREE.Scene();
  const high = 2 * SPARE;
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry((high * 9) / 16, high), new THREE.MeshBasicMaterial({ map, toneMapped: false })));
  const camera = new THREE.PerspectiveCamera(28, 9 / 16, 0.1, 100);
  let disc = null;
  if (world === 'story' && !dark) {
    disc = sun({ view: BOARD, at: [800, 662], distance: 3.98 });
    disc.renderOrder = 1;
    scene.add(disc);
  }
  return {
    scene, camera, disc, world, view: BOARD, twos: world === 'story', ...(world === 'story' ? { page: { over: [] } } : {}),
    reset() {
      if (disc) disc.material.opacity = 1;
    },
  };
}
