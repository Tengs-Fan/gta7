// Windshield rain from the driver's seat. Wipers follow the same bowed surface as the drops.
// All lengths, including the rubber's sweep, are metres along the rake.
import * as THREE from 'three';
import { clamp, damp } from '../core/math';
import type { CabinSample } from '../audio/driverCabin';
import type { Vehicle } from '../sim/entities';
import type { VehicleKind } from '../sim/specs';
import { breakPanes, PANES, PANE_FRAGMENT, PANE_PARS, panesOf } from './carGlass';
import { carModel } from './vehicleModels';
import type { CabinLayout } from './vehicleView';

const vertex = /* glsl */ `
attribute vec2 aPane;
varying vec2 glassAt;
varying vec2 vPane;
varying vec3 vPaneAt;
varying vec3 vPaneN;
void main() {
  glassAt = uv;
  vPaneAt = position;
  vPaneN = normal;
  vPane = aPane;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;

const metalFragment = /* glsl */ `
varying vec2 glassAt;
uniform vec4 uBlade[2];
uniform vec4 uAxis;
uniform vec4 uFlow;
void wiper(vec4 blade, vec2 dir, float px, inout vec2 metal) {
  vec2 p = glassAt - blade.xy;
  float along = dot(p, dir);
  float side = dot(p, vec2(dir.y, -dir.x));
  float hub = (blade.z + blade.w) * .5;

  // Flat black refill with a satin spine, end caps and a bent, tapered crank.
  if (along > -.024 && along < blade.w + .008 && abs(side) < .05) {
    float tip = max(blade.z - along, along - blade.w);
    float channel = max(abs(side) - .006, tip);
    float cap = max(abs(side) - .0073, abs(tip + .008) - .008);
    float t = clamp(along / hub, 0., 1.);
    float bend = .031 * min(4. * t, 1. - t);
    float arm = max(abs(side + bend) - mix(.009, .0045, t), max(-along, along - hub));
    float joint = max(abs(along - hub) - .026, abs(side) - .011);
    float pin = length(vec2(along - hub, side));
    float pivot = length(p);
    float dist = min(min(channel, cap), min(arm, min(joint, pivot - .019)));
    float alpha = 1. - smoothstep(-px, px, dist);
    float gloss = 1. - smoothstep(.0002, .0013 + px, abs(side - .003));
    float grey = .009 + .063 * gloss;
    if (arm < px || joint < 0.) grey = .016 + .022 * smoothstep(-.01, .005, side + bend);
    if (pin < .005 || pivot < .009) grey = .126;
    if (alpha > metal.x) metal = vec2(alpha, grey);
  }
}
void main() {
  float px = max(.00015, .44 * (fwidth(glassAt.x) + fwidth(glassAt.y)));
  vec2 metal = vec2(0.);
  wiper(uBlade[0], uAxis.xy, px, metal);
  wiper(uBlade[1], uAxis.zw, px, metal);
  if (metal.x < .002) discard;
  gl_FragColor = vec4(vec3(.90, .96, 1.) * metal.y * mix(1., .33, uFlow.w), metal.x);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const fragment = /* glsl */ `
varying vec2 glassAt;
uniform vec4 uBlade[2];    // pivot, start and end of rubber
uniform vec4 uArc[2];      // parked and raised unit vectors
uniform vec4 uMotor;       // half strokes elapsed, previous dwell, seconds per half stroke, wetness
uniform float uLastStroke; // seconds per half stroke before the last rest
uniform vec4 uFlow;        // sideways and up the glass, clock, night
uniform float uPane;       // windscreen id
uniform vec2 uSide;        // drift along doors, wetness outside the windscreen
${PANE_PARS}

// Signed distances to the ends of the swept sector. The arm is the normalised
// linear interpolation between those two directions. Its fraction at any point
// is therefore a / (a+b), with no per-pixel trig or frame history.
void sweep(vec4 blade, vec4 arc, float px, inout float age, inout float trail) {
  vec2 p = glassAt - blade.xy;
  float a = dot(p, vec2(arc.y, -arc.x));
  float b = dot(p, vec2(-arc.w, arc.z));
  if (min(a, b) < 0.) return;
  float r = length(p);
  if (r < blade.z || r > blade.w) return;
  float pass = a / (a + b);
  float now = uMotor.x;
  // Two visits per cycle, in reverse order on the return. At the start of
  // the next cycle include all the time spent parked in intermittent rain.
  float elapsed = now >= 2. - pass ? (now - (2. - pass)) * uMotor.z
                : now >= pass ? (now - pass) * uMotor.z
                : now * uMotor.z + uMotor.y + pass * uLastStroke;
  age = min(age, elapsed);
  // The lip pushes a fine line of water to its outer tip. A few thin, short-lived
  // lines of moisture stay in the path of the rubber.
  float groove = r * 87.;
  float depth = fract(floor(groove) * .618034);
  float radial = 1. - smoothstep(.0003, .0016 + px, abs(fract(groove) - (.2 + .6 * depth)) / 87.);
  float rim = 1. - smoothstep(.0008, .003 + px, blade.w - r);
  trail = max(trail, ((.014 + .038 * depth) * radial + .13 * rim) * max(0., 1. - elapsed * 2.3));
}

vec3 seeds(vec2 cell) {
  vec3 h = fract(cell.xyx * vec3(.1031, .1030, .0973));
  h += dot(h, h.yzx + 33.33);
  return fract((h.xxy + h.yzz) * h.zyx);
}

// The bead has a bright sky catch, a dark upper rim and an inverted second
// reflection along the lower edge. The larger drops run and leave thin tails.
vec2 beads(vec2 at, float scale, float since, float px, float runs, float water, vec2 drift, bool side) {
  vec2 p = at * vec2(scale, scale * (1. - .60 * runs));
  vec3 n = seeds(floor(p));
  float duration = .87 + 1.52 * n.x;
  float life = fract(uFlow.z / duration + n.y);
  // Only a *new* drop can reappear on glass that's just been wiped.
  if (life * duration > since || n.z > water) return vec2(0.);
  float growth = smoothstep(.0, .027, life) * (1. - smoothstep(.81, 1., life));
  float size = fract(n.z * 7.71);
  float rad = (.047 + .106 * size * size) * growth;
  vec2 q = (fract(p) - .5) * vec2(1., 1. + 1.5 * runs) - (.61 - runs * .28) * (n.xy - .5);
  float slide = runs * smoothstep(.12, .88, life);
  vec2 motion = drift * vec2(.17, .95) * (.32 + .68 * size);
  q -= motion * (slide - .18 * runs);
  float aa = px * scale;
  float d = length(q);
  float body = 1. - smoothstep(-aa, aa, d - rad);
  float t = clamp(-dot(q, motion) / max(.00001, dot(motion, motion)), 0., slide);
  float trail = (1. - smoothstep(.017, .033 + aa, length(q + motion * t))) * max(0., slide - .92 * t);
  if (body + trail < .003) return vec2(0.);
  vec2 lens = (side ? q.yx : q) / max(.022, rad);
  float sky = smoothstep(.06, .85, -lens.y) * .49;
  float spark = 1. - smoothstep(.08, .45 + aa * 3., length(lens - vec2(-.27, .43)));
  float edge = smoothstep(.45, .94, length(lens));
  float alpha = max(body * (.15 + .34 * edge + .41 * spark + .18 * sky), trail * .28);
  float light = (.012 + sky * 1.2 + spark * .96) * body + .41 * trail;
  return vec2(alpha, light) * growth * smoothstep(0., .055, water - n.z);
}

void main() {
  float px = max(.00015, .44 * (fwidth(glassAt.x) + fwidth(glassAt.y)));
  vec4 diffuseColor = vec4(0.);
  bool front = abs(vPane.x - uPane) < .5;
  float wet = front ? uMotor.w : uSide.y;
  if (wet > 0.) {
    float age = 100., trail = 0.;
    if (front) {
      sweep(uBlade[0], uArc[0], px, age, trail);
      sweep(uBlade[1], uArc[1], px, age, trail);
    }
    // On the doors the long axis of the streak runs towards the back of
    // the car. Smaller beads leave the wing mirrors legible at arm's length.
    bool side = abs(vPaneN.x) > .5;
    vec2 drift = front ? uFlow.xy : side ? vec2(-.86, uSide.x) : vec2(.3 * uFlow.x, -.72);
    vec2 at = side ? glassAt + vec2(.49, .24) * vPaneN.x : glassAt;
    float scale = side ? 32. : 23.;
    float night = uFlow.w;
    vec2 drops = beads(at, scale, age, px, 1., wet, drift, side);
    vec2 fine = beads(mat2(.80, .60, -.60, .80) * at, 2. * scale, age, px, 0., wet, drift, side);
    if (fine.x > drops.x) drops = fine * .92;
    float film = wet * (trail + .054 * smoothstep(.06, 2.4, age));
    vec3 hue = mix(vec3(.79, .90, 1.), vec3(.23, .32, .46), night);
    vec3 tint = hue * (film * .36 + drops.y * drops.x);
    float alpha = film + drops.x;
    diffuseColor = vec4(tint / max(alpha, .0001), side ? .78 * alpha : alpha);
  }
  // Match the actual exterior pane, including holes in torn laminated glass.
  ${PANE_FRAGMENT}
  if (diffuseColor.a < .002) discard;
  gl_FragColor = diffuseColor;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

interface Point { x: number; y: number; z: number; rise: number }

/** Find the bottom or top of the actual outline along the rake at x. */
function edge(points: Point[], x: number, upper: boolean): number {
  let h = upper ? -Infinity : Infinity;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!, b = points[i % 3 === 2 ? i - 2 : i + 1]!;
    if (a.x === b.x || x < Math.min(a.x, b.x) || x > Math.max(a.x, b.x)) continue;
    const y = a.rise + (b.rise - a.rise) * (x - a.x) / (b.x - a.x);
    h = upper ? Math.max(h, y) : Math.min(h, y);
  }
  return h;
}

/** Park along the bowed lower seal. The driver's blade has to pass the eye but
 * its tip must miss the A pillar, especially in the low sports coupe. */
function arm(points: Point[], w: number, eye: number, driver: boolean) {
  const x = driver ? Math.max(0.78 * w, eye + 0.055) : -0.128 * w;
  const y = edge(points, x, false) + 0.012;
  const end = (driver ? -0.126 : -0.89) * w;
  const parked = Math.atan2(edge(points, end, false) + 0.026 - y, x - end);
  const tip = driver ? 0.725 * w : 0.21 * w;
  // Leave the unwiped band below the header and the two folded sun visors.
  const high = edge(points, tip + 0.015, true) - 0.08;
  const length = Math.min((x - end) / Math.cos(parked), high - y);
  const raised = Math.PI / 2 + Math.asin((tip - x) / length);
  return {
    blade: new THREE.Vector4(x, y, 0.047, length),
    arc: new THREE.Vector4(-Math.cos(parked), Math.sin(parked), -Math.cos(raised), Math.sin(raised)),
  };
}

/** Driver-side seal endpoints. Mirror x for the passenger side. */
export function windscreenPillar(layout: CabinLayout, half: number, belt: number) {
  const lower: [number, number, number] = [half - 0.034, belt - 0.061, layout.glass[0]![0] - 0.094];
  const upper: [number, number, number] = [half - 0.092, layout.roof.y + 0.029, layout.glass[1]![0] - 0.032];
  return { lower, upper };
}

interface Sheet { pos: number[]; uv: number[]; normal: number[]; pane: number[] }

/** From the seat the door glass meets the new A pillar. Keep the actual pane
 * numbers (including separate quarter lights) so dents affect the right window. */
function sideWindows(out: Sheet, glass: THREE.BufferGeometry, layout: CabinLayout, frame: ReturnType<typeof windscreenPillar>) {
  const { lower, upper } = frame;
  const { lerp } = THREE.MathUtils;
  const panes = panesOf(glass);
  const post = Math.min(-0.406, layout.roof.z0 + 0.404);
  const rear = panes.findIndex(p => !p.front && Math.abs(p.at.x) < p.half.x);
  const back = panes[rear]!;
  for (const side of [-1, 1]) {
    const windows = panes.filter(p => side * p.at.x > p.half.x).sort((a, b) => b.at.z - a.at.z);
    // Split the ribbon at the original joints, snapping the nearest to the
    // padded B post. The compact has both a rear door and a quarter light.
    const cuts = windows.slice(1).map((p, i) => {
      const prev = windows[i]!;
      return (prev.at.z - prev.half.z + p.at.z + p.half.z) / 2;
    });
    let closest = 0;
    for (let i = 1; i < cuts.length; i++) {
      if (Math.abs(cuts[i]! - post) < Math.abs(cuts[closest]! - post)) closest = i;
    }
    const endAt = (i: number, t: number) => {
      if (i < 0) return lerp(lower[2], upper[2], t);
      if (i === closest) return post - 0.035 * t;
      return cuts[i] ?? back.at.z - back.half.z;
    };
    for (const [i, part] of windows.entries()) {
      const id = panes.indexOf(part) + 1;
      const corner = (u: number, t: number) => {
        const start = endAt(i - 1, t), end = endAt(i, t);
        // Tuck under the rubber strips, outside the pillar trim.
        const x = lerp(lower[0], upper[0], t) + 0.026;
        const y = lerp(lower[1], upper[1], t), z = lerp(start, end, u);
        out.pos.push(side * x, y, z);
        out.normal.push(side, 0, 0);
        out.uv.push(y, z);
        out.pane.push(id, Math.min(start - z, z - end, y - lower[1], upper[1] - y));
      };
      for (let j = 0; j < 4; j++) {
        for (let k = 0; k < 4; k++) {
          const a = (side > 0 ? k : k + 1) / 4, b = (side > 0 ? k + 1 : k) / 4;
          const t = j / 4, h = (j + 1) / 4;
          corner(a, t); corner(b, t); corner(b, h);
          corner(b, h); corner(a, h); corner(a, t);
        }
      }
    }
  }
  // The rear windscreen keeps the exact body opening and distance to its edges.
  const { y: dy, z: dz } = back.half, length = Math.hypot(dy, dz);
  const pos = glass.getAttribute('position'), pane = glass.getAttribute('aPane');
  for (let i = 0; i < pos.count; i++) {
    const id = pane.getX(i);
    if (id !== rear + 1) continue;
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    out.pos.push(x, y, z);
    out.pane.push(id, pane.getY(i));
    out.normal.push(0, dz / length, -dy / length);
    out.uv.push(x, (y * dy + z * dz) / length);
  }
}

/** The outside mesh stops short of the slimmer interior pillars. Bow the
 * measured rake back into the two seals in driverDash, with the same frame
 * points all along the sides. Keep damage on the original pane's coordinates. */
function screen(kind: VehicleKind, layout: CabinLayout) {
  const model = carModel(kind);
  const panes = model ? panesOf(model.fine.glass) : [];
  const front = panes.findIndex(p => p.front);
  const [z0, y0] = layout.glass[0]!, [z1, y1] = layout.glass[1]!;
  const length = Math.hypot(z0 - z1, y1 - y0);
  const dy = (y1 - y0) / length, dz = (z0 - z1) / length;
  const half = model?.cabinHalf ?? layout.seatX * 1.82;
  const frame = windscreenPillar(layout, half, model?.beltY ?? layout.floor);
  const { lower, upper } = frame;
  const points: Point[] = [];
  const point = (u: number, t: number): Point => {
    const bend = u * u;
    const { lerp } = THREE.MathUtils;
    const x = u * lerp(lower[0], upper[0], t);
    const y = lerp(lerp(y0 - 0.01, y1, t), lerp(lower[1], upper[1], t), bend);
    const z = lerp(lerp(z0, z1, t), lerp(lower[2], upper[2], t), bend);
    return { x, y, z, rise: (y - y0) * dy - (z - z0) * dz };
  };
  for (let i = 0; i < 6; i++) {
    for (let j = -6; j < 6; j++) {
      const a = point(j / 6, i / 6), b = point((j + 1) / 6, i / 6);
      const c = point((j + 1) / 6, (i + 1) / 6), d = point(j / 6, (i + 1) / 6);
      points.push(a, b, c, c, d, a);
    }
  }
  const w = lower[0] * 0.95;
  const left = arm(points, w, layout.wheel.x, true);
  const right = arm(points, w, layout.wheel.x, false);
  const sheet: Sheet = { pos: [], uv: [], normal: [], pane: [] };
  for (const q of points) {
    sheet.pos.push(q.x, q.y, q.z);
    sheet.uv.push(q.x, q.rise);
    sheet.normal.push(0, dz, dy);
    sheet.pane.push(front + 1, 0);
  }
  if (model) sideWindows(sheet, model.fine.glass, layout, frame);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(sheet.pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(sheet.uv, 2));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(sheet.normal, 3));
  geometry.setAttribute('aPane', new THREE.Float32BufferAttribute(sheet.pane, 2));
  return { geometry, frontCount: points.length, panes, front, dy, dz, left, right };
}

// The atmospheric pass reads scene depth. Without the blades writing their own
// depth, fog on the horizon cuts right through them. Preselect just the triangles
// crossed during each part of the stroke so this costs little even when parked.
const SECTORS = 24;

function bladeSurface({ geometry, frontCount, left, right }: ReturnType<typeof screen>) {
  const uv = geometry.getAttribute('uv');
  const indices: number[] = [], starts = [0];
  function crossed(i: number, { blade, arc }: typeof left, t: number): boolean {
    const dx = (arc.z - arc.x) / SECTORS, dy = (arc.w - arc.y) / SECTORS;
    const x = arc.x + t * dx, y = arc.y + t * dy;
    let lo = Infinity, hi = -Infinity, forward = -Infinity;
    // Before normalisation, the side of a point varies linearly between stroke
    // directions, so testing the three corners at both ends bounds the sector.
    for (let k = i; k < i + 3; k++) {
      const a = uv.getX(k) - blade.x, b = uv.getY(k) - blade.y;
      const side = a * y - b * x;
      const next = side + a * dy - b * dx;
      lo = Math.min(lo, side, next);
      hi = Math.max(hi, side, next);
      forward = Math.max(forward, a * x + b * y, a * (x + dx) + b * (y + dy));
    }
    return lo < 0.04 && hi > -0.04 && forward > -0.025;
  }
  for (let t = 0; t < SECTORS; t++) {
    for (let i = 0; i < frontCount; i += 3) {
      if (crossed(i, left, t) || crossed(i, right, t)) indices.push(i, i + 1, i + 2);
    }
    starts.push(indices.length);
  }
  const strip = new THREE.BufferGeometry();
  strip.setAttribute('position', geometry.getAttribute('position'));
  strip.setAttribute('uv', uv);
  strip.setIndex(indices);
  return { strip, starts };
}

export class DriverWindscreen {
  readonly group = new THREE.Group();
  private readonly pane;
  private readonly mesh;
  private readonly wipers;
  private readonly starts;
  private readonly hits = Array.from({ length: PANES + 1 }, () => new THREE.Vector4(0, 0, 0, 0));
  private readonly flow = new THREE.Vector4();
  private readonly side = new THREE.Vector2();
  private readonly axis = new THREE.Vector4();
  private readonly motor = new THREE.Vector4(12, 10, 0.55, 0);
  private readonly lastStroke = { value: 0.55 };
  private vehicle?: Vehicle;
  private health = -1;
  private dent = -1;
  private cracked = false;
  readonly sound: CabinSample = { stroke: 2, wet: 0, rain: 0, open: false };

  constructor(kind: VehicleKind, layout: CabinLayout) {
    const pane = this.pane = screen(kind, layout);
    const { left, right } = pane;
    const material = new THREE.ShaderMaterial({
      name: 'driver-windscreen', transparent: true, depthWrite: false, side: THREE.BackSide,
      uniforms: {
        uBlade: { value: [left.blade, right.blade] },
        uArc: { value: [left.arc, right.arc] },
        uMotor: { value: this.motor }, uLastStroke: this.lastStroke,
        uAxis: { value: this.axis }, uFlow: { value: this.flow },
        uSide: { value: this.side },
        paneHit: { value: this.hits }, uPane: { value: pane.front + 1 },
      },
      vertexShader: vertex, fragmentShader: fragment,
    });
    this.mesh = new THREE.Mesh(pane.geometry, material);
    this.mesh.name = 'driver-windscreen';
    this.mesh.renderOrder = 12;
    const { strip, starts } = bladeSurface(pane);
    this.starts = starts;
    this.wipers = new THREE.Mesh(strip, new THREE.ShaderMaterial({
      name: 'driver-wipers', transparent: true, depthWrite: true, side: THREE.BackSide,
      uniforms: material.uniforms, vertexShader: vertex, fragmentShader: metalFragment,
    }));
    this.wipers.name = 'driver-wipers';
    this.wipers.renderOrder = 11;
    this.group.add(this.wipers, this.mesh);
  }

  sync(v: Vehicle, dt: number, rain: number, night: number, time: number): void {
    const { front, panes, dy, dz, left, right } = this.pane;
    const change = this.vehicle !== v;
    if (change || this.health !== v.health || this.dent !== v.dentVersion) {
      this.vehicle = v;
      this.health = v.health;
      this.dent = v.dentVersion;
      const broken = front >= 0 ? breakPanes(v, panes, this.hits) : -1;
      this.cracked = broken >= 0;
      this.sound.open = broken > 0;
    }
    const damage = -this.hits[front + 1]!.w;
    this.wipers.visible = !v.destroyed && (front >= 0 || v.condition >= 0.25);
    this.sound.rain = rain;
    if (!this.wipers.visible) {
      this.sound.stroke = 2;
      this.sound.wet = 0;
      this.mesh.visible = false;
      return;
    }
    const torn = damage > 0.8;
    const m = this.motor;
    const speed = Math.max(0, v.forwardSpeed);
    const wet = torn ? 0 : clamp(rain * (0.9 + speed * 0.012), 0, 1);
    if (change || torn) m.set(12, 10, 0.55, wet);
    m.w = damp(m.w, wet, wet > m.w ? 6 : 1.7, dt);
    if (wet < 0.008 && m.w < 0.008) m.w = 0;

    // The dwell changes with rain and speed. Finish the return stroke, even in a tunnel.
    m.x += dt / m.z;
    if (m.x >= 2) {
      const pause = (m.x - 2) * m.z;
      const wait = 0.04 + 3.35 * (1 - wet) ** 2;
      if (wet > 0.055 && pause >= wait) {
        // A new stroke can begin partway through this frame. Carry the fraction
        // over so the wipers don't lose time on every cycle at 30 fps.
        const carry = Math.min(dt, pause - wait);
        this.lastStroke.value = m.z;
        m.z = 0.72 - 0.29 * wet;
        m.y = pause - carry;
        m.x = carry / m.z;
      }
    }
    this.sound.stroke = m.x;
    this.sound.wet = m.w;
    const t = Math.max(0, 1 - Math.abs(m.x - 1));
    this.axis.set(
      left.arc.x + t * (left.arc.z - left.arc.x), left.arc.y + t * (left.arc.w - left.arc.y),
      right.arc.x + t * (right.arc.z - right.arc.x), right.arc.y + t * (right.arc.w - right.arc.y),
    );
    const a = Math.hypot(this.axis.x, this.axis.y), b = Math.hypot(this.axis.z, this.axis.w);
    this.axis.set(this.axis.x / a, this.axis.y / a, this.axis.z / b, this.axis.w / b);

    // Project the apparent wind and the 9 m/s falling rain onto the glass.
    const side = clamp((v.vel.z * Math.sin(v.heading) - v.vel.x * Math.cos(v.heading)) / 8, -1, 1);
    const up = clamp(v.forwardSpeed * dz / 9 - dy, -0.8, 1);
    const f = this.flow;
    f.set(change ? side : damp(f.x, side, 5, dt), change ? up : damp(f.y, up, 5, dt), time, night);
    const slip = clamp(-v.forwardSpeed / 24, -1, 1);
    const rainAtDoor = rain * (0.63 + 0.16 * Math.abs(side));
    this.side.x = change ? slip : damp(this.side.x, slip, 5, dt);
    this.side.y = change ? rainAtDoor : damp(this.side.y, rainAtDoor, 2, dt);
    if (rainAtDoor < 0.008 && this.side.y < 0.008) this.side.y = 0;
    const sector = Math.min(SECTORS - 1, Math.floor(t * SECTORS));
    const start = this.starts[sector]!;
    this.wipers.geometry.setDrawRange(start, this.starts[sector + 1]! - start);
    this.mesh.visible = this.cracked || m.w > 0 || this.side.y > 0;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.wipers.geometry.dispose();
    this.wipers.material.dispose();
  }
}
