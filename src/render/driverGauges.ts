// A self-lit binnacle in the driver's view. One printed face and one overlay of
// moving pointers, LCD segments and telltales share a single, immutable atlas.
import * as THREE from 'three';
import { driveParams, type DriveParams } from '../audio/vehicleProfiles';
import { clamp01 } from '../core/math';
import type { Vehicle } from '../sim/entities';
import { fullRange, LOW_ENERGY } from '../sim/energy';
import { lampsLit } from '../sim/lamps';
import { likeOf, VEHICLE_SPECS, engineProfileOf, type VehicleKind } from '../sim/specs';
import type { TurnSignals } from './vehicleSignals';

interface Finish {
  scale: number;
  tach: number;
  speed: number;
  sweep: number;
  ink: string;
  metal: string;
  accent: string;
  lcd: string;
  pointer: string;
  badge: string;
}

const sedan: Finish = {
  scale: 180, tach: 54, speed: 55, sweep: 124, ink: '#fff6dc', metal: '#d6c598',
  accent: '#e6c381', lcd: '#afffdb', pointer: '#ff6739', badge: 'V E L O R A',
};
/** The name on a car's dials. */
const engraved = (car: VehicleKind): string => VEHICLE_SPECS[car].name.toUpperCase();

const trim: Partial<Record<VehicleKind, Finish>> = {
  sedan,
  taxi: {
    ...sedan, ink: '#fffdf0', metal: '#b4aba1', accent: '#ffbe18', lcd: '#ffd346', badge: 'AZUR CAB',
  },
  compact: {
    scale: 160, tach: 49, speed: 57, sweep: 122, ink: '#efffff', metal: '#b3c8c9',
    accent: '#58ddcc', lcd: '#93fff6', pointer: '#48fbeb', badge: 'P I P',
  },
  muscle: {
    scale: 220, tach: 56, speed: 56, sweep: 132, ink: '#fff0ce', metal: '#efd6b3',
    accent: '#ff8538', lcd: '#ffb04d', pointer: '#ff5324', badge: 'T H U N D E R H O O F',
  },
  sports: {
    scale: 240, tach: 56, speed: 52, sweep: 141, ink: '#fff9f4', metal: '#9097a4',
    accent: '#ff463b', lcd: '#e6faff', pointer: '#ff2934', badge: 'NIGHTJAR  GT',
  },
  police: {
    scale: 220, tach: 52, speed: 56, sweep: 130, ink: '#e9f8ff', metal: '#a4b8c7',
    accent: '#8cd0ff', lcd: '#c1f4ff', pointer: '#ff5528', badge: 'P A T R O L',
  },
  pickup: {
    scale: 160, tach: 53, speed: 54, sweep: 116, ink: '#ffecd5', metal: '#bec4c9',
    accent: '#dfa573', lcd: '#ffc777', pointer: '#ff7336', badge: 'DUSTRUNNER',
  },
};

// Work in millimetres from the centre as seen by the driver, right and up.
// The fascia takes the upper left of the sheet. The rest is for the moving parts.
const W = 512, H = 256, CX = 219, CY = 81;
// Looking slightly inboard of the column, the wheel frames a point this
// far to the left of the housing. Keep the LCD in the open part of the rim.
const OFFSET = -17;
const TAU = 2 * Math.PI;
type Paint = CanvasRenderingContext2D;

interface Dial {
  x: number;
  y: number;
  r: number;
  sweep: number;
  max: number;
  redline: number;
}

function angle(dial: Dial, value: number): number {
  return (2 * clamp01(value / dial.max) - 1) * dial.sweep;
}

function label(c: Paint, text: string, x: number, y: number, size: number, width: number, ink: string, font = 'Rajdhani, sans-serif') {
  c.font = '700 ' + size + 'px ' + font;
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.fillStyle = ink;
  c.fillText(text, x, y, width);
}

function box(c: Paint, x: number, y: number, w: number, h: number, radius: number, fill: string | CanvasGradient) {
  c.beginPath();
  c.roundRect(x - w / 2, y - h / 2, w, h, radius);
  c.fillStyle = fill;
  c.fill();
}

