// What the music stations play: six recurring hits per station by fictional artists, and endless deep cuts in between
// with titles from each genre's word tables. A hit is composed from its own seed, so it is the same song every time it
// comes round (the seeds were picked by computing: songs that differ in progressions, pattern, key and tempo). The
// speech build (scripts/assets/speech/build.ts) reads HITS for the DJs' announces. Every name is original; 月光電台's are
// in Traditional Chinese, drawn in the HUD's bundled subset of Noto Sans TC (src/ui/fonts, built by
// scripts/assets/font.py from this file and radio.ts).

import { Rng } from '../../core/rng';
import type { Song, Style } from './style';

export interface Track {
  artist: string;
  title: string;
  /** Composes the song (hitSong). */
  seed: number;
}

/** Each music station's hits, by station name as the radio lists it (radio.ts STATIONS). */
export const HITS: Readonly<Record<string, readonly Track[]>> = {
  'RIVAGE 98.9': [
    { artist: 'Les Retours', title: 'La voie de droite', seed: 11009 },
    { artist: 'Lise du Quai', title: 'Un café de trop', seed: 11020 },
    { artist: 'Minuit Pile', title: 'Le tunnel', seed: 11035 },
    { artist: 'Mara Rive', title: 'Au bout du fil', seed: 11064 },
    { artist: 'Les Veilleurs', title: 'Un dernier tour', seed: 11089 },
    { artist: 'Les Phares roses', title: 'Dimanche en ville', seed: 11131 },
  ],
  '海風電台 100.7': [
    { artist: '阿藍', title: '搭錯尾班車', seed: 12009 },
    { artist: '天星巷', title: '等雨停', seed: 12020 },
    { artist: '路燈樂隊', title: '三點嘅海', seed: 12035 },
    { artist: '阿朗', title: '落車先講', seed: 12064 },
    { artist: '珊珊', title: '天光之前', seed: 12089 },
    { artist: '南岸二人組', title: '過橋之後', seed: 12131 },
  ],
  'NEON DRIVE 88.7': [
    { artist: 'Midnight Refund', title: 'Tax Season Forever', seed: 1000 },
    { artist: 'Kelly Neon', title: 'Mall Rats in Love', seed: 1006 },
    { artist: 'The Laser Tag Champions', title: 'Arcade Carpet Burn', seed: 1124 },
    { artist: 'Vapor Lease', title: 'Lease to Own My Heart', seed: 1002 },
    { artist: 'Sunset Grid', title: 'Hologram Prom Date', seed: 1192 },
    { artist: 'Doctor Overdrive', title: 'Night Shift at the Video Store', seed: 1318 },
  ],
  'VELVET 89.9': [
    { artist: 'The Hold Music Quartet', title: 'Your Call Is Important to Us', seed: 2000 },
    { artist: 'Lorna Velour', title: 'Martini at the Dentist', seed: 2012 },
    { artist: 'The Escalator Strings', title: 'Please Take a Number', seed: 2037 },
    { artist: 'Bossa Nova Scotia', title: 'Waiting Room Samba', seed: 2019 },
    { artist: 'Sergio Beige', title: 'Complimentary Breadsticks', seed: 2326 },
    { artist: 'The Mezzanine Orchestra', title: 'Going Down, Lobby Level', seed: 2373 },
  ],
  'DOCKSIDE DUB 92.3': [
    { artist: 'King Forklift', title: 'Container Ship Version', seed: 3000 },
    { artist: 'Dread Reckoning', title: 'Low Tide Dub', seed: 3027 },
    { artist: 'The Bilge Pumps', title: 'Customs Inspection Skank', seed: 3281 },
    { artist: 'Sister Barnacle', title: 'Foghorn Version', seed: 3111 },
    { artist: 'Prince Tugboat', title: 'Heavy Cargo in Dub', seed: 3312 },
    { artist: 'Roots Wharf Collective', title: 'Bonded Warehouse Rock', seed: 3223 },
  ],
  '月光電台 95.3': [
    { artist: '分期付款合唱團', title: '愛情還剩二十四期', seed: 10000 },
    { artist: '高架橋兄弟', title: '凌晨三點的加油站', seed: 10004 },
    { artist: '午夜計程車樂團', title: '末班車已經開走了', seed: 10028 },
    { artist: '答錄機小姐', title: '請在嗶聲後留言', seed: 10035 },
    { artist: '霓虹阿姨', title: '便利商店戀愛物語', seed: 10037 },
    { artist: '卡帶王子', title: '用鉛筆把你捲回來', seed: 10093 },
  ],
  'PULSE 96.1': [
    { artist: 'DJ Open Late', title: 'Four on the Floor Plan', seed: 4000 },
    { artist: 'Deep Fryer', title: "Shake It Till It's Crispy", seed: 4002 },
    { artist: 'Lady Strobe', title: 'Glow Stick Emergency', seed: 4378 },
    { artist: 'The Membership Card', title: 'The Guest List Is Longer', seed: 4270 },
    { artist: 'Basement Lease', title: 'Thermostat Jack', seed: 4396 },
    { artist: 'Funky Accountant', title: 'Balance the Books', seed: 4237 },
  ],
  'COYOTE 97.7': [
    { artist: 'Dusty Haybale', title: 'Tequila Took the Dog', seed: 5000 },
    { artist: 'Darla Mae Rattler', title: 'Dirt Road Restraining Order', seed: 5044 },
    { artist: 'The Bootcut Brothers', title: 'Ten Gallon Headache', seed: 5369 },
    { artist: 'Clem Dooley', title: 'Mama Sold the Jukebox', seed: 5217 },
    { artist: 'Rhonda Spurs', title: 'Whiskey Is My Accountant', seed: 5385 },
    { artist: 'Tex Lariat', title: 'Hot Sauce and Heartbreak', seed: 5074 },
  ],
  'WIPEOUT 99.5': [
    { artist: 'The Riptide Rejects', title: 'Gull Bay Wipeout', seed: 6000 },
    { artist: 'The Shoobies', title: 'Sand in the Sandwich', seed: 6035 },
    { artist: 'Sharky and the Fins', title: 'Lifeguard on Strike', seed: 6213 },
    { artist: 'The Undertow Trio', title: 'Sunburn Stomp', seed: 6078 },
    { artist: 'The Spring Tanks', title: 'Wetsuit Twist', seed: 6171 },
    { artist: 'Johnny Kook', title: 'Board Meeting', seed: 6183 },
  ],
  'BOOM BAP 101.3': [
    { artist: 'MC Parking Ticket', title: 'Double Parked', seed: 7000 },
    { artist: 'Lil Overdraft', title: 'Insufficient Funds', seed: 7005 },
    { artist: 'Tha Library Card', title: 'Late Fees', seed: 7046 },
    { artist: 'Rhyme Inspector', title: 'Noise Complaint', seed: 7053 },
    { artist: 'Kid Laundromat', title: 'Spin Cycle', seed: 7166 },
    { artist: 'The Crosswalk Crew', title: 'Jaywalk With Me', seed: 7035 },
  ],
  'BREAKNECK 102.7': [
    { artist: 'Amen Break Room', title: 'Pursuit Mode', seed: 8000 },
    { artist: 'Sub Pressure', title: 'Rush Hour Rinse Out', seed: 8009 },
    { artist: 'Jungle Gym', title: 'Recess Is Over', seed: 8046 },
    { artist: 'The Getaway Drivers', title: 'Dashcam Footage', seed: 8338 },
    { artist: 'Breakbeat Bakery', title: 'Hot Cross Breaks', seed: 8359 },
    { artist: 'Toll Booth Massive', title: 'Two Step Verification', seed: 8375 },
  ],
  'PIXEL 103.9': [
    { artist: 'Bitcrush Bunny', title: 'Continue? Nine. Eight.', seed: 9000 },
    { artist: '8-Bit Landlord', title: 'Insert Rent to Continue', seed: 9001 },
    { artist: 'The Save Points', title: 'Do Not Turn Off the Power', seed: 9043 },
    { artist: 'Wizard of Lag', title: 'Kill Screen Lullaby', seed: 9006 },
    { artist: 'Sprite Flicker', title: 'Lag Is My Love Language', seed: 9030 },
    { artist: 'Cartridge Blowers', title: 'Press Start to Panic', seed: 9122 },
  ],
};

