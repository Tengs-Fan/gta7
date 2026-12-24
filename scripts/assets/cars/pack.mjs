#!/usr/bin/env node
// Turns a car built by build.py (<raw>/<kind>.json + .bin) into its game file: three levels of the body's left half (the
// game mirrors it) and the pieces that stand across the middle, one primitive a finish, quantized and meshopt-packed.
//   node scripts/assets/cars/pack.mjs <raw dir> <out dir> <kind,...>
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

/** Per level: how far the simplified skin may lie from the full one (m), the weight of its normals, and what is left out. */
const LEVELS = [
  { error: 0.0007, normal: 0.02, pieces: 0, merge: {} },
  // (Its normals count ten times as much as they did: Medium draws this one close by, and the mirrored horizon broke at every
  // door where the triangles were too long.)
  { error: 0.005, normal: 0.3, pieces: 1, merge: { cup: 'paint', lip: 'paint' } },
  // (Far: no shut lines; a finish hardly told from its neighbour at that size joins it.)
  { error: 0.018, normal: 0.05, pieces: 2, merge: { gap: 'paint', seam: 'paint', lip: 'paint', cup: 'paint', shade: 'paint', pocket: 'plastic', mesh: 'plastic', chrome: 'satin', under: 'plastic', screen: 'glass', back: 'glass' } },
];

/** Kinds whose middle level keeps the older, coarser normals: the riot van and the fire engine went over their triangles, the lorry's skin over a tail lamp. */
const COARSE = new Set(['swat', 'tractor', 'firetruck']);

/** Kinds whose skin is simplified once only: again, the riot van's dark panels shade in smears beside its lamps. */
const ONCE = new Set(['swat']);

/** The positions' range either side of the origin (m): 16 bits over it, in steps of 0.4 mm. */
const SPAN = 6.6;

/** `a` in 16-bit steps of `step` over -span..span. (Finer normals than usual: clear paint mirrors every step of them.) */
export const quantized = (a, span, step) => Int16Array.from(a, (v) => Math.max(-32767, Math.min(32767, Math.round(((v / span) * 32767) / step) * step)));

/** Joins corners equal in every attribute; returns indexed arrays. */
export function weld(P, N, U, step = 1e-5) {
  const map = new Map();
  const index = new Uint32Array(P.length / 3);
  const pick = [];
  for (let i = 0; i < index.length; i++) {
    const k = [0, 1, 2].map((c) => Math.round(P[i * 3 + c] / step)).join() + '|' + [0, 1, 2].map((c) => Math.round(N[i * 3 + c] * 200)).join() + '|' + [0, 1].map((c) => Math.round(U[i * 2 + c] * 2000)).join();
    let j = map.get(k);
    if (j === undefined) {
      j = pick.length;
      map.set(k, j);
      pick.push(i);
    }
    index[i] = j;
  }
  const take = (a, n) => Float32Array.from(pick.flatMap((i) => Array.from(a.subarray(i * n, i * n + n))));
  return { index, P: take(P, 3), N: take(N, 3), U: take(U, 2) };
}

/** Corner normals averaged over the faces that meet there at less than 40 degrees. */
function smoothNormals(P, N) {
  const at = new Map();
  const key = (i) => [0, 1, 2].map((c) => Math.round(P[i * 3 + c] * 1e5)).join();
  for (let i = 0; i < P.length / 3; i++) {
    const k = key(i);
    if (!at.has(k)) at.set(k, []);
    at.get(k).push(i);
  }
  const out = new Float32Array(N.length);
  for (let i = 0; i < P.length / 3; i++) {
    const n = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
    const s = [0, 0, 0];
    for (const j of at.get(key(i))) {
      const m = [N[j * 3], N[j * 3 + 1], N[j * 3 + 2]];
      if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] > 0.766) for (let c = 0; c < 3; c++) s[c] += m[c];
    }
    const l = Math.hypot(...s) || 1;
    for (let c = 0; c < 3; c++) out[i * 3 + c] = s[c] / l;
  }
  return out;
}

