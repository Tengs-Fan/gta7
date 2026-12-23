# Freeing San Azura from its squares

The city reads as squares: ten by ten near-equal blocks, every street straight, every wall along an axis, a coast like a box.
This page is the contract for changing that. It replaces "The road network stays a grid of axis-aligned lines" in `map.md`.

## The idea

- **The topology stays, the geometry goes free.** Junctions keep their names (i, j), their ids and their four arms (N, E, S, W are names of arms, not bearings). Blocks keep their cells (bi, bj). Missions, street runs, gangs and tests address the city by these names, so they move along with it.
- **A block is laid out in a plan and stands in the world through a frame** (`src/world/frame.ts`). The generator goes on working in straight local coordinates; `frame` turns and moves the result. `Building`, `Garage`, `GroundPatch` and `Block` carry one. Everything measured as a `Rect` or a `Side` on them (`rect`, `lot`, `tiers`, `walls`, `roofProps`, `sign.side`, `groundSides`) is in the plan. Everything that is a point (`Prop`, `Poi` x/z/heading, `ParkingSpot`, `openSpots`, `Ramp`) is in the world.
- **Streets are centre lines** (`layout.streets`, `src/world/streets.ts`): `pts` from junction a to junction b, two points when straight, many on a curve.
- **A block's kerb is a polygon** (`Block.outline`, world, clockwise from above): curved along its streets, rounded at its corners. The sidewalk lies between the outline and the outline moved in by `SIDEWALK_W`; what the block's lot rectangle leaves free inside is ground of the block's own kind (a wedge of lawn, paving with trees, a car park). Asphalt is whatever no block, quay or beach covers.
- **The identity is the old city.** With `IDENTITY` frames, straight streets and rectangular outlines, every number the simulation sees must be the same as before, bit for bit: the recorded traces (`sp_trace`, the hash in `mp_core_streaming`) are the oracle of the first stage. Rotated code paths may branch on `frame === IDENTITY` or `rot === 0` where the arithmetic would not come out the same.
- The new shape comes from one file, `src/world/streetPlan.ts`: where each junction stands, how each street bends, which streets are closed or added, where the coast runs. Nothing else holds a coordinate of the city that the plan could move.
- Las Lomas County across the Sound stays as it is, joined at its two gateway junctions, which keep their places.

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