function disk(c: Paint, x: number, y: number, r: number, fill: string | CanvasGradient) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}

function arc(c: Paint, r: number, start: number, end: number, width: number, stroke: string) {
  c.beginPath();
  c.arc(0, 0, r, start - Math.PI / 2, end - Math.PI / 2);
  c.lineWidth = width;
  c.strokeStyle = stroke;
  c.stroke();
}

function nickel(c: Paint, r: number, metal: string) {
  const g = c.createLinearGradient(-r * 0.35, -r, r * 0.35, r);
  g.addColorStop(0, '#383836');
  g.addColorStop(0.13, metal);
  g.addColorStop(0.185, '#fffcf0');
  g.addColorStop(0.34, '#929497');
  g.addColorStop(0.49, '#232931');
  g.addColorStop(0.52, '#64686a');
  g.addColorStop(0.83, metal);
  g.addColorStop(1, '#505154');
  return g;
}

function dialFace(c: Paint, dial: Dial, f: Finish, kind: VehicleKind) {
  const { x, y, r, sweep, redline, max } = dial;
  const tach = redline > 0;
  const vintage = kind === 'muscle' || kind === 'sedan';
  const race = kind === 'sports';
  const ivory = kind === 'sedan';
  const paint = ivory ? '#151417' : f.ink;
  const edge = ivory ? '#644722' : f.accent;
  const major = tach ? 1 : 20;
  const step = tach ? 0.2 : 5;
  const dark = '#090e13';
  c.save();
  c.translate(x, -y);
  const rim = nickel(c, r, f.metal);
  disk(c, 0, 0.9, r + 7, '#090b0f');
  disk(c, 0, 0, r + 5, rim);
  disk(c, 0, 0, r + 2.5, '#202027');
  disk(c, 0, 0, r + 1.5, vintage ? f.metal : '#484d50');
  const enamel = c.createRadialGradient(0, r * 0.48, 1, 0, 0, r);
  enamel.addColorStop(0, ivory ? '#efd4a3' : kind === 'compact' ? '#1c4247' : kind === 'muscle' ? '#3a2e29' : '#232b33');
  enamel.addColorStop(0.72, ivory ? '#fff5d0' : dark);
  enamel.addColorStop(1, ivory ? '#ae9361' : '#030508');
  disk(c, 0, 0, r + 0.3, enamel);
  const start = angle(dial, redline || max);
  arc(c, r - 3, -sweep, start, race ? 2.8 : 1.2, edge);
  if (tach) {
    arc(c, r - 6.5, start, sweep, 10, '#dd271a');
    arc(c, r - 2.2, start, sweep, 1.5, '#ff8969');
  }
  if (vintage) arc(c, r - 11.8, -sweep, sweep, 0.6, '#a29680');
  // Tick positions and the moving pointer use the same calibrated sweep.
  for (let i = 0; i <= Math.round(max / step); i++) {
    const value = i * step, a = angle(dial, value);
    const mark = i % Math.round(major / step) === 0;
    const length = mark ? 6.6 : 3.5;
    const ink = a > start ? f.ink : mark ? paint : edge;
    c.save();
    c.rotate(a);
    c.fillStyle = ink;
    if (kind === 'compact') disk(c, 0, 6 - r, mark ? 2.4 : 0.95, ink);
    else c.fillRect(mark ? -1 : -0.5, 3.7 - r, mark ? 2 : 1, length);
    c.restore();
    if (!mark || (!tach && max > 200 && value % 40 !== 0 && value < max)) continue;
    const track = r - (tach ? 17.5 : 20);
    const spacing = max > 200 ? 15.2 : (2 * sweep * track * major / max) * 0.83;
    const size = tach ? 13 : 11.5;
    label(c, String(Math.round(value)), Math.sin(a) * track, -Math.cos(a) * track + 0.45,
      size, tach ? 15 : Math.min(17, spacing), paint, kind === 'muscle' ? 'Georgia, serif' : 'Rajdhani, sans-serif');
  }

  arc(c, r * 0.4, -2, 2, 0.65, ivory ? '#9a855d' : '#586068');
  if (tach) {
    label(c, 'RPM', 0, 15.8, 7.1, 22, paint);
    label(c, '× 1000', 0, 22, 6.6, 24, edge);
  } else {
    label(c, 'km/h', 0, 17.5, 9, 28, paint);
    if (kind === 'police') label(c, 'PATROL', 0, 26, 6.5, 25, f.accent);
  }
  if (kind === 'muscle') {
    if (tach) label(c, 'V8', 0, 36, 12.5, 25, f.accent, 'Georgia, serif');
    else {
      c.beginPath();
      c.moveTo(1, 28);
      c.lineTo(7, 28);
      c.lineTo(1, 35);
      c.lineTo(6, 35);
      c.lineTo(-6, 46);
      c.lineTo(-1, 38);
      c.lineTo(-6, 38);
      c.fillStyle = f.accent;
      c.fill();
    }
  }
  if (kind === 'sports' && tach) label(c, 'GT', 0, 32, 10.5, 19, f.accent);
  if (kind === 'pickup') {
    for (const sign of [-1, 1]) {
      disk(c, sign * 15, 32, 2.2, rim);
      box(c, sign * 15, 32, 3.1, 0.64, 0.2, dark);
    }
  }
  // Skylight across the curved upper edge of the lens.
  const glass = c.createLinearGradient(-r * 0.18, -r, r * 0.06, r * 0.22);
  glass.addColorStop(0, 'rgba(193,226,255,0.13)');
  glass.addColorStop(0.64, 'rgba(191,213,242,0.046)');
  glass.addColorStop(0.65, 'rgba(206,231,255,0.01)');
  glass.addColorStop(1, 'rgba(191,213,242,0)');
  disk(c, 0, 0, r, glass);
  c.restore();
}

