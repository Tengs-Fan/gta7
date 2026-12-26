// One handset for the crowd. Its speaker is at the top of the screen (-z), the camera on the back.
// The centre is 3 cm above the grip used when checking messages or filming.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ModelBuilder, box } from '../furniture';
import type { Body } from './body';
import { HAND, type Grip } from './hands';
import { ARMS, handFrame, HEAD, Q, V } from './rig';

const speaker = V().set(0, 0.095, -0.0065);

export function phoneGeometry(): THREE.BufferGeometry {
  const m = new ModelBuilder();
  m.add('rim', new RoundedBoxGeometry(0.073, 0.15, 0.012, 1, 0.0045).translate(0, 0.03, 0), 0x878e96);
  m.add('back', box(0.067, 0.144, 0.001, 0, 0.03, 0.006), 0x253344);
  m.add('glass', box(0.068, 0.144, 0.001, 0, 0.03, -0.006), 0x0c1423);
  m.add('earpiece', box(0.019, 0.002, 0.001, speaker.x, speaker.y, speaker.z), 0x848c92);
  m.add('power', box(0.003, 0.018, 0.006, 0.037, 0.078, 0), 0x22262a);
  m.add('volume', box(0.002, 0.032, 0.005, -0.0365, 0.047, 0), 0x22262a);
  m.add('camera', new THREE.CylinderGeometry(0.008, 0.008, 0.003, 10).rotateX(Math.PI / 2).translate(0.023, 0.092, 0.007), 0x131821);
  m.add('flash', box(0.006, 0.006, 0.001, 0.008, 0.092, 0.0066), 0xffedc7);
  return m.build('handset');
}

// Across the back, fingers towards the top of the phone and thumb on its trailing edge.
const CALL: Grip = {
  q: handFrame(V().set(-0.075, 1, 0), V().set(-1, -0.075, 0), Q()),
  wrist: V().set(0.022, -0.092, 0.03),
  pose: HAND.phone,
};
const frame = new THREE.Matrix4();
const turn = Q(), ear = V(), offset = V(), elbow = V();
const tilt = Q().setFromEuler(new THREE.Euler(-0.81, -Math.PI / 2 + 0.36, 0, 'XYZ'));

/** Keep the captured arm as he lifts the phone, then seat the earpiece against the ear even as he turns his head. */
export function onCall(b: Body, out: THREE.Matrix4): THREE.Matrix4 {
  b.headTurn(turn);
  ear.set(-0.086, b.rig.eyes.y - 0.003, 0.002).multiplyScalar(b.k).applyQuaternion(turn).add(b.p[HEAD]!);
  turn.multiply(tilt);
  ear.sub(offset.copy(speaker).applyQuaternion(turn));
  frame.makeRotationFromQuaternion(turn).setPosition(ear);
  elbow.subVectors(b.p[ARMS[1] + 1]!, b.p[ARMS[1]]!);
  b.hold(1, frame, CALL, elbow, b.phone);
  return b.carried(1, CALL, out);
}
