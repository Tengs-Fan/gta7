// The game's own weapons (src/render/weaponModels.ts) as plain meshes for the gun shop's wall and counter:
//   npx tsx scripts/assets/places/arms.ts <baked places dir>   -> arms.json
import { writeFileSync } from 'node:fs';
import { GUN_IDS, gunGeometry, HELD_IDS, heldModel } from '../../../src/render/weaponModels';

const out: Record<string, unknown> = {};
for (const [id, g] of [...GUN_IDS.map((id) => [id, gunGeometry(id)] as const), ...HELD_IDS.map((id) => [id, heldModel(id)] as const)]) {
  const list = (name: string) => Array.from(g.getAttribute(name).array, (v) => Math.round(v * 1e4) / 1e4);
  const n = g.getAttribute('position').count;
  out[id] = { p: list('position'), n: list('normal'), c: list('color'), i: g.index ? Array.from(g.index.array) : Array.from({ length: n }, (_, i) => i) };
  g.computeBoundingBox();
  console.log(id, n, g.boundingBox!.min.toArray().map((v) => v.toFixed(2)).join(' '), g.boundingBox!.max.toArray().map((v) => v.toFixed(2)).join(' '));
}
writeFileSync(`${process.argv[2]}/arms.json`, JSON.stringify(out));