function fascia(c: Paint, f: Finish, kind: VehicleKind, rpm: Dial, speed: Dial) {
  c.save();
  c.translate(CX, CY);
  const grain = c.createLinearGradient(0, -78, 0, 78);
  grain.addColorStop(0, '#070a0d');
  grain.addColorStop(0.17, '#1e242a');
  grain.addColorStop(0.45, '#101317');
  grain.addColorStop(0.92, '#292f36');
  grain.addColorStop(1, '#0a0a0c');
  c.fillStyle = grain;
  c.fillRect(-218, -80, 436, 160);
  c.translate(OFFSET, 0);
  const panel = kind === 'pickup';
  const cab = kind === 'taxi';
  const leather = kind === 'sedan' || kind === 'muscle';
  // Low relief across the housing, from the pickup's punched steel to
  // the lacquered moulding on a muscle car and the cab's checker stripe.
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    if (panel) box(c, 121, 0, 167, 149, 6, '#30363a');
    if (leather) box(c, 152, 0, 120, 20, 2, kind === 'muscle' ? '#5d3020' : '#564639');
    for (let i = 0; i < 10; i++) {
      const w = cab ? 8 : 95;
      const u = cab ? 44 + i * 8 : 169;
      const v = cab ? -64 + 6 * (i % 2) : i * 2 - 9;
      if (cab || leather) box(c, u, v, w, cab ? 6 : 0.78, 0, cab ? f.accent : '#291d1c66');
    }
    for (const y of [-53, 53]) {
      disk(c, 194 - side * OFFSET, y, 5, '#080a0e');
      disk(c, 194 - side * OFFSET, y, 3.8, panel ? f.metal : '#40454a');
      box(c, 194 - side * OFFSET, y, 5, 1.2, 0.2, '#090c0f');
    }
    c.restore();
  }
  dialFace(c, rpm, f, kind);
  dialFace(c, speed, f, kind);
  // Inset LCD with a separate gear window.
  box(c, 0, -2, 74, 72, panel ? 3 : 7, '#555f65');
  box(c, 0, -2.5, 72, 71, panel ? 2 : 6, '#05080c');
  box(c, 0, -2, 66, 64, 3, '#101c20');
  box(c, 17.5, 18, 23, 23, 3, f.accent);
  box(c, 17.5, 18, 21, 21, 2, '#0e1215');
  label(c, 'km/h', -12.5, 18, 14, 30, f.ink);
  box(c, 0, 4, 57, 0.75, 0.2, f.accent);
  label(c, f.badge, 0, 59, 8, 61, f.accent);
  // Above the warning lenses, clear of the steering wheel's hub.
  const y = -RANGE_Y;
  box(c, 0, y, 60, 15, 3, '#070d10');
  label(c, 'km', 18, y, 11, 18, f.ink);
  c.restore();
}

