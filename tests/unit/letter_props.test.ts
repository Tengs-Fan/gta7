import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AvatarCrowd, CAST, MAIL_CAST } from '../../src/render/avatars';
import type { CountryView } from '../../src/render/country';
import { buildCountryLetters } from '../../src/render/country/letterProps';
import { louNote } from '../../src/sim/home';
import { MailCast } from '../../src/sim/letters/cast';
import { mailState } from '../../src/sim/letters/state';
import { BIRD, CORN, endStack, HOLLISTER, POST_OFFICE, TESS } from '../../src/sim/letters/trail';
import { Sim } from '../../src/sim/sim';
import { CURB_H } from '../../src/world/constants';
import { SUMMIT } from '../../src/world/country/kestrelRoute';
import { KESTREL_CAIRN } from '../../src/world/country/kestrelTrail';
import { localX, localZ } from '../../src/world/frame';
import { installCanvasStubs } from '../support/canvasStub';
import { input, step, teleport, world } from './helpers';

const w = world();
function fixture() {
  installCanvasStubs();
  const moving = new THREE.Group(), kitTextures: THREE.Texture[] = [];
  const update = buildCountryLetters({ world: w, moving, city: { kitTextures } } as CountryView);
  const meshes = moving.children as THREE.Mesh[];
  const mesh = (name: string) => meshes.find(m => m.name === 'letter-' + name)!;
  return { update, meshes, mesh, kitTextures };
}

