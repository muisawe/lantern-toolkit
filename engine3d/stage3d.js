// The 3D stage: one WebGL canvas, and "shots" that each own a scene and camera.
//
// As in the 2D engine, nothing is drawn until render() is called, so the
// preview and the frame-by-frame export show the same picture.

import { THREE, painted } from './kit.js';

export const W = 1080;
export const H = 1920;

export class Stage3D {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(W, H, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    // VSM gives smooth soft shadows. PCF in this three.js version dithers the
    // soft edge, which shows up as dots in still frames.
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    this.shots = [];
    this.active = null;
  }

  shot(name, { fov = 28, exposure = 1 } = {}) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(fov, W / H, 0.1, 400);
    const shot = { name, scene, camera, exposure, target: new THREE.Vector3(), updates: [] };
    this.shots.push(shot);
    if (!this.active) this.active = shot;
    return shot;
  }

  show(shot) {
    this.active = shot;
  }

  render() {
    const shot = this.active;
    if (!shot) return;
    for (const update of shot.updates) update();
    shot.camera.lookAt(shot.target);
    this.renderer.toneMappingExposure = shot.exposure;
    this.renderer.render(shot.scene, shot.camera);
  }

  info() {
    const gl = this.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
  }
}

// Vertical colour gradient used as the sky. stops: [[position 0..1, colour], ...] from top to bottom.
// extra(ctx, w, h) can paint stars, a moon or a sun on top.
export function skyTexture(stops, extra) {
  return painted(540, 960, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    for (const [at, color] of stops) gradient.addColorStop(at, color);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    if (extra) extra(ctx, w, h);
  });
}

// A light that casts soft shadows over a region around the origin.
export function shadowLight(color, intensity, position, { size = 6, mapSize = 2048, radius = 5, far = 40 } = {}) {
  const light = new THREE.DirectionalLight(color, intensity);
  light.position.set(position[0], position[1], position[2]);
  light.castShadow = true;
  light.shadow.mapSize.set(mapSize, mapSize);
  light.shadow.radius = radius;
  light.shadow.bias = -0.0002;
  light.shadow.normalBias = 0.02;
  light.shadow.blurSamples = 16;
  const cam = light.shadow.camera;
  cam.left = -size;
  cam.right = size;
  cam.top = size;
  cam.bottom = -size;
  cam.near = 0.5;
  cam.far = far;
  return light;
}
