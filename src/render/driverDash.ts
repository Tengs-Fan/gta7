import * as THREE from 'three';
import { DriverRadio } from './driverRadio';
import { likeOf, type VehicleKind } from '../sim/specs';
import type { CabinLayout } from './vehicleView';
import { carModel } from './vehicleModels';
import { driverSeats } from './driverSeats';
import { windscreenPillar } from './driverWindscreen';
import { CARBON, DRIVE, GRAIN, LAMP, REVERSE, SOFT, STEEL, Trim, trimMaterial, VENEER } from './driverTrim';

const TYRE = 0x111216, EBONY = 0x1c1e23, SATIN = 0x656870;
const BEZEL = 0x303139, CHROME = 0xabafb2;

function cabinTrim(kind: VehicleKind) {
  switch (likeOf(kind)) {
    case 'muscle': return { top: 0x2d2826, line: 0x8d5034, base: 0x452f27, rail: VENEER, lamp: 0xff8537 };
    case 'sports': return { top: 0x26272c, line: 0x353841, base: 0x202126, rail: CARBON, lamp: 0xed4935 };
    case 'taxi': return { top: 0x242629, line: 0x5b5447, base: 0x383530, rail: STEEL, lamp: 0xf3bf3f };
    case 'police': return { top: 0x22262e, line: 0x596574, base: 0x353b42, rail: STEEL, lamp: 0x81cdff };
    case 'pickup': return { top: 0x393431, line: 0x757070, base: 0x835235, rail: STEEL, lamp: 0xffbd72 };
    case 'compact': return { top: 0x333332, line: 0x548c89, base: 0x585558, rail: SOFT, lamp: 0x7affee };
    default: return { top: 0x28292d, line: 0x744b36, base: 0x403734, rail: VENEER, lamp: 0xf1dcac };
  }
}
type Finish = ReturnType<typeof cabinTrim>;

/** The dark, rounded brow sits above the real needles and the sloping binnacle below them. */
function instrumentHood(g: Trim, trim: Finish, at: THREE.Vector3): void {
  const { x, y, z } = at;
  g.box(x, y, z + 0.064, 0.46, 0.22, 0.089, EBONY, 0.02);
  for (const side of [-1, 1]) {
    g.box(x + side * 0.227, y, z, 0.029, 0.192, 0.174, EBONY, 0.014, SOFT, 0.1);
    g.box(x + side * 0.23, y + 0.012, z - 0.061, 0.022, 0.186, 0.048, trim.top, 0.011, GRAIN, 0.1);
  }
  g.box(x, y - 0.098, z - 0.021, 0.48, 0.049, 0.174, EBONY, 0.019, SOFT, 0.17);
  g.box(x, y + 0.093, z - 0.01, 0.48, 0.032, 0.151, trim.top, 0.016, GRAIN, 0.334);
  g.box(x, y + 0.093, z - 0.042, 0.437, 0.012, 0.088, TYRE, 0.006, SOFT, 0.334);
  g.rail([[x - 0.229, y + 0.018, z - 0.088], [x - 0.225, y + 0.077, z - 0.082],
    [x - 0.198, y + 0.113, z - 0.081], [x, y + 0.115, z - 0.082],
    [x + 0.198, y + 0.113, z - 0.081], [x + 0.225, y + 0.077, z - 0.082], [x + 0.229, y + 0.018, z - 0.088]], 0.003, SATIN, STEEL);
}

/** Slats are recessed from the lip. Two polished tabs run across their centre ribs. */
function vent(g: Trim, x: number, y: number, z: number, w: number, h: number): void {
  g.box(x, y, z, w, h, 0.024, SATIN, 0.009, STEEL);
  g.box(x, y, z - 0.009, w - 0.006, h - 0.006, 0.016, 0x08090b, 0.007, SOFT);
  for (let i = -2; i <= 2; i++) g.box(x, y + i * h * 0.142, z - 0.018, w - 0.019, h * 0.051, 0.008, BEZEL, 0, SOFT, 0.21);
  for (const side of [-1, 1]) g.box(x + side * w * 0.204, y, z - 0.018, 0.003, h - 0.017, 0.005, EBONY);
  g.box(x, y, z - 0.022, 0.024, 0.009, 0.011, CHROME, 0.003, STEEL);
  g.box(x, y, z - 0.028, 0.017, 0.004, 0.003, SATIN);
}

