// Southbank land parcels. The laneways and the two rows of front doors share the same plan.
// A diagonal block stands in its own frame all the way through collision, lighting and the chart.
import { CORDAGE_STATION } from '../energy';
import { frameAt, IDENTITY } from '../frame';
import { mkRect } from '../layout';

export const SOUTH_APRON = mkRect(CORDAGE_STATION.x - 17, CORDAGE_STATION.z - 12.5, CORDAGE_STATION.x + 17, CORDAGE_STATION.z + 11.5);
export const MARKET_RECT = mkRect(-3553, 763, -3439, 843);
export const GROVE_RECT = mkRect(-3683, 957, -3639, 1008);

type Profile = 'beach' | 'market' | 'main' | 'mill' | 'quay';
function lot(profile: Profile, axis: 'NS' | 'EW', seed: number, x0: number, z0: number, x1: number, z1: number) {
  return { profile, alongX: axis === 'EW', build: mkRect(x0, z0, x1, z1), seed, frame: IDENTITY };
}

function diagonalLot(profile: Profile, seed: number, x: number, z: number, width: number, depth: number, degrees: number) {
  const row = lot(profile, 'EW', seed, x - width / 2, z - depth / 2, x + width / 2, z + depth / 2);
  return { ...row, frame: frameAt(x, z, x, z, -degrees * Math.PI / 180) };
}

const parcels = {
  // The lanes of the former mills still obey the two rail alignments.
  ferry: lot('mill', 'NS', 23, -3608, 555, -3575, 613),
  boiler: lot('mill', 'NS', 24, -3553, 555, -3505, 613),
  winch: lot('mill', 'NS', 25, -3487, 555, -3439, 613),
  press: lot('mill', 'EW', 31, -3417, 555, -3335, 613),
  forge: lot('mill', 'EW', 32, -3313, 555, -3231, 613),
  slips: lot('quay', 'NS', 33, -3209, 562, -3170, 613),
  landing: lot('mill', 'NS', 27, -3608, 635, -3575, 702),
  riveter: lot('mill', 'EW', 28, -3553, 635, -3505, 702),
  cable: lot('mill', 'EW', 29, -3487, 635, -3439, 702),
  studios: lot('mill', 'EW', 26, -3417, 635, -3335, 706),
  iron: lot('main', 'EW', 34, -3313, 635, -3231, 705),
  gauge: lot('mill', 'NS', 35, -3209, 635, -3167, 694),

  // Low, narrow cedar frontages around the baths, with a public cut through to Cooper.
  alder: lot('beach', 'NS', 0, -3695, 781, -3651, 843),
  surf: lot('beach', 'NS', 1, -3625, 770, -3575, 843),
  grove: lot('beach', 'NS', 7, -3683, 865, -3649, 935),
  cypress: lot('beach', 'NS', 8, -3617, 865, -3575, 935),
  foreshore: lot('beach', 'EW', 16, -3617, 957, -3507, 1008),

  // The clock looks down Wren Lane. Taller blocks run east along Cordage to Cambie.
  mural: lot('market', 'NS', 9, -3553, 865, -3507, 935),
  wren: lot('market', 'NS', 10, -3485, 865, -3439, 935),
  seaward: lot('market', 'NS', 18, -3485, 957, -3439, 1015),
  gallery: lot('market', 'EW', 3, -3417, 763, -3335, 843),
  civic: lot('main', 'NS', 4, -3313, 730, -3252, 843),
  sounder: lot('main', 'EW', 11, -3417, 865, -3335, 913),
  pacific: lot('main', 'EW', 12, -3313, 865, -3231, 913),

  // Kingsway and the industrial waterfront. The long tilted rows face the avenue.
  motoring: lot('main', 'NS', 36, -3209, 748, -3177, SOUTH_APRON.minZ - 13),
  kingsway: diagonalLot('main', 37, -3135, 844, 107, 40, 53),
  barley: lot('mill', 'NS', 38, -3113, 746, -3061, 796),
  bend: lot('main', 'NS', 39, -3209, 882, -3170, 937),
  farrier: lot('quay', 'EW', 40, -3209, 976, -3131, 1016),
  ferryworks: lot('mill', 'NS', 41, -3109, 966, -3061, 1017),
  cord: lot('mill', 'EW', 42, -3039, 758, -2960, 823),
  breaker: lot('mill', 'EW', 43, -2938, 766, -2865, 823),
  howe: diagonalLot('quay', 44, -2974, 924, 113, 46, 35),
  grain: lot('mill', 'EW', 45, -3039, 967, -2978, 1010),
  tannery: lot('mill', 'EW', 46, -2914, 954, -2865, 987),
};
export type WestParcel = keyof typeof parcels;

export const WEST_BLOCKS = (Object.keys(parcels) as WestParcel[]).map((name, id) => ({ id, name, ...parcels[name] }));
