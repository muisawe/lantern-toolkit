// Sand: the wind carries a veil of sand across the picture and the next place is
// behind it. Meaning: "far away from here".

export const sand = {
  title: 'Sand',
  meaning: 'بعيدًا من هنا (مكان آخر)',
  inside: true,
  settings: { toward: 1, sandLight: '#EBCF98', sandDeep: '#C99F62', thick: 0.42 },
  shader: `
	uniform float toward, thick;
	uniform vec3 sandLight, sandDeep;
	void main() {
		vec3 a = texture2D( A, vUv ).rgb;
		vec3 b = texture2D( B, vUv ).rgb;
		float x = toward > 0.0 ? vUv.x : 1.0 - vUv.x;
		vec2 q = vec2( x * 1.6 - p * 3.1, vUv.y * 5.2 + x * 0.7 );
		float roll = cloud( q * 1.4 );
		float fine = cloud( q * vec2( 5.0, 9.0 ) + 11.0 );
		float front = mix( -thick - 0.35, 1.35 + thick, p ); // middle of the veil
		float d = x - front + ( roll - 0.5 ) * 0.5 + ( vUv.y - 0.4 ) * 0.22;
		float veil = 1.0 - smoothstep( thick * 0.25, thick, abs( d ) );
		veil *= 0.86 + 0.14 * fine;
		vec3 under = mix( a, b, smoothstep( 0.05, -0.05, d ) );
		vec3 dust = mix( sandDeep, sandLight, 0.35 + 0.65 * smoothstep( 0.25, 0.75, roll * 0.6 + fine * 0.4 ) );
		float grains = step( 0.965, hash( floor( ( vUv * size + vec2( -p * 2600.0 * toward, roll * 40.0 ) ) / 3.0 ) ) );
		float near = 1.0 - smoothstep( thick, thick * 2.1, abs( d ) );
		vec3 c = mix( under, dust, min( 1.0, veil * 1.12 ) );
		c = mix( c, sandLight, grains * near * 0.55 );
		gl_FragColor = vec4( c, 1.0 );
	}`,
};
