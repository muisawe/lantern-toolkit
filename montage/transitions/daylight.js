// Daylight: time passes in the same place. The light of the next hour comes in
// from the side the sun is on and changes the picture as it goes. The front is so
// wide that no part of the frame changes quickly.
// Meaning: "later". Keep the camera of both shots the same.

export const daylight = {
  title: 'Daylight',
  meaning: 'لاحقًا (المكان نفسه، وقت آخر)',
  inside: true,
  settings: { from: [1, 0.55], wide: 0.9, warm: '#FFD9A0', amount: 0.16 },
  shader: `
	uniform vec2 from;
	uniform float wide, amount;
	uniform vec3 warm;
	void main() {
		vec3 a = texture2D( A, vUv ).rgb;
		vec3 b = texture2D( B, vUv ).rgb;
		vec2 dir = normalize( from );
		float s = dot( vUv - 0.5, dir ) / ( abs( dir.x ) + abs( dir.y ) ) + 0.5; // 1 at the sun, 0 opposite
		s += ( cloud( vUv * vec2( 2.2, 3.4 ) ) - 0.5 ) * 0.22;
		float at = mix( 1.0 + wide * 0.62, -wide * 0.62, p );
		float k = smoothstep( at - wide * 0.5, at + wide * 0.5, s );
		vec3 c = mix( a, b, k );
		c = mix( c, c * 0.8 + warm * 0.3, amount * 4.0 * k * ( 1.0 - k ) );
		gl_FragColor = vec4( c, 1.0 );
	}`,
};