function instrumentPanel(g: Trim, trim: Finish, x: number, y: number, z: number): void {
  // The face of the centre stack. A hazard switch between the two outlets.
  g.box(x, y - 0.135, z + 0.048, 0.336, 0.364, 0.12, trim.top, 0.027);
  for (const side of [-1, 1]) {
    vent(g, x + side * 0.082, y, z - 0.016, 0.115, 0.058);
    g.box(x + side * 0.152, y - 0.124, z - 0.01, 0.006, 0.286, 0.012, SATIN, 0.003, STEEL);
  }
  g.box(x, y, z - 0.019, 0.038, 0.04, 0.013, EBONY, 0.006);
  g.box(x, y, z - 0.024, 0.031, 0.032, 0.009, 0x81231c, 0.003);
  g.dial(x, y - 0.002, z - 0.029, 0.0115, 0.001, 0xf45642, LAMP, 0, 3);
  g.dial(x, y - 0.002, z - 0.03, 0.008, 0.001, 0x942d21, SOFT, 0, 3);
  // Double-DIN set and climate controls.
  g.box(x, y - 0.092, z - 0.017, 0.284, 0.108, 0.019, TYRE, 0.009, SOFT);
  g.box(x, y - 0.078, z - 0.027, 0.183, 0.063, 0.011, BEZEL, 0.005, SOFT);
  g.box(x, y - 0.078, z - 0.032, 0.178, 0.057, 0.005, 0x0a0e10);
  g.print(x, y - 0.078, z - 0.035, 0.175, 0.055, 0);
  for (let j = 0; j < 6; ++j) {
    g.box(x + (j - 2.5) * 0.03, y - 0.127, z - 0.026, 0.027, 0.018, 0.012, BEZEL, 0.002);
    g.print(x + (j - 2.5) * 0.03, y - 0.127, z - 0.0326, 0.018, 0.0135, 1, 6 - j);
  }
  for (const side of [-1, 1]) {
    const xc = x + side * 0.114;
    g.dial(xc, y - 0.082, z - 0.03, 0.019, 0.014, CHROME, STEEL);
    g.dial(xc, y - 0.082, z - 0.037, 0.0155, 0.004, 0x292c31);
    g.box(xc, y - 0.073, z - 0.039, 0.0018, 0.006, 0.001, trim.lamp, 0, LAMP);
    g.box(xc, y - 0.121, z - 0.027, 0.032, 0.025, 0.015, BEZEL, 0.003);
    g.print(xc, y - 0.121, z - 0.035, 0.026, 0.0195, 1, side > 0 ? 0 : 7);
  }
  g.box(x, y - 0.202, z - 0.009, 0.284, 0.099, 0.028, EBONY, 0.014);
  for (let k = -1; k < 2; ++k) {
    const xc = x + k * 0.087;
    g.dial(xc, y - 0.2, z - 0.024, 0.037, 0.016, TYRE);
    g.dial(xc, y - 0.2, z - 0.036, 0.029, 0.023, SATIN, STEEL);
    g.dial(xc, y - 0.2, z - 0.05, 0.026, 0.008, BEZEL);
    for (let t = -5; t < 6; ++t) {
      const a = t * 0.422;
      g.box(xc + 0.034 * Math.sin(a), y - 0.2 + 0.034 * Math.cos(a), z - 0.033, 0.002, 0.004, 0.002,
        k < 1 ? trim.lamp : t < 0 ? 0x6ec5f8 : 0xf35137, 0, LAMP, 0, 0, -a);
    }
    g.print(xc, y - 0.203, z - 0.0545, 0.028, 0.021, 2, 1 - k);
    g.box(xc, y - 0.182, z - 0.055, 0.003, 0.011, 0.002, trim.lamp, 0, LAMP);
  }
}

/** A spring-return selector in the centre tunnel. The two drive positions
 * share the transmission state with the cluster. */