/** One level of the skin: per finish, an indexed mesh. */
export function skinLevel(car, level) {
  const { V, N, UV, F, label, names } = car;
  const finish = names.map((n) => level.merge[n] ?? n);
  // A vertex for every finish that meets there: the simplifier takes the copies along together.
  const map = new Map();
  const src = [];
  const part = [];
  const index = new Uint32Array(F.length);
  for (let t = 0; t < label.length; t++) {
    const f = finish[label[t]];
    for (let k = 0; k < 3; k++) {
      const key = `${F[t * 3 + k]}|${f}`;
      let j = map.get(key);
      if (j === undefined) {
        j = src.length;
        map.set(key, j);
        src.push(F[t * 3 + k]);
        part.push(f);
      }
      index[t * 3 + k] = j;
    }
  }
  const P = new Float32Array(src.length * 3);
  const Q = new Float32Array(src.length * 3);
  const U = new Float32Array(src.length * 2);
  src.forEach((v, i) => {
    P.set(V.subarray(v * 3, v * 3 + 3), i * 3);
    Q.set(N.subarray(v * 3, v * 3 + 3), i * 3);
    U.set(UV.subarray(v * 2, v * 2 + 2), i * 2);
  });
  // (The lamps' places on their lenses count as their normals do, so their patterns stay straight.)
  const A = new Float32Array(src.length * 5);
  for (let i = 0; i < src.length; i++) {
    A.set(Q.subarray(i * 3, i * 3 + 3), i * 5);
    A.set(U.subarray(i * 2, i * 2 + 2), i * 5 + 3);
  }
  const simplified = (from, lock) => MeshoptSimplifier.simplifyWithAttributes(from, P, 3, A, 5, [level.normal, level.normal, level.normal, level.normal, level.normal], lock, 0, level.error, level.flags ?? ['ErrorAbsolute'])[0];
  let out = simplified(index, null);
  // (The simplifier stops long before its error is used up, even on a flat pane: again, while it still takes a twentieth away.)
  // (Not the lamps, nor what meets them: with fewer points their lenses' pattern skews.)
  const lensed = new Set(src.filter((_, i) => part[i] === 'head' || part[i] === 'tail'));
  const lamps = Uint8Array.from(src, (v) => (lensed.has(v) ? 1 : 0));
  for (let k = 0, before = Infinity; k < level.passes && out.length < before * 0.95; k++) {
    before = out.length;
    out = simplified(out, lamps);
  }
  // A panel's rolled edge leans up the flank (outward on a lid), so it mirrors the sky beside its dark gap.
  part.forEach((f, i) => {
    if (f !== 'lip') return;
    const n = [Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]];
    n[Math.abs(n[1]) < 0.7 ? 1 : 0] += 0.4;
    const l = Math.hypot(...n);
    Q.set(n.map((x) => x / l), i * 3);
  });
  const by = new Map();
  let wedges = 0;
  for (let t = 0; t < out.length; t += 3) {
    let f = part[out[t]];
    // (A shut line whose corner the simplifier pulled into a wedge: the wedge is panel.)
    if ((f === 'gap' || f === 'seam' || f === 'lip') && altitude(P, out[t], out[t + 1], out[t + 2]) > 0.02) {
      wedges++;
      f = 'paint';
    }
    if (!by.has(f)) by.set(f, []);
    by.get(f).push(out[t], out[t + 1], out[t + 2]);
  }
  if (wedges && process.env.PARTS) console.log(`  ${wedges} wedges of shut lines given to the paint`);
  return [...by].map(([name, idx]) => compact(name, idx, P, Q, U));
}

/** The shortest height of a triangle (m). */
function altitude(P, a, b, c) {
  const at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  const [A, B, C] = [at(a), at(b), at(c)];
  const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const [x, y, z] = [d(A, B), d(B, C), d(C, A)];
  const h = (x + y + z) / 2;
  return (2 * Math.sqrt(Math.max(0, h * (h - x) * (h - y) * (h - z)))) / Math.max(x, y, z, 1e-9);
}

