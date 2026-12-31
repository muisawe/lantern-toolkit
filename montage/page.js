// The page: how the story world is framed.
//
// A story shot sits on a leaf of old paper, inside ruled lines, under an
// illuminated band, the way painters of manuscripts framed a story. The narrator's
// words stand on the paper above the picture. Things near the edge may step out
// over the margin, as horses and trees do in those paintings. At the moment of
// wonder the page opens and the picture fills the frame.
//
//   page: { over: [object, ...], open: 0 }
//     over  things allowed to step out of the picture
//     open  0 the page, 1 the picture fills the frame (animate it)
//
// The ornament is plain geometry: large and small eight-pointed stars. It never
// holds writing, it is not the shape of a prayer niche, and no shape in it may read as
// a cross. (The best known tiling of this kind is made of touching stars, and the gaps
// between them are crosses. Ours stand apart on a blue ground, so there are no gaps.)

export const WINDOW = [62, 596, 1018, 1796]; // left, top, right, bottom in pixels

export const PAGE = {
  settings: {
    window: WINDOW,
    open: 0,
    pop: 1,
    grain: 1,
    paper: '#EFDFBD',
    ink: '#4A3221',
    gold: '#C7963A',
    blue: '#2C4F7C',
    red: '#A9482F',
  },
  shader: `
	uniform vec4 window;
	uniform float open, pop, grain;
	uniform vec3 paper, ink, gold, blue, red;
	float boxed( vec2 q, vec4 w ) {
		vec2 c = ( w.xy + w.zw ) * 0.5;
		vec2 d = abs( q - c ) - ( w.zw - w.xy ) * 0.5;
		return length( max( d, 0.0 ) ) + min( max( d.x, d.y ), 0.0 );
	}
	float line( float d, float at, float wide ) { return 1.0 - smoothstep( wide * 0.5 - 0.7, wide * 0.5 + 0.7, abs( d - at ) ); }
	// Separate stars on a blue ground: a large one, and a small one between every four.
	vec3 band( vec2 q, float tile ) {
		vec2 cell = ( fract( q / tile ) - 0.5 ) * tile;
		vec2 gap = ( fract( q / tile + 0.5 ) - 0.5 ) * tile;
		float star = khatam( cell, tile * 0.3 );
		float inner = khatam( cell, tile * 0.215 );
		float heart = khatam( turn( TAU / 16.0 ) * cell, tile * 0.12 );
		float small = khatam( gap, tile * 0.085 );
		float tooth = noise( q * 0.06 + 9.0 );
		vec3 c = mix( blue, blue * 1.25, noise( q * 0.05 ) );
		c = mix( c, red * ( 1.0 + 0.18 * tooth ), 1.0 - smoothstep( -0.8, 0.8, star ) );
		c = mix( c, paper * 0.97, 1.0 - smoothstep( -0.8, 0.8, inner ) );
		c = mix( c, blue * 1.1, 1.0 - smoothstep( -0.8, 0.8, heart ) );
		c = mix( c, gold * 1.08, 1.0 - smoothstep( 1.4, 2.6, abs( star ) ) );
		c = mix( c, gold * 1.08, 1.0 - smoothstep( 1.0, 2.0, abs( inner ) ) );
		c = mix( c, gold * 1.12, 1.0 - smoothstep( -0.8, 0.8, small ) );
		return c;
	}
	void main() {
		vec2 at = vec2( vUv.x, 1.0 - vUv.y ) * size;
		vec3 c = texture2D( A, vUv ).rgb;

		// Pigment on paper: fine tooth, slow uneven wash.
		float tooth = noise( at * 0.62 ) * 0.5 + noise( at * 0.27 + 40.0 ) * 0.5;
		float wash = cloud( at * 0.0042 );
		c *= 1.0 + grain * ( ( tooth - 0.5 ) * 0.075 + ( wash - 0.5 ) * 0.07 );

		if ( open < 0.999 ) {
			float k = open * open * ( 3.0 - 2.0 * open );
			vec4 w = mix( window, vec4( -70.0, -70.0, size + 70.0 ), k );
			float d = boxed( at, w );
			float fibre = noise( vec2( at.x * 0.9, at.y * 0.035 ) ) * 0.5 + noise( vec2( at.x * 0.04, at.y * 0.8 ) + 30.0 ) * 0.5;
			vec3 leaf = paper * ( 0.93 + 0.09 * cloud( at * 0.0065 + 3.0 ) + 0.045 * ( fibre - 0.5 ) + 0.03 * ( tooth - 0.5 ) );
			vec2 off = abs( at / size - 0.5 ) * 2.0;
			leaf *= 1.0 - 0.16 * smoothstep( 0.72, 1.0, max( off.x * 0.96, off.y ) );

			// The illuminated band across the head of the page, moving away with the margin.
			float lift = ( w.y - window.y ) * 0.62;
			vec4 head = vec4( 62.0, 74.0 + lift, 1018.0, 250.0 + lift );
			float h = boxed( at, head );
			vec3 bandC = band( at - vec2( 540.0, 162.0 + lift ) + 44.0, 88.0 ) * ( 0.95 + 0.1 * tooth );
			leaf = mix( leaf, bandC, 1.0 - smoothstep( -0.7, 0.7, h ) );
			leaf = mix( leaf, gold, line( h, 6.0, 7.0 ) );
			leaf = mix( leaf, ink, max( line( h, 1.0, 2.0 ), line( h, 11.0, 2.0 ) ) * 0.85 );

			// Ruled lines round the picture: ink, gold, ink, a gap, blue.
			leaf = mix( leaf, gold * ( 0.97 + 0.08 * tooth ), line( d, 8.0, 9.0 ) );
			leaf = mix( leaf, ink, max( line( d, 1.6, 2.6 ), line( d, 14.0, 2.0 ) ) * 0.9 );
			leaf = mix( leaf, blue, line( d, 21.5, 3.6 ) );

			float outside = smoothstep( -0.8, 0.8, d );
			// Things that step out throw a soft shadow on the paper.
			float m = texture2D( mask, vUv ).r * pop;
			float shade = 0.0;
			for ( int i = 0; i < 6; i++ ) shade += texture2D( mask, vUv + vec2( -4.0 - 3.0 * float( i ), 5.0 + 4.0 * float( i ) ) / size ).r;
			leaf *= 1.0 - 0.3 * pop * shade / 6.0;
			// The picture lies a little below the paper.
			c *= 1.0 - 0.22 * ( 1.0 - outside ) * smoothstep( -16.0, 0.0, d ) * ( 1.0 - m );
			c = mix( c, leaf, outside * ( 1.0 - m ) );
		}
		gl_FragColor = vec4( c, 1.0 );
	}`,
};
