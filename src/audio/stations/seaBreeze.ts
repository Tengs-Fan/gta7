// 海風電台. Piano ballads with a singing, slightly bent lead and a second
// guitar answering it in the last two beats. The chorus opens into strings.
// A faster heartbeat brings up the drummer and an octave below the piano.
import { chord, hz, MAJOR, makeSong, MINOR, type Form, type Style } from './style';

const form: Form = [['intro', 4], ['a', 8], ['a2', 8], ['b', 8], ['break', 4], ['b', 8], ['outro', 4]];
const figures = [[0, 4, 7, 9, 4, 7, 2, 6], [0, 7, 9, 4, 6, 2, 4, 7], [0, 4, 6, 9, 2, 7, 4, 6]];
const steps = [[0, 3, 6, 10], [0, 4, 7, 9], [2, 5, 8, 12]];

export const seaBreeze: Style = {
  bpm: [79, 91],
  echo: 0.21,
  song(r, bpm) {
    return makeSong(r, bpm, r.int(41, 46), r.chance(0.6) ? MAJOR : MINOR,
      [[0, 2, 3, 1, 5, 4, 3, 4], [3, 4, 2, 5, 3, 2, 1, 4], [0, 4, 2, 3, 1, 5, 6, 4]],
      [[5, 2, 4, 0, 1, 3, 4, 4], [3, 0, 2, 5, 1, 4, 0, 0], [2, 3, 4, 1, 3, 6, 4, 0]], form);
  },
  step(kit, s, b) {
    const { t, sd, step, section, sbar, k } = b;
    const chorus = section === 'b';
    const solo = section === 'intro' || section === 'outro' || section === 'break';
    const drums = !solo || k > 0.32;
    const reply = sbar % 2 === 1;
    if (!(step % 2)) {
      const d = figures[s.variant]![step >> 1]!;
      kit.epiano(t, hz(s, b.chord + d, 1), sd * (step === 0 ? 7 : 3.65), step % 4 === 0 ? 0.088 : 0.06, 0.27);
      if (drums) kit.hat(t, chorus && step === 14, 0.045 + 0.035 * k);
      if (k > 0.12 && step % 4) kit.synth(t, hz(s, b.chord, 0), sd * 1.2, 'triangle', 0.12 * k, 630);
    }
    if (step === 0 || (step === 10 && drums)) {
      kit.synth(t, hz(s, b.chord + (step === 10 && reply ? 4 : 0), 0), sd * (step === 0 ? 8.55 : 5.4), 'triangle', 0.165, 610, { attack: 0.025 });
      if (drums) kit.kick(t, 0.64, 110, 47, 0.25);
    }
    if (drums && (step === 4 || step === 12)) {
      if (chorus || k > 0.52) kit.snare(t, false, 0.61, 0.2);
      else kit.rim(t, 0.124, 0, 0.28);
    }
    if (k > 0.08 && step % 2) kit.hat(t, false, k * 0.041);
    if (b.fill && drums && step >= 13) kit.tom(t, 154 - 18 * (step - 13), 0.19 + k * 0.11, 0.23);
    if (!step && (chorus || section === 'a2')) {
      if (b.top && chorus) kit.crash(t, 0.074);
      for (const f of chord(s, b.chord, 2, 3)) kit.synth(t, f, sd * 15, 'sawtooth', 0.021, 1380, { detune: 9, attack: 0.42, release: 0.46, verb: 0.33 });
    }
    if (solo) {
      if (step === 3 || step === 11) kit.strum(t, chord(s, b.chord, 1, 4), sd * 4, 0.043, step > 10, 0.018, { verb: 0.3 });
      return;
    }
    const rhythm = steps[s.variant]!;
    const i = rhythm.indexOf(step);
    if (i >= 0) {
      const d = (chorus ? s.motifB : s.motif)[i + (reply ? 4 : 0)]!;
      if (d < 0) return;
      const length = (rhythm[i + 1] ?? 16) - step;
      const f = hz(s, i === 3 && reply ? b.chord + 2 : d, 2);
      kit.synth(t, f, sd * (length - 0.37), 'triangle', 0.105, 2760,
        { glide: 0.948, glideTime: 0.085, vibrato: [5.4, chorus ? 16 : 9], attack: 0.038, release: 0.175, send: 0.21, verb: 0.29 });
    } else if (reply && (step === 11 || step === 14)) {
      kit.pluck(t, hz(s, b.chord + (step === 11 ? 4 : 2), 2), sd * 1.6, 0.069, 2350, { verb: 0.23, send: 0.2 });
    }
  },
};
