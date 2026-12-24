# Freeing Saint-Azur from its squares

The city reads as squares: ten by ten near-equal blocks, every street straight, every wall along an axis, a coast like a box.
This page is the contract for changing that. It replaces "The road network stays a grid of axis-aligned lines" in `map.md`.

## The idea

- **The topology stays, the geometry goes free.** Junctions keep their names (i, j), their ids and their four arms (N, E, S, W are names of arms, not bearings). Blocks keep their cells (bi, bj). Missions, street runs, gangs and tests address the city by these names, so they move along with it.
- **A block is laid out in a plan and stands in the world through a frame** (`src/world/frame.ts`). The generator goes on working in straight local coordinates; `frame` turns and moves the result. `Building`, `Garage`, `GroundPatch` and `Block` carry one. Everything measured as a `Rect` or a `Side` on them (`rect`, `lot`, `tiers`, `walls`, `roofProps`, `sign.side`, `groundSides`) is in the plan. Everything that is a point (`Prop`, `Poi` x/z/heading, `ParkingSpot`, `openSpots`, `Ramp`) is in the world.
- **Streets are centre lines** (`layout.streets`, `src/world/streets.ts`): `pts` from junction a to junction b, two points when straight, many on a curve.
- **A block's kerb is a polygon** (`Block.outline`, world, clockwise from above): curved along its streets, rounded at its corners. The sidewalk lies between the outline and the outline moved in by `SIDEWALK_W`; what the block's lot rectangle leaves free inside is ground of the block's own kind (a wedge of lawn, paving with trees, a car park). Asphalt is whatever no block, quay or beach covers.
- **The identity is the old city.** With `IDENTITY` frames, straight streets and rectangular outlines, every number the simulation sees must be the same as before, bit for bit: the recorded traces (`sp_trace`, the hash in `mp_core_streaming`) are the oracle of the first stage. Rotated code paths may branch on `frame === IDENTITY` or `rot === 0` where the arithmetic would not come out the same.
- The new shape comes from one file, `src/world/streetPlan.ts`: where each junction stands, how each street bends, which streets are closed or added, where the coast runs. Nothing else holds a coordinate of the city that the plan could move.
- Les Collines County across the Sound stays as it is, joined at its two gateway junctions, which keep their places.

## Agreed since

