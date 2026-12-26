import { Rng } from '../core/rng';
import type { NodeTally } from './tally';

// A single cylinder firing every second revolution at 1,800 rpm, its exhaust
// and tin casing over the alternator hum. The governor hunts a little. Keep
// the phase periodic, including the alternator, so the loop has no splice.
export function generatorCycle(samples: Float32Array): void {
  const tau = 2 * Math.PI;
  const rng = new Rng(1484);
  let intake = 0, caseNoise = 0;
  for (let k = 0; k < samples.length; k++) {
    const u = tau * k / samples.length;
    const turn = 15 * u + 0.032 * Math.sin(5 * u) + 0.054 * Math.sin(2 * u);
    const phase = turn % tau;
    const combustion = Math.exp(-phase * 0.94);
    const shell = Math.sin(12 * turn) + 0.69 * Math.sin(17 * turn) + 0.3 * Math.sin(49 * turn);
    // Air rushing round the fan and a rasp behind each exhaust pulse.
    const noise = 2 * rng.next() - 1;
    intake += (noise - intake) * 0.48;
    caseNoise += (intake - caseNoise) * 0.11;
    const air = (0.061 + 0.23 * combustion) * (intake + 1.3 * caseNoise);
    samples[k] = (0.2 * Math.sin(4 * turn) + 0.14 * Math.sin(8 * turn)) * (0.8 + 0.18 * Math.sin(turn))
      + 0.24 * combustion * (Math.sin(6 * turn) + shell) + 0.032 * Math.sin(3 * turn) + air;
  }
}

/** One loop, only within earshot on the ridge, with the belt coasting down after the cut. */
export class PassGenerator {
  readonly motor: AudioBufferSourceNode;
  readonly volume: AudioParam;
  readonly pan: AudioParam;

  constructor(ctx: AudioContext, bus: AudioNode, nodes: NodeTally) {
    const source = this.motor = ctx.createBufferSource();
    source.buffer = ctx.createBuffer(1, 16000, 16000);
    generatorCycle(source.buffer.getChannelData(0));
    source.loop = true;
    const gain = ctx.createGain(), panner = ctx.createStereoPanner();
    this.volume = gain.gain;
    this.volume.value = 0;
    this.pan = panner.pan;
    source.connect(gain).connect(panner).connect(bus);
    nodes.track('passGenerator', source);
    source.start();
  }

  stop(now: number, switchedOff = false): void {
    const t = now + (switchedOff ? 0.275 : 0);
    const duration = switchedOff ? 1.15 : 0.09;
    if (switchedOff) this.motor.playbackRate.setTargetAtTime(0.078, t, 0.47);
    this.volume.setTargetAtTime(0, t, duration / 4);
    this.motor.stop(t + duration);
  }
}
