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

/** The mouth that says `samples` (one channel, `rate` a second). */
export function mouthTrack(samples: Float32Array, rate: number): MouthTrack {
  const n = Math.max(1, Math.ceil((samples.length / rate) * FPS));
  const step = rate / FPS;
  // Four bands, split by low-passes of two poles: up to 450 Hz (the voice itself, and closed vowels), to 1200 (open and round
  // ones), to 3400 (spread ones), and the hiss above.
  const pole = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate);
  const [a, b, c] = [pole(450), pole(1200), pole(3400)];
  const bands = [0, 1, 2, 3].map(() => new Float32Array(n));
  let [l0, l, m0, m, h0, h] = [0, 0, 0, 0, 0, 0];
  for (let f = 0; f < n; f++) {
    const to = Math.min(samples.length, Math.round((f + 1) * step));
    const from = Math.round(f * step);
    let [e0, e1, e2, e3] = [0, 0, 0, 0];
    for (let i = from; i < to; i++) {
      const s = samples[i]!;
      l0 += a * (s - l0);
      l += a * (l0 - l);
      m0 += b * (s - m0);
      m += b * (m0 - m);
      h0 += c * (s - h0);
      h += c * (h0 - h);
      e0 += l * l;
      e1 += (m - l) * (m - l);
      e2 += (h - m) * (h - m);
      e3 += (s - h) * (s - h);
    }
    const k = 1 / Math.max(1, to - from);
    [e0, e1, e2, e3].forEach((e, i) => (bands[i]![f] = Math.sqrt(e * k)));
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

const tracks = new WeakMap<AudioBuffer, MouthTrack>();

/** The mouth of a decoded clip, worked out the first time someone seen says it (a few ms). */
export function mouthOf(buffer: AudioBuffer): MouthTrack {
  let t = tracks.get(buffer);
  if (!t) tracks.set(buffer, (t = mouthTrack(buffer.getChannelData(0), buffer.sampleRate)));
  return t;
}