/**
 * A hit's song, the same every time: composed from its seed, at a tempo drawn from a second stream of it (so the song
 * is exactly `style.song(new Rng(seed), bpm)`, the one tests/unit/radio_stations.test.ts checks for that seed).
 */
export function hitSong(style: Style, seed: number): Song {
  return style.song(new Rng(seed), new Rng(seed ^ 0x5bd1e995).range(style.bpm[0], style.bpm[1]));
}

/**
 * A genre's deep cuts: an artist of two parts and a title of a part from each column ('' leaves a column out), the
 * parts joined with `sep` (a space by default; Chinese runs them together).
 */
interface Cuts {
  artist: readonly [readonly string[], readonly string[]];
  title: readonly (readonly string[])[];
  sep?: string;
}

export const CUTS: Readonly<Record<string, Cuts>> = {
  'RIVAGE 98.9': {
    artist: [
      ['Studio', 'Collectif', 'Orchestre', 'Salon', 'Quai', 'Garage'],
      ['Rose', 'Azur', 'du Nord', 'des Brumes', 'Minuit', 'Saint-Paul', 'des Îles'],
    ],
    title: [
      ['Le détour', 'Dernier bus', 'La radio', 'Le trafic', 'Lundi matin', 'La marée', 'Rendez-vous', 'Un reflet'],
      ['sans toi', 'sur le pont', 'à vélo', 'sous la pluie', 'à la plage', 'dans le tunnel', 'au marché', 'à Montréal'],
    ],
  },
  '海風電台 100.7': {
    artist: [
      ['碼頭', '天橋', '海邊', '西岸', '紅磚', '霧港'],
      ['大樂隊', '三人組', '小隊', '男孩', '茶記', '唱片行', '女聲'],
    ],
    title: [
      ['星期日', '今晚', '下次', '收工之後', '聽朝', '半夜', '天陰嗰日', '落雨嗰晚'],
      ['再見', '行吓', '飲杯茶', '返屋企', '去睇海', '搭船', '等你電話', '上山'],
    ],
    sep: '',
  },
  'NEON DRIVE 88.7': {
    artist: [
      ['Kid', 'Lady', 'Johnny', 'Turbo', 'Sister'],
      ['Vector', 'Hologram', 'Afterglow', 'Mixtape', 'Moonroof'],
    ],
    title: [
      ['Neon', 'Chrome', 'Laser', 'Midnight', 'Rental Car', 'Pastel'],
      ['Highway', 'Heartbreak', 'Mall Walk', 'Arcade', 'Car Phone', 'Shoulder Pad'],
      ['Forever', 'Protocol', 'Overdrive', 'Romance', 'Warranty', 'at Dawn'],
    ],
  },
  'VELVET 89.9': {
    artist: [
      ['Sergio', 'Lorna', 'Monty', 'Bunny', 'Claude'],
      ['Mellow', 'Escalator', 'Lobby', 'Carpet', 'Fondue'],
    ],
    title: [
      ['Please', 'Gently', 'Politely', 'Quietly', 'Patiently'],
      ['Hold', 'Wait', 'Take a Number', 'Remain Seated', 'Hum Along'],
      ['for an Agent', 'in the Lobby', 'Until Called', 'by the Fountain', 'Forever'],
    ],
  },
  'DOCKSIDE DUB 92.3': {
    artist: [
      ['Lord', 'Duke', 'Sister', 'Bongo', 'Dread'],
      ['Ballast', 'Bollard', 'Pallet', 'Gantry', 'Mooring'],
    ],
    title: [
      ['Heavy', 'Rusty', 'Midnight', 'Bonded', 'Low Tide'],
      ['Cargo', 'Crane', 'Customs', 'Anchor', 'Harbour'],
      ['Version', 'in Dub', 'Dubwise', 'Skank', 'Rockers'],
    ],
  },
  '月光電台 95.3': {
    artist: [
      ['霓虹', '末班車', '高架橋', '頂樓', '雨夜', '平交道', '單軌'],
      ['姊妹', '兄弟', '樂團', '合唱團', '小姐', '王子', '阿姨'],
    ],
    title: [
      ['霓虹', '末班車', '高架橋', '便利商店', '雨夜', '凌晨兩點', '頂樓', '單軌電車'],
      ['的'],
      ['告白', '眼淚', '約定', '秘密', '探戈', '電話', '回憶'],
      ['', '', '', '（國語版）', '（台語版）', '（伴唱帶）'],
    ],
    sep: '',
  },
  'PULSE 96.1': {
    artist: [
      ['DJ', 'Lady', 'Deep', 'MC', 'Professor'],
      ['Coat Check', 'Strobe', 'Thermostat', 'Smoke Machine', 'Wristband'],
    ],
    title: [
      ['Shake Your', 'Lose Your', 'Feel the', 'Find Your', 'Check Your'],
      ['Elbows', 'Thermostat', 'Coat Check', 'Lease', 'Tax Return'],
      ['', '(Club Mix)', '(Dub Mix)', 'Tonight', 'Till Six', '(Extended)'],
    ],
  },
  'COYOTE 97.7': {
    artist: [
      ['Cletus', 'Darla', 'Buck', 'Tammy Jo', 'Wade'],
      ['Tailgate', 'Haystack', 'Muffler', 'Fencepost', 'Cornbread'],
    ],
    title: [
      ['My', 'Your', 'That'],
      ['Truck', 'Dog', 'Ex-Wife', 'Trailer', 'Boots'],
      ['Done Left', 'Ran Off With', 'Got Towed By', 'Outran'],
      ['Me', 'the Mailman', 'the Bank', 'the Sheriff'],
    ],
  },
  'WIPEOUT 99.5': {
    artist: [
      ['The Wax', 'The Shark', 'The Sand', 'The Fin', 'The Gremmie'],
      ['Kings', 'Bandits', 'Tones', 'Monsters', 'Rejects'],
    ],
    title: [
      ['Big Wave', 'Sunburn', 'Low Tide', 'Boardwalk', 'Shark Bait'],
      ['Stomp', 'Twist', 'Shuffle', 'Panic', 'Hop'],
      ['', 'at Dawn', 'Part Two', 'Again', 'Tonight'],
    ],
  },
  'BOOM BAP 101.3': {
    artist: [
      ['MC', 'Lil', 'Big', 'DJ', 'Professor'],
      ['Late Fee', 'Depanneur', 'Coupon', 'Bus Pass', 'Leftovers'],
    ],
    title: [
      ['Back to', 'Live From', "Rollin' Through", 'Lost in', 'Stuck in'],
      ['the Laundromat', 'the Depanneur', 'Traffic Court', 'the Library', 'Aisle Five'],
      ['', '(Remix)', 'Part Two', '(Clean)', '(Edit)'],
    ],
  },
  'BREAKNECK 102.7': {
    artist: [
      ['Sub', 'Rude', 'Night', 'Static', 'Rapid'],
      ['Pressure', 'Transit', 'Bus', 'Shift', 'Junction'],
    ],
    title: [
      ['Rush Hour', 'Red Light', 'Wrong Way', 'Toll Booth', 'Ring Road'],
      ['Rinse Out', 'Roller', 'Pursuit', 'Getaway', 'Pile Up'],
      ['', '(VIP)', '(Dub)', 'Part Two', '(Rewind)'],
    ],
  },
  'PIXEL 103.9': {
    artist: [
      ['Bit', 'Lag', 'Turbo', 'Sprite', 'Glitch'],
      ['Goblin', 'Lizard', 'Knight', 'Cartridge', 'Joystick'],
    ],
    title: [
      ['World', 'Level', 'Stage', 'Zone', 'Dungeon'],
      ['1-1', '2-4', '8-3', '99', 'Zero'],
      ['', '(Boss Theme)', '(Game Over)', '(Hard Mode)', '(Secret)'],
    ],
  },
};

/** A deep cut's artist and title, from its station's word tables. */
export function deepCut(station: string, r: Rng): { artist: string; title: string } {
  const c = CUTS[station]!;
  const sep = c.sep ?? ' ';
  return {
    artist: [r.pick(c.artist[0]), r.pick(c.artist[1])].join(sep),
    title: c.title
      .map((col) => r.pick(col))
      .filter(Boolean)
      .join(sep),
  };
}
