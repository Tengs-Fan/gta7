import { AGX_LOOK, gradeAt } from '../../src/render/grade';
import { CITY_EXPOSURE } from '../../src/render/environment';

type Rgb3 = readonly [number, number, number];
// GLSL mat3 constructors take columns: m * v = sum of column j times v[j].
const mul = (m: readonly Rgb3[], v: Rgb3): [number, number, number] =>
  [0, 1, 2].map((i) => m[0]![i]! * v[0] + m[1]![i]! * v[1] + m[2]![i]! * v[2]) as [number, number, number];
const TO_2020: readonly Rgb3[] = [[0.6274, 0.0691, 0.0164], [0.3293, 0.9195, 0.088], [0.0433, 0.0113, 0.8956]];
const TO_SRGB: readonly Rgb3[] = [[1.6605, -0.1246, -0.0182], [-0.5876, 1.1329, -0.1006], [-0.0728, -0.0083, 1.1187]];
const INSET: readonly Rgb3[] = [[0.856627153315983, 0.137318972929847, 0.11189821299995], [0.0951212405381588, 0.761241990602591, 0.0767994186031903], [0.0482516061458583, 0.101439036467562, 0.811302368396859]];
const OUTSET: readonly Rgb3[] = [[1.1271005818144368, -0.1413297634984383, -0.14132976349843826], [-0.11060664309660323, 1.157823702216272, -0.11060664309660294], [-0.016493938717834573, -0.016493938717834257, 1.2519364065950405]];
const LUMA: Rgb3 = [0.2126, 0.7152, 0.0722];
const luma = (c: Rgb3): number => c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];
const sigmoid = (x: number): number => 15.5 * x ** 6 - 40.14 * x ** 5 + 31.96 * x ** 4 - 6.868 * x ** 3 + 0.4298 * x ** 2 + 0.1191 * x - 0.00232;

/**
 * The 8-bit colour a linear colour comes out at on the screen at night: the night grade's balance, saturation and contrast
 * (FinishPass), then three's AgXToneMapping (r186) with its look (installAgxLook) at the city's night exposure, then sRGB.
 */
export function displayAtNight(c: { r: number; g: number; b: number }, exposure: number = CITY_EXPOSURE.night): [number, number, number] {
  const g = gradeAt(23);
  const t = luma(g.tint);
  const w = [c.r, c.g, c.b].map((v, i) => (v * g.tint[i]!) / t) as [number, number, number];
  const l = luma(w);
  const graded = w.map((v) => 0.18 * (Math.max(l + (v - l) * g.sat, 1e-6) / 0.18) ** g.contrast * exposure) as [number, number, number];
  const enc = mul(INSET, mul(TO_2020, graded)).map((v) => sigmoid(Math.min(1, Math.max(0, (Math.log2(Math.max(v, 1e-10)) + 12.47393) / (4.026069 + 12.47393))))) as [number, number, number];
  const e = luma(enc);
  const look = enc.map((v) => Math.max(0, e + AGX_LOOK * (v - e))) as [number, number, number];
  const lin = mul(TO_SRGB, mul(OUTSET, look).map((v) => Math.max(0, v) ** 2.2) as [number, number, number]);
  return lin.map((v) => Math.min(1, Math.max(0, v))).map((v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))) as [number, number, number];
}
