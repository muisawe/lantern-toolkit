// The passage between the two worlds. The lantern's light travels out through
// its star-shaped holes, over the real walls, floor and people of the courtyard,
// and wherever the light lands the other world is already there. The stars grow
// until they touch and the courtyard is gone. For a moment the family still sits
// there, in the middle of the story. Then they fade, and the lantern is the last
// thing left: its flame rises out of it and becomes the sun.
//
// A must be the shot that holds the lantern. For the way home, use the same
// shots in the same places and run p backwards (the cut sheet does this): the sun
// comes down, becomes the flame again, and the courtyard gathers round it.
//
//   settings: { lamp, sun, people: [...], keep: [lantern] }
//     lamp  where the flame is, in the world of A
//     sun   what it becomes, in the world of B (leave out when there is no sky)
//     people  whoever sits round the lantern; they outstay the walls
//     keep  the lantern itself, which stays until its flame has left

export const lanternThrow = {
  title: 'Lantern throw',
  meaning: 'من البيت إلى القصة، ومن القصة إلى البيت (لا يُستعمل لغير ذلك)',
  space: ['A'],
  spots: { lampAt: ['A', 'lamp'], sunAt: ['B', 'sun'] },
  settings: {
    lamp: [0, 0.4, 0],
    sun: [0, 0, 0],
    reach: 5.2, // how far the light must travel to cover the picture
    stars: 21, // stars around the lantern
    sunSize: 36, // in pixels
    warm: '#FFB352',
    bright: '#FFF3D2',
  },
  shader: `
	uniform vec3 lamp, warm, bright;
	uniform vec2 lampAt, sunAt;
	uniform float reach, stars, sunSize, hasSun, hasMask;
	void main() {
		vec3 a = texture2D( A, vUv ).rgb;
		vec3 b = texture2D( B, vUv ).rgb;
		vec4 place = placeOf( depthA, unviewA, vUv );
		vec3 ray = place.xyz - lamp;
		vec3 dir = normalize( ray );
		vec2 px = vUv * size;

		// Near things catch the light first, but how far the eye travels over the
		// picture counts more than the depth, so that the light moves as one front.
		float deep = mix( 1.0 - exp( -length( ray ) / ( reach * 0.34 ) ), 1.0, place.w );
		float wide = distance( px, lampAt * size ) / ( size.y * 0.7 );
		float far = mix( wide, deep, 0.24 );

		// The light front moves outward; the stars behind it open.
		float front = 1.45 * smoothstep( 0.0, 0.62, p );
		float since = clamp( front - far, 0.0, 1.0 );
		float open = smoothstep( 0.0, 1.0, since * 1.25 + smoothstep( 0.38, 0.62, p ) * 0.7 );

		vec2 q = vec2( atan( dir.x, dir.z ) / TAU * stars, asin( clamp( dir.y, -1.0, 1.0 ) ) / TAU * stars );
		q.y += 1.25; // an odd row behind the storyteller: a gap there, never a star round a head
		q.x += mod( floor( q.y ), 2.0 ) * 0.5;
		vec2 cell = fract( q ) - 0.5;
		float d = khatam( cell, mix( 0.02, 0.8, open ) );
		// The same star is small on the table and large on the far wall. Its soft edge
		// and its glow are measured in pixels, so both look like one light.
		float unit = clamp( fwidth( d ), 0.0004, 0.03 );
		float away = d / unit;
		float started = smoothstep( 0.0, 0.06, since );
		float inside = ( 1.0 - smoothstep( -2.0 - 5.0 * ( 1.0 - open ), 2.0, away ) ) * started;
		float glow = exp( -max( max( away, 0.0 ) / 46.0, max( d, 0.0 ) * 6.0 ) ) * started * ( 1.0 - open );
		float rim = exp( -abs( away ) / 6.0 ) * started * ( 1.0 - open );

		vec3 room = a * ( 1.0 + 0.32 * glow ) + warm * glow * 0.26;
		vec3 lit = mix( b * 0.84 + warm * 0.16, b, smoothstep( 0.1, 0.7, open ) );
		vec3 c = mix( room, lit, inside ) + warm * rim * 0.4;
		c = mix( c, b, smoothstep( 0.52, 0.64, p ) );

		// The family stays a moment longer than the walls. The light of the new world
		// is already on them. The lantern stays longest, until its flame has gone.
		vec2 stay = texture2D( mask, vUv ).rg * hasMask;
		float passing = smoothstep( 0.12, 0.34, p );
		vec3 us = a * mix( vec3( 1.0 ), vec3( 1.08, 1.05, 0.98 ), passing ) + warm * 0.05 * passing;
		c = mix( c, us, stay.g * ( 1.0 - smoothstep( 0.58, 0.74, p ) ) );
		c = mix( c, a, stay.r * ( 1.0 - smoothstep( 0.74, 0.88, p ) ) );

		// The flame on its way to the sky.
		float go = smoothstep( 0.5, 0.95, p );
		vec2 at = mix( lampAt, sunAt, go ) * size + vec2( 0.11 * size.x * sin( go * 3.14159 ), 0.0 );
		float r = mix( 15.0, sunSize, go );
		float off = length( px - at );
		float alive = hasSun * smoothstep( 0.44, 0.53, p ) * ( 1.0 - smoothstep( 0.93, 1.0, p ) );
		vec3 light = mix( warm, bright, 0.35 + 0.65 * go );
		c = mix( c, light, alive * 0.55 * exp( -off / ( r * 2.6 ) ) );
		c = mix( c, bright, alive * ( 1.0 - smoothstep( r * 0.72, r, off ) ) );
		gl_FragColor = vec4( c, 1.0 );
	}`,
};
