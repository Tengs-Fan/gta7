// The opening call, the dialogue it continues into and phones used out on the street.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import MOVES from '../../src/assets/people/moves.json';
import { CrowdView } from '../../src/render/crowd';
import { Body, makeAct } from '../../src/render/people/body';
import { HAND } from '../../src/render/people/hands';
import { decodeMoves, type RawMoves } from '../../src/render/people/motions';
import { onCall } from '../../src/render/people/phone';
import { ARMS, HEAD, makeRig, type RestBone } from '../../src/render/people/rig';
import { Character } from '../../src/sim/entities';

await vi.hoisted(async () => {
  const { installCanvasStubs } = await import('../support/canvasStub');
  installCanvasStubs();
});

describe('handsets', () => {
  it('keeps the speaker at the ear and the microphone by the jaw while turning', () => {
    const moves = decodeMoves(MOVES as RawMoves);
    for (const name of ['male_adult_12', 'female_adult_03']) {
      const buf = readFileSync(`src/assets/people/${name}.glb`);
      const file = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
      const rig = makeRig(file.scenes[0].extras.rest as RestBone[]);
      const body = new Body(rig, name.startsWith('female') ? moves.f : moves.m, 5, 1);
      const solid = { height: () => 0, push: () => undefined };
      body.ground = solid.height;
      const act = makeAct();
      act.phone = 1;
      act.gaze = 1;
      for (let i = 0; i < 90; i++) {
        act.yaw = i * 0.015;
        act.look.set(Math.sin(act.yaw * 1.6), -0.1, Math.cos(act.yaw * 1.6));
        body.pose(act, 1 / 60, i / 60, i === 0, solid);
        const m = onCall(body, new THREE.Matrix4());
        const inv = body.headTurn(new THREE.Quaternion()).invert();
        const fromHead = (y: number) => new THREE.Vector3(0, y, -0.0065).applyMatrix4(m).sub(body.p[HEAD]!).applyQuaternion(inv);
        const ear = fromHead(0.095);
        expect(ear.distanceTo(new THREE.Vector3(-0.087, rig.eyes.y, 0))).toBeLessThan(0.012);
        const jaw = fromHead(-0.035);
        expect(jaw.z - ear.z).toBeGreaterThan(0.07);
        expect(ear.y - jaw.y).toBeGreaterThan(0.07);
        expect(body.hands[1]!.next).toBe(HAND.phone);
        for (const b of [ARMS[1], ARMS[1] + 1]) expect(body.p[b]!.distanceTo(body.p[b + 1]!)).toBeCloseTo(rig.length.get(b)!, 3);
      }
    }
  });

  it('continues through a call on foot and frees the hand for play, without touching a witness', () => {
    const look = { skin: 0xc68642, shirt: 0x2a2c33, pants: 0x34557f, hair: 0x15110e, hat: 0, height: 1, build: 1 };
    const kai = new Character(1, 'player', 0, 0, 0, look);
    const witness = new Character(2, 'civilian', 3, 0, 0, look);
    const crowd = new CrowdView();
    const phones = crowd.group.getObjectByName('held-phone') as THREE.InstancedMesh;
    const count = () => {
      crowd.sync([kai, witness], 0, -3, 1 / 60, kai.id);
      return phones.count;
    };
    expect(count()).toBe(0);
    kai.phoneTimer = 1;
    expect(count()).toBe(1);
    crowd.noteSaid('Mama Lou (phone)', 'Welcome home, baby.', 4);
    kai.phoneTimer = 0;
    expect(count()).toBe(1);
    witness.phoneTimer = 3;
    expect(count()).toBe(2);
    kai.inventory.give('pistol', 6);
    kai.inventory.current = 'pistol';
    expect(count()).toBe(1);
    kai.inventory.current = 'fists';
    kai.speed = 5;
    expect(count()).toBe(1);
    kai.speed = 0;
    expect(count()).toBe(2);
    crowd.noteSaid('', '', 0);
    expect(count()).toBe(1);
    expect(kai.phoneTimer).toBe(0);
    witness.phoneTimer = 0;
    expect(count()).toBe(0);
  });
});
