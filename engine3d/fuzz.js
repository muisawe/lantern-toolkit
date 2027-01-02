// Short fur that stands off the body, so that its outline is soft and not cut with scissors.
//
// The coat is drawn as thin sheets, one outside the other (shells). On each only the hairs are kept, and
// fewer of them the further out it lies. The hairs lean the way the animal is stroked (flow.js).
// It follows the body by itself: every sheet is the same mesh on the same bones.
//
//   fuzz(part, rim, { length: 0.012, sheets: 12, coat: (x, y, z) => 0..1 })
//
// length in rig units; coat says how long it is at a point of the rest pose: nothing at the eyes, hardly any on
// a nose. Only in the world of the home: a drawn page shows fur by its strokes (Place.person takes it off).

import { THREE } from './kit.js';
import { chance } from './grain.js';
import { material } from './look.js';

const SET = `
	attribute float shell;
	attribute float coat;
	uniform float furLong;
	varying vec3 vFur; // how far out, how long it is here, and a place for its root
	varying vec3 vRoot;`;
const MOVE = `
	vFur = vec3( shell, coat, 0.0 );
	vRoot = position;
	vec3 furRoot = transformed;
	transformed += ( normalize( objectNormal ) * ( 1.0 - 0.3 * shell * shell ) + ( skinMatrix * vec4( flow, 0.0 ) ).xyz * 0.75 * shell * shell ) * furLong * coat * shell;
	vec3 furTip = transformed;`;
// A hair has the shadow that lies on its root: taken sheet by sheet, the shadow would come out in spots.
const SHADE = `
	transformed = furRoot;
	#include <worldpos_vertex>
	transformed = furTip;`;
const KEEP = `
	uniform highp sampler3D furCube;
	uniform float furThin;
	varying vec3 vFur;
	varying vec3 vRoot;
	void cutFur() {
		vec3 p = vRoot * furThin / 64.0;
		// Not all hairs are of one length. Looked up a step sharper than usual: sixteen drawings even it out.
		float tuft = texture( furCube, p * 0.31 + 0.31, - 1.0 ).r;
		float hair = texture( furCube, p, - 1.5 ).r;
		float high = vFur.x / ( 0.75 + 0.5 * tuft );
		if ( vFur.y < 0.04 || high > 1.0 || hair < mix( 0.3, 0.8, high ) ) discard;
	}`;

const dress = (m, own) => {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    before?.call(m, shader, renderer);
    Object.assign(shader.uniforms, own);
    const flow = shader.vertexShader.includes('attribute vec3 flow;') ? '' : '\nattribute vec3 flow;';
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>${flow}${SET}`).replace('#include <skinning_vertex>', `#include <skinning_vertex>${MOVE}`).replace('#include <worldpos_vertex>', SHADE);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${KEEP}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\ncutFur();')
      // Less light comes down between the hairs; their tips are the lighter for it.
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix( 0.9, 1.06, vFur.x );');
  };
  const key = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => `fuzz-${key?.() ?? ''}`;
  return m;
};

export function fuzz(part, rim, { length = 0.012, sheets = 12, thin = 0.0015, coat = () => 1 } = {}, options = {}) {
  const body = part.geometry;
  const { position } = body.attributes;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = body.index;
  for (const [name, a] of Object.entries(body.attributes)) geometry.setAttribute(name, a);
  geometry.morphAttributes = body.morphAttributes;
  geometry.morphTargetsRelative = body.morphTargetsRelative;
  const long = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) long[i] = coat(position.getX(i), position.getY(i), position.getZ(i));
  geometry.setAttribute('coat', new THREE.BufferAttribute(long, 1));
  geometry.setAttribute('shell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: sheets }, (_, i) => (i + 1) / sheets), 1));
  geometry.instanceCount = sheets;
  const own = { furLong: { value: length }, furThin: { value: 1 / thin }, furCube: { value: chance() } };
  const mesh = new THREE.SkinnedMesh(geometry, dress(material('fur', rim, options), own));
  mesh.name = `${part.name}-fuzz`;
  mesh.bind(part.skeleton, part.bindMatrix);
  mesh.morphTargetDictionary = part.morphTargetDictionary;
  mesh.morphTargetInfluences = part.morphTargetInfluences; // the same list: it smiles when the head smiles
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1; // after all that is solid
  // picture.js draws bodies white on black to know who is where: the hairs too. But how far away things are, and so
  // where the shade of folds lies (folds.js), it takes from the body below: each hair would throw a spot.
  mesh.userData.white = dress(new THREE.MeshBasicMaterial({ color: '#FFFFFF', depthWrite: false }), own);
  mesh.userData.black = dress(new THREE.MeshBasicMaterial({ color: '#000000', depthWrite: false }), own);
  part.add(mesh); // hidden when the part is hidden
  return mesh;
}