function consoleTrim(g: Trim, trim: Finish, top: number, z: number, floor: number): void {
  const y = top - 0.354;
  const up = Math.PI / 2;
  g.box(0, (y + floor) / 2, z - 0.187, 0.252, y - floor + 0.022, 1, EBONY, 0.036);
  g.box(0, y + 0.006, z - 0.045, 0.221, 0.021, 0.609, trim.line, 0.01, trim.rail);
  // Satin surround, rubber gaiter and the inlaid lever.
  g.box(-0.012, y + 0.017, z, 0.139, 0.012, 0.219, SATIN, 0.006, STEEL);
  g.box(-0.012, y + 0.024, z, 0.127, 0.006, 0.207, TYRE, 0.003, SOFT);
  for (let i = 0; i < 3; ++i) {
    g.box(-0.027, y + 0.029 + i * 0.009, z + i * 0.003, 0.082 - i * 0.014, 0.016, 0.158 - i * 0.036, EBONY, 0.008);
  }
  g.dial(-0.027, y + 0.087, z, 0.014, 0.087, CHROME, STEEL, up);
  g.box(-0.027, y + 0.128, z, 0.06, 0.088, 0.062, trim.top, 0.029, GRAIN, -0.16);
  g.box(-0.027, y + 0.148, z, 0.062, 0.043, 0.068, SATIN, 0.021, STEEL);
  g.box(-0.027, y + 0.155, z, 0.069, 0.041, 0.077, trim.base, 0.02);
  g.box(-0.027, y + 0.172, z, 0.034, 0.009, 0.058, trim.line, 0.004, trim.rail);
  g.box(0.032, y + 0.028, z, 0.04, 0.004, 0.163, TYRE);
  for (let i = 0; i < 4; ++i) {
    const at = z + 0.054 - i * 0.036;
    g.print(0.029, y + 0.031, at, 0.024, 0.018, 2, 3 + i, up);
    g.box(0.045, y + 0.031, at, 0.004, 0.002, 0.009, i === 1 || i === 3 ? trim.lamp : BEZEL,
      0, i === 1 ? REVERSE : i === 3 ? DRIVE : SOFT);
  }
  g.beam([0.097, y + 0.014, z - 0.248], [0.097, y + 0.052, z - 0.03], 0.034, 0.033, TYRE, 0.016);
  g.box(0.097, y + 0.053, z - 0.024, 0.021, 0.019, 0.017, CHROME, 0.007, STEEL);
  for (let i = 0; i < 2; ++i) {
    const at = z - 0.179 - i * 0.098;
    g.dial(-0.025, y + 0.018, at, 0.047, 0.009, BEZEL, SOFT, up, 28);
    g.dial(-0.025, y + 0.022, at, 0.04, 0.003, 0x060709, SOFT, up, 28);
  }
  g.box(0, y + 0.052, z - 0.496, 0.249, 0.124, 0.322, trim.base, 0.039);
  g.box(0, y + 0.112, z - 0.496, 0.246, 0.039, 0.32, trim.top, 0.018);
}

function doors(g: Trim, trim: Finish, half: number, belt: number, floor: number, start: number, stop: number, classic: boolean): void {
  for (const side of [-1, 1]) {
    const x = (inset: number) => side * (half - inset);
    const mid = (start + stop) / 2, span = stop - start;
    g.box(x(-0.014), (belt + floor) / 2 - 0.034, mid, 0.184, belt - floor + 0.1, span, trim.base, 0.037);
    g.box(x(-0.01), belt - 0.056, mid, 0.16, 0.129, span, trim.top, 0.026);
    g.box(x(0.007), belt + 0.012, mid, 0.043, 0.015, span, TYRE, 0.007);
    g.box(x(0.073), belt - 0.096, mid, 0.012, 0.039, span, trim.line, 0.004, trim.rail);
    g.box(x(0.078), belt - 0.12, mid, 0.006, 0.006, span, SATIN, 0.001, STEEL);
    g.box(x(0.098), belt - 0.252, 0.218, 0.117, 0.08, 0.326, trim.top, 0.032);
    g.box(x(0.078), belt - 0.165, 0.191, 0.034, 0.074, 0.17, TYRE, 0.017);
    g.rail([[x(0.093), belt - 0.16, 0.249], [x(0.104), belt - 0.17, 0.23], [x(0.108), belt - 0.171, 0.139]], 0.011, CHROME, STEEL);
    for (let j = 0; j < (classic ? 1 : 3); j++) {
      g.box(x(0.114), belt - 0.211, 0.216 - j * 0.042, 0.029, 0.009, 0.031, TYRE, 0.003, SOFT);
      g.box(x(0.114), belt - 0.206, 0.209 - j * 0.042, 0.012, 0.002, 0.002, CHROME);
    }
  }
}

