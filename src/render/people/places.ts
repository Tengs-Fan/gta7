// Who is about where: office people downtown, people in next to nothing by the lake on a warm day, helmets at the docks,
// jackets and boots in the mountains. Only the bodies of where the player is are kept on the graphics card (avatars.ts).

export type PlaceName = 'street' | 'downtown' | 'docks' | 'shore' | 'country' | 'mountain';

interface Sexes {
  m: readonly string[];
  f: readonly string[];
}

const ZONES: Readonly<Record<string, PlaceName>> = {
  Downtown: 'downtown', 'Cedar Harbour': 'downtown', 'Port Azur Docks': 'docks', 'Marine Works': 'docks', 'Kiln Point': 'docks',
  'Sable Beach': 'shore', 'Cedar Pier': 'shore',
  'Mount Kestrel': 'mountain', 'Crown Range': 'mountain', 'Raven Head': 'mountain', 'Opal Crossing': 'mountain', 'Kestrel Bridge': 'mountain', 'Coyote Ridge': 'mountain',
};

/** The sort of place a zone (StaticWorld.zoneName) is; `county`: one of the prairies. */
export function placeOf(zone: string, county: boolean): PlaceName {
  return ZONES[zone] ?? (county ? 'country' : 'street');
}

export const PEOPLE_AT: Readonly<Record<PlaceName, Sexes>> = {
  street: {
    m: ['male_adult_01', 'male_adult_02', 'male_adult_03', 'male_adult_04', 'male_adult_05', 'male_adult_06', 'male_adult_07', 'male_adult_08', 'male_adult_09', 'male_adult_11', 'male_adult_13', 'male_adult_14', 'male_adult_15', 'male_adult_16', 'male_adult_17', 'male_adult_20', 'business_male_06', 'delivery_male_01', 'wood_male_01'],
    f: ['female_adult_01', 'female_adult_02', 'female_adult_03', 'female_adult_04', 'female_adult_05', 'female_adult_06', 'female_adult_07', 'female_adult_08', 'female_adult_09', 'female_adult_11', 'female_adult_12', 'female_adult_13', 'female_adult_14', 'female_adult_15', 'female_adult_17', 'female_party_02', 'sports_female_02', 'medical_female_01'],
  },
  downtown: {
    m: ['business_male_01', 'business_male_02', 'business_male_03', 'business_male_04', 'business_male_06', 'business_male_07', 'male_adult_02', 'male_adult_03', 'male_adult_04', 'male_adult_07', 'male_adult_08', 'male_adult_11', 'male_adult_13', 'male_adult_14', 'male_adult_15', 'male_adult_16', 'male_adult_20', 'delivery_male_01'],
    f: ['business_female_01', 'business_female_03', 'female_adult_02', 'female_adult_03', 'female_adult_05', 'female_adult_06', 'female_adult_07', 'female_adult_08', 'female_adult_09', 'female_adult_11', 'female_adult_12', 'female_adult_13', 'female_adult_14', 'female_adult_15', 'female_adult_17', 'female_party_02'],
  },
  docks: {
    m: ['wood_male_01', 'delivery_male_01', 'male_adult_18', 'male_adult_17', 'male_adult_05', 'male_adult_11', 'male_adult_20', 'male_adult_04', 'construction_male_01', 'construction_male_03', 'construction_male_04', 'construction_male_07', 'construction_male_08'],
    f: ['female_adult_04', 'female_adult_13', 'female_adult_07', 'female_adult_12', 'female_adult_08', 'construction_female_01'],
  },
  shore: {
    m: ['male_adult_01', 'male_adult_06', 'male_adult_08', 'male_adult_09', 'male_adult_11', 'male_adult_16', 'male_adult_17', 'male_adult_20', 'male_adult_14', 'male_adult_02', 'male_adult_13', 'sports_male_04', 'sports_male_02'],
    f: ['female_adult_01', 'female_adult_02', 'female_adult_03', 'female_adult_08', 'female_adult_11', 'female_adult_12', 'female_adult_13', 'female_adult_17', 'female_adult_06', 'female_party_01', 'female_party_02', 'sports_female_02'],
  },
  country: {
    m: ['gardener_male_01', 'wood_male_01', 'delivery_male_01', 'male_adult_05', 'male_adult_09', 'male_adult_11', 'male_adult_06', 'male_adult_16', 'male_adult_20', 'male_adult_13', 'male_adult_03'],
    f: ['female_adult_01', 'female_adult_04', 'female_adult_05', 'female_adult_07', 'female_adult_08', 'female_adult_09', 'female_adult_13', 'female_adult_14', 'female_adult_17'],
  },
  mountain: {
    m: ['male_adult_02', 'male_adult_04', 'male_adult_05', 'male_adult_07', 'male_adult_13', 'male_adult_17', 'male_adult_18', 'male_adult_20', 'male_adult_10', 'wood_male_01', 'delivery_male_01', 'gardener_male_01'],
    f: ['female_adult_04', 'female_adult_05', 'female_adult_07', 'female_adult_09', 'female_adult_12', 'female_adult_14', 'female_adult_15'],
  },
};

/** By the lake on a warm dry day, beside the others there. */
export const BATHERS: Sexes = { m: ['sports_male_01'], f: ['sports_female_01'] };

/** Those no longer young: they go more slowly and a little bent (manner.ts). */
export const ELDERS: ReadonlySet<string> = new Set(['male_adult_03', 'male_adult_05', 'male_adult_14', 'business_male_04', 'business_male_07', 'gardener_male_01', 'business_female_02', 'construction_male_01']);