export function compact(name, idx, P, N, U) {
  const m = new Map();
  const index = Uint32Array.from(idx, (i) => {
    if (!m.has(i)) m.set(i, m.size);
    return m.get(i);
  });
  const take = (a, n) => {
    const o = new Float32Array(m.size * n);
    for (const [i, j] of m) o.set(a.subarray(i * n, i * n + n), j * n);
    return o;
  };
  return { name, index, P: take(P, 3), N: take(N, 3), U: take(U, 2) };
}

function piecesLevel(car, level, k, whole) {
  const big = level.loose > 1;
  const by = new Map();
  for (const p of car.pieces) {
    if (p.whole !== whole || p.lod < k || p.P.length === 0) continue;
    const name = level.merge[p.name] ?? p.name;
    if (!by.has(name)) by.set(name, []);
    let w = weld(p.P, p.wall ? smoothNormals(p.P, p.N) : p.N, p.U);
    const soft = ['cloth', 'dash', 'carpet'].includes(p.name);
    if (k > 0 || p.wall || soft) {
      const [idx] = MeshoptSimplifier.simplifyWithAttributes(w.index, w.P, 3, w.N, 3, [0.01, 0.01, 0.01], null, 0, (soft ? [0.0015, 0.007, 0.02] : [0.0006, 0.002, 0.012])[k] * level.loose, p.wall || soft || big ? ['ErrorAbsolute'] : ['ErrorAbsolute', 'LockBorder']);
      w = { ...w, index: idx };
    }
    by.get(name).push(compact(name, w.index, w.P, w.N, w.U));
  }
  return [...by].map(([name, list]) => join(name, list));
}

/**
 * Turns closed parts built inside out (a tube or a bar wound the wrong way round), or partly so, to face outward: their faces and, with them, their normals.
 * A part is what hangs together by its edges; it is closed when every edge has two triangles, or lies on x = 0, where its mirrored half meets it.
 */
export function outward(g) {
  const ids = new Map();
  const id = Array.from({ length: g.P.length / 3 }, (_, i) => {
    const k = [0, 1, 2].map((c) => Math.round(g.P[i * 3 + c] * 2e4)).join();
    if (!ids.has(k)) ids.set(k, ids.size);
    return ids.get(k);
  });
  const n = g.index.length / 3;
  const edges = new Map();
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [g.index[t * 3 + k], g.index[t * 3 + ((k + 1) % 3)]];
      if (id[a] === id[b]) continue;
      const key = `${Math.min(id[a], id[b])}_${Math.max(id[a], id[b])}`;
      if (!edges.has(key)) edges.set(key, { t: [], mid: Math.abs(g.P[a * 3]) < 2e-4 && Math.abs(g.P[b * 3]) < 2e-4 });
      edges.get(key).t.push([t, id[a] < id[b]]);
    }
  }
  const beside = Array.from({ length: n }, () => []);
  const loose = new Uint8Array(n);
  for (const { t, mid } of edges.values()) {
    if (t.length === 2 && t[0][0] !== t[1][0]) {
      beside[t[0][0]].push([t[1][0], t[0][1] === t[1][1]]);
      beside[t[1][0]].push([t[0][0], t[0][1] === t[1][1]]);
    } else if (!mid) for (const [q] of t) loose[q] = 1;
  }
  const P = g.P;
  // (By the faces' x, so that the missing cap at x = 0 adds nothing.)
  const volume = (t) => {
    const [a, b, c] = [0, 1, 2].map((k) => g.index[t * 3 + k] * 3);
    return ((P[a] + P[b] + P[c]) / 6) * ((P[b + 1] - P[a + 1]) * (P[c + 2] - P[a + 2]) - (P[b + 2] - P[a + 2]) * (P[c + 1] - P[a + 1]));
  };
  const seen = new Uint8Array(n);
  const [index, N] = [Array.from(g.index), Array.from(g.N)];
  const [at, U] = [Array.from(g.P), Array.from(g.U)];
  let turned = 0;
  for (let s = 0; s < n; s++) {
    if (seen[s]) continue;
    seen[s] = 1;
    const part = [[s, false]];
    let closed = true;
    let vol = 0;
    for (let q = 0; q < part.length; q++) {
      const [t, over] = part[q];
      if (loose[t]) closed = false;
      vol += over ? -volume(t) : volume(t);
      for (const [o, against] of beside[t]) {
        if (seen[o]) continue;
        seen[o] = 1;
        part.push([o, over !== against]);
      }
    }
    if (!closed || Math.abs(vol) < 1e-9) continue;
    const copy = new Map();
    for (const [t, over] of part) {
      if (over === vol < 0) continue;
      turned++;
      const tri = [0, 2, 1].map((k) => {
        const v = g.index[t * 3 + k];
        if (!copy.has(v)) {
          copy.set(v, at.length / 3);
          at.push(...P.slice(v * 3, v * 3 + 3));
          N.push(...Array.from(g.N.slice(v * 3, v * 3 + 3), (x) => -x));
          U.push(...g.U.slice(v * 2, v * 2 + 2));
        }
        return copy.get(v);
      });
      index.splice(t * 3, 3, ...tri);
    }
  }
  if (turned === 0) return g;
  if (process.env.PARTS) console.log(`    turned outward: ${turned} of ${n} ${g.name}`);
  // (Without the corners nothing uses any more.)
  const used = [...new Set(index)];
  const to = new Map(used.map((v, i) => [v, i]));
  const pick = (A, w) => Float32Array.from(used.flatMap((v) => A.slice(v * w, v * w + w)));
  return { name: g.name, index: Uint32Array.from(index, (v) => to.get(v)), P: pick(at, 3), N: pick(N, 3), U: pick(U, 2) };
}

