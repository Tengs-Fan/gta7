// A place to stay at the far end of the drive. Use the regular slot picker and save restrictions.
// Western autosaves (for example, a finish at Raven Head) resume here too.
import { FALLS_BRIDGE } from '../world/country/fallsWalk';
import { CROWN } from '../world/country/crown';
import { HARBOUR, harbourZone } from '../world/country/harbour';
import { GLASS_INLET, KILN_POINT } from '../world/country/inlet';
import { RAVEN } from '../world/country/raven';
import { PILOT_ROCK } from '../world/country/pilotRock';
import { SOUTHBANK } from '../world/country/westCity';
import { KESTREL } from '../world/country/kestrel';
import type { Marker } from './interactions';
import { registerSaveCodec } from './saveExt';

export const WEST_END: Marker = {
  id: 'west_end', kind: 'save', blip: 'safehouse', ref: 'west_end', x: -3597.3, z: 144.85,
  radius: 1.5, label: 'Press E to save at the West End Hotel', color: 0x55ccff,
};

registerSaveCodec({
  key: 'lodging',
  serialize(sim) {
    const p = sim.players[0]!.pos();
    const at = sim.world.zoneName(p.x, p.z);
    if (at === CROWN || at === FALLS_BRIDGE) return WEST_END.id;
    const zone = harbourZone(sim.world.layout, p.x, p.z);
    return zone === HARBOUR || zone === RAVEN || zone === KESTREL || zone === KILN_POINT || zone === GLASS_INLET || zone === SOUTHBANK || zone === PILOT_ROCK ? WEST_END.id : undefined;
  },
  parse: (raw) => raw === WEST_END.id ? WEST_END.id : undefined,
  apply(sim) {
    if (sim.world.layout.plan.name !== 'lakefront') return;
    // On the pavement, looking across Seawall Drive at the waterfront.
    const x = WEST_END.x - 2;
    const z = WEST_END.z;
    Object.assign(sim.player.pos, { x, z, y: sim.world.groundHeight(x, z) });
    sim.player.heading = -Math.PI / 2;
  },
});