describe('Not One Postcard • paper trail', () => {
  it('keeps all three speakers’ faces and uniforms across seeds and changes in spawn order', () => {
    const visit = (seed: number, extras: number) => {
      const sim = new Sim({ world: w, seed, ambient: false, police: false });
      const cast = new MailCast(sim);
      const crowd = new AvatarCrowd(() => {}, () => {});
      // The actual face picker and dye pass only need the loaded scans’ names.
      const names = [...CAST.mission, ...Object.values(MAIL_CAST).flat()];
      Object.assign(crowd, { people: new Map(names.map(name => [name, { name, skins: [] }])) });
      for (let i = 0; i < extras; i++) sim.spawnCharacter('civilian', 0, 0);
      const ordinary = sim.spawnCharacter('mission', 0, 0);
      expect(CAST.mission).toContain(crowd['castOf'](ordinary, false)!.person.name);
      return ([
        ['corn', CORN, 'mail_deputy', 'police_male_07', 0x24446c],
        ['market', POST_OFFICE, 'mail_nell', 'business_female_01', 0x10717b],
        ['summit', BIRD, 'mail_vic', 'security_male_01', 0xcb3e29],
      ] as const).map(([stage, at, tag, scan, shirt]) => {
        teleport(sim, at.x, at.z);
        cast.update(stage);
        const actor = sim.characters.find(c => !c.removed && c.missionTag === tag)!;
        expect(actor.contact).toBe('');
        expect(actor.woman).toBe(stage === 'market');
        expect(actor.appearance.shirt).toBe(shirt);
        const body = crowd['castOf'](actor, false)!;
        expect(body.person.name).toBe(scan);
        return { clothes: actor.appearance, dye: body.dye };
      });
    };
    expect(visit(3, 0)).toEqual(visit(17, 5));
  });

  it('puts out the first bookmark only once offered and keeps physical clues in step even with directions off', () => {
    const sim = new Sim({ world: w, ambient: false, police: false });
    const { update, meshes } = fixture();
    const books = endStack(w)!;
    function visible(at: { x: number; z: number }, view: Sim | null = sim) {
      update(0, 0, view, { ...at, y: w.groundHeight(at.x, at.z) + 2 });
      return meshes.filter(m => m.visible).map(m => m.name);
    }
    expect(visible(books)).toEqual([]);
    sim.progress.markDone('wheels');
    const mail = mailState(sim)!;
    expect(mail.tracking).toBe(false);
    expect(visible(books)).toEqual(['letter-books']);
    mail.stage = 'tess';
    expect(visible(books)).toEqual([]);
    expect(visible(TESS)).toEqual(['letter-tess']);
    mail.stage = 'hollister';
    expect(visible(TESS)).toEqual([]);
    expect(visible(HOLLISTER)).toEqual(['letter-hollister']);
    mail.stage = 'corn';
    expect(visible(HOLLISTER)).toEqual([]);
    expect(visible(BIRD)).toEqual([]);
    for (const stage of ['summit', 'decide'] as const) {
      mail.stage = stage;
      expect(visible(BIRD)).toEqual(['letter-summit']);
    }
    mail.stage = 'kept';
    expect(visible(BIRD)).toEqual(['letter-kept']);
    expect(visible(BIRD, null)).toEqual([]);
    expect(visible(books)).toEqual([]);
    mail.stage = 'sent';
    expect(visible(BIRD)).toEqual([]);
  });

  it('sits on the actual book, porch post, mailbox and bronze plinth within one shared draw', () => {
    const { meshes, mesh, kitTextures } = fixture();
    expect(kitTextures).toHaveLength(1);
    expect(new Set(meshes.map(m => m.material)).size).toBe(1);
    const bounds = (name: string) => new THREE.Box3().setFromObject(mesh(name));
    const shop = [...w.eastElm.values()].find(f => f.stands.some(([kind]) => kind === 'books'))!;
    const x = shop.stands.find(([kind]) => kind === 'books')![1];
    const book = bounds('books'), centre = book.getCenter(new THREE.Vector3());
    expect(localX(shop.frame, centre.x, centre.z)).toBeCloseTo(x - 1.07, 1);
    expect(book.min.y).toBeGreaterThan(CURB_H + 0.968);
    expect(book.min.y).toBeLessThan(CURB_H + 1.011);
    expect(book.max.y).toBeGreaterThan(CURB_H + 1.2);

    const gas = w.layout.country.places.town.stores.find(s => s.kind === 'gas')!;
    const slab = w.layout.buildings.find(b => b.id === gas.building)!.tiers[0]!;
    const postX = slab.minX + 0.1 + 3 * (slab.maxX - slab.minX - 0.2) / 5;
    expect(bounds('tess').containsPoint(new THREE.Vector3(postX, 1.47, slab.maxZ + 2.8))).toBe(true);
    const { mailbox } = w.layout.country.farms.farmsteads.find(f => f.id === 'bottoms')!;
    const flag = bounds('hollister');
    expect(flag.max.y).toBeGreaterThan(1.42);
    expect(flag.max.z - mailbox.z).toBeGreaterThan(0.36);
    expect(flag.min.z - mailbox.z).toBeLessThan(0.09);

    for (const name of ['summit', 'kept']) {
      const geo = mesh(name).geometry;
      expect(bounds(name).min.y).toBeCloseTo(SUMMIT.y + 1.343, 2);
      const pos = geo.getAttribute('position');
      const radii: number[] = [];
      for (let i = 0; i < pos.count; i++) {
        const x = localX(KESTREL_CAIRN, pos.getX(i), pos.getZ(i));
        const z = localZ(KESTREL_CAIRN, pos.getX(i), pos.getZ(i));
        radii.push(Math.hypot(x, z));
      }
      if (name === 'summit') expect(Math.min(...radii)).toBeGreaterThan(0.447);
      else {
        expect(Math.min(...radii)).toBeLessThan(0.447);
        expect(Math.max(...radii)).toBeGreaterThan(0.563);
      }
    }
  });

  it('lets Kai walk in to read Lou’s note beside the correct keepsake for each ending', () => {
    const sim = new Sim({ world: w, ambient: false, police: false });
    const home = w.places.home!, note = home.goods[3]!;
    const { update, meshes, mesh } = fixture();
    function walkTo(x: number, z: number) {
      const pos = sim.player.pos;
      for (let i = 0; i < 120 && Math.hypot(x - pos.x, z - pos.z) > 0.24; i++) {
        step(sim, 1 / 60, input({ moveZ: 1, cameraYaw: Math.atan2(x - pos.x, z - pos.z) }));
      }
      expect(Math.hypot(x - pos.x, z - pos.z)).toBeLessThan(0.25);
    }
    sim.progress.markDone('wheels');
    teleport(sim, home.outside.x, home.outside.z);
    walkTo(home.inside.x, home.inside.z);
    walkTo(note.x, note.z);
    expect(sim.interactions.current()?.id).toBe('home:note');
    const messages: string[] = [];
    sim.events.on('message', e => messages.push(e.text));
    for (const [stage, prop] of [['decide', null], ['sent', 'fridge'], ['kept', 'thermos']] as const) {
      mailState(sim)!.stage = stage;
      update(1, 0, sim, sim.player.pos);
      expect(meshes.filter(m => m.visible).map(m => m.name)).toEqual(prop ? ['letter-' + prop] : []);
      step(sim, 1 / 60, input({ interact: true }));
      expect(messages.at(-1)).toBe(louNote(sim.progress));
      step(sim, 0.1);
    }
    const fridge = mesh('fridge').geometry.boundingSphere!.center;
    const at = home.local(fridge.x, fridge.z);
    expect(at.x).toBeCloseTo(5.59, 2);
    // Centre it over the old note, 38 cm from the inside edge of the fridge.
    const fridgePlan = home.plan.solids.find(o => o.id === 'fridge')!;
    expect(at.d).toBeCloseTo(fridgePlan.d1 - 0.38, 2);
    const door = new THREE.Box3().setFromObject(mesh('fridge'));
    expect(door.min.y - home.floor - 0.015).toBeGreaterThan(1.437);
    expect(door.max.y - home.floor - 0.015).toBeLessThan(1.62);
    const bottle = new THREE.Box3().setFromObject(mesh('thermos'));
    expect(bottle.min.y - home.floor).toBeCloseTo(0.935, 2);
    expect(bottle.max.y - home.floor).toBeLessThan(1.46);
  });
});
