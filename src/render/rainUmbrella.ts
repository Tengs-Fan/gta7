// A pedestrian's rain umbrella, gathered (`position`, `normal`) and open (`positionB`, `normalB`) in one mesh: the crowd's
// `instanceShape` draws it anywhere between the two. The grip's middle is the origin, the shaft runs up +y and the handle
// hooks round towards +z. Colours are greys for the instance's colour to tint; only the handle has a hue of its own.
import * as THREE from 'three';

/** 0 gathered, 1 open. */
type State = 0 | 1;
type Shade = readonly [number, number, number];
type Pair<T> = readonly [gathered: T, open: T];

const SPOKES = 8;
const GORE = (Math.PI * 2) / SPOKES;
/** The open canopy's ribs lie on a ball of this radius (m), from its top down through this angle: 0.58 m out, 0.24 m down. */
const DOME = 0.8208;
const SWEEP = 0.7848;
/** Where the cloth starts under the cap, and its rows down to the hem, as shares of a rib. The ribs bend at the same rows. */
const START = 0.03;
const ROWS = [START, 0.24, 0.44, 0.66, 0.86, 1];
/** The row of the ribs the struts hold, and how far (m) the runner slides up to open them: a strut is as long open as gathered. */
const JOINT = ROWS[2];
const RUNNER_LIFT = 0.354;
const RIB_INSET = 0.005;

const X = new THREE.Vector3(1, 0, 0);
const grey = (v: number): Shade => [v, v, v];
const both = <T>(of: (state: State) => T): Pair<T> => [of(0), of(1)];

/** A point `u` along a rib (1 at the hem) that stands at `angle`, `inset` metres in from the cloth. */
function spoke(state: State, u: number, angle: number, inset = 0): THREE.Vector3 {
  const r = state ? (DOME - inset) * Math.sin(u * SWEEP) : 0.024 + 0.01 * u - inset;
  const y = state ? 0.9 - DOME + (DOME - inset) * Math.cos(u * SWEEP) : 0.899 - (0.649 * (u - START)) / (1 - START);
  return new THREE.Vector3(r * Math.cos(angle), y, r * Math.sin(angle));
}

/**
 * The cloth of one gore, `t` across it from rib to rib. Open, it is drawn straight from rib to rib and a little hollow,
 * its hem arched up between the tips; gathered, it stands out between the ribs in a pleat that leans one way round.
 */
function cloth(state: State, v: number, gore: number, t: number): THREE.Vector3 {
  const mid = 4 * t * (1 - t);
  const u = v - 0.07 * mid * v ** 3;
  if (!state) return spoke(0, u, (gore + t) * GORE + 0.16 * mid * v, -0.055 * mid * Math.sin(1.9 * (v - START)));
  const hollow = 0.06 * mid * v * v * (1 - v);
  return spoke(1, u, gore * GORE, hollow).lerp(spoke(1, u, (gore + 1) * GORE, hollow), t);
}

/** Its outward normal, from the gore's own surface: two gores meet in a crease along their rib. */
function clothNormal(state: State, v: number, gore: number, t: number): THREE.Vector3 {
  const e = 1e-3;
  const across = cloth(state, v, gore, t + e).sub(cloth(state, v, gore, t - e));
  const down = cloth(state, v + e, gore, t).sub(cloth(state, v - e, gore, t));
  return across.cross(down).normalize();
}

class TwoShapes {
  private readonly position: Pair<number[]> = [[], []];
  private readonly normal: Pair<number[]> = [[], []];
  private readonly color: number[] = [];
  private readonly index: number[] = [];