/** The rear wheel wells sit inboard of the door panels on the coupes.
 * Close them down to the actual floor and carry the parcel shelf around them. */
function rearTrim(g: Trim, trim: Finish, half: number, belt: number, floor: number, layout: CabinLayout, pickup: boolean): void {
  const z = layout.glass[3]![0];
  const height = belt - floor + 0.079;
  const shelf = pickup ? 0.096 : layout.rearZ === null ? 0.75 : 0.45;
  g.box(0, belt - height / 2, z + 0.04, half * 2, height, 0.182, trim.base, 0.042);
  g.box(0, belt - 0.023, z + shelf / 2, half * 2, 0.065, shelf + 0.106, trim.top, 0.018);
  for (const side of [-1, 1]) {
    if (pickup) {
      // The short cab ends at the back of the seats.
      const back = layout.roof.z0 - 0.03;
      const post = -0.396;
      const run = post - back;
      g.box(side * (half - 0.065), (belt + layout.roof.y) / 2, (back + post) / 2,
        0.132, layout.roof.y - belt + 0.1, run + 0.132, trim.top, 0.027);
      g.box(side * (half - 0.035), belt + 0.03, back - 0.044, 0.185, 0.23, 0.232, trim.top, 0.029);
      continue;
    }
    g.box(side * (half - 0.049), belt - 0.002, z + 0.517, 0.189, 0.076, 1.095, trim.top, 0.026);
    g.box(side * (half - 0.099), layout.roof.y + 0.013, layout.roof.z0, 0.192, 0.072, 0.312, trim.top, 0.033);
    const end = z + (layout.rearZ === null ? 1.025 : 0.73);
    g.box(side * (half - 0.011), (belt + floor) / 2 - 0.053, (end + z) / 2, 0.398,
      height - 0.116, end - z + 0.175, EBONY, 0.133);
    g.beam([side * (half - 0.059), belt - 0.019, z + 0.045],
      [side * (half - 0.102), layout.roof.y + 0.02, layout.roof.z0 + 0.08], 0.19, 0.141, trim.top, 0.047);
    const x = side * (half - 0.347);
    g.dial(x, belt + 0.009, z + shelf * 0.52, 0.099, 0.01, EBONY, SOFT, Math.PI / 2, 28);
    g.dial(x, belt + 0.015, z + shelf * 0.52, 0.089, 0.004, BEZEL, CARBON, Math.PI / 2, 28);
  }
}

/** From a seat a few centimetres away the coarse outline of the exterior
 * blocks the bend. Pad the actual opening, with a lip under the header
 * and the door seals following the rake of the glass. */
