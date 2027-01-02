// Where bodies meet, and in folds, less of the sky's light arrives: under a chin, between a hand and the
// knee it lies on, where a pot stands on the floor.
//
// picture.js finds these spots from the distances of the picture (folding) before it draws. The surfaces
// of a place (surface.js) and the materials of the cast (look.js) then take less light there. So the shade lies
// on the bodies themselves, under any haze and any veil of light that is drawn over them.

import { THREE } from './kit.js';

// Shared by every material of every scene.
export const FOLDS = {
  foldMap: { value: null }, // r: how open the spot is, 1 in the open; g: how far away the body is that was measured there
  foldSize: { value: new THREE.Vector2(1, 1) }, // of the picture that is being drawn, in its own pixels
  foldTouch: { value: 0 }, // how dark a fold becomes, 0 to 1
};

const LOOK = `
	uniform sampler2D foldMap;
	uniform vec2 foldSize;
	uniform float foldTouch;
	// far: how far ahead of the eye this point lies. takes: how much of the shade this material takes.
	vec3 folded( float far, float takes ) {
		if ( foldTouch <= 0.0 ) return vec3( 1.0 );
		// The four nearest spots, and of those the ones on this body.
		vec2 at = gl_FragCoord.xy / foldSize * vec2( textureSize( foldMap, 0 ) ) - 0.5;
		ivec2 most = textureSize( foldMap, 0 ) - 1;
		vec2 part = fract( at );
		vec2 sum = vec2( 0.0 );
		for ( int i = 0; i < 4; i ++ ) {
			ivec2 to = ivec2( i & 1, i >> 1 );
			vec2 f = texelFetch( foldMap, clamp( ivec2( floor( at ) ) + to, ivec2( 0 ), most ), 0 ).rg;
			vec2 near = mix( 1.0 - part, part, vec2( to ) );
			float w = ( near.x * near.y + 0.02 ) * ( 1.0 - smoothstep( 0.01, 0.05, abs( f.g - far ) / far ) );
			sum += vec2( f.r, 1.0 ) * w;
		}
		if ( sum.y < 0.001 ) return vec3( 1.0 ); // another body was measured here: this one is hidden behind it
		// The shade keeps the warmth that is thrown from one body to the other.
		return mix( vec3( 1.0 ), pow( vec3( sum.x / sum.y ), vec3( 1.0, 1.3, 1.2 ) ), foldTouch * takes );
	}`;

// Adds this to the code of a material. takes: 1 for most, little for skin, so that no face is ever dark.
export const withFolds = (code, takes = 1) => {
  const place = '#include <aomap_fragment>';
  if (!code.includes(place)) throw new Error('This material has no place for the shade of folds: see folds.js');
  return code.replace('#include <common>', `#include <common>\n${LOOK}`).replace(place, `${place}
	{
		vec3 open0 = folded( vViewPosition.z, ${takes.toFixed(2)} );
		reflectedLight.directDiffuse *= open0;
		reflectedLight.indirectDiffuse *= open0;
		reflectedLight.directSpecular *= open0;
		reflectedLight.indirectSpecular *= open0;
	}`);
};
