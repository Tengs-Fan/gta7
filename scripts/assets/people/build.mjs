// node scripts/assets/people/build.mjs <raw dir from export.py> : packs the people and their motions into
// src/assets/people/. A person is a GLB of one mesh a level of detail ("lod0".."lod2"), one atlas (colour with the hair
// cards' alpha, normals at half size), bone ids and weights as _BONE and _WEIGHT, and the bones' rest places in the
// scene's extras. The motions are one JSON of base64 int16.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { Document } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import { quantize } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { io } from '../pipeline.mjs';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';

const raw = process.argv[2];
const out = new URL('../../../src/assets/people/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
await MeshoptEncoder.ready;
const files = readdirSync(raw);
const f32 = (f) => { const b = readFileSync(`${raw}/${f}`); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const round = (a, k = 1e5) => a.map((v) => Math.round(v * k) / k);

const SIZES = [3, 3, 2, 4, 4];
/** One vertex for every distinct corner, in the order the triangles use them once those are ordered for the GPU's cache. */
function weldMesh(a, n) {
  const at = [];
  SIZES.reduce((o, size) => (at.push(o), o + n * size), 0);
  const ids = new Map();
  const first = [];
  const corner = new Uint32Array(n);
  for (let v = 0; v < n; v++) {
    let key = '';
    SIZES.forEach((size, s) => { for (let k = 0; k < size; k++) key += Math.round(a[at[s] + v * size + k] * (s === 1 ? 200 : 20000)) + ','; });
    let id = ids.get(key);
    if (id === undefined) { ids.set(key, (id = first.length)); first.push(v); }
    corner[v] = id;
  }
  const [remap, unique] = MeshoptEncoder.reorderMesh(corner, true, true);
  const streams = SIZES.map((size) => new Float32Array(unique * size));
  first.forEach((v, id) => { if (remap[id] !== 0xffffffff) SIZES.forEach((size, s) => streams[s].set(a.subarray(at[s] + v * size, at[s] + (v + 1) * size), remap[id] * size)); });
  return { index: Uint16Array.from(corner), streams };
}

async function person(name) {
  const info = JSON.parse(readFileSync(`${raw}/${name}.json`, 'utf8'));
  const doc = new Document();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const buffer = doc.createBuffer();
  const [w, h] = info.atlas;
  const image = (kind) => sharp(readFileSync(`${raw}/${name}.${kind}.rgba`), { raw: { width: w, height: h, channels: 4 } });
  const color = await image('color').webp({ quality: 80, alphaQuality: 80, effort: 6 }).toBuffer();
  const normal = await image('normal').removeAlpha().resize(w / 2, h / 2).webp({ quality: 78, effort: 6 }).toBuffer();
  const mat = doc.createMaterial('person').setRoughnessFactor(0.8).setMetallicFactor(0).setAlphaMode('MASK').setAlphaCutoff(0.4)
    .setBaseColorTexture(doc.createTexture('color').setImage(color).setMimeType('image/webp'))
    .setNormalTexture(doc.createTexture('normal').setImage(normal).setMimeType('image/webp'));
  const scene = doc.createScene(name).setExtras({ rest: info.rest.map((r) => ({ name: r.name, parent: r.parent, q: round(r.q), p: round(r.p) })) });
  info.lods.forEach((n, i) => {
    const mesh = weldMesh(f32(`${name}.${i}.f32`), n);
    const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
    const prim = doc.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', mesh.index))
      .setAttribute('POSITION', acc('VEC3', mesh.streams[0])).setAttribute('NORMAL', acc('VEC3', mesh.streams[1])).setAttribute('TEXCOORD_0', acc('VEC2', mesh.streams[2]))
      .setAttribute('_BONE', acc('VEC4', Uint8Array.from(mesh.streams[3])))
      .setAttribute('_WEIGHT', acc('VEC4', Uint8Array.from(mesh.streams[4], (v) => Math.round(v * 255))).setNormalized(true));
    scene.addChild(doc.createNode(`lod${i}`).setMesh(doc.createMesh(`lod${i}`).addPrimitive(prim)));
  });
  await doc.transform(quantize({ pattern: /^(NORMAL|TEXCOORD_0)$/, quantizeNormal: 10, quantizeTexcoord: 14 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const glb = await io.writeBinary(doc);
  writeFileSync(`${out}${name.toLowerCase()}.glb`, glb);
  return [name, glb.byteLength >> 10, color.length >> 10, normal.length >> 10];
}

const names = files.filter((f) => f.endsWith('.color.rgba')).map((f) => f.replace('.color.rgba', ''));
let total = 0;
for (let i = 0; i < names.length; i += 4) for (const r of await Promise.all(names.slice(i, i + 4).map(person))) { total += r[1]; if (i === 0) console.log(...r); }
console.log(names.length, 'people', total, 'KB');

const mul = ([a, b, c, d], [x, y, z, w]) => [d * x + a * w + b * z - c * y, d * y - a * z + b * w + c * x, d * z + a * y - b * x + c * w, d * w - a * x - b * y - c * z];
const moves = {};
for (const f of files.filter((f) => /^[mf]_.*\.json$/.test(f))) {
  const m = JSON.parse(readFileSync(`${raw}/${f}`, 'utf8'));
  const n = m.q.length - 1; // The last frame is the first again.
  const travel = m.p[n][0][2] - m.p[0][0][2];
  const step = travel > 0.1 ? 1 : 3; // Standing still needs no 30 frames a second.
  const L_FOOT = 16;
  // A stride starts where the left foot is furthest ahead, so any two gaits blend in step.
  let start = 0;
  if (travel > 0.1) for (let k = 0; k < n; k++) if (m.p[k][L_FOOT][2] - m.p[k][0][2] > m.p[start][L_FOOT][2] - m.p[start][0][2]) start = k;
  // Some are recorded facing off to one side: turned so the hips face ahead on the whole.
  const rest = JSON.parse(readFileSync(`${raw}/${f[0] === 'm' ? 'Male_Adult_01' : 'Female_Adult_01'}.json`, 'utf8')).rest[0].q;
  let sx = 0, sz = 0;
  for (let k = 0; k < n; k++) { const d = mul(m.q[k][0], [-rest[0], -rest[1], -rest[2], rest[3]]); sx += 2 * (d[0] * d[2] + d[3] * d[1]); sz += 1 - 2 * (d[0] * d[0] + d[1] * d[1]); }
  const off = -Math.atan2(sx, sz);
  const back = [0, Math.sin(off / 2), 0, Math.cos(off / 2)];
  const q = [];
  const p = [];
  for (let k = 0; k < n - (step - 1); k += step) {
    const at = (start + k) % n;
    for (const b of m.q[at]) for (const v of mul(back, b)) q.push(Math.round(v * 32767));
    const [x, y, z] = m.p[at][0];
    p.push(...round([x, y, z - m.p[0][0][2] - (travel * at) / n], 1e4));
  }
  const frames = p.length / 3;
  moves[m.clip] = { frames, seconds: (frames * step) / m.fps, stride: Math.round(travel * 1e4) / 1e4, p, q: Buffer.from(Int16Array.from(q).buffer).toString('base64') };
  console.log(m.clip, frames, 'turned', Math.round((off * 180) / Math.PI), 'stride', travel.toFixed(2), 'speed', (travel / moves[m.clip].seconds).toFixed(2));
}
writeFileSync(`${out}moves.json`, JSON.stringify(moves));
