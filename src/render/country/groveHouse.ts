// Grove House, the second stop on Nell's round. Measure from the west
// corner so the post box, lintel and glass share one opening at every LOD.
import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import { makeBrain } from '../../sim/brains';
import { Character } from '../../sim/entities';
import { mailState, type MailState } from '../../sim/letters/state';
import type { ViewState } from '../../sim/viewState';
import { CURB_H } from '../../world/constants';
import { GROVE_HOUSE } from '../../world/country/mailRound';
import { frameAt } from '../../world/frame';
import { GeoBuilder, type RGB } from '../geo';
import { block, face, strut, type V } from '../setPieceModels';
import type { Camera } from './index';

export const GROVE_GLASS = { left: 2, right: 7.38, sill: 0.78, head: 3.17 };
const { minX: X, maxZ: Z } = GROVE_HOUSE;
const { left, right, sill, head } = GROVE_GLASS;
const white: RGB = [1, 1, 1], cream: RGB = [0.86, 0.717, 0.448], gold: RGB = [0.8, 0.397, 0.105];
const spruce: RGB = [0.019, 0.104, 0.087], pine: RGB = [0.045, 0.231, 0.173], black: RGB = [0.015, 0.023, 0.022];
const mahogany: RGB = [0.226, 0.065, 0.022], cedar: RGB = [0.53, 0.222, 0.091];

interface Enamel {
  solid: number[];
  paper: number[];
  uv: (x: number, y: number, w: number, h: number) => number[];
}

// In the blank under POST on the sheet of enamel signs. Green cupboards,
// a penny-tile backsplash, a rail of pans and the kitchen clock.
export function paintGrove(c: CanvasRenderingContext2D): void {
  c.save();
  c.translate(768, 120);
  const rect = (x: number, y: number, w: number, h: number, colour: string) => {
    c.fillStyle = colour;
    c.fillRect(x, y, w, h);
  };
  const disc = (x: number, y: number, r: number, colour: string) => {
    c.fillStyle = colour;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };
  const dark = '#361e1a', gilt = '#e6a549', light = '#ffebaf';
  rect(0, 0, 192, 88, '#cd743f');
  rect(0, 36, 192, 52, '#a9673d');
  for (let j = 0; j < 8; j++) for (let i = 0; i < 19; i++)
    rect(11 * i - (j % 2) * 5.5, 38 + j * 5, 10, 4, (i + j) % 7 ? '#ffe09c' : '#f4bc76');
  for (const x of [1, 23, 45, 121, 143, 165]) {
    rect(x, 5, 23, 41, '#83532d');
    rect(x, 6, 22, 36, '#353f30');
    rect(x + 1, 6, 20, 35, '#839661');
    rect(x + 3, 9, 16, 28, '#adb77b');
    rect(x + 3, 9, 16, 27, '#374e36');
    rect(x + 4, 11, 15, 25, '#6a824f');
    disc(x + (x % 4 === 1 ? 18 : 4), 37, 1.5, dark);
    disc(x + (x % 4 === 1 ? 18 : 4), 36, 1, gilt);
  }
  rect(0, 41, 68, 3, '#5b2d1e');
  rect(121, 41, 68, 3, '#5b2d1e');
  disc(94, 25, 12, dark);
  disc(94, 24, 11, gilt);
  disc(94, 24, 9, light);
  rect(93, 17, 1.5, 8, dark);
  rect(93, 24, 6, 1.5, dark);
  rect(66, 40, 56, 2, dark);
  for (const [x, r] of [[77, 6], [94, 8], [111, 5]] as const) {
    rect(x - 1, 40, 2, 16, dark);
    disc(x, 55, r, '#742e1d');
    disc(x + 1, 55, r - 1, '#ca5627');
    disc(x + 2, 53, 2, '#ffb350');
  }
  const shade = c.createRadialGradient(99, 63, 16, 99, 53, 97);
  shade.addColorStop(0, 'rgba(50, 10, 8, 0)');
  shade.addColorStop(1, 'rgba(35, 8, 6, .79)');
  c.fillStyle = shade;
  c.fillRect(0, 0, 192, 88);

  // A small repeating print on the pleated cloth.
  rect(192, 0, 64, 88, '#df6036');
  for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) {
    const x = 201 + i * 19 + (j % 2) * 7, y = 9 + j * 16;
    for (const d of [-2, 2]) {
      disc(x, y + d, 1.35, light);
      disc(x + d, y, 1.35, light);
    }
    disc(x, y, 1, dark);
  }
  for (const y of [7, 78]) rect(192, y, 64, 2, gilt);
  rect(0, 88, 256, 48, '#103738');
  c.font = 'bold 26px serif';
  c.textAlign = 'center';
  c.fillStyle = light;
  c.fillText('GROVE HOUSE', 128, 121, 203);
  for (const x of [17, 239]) disc(x, 112, 3, gilt);
  for (const y of [94, 129]) rect(9, y, 238, 1.5, gilt);
  c.restore();
}

