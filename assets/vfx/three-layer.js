// Puts one effect from recipes.js into a Three.js shot.
//
//   import { fxLayer } from '/assets/vfx/three-layer.js';
//   const rain = await fxLayer('rain', { width: 6, height: 10.7 });
//   rain.mesh.position.set(0, 3, 1);      // in front of the set
//   scene.add(rain.mesh);
//   rain.seek(t);                         // on every frame, with the time of the shot
//
// The effect is drawn on a canvas and shown on a plane, so it follows the episode's own
// clock and renders the same in the preview and in the export.

import * as THREE from 'three';
import './recipes.js';
import { loadSprites, paint } from './paint2d.js';

export async function fxLayer(id, { width = 1, height = 16 / 9, pixels = 720, opacity = 1 } = {}) {
  const fx = globalThis.LanternFX.byId[id];
  if (!fx) throw new Error(`No effect "${id}". Known: ${Object.keys(globalThis.LanternFX.byId).join(', ')}`);
  const sprites = await loadSprites(fx, '/assets/vfx/');
  const canvas = document.createElement('canvas');
  canvas.width = pixels;
  canvas.height = Math.round((pixels * height) / width);
  const c = canvas.getContext('2d');
  // Light effects are added to the picture; dust, rain and straw lie over it.
  const add = fx.at(fx.dur * 0.37, 100, 178).every((d) => d[8]);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity, toneMapped: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  const seek = (t) => {
    c.clearRect(0, 0, canvas.width, canvas.height);
    paint(c, fx.at(((t % fx.dur) + fx.dur) % fx.dur, canvas.width, canvas.height), sprites);
    map.needsUpdate = true;
  };
  seek(0);
  return { mesh, seek, dur: fx.dur, dispose: () => { map.dispose(); material.dispose(); mesh.geometry.dispose(); } };
}
