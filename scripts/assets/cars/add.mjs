#!/usr/bin/env node
// Packs cars built by build.py into src/assets and lists them in the manifest and LICENSES-ASSETS.md:
//   blender -b --factory-startup -P scripts/assets/cars/build.py -- <raw dir> <kind,...>
//   node scripts/assets/cars/add.mjs <raw dir> <kind,...>
import fs from 'node:fs';
import path from 'node:path';
import { OUT_DIR, ROOT, readSources } from '../lib.mjs';
import { writeLicenses } from '../licenses.mjs';
import { packCar } from './pack.mjs';

const [raw, kinds] = process.argv.slice(2);
const manifestFile = path.join(OUT_DIR, 'manifest.json');
const entries = new Map(JSON.parse(fs.readFileSync(manifestFile, 'utf8')).entries.map((e) => [e.id, e]));
for (const kind of kinds.split(',')) {
  const { glb, tris, meta, bounds } = await packCar(raw, kind);
  const file = `models/vehicles/car_${kind}.glb`;
  fs.writeFileSync(path.join(OUT_DIR, file), glb);
  const w = (x, z) => [x * meta.track, meta.wheelR, z * meta.axle].map((v) => +v.toFixed(3));
  entries.set(`veh.car.${kind}`, {
    id: `veh.car.${kind}`, file, kind: 'vehicle', bytes: glb.length, bounds, triangles: tris[0], license: 'own-cars', spec: meta.spec, scale: 1,
    wheelNodes: { fl: 'wheelFL', fr: 'wheelFR', rl: 'wheelRL', rr: 'wheelRR' },
    sockets: { wheelFL: w(1, 1), wheelFR: w(-1, 1), wheelRL: w(1, -1), wheelRR: w(-1, -1) }, wheelRadius: meta.wheelR,
  });
  console.log(`veh.car.${kind} ${(glb.length / 1024).toFixed(0)} KB, triangles ${tris.join(' / ')}`);
}
const list = [...entries.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
fs.writeFileSync(manifestFile, `{"version":1,"entries":[\n${list.map((e) => `  ${JSON.stringify(e)}`).join(',\n')}\n]}\n`);
writeLicenses(readSources(), list, path.join(ROOT, 'LICENSES-ASSETS.md'));
const mine = list.filter((e) => e.license === 'own-cars');
console.log(`${mine.length} cars ${(mine.reduce((a, e) => a + e.bytes, 0) / 1e6).toFixed(2)} MB; manifest ${(list.reduce((a, e) => a + e.bytes, 0) / 1e6).toFixed(2)} MB`);