function boxes(g: GeoBuilder, solid: number[]) {
  return (l: number, b: number, z: number, r: number, t: number, front: number, color: RGB, skip = '') =>
    block(g, l, b, z, r, t, front, color, solid, skip);
}

function front(g: GeoBuilder, l: number, b: number, r: number, t: number, z: number, tint: RGB, uv: number[]) {
  g.quad(l, b, z, r, b, z, r, t, z, l, t, z, uv, tint);
}

// In the same batch as the enamel letterboxes. The canopy's cheek faces a
// rider arriving from the east. Leave the full width of the box unobstructed.
function frontage(g: GeoBuilder, { solid, uv }: Enamel) {
  const box = boxes(g, solid);
  g.seed = 0.08;
  for (const u of [left, right]) box(u - 0.07, sill, -0.18, u + 0.07, head, 0.09, spruce, 'yY');
  box(left - 0.12, sill - 0.08, -0.19, right + 0.1, sill + 0.025, 0.17, cream, 'z');
  box(left - 0.09, head - 0.064, -0.19, right + 0.07, head + 0.084, 0.13, spruce, 'z');
  for (const y of [sill + 0.026, 2.61, head - 0.103])
    box(left, y, 0.025, right, y + 0.054, 0.1, cream, 'z');
  for (const u of [left + 0.075, 2.91, 7.068, right - 0.075, 3.72, 4.55, 5.36, 6.17])
    box(u - 0.023, u > 3 && u < 6.9 ? 2.66 : sill + 0.074, 0.026, u + 0.023, head - 0.08, 0.092, cream, 'zyY');

  // A glazed fir-tree panel repeats the little grove cast on the mail box.
  box(8.18, CURB_H, -0.01, 10.59, 2.88, 0.066, black, 'zyY');
  box(8.74, CURB_H, 0.066, 10.03, 2.7, 0.084, spruce, 'zyY');
  for (const x of [8.23, 8.73, 10.04, 10.54]) {
    box(x - 0.05, CURB_H, 0.052, x + 0.05, 2.8, 0.146, pine, 'zyY');
    box(x - 0.018, CURB_H, 0.146, x + 0.018, 2.8, 0.153, spruce, 'zyY');
  }
  for (const x of [8.48, 10.29]) {
    g.seed = 0.73;
    front(g, x - 0.19, 0.47, x + 0.19, 2.59, 0.074, [0.78, 0.466, 0.148], solid);
    g.seed = 0.12;
    for (const y of [0.7, 1.49, 2.29]) box(x - 0.2, y, 0.072, x + 0.2, y + 0.04, 0.125, spruce, 'xzX');
    box(x - 0.014, 0.47, 0.075, x + 0.014, 2.59, 0.111, spruce, 'zyY');
  }
  for (const x of [8.91, 9.41]) {
    box(x, 0.36, 0.084, x + 0.45, 1.155, 0.098, pine, 'z');
    front(g, x + 0.037, 0.407, x + 0.413, 1.108, 0.1, spruce, solid);
  }
  box(8.9, 1.235, 0.084, 9.87, 2.56, 0.108, gold, 'z');
  g.seed = 0.64;
  front(g, 8.925, 1.26, 9.845, 2.535, 0.11, cream, uv(299, 56, 170, 146));
  g.seed = 0.2;
  box(8.827, 1.036, 0.082, 8.91, 1.326, 0.115, gold, 'z');
  box(8.856, 1.215, 0.106, 8.888, 1.258, 0.215, gold);
  box(8.849, 1.214, 0.204, 9.068, 1.26, 0.241, gold);
  const label = uv(768, 208, 256, 48);
  for (const x of [8.235, 10.54])
    strut(g, [x, 2.994, 1.06], [x, 3.873, 0.01], 0.036, gold, solid);
  box(7.464, 2.79, 0, 10.76, 3.105, 1.311, spruce, 'z');
  box(7.445, 3.105, 0, 10.78, 3.154, 1.336, pine, 'z');
  box(7.455, 2.791, 0, 10.769, 2.816, 1.325, gold, 'z');
  g.seed = 0.91;
  front(g, 8.064, 2.82, 10.16, 3.099, 1.314, white, label);
  face(g, [10.763, 2.84, 1.288], [10.763, 2.84, 0.022], [10.763, 3.072, 0.022], [10.763, 3.072, 1.288],
    [1, 0, 0], white, label);
  g.seed = 2.4;
  for (const u of [7.942, 10.21]) box(u - 0.144, 2.761, 0.54, u + 0.144, 2.792, 0.711, cream, 'Y');
  g.stand(frameAt(0, 0, X, Z, 0));
}

