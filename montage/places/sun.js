// The sun of the story world, as a thing in the scene: the lantern's flame becomes it.

import { THREE, painted } from '/engine3d/kit.js';
import { behind } from '../moves.js';

const DISC = 0.17; // of the picture below, the rest is haze

// Hangs a sun where `view` sees the pixel `at`, with a radius of `size` pixels.
export function sun({ view, at, size = 36, distance = 160 }) {
  const picture = painted(512, 512, (c) => {
    const g = c.createRadialGradient(256, 256, 0, 256, 256, 256);
    g.addColorStop(0, 'rgba(255,248,224,1)');
    g.addColorStop(DISC - 0.012, 'rgba(255,248,224,1)');
    g.addColorStop(DISC + 0.012, 'rgba(255,243,206,0.42)');
    g.addColorStop(1, 'rgba(255,243,206,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 512);
  });
  const point = behind(view, at, distance);
  const high = 2 * Math.tan(THREE.MathUtils.degToRad((view.fov ?? 28) / 2)) * distance;
  const wide = (size * high) / 1920 / (DISC / 2);
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide), new THREE.MeshBasicMaterial({ map: picture, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  disc.position.copy(point);
  disc.renderOrder = -1;
  return disc;
}