  /** Rows of points `at` gives with their normals, facing (along a row) x (to the next row); `round` closes each row. */
  private grid(rows: number, cols: number, round: boolean, shade: Shade, at: (state: State, i: number, j: number) => Pair<THREE.Vector3>): void {
    const first = this.color.length / 3;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        for (const state of [0, 1] as const) {
          const [p, n] = at(state, i, j);
          this.position[state].push(p.x, p.y, p.z);
          this.normal[state].push(n.x, n.y, n.z);
        }
        this.color.push(...shade);
      }
    }
    const p = this.position[0];
    const apart = (a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]) > 1e-6;
    for (let i = 0; i + 1 < rows; i++) {
      for (let j = 0; j < (round ? cols : cols - 1); j++) {
        const a = first + i * cols + j;
        const b = first + i * cols + ((j + 1) % cols);
        // (A row drawn together in a point closes a tube with one triangle a side.)
        if (apart(a, b)) this.index.push(a, b, a + cols);
        if (apart(a + cols, b + cols)) this.index.push(b, b + cols, a + cols);
      }
    }
  }

  /** A patch of a gore's cloth, its outer face or its lining. */
  panel(gore: number, rows: readonly number[], cols: readonly number[], shade: Shade, lining = false): void {
    const ts = lining ? [...cols].reverse() : cols;
    this.grid(rows.length, ts.length, false, shade, (state, i, j) => [
      cloth(state, rows[i], gore, ts[j]),
      clothNormal(state, rows[i], gore, ts[j]).multiplyScalar(lining ? -1 : 1),
    ]);
  }

  /** A round bar along a path that lies in the plane square to `side`, with a radius at each of its points. */
  tube(paths: Pair<readonly THREE.Vector3[]>, radii: readonly number[], side: THREE.Vector3, sides: number, shade: Shade): void {
    const frames = paths.map((path) => path.map((centre, i) => {
      const [from, to] = [Math.max(i - 1, 0), Math.min(i + 1, path.length - 1)];
      const along = path[to].clone().sub(path[from]);
      const flare = (radii[to] - radii[from]) / along.length();
      along.normalize();
      return { centre, along, flare, up: along.clone().cross(side) };
    }));
    this.grid(radii.length, sides, true, shade, (state, i, j) => {
      const { centre, along, flare, up } = frames[state][i];
      const a = (j / sides) * Math.PI * 2;
      const out = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      return [centre.clone().addScaledVector(out, radii[i]), out.addScaledVector(along, -flare).normalize()];
    });
  }

  /** A turned part on the shaft, [height, radius] from its foot up, `lift` higher when open. */
  turned(profile: ReadonlyArray<readonly [number, number]>, shade: Shade, lift = 0): void {
    this.tube(both((state) => profile.map(([y]) => new THREE.Vector3(0, y + state * lift, 0))), profile.map(([, r]) => r), X, 8, shade);
  }

  build(name: string): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.name = name;
    const set = (key: string, values: number[]) => g.setAttribute(key, new THREE.Float32BufferAttribute(values, 3));
    set('position', this.position[0]);
    set('normal', this.normal[0]);
    set('positionB', this.position[1]);
    set('normalB', this.normal[1]);
    set('color', this.color);
    g.setIndex(this.index);
    // Bounds round both shapes: three's own are round `position` alone, and an open umbrella would be culled by them.
    g.computeBoundingBox();
    g.boundingBox!.union(new THREE.Box3().setFromArray(g.getAttribute('positionB').array));
    g.boundingSphere = g.boundingBox!.getBoundingSphere(new THREE.Sphere());
    return g;
  }
}

export function umbrellaGeometry(): THREE.BufferGeometry {
  const mesh = new TwoShapes();
  const [steel, black] = [grey(0.3), grey(0.035)];

  for (let k = 0; k < SPOKES; k++) {
    // The cloth in rings: the panel, a pale stitched band, a deeper border, the pale edge of the hem; [rows, cloth, seam].
    const tone = k % 2 ? 0.64 : 0.8;
    const rings = [
      [ROWS.slice(0, 5), tone, 0.4],
      [[0.86, 0.9], 1, 0.94],
      [[0.9, 0.978], tone * 0.72, 0.34],
      [[0.978, 1], 0.94, 0.94],
    ] as const;
    for (const [rows, panel, seam] of rings) {
      mesh.panel(k, rows, [0, 0.018], grey(seam));
      mesh.panel(k, rows, [0.018, 0.27, 0.5, 0.73, 0.982], grey(panel));
      mesh.panel(k, rows, [0.982, 1], grey(seam));
    }
    mesh.panel(k, ROWS, [0, 0.27, 0.5, 0.73, 1], grey(k % 2 ? 0.13 : 0.16), true);

    // The rib under the seam, the tip that holds the cloth's corner, and the strut from the runner.
    const angle = k * GORE;
    const side = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
    const along = (us: readonly number[], inset: number) => both((state) => us.map((u) => spoke(state, u, angle, inset)));
    mesh.tube(along(ROWS, RIB_INSET), ROWS.map(() => 0.003), side, 3, black);
    mesh.tube(along([0.98, 0.987, 1.018, 1.03], 0.003), [0, 0.0055, 0.0055, 0], side, 3, steel);
    mesh.tube(both((state) => [
      new THREE.Vector3(0.012 * Math.cos(angle), 0.295 + state * RUNNER_LIFT, 0.012 * Math.sin(angle)),
      spoke(state, JOINT, angle, RIB_INSET),
    ]), [0.003, 0.003], side, 3, grey(0.06));
  }

  mesh.turned([[0.06, 0.0065], [0.87, 0.0065]], steel);
  mesh.turned([[0.214, 0.0078], [0.218, 0.015], [0.228, 0.0115], [0.286, 0.0115], [0.291, 0.017], [0.303, 0.0078]], black, RUNNER_LIFT);
  // The hub the ribs hang from, the cap over the cloth, and the spike with its button.
  mesh.turned([[0.866, 0.007], [0.872, 0.021], [0.893, 0.021], [0.8945, 0.03], [0.905, 0.026], [0.912, 0.008], [0.944, 0.0065], [0.952, 0.009], [0.962, 0]], grey(0.09));

  // The handle: straight through the hand, then half a turn, its end a little way up again.
  const hook = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 7) * Math.PI;
    return new THREE.Vector3(0, -0.07 - 0.045 * Math.sin(a), 0.045 - 0.045 * Math.cos(a));
  });
  const handle = [
    new THREE.Vector3(0, 0.078, 0), new THREE.Vector3(0, 0.074, 0), ...hook,
    new THREE.Vector3(0, -0.052, 0.09), new THREE.Vector3(0, -0.045, 0.09), new THREE.Vector3(0, -0.042, 0.09),
  ];
  mesh.tube([handle, handle], [0.0075, 0.0125, ...hook.map(() => 0.0125), 0.0125, 0.0095, 0], X, 8, [0.2, 0.1, 0.05]);

  return mesh.build('rain-umbrella');
}
