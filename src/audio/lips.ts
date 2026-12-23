// What a mouth does as a recorded line is said, worked out from the clip itself once it is decoded: how far it is open
// (how loud the voice is, more for an open vowel than a closed one, hardly at all for an s) and how its lips are drawn
// (spread for ee and s, round for oo), FPS times a second.

export interface Mouth {
  /** 0 shut .. 1 as wide as a voice opens it. */
  open: number;
  /** -1 round .. 1 spread. */
  wide: number;
}

export const FPS = 50;

export class MouthTrack {
  constructor(private readonly open: Float32Array, private readonly wide: Float32Array) {}

  /** The mouth `t` seconds into the clip, into `out`. */
  at(t: number, out: Mouth): Mouth {
    const u = Math.max(0, t * FPS - 0.5);
    const i = Math.min(this.open.length - 1, Math.floor(u));
    const j = Math.min(this.open.length - 1, i + 1);
    const f = Math.min(1, u - i);
    out.open = (this.open[i] ?? 0) * (1 - f) + (this.open[j] ?? 0) * f;
    out.wide = (this.wide[i] ?? 0) * (1 - f) + (this.wide[j] ?? 0) * f;
    return out;
  }
}

/** The spectrum of `re` (`im` all 0), in place; their length is a power of two. */
function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const x = re[i]!;
      re[i] = re[j]!;
      re[j] = x;
    }
  }
  for (let len = 2; len <= n; len *= 2) {
    const a = (-2 * Math.PI) / len;
    for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(a * k);
      const s = Math.sin(a * k);
      for (let i = k; i < n; i += len) {
        const j = i + len / 2;
        const x = re[j]! * c - im[j]! * s;
        const y = re[j]! * s + im[j]! * c;
        re[j] = re[i]! - x;
        im[j] = im[i]! - y;
        re[i]! += x;
        im[i]! += y;
      }
    }
  }
}

/** The mouth that says `whole` (one channel, `fullRate` a second). */
export function mouthTrack(whole: Float32Array, fullRate: number): MouthTrack {
  const work = listen(whole, fullRate);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}

/** ...worked out a third of a second of it at a time. */
function* listen(whole: Float32Array, fullRate: number): Generator<undefined, MouthTrack> {
  // (Speech has nothing above 9 kHz that a mouth shows: fewer samples, a third of the work.)
  const thin = Math.max(1, Math.floor(fullRate / 18000));
  const rate = fullRate / thin;
  const samples = thin === 1 ? whole : Float32Array.from({ length: Math.floor(whole.length / thin) }, (_, i) => {
    let s = 0;
    for (let k = 0; k < thin; k++) s += whole[i * thin + k]!;
    return s / thin;
  });
  const n = Math.max(1, Math.ceil((samples.length / rate) * FPS));
  const step = rate / FPS;
  // The spectrum of each moment in four bands: up to 520 Hz (the voice itself, and closed vowels), to 1400 (open and
  // round ones), to 3600 (spread ones), and the hiss above.
  const size = 2 ** Math.round(Math.log2(rate / 45));
  const [re, im] = [new Float32Array(size), new Float32Array(size)];
  const hann = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  const edges = [80, 520, 1400, 3600, 9000].map((hz) => Math.min(size / 2, Math.round((hz * size) / rate)));
  const bands = [0, 1, 2, 3].map(() => new Float32Array(n));
  for (let f = 0; f < n; f++) {
    if (f % 16 === 15) yield;
    const from = Math.round((f + 0.5) * step - size / 2);
    for (let i = 0; i < size; i++) {
      re[i] = from + i >= 0 && from + i < samples.length ? samples[from + i]! * hann[i]! : 0;
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 0; b < 4; b++) {
      let e = 0;
      for (let i = edges[b]!; i < edges[b + 1]!; i++) e += re[i]! ** 2 + im[i]! ** 2;
      bands[b]![f] = Math.sqrt(e) / size;
    }
  }
  const [low, mid, high, hiss] = bands as [Float32Array, Float32Array, Float32Array, Float32Array];
  // As loud as this voice gets, but for its few loudest moments.
  const loud = Float32Array.from({ length: n }, (_, f) => low[f]! + mid[f]! + high[f]!);
  const sorted = [...loud].sort((x, y) => x - y);
  const top = Math.max(1e-4, sorted[Math.floor(n * 0.92)]!);
  const open = new Float32Array(n);
  const wide = new Float32Array(n);
  // What this voice sounds like on the whole: a vowel is told by how it differs.
  let [sum, sm, sh] = [0, 0, 0];
  for (let f = 0; f < n; f++) if (loud[f]! > top * 0.25) {
    sum += loud[f]!;
    sm += mid[f]!;
    sh += high[f]!;
  }
  const [midOf, highOf] = [sm / (sum || 1), sh / (sum || 1)];
  for (let f = 0; f < n; f++) {
    const e = loud[f]! / top;
    if (e < 0.06) continue;
    const s = hiss[f]! / (hiss[f]! + loud[f]!);
    const vowel = Math.min(1.5, mid[f]! / loud[f]! / (midOf || 1));
    const bright = Math.log2(Math.max(0.05, high[f]! / loud[f]! / (highOf || 1)));
    const shut = 1 - Math.min(1, Math.max(0, s - 0.3) * 2.2);
    open[f] = Math.min(1, Math.min(1.1, e) ** 0.8 * (0.25 + 0.5 * vowel) * shut);
    wide[f] = Math.min(1, Math.max(-1, bright + Math.max(0, s - 0.3) * 1.6)) * Math.min(1, e * 3);
  }
  // A mouth takes a moment: evened over its neighbours.
  const even = (x: Float32Array) => Float32Array.from(x, (v, i) => 0.25 * (x[i - 1] ?? 0) + 0.5 * v + 0.25 * (x[i + 1] ?? 0));
  return new MouthTrack(even(open), even(wide));
}

const tracks = new WeakMap<AudioBuffer, MouthTrack | Generator<undefined, MouthTrack>>();

/**
 * The mouth of a decoded clip, worked out as someone seen begins to say it: a bit a frame (under a millisecond), so it
 * is still shut for the clip's first tenth of a second or two (null).
 */
export function mouthOf(buffer: AudioBuffer): MouthTrack | null {
  let t = tracks.get(buffer);
  if (t instanceof MouthTrack) return t;
  if (!t) tracks.set(buffer, (t = listen(buffer.getChannelData(0), buffer.sampleRate)));
  for (let i = 0; i < 2; i++) {
    const { done, value } = t.next();
    if (!done) continue;
    tracks.set(buffer, value);
    return value;
  }
  return null;
}
