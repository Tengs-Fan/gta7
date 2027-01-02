import { describe, expect, it } from 'vitest';
import { AvatarCrowd } from '../../src/render/avatars';
import { Sim } from '../../src/sim/sim';
import { world } from './helpers';

// Bodies come over the network as they are needed, and till somebody's own is here another of the crowd is drawn for him.
describe('a stand-in for somebody whose body is still on its way', () => {
  const body = (name: string) => [name, { name, woman: name.includes('female'), skins: [] }] as const;
  const setup = (contact: string) => {
    const sim = new Sim({ world: world(), ambient: false, police: false });
    const crowd = new AvatarCrowd(() => {}, () => {});
    const people = new Map<string, unknown>([body('female_adult_17')]);
    Object.assign(crowd, { people });
    const c = sim.spawnCharacter('civilian', 0, 0);
    c.woman = true;
    c.contact = contact;
    const cast = crowd['castOf'](c, false)!;
    expect(cast.person.name).toBe('female_adult_17');
    const standsIn = () => crowd['standsIn'](c, { person: cast.person, body: { doll: null } } as never);
    return { crowd, people, c, standsIn };
  };

  it('makes way for one the story names as soon as his own is here', () => {
    const { crowd, people, c, standsIn } = setup('lou');
    expect(standsIn()).toBe(false);
    people.set(...body('business_female_02'));
    expect(standsIn()).toBe(true);
    expect(crowd['castOf'](c, false)!.person.name).toBe('business_female_02');
    expect(standsIn()).toBe(false);
  });

  it('stays for a passer-by, who would change before one’s eyes', () => {
    const { people, standsIn } = setup('');
    people.set(...body('business_female_01'));
    expect(standsIn()).toBe(false);
  });
});
