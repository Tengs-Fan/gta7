import { defineConfig } from 'vitest/config';

// Three cities. The unit tests stand on the straight grid the engine grew up on (tests/support/gridCity.ts): their coordinates,
// recorded traces and hashes are the grid's. The files in BEND run a second time, as they are, on the Bend (src/world/streetPlan.ts),
// and a third time on the Lakefront (src/world/lakePlan.ts), the streets the game, the server and a multiplayer client stand on.
const BEND = ['bend', 'shops', 'speech', 'walts_car', 'missions', 'last_call', 'story_opening', 'story_drives', 'story_middle', 'story2_missions', 'r2_missions', 'highway_sergeant', 'buses', 'taxi_hail', 'payphone', 'w1_activities', 'fnd_contacts', 'drive_in', 'r2_police_escape', 'r2_police_pursuit', 'big_score', 'mp_fix_core', 'mp_core', 'shops_camera', 'shared_city', 'regatta', 'carport', 'blue_house'];

/** What there is on the Lakefront only. */
const LAKE = ['harbour_street_run', 'camera_death', 'cedar_peninsula', 'cedar_loop', 'inlet_row', 'harbour_hop', 'pilot_orcas', 'pilot_rock', 'alder_beach', 'cedar_streets', 'west_city', 'yard_streets', 'rivet_yard', 'west_blocks', 'grove_house', 'west_plaza', 'southbank_services', 'mail_scope', 'letter_salvage', 'letter_round', 'letters', 'letter_calls', 'letter_props', 'letter_directions', 'coastal_ferry', 'coastal_ferry_view', 'grotto', 'grotto_camera', 'opal_plunge', 'falls_walk', 'falls_bridge', 'falls_signs', 'opal_cut', 'opal_falls', 'opal_rock', 'bighorns', 'ledge', 'highline', 'highline_run', 'crown', 'crown_water', 'crown_map', 'cavern', 'crown_drive', 'road_posts', 'benchmark', 'title_tour', 'kestrel_ground', 'kestrel_grounding', 'kestrel_map', 'kestrel_render', 'kestrel_tram', 'kestrel_run', 'kestrel_safety', 'kestrel_trail', 'kestrel_directions', 'kestrel_audio', 'kestrel_life', 'kestrel_mp', 'kestrel_scope', 'cedar_harbour', 'cedar_gardens', 'steam_clock', 'meridian', 'raven', 'wayfinding', 'narrows', 'coastal_range', 'cedar_market', 'inlet', 'harbour_boats', 'anchorage', 'boat_camera', 'harbour_lights', 'west_end', 'east_elm', 'east_elm_streaming', 'elm_life', 'elm_kitchen', 'elm_pavement', 'four_oclock', 'elm_windows', 'orbit', 'angels_share', 'country_brush', 'pass_cut', 'south_cove', 'last_sailing', 'country_cartography', 'postcards', 'prairie', 'dry_creek_life', 'gas_grits', 'westwind', 'westwind_ride', 'westwind_pilot', 'walk_to_window', 'off_the_pavement'];

/** And of the grid's files, those that run on the Lakefront as well, but not on the Bend: the jobs on the clock, driven. */
const DRIVEN = ['timed_missions_drive'];

const common = { environment: 'node' as const, testTimeout: 120_000, hookTimeout: 60_000 };

export default defineConfig({
  test: {
    projects: [
      { test: { ...common, name: 'grid', include: ['tests/unit/**/*.test.ts'], exclude: ['tests/unit/bend.test.ts', ...LAKE.map((f) => `tests/unit/${f}.test.ts`)], setupFiles: ['tests/support/gridCity.ts'] } },
      { test: { ...common, name: 'bend', include: BEND.map((f) => `tests/unit/${f}.test.ts`), setupFiles: ['tests/support/bendCity.ts'] } },
      { test: { ...common, name: 'lake', include: [...BEND, ...LAKE, ...DRIVEN].map((f) => `tests/unit/${f}.test.ts`) } },
    ],
  },
});