/** A turned shade, a cup or a pot with a painted highlight on the lamp side. */
function vessel(g: GeoBuilder, solid: number[], x: number, y: number, z: number,
  profile: readonly (readonly [number, number])[], color: RGB, facets = 12) {
  for (let i = 0; i < facets; i++) {
    const a = 2 * Math.PI * i / facets, b = 2 * Math.PI * (i + 1) / facets;
    const p = (r: number, h: number, angle: number): V => [x + r * Math.sin(angle), y + h, z + r * Math.cos(angle)];
    const k = 0.39 + 0.61 * Math.max(0, Math.cos(a + 0.52));
    for (let j = 1; j < profile.length; j++) {
      const [r, h] = profile[j - 1]!, [s, t] = profile[j]!;
      const l = k * (t === h ? 0.5 : 1);
      g.quad(...p(r, h, a), ...p(r, h, b), ...p(s, t, b), ...p(s, t, a), solid, [color[0] * l, color[1] * l, color[2] * l]);
    }
  }
}

// The folds go all the way through the cloth. Gather the top and let the
// hem fan out, so at a shallow angle we still see the red concertina edge.
function curtain(g: GeoBuilder, x: number, width: number, folds: number, { uv }: Enamel) {
  const print = uv(192 + 768, 120, 64, 88);
  const point = (i: number, top: boolean): V => {
    const angle = i * Math.PI / 2;
    const t = i / (4 * folds);
    return [x + t * width * (top ? 0.952 : 1), top ? 2.918 : 0.869 + 0.021 * Math.cos(angle),
      -0.064 + (top ? 0.028 : 0.047) * Math.sin(angle)];
  };
  for (let i = 0; i < folds * 4; i++) {
    const light = [0.83, 0.61, 0.32, 0.51][i % 4]!;
    const l = print[0]! + (print[2]! - print[0]!) * (i % 8) / 8;
    const r = l + (print[2]! - print[0]!) / 8;
    face(g, point(i, false), point(i + 1, false), point(i + 1, true), point(i, true), [0, 0, 1],
      [light, light, light], [l, print[1]!, r, print[1]!, r, print[5]!, l, print[5]!]);
  }
}

