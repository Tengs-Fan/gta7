// node scripts/assets/people/build.mjs <raw dir from export.py> : packs the people and their motions into
// src/assets/people/. A person is a GLB of one mesh a level of detail ("lod0".."lod2"), one atlas (colour with the hair
// cards' alpha, normals at half size), bone ids and weights as _BONE and _WEIGHT, and the bones' rest places in the
// scene's extras. The motions are one JSON of base64 int16. With a second directory, pictures of what masks.mjs took for what.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { Document } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import { quantize } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { io } from '../pipeline.mjs';
import { paintLips } from './lips.mjs';
import { bleed, mask, shown } from './masks.mjs';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';

const raw = process.argv[2];
const out = new URL('../../../src/assets/people/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
io.registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const files = readdirSync(raw);
const f32 = (f) => { const b = readFileSync(`${raw}/${f}`); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const round = (a, k = 1e5) => a.map((v) => Math.round(v * k) / k);

/** What of whose clothes is dyed (masks.mjs). */
const DRESS = JSON.parse(readFileSync(new URL('./dress.json', import.meta.url), 'utf8'));
const cloth = JSON.parse(readFileSync(`${out}cloth.json`, 'utf8'));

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
  const file = `${out}${name.toLowerCase()}.glb`;
  let color, normal;
  const at = (kind) => (files.includes(`${name}.${kind}.png`) ? sharp(`${raw}/${name}.${kind}.png`).ensureAlpha() : files.includes(`${name}.${kind}.rgba`) ? sharp(readFileSync(`${raw}/${name}.${kind}.rgba`), { raw: { width: w, height: h, channels: 4 } }) : null);
  if (at('color')) {
    const px = Buffer.from(await paintLips(name, await at('color').raw().toBuffer(), w, h));
    const id = name.toLowerCase();
    cloth[id] = mask(px, f32(`${name}.0.f32`), info.lods[0], DRESS[id] ?? {});
    bleed(px);
    if (DRESS[id]?.suit) cloth[id].suit = 1;
    if (process.argv[3]) await sharp(shown(px), { raw: { width: w, height: h, channels: 3 } }).resize(w / 2).jpeg({ quality: 85 }).toFile(`${process.argv[3]}/${id}.jpg`);
    color = await sharp(px, { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 80, alphaQuality: 90, exact: true, effort: 6 }).toBuffer();
    normal = await at('normal').removeAlpha().resize(w / 2, h / 2).webp({ quality: 78, effort: 6 }).toBuffer();
  } else {
    // Exported without its textures: the atlas it already has.
    const had = (await io.readBinary(readFileSync(file))).getRoot().listMaterials()[0];
    color = Buffer.from(had.getBaseColorTexture().getImage());
    normal = Buffer.from(had.getNormalTexture().getImage());
  }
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
  writeFileSync(file, glb);
  return [name, glb.byteLength >> 10, color.length >> 10, normal.length >> 10];
}

const names = files.filter((f) => f.endsWith('.0.f32')).map((f) => f.replace('.0.f32', ''));
let total = 0;
for (let i = 0; i < names.length; i += 4) for (const r of await Promise.all(names.slice(i, i + 4).map(person))) { total += r[1]; if (i === 0) console.log(...r); }
console.log(names.length, 'people', total, 'KB');
writeFileSync(`${out}cloth.json`, `${JSON.stringify(Object.fromEntries(Object.entries(cloth).sort(([a], [b]) => a.localeCompare(b))))}\n`);

/**
 * The motions the game plays (src/render/people/motions.ts): `fps` to keep of the 30 recorded (a step needs them all, someone
 * standing ten), `max` the seconds kept of a long one, whose end is then blended into its start, and `once` for one that
 * does not go round.
 */
const CLIPS = {
  walk_neutral_01: { fps: 30 }, walk_neutral_02: { fps: 30 }, walk_cool_01: { fps: 30 }, walk_fast_01: { fps: 30 }, walk_stroll_01: { fps: 15 },
  run_neutral_01: { fps: 30 }, run_fast_01: { fps: 30 }, run_extremefemale: { fps: 30 },
  idle_neutral_01: { fps: 10 }, idle_neutral_02: { fps: 10 }, idle_waiting_01: { fps: 10, max: 16 }, idle_look_around_01: { fps: 10 },
  gestic_talk_neutral_01: { fps: 10, max: 16 }, gestic_talk_relaxed_01: { fps: 10, max: 16 }, gestic_listen_neutral_01: { fps: 10, max: 12 },
  gestic_talk_angry_01: { fps: 15, max: 16 }, gestic_talk_angry_02: { fps: 15, max: 16 }, gestic_listen_angry_01: { fps: 10, max: 12 },
  gestic_talk_nervous_01: { fps: 15, max: 14 }, gestic_listen_nervous_01: { fps: 10, max: 12 },
  cell_phone_talk_01: { fps: 10, max: 12 }, cell_phone_textmessage: { fps: 10, max: 12 }, wave_01: { fps: 15 },
  sit_chair_idle_neutral_01: { fps: 10, max: 14 }, sit_chair_idle_relaxed_01: { fps: 10, max: 14 },
  sit_down_chair_01: { fps: 15, once: true }, sit_stand_up_chair_01: { fps: 15, once: true },
  crouch_idle: { fps: 10 }, crouch_out: { fps: 15, once: true },
  // Other ways to walk and to wait, and a docker at work: these come after the start too.
  walk_slow_01: { fps: 30, late: true }, walk_neutral_03: { fps: 30, late: true }, 'walk_self-assured': { fps: 30, late: true }, walk_stroll_02: { fps: 15, late: true },
  idle_neutral_04: { fps: 10, max: 14, late: true }, idle_neutral_06: { fps: 10, max: 14, late: true }, idle_waiting_02: { fps: 10, max: 14, late: true },
  idle_shake_leg_01: { fps: 10, late: true }, idle_touch_face_01: { fps: 10, late: true }, idle_touch_hair_01: { fps: 10, late: true }, idle_dust_01: { fps: 10, late: true },
  walk_cool_02: { fps: 30, late: true }, walk_fast_02: { fps: 30, late: true }, walk_neutral_04: { fps: 30, late: true }, walk_slow_02: { fps: 30, late: true },
  run_neutral_02: { fps: 30, late: true }, run_slow_01: { fps: 30, late: true }, run_slow_02: { fps: 30, late: true }, run_fast_02: { fps: 30, late: true },
  idle_neutral_03: { fps: 10, max: 14, late: true }, idle_neutral_05: { fps: 10, max: 14, late: true }, idle_neutral_07: { fps: 10, max: 16, late: true }, idle_neutral_08: { fps: 10, max: 16, late: true },
  idle_nervous_01: { fps: 10, max: 14, late: true }, idle_look_around_02: { fps: 10, late: true }, idle_look_around_03: { fps: 10, late: true },
  idle_scratch_head_01: { fps: 10, late: true }, idle_yawn_01: { fps: 10, late: true }, idle_cough_01: { fps: 15, late: true }, idle_roll_head_01: { fps: 10, late: true }, idle_shake_arms_01: { fps: 15, late: true },
  gestic_talk_relaxed_02: { fps: 10, max: 18, late: true }, gestic_talk_neutral_02: { fps: 10, max: 18, late: true }, gestic_talk_neutral_03: { fps: 10, max: 18, late: true }, gestic_talk_cool: { fps: 10, max: 16, late: true }, gestic_talk_excited_01: { fps: 15, max: 14, late: true },
  gestic_laugh_low: { fps: 10, late: true }, gestic_laugh_loud: { fps: 15, late: true }, gestic_shrug_01: { fps: 15, late: true },
  gestic_listen_neutral_02: { fps: 10, max: 14, late: true }, gestic_listen_neutral_03: { fps: 10, max: 14, late: true }, gestic_listen_accept_01: { fps: 15, late: true }, gestic_listen_deny_01: { fps: 15, late: true }, gestic_thoughtful_01: { fps: 10, late: true },
  work_mid: { fps: 10, max: 11, late: true }, documents_check: { fps: 10, late: true }, idle_stretch_arms_01: { fps: 10, late: true }, try_door_outwards: { fps: 15, late: true },
};
/** Whose fingers are kept, half way through: how a hand hangs, and how it holds a phone. */
const HANDS = { relaxed: 'm_idle_neutral_01', phone: 'm_cell_phone_talk_01', text: 'm_cell_phone_textmessage' };

const mul = ([a, b, c, d], [x, y, z, w]) => [d * x + a * w + b * z - c * y, d * y - a * z + b * w + c * x, d * z + a * y - b * x + c * w, d * w - a * x - b * y - c * z];
const mix = (a, b, t) => {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const q = a.map((v, i) => v * (1 - t) + s * b[i] * t);
  const l = Math.hypot(...q);
  return q.map((v) => v / l);
};
// (Those exported are added to the ones there are: a motion not exported again stays as it is.)
// (Those of the moods are in a file of their own, which the loading screen does not wait for.)
const late = (name) => CLIPS[name.slice(2)].late || /_(angry|nervous)_/.test(name);
const had = JSON.parse(readFileSync(`${out}moves.json`, 'utf8'));
Object.assign(had.clips, JSON.parse(readFileSync(`${out}moods.json`, 'utf8')).clips);
const clips = Object.fromEntries(Object.entries(had.clips).filter(([name]) => CLIPS[name.slice(2)]));
const hands = had.hands;
/** A person's bones at rest, from the scene's extras of his GLB. */
const restOf = (name) => { const b = readFileSync(`${out}${name}.glb`); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')).scenes[0].extras.rest; };
let kept = 0;
for (const f of files.filter((f) => /^[mf]_.*\.json$/.test(f)).sort()) {
  const m = JSON.parse(readFileSync(`${raw}/${f}`, 'utf8'));
  const order = [...'LR'].flatMap((s) => [0, 1, 2, 3, 4].flatMap((d) => ['', '1', '2'].map((j) => `${s} Finger${d}${j}`)));
  for (const [name, clip] of Object.entries(HANDS)) if (clip === m.clip) hands[name] = round(order.flatMap((b) => m.hands[b]), 1e4);
  const how = CLIPS[m.clip.slice(2)];
  if (!how) continue;
  const n = m.q.length - 1; // The last frame is the first again.
  const travel = how.once ? 0 : m.p[n][0][2] - m.p[0][0][2];
  const step = 30 / how.fps;
  const L_FOOT = 16;
  // A stride starts where the left foot is furthest ahead, so any two gaits blend in step.
  let start = 0;
  if (travel > 0.1) for (let k = 0; k < n; k++) if (m.p[k][L_FOOT][2] - m.p[k][0][2] > m.p[start][L_FOOT][2] - m.p[start][0][2]) start = k;
  // Some are recorded facing off to one side: turned so the hips face ahead on the whole.
  const rest = restOf(f[0] === 'm' ? 'male_adult_01' : 'female_adult_01')[0].q;
  let sx = 0, sz = 0;
  for (let k = 0; k < n; k++) { const d = mul(m.q[k][0], [-rest[0], -rest[1], -rest[2], rest[3]]); sx += 2 * (d[0] * d[2] + d[3] * d[1]); sz += 1 - 2 * (d[0] * d[0] + d[1] * d[1]); }
  const off = -Math.atan2(sx, sz);
  const back = [0, Math.sin(off / 2), 0, Math.cos(off / 2)];
  const q = [];
  const p = [];
  const long = how.max && how.max * 30 < n ? how.max * 30 : how.once ? n + 1 : n;
  const seam = 24;
  for (let k = 0; k < long - (step - 1); k += step) {
    const at = how.once ? k : (start + k) % n;
    // The last of a shortened one goes over into the frames that led up to its first.
    const t = long < n ? Math.max(0, (k - (long - seam)) / seam) : 0;
    const lead = n - (long - k);
    m.q[at].forEach((b, i) => {
      const w = mul(back, t > 0 ? mix(b, m.q[lead][i], t) : b);
      for (let c = 0; c < 3; c++) q.push(Math.round(w[c] * (w[3] < 0 ? -32767 : 32767)));
    });
    const [x, y, z] = m.p[at][0].map((v, c) => (t > 0 ? v * (1 - t) + m.p[lead][0][c] * t : v));
    p.push(...round([x, y, z - m.p[0][0][2] - (travel * at) / n], 1e4));
  }
  const frames = p.length / 3;
  kept += frames;
  clips[m.clip] = { frames, seconds: Math.round(((frames * step) / m.fps) * 1e4) / 1e4, stride: Math.round(travel * 1e4) / 1e4, ...(how.once ? { once: true } : {}), p, q: Buffer.from(Int16Array.from(q).buffer).toString('base64') };
  if (travel > 0.1) console.log(m.clip, frames, 'turned', Math.round((off * 180) / Math.PI), 'stride', travel.toFixed(2), 'speed', (travel / clips[m.clip].seconds).toFixed(2));
}
const pick = (want) => Object.fromEntries(Object.entries(clips).filter(([name]) => late(name) === want));
const json = JSON.stringify({ hands, clips: pick(false) });
if (kept) {
  writeFileSync(`${out}moves.json`, json);
  writeFileSync(`${out}moods.json`, JSON.stringify({ clips: pick(true) }));
}
console.log(Object.keys(clips).length, 'motions', kept, 'frames', json.length >> 10, 'KB');
