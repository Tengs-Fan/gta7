import * as THREE from 'three';
import type { VehicleKind } from '../sim/specs';
import { carRim } from './carWheels';
import { TYRE_CAP } from './vehicleDetails';
import { FINISH_UV } from './vehicleTextures';

/** One shared insert per original rim, including the lighter distant wheels.
 * Tyres, steering, wheel spin and the existing batch material stay the same. */
const rims = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
export function electricRim(original: THREE.BufferGeometry, kind: VehicleKind, radius: number, level: 'near' | 'far' | 'fallback'): THREE.BufferGeometry {
  const cached = rims.get(original);
  if (cached) return cached;
  const rim = carRim(radius, kind, level !== 'near', true);
  if (level === 'fallback') {
    // The fallback tyre has a solid disc. Fit the dish between its cap
    // and the edge of the 130 mm sidewall (see tireGeometry).
    rim.computeBoundingBox();
    const scale = radius * 0.62 / rim.boundingBox!.max.y;
    rim.scale(0.2, scale, scale).translate(TYRE_CAP - 0.006, 0, 0);
  }
  rims.set(original, rim);
  return rim;
}

type Span = [first: number, count: number];

/** The authored GLBs group fittings by finish. The exhaust in bodies.py
 * consists of a chrome tube and a dark disc centred at y=235 mm. The
 * millimetre of clearance here covers the GLBs' position quantisation. */
const PIPE_X: Partial<Record<VehicleKind, number>> = { sedan: 0.56, taxi: 0.56, sports: 0.16, compact: 0.48, suv: 0.62 };
const [chromeU, chromeV] = FINISH_UV.chrome!.map(Math.fround);
const [discU, discV] = FINISH_UV.under!.map(Math.fround);
function authoredPipes(g: THREE.BufferGeometry, kind: VehicleKind): Span[] {
  const x = PIPE_X[kind];
  if (!x) return [];
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  const spans: Span[] = [];
  const onPipe = (i: number) => Math.abs(Math.abs(p.getX(i)) - x) < 0.037 && Math.abs(p.getY(i) - 0.235) < 0.037;
  for (let i = 0; i < p.count; i += 3) {
    if (p.getZ(i) > -1.5 || !onPipe(i) || !onPipe(i + 1) || !onPipe(i + 2)) continue;
    // Parts of the undertray share the disc's finish and pass through
    // this cylinder. Only the end cap lies in a single rear-facing plane.
    const tube = uv.getX(i) === chromeU && uv.getY(i) === chromeV;
    const disc = uv.getX(i) === discU && uv.getY(i) === discV && p.getZ(i) === p.getZ(i + 1) && p.getZ(i) === p.getZ(i + 2);
    if (!tube && !disc) continue;
    const last = spans[spans.length - 1];
    if (last && last[0] + last[1] === i) last[1] += 3;
    else spans.push([i, 3]);
  }
  return spans;
}

/** Remove only the exhausts. The door cutter and dent pass need the original
 * non-indexed triangle layout, with the cabin lining still at the end. */
const trim = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
export function withoutExhaust(base: THREE.BufferGeometry, kind: VehicleKind, authored: boolean): THREE.BufferGeometry {
  const cached = trim.get(base);
  if (cached) return cached;
  const pipes: Span[] = authored ? authoredPipes(base, kind) : base.userData.pipes ?? [];
  if (!pipes.length) return base;
  const removed = pipes.reduce((n, [, count]) => n + count, 0);
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(base.attributes)) {
    const size = a.itemSize;
    const data = a.array.slice(0, (a.count - removed) * size);
    let from = 0, to = 0;
    for (const [first, count] of pipes) {
      data.set(a.array.subarray(from * size, first * size), to * size);
      to += first - from;
      from = first + count;
    }
    data.set(a.array.subarray(from * size), to * size);
    g.setAttribute(name, new THREE.BufferAttribute(data, size, a.normalized));
  }
  if (base.userData.linerStart !== undefined) g.userData.linerStart = base.userData.linerStart - removed;
  g.computeBoundingBox();
  g.computeBoundingSphere();
  trim.set(base, g);
  return g;
}