function kitchen({ solid, uv }: Enamel) {
  const g = new GeoBuilder(true);
  const box = boxes(g, solid);
  const back = -2.063;
  front(g, left, 0.14, right, 3.31, back, [0.135, 0.061, 0.023], solid);
  front(g, left, 0.665, right, 3.284, back + 0.01, [0.637, 0.457, 0.337], uv(768, 120, 192, 88));
  for (const u of [left, right]) {
    face(g, [u, 0.14, 0], [u, 0.14, back], [u, 3.31, back], [u, 3.31, 0],
      [u === left ? 1 : -1, 0, 0], [0.108, 0.041, 0.021], solid);
  }
  for (const y of [0.14, 3.31])
    face(g, [left, y, 0], [right, y, 0], [right, y, back], [left, y, back],
      [0, y < 1 ? 1 : -1, 0], [0.102, 0.049, 0.032], solid);
  box(left, 0.15, -2.01, right, 1.027, -1.536, [0.08, 0.061, 0.033], 'xyzXY');
  box(left, 1.027, -2.01, right, 1.087, -1.477, cedar, 'xyzX');
  for (const u of [left, 5.406]) box(u, 1.989, -2.041, u + 1.969, 2.041, -1.826, mahogany, 'zY');
  // Stacked saucers, tea caddies and a little red kettle on the worktop.
  for (const [x, color, h] of [[2.91, spruce, 0.238], [3.13, gold, 0.173], [3.33, mahogany, 0.186]] as const) {
    vessel(g, solid, x, 1.087, -1.71, [[0.082, 0], [0.082, h], [0.094, h], [0.094, h + 0.021], [0.003, h + 0.021]], color, 8);
    front(g, x - 0.039, 1.133, x + 0.039, 1.217, -1.625, cream, solid);
  }
  for (let i = 0; i < 4; i++) vessel(g, solid, 5.73, 1.087 + i * 0.034, -1.774,
    [[0.095, 0], [0.142, 0.038], [0.003, 0.038]], [0.74, 0.541, 0.37], 10);
  vessel(g, solid, 4.81, 1.087, -1.703, [[0.131, 0], [0.184, 0.11], [0.128, 0.24], [0.03, 0.267]], [0.83, 0.068, 0.016]);
  for (const d of [-1, 1]) strut(g, [4.81 + d * 0.144, 1.274, -1.703], [4.81 + d * 0.08, 1.49, -1.703], 0.025, black, solid);
  box(4.717, 1.472, -1.73, 4.903, 1.509, -1.683, black);
  strut(g, [4.666, 1.193, -1.703], [4.551, 1.326, -1.703], 0.072, cedar, solid);

  // A ribbed pendant, amber at the lip, with a tiny brass pull.
  const lamp = 5.227;
  box(lamp - 0.011, 2.474, -0.632, lamp + 0.011, 3.32, -0.61, black, 'yY');
  vessel(g, solid, lamp, 2.086, -0.621, [[0.301, 0], [0.292, 0.034], [0.119, 0.34], [0.061, 0.399]], [2.63, 1.235, 0.32], 18);
  vessel(g, solid, lamp, 2.072, -0.621, [[0.004, 0], [0.307, 0], [0.307, 0.028]], [4.57, 2.773, 0.876], 18);
  vessel(g, solid, lamp, 2.46, -0.621, [[0.067, 0], [0.055, 0.059], [0.012, 0.101]], gold);
  strut(g, [5.42, 2.086, -0.509], [5.42, 1.814, -0.509], 0.006, gold, solid);
  box(5.403, 1.78, -0.526, 5.437, 1.823, -0.492, gold);
  // Oak table, cotton runner, porcelain cup and the letter rack.
  box(5.084, 0.906, -1.025, 6.927, 0.984, -0.168, [0.32, 0.084, 0.03], 'z');
  box(5.071, 0.97, -1.04, 6.933, 1.001, -0.16, cedar, 'zy');
  box(5.339, 0.69, -0.172, 5.81, 1.007, -0.146, cream, 'zy');
  box(5.339, 1.001, -1.007, 5.81, 1.007, -0.169, cream, 'zyZ');
  for (const x of [5.19, 6.781]) box(x - 0.04, 0.14, -0.343, x + 0.04, 0.914, -0.261, mahogany, 'zyY');
  vessel(g, solid, 5.59, 1.008, -0.364, [[0.061, 0], [0.084, 0.14], [0.074, 0.14], [0.058, 0.034]], [0.095, 0.417, 0.432]);
  strut(g, [5.532, 1.126, -0.364], [5.451, 1.106, -0.364], 0.021, pine, solid);
  strut(g, [5.451, 1.106, -0.364], [5.52, 1.037, -0.364], 0.021, pine, solid);
  box(5.955, 1.002, -0.644, 6.636, 1.098, -0.331, mahogany, 'y');
  box(5.976, 1.07, -0.563, 6.625, 1.289, -0.549, cedar, 'y');
  box(5.957, 1.063, -0.333, 6.635, 1.077, -0.325, gold, 'y');
  front(g, 6.237, 1.092, 6.571, 1.301, -0.53, [0.55, 0.43, 0.381], solid);

  // Broad leaves on a glazed planter by the other casement.
  box(2.14, 0.16, -0.91, 3.531, 0.993, -0.263, cedar, 'zy');
  vessel(g, solid, 3.296, 0.993, -0.526, [[0.138, 0], [0.188, 0.249], [0.2, 0.249], [0.2, 0.317], [0.003, 0.317]], pine);
  for (let i = 0; i < 14; i++) {
    const x = 3.296, a = i * 2.4, w = 0.238 + i * 0.023;
    const t = x + w * Math.cos(a), z = -0.487 + 0.221 * Math.sin(a), y = 2.113 - 0.051 * i;
    const mid = (x + t) / 2, v: V = [t, y, z];
    strut(g, [x, 1.302, -0.52], [mid, y - 0.066, z], 0.009, pine, solid, false);
    const u = i % 2 ? 0.9 : 0.47;
    face(g, [mid, y - 0.084, z], [t, y - 0.163, z - 0.034], v, [mid, y + 0.067, z + 0.03],
      [0, 0, 1], [0.185 * u, 0.374 * u, 0.057 * u], solid);
  }
  box(left, 2.921, -0.089, right, 2.945, -0.034, gold, 'z');
  return g;
}

