// What people carry: how many have something, one draw call for all of it, and straps that lie on whoever wears them.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { carriedGeometry, KIND, loadOf, onlyItsKind, PACK_LOW, PACK_MIDDLE, RATCHET, SHOPPING_LOW, SHOPPING_MIDDLE, STRAPS_FLAT, trunkOf } from '../../src/render/people/carry';
import { ARMS, makeRig, type RestBone } from '../../src/render/people/rig';

const PEOPLE = join(process.cwd(), 'src/assets/people');
const ARRAYS = { 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array } as const;
const SIZES = { SCALAR: 1, VEC3: 3, VEC4: 4 } as const;
interface Gltf {
  accessors: Array<{ bufferView: number; byteOffset?: number; componentType: keyof typeof ARRAYS; count: number; type: keyof typeof SIZES }>;
  bufferViews: Array<{ byteStride?: number; extensions: { EXT_meshopt_compression: { byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string } } }>;
  meshes: Array<{ primitives: Array<{ indices: number; attributes: Record<string, number> }> }>;
  scenes: Array<{ extras: { rest: RestBone[] } }>;
}

/** The coarsest mesh of a body as the game measures it (avatars.ts), and its rig. */
function bodyOf(file: string) {
  const buf = readFileSync(join(PEOPLE, file));
  const end = 20 + buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, end).toString('utf8')) as Gltf;
  const read = (i: number) => {
    const a = json.accessors[i]!;
    const e = json.bufferViews[a.bufferView]!.extensions.EXT_meshopt_compression;
    const at = end + 8 + (e.byteOffset ?? 0);
    const raw = new Uint8Array(e.count * e.byteStride);
    MeshoptDecoder.decodeGltfBuffer(raw, e.count, e.byteStride, buf.subarray(at, at + e.byteLength), e.mode, e.filter);
    const [T, n] = [ARRAYS[a.componentType], SIZES[a.type]];
    const out = new Float32Array(a.count * n);
    for (let k = 0; k < a.count; k++) out.set(new T(raw.slice((a.byteOffset ?? 0) + k * e.byteStride, (a.byteOffset ?? 0) + k * e.byteStride + n * T.BYTES_PER_ELEMENT).buffer), k * n);
    return new THREE.BufferAttribute(out, n);
  };
  const { attributes, indices } = json.meshes[json.meshes.length - 1]!.primitives[0]!;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', read(attributes.POSITION!));
  g.setAttribute('_bone', read(attributes._BONE!));
  g.setAttribute('_weight', read(attributes._WEIGHT!));
  g.setIndex(read(indices));
  return { g, rig: makeRig(json.scenes[0]!.extras.rest) };
}

describe('what people carry', () => {
  it('four in ten have something, nobody at work does', () => {
    let [some, both] = [0, 0];
    const kinds = new Set<number>();
    for (let id = 1; id <= 1000; id++) {
      const l = loadOf(id, id % 2 === 0, undefined);
      if (l.worn !== null || l.held !== null) some++;
      if (l.worn === KIND.handbag && l.held === KIND.shopping) both++;
      for (const k of [l.worn, l.held]) if (k !== null) kinds.add(k);
      const at = loadOf(id, id % 2 === 0, 'guard');
      expect([at.worn, at.held]).toEqual([null, null]);
    }
    expect(some).toBeGreaterThan(330);
    expect(some).toBeLessThan(470);
    // (Her left hand is on the strap.)
    expect(both).toBe(0);
    expect(kinds.size).toBe(4);
  });

  it('is one small mesh, each vertex of one kind, every kind the size of the thing', () => {
    const g = carriedGeometry();
    const [p, k] = [g.getAttribute('position'), g.getAttribute('aKind')];
    const index = g.index!;
    expect(index.count / 3).toBeLessThan(4500);
    expect(p.count).toBeLessThan(index.count / 2);
    // Every face must still select exactly one item, including the paper bag's flat faces.
    const present = new Set<number>();
    for (let i = 0; i < index.count; i += 3) {
      const kind = k.getX(index.getX(i));
      if (k.getX(index.getX(i + 1)) !== kind || k.getX(index.getX(i + 2)) !== kind) throw new Error('mixed load');
      present.add(kind);
    }
    expect(present).toEqual(new Set(Object.values(KIND)));
    const boxes = Object.values(KIND).map(() => new THREE.Box3());
    for (let i = 0; i < p.count; i++) boxes[k.getX(i)]!.expandByPoint(new THREE.Vector3().fromBufferAttribute(p, i));
    const size = boxes.map((b) => b.getSize(new THREE.Vector3()));
    expect(size[KIND.backpack]!.y).toBeGreaterThan(0.4);
    expect(size[KIND.shopping]!.y).toBeCloseTo(0.45, 1);
    expect(size[KIND.ratchet]!.y).toBeCloseTo(0.37, 2);
    expect(boxes[KIND.ratchet]!.max.z).toBeCloseTo(RATCHET.socket, 5);
    expect(size[KIND.cup]!.y).toBeCloseTo(0.12, 1);
    expect(size[KIND.handbag]!.z).toBeGreaterThan(0.25);
    // (What is set down beside its owner's feet stands on the ground, neither in it nor over it.)
    expect(boxes[KIND.backpack]!.min.y).toBeCloseTo(PACK_MIDDLE.y - PACK_LOW, 2);
    expect(boxes[KIND.shopping]!.min.y).toBeCloseTo(SHOPPING_MIDDLE.y - SHOPPING_LOW, 2);
    for (let i = 0; i < p.count * 3; i++) expect(Number.isFinite(g.getAttribute('normal').array[i])).toBe(true);
  });

  it('finds the places in the shader where the others are folded away', () => {
    const shader = { vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n}' };
    onlyItsKind(shader);
    expect(shader.vertexShader).toContain('abs( aKind - instanceKind )');
    // (A pack set down is still a pack.)
    expect(STRAPS_FLAT).toBeLessThan(0.5);
    expect(shader.vertexShader).toContain(`instanceKind * ${1 / STRAPS_FLAT}`);
  });

  it('has straps over the shoulders of everybody, not through them: every trunk is found on its mesh', async () => {
    await MeshoptDecoder.ready;
    for (const file of readdirSync(PEOPLE).filter((f) => f.endsWith('.glb'))) {
      const { g, rig } = bodyOf(file);
      const t = trunkOf(g, rig);
      // (On a third of the men the shoulder joint stood for its top, 6 to 10 cm lower: their coarsest mesh has no points there.)
      expect(t.top - rig.restP[ARMS[0]]!.y, `${file} top`).toBeGreaterThan(0.03);
      expect(t.top - rig.restP[ARMS[0]]!.y, `${file} top`).toBeLessThan(0.16);
      expect(t.front, `${file} front`).toBeGreaterThan(0.06);
      expect(t.front, `${file} front`).toBeLessThan(0.22);
      expect(t.back, `${file} back`).toBeLessThan(-0.06);
      expect(t.back, `${file} back`).toBeGreaterThan(-0.26);
    }
  });
});