function pillars(g: Trim, layout: CabinLayout, trim: Finish, half: number, belt: number, car: VehicleKind): void {
  const kind = likeOf(car);
  const liner = kind === 'sports' || kind === 'police' ? 0x39393e : kind === 'compact' || kind === 'pickup' ? 0xa59887 : 0x837b71;
  const top = layout.glass[1]![0];
  const roof = layout.roof;
  const { lower: [x0, y0, z0], upper: [x1, y1, z1] } = windscreenPillar(layout, half, belt);
  const back = Math.min(roof.z0, -0.64);
  const mid = (top + back) * 0.5;
  const run = top - back;
  g.box(0, roof.y + 0.074, mid, (half - 0.046) * 2, 0.129, run, liner, 0.043);
  g.box(0, roof.y + 0.049, top - 0.035, (half - 0.039) * 2, 0.098, 0.138, liner, 0.032);
  g.box(0, roof.y + 0.004, top - 0.006, (half - 0.093) * 2, 0.017, 0.071, TYRE, 0.008);
  for (const side of [-1, 1]) {
    const lower = side * x0, upper = side * x1;
    g.beam([lower, y0, z0], [upper, y1, z1], 0.098, 0.071, TYRE, 0.033, SOFT);
    g.beam([lower - side * 0.009, belt - 0.067, z0 - 0.032],
      [upper - side * 0.009, roof.y + 0.04, z1 - 0.04], 0.083, 0.074, liner, 0.034);
    g.box(lower, belt - 0.008, z0 - 0.004, 0.122, 0.101, 0.32, trim.top, 0.042, SOFT);
    g.box(upper, roof.y + 0.025, mid - 0.047, 0.12, 0.084, run, liner, 0.036);
    g.box(upper + side * 0.012, roof.y - 0.003, mid - 0.047, 0.065, 0.025, run, TYRE, 0.011);
    const pillar = Math.min(-0.406, roof.z0 + 0.404);
    g.beam([lower, belt - 0.052, pillar], [upper, roof.y + 0.03, pillar - 0.035], 0.109, 0.111, liner, 0.032);
    // The hatch has a short fixed quarter light behind its front door.
    if (kind === 'compact') g.beam([lower, belt - 0.027, -0.3064], [upper, roof.y + 0.016, -0.3064], 0.024, 0.041, TYRE, 0.01, SOFT);
    // Visors folded flat against the headlining, with pivot feet and a clip.
    const x = side * layout.seatX;
    g.box(x, roof.y + 0.005, top - 0.121, 0.37, 0.037, 0.174, liner, 0.017);
    g.box(x - 0.133 * side, roof.y - 0.018, top - 0.086, 0.024, 0.021, 0.06, trim.top, 0.007);
    g.box(x + 0.156 * side, roof.y - 0.013, top - 0.086, 0.041, 0.021, 0.061, trim.top, 0.009);
  }
}

