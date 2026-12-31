// Placeholder. A plain glowing lamp where the series has its own lantern.
import { THREE } from '/engine3d/kit.js';

export function handLantern(rim, { level = 1 } = {}) {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.3, 24), new THREE.MeshStandardMaterial({ color: '#FFD27A', emissive: '#E07A18', emissiveIntensity: level }));
  glass.position.y = -0.42;
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), new THREE.MeshBasicMaterial({ color: '#FFF1D0' }));
  flame.position.y = -0.42;
  const light = new THREE.PointLight('#FFB45A', level);
  light.position.y = -0.42;
  g.add(glass, flame, light);
  g.userData = { light, glass, flame };
  return g;
}
