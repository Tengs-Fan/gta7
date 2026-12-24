// A pixel that is no number. Where a sheet seen on its edge covers one sample of a pixel but not its centre, what the
// fragment is given lies outside the triangle and may be infinite, and its light comes out as a NaN. By itself that is a
// speck; blurred by the bloom it blackens the whole picture. So whatever reads the lit frame first takes it for black.

/** GLSL: makes the vec4 `c` black where it is not finite (a comparison with a NaN is false). */
export const FINITE = (c: string): string => `if ( ! ( dot( abs( ${c}.rgb ), vec3( 1.0 ) ) < 1e9 ) ) ${c}.rgb = vec3( 0.0 );`;