export class DriverDash {
  readonly group = new THREE.Group();
  private readonly tuner: DriverRadio;
  private readonly panel: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(kind: VehicleKind, layout: CabinLayout, at: THREE.Vector3) {
    const g = new Trim();
    const trim = cabinTrim(kind);
    const m = carModel(kind);
    const half = m?.cabinHalf ?? layout.seatX * 1.82;
    const belt = m?.beltY ?? layout.floor;
    const w = layout.wheel;
    const foot = layout.glass[0]![0];
    // Retain the rear window surround from the original body.
    if (m) g.include(m.fine.liner, trim.top, GRAIN, undefined, (p, i) =>
      p.getZ(i) < -0.59 && p.getZ(i + 1) < -0.59 && p.getZ(i + 2) < -0.59);
    driverSeats(g, kind, layout, half, belt, trim.base);
    pillars(g, layout, trim, half, belt, kind);
    const rear = layout.glass[3]![0] - 0.04;
    const look = likeOf(kind);
    const floor = look === 'sports' ? 0.105 : look === 'muscle' ? 0.16 : look === 'pickup' || look === 'police' ? 0.3 : 0.2;
    const step = layout.frontZ + 0.36;
    g.box(0, floor - 0.045, (rear + foot) * 0.5, half * 2, 0.09, foot - rear + 0.22, TYRE);
    g.box(0, (layout.footwell + floor) / 2 - 0.021, (step + foot) / 2, half * 2, layout.footwell - floor, foot - step, EBONY, 0.035);
    doors(g, trim, half, belt, floor, rear, foot - 0.071, look === 'muscle');
    rearTrim(g, trim, half, belt, floor, layout, look === 'pickup');
    const top = Math.max(w.y + 0.048, belt + 0.033);
    const z = at.z + 0.032;
    const edge = z - 0.112;
    g.box(0, top - 0.452, z + 0.122, half * 2.09, 0.841, 0.235, EBONY);
    // A curved shelf up to the bottom of the windscreen, swept down the passenger side.
    g.wrap(-half, half, [[top - 0.139, z], [top - 0.016, z], [top - 0.006, z + 0.008],
      [top - 0.002, z + 0.022], [top - 0.003, z + 0.07], [belt, foot + 0.041], [belt - 0.071, foot + 0.069]], trim.top, GRAIN, 0.079);
    const end = at.x - 0.225;
    g.wrap(-half, end, [[top - 0.5, z + 0.04], [top - 0.167, edge + 0.027], [top - 0.067, edge],
      [top - 0.031, edge], [top - 0.01, edge + 0.013], [top, edge + 0.044], [top - 0.001, z + 0.064]], trim.top, GRAIN, 0.061);
    g.wrap(-half, end, [[top - 0.124, edge + 0.007], [top - 0.071, edge - 0.005]], trim.line, trim.rail, 0.061);
    g.wrap(-half, end, [[top - 0.131, edge + 0.008], [top - 0.125, edge + 0.005]], SATIN, STEEL, 0.061);
    g.box(-0.396, top - 0.222, edge + 0.043, 0.43, 0.164, 0.05, trim.base, 0.022, GRAIN, -0.16);
    g.box(-0.4, top - 0.176, edge + 0.009, 0.135, 0.023, 0.017, EBONY, 0.008);
    g.box(-0.4, top - 0.169, edge, 0.111, 0.01, 0.007, SATIN, 0.003, STEEL);
    for (const side of [-1, 1]) {
      const width = side === 1 ? Math.min(0.2, half - at.x - 0.192) : 0.2;
      const x = side * (half - width / 2 + 0.003);
      g.box(x, top - 0.153, edge + 0.051, width, 0.292, 0.188, trim.top, 0.027);
      vent(g, x, top - 0.063, edge - 0.045, 0.094, 0.076);
      if (side === 1) {
        g.box(x, top - 0.151, edge - 0.047, 0.106, 0.061, 0.012, EBONY, 0.006);
        g.dial(x, top - 0.151, edge - 0.06, 0.021, 0.024, BEZEL);
        g.box(x, top - 0.144, edge - 0.073, 0.002, 0.014, 0.002, trim.lamp, 0, LAMP);
      }
    }
    instrumentHood(g, trim, at);
    instrumentPanel(g, trim, 0, top - 0.048, edge - 0.022);
    // The steering column passes below the instruments. Two stalks sit behind the rotating wheel.
    g.dial(w.x, w.y - 0.089, w.z + 0.175, 0.049, 0.343, EBONY, SOFT, w.tilt);
    g.dial(w.x, w.y - 0.039, w.z + 0.082, 0.038, 0.136, TYRE, SOFT, w.tilt);
    for (const sd of [-1, 1]) {
      g.rail([[w.x, w.y - 0.046, w.z + 0.126], [w.x + sd * 0.112, w.y - 0.032, w.z + 0.113],
        [w.x + sd * 0.193, w.y - 0.028, w.z + 0.082]], 0.009, TYRE);
      g.box(w.x + sd * 0.18, w.y - 0.027, w.z + 0.087, 0.075, 0.03, 0.031, BEZEL, 0.01, GRAIN, 0, sd * 0.35);
      for (let i = 0; i < 3; ++i) g.box(w.x + sd * (0.19 - i * 0.01), w.y - 0.025, w.z + 0.066 + i * 0.003, 0.002, 0.008, 0.002, CHROME);
    }
    consoleTrim(g, trim, top, w.z - 0.013, floor);
    this.tuner = new DriverRadio(trim.lamp);
    this.panel = new THREE.Mesh(g.build(), trimMaterial(this.tuner.texture));
    this.panel.name = 'driver-trim';
    this.group.add(this.panel);
  }

  sync(night: number, station: string, reverse: boolean, key?: THREE.Vector3): void {
    this.tuner.sync(station);
    this.panel.material.uniforms.reverse!.value = reverse;
    if (key) this.panel.material.uniforms.key!.value.copy(key);
    this.panel.material.uniforms.night!.value = night;
  }

  dispose(): void {
    this.tuner.dispose();
    this.panel.geometry.dispose();
    this.panel.material.dispose();
  }
}
