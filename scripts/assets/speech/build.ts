// `npm run speech`: combines the Kokoro lines (render.py) and recorded DJ links in src/assets/speech/, with one
// 32 kbps mono MP3 per clip and speech.json, the index the sim and the audio read (src/sim/speech.ts).
//
// Clips: the mission dialogue (dialogue.ts), the police dispatcher's phrases (phrases.ts), the talk station's pieces,
// the barks and AzurLink's announcements (script.ts), the newsdesk's sentences and mission pieces (news.ts,
// missionNews.ts) and the music stations' DJs (djs.ts). Rendered lines are cached by model, voice, speed and text in
// GTA7_SPEECH_CACHE (~/.cache/gta7-speech), so a rerun renders only new lines. Each clip is trimmed, band-limited where
// it is heard down a phone line, levelled to the same loudness and encoded with ffmpeg; files the index no longer lists
// are removed.
//
// Another ffmpeg encodes the same take to other bytes, so after changing a few lines render only those: write what every
// clip says before the change (GTA7_SPEECH_LIST=before.json npm run speech, which renders nothing), then, after it,
// GTA7_SPEECH_SINCE=before.json npm run speech. A clip that says what it said keeps its file and its length.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { BarkKind, SpeechIndex } from '../../../src/sim/speech';
import { dialogueKey, phraseWords } from '../../../src/sim/speech';
import { StaticWorld } from '../../../src/world/staticWorld';
import { dialogueLines } from './dialogue';
import { HITS, type Track } from '../../../src/audio/stations/playlists';
import { DJS, type Line } from './djs';
import { MISSION_NEWS } from './missionNews';
import { newsSentences } from './news';
import { dispatchPhrases, sheriffPhrases, zoneNames } from './phrases';
import { BARKS, CAST, MONORAIL_PA, PHONE_ROLES, SAY, SPEAKERS, TALK } from './script';
import { SHOW_PIECES } from './shows';

const RATE = 24000;
const HERE = new URL('.', import.meta.url).pathname;
const OUT = new URL('../../../src/assets/speech/', import.meta.url).pathname;
const PYTHON = process.env.GTA7_TTS_PYTHON ?? join(homedir(), 'Projects/VENVS/gta7-tts/bin/python');
const CACHE = process.env.GTA7_SPEECH_CACHE ?? join(homedir(), '.cache/gta7-speech');

/** One line as Kokoro reads it. */
interface Take {
  voice: string;
  text: string;
  speed: number;
  /** Heard down a phone line or a radio link. */
  phone?: boolean | 'headset';
}

