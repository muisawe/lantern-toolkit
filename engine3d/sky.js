// A sky whose colours are worked out, not painted: a canvas has 256 steps for each colour, and a calm
// evening sky stretched over the whole picture would show them as bands.
//
//   scene.background = skyOf(renderer, [[0, '#171A45'], [0.5, '#D98A78'], [1, '#F2B885']], things)
//
// stops  [[where, colour], ...] from the top (0) to the bottom (1)
// things what hangs in it (stars, moon, clouds): a canvas texture with nothing behind them

import { THREE } from './kit.js';

const MOST = 8;

export function skyOf(renderer, stops, things = null, { width = 1080, height = 1920 } = {}) {
  if (stops.length > MOST) throw new Error(`A sky has at most ${MOST} colours`);
  const sky = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false });
  const filled = Array.from({ length: MOST }, (_, i) => stops[Math.min(i, stops.length - 1)]);
  if (things) things.colorSpace = THREE.NoColorSpace; // mixed as they look, like on a canvas
  const material = new THREE.ShaderMaterial({
    uniforms: {
      at: { value: filled.map(([at]) => at) },
      colour: { value: filled.map(([, colour]) => new THREE.Color().setStyle(colour, THREE.LinearSRGBColorSpace)) },
      things: { value: things },
      some: { value: things ? 1 : 0 },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: `
	uniform float at[ ${MOST} ];
	uniform vec3 colour[ ${MOST} ];
	uniform sampler2D things;
	uniform float some;
	varying vec2 vUv;
	void main() {
		float y = 1.0 - vUv.y;
		vec3 c = colour[ 0 ];
		for ( int i = 1; i < ${MOST}; i ++ ) c = mix( c, colour[ i ], clamp( ( y - at[ i - 1 ] ) / max( at[ i ] - at[ i - 1 ], 0.00001 ), 0.0, 1.0 ) );
		vec4 t = texture2D( things, vUv ) * some;
		c = mix( c, t.rgb, t.a );
		gl_FragColor = sRGBTransferEOTF( vec4( c, 1.0 ) );
	}`,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
  });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  sheet.frustumCulled = false;
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(sky);
  renderer.render(sheet, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
  renderer.setRenderTarget(was);
  material.dispose();
  sheet.geometry.dispose();
  things?.dispose();
  return sky.texture;
}