// The numeral cells run 0–9 then R and D, in exactly that order for the LCD.
const DIGIT_Y = 173;
const CELL = 24;
function digits(c: Paint) {
  c.fillStyle = '#ffffff';
  const stroke = () => {
    c.beginPath();
    c.moveTo(-6.6, 0);
    c.lineTo(-4.6, -1.75);
    c.lineTo(4.6, -1.75);
    c.lineTo(6.6, 0);
    c.lineTo(4.6, 1.75);
    c.lineTo(-4.6, 1.75);
    c.fill();
  };
  for (let n = 0; n < 10; n++) {
    const mask = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111][n]!;
    for (let i = 0; i < 7; i++) {
      if (!(mask & (1 << i))) continue;
      const row = [-2, -1, 1, 2, 1, -1, 0][i]!;
      const col = [0, 1, 1, 0, -1, -1, 0][i]!;
      c.save();
      c.translate(CELL * n + 12 + col * 7, DIGIT_Y + 18 + row * 7);
      if (col) c.rotate(Math.PI / 2);
      stroke();
      c.restore();
    }
  }
  label(c, 'R', 10.5 * CELL, DIGIT_Y + 18, 39, 19, '#ffffff', 'Arial, sans-serif');
  label(c, 'D', 11.5 * CELL, DIGIT_Y + 18, 39, 19, '#ffffff', 'Arial, sans-serif');
}

// White artwork multiplied by the lens colours on the live mesh.
const LENS_X = 288;
function legends(c: Paint) {
  c.save();
  c.translate(LENS_X + 12, DIGIT_Y + 12);
  c.fillStyle = c.strokeStyle = '#ffffff';
  c.lineWidth = 2.2;
  c.lineJoin = c.lineCap = 'round';
  const path = (xy: number[], fill = false) => {
    c.beginPath();
    for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
    if (fill) c.fill();
    else c.stroke();
  };
  for (const side of [1, -1]) {
    c.save();
    c.scale(side, 1);
    path([-10, 0, 0, -8, 0, -3.3, 9, -3.3, 9, 3.3, 0, 3.3, 0, 8], true);
    c.restore();
    c.translate(CELL, 0);
  }
  // Dipped lamps
  c.beginPath();
  c.arc(2, 0, 6.8, -Math.PI / 2, Math.PI / 2);
  c.closePath();
  c.stroke();
  for (const y of [-4.4, 0, 4.4]) path([-2, y, -9, y + 2.5]);
  c.translate(CELL, 0);
  // Check engine, parking brake and flat tyre
  path([-9, -5, -5, -5, -5, -7, 4, -7, 5, -4, 7, -4, 7, -1, 10, -3, 10, 5, 7, 3, 7, 6, -3, 6, -6, 3, -9, 3, -9, -5]);
  c.translate(CELL, 0);
  arc(c, 7, 0, TAU, 1.8, '#ffffff');
  for (const side of [-1, 1]) arc(c, 10, side * Math.PI / 2 - 0.64, side * Math.PI / 2 + 0.64, 2, '#ffffff');
  label(c, 'P', 0, 0.4, 11, 9, '#ffffff', 'Arial, sans-serif');
  c.translate(CELL, 0);
  path([-6, -8, -9, -3, -9, 3, -6, 7, 6, 7, 9, 3, 9, -3, 6, -8]);
  path([0, -6, 0, 0]);
  disk(c, 0, 3.6, 1.2, '#ffffff');
  c.translate(CELL, 0);
  box(c, 0, 0, 20, 13, 4, '#ffffff');
  c.restore();
}