/** One clip: its takes in order, with a pause between them. */
interface Clip {
  id: string;
  takes: Take[];
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const hash = (s: string) => createHash('sha1').update(s).digest('hex');
/** A Mandarin voice: Kokoro-82M v1.1-zh's (render.py reads its takes with that model). */
const zh = (voice: string) => /^z[fm]_\d{3}/.test(voice);
/** The text as Kokoro reads it: SAY's respellings are English, so a Mandarin take is read as written. */
const recorded = (t: Take) => t.voice.startsWith('sound-');
const spoken = (t: Take) => (zh(t.voice) || recorded(t) ? t.text : SAY.reduce((s, [re, say]) => s.replace(re, say), t.text));
const wavOf = (t: Take) => join(CACHE, `${hash(`${zh(t.voice) ? 'kokoro-82m-v1.1-zh' : 'kokoro-82m-v1.0'}|${t.voice}|${t.speed}|${spoken(t)}`)}.wav`);
/** A DJ's announce frame filled in with a hit (a title's own closing full stop gives way to the frame's). */
const announce = (frame: string, hit: Track) => frame.replace('{artist}', hit.artist).replace('{title}', hit.title.replace(/\.$/, ''));

const world = new StaticWorld();
const clips: Clip[] = [];
const index: SpeechIndex = {
  clips: {},
  dialogue: {},
  dispatch: {},
  talk: {
    azura: { host: [], call: [], news: [], ad: [], ident: [], serial: [] },
    bowl: { host: [], call: [], news: [], ad: [], ident: [], serial: [] },
    sapr: { host: [], call: [], news: [], ad: [], ident: [], serial: [] },
    static: { host: [], call: [], news: [], ad: [], ident: [], serial: [] },
  },
  adSeries: {},
  barks: {} as Record<BarkKind, string[][]>,
  idents: {},
  dj: {},
  tracks: {},
  news: {},
  missionNews: {},
  pa: {},
};

for (const line of dialogueLines(world)) {
  const role = SPEAKERS[line.speaker];
  if (!role) throw new Error(`No voice for "${line.speaker}": add the speaker to SPEAKERS in script.ts`);
  const id = `dlg-${role}-${hash(line.text).slice(0, 10)}`;
  clips.push({ id, takes: [{ voice: CAST[role], text: line.text, speed: 1, phone: role === 'pilot' || role === 'mira' ? 'headset' : false }] });
  index.dialogue[dialogueKey(line.speaker, line.text)] = id;
}
for (const [role, phrase] of [...dispatchPhrases(world).map((p) => ['dispatch', p] as const), ...sheriffPhrases().map((p) => ['sheriff', p] as const)]) {
  const words = phraseWords(phrase).join(' ');
  const id = `dsp-${slug(words)}`;
  clips.push({ id, takes: [{ voice: CAST[role], text: phrase, speed: 1 }] });
  index.dispatch[words] = id;
}
const series: Record<string, string[]> = {};
for (const piece of [...TALK, ...SHOW_PIECES]) {
  const id = `talk-${piece.id}`;
  const speed = piece.kind === 'ad' ? 1.05 : 1;
  clips.push({ id, takes: piece.lines.map(([role, text, opts]) => ({ voice: CAST[role], text, speed: opts?.speed ?? speed, phone: opts?.phone ?? PHONE_ROLES.has(role) })) });
  // A campaign is in the ad pools as its first part, and its parts under that part's id.
  if (piece.series) (series[piece.series] ??= [])[piece.part! - 1] = id;
  if ((piece.part ?? 1) > 1) continue;
  for (const show of piece.shows ?? [piece.show ?? 'azura']) index.talk[show][piece.kind].push(id);
}
for (const parts of Object.values(series)) index.adSeries[parts[0]!] = parts;
for (const text of newsSentences(zoneNames(world))) {
  const id = `news-${hash(text).slice(0, 10)}`;
  clips.push({ id, takes: [{ voice: CAST.dolores, text, speed: 1 }] });
  index.news[text] = id;
}
for (const [mission, piece] of Object.entries(MISSION_NEWS)) {
  const read = (id: string, lines: readonly string[]) => {
    clips.push({ id, takes: lines.map((text) => ({ voice: CAST.dolores, text, speed: 1 })) });
    return id;
  };
  const breaking = read(`news-m-${mission}`, piece.breaking);
  index.missionNews[mission] = piece.followUp ? { breaking, followUp: read(`news-m-${mission}-later`, piece.followUp) } : { breaking };
}
for (const [station, dj] of Object.entries(DJS)) {
  const s = dj.slug ?? slug(station);
  const speed = dj.speed ?? 1;
  const clip = (id: string, line: Line) => {
    clips.push({ id, takes: typeof line === 'string' ? [{ voice: dj.voice, text: line, speed }] : line.map(([voice, text]) => ({ voice, text, speed })) });
    return id;
  };
  const links = (index.dj[station] = {} as (typeof index.dj)[string]);
  for (const [kind, lines] of Object.entries(dj.links) as Array<[keyof typeof dj.links, readonly Line[]]>) {
    const ids = lines.map((line, i) => clip(kind === 'ident' ? `ident-${s}-${i}` : `dj-${s}-${slug(kind)}-${i}`, line));
    if (kind === 'ident') index.idents[station] = ids;
    else links[kind] = ids;
  }
  index.tracks[station] = HITS[station]!.map((hit, i) => ({
    front: clip(`dj-${s}-front-${i}`, announce(dj.front[i % dj.front.length]!, hit)),
    back: clip(`dj-${s}-back-${i}`, announce(dj.back[i % dj.back.length]!, hit)),
  }));
}
for (const [kind, set] of Object.entries(BARKS) as Array<[BarkKind, (typeof BARKS)[BarkKind]]>) {
  index.barks[kind] = set.voices.map((voice) =>
    set.lines.map((text, i) => {
      const id = `bark-${slug(kind)}-${slug(voice)}-${i}`;
      clips.push({ id, takes: [{ voice, text, speed: set.speed ?? 1 }] });
      return id;
    }),
  );
}

for (const [stop, lines] of Object.entries(MONORAIL_PA.lines)) {
  index.pa[stop] = lines.map((text, i) => {
    const id = `pa-${slug(stop)}-${i}`;
    clips.push({ id, takes: [{ voice: MONORAIL_PA.voice, text, speed: 1 }] });
    return id;
  });
}

/** What a clip is made from: a clip with the same is the same recording. */
const says = (c: Clip) => JSON.stringify(c.takes.map((t) => [t.voice, t.speed, spoken(t), t.phone ?? false]));
if (process.env.GTA7_SPEECH_LIST) {
  writeFileSync(process.env.GTA7_SPEECH_LIST, JSON.stringify(Object.fromEntries(clips.map((c) => [c.id, says(c)])), null, 1));
  process.exit(0);
}
const since = process.env.GTA7_SPEECH_SINCE ? (JSON.parse(readFileSync(process.env.GTA7_SPEECH_SINCE, 'utf8')) as Record<string, string>) : null;
// Retain the shipped Sound performances when rebuilding the procedural speech.
const takes = process.env.GTA7_DJ_TAKES;
const old = existsSync(join(OUT, 'speech.json')) ? (JSON.parse(readFileSync(join(OUT, 'speech.json'), 'utf8')) as SpeechIndex).clips : {};
/** Kept as it is on disk. */
const kept = (c: Clip) => (recorded(c.takes[0]!) ? !takes : since?.[c.id] === says(c)) &&
  c.id in old && existsSync(join(OUT, `${c.id}.mp3`));
const made = clips.filter((c) => !kept(c));
if (since) console.log(`making ${made.length} clips, keeping ${clips.length - made.length}`);

// Render the takes that are not cached yet.
mkdirSync(CACHE, { recursive: true });
const todo = new Map<string, Take>();
for (const c of made) for (const t of c.takes) {
  if (recorded(t)) {
    if (!takes || !existsSync(join(takes, c.id + '.wav'))) throw new Error('Missing DJ recording for ' + c.id);
  } else if (!existsSync(wavOf(t))) todo.set(wavOf(t), t);
}
if (todo.size > 0) {
  console.log(`rendering ${todo.size} lines`);
  const jobs = [...todo].map(([out, t]) => ({ out, voice: t.voice, text: spoken(t), speed: t.speed }));
  execFileSync(PYTHON, [join(HERE, 'render.py')], { input: JSON.stringify(jobs), stdio: ['pipe', 'inherit', 'inherit'], env: { ...process.env, HF_HUB_DISABLE_TELEMETRY: '1' } });
}

/** Samples of a 16-bit mono WAV, as floats. */
function readWav(file: string): Float32Array {
  const b = readFileSync(file);
  let p = 12;
  while (b.toString('ascii', p, p + 4) !== 'data') p += 8 + b.readUInt32LE(p + 4);
  const n = b.readUInt32LE(p + 4) / 2;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = b.readInt16LE(p + 8 + i * 2) / 32768;
  return out;
}

function writeWav(file: string, x: Float32Array): void {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(36 + x.length * 2, 4);
  b.write('WAVEfmt ', 8, 'ascii');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii');
  b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i]!)) * 32767), 44 + i * 2);
  writeFileSync(file, b);
}