/** Only drawn, like a streetcar passenger. She is inside the solid shell
 * of the house, never in the simulation or taken from the pedestrian pool.
 * Use the existing delivery record, including when the round is paused. */
export class GroveWindow {
  readonly room = new THREE.Group();
  private readonly shade: THREE.MeshBasicMaterial;
  private readonly drape: THREE.Mesh;
  private readonly letter: THREE.Mesh;
  private readonly lady = new Character(0x3fffffff, 'civilian', X + 4.24, CURB_H, Z - 0.436,
    { skin: 0xffcb9f, hair: 0xc6b7a6, shirt: 0x198a80, pants: 0x42343d, hat: 0, height: 1, build: 1.05, wear: 'shirt' });
  private readonly people: Character[] = [];
  private record?: MailState;
  private delivered = false;
  private when = -Infinity;

  constructor(g: GeoBuilder, map: THREE.Texture, sheet: Enamel) {
    frontage(g, sheet);
    this.lady.woman = true;
    this.lady.brain = makeBrain('browse');
    this.lady.brain.indoors = true;
    this.shade = new THREE.MeshBasicMaterial({ vertexColors: true, map });
    const room = kitchen(sheet);
    curtain(room, left - 0.054, 0.692, 5, sheet);
    const drape = new GeoBuilder(true);
    curtain(drape, 0, -2.49, 12, sheet);
    this.drape = new THREE.Mesh(drape.build(), this.shade);
    this.drape.position.x = right + 0.012;
    this.drape.name = 'grove-curtain';
    const letter = new GeoBuilder(true);
    front(letter, -0.173, 0, 0.173, 0.227, 0, [1.24, 1.09, 0.842], sheet.paper);
    this.letter = new THREE.Mesh(letter.build(), this.shade);
    this.letter.rotation.set(-0.27, 0.18, 0.07);
    this.letter.name = 'grove-letter';
    this.room.name = 'grove-house';
    this.room.position.set(X, 0, Z);
    this.room.add(new THREE.Mesh(room.build(), this.shade), this.drape, this.letter);
    this.room.visible = false;
  }

  residents(people: readonly Character[], sim: ViewState, eye: Camera): readonly Character[] {
    const dx = eye.x - this.lady.pos.x, dz = eye.z - Z;
    this.people.length = 0;
    this.room.visible = dz >= 0 && dz < 185 && Math.abs(dx) < 185;
    if (!this.room.visible) return people;
    const mail = mailState(sim);
    const delivered = !!mail && ((mail.stage === 'round' && mail.delivery > 1) ||
      mail.stage === 'base' || mail.stage === 'summit' || mail.stage === 'decide' || mail.stage === 'sent' || mail.stage === 'kept');
    // A visit from an existing save is already settled. Only play the
    // reaction as the envelope goes through her own slot.
    if (mail !== this.record) this.when = -Infinity;
    else if (delivered && !this.delivered) this.when = sim.time;
    this.record = mail;
    this.delivered = delivered;
    const t = delivered ? sim.time - this.when : -1;
    const open = smoothstep(0.19, 1.38, t);
    this.drape.scale.x = 1 - 0.811 * open;
    this.shade.color.setScalar(0.67 + 0.408 * open);
    this.letter.visible = t > 0.77;
    if (this.letter.visible)
      this.letter.position.set(6.214 + 1.02 * (1 - smoothstep(0.76, 1.36, t)), 1.093, -0.391);
    if (dx * dx + dz * dz + (eye.y - 1.7) ** 2 > 38 ** 2) return people;

    const c = this.lady;
    c.heading = -0.341 + 1.446 * smoothstep(0, 0.679, t) - 0.457 * smoothstep(2.4, 3.48, t) + 0.113 * Math.sin(sim.time * 0.55);
    c.regard = t > 0.398 && t < 2.45 ? sim.players[0]!.character : null;
    c.act = t > 2.49 && t < 10.24 ? 'call' : 'none';
    for (const person of people) this.people.push(person);
    this.people.push(c);
    return this.people;
  }
}
