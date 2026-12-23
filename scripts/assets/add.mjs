#!/usr/bin/env node
// Adds the street kit's textures and models (street.mjs) to src/assets without rebuilding or pruning the rest: some of the
// older sources can no longer be downloaded (Kenney's zips answer with a web page), so a full `npm run assets` cannot run.
// Reads only the source cache and touches no network. `node scripts/assets/add.mjs [set or model id...]`: all of
// them, or only those named, whose sources alone must then be in the cache.
import fs from 'node:fs';
import path from 'node:path';
import { bakedMaps, streetModels, streetSets } from './street.mjs';
import { OUT_DIR, ROOT, readSources, srcPath } from './lib.mjs';
import { writeLicenses } from './licenses.mjs';
import { boundsOf, io, sceneOf, sharp, triangleCount } from './pipeline.mjs';
import { buildTextureSet } from './textures.mjs';

const manifestFile = path.join(OUT_DIR, 'manifest.json');
const entries = new Map(JSON.parse(fs.readFileSync(manifestFile, 'utf8')).entries.map((e) => [e.id, e]));
let added = 0;

function emit(entry, buffer) {
  const dest = path.join(OUT_DIR, entry.file);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buffer);
  entries.set(entry.id, entry);
  added += buffer.length;
  console.log(`${entry.id} ${(buffer.length / 1024).toFixed(0)} KB`);
}

const texture = (set, map, buffer, width, height, license) =>
  emit({ id: `tex.${set}.${map}`, file: `textures/${set}/${map}.webp`, kind: 'texture', set, map, bytes: buffer.length, bounds: { width, height }, license }, buffer);

const only = new Set(process.argv.slice(2));
const wanted = (name) => only.size === 0 || only.has(name);

for (const def of streetSets.filter((d) => wanted(d.set))) for (const m of await buildTextureSet(def)) texture(def.set, m.map, m.buffer, m.width, m.height, def.license);
for (const def of bakedMaps.filter((d) => wanted(d.set))) {
  const src = sharp(srcPath(def.src));
  const img = (def.size ? src.resize(def.size, def.size, { kernel: 'lanczos3' }) : src).webp({ quality: def.quality, alphaQuality: 90, effort: 6, smartSubsample: false });
  const { data, info } = await img.toBuffer({ resolveWithObject: true });
  texture(def.set, def.map, data, info.width, info.height, def.license);
}
// The Blender scripts leave a model finished: in metres, on its origin, its textures small and in WebP. It is copied as it is.
for (const def of streetModels.filter((d) => wanted(d.id))) {
  const buffer = fs.readFileSync(srcPath(def.src));
  const doc = await io.readBinary(new Uint8Array(buffer));
  emit({ id: def.id, file: `models/street/${def.id.replaceAll('.', '_')}.glb`, kind: 'prop', bytes: buffer.length, bounds: boundsOf(sceneOf(doc)), triangles: triangleCount(doc), license: def.license, scale: 1 }, buffer);
}

const list = [...entries.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
fs.writeFileSync(manifestFile, `{"version":1,"entries":[\n${list.map((e) => `  ${JSON.stringify(e)}`).join(',\n')}\n]}\n`);
writeLicenses(readSources(), list, path.join(ROOT, 'LICENSES-ASSETS.md'));
console.log(`street kit ${(added / 1e6).toFixed(2)} MB; manifest ${(list.reduce((a, e) => a + e.bytes, 0) / 1e6).toFixed(2)} MB`);
