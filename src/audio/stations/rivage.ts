// Rivage. Broken electro beat with a dry, syncopated bass and a filtered
// clavinet sound. The upper strings answer the clav every other bar. A chase
// brings in a steady kick and opens up the filter on each reply.
import { DORIAN, MINOR, hz, makeSong, type Form, type Style } from './style';

const form: Form = [['intro', 4], ['a', 8], ['b', 8], ['break', 4], ['a2', 8], ['b', 8], ['outro', 4]];
const bounce = [[0, 3, 6, 9, 11, 14], [0, 2, 5, 7, 10, 14], [0, 3, 5, 8, 10, 13]];
const stabs = [[2, 7, 10, 15], [1, 6, 10, 13], [2, 6, 9, 14]];

export const rivage: Style = {
  bpm: [108, 117],
  echo: 0.29,
  song(r, bpm) {
    return makeSong(r, bpm, r.int(38, 44), r.chance(0.68) ? DORIAN : MINOR,
      [[0, 2, 3, 6], [0, 3, 5, 4], [0, 0, 6, 3, 0, 2, 3, 1]],
      [[5, 2, 6, 3], [3, 4, 6, 2, 3, 1, 0, 0], [6, 3, 2, 5]], form);
  },
  step(kit, song, b) {
    const { step, section, k, sd, chord, sbar } = b;
    const { variant } = song;
    const t = b.t + (step % 2 ? sd * 0.105 : 0);
    const lift = section === 'b';
    const thin = section === 'intro' || section === 'break' || section === 'outro';
    const drive = !thin || k > 0.4;
    const sweep = 0.47 + 0.53 * Math.sin(Math.PI * ((sbar % 4) + step / 16) / 4);
    if (drive) {
      if (step === 0 || step === 10 || (variant === 2 && step === 3) || (k > 0.36 && step % 4 === 0)) kit.kick(t, 0.86, 144, 47, 0.24);
      if (step === 4 || step === 12) kit.clap(t, 0.65);
      if (step % 4 === 2) kit.hat(t, lift && step < 14, 0.082);
      if (step === 15 && sbar % 2 === 1) kit.rim(t, 0.14, 0.25);
    }
    if (k > 0.08 && step % 2) kit.hat(t, false, (step % 4 === 1 ? 0.044 : 0.076) * k);
    if (b.top && lift && !step) kit.crash(t, 0.086);
    if (b.fill && (step === 13 || step === 15)) kit.snare(t, false, 0.33, 0.19);

    const hit = bounce[variant]!.indexOf(step);
    if (hit >= 0 && (drive || step === 0)) {
      const root = hit === 5 && b.fill ? b.nextChord : chord;
      const pitch = hz(song, root + (hit === 3 ? 4 : 0), hit === 1 || hit === 4 ? 1 : 0);
      kit.synth(t, pitch, sd * (hit === 0 ? 1.86 : 1.12), 'sawtooth', 0.15, 300 + k * 450, { filterEnv: true, release: 0.055 });
    }
    // The part starts on the seventh. The third slides down into place
    // while the two higher notes ring a fraction longer on a lifted bar.
    const stab = stabs[variant]!.indexOf(step);
    if (stab >= 0 && (drive || !(stab % 2))) {
      const tail = sd * (lift && stab % 2 ? 1.78 : 0.97);
      const cut = (thin ? 690 : 1390) * sweep + k * 1250;
      for (const d of [6, 2, 4, 8]) {
        kit.synth(t, hz(song, chord + d, 1), tail, 'sawtooth', 0.036, cut,
          { glide: d === 2 ? 1.029 : 1, glideTime: 0.032, filterEnv: true, detune: 8, send: stab === 3 ? 0.36 : 0.09, q: 1.7 });
      }
    }

    if (thin || lift || sbar % 2 === 1) {
      if (step === 0 && (lift || thin)) {
        for (const d of [2, 6]) kit.synth(t, hz(song, chord + d, 2), sd * 13, 'triangle', 0.036, 2200, { attack: 0.22, release: 0.27, detune: 12, verb: 0.33 });
      }
      if (step % 4 === (lift ? 1 : 2)) {
        const d = (lift ? song.motifB : song.motif)[4 * (sbar % 2) + (step >> 2)]!;
        if (d >= 0) kit.pluck(t, hz(song, d, 2), sd * 2.1, 0.094, 3300, { send: 0.38, verb: 0.22 });
      }
    }
  },
};