const NEEDLE_X = 468;
function atlas(f: Finish, kind: VehicleKind, rpm: Dial, speed: Dial): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = W * 2;
  canvas.height = H * 2;
  const c = canvas.getContext('2d')!;
  c.scale(2, 2);
  fascia(c, f, kind, rpm, speed);
  digits(c);
  legends(c);

  c.translate(NEEDLE_X, 74);
  disk(c, 0, 2.5, 11.5, '#07090cbf');
  c.beginPath();
  c.moveTo(-1.1, -58);
  c.lineTo(1.1, -58);
  c.lineTo(3.1, 12);
  c.lineTo(-3.1, 12);
  c.closePath();
  c.lineWidth = 1.6;
  c.strokeStyle = '#050509ba';
  c.stroke();
  c.fillStyle = f.pointer;
  c.fill();
  c.fillStyle = '#ffefbf';
  c.fillRect(-0.6, -57, 1.1, 53);
  disk(c, 0, 0, 9.4, '#111319');
  disk(c, 0, 0, 8.4, nickel(c, 8, f.metal));
  disk(c, 0, 0, 6.9, '#252729');
  disk(c, 0, -1.2, 5, '#383c3d');

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/** Raised bezels sample their own print. In car space +X is to the
 * driver's left and the dial faces point down −Z. */