/**
 * The mesh with no normal of a corner turned away from its triangle, and no triangle without an area: where normals of a
 * triangle oppose each other there is a point between them with none, whose shading is not a number, and one such pixel
 * blacks out the whole picture (bloom spreads it).
 */
export function faced(part) {
  const g = outward(part);
  const [P, N, U] = [Array.from(g.P), Array.from(g.N), Array.from(g.U)];
  const index = [];
  for (let t = 0; t < g.index.length; t += 3) {
    const tri = [g.index[t], g.index[t + 1], g.index[t + 2]];
    const [a, b, c] = tri.map((i) => [0, 1, 2].map((k) => P[i * 3 + k]));
    const [u, v] = [b, c].map((q) => q.map((x, k) => x - a[k]));
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...f);
    if (l < 1e-10) continue;
    for (const i of tri) {
      const n = [0, 1, 2].map((k) => N[i * 3 + k]);
      if (n[0] * f[0] + n[1] * f[1] + n[2] * f[2] > 0.08 * l && Math.hypot(...n) > 0.5) {
        index.push(i);
        continue;
      }
      index.push(P.length / 3);
      for (let k = 0; k < 3; k++) {
        P.push(P[i * 3 + k]);
        N.push(f[k] / l);
      }
      U.push(U[i * 2], U[i * 2 + 1]);
    }
  }
  return { name: g.name, index: Uint32Array.from(index), P: Float32Array.from(P), N: Float32Array.from(N), U: Float32Array.from(U) };
}

/**
 * The mesh with an edge along each of the segments `cuts` (pairs of points z, y, seen from the side): the triangles
 * that cross one are parted there. A door cut out along them has a clean edge.
 */