/** The take without its leading and trailing silence (40 ms kept on either side). */
function trim(x: Float32Array): Float32Array {
  let a = 0;
  let b = x.length - 1;
  while (a < b && Math.abs(x[a]!) < 0.01) a++;
  while (b > a && Math.abs(x[b]!) < 0.01) b--;
  const pad = Math.round(0.04 * RATE);
  return x.slice(Math.max(0, a - pad), Math.min(x.length, b + pad));
}

/** A second-order section (RBJ cookbook), run over `x` in place. */
function biquad(x: Float32Array, type: 'highpass' | 'lowpass', hz: number): void {
  const w = (2 * Math.PI * hz) / RATE;
  const alpha = Math.sin(w) / Math.SQRT2;
  const cos = Math.cos(w);
  const k = type === 'lowpass' ? (1 - cos) / 2 : (1 + cos) / 2;
  const b0 = k;
  const b1 = type === 'lowpass' ? 1 - cos : -(1 + cos);
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i]!;
    const y0 = (b0 * x0 + b1 * x1 + k * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    x[i] = y0;
  }
}

/** A phone line: 300 Hz to 3.4 kHz, 24 dB per octave on either side. */
function phoneLine(x: Float32Array): void {
  biquad(x, 'highpass', 300);
  biquad(x, 'highpass', 300);
  biquad(x, 'lowpass', 3400);
  biquad(x, 'lowpass', 3400);
}

