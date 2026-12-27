// The extra relief behind Raven Head. The baked range supplies its eroded gullies and small-scale rock.
// These ridges give it a high divide, folded spurs below the ice and a lower, broken line of forest at the inlet.
import { lerp, smoothstep } from '../core/math';
import { valueNoise } from '../world/country/lakeland';

// Bearings run east through south. Looking west from the seawall (180°) the water
// stays open. The first foothills are thirty degrees north of the setting sun.
export const STRAIT = 210;
export const COAST_WEIGHT = 'smoothstep(2180.0, 2570.0, -cameraPosition.x)';

// Bearing, rise above the erosion map in metres, log distance on the polar grid.
// The twin horns sit northwest of Raven Head, across a saddle from the icefield.
const DIVIDE = [
  [STRAIT, 0, 0.85], [224, 220, 0.90], [231, 560, 0.84], [236, 780, 0.82], [239, 1190, 0.79],
  [240.6, 920, 0.79], [244, 1070, 0.83], [247, 620, 0.89], [251, 200, 0.93],
  [255, 650, 0.90], [259, 1070, 0.83], [262, 1440, 0.80], [266, 950, 0.84], [272, 580, 0.92],
  [281, 1180, 0.81], [285, 1330, 0.82], [288, 1180, 0.84], [294, 620, 0.89], [301, 860, 0.82],
  [309, 480, 0.79], [322, 0, 0.84],
] as const;

const noise = (a: number, s: number, seed: number): number => valueNoise(a, s, 1, seed) * 2 - 1;

function rise(a: number, s: number, middleHeight: number, shoreHeight: number): number {
  const fold = noise(a * 0.14, s * 4, 11);
  const spur = noise(a * 0.38 + fold, s * 7, 31);
  const seam = noise(a * 0.94 + spur, s * 16, 5);
  const crag = noise(a * 1.74, s * 30, 47);
  const x = a + 1.35 * fold + 0.55 * spur;
  let i = 1;
  while (i < DIVIDE.length - 1 && DIVIDE[i][0] < x) i++;
  const lo = DIVIDE[i - 1], hi = DIVIDE[i];
  const t = (x - lo[0]) / (hi[0] - lo[0]);
  const top = lerp(lo[1], hi[1], t) + 105 * spur + 70 * seam + 49 * crag;
  const crest = lerp(lo[2], hi[2], t) + 0.023 * fold + 0.018 * spur + 0.008 * seam;
  const flank = Math.max(0, 1 - Math.abs(s - crest) / 0.34);
  const alpine = top * flank * (0.67 + 0.33 * flank) + (95 * fold + 73 * spur + 32 * seam) * flank;
  const middle = (middleHeight + 85 * fold + 80 * spur + 35 * seam)
    * smoothstep(0.21, 0, Math.abs(s - 0.52 - 0.063 * fold - 0.024 * spur));
  const shore = (shoreHeight + 22 * spur + 10 * seam)
    * smoothstep(0.135, 0, Math.abs(s - 0.235 - 0.065 * fold));
  return Math.max(0, alpine, middle, shore);
}

/** A shared lattice, so neighbouring sectors and their normals agree to the last vertex. */
export class CoastalRange {
  private readonly height: Float32Array;
  private readonly stride: number;
  private readonly da: number;
  private readonly dr: number;

  constructor(private cols: number, private rows: number, private from: number, span: number, private near: number, far: number) {
    this.stride = cols + 1;
    this.da = span / cols;
    this.dr = Math.log(far / near) / rows;
    this.height = new Float32Array((cols + 1) * (rows + 1));
    for (let i = 0; i <= cols; i++) {
      const a = (from + i * this.da) * 180 / Math.PI;
      const edge = smoothstep(STRAIT, STRAIT + 21, a) * smoothstep(321, 300, a);
      if (!edge) continue;
      const middle = 320 + 200 * noise(a * 0.066, 3, 21);
      const shore = 95 + 88 * noise(a * 0.048, 0, 49);
      // The low ridge runs down to three inlets between the harbour lights.
      const b = a + 1.45 * noise(a * 0.28, 5, 41);
      const inlet = Math.max(smoothstep(12, 1, Math.abs(b - 226)), smoothstep(8, 0, Math.abs(b - 246)), smoothstep(10, 2, Math.abs(b - 264)));
      for (let j = 0; j <= rows; j++) {
        const s = j / rows;
        const cut = inlet * smoothstep(0, 0.09, s) * smoothstep(0.47, 0.26, s);
        this.height[i + this.stride * j] = edge * (rise(a, s, middle, shore) - 265 * cut);
      }
    }
  }

  /** Extra elevation and its negative gradient in world x,z, before the finer erosion normal is added. */
  write(out: Float32Array, at: number, i: number, j: number): void {
    const h = this.height;
    const idx = i + this.stride * j;
    const r = this.near * Math.exp(this.dr * j);
    const angle = this.from + this.da * i;
    const across = i === 0 || i === this.cols ? 0 : (h[idx - 1] - h[idx + 1]) / (2 * r * this.da);
    const along = j === 0 || j === this.rows ? 0 : (h[idx - this.stride] - h[idx + this.stride]) / (2 * r * this.dr);
    const c = Math.cos(angle), s = Math.sin(angle);
    out[at] = h[idx];
    out[at + 1] = along * c - across * s;
    out[at + 2] = along * s + across * c;
  }

  /** Place a town light or mast on the same triangle that the range draws. */
  at(t: number, s: number): number {
    const x = t * this.cols, z = s * this.rows;
    const i = Math.min(Math.floor(x), this.cols - 1), j = Math.min(Math.floor(z), this.rows - 1);
    const dx = x - i, dz = z - j;
    const idx = i + j * this.stride;
    const h = this.height;
    const a = h[idx], b = h[idx + 1], c = h[idx + this.stride], d = h[idx + this.stride + 1];
    return dx + dz <= 1 ? a + (b - a) * dx + (c - a) * dz : d + (c - d) * (1 - dx) + (b - d) * (1 - dz);
  }
}
