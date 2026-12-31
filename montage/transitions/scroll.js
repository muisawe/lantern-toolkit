// The scroll: the story goes on along the same strip of paper. The picture slides
// aside, stops for a breath with the next scene already peeping in, then follows.
// Meaning: "and then", the same journey, a little further.

export const scroll = {
  title: 'Scroll',
  meaning: 'ثم… (الرحلة نفسها تستمر)',
  inside: true,
  settings: {
    toward: 1, // 1: the next scene comes from the right, -1 from the left
    peek: 0.24, // how much of it shows during the breath
    seam: 14, // the ruled line between the two pictures, in pixels; one soft tone, so that it never flickers
    ink: '#4A3221',
    gold: '#C7963A',
    left: 62, // the picture's own edges on the page
    right: 1018,
  },
  shader: `
	uniform float toward, peek, seam, left, right;
	uniform vec3 ink, gold;
	float ease( float x ) { x = clamp( x, 0.0, 1.0 ); return x * x * ( 3.0 - 2.0 * x ); }
	void main() {
		float go = peek * ease( p / 0.3 ) + ( 1.0 - peek ) * ease( ( p - 0.4 ) / 0.6 );
		float wide = right - left + seam;
		float x = vUv.x * size.x;
		float shift = go * wide * toward;
		float xa = x + shift;
		float xb = xa - wide * toward;
		vec3 a = texture2D( A, vec2( xa / size.x, vUv.y ) ).rgb;
		vec3 b = texture2D( B, vec2( xb / size.x, vUv.y ) ).rgb;
		// Distance past the edge of A, toward B.
		float past = toward > 0.0 ? xa - right : left - xa;
		vec3 c = past < 0.0 ? a : b;
		if ( past >= 0.0 && past <= seam ) {
			float edge = min( past, seam - past );
			c = gold * ( 0.96 + 0.08 * noise( vec2( past * 0.4, vUv.y * size.y * 0.05 ) ) );
			c = mix( mix( c, ink, 0.45 ), c, smoothstep( 0.6, 2.2, edge ) );
		}
		gl_FragColor = vec4( c, 1.0 );
	}`,
};
