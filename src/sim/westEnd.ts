// A place to stay at the far end of the drive. Use the regular slot picker and save restrictions.
// Western autosaves (for example, a finish at Raven Head) resume here too.
import { FALLS_BRIDGE } from '../world/country/fallsWalk';
import { CROWN } from '../world/country/crown';
import { HARBOUR, WEST_HOTEL, harbourZone } from '../world/country/harbour';
import { GLASS_INLET, KILN_POINT } from '../world/country/inlet';
import { capstanDoor } from '../world/country/inletRow';
import { RAVEN } from '../world/country/raven';
import { PILOT_ROCK } from '../world/country/pilotRock';
import { SOUTHBANK } from '../world/country/westCity';
import { KESTREL } from '../world/country/kestrel';
import type { Marker } from './interactions';
import { registerSaveCodec } from './saveExt';

export const WEST_END: Marker = {
  id: 'west_end', kind: 'save', blip: 'safehouse', ref: 'west_end', x: WEST_HOTEL.minX - 1.3, z: (WEST_HOTEL.minZ + WEST_HOTEL.maxZ) / 2,
  radius: 1.5, label: 'Press E to save at the West End Hotel', color: 0x55ccff,
};

export const CAPSTAN_DESK: Marker = {
  id: 'capstan', kind: 'save', blip: 'safehouse', ref: 'capstan', ...capstanDoor(1.25),
  radius: 1.3, label: 'Press E to save at the Capstan Hotel', color: 0x55ccff,
};

registerSaveCodec({
  key: 'lodging',
  serialize(sim) {
    const p = sim.players[0]!.pos();
    // Only a check-in at the brass doors changes the western return point.
    if (Math.hypot(p.x - CAPSTAN_DESK.x, p.z - CAPSTAN_DESK.z) <= CAPSTAN_DESK.radius) return CAPSTAN_DESK.id;
    const at = sim.world.zoneName(p.x, p.z);
    if (at === CROWN || at === FALLS_BRIDGE) return WEST_END.id;
    const zone = harbourZone(sim.world.layout, p.x, p.z);
    return zone === HARBOUR || zone === RAVEN || zone === KESTREL || zone === KILN_POINT || zone === GLASS_INLET || zone === SOUTHBANK || zone === PILOT_ROCK ? WEST_END.id : undefined;
  },
  parse: (raw) => raw === WEST_END.id || raw === CAPSTAN_DESK.id ? raw : undefined,
  apply(sim, hotel) {
    if (sim.world.layout.plan.name !== 'lakefront') return;
    const inlet = hotel === CAPSTAN_DESK.id;
    const { x, z } = inlet ? capstanDoor(3.35) : { x: WEST_END.x - 2, z: WEST_END.z };
    Object.assign(sim.player.pos, { x, z, y: sim.world.groundHeight(x, z) });
    sim.player.heading = inlet ? Math.PI / 4 : -Math.PI / 2;
  },
});
