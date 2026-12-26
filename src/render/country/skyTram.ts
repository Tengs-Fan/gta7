// Working pair of Kestrel cabins. Both are driven by the same trip clock as the player,
// the checkpoint HUD and the intercom, and have no per-frame work on the other coast.
import { smoothstep } from '../../core/math';
import { liftFraction, openDoors, TRAM_TIME } from '../../sim/activities/skyTram';
import type { ViewState } from '../../sim/viewState';
import { TRAM_STOPS } from '../../world/country/kestrelLift';
import { cabinOrigin, carriagePitch } from '../tramCamera';
import type { Camera, CountryView } from './index';
import { buildKestrelStations } from './kestrelStation';
import { buildKestrelRopes } from './kestrelRopes';
import { kestrelCabins } from './kestrelCabin';

export function buildSkyTram(view: CountryView) {
  const cars = kestrelCabins();
  const ropes = buildKestrelRopes(view);
  const stations = buildKestrelStations(view);
  view.city.kitTextures.push(cars.map, cars.surface);
  view.moving.add(cars.up, cars.down);
  const [a, b] = TRAM_STOPS;
  return (night: number, _time: number, sim: ViewState | null, camera: Camera): void => {
    const draw = camera.x < b.x + 510 && camera.z < a.z + 495;
    cars.up.visible = cars.down.visible = draw;
    ropes(night);
    stations(night);
    if (!draw) return;
    const job = sim?.activities.job;
    const passenger = job?.kind === 'skyTram' ? job : null;
    const racing = job?.kind === 'tramRun' && job.stage === 'racing';
    const line = sim?.activities.tram;
    const since = line ? sim!.time - line.arrival : 2;
    const travel = passenger ? passenger.t : racing ? liftFraction(job.elapsed) : liftFraction(-since);
    const t = line?.up === -1 ? 1 - travel : travel;
    cabinOrigin(cars.up, t, 1);
    cabinOrigin(cars.down, 1 - t, -1);
    cars.bogie.rotation.x = carriagePitch(t);
    cars.downBogie.rotation.x = carriagePitch(1 - t);
    const close = job?.kind === 'tramRun' && job.stage === 'countdown';
    cars.doors(passenger ? openDoors(passenger) : close ? smoothstep(0.3, 2.3, job.countdown)
      : smoothstep(0.25, 1.66, racing ? job.elapsed - TRAM_TIME : since));
    cars.night(night);
  };
}