/** Levels a clip to -20 dBFS RMS over its voiced samples, peaks held under -1 dBFS. */
function level(x: Float32Array): void {
  let ss = 0;
  let n = 0;
  let peak = 0;
  for (const v of x) {
    peak = Math.max(peak, Math.abs(v));
    if (Math.abs(v) > 0.02) {
      ss += v * v;
      n++;
    }
  }
  const g = Math.min(0.1 / Math.sqrt(ss / Math.max(1, n)), 0.89 / peak);
  for (let i = 0; i < x.length; i++) x[i]! *= g;
}

/** Seconds of quiet between two takes of a clip: shorter when the other speaker answers. */
const PAUSE_SAME = 0.35;
const PAUSE_TURN = 0.22;

mkdirSync(OUT, { recursive: true });
const tmp = join(CACHE, 'clip.wav');
const written = new Set<string>();
for (const c of clips) {
  if (kept(c)) {
    index.clips[c.id] = old[c.id]!;
    written.add(`${c.id}.mp3`);
    continue;
  }
  const parts: Float32Array[] = [];
  c.takes.forEach((t, i) => {
    if (i > 0) parts.push(new Float32Array(Math.round((t.voice === c.takes[i - 1]!.voice ? PAUSE_SAME : PAUSE_TURN) * RATE)));
    const x = trim(readWav(recorded(t) ? join(takes!, c.id + '.wav') : wavOf(t)));
    if (t.phone === 'headset') {
      // A cabin intercom keeps a little more body and air than a phone.
      biquad(x, 'highpass', 200);
      biquad(x, 'lowpass', 4200);
    } else if (t.phone) phoneLine(x);
    parts.push(x);
  });
  const x = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    x.set(p, o);
    o += p.length;
  }
  level(x);
  writeWav(tmp, x);
  const file = `${c.id}.mp3`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-ac', '1', '-ar', String(RATE), '-codec:a', 'libmp3lame', '-b:a', '32k', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', join(OUT, file)]);
  index.clips[c.id] = Math.round((x.length / RATE) * 1000) / 1000;
  written.add(file);
}
rmSync(tmp, { force: true });

for (const f of readdirSync(OUT)) {
  if (f.endsWith('.mp3') && !written.has(f)) {
    rmSync(join(OUT, f));
    console.log(`removed stale ${f}`);
  }
}
writeFileSync(join(OUT, 'speech.json'), `${JSON.stringify(index, null, 1)}\n`);
// What each clip says and in which language (its first voice's: 'z' is Mandarin), for check.py (not shipped).
writeFileSync(join(CACHE, 'lines.json'), JSON.stringify(Object.fromEntries(clips.map((c) => [c.id, { text: c.takes.map((t) => t.text).join(' '), lang: c.takes[0]!.voice[0] }]))));

const bytes = [...written].reduce((s, f) => s + readFileSync(join(OUT, f)).length, 0);
const seconds = Object.values(index.clips).reduce((a, b) => a + b, 0);
console.log(`${written.size} clips, ${(seconds / 60).toFixed(1)} min, ${(bytes / 1048576).toFixed(2)} MB`);