function parted(g, cuts) {
  const [P, N, U] = [Array.from(g.P), Array.from(g.N), Array.from(g.U)];
  let index = Array.from(g.index);
  for (const [[az, ay], [bz, by]] of cuts) {
    const len = Math.hypot(bz - az, by - ay);
    const off = (i) => ((P[i * 3 + 2] - az) * (by - ay) - (P[i * 3 + 1] - ay) * (bz - az)) / len;
    const along = (i) => ((P[i * 3 + 2] - az) * (bz - az) + (P[i * 3 + 1] - ay) * (by - ay)) / len;
    const made = new Map();
    const between = (a, b) => {
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      let v = made.get(key);
      if (v === undefined) {
        made.set(key, (v = P.length / 3));
        const [i, j] = a < b ? [a, b] : [b, a];
        const w = off(i) / (off(i) - off(j));
        for (let k = 0; k < 3; k++) P.push(P[i * 3 + k] + (P[j * 3 + k] - P[i * 3 + k]) * w);
        const n = [0, 1, 2].map((k) => N[i * 3 + k] + (N[j * 3 + k] - N[i * 3 + k]) * w);
        const l = Math.hypot(...n) || 1;
        N.push(...n.map((x) => x / l));
        for (let k = 0; k < 2; k++) U.push(U[i * 2 + k] + (U[j * 2 + k] - U[i * 2 + k]) * w);
      }
      return v;
    };
    const next = [];
    for (let t = 0; t < index.length; t += 3) {
      const tri = [index[t], index[t + 1], index[t + 2]];
      const s = tri.map((i) => (Math.abs(off(i)) < 1e-3 ? 0 : Math.sign(off(i))));
      const at = tri.map(along);
      if (!(s.includes(1) && s.includes(-1)) || Math.max(...at) < 0 || Math.min(...at) > len) {
        next.push(...tri);
        continue;
      }
      for (const sign of [1, -1]) {
        const poly = [];
        for (let k = 0; k < 3; k++) {
          const j = (k + 1) % 3;
          if (s[k] !== -sign) poly.push(tri[k]);
          if (s[k] * s[j] < 0) poly.push(between(tri[k], tri[j]));
        }
        for (let k = 1; k + 1 < poly.length; k++) next.push(poly[0], poly[k], poly[k + 1]);
      }
    }
    index = next;
  }
  return { name: g.name, index: Uint32Array.from(index), P: Float32Array.from(P), N: Float32Array.from(N), U: Float32Array.from(U) };
}

/** The outlines of the doors between neighbouring `lines`, as segments. */
function outlines(lines) {
  const cuts = [];
  for (const l of lines) for (let i = 0; i + 1 < l.length; i++) cuts.push([l[i], l[i + 1]]);
  for (let k = 0; k + 1 < lines.length; k++) cuts.push([lines[k][0], lines[k + 1][0]], [lines[k].at(-1), lines[k + 1].at(-1)]);
  return cuts;
}

export function join(name, list) {
  let base = 0;
  const index = [];
  for (const g of list) {
    for (const i of g.index) index.push(i + base);
    base += g.P.length / 3;
  }
  const cat = (k) => Float32Array.from(list.flatMap((g) => Array.from(g[k])));
  return { name, index: Uint32Array.from(index), P: cat('P'), N: cat('N'), U: cat('U') };
}

function read(raw, kind) {
  const head = JSON.parse(fs.readFileSync(path.join(raw, `${kind}.json`), 'utf8'));
  const b = fs.readFileSync(path.join(raw, `${kind}.bin`));
  const bin = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const arr = (n) => {
    const [at, len, type] = head.arrays[n];
    return new (type === 'f' ? Float32Array : Uint32Array)(bin, at, len);
  };
  return { V: arr('V'), N: arr('N'), UV: arr('UV'), F: arr('F'), label: arr('label'), names: head.names, meta: head.meta, pieces: head.pieces.map((p, i) => ({ ...p, P: arr(`P${i}`), N: arr(`N${i}`), U: arr(`U${i}`) })) };
}

