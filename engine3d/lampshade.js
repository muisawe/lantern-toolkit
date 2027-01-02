// The shade bodies throw in the light of a lantern.
//
// A lantern on the floor lights everybody from the middle, so their shade lies outwards,
// away from it, on the rug and on the walls. From the flame the distance to whoever is in the way
// is measured in every direction; a surface further away than that is in the shade.
// Faces are left out: skin takes the light whoever is in the way, so no face is ever dark.
//
// picture.js calls update() before each drawing. The surfaces of a place (surface.js) and the
// materials of the cast (look.js) ask with inWay().

import { THREE } from './kit.js';

// Shared by every material of every scene: there is one lantern in a picture.
export const LAMP = {
  lampMap: { value: null },
  lampAt: { value: new THREE.Vector4(0, 0, 0, 1) }, // where the flame is, and how far it reaches
  lampShade: { value: 0 }, // how dark the shade is; 0 when there is no lantern
};

// inWay( v ): v from the flame to the point, in the world. 1 in the light.
export const IN_WAY = `
	uniform samplerCube lampMap;
	uniform vec4 lampAt;
	uniform float lampShade;
	float inWay( vec3 v ) {
		float d = length( v );
		float here = lampAt.w - d;
		if ( lampShade <= 0.0 || here <= 0.0 ) return 1.0;
		// The flame has a size, so the edge of the shade grows wider with distance.
		vec3 a = normalize( cross( v, vec3( 0.21, 0.97, 0.13 ) ) ) * d * 0.055;
		vec3 b = cross( v / d, a );
		float hid = 0.0;
		for ( int i = 0; i < 8; i ++ ) {
			float t = float( i ) * 2.3999632;
			vec3 w = v + ( a * cos( t ) + b * sin( t ) ) * sqrt( ( float( i ) + 0.5 ) / 8.0 );
			hid += smoothstep( 0.03, 0.09, textureCube( lampMap, w ).r - here );
		}
		return 1.0 - lampShade * hid / 8.0 * smoothstep( 0.0, 0.5, here );
	}`;

// The light of the flame on a surface, as three.js counts it, less what is in its way.
// from: the code that gives the way from the flame to the point.
export function shadedLights(from) {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const line = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
  if (!chunk.includes(line)) throw new Error('three.js changed its lights: update lampshade.js');
  // A place may have another small light, in a window: only the lantern is asked about.
  return chunk.replace(line, `${line}\n\t\tif ( distance( pointLight.position, ( viewMatrix * vec4( lampAt.xyz, 1.0 ) ).xyz ) < 0.06 ) directLight.color *= inWay( ${from} );`);
}

export class LampShade {
  constructor(renderer, { size = 256 } = {}) {
    this.renderer = renderer;
    this.map = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false });
    this.eye = new THREE.CubeCamera(0.03, 4, this.map);
    // How much nearer than the lantern's reach somebody stands; nobody is 0.
    this.ruler = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, blending: THREE.NoBlending });
    this.ruler.onBeforeCompile = (shader) => {
      const line = 'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );';
      if (!shader.fragmentShader.includes(line)) throw new Error('three.js changed its depth material: update lampshade.js');
      shader.uniforms.lampAt = LAMP.lampAt;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFrom;').replace('#include <project_vertex>', '#include <project_vertex>\nvFrom = mvPosition.xyz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFrom;\nuniform vec4 lampAt;').replace(line, 'gl_FragColor = vec4( vec3( max( lampAt.w - length( vFrom ), 0.0 ) ), 1.0 );');
    };
  }

  static off() {
    LAMP.lampShade.value = 0;
  }

  // light: the flame. cast: who stands in its way. turn: 0 to 1, another point of the flame each time.
  update(scene, { light, cast, shade = 0.72 }, turn = null) {
    if (!light.visible || light.intensity <= 0.001) return LampShade.off();
    const { renderer } = this;
    const at = light.getWorldPosition(new THREE.Vector3());
    if (turn !== null) at.add(new THREE.Vector3(Math.cos(turn * 6.2832), 0.6 * Math.sin(turn * 18.85), Math.sin(turn * 6.2832)).multiplyScalar(0.018));
    LAMP.lampShade.value = 0; // nobody asks while it is measured
    LAMP.lampAt.value.set(at.x, at.y, at.z, 2.6);
    this.eye.position.copy(at);
    const keep = new Set();
    for (const body of cast) body.traverse((o) => keep.add(o));
    const hidden = [];
    scene.traverse((o) => {
      if (!(o.isMesh || o.isPoints || o.isSprite || o.isLine) || !o.visible) return;
      if (!keep.has(o) || o.material.transparent || !o.castShadow) {
        o.visible = false;
        hidden.push(o);
      }
    });
    const was = { background: scene.background, over: scene.overrideMaterial, colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
    scene.background = null;
    scene.overrideMaterial = this.ruler;
    renderer.setClearColor(0x000000, 0);
    this.eye.update(renderer, scene);
    renderer.setClearColor(was.colour, was.alpha);
    scene.background = was.background;
    scene.overrideMaterial = was.over;
    for (const o of hidden) o.visible = true;
    LAMP.lampMap.value = this.map.texture;
    LAMP.lampShade.value = shade;
  }
}