- Buildings follow their street on a bent plan: `src/world/rows.ts` (pure, the houses builder's) lays a block's parcels, `layRows(outline, sides, district, rng): { frame, rect, fronts, kind: 'row' | 'corner' | 'inside' | 'paved' }[]`; the generator puts a building, a car park or a yard on each. Blocks with a special place keep their one lot.
- `src/world/wedges.ts` (pure, the houses builder's) plants what the parcels leave at a pavement; called last, on a bent plan only.
- `src/world/yards.ts` gives the wide yards behind the rows their islands of trees, benches, bays and lawn trees; they are beds, trees and seats of the wedges, drawn and solid with those.
- The rule everywhere: a rectangle or a side is in a plan and has a frame beside it; a point or a heading is in the world.
- `Place` (shops.ts): `rect`, `solids`, `bay` in the building's plan, with `place.frame`; `ax, az, ux, uz`, `at()`, `door`, `clerk`, `till`, `goods`, `heading()` in the world.
- `Attraction` has its block's `frame`; its rectangles and the silo are in the plan, its spots and props in the world.
- What hangs on a POI as an offset (`sim/activities/places.ts`: bays, depots, the crane) goes through the POI's block frame; `wallLamps.ts` through its garage's.
- `housePaving()` returns rectangles that carry their frame.
- `src/render/city/{parks,parkGround,flowerBeds,lanterns}.ts` are the streets builder's.
- `Street.trimA`, `trimB`: metres along `pts` from each end to where the junction stops, the one number for lane ends, crossings, signals, stop lines and paint. Against each neighbouring arm at angle t with half width h2 (its own h1): (h2 + h1 cos t) / sin t, the larger of the two sides; an arm nearly straight across counts for nothing. The zebra lies from trim to trim + `CROSSWALK_W`, lanes start and end after it.

- The docks' yards (`containerYards`, `dockYards`) and the cemetery's wall (`WallPiece.rect`, in the `Attraction`'s frame) are in their plans, with the frame beside them; the fence's lengths, the masts and what lies about are points in the world. A yard has a fence on the sides where seven metres on one stands in the street (`streetSides`): one laid within its block has none.
- What a bent block leaves between the cemetery's wall and the pavement is laid as the ground inside it, and its paths run on over it where the wall is open.
- `tests/unit/bent_yards.test.ts` says what must hold of both on any plan.
- `src/sim/drives.ts` measures how far cars have to drive to a place along the lanes (`drivesTo`, `drivesNear`): where streets bend, neither the straight distance nor a lane's direction says whether a car is coming. The police choose their start by it (`SENT_DRIVE` in `police.ts`) and their turns, while the one they are after stands or walks (`chooseTurn` in `driver.ts`). On the straight grid both keep their old rule, as the recorded runs are the grid's. `npx tsx scripts/react/arrival.ts --plan bend --stars 1,2,3 --n 40` prints the times.

## What the plan gives, and what comes of it

`generateCity(seed, plan)` and `new StaticWorld(seed, plan)` take a `StreetPlan` (`src/world/streets.ts`); without one they stand on Saint-Azur's own, `streetPlan()` (`src/world/streetPlan.ts`), or on what `setStreetPlan` was given last.

- `nodes`: x, z of junction (i, j) at `2 * (j * 11 + i)`. The gateways (0, 2) and (0, 8) stay where the grid has them; the city throws if they do not.
- `bends['h<i>,<j>']`, `bends['v<i>,<j>']`: the points between a street's two junctions, from west to east or from north to south, taken as they are. The canal's stretches are `v3,<j>`. With `smooth` a spline runs through them instead.
- `superblocks`, `sea`: as today's lists when left out. A street that runs only between sea cells is there only when named in `bridges`.
- `coast`: closed curves with the land on their right (clockwise from above), a kind for every edge; the canal is not in them, it is cut out along line 3. Left out, the coast follows the ring road at a promenade's width. `beach`: top and foot of the sand, at the same z point for point.

`layout.shape` (`src/world/cityShape.ts`, null on the grid) answers for the ground: `isLand`, `isRoad`, `sandAt`, `cellAt`, `cellNear`, `ringAt`, `cornerSpot`. What the rest reads is in the layout itself, on the grid too:

- `streets[].pts`, `trimA`, `trimB`: a junction reaches as far as its trims along its streets; a zebra lies from there to `CROSSWALK_W` further, and the lanes run on from there.
- `blocks[].outline` with its rounded corners, `frame`, `lot` (the largest box that fits within the pavements) and `rect` (the lot and a pavement's width; on a bent block it is not the kerb).
- `kerbs`: the ring road's outer kerb and those round the sea cells, with the pavement's far edge in `back`, point for point, broken over water and at the county's mouths.
- `coast`, `beach`: the one truth about where water begins.
- `decks` with a frame: wherever a street is not wholly on land a bridge carries it, in straight pieces along its bends.

A lane that bends has its points in `Lane.pts`; `laneX`, `laneZ`, `laneDX`, `laneDZ`, `laneHeading`, `laneAlong` and `laneRight` (`src/world/roads.ts`) read a straight one and a bent one alike.
The shops with rooms find their fronts by block on a bent plan. A gun shop's room is the first 6.5 m of its wall, the bank's the last 27.6 m: `Place.spec.run` says so, and the fronts drawn there have to keep to it.

`tests/support/bentPlan.ts` is a plan to try all this with, and `tests/unit/bent_city.test.ts` says what must hold of any plan. The dev build (`npm run dev`) stands on it with `?plan=bent`, and on the old straight grid with `?plan=grid`.

## Two cities

The game, the server and a multiplayer client stand on Saint-Azur's own plan; a server and a client that disagree are kept apart by `PROTOCOL_VERSION`.
The unit tests stand on `GRID_PLAN` (`tests/support/gridCity.ts`): it is the engine's test bench, and its coordinates, recorded traces and hashes are its own.
`vitest.config.ts` has three projects: `grid` runs every file on the old straight grid, `bend` and `lake` run the files named in `BEND` a second and a third time, unchanged, on the Bend and on the Lakefront, the city the game stands on.
A test that is to run on both must name places (`roads.node(i, j)`, a POI, `laneX(lane, s)`) and measure along the lane or in a building's frame, never along x or z.
In the browser tests a single-player page stands on the grid unless `boot` is told `plan: 'city'`; a multiplayer page and its server are always on the player's city.

## On a bent plan only

- A special block (`STANDS` in `src/world/rows.ts`) puts its place on its street's building line and closes the block with rows; what else it holds is in `layout.sites`.
- A turn is an arc of a circle, `Turn.radius` its tightest; drivers take it, and a street that bends in a junction, at the speed that radius allows.
- AzurLink's places are metres `s` along its line: `railAt(m, s)`, `carsAt(m, s)`.
- Where two gangs' turfs have only the canal between them, they meet on its bridges (`turfBorders`).
- A front with a room behind it shows what the room is (`storefrontPlan`); on the grid the fronts come out that way by themselves.
- A street run's medal times grow and shrink with its length.

## Stages

1. Frames, rotated colliders and polygon outlines everywhere, on the identity: nothing changes on the screen or in the traces.
2. The plan: the new shape is switched on. Traces are recorded again, tests that held coordinates are moved to names.
3. Rows of houses follow a curve: frames for each parcel instead of one for the block.

## Who owns what in stage 1

- **core**: `src/world/**`, `src/core/collision.ts`, `src/sim/**`, `src/game.ts`, `src/net/**`. Rotated boxes in `StaticGrid` (`rot`, half extents; bounds stay the enclosing box), car and body collisions and rays against them, streets with bends in `RoadNetwork` and `sidewalks.ts`, `isOnRoad`, `outline`s, frames in every pass of the generator, shops' rooms and the bank through their building's frame, water and land by shape instead of by rectangle.
- **streets**: `src/render/city/{ground,roads,verges,surfaces,groundDetail,grassBlades,parkMap,coast,promenade,beachLitter,index}.ts`, `src/render/{sea,seaShelter,waves,streetLighting,canyonLight,rainCover}.ts`: the ground, kerbs, markings, crossings, quays, shore and sea from streets, outlines and shapes.
- **houses**: `src/render/city/{buildings,blocks,towers,houses,houseLots,shopKit,rooftops,kitLod,landmarks,setPieces,structures,attractions,placeView,louYard,hillSign}.ts`, `src/render/{dressing,interiorLight,cityArchitecture,props,geo}.ts`, `src/render/textures/{facade,storefront,signs}.ts`: whatever stands on a lot, through its frame.
- **plan**: `src/world/streetPlan.ts`, `src/ui/mapRender.ts`, `src/ui/screens/map.ts`, the minimap: the shape itself and the map drawn from it.

Outside your files: say what you need, or make the smallest change and name it in your commit.