function panel(rpm: Dial, speed: Dial) {
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const vertex = (x: number, y: number, depth: number) => {
    pos.push(-x / 1000, y / 1000, -depth / 1000);
    uv.push((CX + x) / W, 1 - (CY - y) / H);
  };
  for (const x of [-214, 214]) {
    vertex(x, -60, 0);
    vertex(x, 60, 0);
  }
  for (const x of [-196, 196]) {
    vertex(x, -78, 0);
    vertex(x, 78, 0);
  }
  index.push(0, 2, 1, 1, 2, 3, 0, 4, 2, 4, 6, 2, 1, 3, 5, 5, 3, 7);
  const n = 64;
  for (const dial of [rpm, speed]) {
    for (const [offset, depth] of [[-0.4, 1], [2, 9], [4.4, 8], [5.8, 0.5]] as const) {
      const base = pos.length / 3;
      for (let i = 0; i < n; i++) {
        const a = TAU * i / n;
        vertex(OFFSET + dial.x + Math.cos(a) * (dial.r + offset), dial.y + Math.sin(a) * (dial.r + offset), depth);
        if (offset < 0) continue;
        const p = base + i, q = base + (i + 1) % n;
        index.push(p - n, p, q, p - n, q, q - n);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  return geo;
}

const WHITE = new THREE.Color(0xffffff);
const DIM = new THREE.Color(0x303941);
const RED = new THREE.Color(0xff2b16);
const GREEN = new THREE.Color(0x50ff87);
const BLUE = new THREE.Color(0x3682ff);
const AMBER = new THREE.Color(0xffae14);

// Pointer pair, speed digits, gear, six lamps, then six shift or siren lights.
const LAMPS = 6;
const STRIP = LAMPS + 6;
const RANGE_Y = 60;

class Readout extends THREE.BufferGeometry {
  readonly range: number;
  private readonly xy: THREE.BufferAttribute;
  private readonly uv: THREE.BufferAttribute;
  private readonly tint: THREE.BufferAttribute;
  private readonly lamps: THREE.Color[] = [];

  constructor(strip: boolean, lcd: THREE.Color) {
    super();
    this.range = STRIP + (strip ? 6 : 0);
    const n = this.range + 3;
    this.xy = new THREE.BufferAttribute(new Float32Array(n * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.uv = new THREE.BufferAttribute(new Float32Array(n * 8), 2).setUsage(THREE.DynamicDrawUsage);
    this.tint = new THREE.BufferAttribute(new Float32Array(n * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.setAttribute('position', this.xy);
    this.setAttribute('uv', this.uv);
    this.setAttribute('color', this.tint);
    const indices: number[] = [];
    for (let i = 0; i < n; i++) {
      const p = 4 * i;
      indices.push(p, p + 1, p + 2, p, p + 2, p + 3);
      this.light(i, i < 2 ? WHITE : i < LAMPS ? lcd : DIM);
      if (i < 2) this.cell(i, NEEDLE_X - 14, 12, 28, 78);
      else if (i < LAMPS) {
        if (i !== 5) this.quad(i, (i - 3) * 19.5, 17.5, 21, 15, -15);
      } else if (i < STRIP) {
        const slot = i - LAMPS;
        const x = [-24, 24, 0, -21, 0, 21][slot]!;
        this.quad(i, x, slot < 3 ? 45 : -45, 18, 9, -9);
        this.cell(i, LENS_X + slot * CELL, DIGIT_Y, CELL, CELL);
      } else if (i < this.range) {
        // A bank of three either side of the range window keeps all six
        // lamps and the entire readout below the instrument hood.
        const side = i < STRIP + 3 ? -1 : 1;
        this.quad(i, (i - STRIP - 2.5) * 10 + side * 30, RANGE_Y, 10, 4.6, -4.6);
        this.cell(i, LENS_X + 6 * CELL, DIGIT_Y, CELL, CELL);
      } else {
        this.quad(i, -20 + (i - this.range) * 10, RANGE_Y, 9, 7, -7);
      }
    }
    this.setIndex(indices);
    // The two needles turn within their bezels.
    this.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.18);
  }

  private quad(i: number, x: number, y: number, w: number, top: number, bottom: number, angle = 0) {
    const c = Math.cos(angle), s = Math.sin(angle);
    for (let j = 0; j < 4; j++) {
      const dx = j === 0 || j === 3 ? -w / 2 : w / 2;
      const dy = j < 2 ? bottom : top;
      this.xy.setXYZ(i * 4 + j, -(OFFSET + x + dx * c + dy * s) / 1000, (y + dy * c - dx * s) / 1000, -0.005);
    }
  }

  private cell(i: number, x: number, y: number, w: number, h: number) {
    const left = x / W, right = (x + w) / W, top = 1 - y / H, bottom = 1 - (y + h) / H;
    const p = i * 4;
    this.uv.setXY(p, left, bottom).setXY(p + 1, right, bottom).setXY(p + 2, right, top).setXY(p + 3, left, top);
  }

  needle(i: number, d: Dial, value: number) {
    const scale = d.r / 62;
    this.quad(i, d.x, d.y, 28 * scale, 62 * scale, -16 * scale, angle(d, value));
    this.xy.needsUpdate = true;
  }

  number(i: number, value: number) {
    // A lone seven-segment 1 has no left strokes. Centre it in the gear window.
    if (i === 5) this.quad(i, value === 1 ? 13.2 : 17.5, -18, 15, 10, -10);
    this.cell(i, value * CELL, DIGIT_Y, CELL, 36);
    this.uv.needsUpdate = true;
  }

  light(i: number, color: THREE.Color) {
    if (this.lamps[i] === color) return;
    this.lamps[i] = color;
    for (let k = i * 4; k < i * 4 + 4; k++) this.tint.setXYZ(k, color.r, color.g, color.b);
    this.tint.needsUpdate = true;
  }
}

export class DriverGauges {
  readonly group = new THREE.Group();
  private readonly face: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly live: THREE.Mesh<Readout, THREE.MeshBasicMaterial>;
  private readonly map: THREE.CanvasTexture;
  private readonly rpm: Dial;
  private readonly speed: Dial;
  private readonly lcd: THREE.Color;
  private readonly engine = {} as DriveParams;
  private gear = -1;
  private kmh = -1;
  private range = -1;

  /** The kind whose dials it has (likeOf). */
  private readonly kind: VehicleKind;

  constructor(car: VehicleKind) {
    const kind = this.kind = likeOf(car);
    const own = trim[kind] ?? sedan;
    const f = car === kind ? own : { ...own, badge: [...engraved(car)].join(' ') };
    const redline = engineProfileOf(car).redlineRpm / 1000;
    const sweep = THREE.MathUtils.degToRad(f.sweep);
    this.rpm = { x: -43 - f.tach, y: -14, r: f.tach, sweep, max: Math.floor(redline) + 1, redline };
    this.speed = { x: 43 + f.speed, y: -14, r: f.speed, sweep, max: f.scale, redline: 0 };
    this.lcd = new THREE.Color(f.lcd);
    this.map = atlas(f, kind, this.rpm, this.speed);
    this.face = new THREE.Mesh(panel(this.rpm, this.speed), new THREE.MeshBasicMaterial({ map: this.map, fog: false }));
    this.live = new THREE.Mesh(new Readout(kind === 'sports' || kind === 'police', this.lcd),
      new THREE.MeshBasicMaterial({ map: this.map, vertexColors: true, transparent: true, depthWrite: false, fog: false }));
    // Stand the panel clear of the curved lip at the foot of the windscreen.
    this.face.position.z = this.live.position.z = -0.004;
    this.face.name = 'driver-instruments';
    this.live.name = 'driver-readings';
    this.group.add(this.face, this.live);
  }

  /** Use the exterior lamps' exact flash phase and the engine's audible
   * crank speed. The raw rev fraction includes clutch slip and a high idle. */
  sync(v: Vehicle, night: number, time: number, signals?: TurnSignals): void {
    const live = this.live.geometry;
    this.face.material.color.setScalar(this.kind === 'sedan' ? 1.17 - 0.83 * night : 1.56 - 0.87 * night);
    this.live.material.color.setScalar(1.92 - 0.92 * night);
    const rpm = driveParams(v, false, this.engine).rpm / 1000;
    const speed = v.speed * 3.6;
    live.needle(0, this.rpm, rpm);
    live.needle(1, this.speed, speed);
    const kmh = Math.round(speed);
    if (kmh !== this.kmh) {
      live.number(2, Math.floor(kmh / 100));
      live.number(3, Math.floor(kmh / 10) % 10);
      live.number(4, kmh % 10);
      this.kmh = kmh;
    }
    const gear = v.reversing || v.forwardSpeed < -0.5 ? 10 : v.isElectric ? 11 : v.gear;
    if (gear !== this.gear) {
      live.number(5, gear);
      live.light(5, gear === 10 ? AMBER : this.lcd);
      this.gear = gear;
    }
    const range = Math.round(v.energy * fullRange(v) / 1000);
    if (range !== this.range) {
      live.number(live.range, Math.floor(range / 100));
      live.number(live.range + 1, Math.floor(range / 10) % 10);
      live.number(live.range + 2, range % 10);
      this.range = range;
    }
    const charge = v.energy <= 0 ? RED : v.energy <= LOW_ENERGY ? AMBER : v.isElectric ? GREEN : this.lcd;
    for (let i = 0; i < 3; i++) live.light(live.range + i, charge);

    live.light(LAMPS, signals?.lit(-1, time) ? GREEN : DIM);
    live.light(LAMPS + 1, signals?.lit(1, time) ? GREEN : DIM);
    live.light(LAMPS + 2, lampsLit(v, night) ? GREEN : DIM);
    live.light(LAMPS + 3, v.burning ? RED : v.condition < 0.3 ? AMBER : DIM);
    live.light(LAMPS + 4, v.controls.handbrake ? RED : DIM);
    live.light(LAMPS + 5, v.flat.includes(true) ? AMBER : DIM);
    if (this.kind === 'sports') {
      for (let i = 0; i < 6; i++) {
        const hot = rpm / this.rpm.redline >= 0.61 + 0.065 * i;
        live.light(STRIP + i, !hot ? DIM : i < 2 ? GREEN : i < 4 ? AMBER : RED);
      }
    } else if (this.kind === 'police') {
      const on = v.siren && !v.destroyed;
      const red = Math.floor(time * 6) % 2 === 0;
      for (let i = 0; i < 6; i++) {
        const lit = on && red === (i < 3);
        live.light(STRIP + i, lit ? (red ? RED : BLUE) : DIM);
      }
    }
  }

  dispose(): void {
    this.face.geometry.dispose();
    this.face.material.dispose();
    this.live.geometry.dispose();
    this.live.material.dispose();
    this.map.dispose();
  }
}