/** The game file of a built car, and its triangles by level (whole car). */
export async function packCar(raw, kind) {
  await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
  const car = read(raw, kind);
  const doc = new Document();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const buffer = doc.createBuffer();
  const scene = doc.createScene(kind);
  const mats = new Map();
  const tris = [];
  // (A bigger vehicle is looked at from further off, and has more of everything.)
  const big = car.meta.length > 5.35 || kind === 'streetcarmid';
  LEVELS.forEach((base, k) => {
    if (k === 1 && COARSE.has(kind)) base = { ...base, error: 0.0035, normal: 0.03 };
    // (A streetcar's long flanks mirror the street over their whole length: beside the camera too, no triangle may bend the picture.)
    if (k === 0 && kind.startsWith('streetcar')) base = { ...base, normal: 0.25 };
    const level = { ...base, passes: ONCE.has(kind) ? 0 : 4, error: base.error * (big ? [2.6, 1.15, 1.4][k] : 1), loose: big ? [5, 1.6, 1.6][k] : 1 };
    let half = [...skinLevel(car, level), ...piecesLevel(car, level, k, false)];
    // (Doors open on the two near levels, never on the far one; those along shut lines have the lines' own edges.)
    if (k < 2 && car.meta.parted) half = half.map((g) => parted(g, outlines(car.meta.doors)));
    const names = [...new Set(half.map((g) => g.name))];
    const parts = { half: names.map((n) => join(n, half.filter((g) => g.name === n))), whole: piecesLevel(car, level, k, true) };
    let count = 0;
    for (const [side, list] of Object.entries(parts)) {
      if (list.length === 0) continue;
      const mesh = doc.createMesh(`L${k}.${side}`);
      for (const g of list.map(faced)) {
        if (!mats.has(g.name)) mats.set(g.name, doc.createMaterial(g.name));
        const prim = doc.createPrimitive().setMaterial(mats.get(g.name));
        prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(g.index).setBuffer(buffer));
        prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setNormalized(true).setArray(quantized(g.P, SPAN, 2)).setBuffer(buffer));
        prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setNormalized(true).setArray(quantized(g.N, 1, 32)).setBuffer(buffer));
        if (g.name === 'head' || g.name === 'tail' || g.name === 'plate') prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setNormalized(true).setArray(quantized(g.U, 1, 32)).setBuffer(buffer));
        mesh.addPrimitive(prim);
        count += (g.index.length / 3) * (side === 'half' ? 2 : 1);
      }
      scene.addChild(doc.createNode(`L${k}.${side}`).setMesh(mesh).setScale([SPAN, SPAN, SPAN]));
    }
    tris.push(count);
  });
  if (process.env.PARTS) {
    const by = (k) => doc.getRoot().listMeshes().filter((q) => q.getName().startsWith(`L${k}`)).map((q) => `${q.getName()}: ${q.listPrimitives().map((r) => `${r.getMaterial().getName()} ${r.getIndices().getCount() / 3}`).join(', ')}`).join('\n  ');
    console.log(`  ${by(0)}\n  ${by(1)}`);
  }
  const m = car.meta;
  for (const [name, x, z] of [['wheelFL', 1, 1], ['wheelFR', -1, 1], ['wheelRL', 1, -1], ['wheelRR', -1, -1]]) scene.addChild(doc.createNode(name).setTranslation([x * m.track, z > 0 ? m.wheelR : (m.rearR ?? m.wheelR), z * m.axle]));
  scene.setExtras({ lamps: { head: m.head, tail: m.tail }, ...(m.doors?.length > 1 ? { doors: m.doors } : {}), ...(m.panels && Object.keys(m.panels).length ? { panels: m.panels } : {}) });
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  // The whole car's extent, from the full skin and pieces.
  const lo = [0, 0, Infinity];
  const hi = [0, 0, -Infinity];
  for (const P of [car.V, ...car.pieces.map((p) => p.P)]) {
    for (let i = 0; i < P.length; i += 3) {
      hi[0] = Math.max(hi[0], Math.abs(P[i]));
      hi[1] = Math.max(hi[1], P[i + 1]);
      lo[2] = Math.min(lo[2], P[i + 2]);
      hi[2] = Math.max(hi[2], P[i + 2]);
    }
  }
  lo[0] = -hi[0];
  const bounds = { min: lo.map((v) => +v.toFixed(3)), max: hi.map((v) => +v.toFixed(3)) };
  return { glb: Buffer.from(await io.writeBinary(doc)), tris, meta: m, bounds };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [raw, out, kinds] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  for (const kind of kinds.split(',')) {
    const { glb, tris } = await packCar(raw, kind);
    fs.writeFileSync(path.join(out, `${kind}.glb`), glb);
    console.log(`${kind}: ${(glb.length / 1024).toFixed(0)} KB, triangles ${tris.join(' / ')}`);
  }
}
