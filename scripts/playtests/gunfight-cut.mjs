#!/usr/bin/env node
// Cuts a gunfight playtest's video (scripts/playtests/gunfight.mjs --video) into one clip per segment, from the
// `seg <name> <ms>` notes in its report.json (page time, which runs about as the video does from navigation):
//
//   node scripts/playtests/gunfight-cut.mjs <run dir> <clips dir> [prefix]
//
// writes <clips dir>/<prefix>-<segment>.mp4 (H.264), half a second either side of each segment.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [run, outDir, prefix = 'clip'] = process.argv.slice(2);
if (!run || !outDir) throw new Error('usage: gunfight-cut.mjs <run dir> <clips dir> [prefix]');
mkdirSync(outDir, { recursive: true });
const report = JSON.parse(readFileSync(join(run, 'report.json'), 'utf8'));
const marks = new Map();
for (const n of report.notes) {
  const m = /^seg (\S+) (\d+)$/.exec(n);
  if (m) marks.set(m[1], Number(m[2]) / 1000);
}
for (const [name, start] of marks) {
  if (name.endsWith('-end')) continue;
  const end = marks.get(`${name}-end`);
  if (end === undefined) continue;
  const from = Math.max(0, start - 0.5);
  const out = join(outDir, `${prefix}-${name}.mp4`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', from.toFixed(2), '-i', join(run, 'video.webm'), '-t', (end - from + 0.5).toFixed(2), '-c:v', 'libx264', '-crf', '22', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-an', out]);
  console.log(out);
}
