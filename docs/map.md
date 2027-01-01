# The map of Saint-Azur

Saint-Azur used to be one perfect square: a 10 by 10 grid of blocks inside a ring road, a promenade round three sides and the beach on the fourth.
The game's streets are now those of the Lakefront ([toronto-plan.md](toronto-plan.md)), a plan that bends the same junctions and streets to the shape of a city on a lake; the Bend ([map-shape.md](map-shape.md)) was the step before it.
The straight grid is kept for the unit tests, whose coordinates and recorded traces are the grid's.
This page explains how the city is built, what depends on its shape, and how the shape was broken up without rewriting the road network, and how Les Collines County's roads join it from outside the grid.

![The map screen: the city on its bay with its bent streets, the islands off its south shore and Les Collines County across the sound](screenshots/map.jpg)

## How the city is built

`src/world/layout.ts` generates the whole city from `CITY_SEED`, so every game (and the multiplayer server, which runs the sim from source) gets the same Saint-Azur.

- Eleven vertical and eleven horizontal road lines (`vLines`, `hLines`) cut the land into 10 by 10 cells.
  Column widths and row depths vary a little (72-92 m), and lines 0, 2, 5, 8 and 10 are four-lane avenues.
- Each cell is a block: a sidewalk ring round a lot, cut into parcels that become buildings, yards, parking lots or container yards by district.
  Parks, the stadium and the special places (safehouse, hospital, police, spray shacks, gun shops, the bank, the contacts' places) are fixed cells.
- Outside the ring road lie the promenade (west, north and south), the boardwalk and the beach (east), the pier and the Marina.
- `src/world/roads.ts` turns the lines into a directed lane graph: a node at every line crossing, lanes between neighbouring nodes, turn curves, signals and A* routing.
- `src/world/sidewalks.ts` builds the pedestrians' graph: a loop round every block, crosswalks at every junction and the promenade loop.
- `src/world/staticWorld.ts` answers the sim's questions: colliders, ground height, water depth, zone and district names.

## What depends on the shape

Most gameplay places are found from the layout rather than written down as coordinates, so they move with it:

- Points of interest (`layout.pois`) carry their own positions; missions, activities, the multiplayer markers and respawns read them.
- Mission spots (`src/sim/missions/spots.ts`) pick block centres and road nodes by grid index (`blockCenter(bi, bj)`, `roads.node(i, j)`).
- Street Run courses (`src/sim/streetRuns.ts`) follow the road graph. Beyond the grid, the course names junctions and specific bends to keep the driving line on the road. The title menu traces the selected lap from its nodes and leaves the discovery map untouched.
- Gang turfs (`GANG_TURFS`) are ranges of block indices.
- The courier place sits by the middle dock crane; Azur Customs and the pier arcade are offsets from the hospital and the pier.
- Zone and district lookups (`zoneName`, `districtAt`) and the map screen's zone labels index blocks by cell.
- Tests and playtests address junctions as `roads.node(i, j)`.

What assumes the square:

- Every road segment and node exists, and every node's degree follows from its grid position (signals, furniture, crosswalks).
- `isOnRoad` treats every line as road from one side of the city to the other.
- Land is one rectangle; the only water inside it is under the pier and the Marina.
  The ground renderer draws the promenade as three strips and the ring road's outer kerb as four long walls; the sea shader knows the land as one rectangle.

## The changes

The road network stays a grid of axis-aligned lines, because the lane graph, the sidewalk graph, the collider grid, the renderers and the AI all work on rectangles and four directions.
Inside that, the city loses its uniformity in four ways.

### Connectivity: segments and nodes can be missing

The layout records which road segments exist.
A segment exists when it borders at least one land block and does not run through the middle of a superblock or along the canal.
A node lives when one of its segments exists, and its degree, signal, crosswalks and furniture follow from its real neighbours.
The node grid keeps its 11 by 11 indexing, so `roads.node(i, j)` still names the same junction everywhere; dead nodes are skipped by routing, nearest-node searches and drawing.

### Superblocks

`layout.cells` maps each grid cell to its block, so one block can cover several cells:

- Hillcrest Green becomes a two-by-two park, the streets inside it turned into lawns and paths.
- The Azur Bowl takes two cells: the bowl in the middle, a car park at either end.
  The sim makes it a 22 m box; it is drawn as a stadium on that box (`src/render/city/setPieces.ts`): a podium clad as its concourse, with ten gates and the name on its north and south cornices, and on its top an open bowl of twelve rows round a pitch, under a canopy, with a floodlight mast at each corner.
  A helicopter coming down on it rests on the pitch.
- Downtown gets Civic Plaza, two cells with towers at either end of an open square: paving, two lawns, a fountain and rows of trees.

The cells were picked where nothing else depends on the closed streets: no street-run course, mission spot or test junction runs through them.

### Water: a cove, a harbour basin, a canal and a headland

- **Hillcrest Cove** takes the north-west corner: two cells become sea, and the coast road turns round the water behind a sidewalk-wide quay.
  The Hillcrest Spray Shack moved one block east, out of the drowned cell.
- **Port Basin** cuts into the docks from the south: two cells become a harbour basin, with a 20 m wharf along the docks' last street where the three cranes now stand, and four boats moored in it.
- **Cartier Canal** replaces Cartier St, running from the north coast to the south coast between Westside and Downtown.
  Every street crosses it on a bridge: the junction's box is the carriageway (a deck at road height, no signal), with a footway deck either side and a parapet along each footway's outer edge; each promenade has a footbridge along its seaward edge.
  Columns 2 and 3 give 11 m each to it, so every other road line stays where it was.
  The Dockside Switchback street run moved its switchback one street east and crosses the canal twice.
- **Azur Point** is a headland of lawns, trees and benches reaching out into the bay from the north promenade beyond Hillcrest Green, with a path out to the lighthouse at its tip (the lighthouse used to stand at the promenade's north-east corner).

Water is a list of rectangles (`layout.water`) cut out of the land, and headlands (`layout.headlands`) add land outside it: `baseGround` is the seabed in the water and the curb height on a headland, zone names follow both, the quay walls are built wherever land meets water (`render/city/coast.ts`), the ground renderer leaves the water out of the promenade and draws the quays, and the sea shader keeps its quay foam off the old land edge where the sea now comes in.
Pedestrians keep to dry land: the promenade loop breaks where the sea comes in, and the bridges' footways join the sidewalks either side.

### Bays: the coast steps in and out

- **Gull Bay** (one cell) and **Northshore Bay** (two cells) drown the north shore either side of Hillcrest Green, so the shore runs bay, park and Azur Point, bay.
- **Loon Harbour** (two cells) bites into Westside's shore between the cove and Port Basin.
- **Cedar Bay** (one cell) cuts into the south shore west of the beach.

These bodies are drowned rather than left out: their blocks are generated as land, and once the street furniture stands, `drown()` removes the blocks and everything on them, closes the roads that bordered only them, keeps a signal only where three roads still meet on a live approach, and lets the water in.
A signal stands on the corner at its approach's right, inside the block there, so the bays' blocks took 18 with them, though their corners stay dry (the quay keeps a sidewalk's width round every junction) and their approaches still run on a cycle.
Those 18 stand again on their corners, appended after every other prop and their colliders after every other collider, so no older index or id moves.
The shared generator therefore makes exactly the draws it made while they were land, so every other lamp, tree, hydrant and bench, building and parked car stays where it was; only what stood in the bays moved.
Building ids keep their gaps, so facades and rooftops elsewhere keep their looks.
The ring road is not closed with them: it crosses each bay's mouth on a bridge (a carriageway deck at road height, a footway deck either side and a parapet along each, like the canal's), so the coast road runs on.
Closed, it turned the junctions either side into corners with a single way out, where a car fleeing the police was pinned against the quay (`r2_police_escape*`).
The bridges, the canal's and the bays', are drawn as a mesh to each bridge's name in each 512 m cell (the canal's two halves, each bay's, Loon Harbour's, Southgate's and the lookout's: eight meshes, each drawn only where it is in view), their parapets as balustrades on the colliders: a concrete plinth and coping, capped piers at most 5 m apart and two painted rails between them up to the collider's 1.05 m. On the High tier each bridge also stands on piers with cutwaters, with an arch on each fascia between them, drawn only.
As one mesh their 21,000 triangles would go with every view of the city; in the city's 256 m cells the canal alone would take four draws.
The two stunt ramps that stood in Loon Harbour and Gull Bay moved along their promenades, and Hot Delivery's drop is now found from the block south of Northshore Bay.
The ramps' plates and side panels are drawn as one mesh each: five ramps across the city would only add draws if split into cells.

Where water still cuts an avenue short, it leaves a stub whose far end leads only into side streets.
A city bus keeps to the avenues that go on (`throughAvenues` in `src/sim/driver.ts`): traffic spawns none on a stub, and a bus on the move never turns into one.

### Hills off the road grid

Hills were first set aside: vehicle physics, the collider grid's fixed height bands, the ground and facade renderers and the traffic and police AI all assume flat ground, with the ramps and decks the only slopes and steps.
They came back where none of those assumptions reach: off the road grid, on ground that no road, sidewalk, walk node or building footprint stands on.
`src/world/terrain.ts` holds the rises and everything they need.

- **Hillcrest Green** rises 7 m on its fountain at the top of Cedar St: an elliptical cosine bell 136 by 156 m across, flat on its summit and 0 a good 7 m inside the park's lot, so the streets and sidewalks round it stay flat.
  Its steepest grade is 20%, gentler than the stunt ramps.
  The SAINT-AZUR letters stand on its south slope, facing down Cedar St, the words either side of the old path up to the fountain and the last A slumped on its side.
- **Azur Point** climbs from the promenade to a 10 m bluff: the ground rises with z alone, in a smoothstep over 72 m (20.8% at its steepest, no cross-slope), then runs flat out to the tip, so the lighthouse's lamp shines from 36 m over the water.
  Its sides drop sheer into the sea (`render/city/coast.ts` draws them as rock, with the boulders heaped higher where the cliff is taller), 11 m round the tip and nearly 9 m where the base meets it on either side.
  A parapet rails a 24 m lookout along the cliff edge in front of the lighthouse; the rest of the edge is open, so a car driven off it flies and sinks, and someone who steps or jumps off splashes in before landing, so takes no harm, and cannot climb back up the cliff: only near the promenade is the ground low enough over the water.
  A fall of more than 8 m into the water pays a CLIFF DIVE bonus, once a game day.
  On Saint-Azur's own bent shore the Point is a hill that comes down to the water on every side, with a low scarp; only where a spur of its top reaches the north shore (the plan's `spur`) is the edge high over deep water, 10 m up, and there one dives.
- **Azur Point on the Lakefront** has bluffs on its seaward side (`src/world/bluffs.ts`, drawn by `render/city/bluffs.ts`): a face of sand and clay 10 to 13 m over the water round two horns and down both flanks, cut by gullies, with a strip of beach and fallen boulders under it.
  Between the horns lies a cove where the water is deep right under the brink for 40 m; the lookout's rail has a gap there, and beside it stands the sign that forbids what the CLIFF DIVE pays for.
  The plan says where the bluffs run, where the deep is and where the gullies cut in; from that come the hill's heights on a lattice of 1 m, and everything else reads those: the ground underfoot, lines of sight, the depth for boats, the map's shading and the mesh.
  Ground steeper than 0.8 slides (`StaticWorld.slideAt`): it takes the way up out of the speed of whoever stands or drives on it and carries him down, so nobody climbs the face.
  The beach runs out into the lawn at both ends of the bluffs, so nobody is caught below them.

Each flat-ground assumption is kept like this:

- **The layout.** `settleTerrain` runs last in `generateCity`: it records the rises and stands every prop on them, drawing no random number and moving nothing across the ground, so the pickups and the mission spots stay where they were.
  It drops no prop either, so every prop index an earlier pass recorded still names its prop, and the letters stand on a strip of the slope where no trunk is in their way.
  The 29 trees on the lawn in front of the letters stand there as bushes, scrub under the sign as on the hillside it parodies, so it reads from Cedar St and Maple Ave.
- **The ground.** `baseGround` adds the rises on the lawns and the headland, and the roads, sidewalks and buildings all stand where they are 0, so every lookup there returns what it always did.
  The ground renderer draws a patch over a rise as a grid on a 2 m lattice, its triangles within a centimetre of the sim's slope.
- **Physics.** The slopes are smooth and never steeper than 21%, so a car follows them (ground follow tracks a drop of up to 0.4 m per 1/120 s step), never hits a ledge, and crosses the summit at 30 m/s without leaving the ground; the body's roll across the slope is drawn only.
  People walk up them as they step up a curb.
- **Sight and shots.** Colliders stand in fixed height bands, which no box can fit to a slope, so lines of sight and shots test the rises' ground itself (`riseRay`, sampled every 2 m along the ground, within 6 mm of the slope).
  A police officer's or a witness's line of sight, a bullet, a blast or a fire's spread stops where it runs under the turf, and an officer chasing you on foot across the park loses you over the crest.
  The hill is too broad to hide you from the streets round it: within the 80 m an officer sees, what lies behind the crest is out of a street's range.
  A shot's test against the level ground (roads, lawns, decks) is taken under the rises, so a shot fired down a slope flies on to what it is aimed at.
- **The collider grid's height bands.** The camera's rays and the police drivers' look-ahead know only the collider grid: for them, sight-blocking boxes, nested every 2 m of rise, are buried in the hill and the bluff.
  Each stands half a metre under the turf over its footprint grown by 6.5 m, farther than any body, free-space check or camera that tests its own height band reaches from where it stands, so nothing on the ground ever meets one.
- **The AI.** No lane and no walk node is on the hill: traffic and the police keep to the streets round it, and officers walk up it on foot.
  The only walk on a rise is the path out to the lighthouse, which pedestrians and officers climb as they climb a curb.

### Attractions: single cells rebuilt as places

Two cells are rebuilt once the city stands, by `buildAttractions` in `src/world/attractions.ts`, a pass modelled on `drown()`:

- **Hollister Farm** on cell (3,0), between the canal and Gull Bay: a gravel lane from a gate on Hillcrest Rd, the farmhouse (a city house the farm's renderer gives the county's farmhouse porch, shallow enough that Old Man Hollister stands clear of its step), a red barn (a garage, under the county's gambrel roof), a silo, forty pumpkins and a corn maze either side of the lane's mown aisle, with a hay-bale kicker on the lane that throws a car down the aisle.
- **Eternal Rest Cemetery** on cell (1,1), across Hillcrest Rd from the cove: paths in a grid, about 140 headstones in rows, twelve of them epitaph stones, a chapel with a bell tower, three family mausoleums, cypresses and a low stone wall (`world/cemeteryWall.ts`) that is solid, 1.05 m over the pavement, and open at the gate (6 m between its piers), at the four paths to the west and behind the bin and the two benches that stand in it.

The pass runs in `generateCity` just before the ground floors, after the street furniture, the drowned bays, the coast, the stunt ramps and the water filters; only the ground floors, Turbine Row and Smuggler's Isle, AzurLink and the hills' settling come after it.
So every shared random draw is made as before, and the pass draws only from its own generator per attraction (`hashInts(seed, 9001, k)`).
It clears each cell's lot (buildings, ground, garages, props and parking), every lot before it builds any, so the props it appends keep their indices.
Unlike `drown()`, it keeps the sidewalk ring and its furniture, except in a gate's span.
New building ids are one more than the largest, since `drown()` left gaps.
The block keeps its district and takes the attraction's name as its zone, so the HUD, the map and the police scanner name it.

**The open-spot rule.**
The hidden packages and pickups are placed over the city's open spots (`src/sim/pickups.ts`, farthest first), so dropping or moving one spot would move all twenty packages.
An attraction therefore keeps every open spot in its cell, and keeps each one free: no collider within a metre, none on a ramp.
Two of the farm's spots lie under its kicker's flight, one a metre past the lip and one where a car at full throttle lands.
The lane's spots are 18 to 24 m apart and a car lands 12 to 25 m past the lip, so the kicker could stand nowhere on the lane without one there.
Neither spot receives a package or a pickup, which `tests/unit/attractions.test.ts` holds.
The farm's lane runs down the line of the old yards' setback spots, and the cemetery's paths across it run where its fifteen spots lie.
`tests/unit/map_guard.test.ts` pins the mission spots of both chapters, the filtered open spots and the landmark towers, recorded before the pass existed.

What the attractions add to the world:

- Corn is a breakable collider of its own tag (`crop`): it stops people, barely slows a car (each segment takes 3 % of its speed) and hides nothing from a line of sight.
  The maze and the barn are *cover* (`StaticWorld.coverAt`): there officers see a target only within 10 m and the helicopter crew only within 15 m along the ground, where the barn's roof is in the way.
- The barn is a garage without a marker (its walls, roof slab and dark interior are a garage's, but none of a garage's benches, tyres and posters); the chapel, the tower and the mausoleums are solids of the attraction, not buildings, so facades, rooftops and the landmark towers never see them.
- The hay-bale kicker is the sixth stunt ramp, and its run-up and landing keep the corridor every ramp keeps.
- Pumpkins and ordinary headstones break; the twelve epitaph stones do not.

### Offshore: Turbine Row and Smuggler's Isle

The world's edge now reaches 544 m out from the north promenade instead of 160 m, to z -1060.
Those 384 m are exactly 32 cells of the collider grid, so every older collider keeps its cells and its contact order.
Whatever moves is held inside the new edge, and the map and the rain's cover grid grow with it.

- **Turbine Row**: ten wind turbines in two staggered rows of five, 112 m apart along each row, 274 m and 389 m off the north shore (`src/world/offshore.ts`).
  Each is a `turbine` prop whose tower is a pillar from below the swimmers' band up to its nacelle, so boats, shots, the camera and line of sight stop at it.
  The blades are drawn only, 30 m and more above the water.
- **Smuggler's Isle**: a second headland, about 95 m off Northshore Bay's mouth and as far east of Azur Point's tip.
  It has turf and dirt, three palms (pines on the Lakefront), a jetty (a deck with a lamp at its end) and the low walls of Fort Contraband's battery, which are solid (`layout.offshore.solids`).
  Its two cannons, the fishing boat wrecked on its rocks and its two signs are drawn only.
  As a headland it is land at the kerb's height, with quay walls and heavy foreshore rocks round it and a zone name of its own.
  The sidewalk graph only knows Azur Point, so nobody walks, parks or spawns on the Isle.
  A rifle and body armor wait in the ruins, at spots of their own placed after every other pickup.
- **The Gull Regatta** runs from the Marina up the coast, through the near row of turbines, once round the Isle and round the lighthouse, and home (`src/sim/activities/regatta.ts`).
  Every gate keeps 30 m from a tower and from the Isle's rocks.

`buildOffshore` appends all of it once the ground floors are assigned, drawing from its own generator.
Every older prop index, collider and pickup, the mission spots and the open spots therefore stay as they were.

## Les Collines: roads outside the grid

Les Collines County is about 1.75 km² on thirty-seven rectangles (the valley's lake and coves cut as holes in it) west of the city, across Collines Sound (x -700 to -512): 0.9 km² of farmland with Coyote Ridge along its west edge, and beyond the ridge Les Collines Valley, 0.85 km² more with Lake Collines in it, reached through Coyote Pass, and a beach round all of it (`src/world/country/index.ts`).
Two links reach it: the Maple Causeway, which runs Maple Ave on from Harbor Blvd as a 16 m highway on a headland of its own with grass verges, lamps every 30 m and quay walls and rocks along its sides, and the Southgate Bridge, which carries Southgate Ave over the sound on a deck under a steel through-arch.
Its 6.2 km of roads join the city's lane graph, so traffic, the police, the cab, the GPS and the radar all know them:

- **The Maple Causeway** to Dry Creek's crossroads (-840, -268), the county's town.
- **The Collines Highway**, a 2+2 loop: on west past the Hollister T (-1104, -268), south round a 180 m curve, down the west of the county, east round a 150 m curve, and back along Southgate Ave's line past the Creek T (-840, 268) and over the bridge to Harbor Blvd.
- **Hollister Lane**, a lane each way round the farm north of the highway, from Dry Creek back to the Hollister T.
- **Creek Road**, a lane each way from Dry Creek south to the Creek T, swerving 11 m east and back on the way.
- **Coyote Pass Road**, a lane each way from the Coyote T on the highway's west leg (-1330, 84), 34 m north of its south bend, 510 m west through Coyote Pass to Valley Cross (-1840, 84).
- **The Valley Loop**, a lane each way round Les Collines Valley through Valley Cross, 2.4 km: south out of the cross on a straight of 230 m, west round the south bend past the south cove, up the west side wandering round the west cove, the bluff and the lake, along the north side, and back down the lake's east side on a straight of 185 m.
  Nine curves of 125 to 200 m (`LOOP_CORNERS`: each a corner of straight legs that `Centreline.corner` rounds) between straights of 22 to 238 m: its west side wanders, its south and north ends are bends of different sizes and no two straights run side by side, a loop through the country and not a stadium.
  The spawner picks a near lane with the same weight whatever its length, so a stretch of road made of many short arc lanes takes most of the picks; the straights either side of the cross keep the loop's lanes near it few, and Valley Cross a stop line with traffic (25 to 36 cars in ten minutes against 9 to 13 with the arcs 50 m from the cross).

**The outer graph.**
The roads are chains of straight lanes through bend nodes, not a new road model: every lane is still one straight line, so everything that reads a lane's start, end, direction and heading works unchanged.
The county's 109 nodes, 278 lanes and their turns come after the grid's 121 nodes and 574 lanes in `roads.ts`, so every grid id, lane and turn keeps its number and order.
(The Coyote T is a vertex of the highway's west straight, so the 57 nodes and 118 lanes of the valley come after the older county's own in a graph where the T split one highway link: the older county nodes after it and their lanes moved up by one and four, and nothing counts on those ids.)
A node stands at every vertex of every road: a bend where two links meet (`isBend`), a signalled junction where three or four do (`junction('drycreek' | 'hollister' | 'creek')`).
Each link takes the slot of its bearing at its first node and the opposite slot at its second, so a lane's reverse is `laneFrom(lane.to, reverseDir(lane.dir), 0)` as on the grid, and junction arms keep within 15 degrees of an axis, so the grid's slot arithmetic gives the turns there; at a bend the one turn is the 'straight' continuation.
The rules a road keeps: no dead end, bend vertices 20 to 30 m apart turning at most 10 degrees on curves of 120 m and more, none within 30 m of a junction, every bend lane 19 m or longer (so a driver still plans 70 m ahead within its 8 steps), and everything flat.
Speed limits are 22 m/s on the highway and 15 on the country roads, each capped on a curve at what a car holds round it.
The gateways, Maple Ave and Southgate Ave at Harbor Blvd, gain the link in their empty west slot and keep their signal phases: the causeway joins Maple Ave's east-west green.

**The city does not move.**
City code paths keep their exact code; county behaviour branches only on an outer node or lane, or on a point off the city or land rectangle.
`nearestLane`, `nearestNode` and `isOnRoad` answer in the city as they always did, and off it add the county's lanes, nodes and road (and the links' mouths through the promenade), a tie staying on the grid.
The police's unfiltered draw over every lane keeps the grid's lanes wherever the world reached before the county (x -672 on), traffic's, the police's look-ahead and a mission's chasers' pools add the county's lanes only off the city's land, and bends count as no junction where the traffic, the police and the roadblocks count junctions ahead.
`tests/unit/city_guard.test.ts`, recorded on the untouched round-2 head before any of this existed, hashes the grid's nodes, lanes, turns, signals, routes, distance fields, walk graph, props, colliders and street-run courses, and the ground and lookups on a lattice over the old world; the single-player trace, the crowd fixture and the multiplayer core's trace replay byte for byte.
`buildCountry` runs last in `generateCity` and only appends, but for four props it moves out of the links' mouths (two lamps, a tree and a bench, each keeping its index); its colliders come after every older one.
The promenade's edges across the mouths become crosswalks on the gateways' lights and keep their places among the walking edges, so pedestrian spawns draw as before.
The county's verges join no city walk node and are no spawn ground: pedestrians spawn in the county only from its own footpaths (`layout.country.walks`: Dry Creek's boardwalks).

**The farms.**
Four of the plots are farms (`src/world/country/farms.ts`), appended by `buildFarms`, the one call between the landscape's and the places' at the end of `buildCountry`, from its own generator:

- **Hollister Bottoms**, inside Hollister Lane's loop: corn either side of a mown aisle and north of the farmyard, which opens east onto the lane, with a red gambrel barn, three grain bins, a windpump over its stock tank and the farmhouse.
- **The Cud & Sons Dairy**, by Creek Road: the whitewashed milking barn with twin silos and the propane tank behind it, fifteen cows in a fenced pasture, lettuce and furrows.
- **Pippin Hollow**, by the highway's west leg: about five hundred apple trees in rows, ladders against a few, and a packing barn.
- **Halfmoon Acres**, by the highway's south leg: wheat behind a post-and-rail fence with an 8 m gate on the highway side, sunflowers either side of an aisle, furrows, and bale stacks in the yard.

Each farmyard has a barn, which is a garage (its walls and roof slab, which hides the bay from the helicopter, with a gambrel roof drawn over it, a hay hood over its loft door and, at the dairy and Pippin Hollow, a cupola with a weathervane), a farmhouse, which is a building like a city house, a sign and a mailbox by its dirt drive, and two bays appended to the parking.
The farmhouse's porch, its steps, door and chimney are drawn only (`render/country/farms.ts`): the porch runs along the wall facing into the yard toward the drive (north at three farms, south at Halfmoon Acres), clear of the barn, the props, the parking bays and the dairy dog's run.
Hedgerows run along the plots' edges beside Hollister Lane and Creek Road and round the orchard, with gaps at the gates; the corn, the wheat and the sunflowers stand open to the highway.
A hedgerow is a collider of its own tag (`hedge`): solid for sight and shots, so traffic can stream in behind one, but not for the camera, which looks through it rather than snapping in.
Where one stands between the camera and the player (or his car), it opens round the line between them, and it dissolves right at the lens as foliage does (`src/render/country/farms.ts`).
Nothing stands within 12 m of a road edge, every collider is in a farm plot, and no open spot is added.
The farms' buildings, garages and hedgerows take their colliders after every older collider (`firstBuilding`, `firstGarage`), so the city's keep their ids.

The fields are data: a rectangle, a crop (corn, wheat, sunflower, furrow or lettuce) and the direction its rows run.
The corn and the sunflowers are cover (`StaticWorld.coverAt`, as Hollister Farm's maze is), and a car whose centre is in them drags through them at a quarter of wading's drag (`cropAt`); they have no colliders, so people walk through them.
They are drawn at a cost set by what the camera sees (`src/render/country/fields.ts`):

- Each field is drawn in a state of its own (`render/country/fieldLooks.ts`): the corn and the sunflowers stand, as the sim's cover needs, and so does Halfmoon Acres' wheat with the combine and the crop circle in it; the other wheat is ripe, green or cut to stubble with its straw in small bales, and the furrows fresh ploughing, a harrowed seedbed or a fallow of rough grass, picked by a hash of the field's rectangle (the valley's two wheat fields stubble and green, the furrows ploughed by the dairy, harrowed at Halfmoon and fallow in the valley).
- Every field's ground is a slab over the grass and over a standing crop its canopy at the crop's height, its rows turned along the field's, with tramlines every 24 m and the stubble's 6 m passes painted in; the wheat's canopy ripples in the wind.
  A standing crop has a wall of its stalks round its edge, and the wheat round the crop circle stands in walls round the mown pattern.
- Within a ring round the camera (38 m on High, the wheat's 34; 24 and 18 on Medium; 16 and 11 on Low; none on the software tier), the plants themselves come from fixed pools: Hollister Farm's ten-stalk corn cards on its sway, wheat tufts (short and green in the green wheat, none in the tramlines), and sunflowers whose heads turn with the sun.
  The pools are refilled when the camera moves into another 8 m cell, each holding the ring round any point of the cell, each plant at its own place on its field's lattice, so none of them moves between refills; the ring itself moves with the camera, and the plants and the canopy dither into each other over its edge at the crop's height.
  Far from the fields, the empty pools are neither refilled nor drawn.

The cows and the twenty scarecrows are breakable props kept by index.
A cow hit by a car slows it hard, with a moo instead of a crash; E beside one from 21:00 to 05:00 tips her over, in single player only (a multiplayer room has no cow to tip, as its scarecrows count for nobody).
At 06:00 every cow stands up again, by a rule of the clock alone that a multiplayer client's mirror applies as the server does, since no message stands a prop up again.
The dairy's farmer stands outside the pasture's gate while a player is within 120 m of it, as Old Man Hollister keeps his porch, and shouts when a cow within 90 m of him goes over.
The scarecrows pay $3,000 once all twenty are down (`src/sim/farms.ts`, saved), as Hollister Farm's pumpkins do.

**The plots contract.**
The county's land is split into named plots (`COUNTY_PLOTS`) that the content passes fill: Dry Creek (a town round the crossroads), Hollister Bottoms (inside the farm loop), the Cud & Sons Dairy, Pippin Hollow, Halfmoon Acres, the Moonbeam Drive-In, Gravel Gulch and Coyote Ridge; the rest is wild.
The valley's five plots are laid out for the content passes to fill: Coyote Pass (the pass and the Pass Road across the ridge), Sunset Vineyard (inside the Valley Loop, south of the lake, standing on the Vineyard Rise: its rows follow the slope, the one farm with ground that is not flat), Lake Collines (the lake and its shores), the Lazy Q Ranch (east of the loop's south bend, flat paddocks) and Pinewood (east of its north side, on the Pine Rise); Sunset Vineyard and the Lazy Q Ranch are filled by the valley's farms and Lake Collines, Pinewood and the valley's north by the lakeland (both below).
Every plot but the town and the pass (the Pass Road runs through it) keeps 12 m off the road edges, and every road keeps 30 m inside the land (35 m from the lake's and the coves' edges).
The content passes go at the end of `buildCountry`, each one call that only appends, in this order: the landscape, the farms, the places, the lakeland (Lake Collines, Pinewood and the valley's north), the valley's farms, the oddities.
The lakeland comes before the valley's farms so that the valley's trees, which the renderer draws as one batch for the whole valley, are all the farms' (see below); each of the two records the props it appended as `[first, end)` (`lakeland.forest.first` and `.end`, `valley.firstProp` and `.endProp`), and the renderer and the tests slice by both ends.
They add no open spot (the hidden packages are placed over the open spots), append parking bays only at the end, stand their props on `countryGround`, and keep their rises in `layout.country.rises`, which only the county's ground reads.
The HUD and the scanner name the plot you are in, or Les Collines County.

**The landscape.**
`buildHills` (`src/world/country/hills.ts`) is the first content pass, and keeps every rule above.
- **Coyote Ridge** runs between the county and Les Collines Valley, round 2's `terrain.ts` with a third kind of rise, the `'ridge'`: a crest along x -1475, 24 m high and 20 m wide across its flat top from z -470 to -80, falling away in a cosine on each side and at each end.
  Its east flank falls over 115 m to its foot 12 m off the Collines Highway's west leg (32.8% at its steepest), its west flank over 108 m to the valley's floor (34.9%), and its north end over 110 m to the north shore (34.3%), which a Nightjar takes at 60 m/s.
  Its south end is a 270 m shoulder (14% at its steepest), the one the fire road climbs and Coyote Pass cuts.
- **Coyote Pass** is the shoulder cut flat across along z 84 (`Rise.cut`), where the Pass Road crosses the ridge: the ground is 0 within 17.5 m of the road's centre line (its 5 m half width and the 12 m the landscape keeps clear of every edge), then climbs back to the ridge in a cosine over 12 m, so the rock walls stand 12 m high on the north side and 10 m on the south at the crest (57 and 53 degrees at their steepest, drawn as bare rock from 26 degrees up) and a car driven at them stops, since the ground ahead of its nose rises more than the 1 m it can step over (`ledgeTooHigh`, 2.2 m ahead, a slope of 45%); the ridge's flanks stay under 35% and cars still climb them.
  The ridge's sight cores split in two around it, none over the carved ground or its walls, and lines of sight and shots follow the carved ground as they do the rest.
  The shoulder south of the cut is only 4.5 m high at the wall, so a bank of 6 m (`PASS_BANK`, a cosine bell over 105 by 34 m laid on the ridge and carved with it) stands that wall within 3 m of the north one's height where the ridge is high (x -1520 to -1430), so from the Coyote T the pass reads as a notch between two walls and not as a cut in a slope.
  Some 240 boulders (`passRocks`, the lumpy rocks of the city's foreshore, heaped at the foot of each wall and climbing its face, a few the size of a car on the lip) dress both walls; they are drawn only, so a car stopped by a wall drives through the ones at its foot, and keep clear of the fire road and its crossing.
  It stands at z 84, not on z 15 as first planned, because the fire road climbs the shoulder from the highway to Lookout Point and the ground has one height to a point: a pass at z 15 cuts the crest the fire road runs along, 17 m up, and no road can cross it; at z 84 the cut is where the shoulder is low (the ridge 4.5 m high where the south wall would stand, 2 m or less where the fire road crosses it), and 84 is as far north as the fire road still climbs the shoulder north of the cut at 18% or less, and as far south as the T keeps its approach lane after the highway's south bend the 19 m that a driver plans from.
- **Five foothills**, cosine bells of 4 to 10 m, stand on the wild ground: Coyote Knoll north of the highway's bend, Gulch Hill west of Gravel Gulch, Cove Rise by the south cove, Sound Bluff on the sound's shore south of Dry Creek, and Bend Knoll inside the bend.
- **Seven hills in the valley**, bells of 4 to 9 m on the ground between its roads (`VALLEY_HILLS`): the Vineyard Rise (7 m, 210 by 190 m, 13% at its steepest) inside the loop south of the lake, where the vineyard's rows will climb it; the West Bluff (9 m, 38% on its seaward side) along the west coast north of the cove; the Pine Rise (8 m) and the Needle Knoll in the pine wood; the Mouth Knoll and the Mouth Rise on either side of the Pass Road where it comes out of the pass; and the Willow Knoll inside the loop's south bend.
  Scrub grows on their slopes but not on the vineyard's.
  No two rises overlap.
- **The contract**, tested on a 1 m lattice: every rise is 0 within 12 m of every road's edge, on every plot but the wild ones and the vineyard (the one farm that stands on a rise) and at every verge node, so the roads, the verges, the farms and the places stay flat.
- **Six wind turbines** stand along the ridge's top, on the west half of its line and at least 40 m from Lookout Point, Turbine Row's kind and renderer on a foundation of their own: their towers stop cars, shots and sight from 1 m under the ground up past the nacelle.
  Four stand on the crest 110 m apart, the first just off its north end, the fifth past Lookout Point down the south shoulder, 22 m up, and the sixth past Coyote Pass, 1.3 m up where the shoulder runs out: the sixth would have stood in the pass, 110 m on from the fifth.
  Two belts of trees line the ridge's east foot, and bushes (no collider) grow over the slopes.
- **Sight and shots.** The county's rises live in `country.rises`, which only `countryGround` reads, so the city's `baseGround` still loops over its own two.
  Lines of sight, shots and the camera's terrain test follow them as they do the city's (`riseRay` over the ground they stand on: the county's own, with no curb, and past the land's edge the beach the ridge's west flank runs out over), and their sight cores, twelve for the ridge, are appended after every older collider.
  The cores are kept inside the land, since the ridge's west flank runs on over the beach, where the ground is lower than the rise alone.
  Two people on the crest see each other; across the ridge at a man's height nothing is seen.
  A swimmer off the west beach is seen from the sand, from a boat and from the air, and a shot reaches him.
- **The fire road** is a 6 m gravel track, drawn only, from a turn-off on the west leg west to cross the Pass Road at ground level (its gravel breaks where the asphalt runs across), then up the ridge's south shoulder in five axis-aligned switchbacks and along the crest's flat top to the car park at Lookout Point, 313 m and 17.4% at its steepest, on ground no steeper than 21%.
  It is not in the lane graph: traffic never takes it, and past 45 m off the road the police come up it on foot.
- **Lookout Point** is a flat car park on the crest, 24 m up, facing the city 1.4 km off across the county and the sound, with a parapet along its east edge, a plaque (LOOKOUT POINT. ELEV. 24 M. THE CITY LOOKS BETTER FROM HERE. SO DOES EVERYTHING.), a coin telescope (VIEWS 25 CENTS. CITY SOLD SEPARATELY.) and a timber fire lookout on four posts.
- **The Coyote Ridge Hill Climb** (`src/sim/activities/hillClimb.ts`) starts from a foot gate on the turn-off: in any road vehicle there, T starts a timed run through six gates in order up the fire road to Lookout Point.
  Its medal times come from a scripted Nightjar run of 14.95 s: gold 15.7 s, silver 18.7 s and bronze 23.9 s, paying $1,000, 70% and 45%.
  The best run is saved with the activity records, and it is single player only.
- **The beaches.** The county's coast is beach all round: the sand runs 8 m out from the land's edge to the waterline and falls to the flat seabed 45 m out.
  The sea draws it from a depth map baked from the county's ground, 1024 by 512 points over the box x -2345 to -655, z -625 to 625 (1.65 by 2.4 m a point; the county's 512 square over its first box was 1.9 by 2.4), so turquoise shallows ring its coves, the lake and its points for about 15 m past the waterline, with surf bands and swash on the sand, and Collines Sound stays blue between it and the city.
  The surf is heard anywhere on the county's land within about 180 m of its waterline; the causeway's quay walls make none, nor does Lake Collines, which laps.
- **Lake Collines** is ten rectangular holes in the valley's land (`LAKE_RECTS`, 280 by 245 m in all): a main body that steps down from the north-west in six rectangles, a bay on its east side, a narrow inlet to the north and two bays in its south shore with a point between them, 2.6 ha of water with the beach and its 8 m of sand all round.
  Rectangles alone make a stepped shore, so `countryFloor` rounds the lake's: within its box (`Country.lake`) the water is the holes opened by a 10 m disc (the farthest any point within 10 m of a place is from the land, less 10 m: 18 samples stand for the disc), which keeps every straight shore and every metre of land where the rectangles put it and fills the water's corners and its steps' treads in, with a lake's wandering line.
  An inlet or a bay narrower than 36 m would close up in it, so none is.
  The sea's shelf falls away from the county's land with the lake filled in (`Country.shelf`, 14 rectangles, the shader's whole loop), as the lake has no shelf to fall off; the shelter map seeds the holes, so no swell reaches it.
- **The brush**, drawn only (`src/world/country/brush.ts`), grows on the Lakefront and the Bend along the backs and sides of the strips of farmland, behind the farms, in copses on Coyote Ridge, along the top of the shore and here and there in the open: about 4,900 thickets, one in seven of them a young tree.
  It is worked out from the layout on its own hash and is no prop and no collider: nothing the simulation knows of, as the wild scrub's bushes have no collider either, so a car goes through it.
  It keeps 21 m from a road's middle line (30 m on the side of a field that faces the road), 75 m from Lake Collines, and clear of the drives, the signs, the oddities and the lanes.
- **The county's trees are maples** there (`Prop.maple`, set at the end of `generateCity`): the same trees on the same colliders, drawn half as large again with a crown of their own, and `foliageSpheres` and `foliagePoints` know it, so the camera keeps clear of what is drawn.
- **The curves are drawn as arcs** (`render/country/roads.ts`), up to 0.6 m outside the chords the lanes and the road's collision run along.
- **Reflector posts**, drawn only, stand every 25 m along both edges of every county road on the land, clear of the junctions, of the fire road's turn-off and its crossing of the Pass Road, of the drives into the farms, the drive-in and Gravel Gulch, and of Dry Creek.

**Lake Collines and Pinewood.**
`buildLakeland` (`src/world/country/lakeland.ts`, with `lake.ts` and `woods.ts`) is a content pass after the places and before the valley's farms and the oddities: it owns the lake plot and its shore, the pinewood plot, the valley's land north of the Pass Road (z under 70) outside the vineyard, and a little of the pass's west mouth, and draws from its own generator (`hashInts(seed, 9421)`).
Everything it places keeps 6 to 12 m off every road edge (`roadGap`), out of the vineyard's and the ranch's plots and north of z 80; its lanes begin on a road's edge and run clear of the carriageway from their third point, and no prop stands in water or on the beach.
- **The dock** is two piers on the lake, drawn by the city's pier code with their pilings and counted among `layout.decks` (name `Lake Collines`, so the HUD names the dock as it names the water): a 34 m walkway out from the east shore of the bay along z -275, and a 6 by 22 m T-head across its end, both at the Marina's deck height (0.45 m, a metre and a half over the water), 17 m past the waterline where the lake is 3 to 5 m deep.
  Boats are stopped by a deck as they are at the Marina's piers, and the shelter bake leaves the dock as calm as the lake.
  Two dinghies (the Puffin: one orange, one red) lie along the T-head's west side a metre off it, bow to the north (`lakeMoorings`, the Marina's streaming `MARINA_SYSTEM` fills them within 180 m of the player, as it fills the Marina's two); F on the head boards one.
  A dinghy cannot leave the lake: the lake is a hole in the land the sea never reaches, and its shore and the dock stop the hull as a beach stops a boat.
- **The shore.** A gravel pull-out of 32 by 20 m by the dock's root with a 6 m lane to the loop's east side (dirt, drawn only), a 4 m lane along the cabins and another to the camp, picnic tables, the sign LAKE COLLINES: NO SWIMMING (WE MEAN IT) by the dock's root, an overturned rowboat on the beach, bollards, crates and fishing rods in holders on the dock, a swim ladder down its head's far end and a life ring on a post, and four log cabins on the north-east shore along a lane (`buildings` of district `country`, solid, each with a porch, a stone chimney and a lantern by its door).
  Reeds stand in the shallows in nine beds round the shore (about 600 clumps drawn as blades and cattails, swaying on the props' wind), and ducks and loons swim on the water (drawn only; the loons dive when the camera comes within 26 m).
- **The campground** is on the south-east shore: a gravel clearing round a fire ring (eleven stones, log seats and a teepee of split logs), a ridge tent, a dome tent, a family tent, a camper van with its awning and chairs, a pit toilet with a moon on its door, picnic tables and a sign (QUIET HOURS 10 PM TO 6 AM. BEARS: ALL DAY.).
  The tents, the van, the toilet, the ring and the tables are solids; the fire burns from dusk to the first light (`campfireLit`, the clock's hours alone).
- **Pinewood** is about 1,840 pines (a new prop kind, `pine`, with a trunk collider like a tree's) on a jittered 5.2 m grid over the plot, thinning at its edge and at the glades a value noise opens, with bushes under some of them; a dirt track climbs into it from the loop's east side at z -345, round the north end of Pine Rise and up it at 14% at the steepest, to a gravel pad at the top, where a timber fire lookout tower stands on the highest ground of the plot (8 m, the Pine Rise's plateau).
  The tower is the ridge's design taller (a cab 15 m up, 18.6 m to its roof, braced in three storeys, its four legs and its cab solid), with a plaque on its pad and a coin telescope at the pad's west edge (the sixth of `viewpoints()`'s telescopes) looking west to the lake down a fire break, a 10 m strip cleared of pines so that the view is a real one; its windows are lit after dark.
- **The valley's north** is scattered pines (about 830) and oaks (about 290, with a bush by a third of them), thinning toward the lake (none within 24 m of the water), with 24 solid boulders, 19 wildflower patches of five hues, sixteen big patches of tall golden grass and 700 tussocks of it to break the lawn (some 25,000 cards in all).
  The pass's west mouth has a sign for traffic coming out (LES COLLINES VALLEY. LAKE · PINES · NO SIGNAL.) and three boulders.
- **Labels.** The map names Lake Collines Campground and Pinewood Lookout beside the plots' names (from zoom 1); they are not plots, so the HUD and the scanner keep saying Lake Collines and Pinewood.

**Junctions without lights.**
Every road has a priority (the highway 2, the country roads 1, the Pass Road 0), and the Hollister T, the Creek T, the Coyote T and Valley Cross (`STOP_SIGNS`) have stop signs instead of lights: `RoadNode.stops` marks the arms that stop, Hollister Lane's, Creek Road's and the Pass Road's (at both of its ends: it gives way to the highway and to the loop).
The signal head for a stopping arm is a stop sign (a `stopSign` prop, breakable like a lamp) behind a stop line, and the heads for the highway's arms are lamps over the junction, so every later prop keeps its index; Dry Creek keeps its light, and no grid node has a stop.
A driver obeying the lights stops its front bumper at the line, stands there 0.6 s, and goes once the junction holds no vehicle that someone drives or that moves above 1.5 m/s, and nothing above 1.5 m/s is coming in on the highway within 30 m or the gap it needs (`DriverAI.goFromStop`).
A wreck or a car left standing in the junction is in the way like any obstacle, not traffic to wait for: counted as traffic it held the country road at the line for good.
Turning right it needs 3.5 s of the traffic it pulls out in front of; turning left it crosses the near lanes from a stand and needs 4.5 s of both; a vehicle slower off the mark than a car (a tractor, a bus) needs longer, and one kept waiting takes gaps down to 0.7 of those after 10-20 s.
Pursuers run stop signs, and a stop sign cannot be held green: the street runs' green wave and `holdSignal` pass over a junction without lights.
On the county's lanes a left turner yields to any oncoming car up to 4.5 s away, not only within 38 m as in the city, since the highway's 22 m/s covers 38 m faster than a turn takes.
The spawner treats a stop line like a red light (a car queued there spawns standing), starts no car at speed within 50 m of a county junction on its lane, and queues no highway car at a stop sign for a fast player: in the ten-minute soaks those were the cars that hit turners.
On a lane with right of way into a county junction, which its left turns cross, it starts none at speed within as far as the lane's limit covers in 4.5 s, the time a turn across it takes from a stand (99 m on the highway, 67.5 m on the 15 m/s roads), counted on through the bends before the junction (`spawnClearance`): a turner that judged its gap before such a car existed was hit by it.
That covers the highway's lanes at the Ts, every arm of Dry Creek's light and the Valley Loop's at Valley Cross; the lanes that stop at a sign keep 50 m.
`tests/unit/traffic_deadlock.test.ts` stands ten minutes at the Creek T, the Hollister T and the Coyote T for each of seeds 1-12 in the game's traffic, at the Coyote T also for seeds 108, 143, 304, 326 and 336 (where a turner was hit before that clearance), at Valley Cross for seeds 1-4, and once more at the Creek T with a car parked in its box: nothing collides in any junction, no wait at a line passes 40 s, and every car that stops at a line goes on through the junction but for those still at it when the ten minutes end.
Over each junction's seeds at least a floor of cars stop at its line and go on: 467 do at the Creek T, 745 at the Hollister T, 229 at the Coyote T and 126 at Valley Cross, against floors of 400, 690, 180 and 100 (Valley Cross's four seeds see 25 to 36 cars each on the reshaped loop, from 34 to 44 on the stadium: the loop's arcs take more of the near lanes' picks).
At the Creek T and the Hollister T the longest wait is 34 s, and 3 of 1223 stops (in 3 of the 24 runs) wait over 30 s.
The Coyote T's left turn waits out the platoons behind the highway's tractors, and a tractor turning needs longer gaps: its seventeen runs wait at most 35 s, and over seeds 1-400 of the same soak none collided, two waited over 40 s (49 s and 40.5 s) and none over 50 s; 7 to 20 cars come down the Pass Road to its line in each of the seventeen runs, since the valley behind it is the one place that road leads.
Valley Cross's longest of four is 27 s.
The bound is 40 s, not 30, for three reasons: a left turn from the country road needs a gap in both of the highway's streams at once; no cheap rule tried (shorter gaps, sooner impatience, a forced go) got the longest under 36 s without collisions in the box; and the traffic's density never goes above 1.0 in play (at 1.5 times the traffic the Creek T's left turns waited up to 85 s).
If a later round finds them wanting, emptying `STOP_SIGNS` gives every junction its lights back.

**The county's traffic.**
In the county (`COUNTY_BOUNDS`) the traffic is 0.4 of the city's, and `countryKind` turns half the sedans into pickups, the taxis into Haymaker tractors, the buses into pickups and the sports cars into muscle cars, by a hash of the place after the draw, as `trafficBike` does, so the sim's random stream and every city kind stay as they were; parked bays take the same remap by place.
A tractor cruises at 0.9 of its 12 m/s, and the traffic behind it queues and honks, since a driver overtakes only what holds it under 3 m/s.
The open fields hide little, so for a fast player on a county road the spawner adds spans on the oncoming lanes along his road: 120-220 m ahead, which spawn only where something hides them, and 330-420 m ahead, beyond the 320 m the never-pop-in rule looks.
At most two cars come his way from them at a time, and a car coming his way on a county lane is kept within 520 m whether he sees it or not.
Seen from the city's land within 200 m of a link's landfall (`LINK_REACH`), two cars at a time come in over the causeway and the bridge, spawned on the links' lanes into the city out of view as far as 520 m, since nothing on the open water hides one.
No street run's course in the city comes within that reach (Dockside's comes within 210 m of the bridge's), so no lap there depends on them; the Les Collines Loop starts 186 m from the causeway's landfall and runs over both links, so its countdown and its laps meet the cars coming in.
Where each spawns, its kind and colour, and its driver's looks and cruising speed come from a generator of their own (`linkRng`), so the spawns draw nothing from the sim's.
Once on its way such a car's driving (its turns, its honks) draws from the sim's generator like any car's, so near the links they change the city's traffic; the recorded fixtures never come within 354 m of either landfall.
They come in single player only: `streamTrafficMulti` has no such stream.
A patrol cruiser placed in the county is the Les Collines County Sheriff's (`SHERIFF_COLOR`, a tan body with a gold star on the doors), and while the suspect or the place named is in the county the sheriff's own dispatcher, in a voice of his own, calls the chase; only he names the county's places.

### The places

`buildPlaces` (`src/world/country/places.ts`) is a content pass after the landscape and the farms and fills three plots: Dry Creek, the Moonbeam Drive-In and Gravel Gulch.
It draws nothing from the city's generator (the stores' tints come from its own), and it only appends.

**Dry Creek** stands round its crossroads, the county's only traffic light, with the main street on the Collines Highway.
- Its stores are buildings of district `'country'` (DRY CREEK FEED & SEED, BANG BANG GUNS & BAIT, MOO-MOO'S DINER, GAS & GRITS, the SHERIFF'S OFFICE and three more), not blocks: the walk graph builds its block loops first, so appended blocks would shift its walking edges.
  A store is a false front (tier 0, the tall board on its street side) and a body under a gable (tier 1).
- Their colliders come after every older one (`country.firstBuilding`, as `firstProp` for the props), so every older collider keeps its id.
  The city's building renderer skips them; `render/country/town.ts` draws them with the city's own facade materials, so their windows light at night as the city's do.
  Their shop fronts repeat bays of a band of four (the door's, always the middle bay, and three display windows) rather than stretching one picture across the front, and nothing of them stands on the boardwalks between the front's step and the porch posts, where people walk.
- The grain elevator (40 m), the water tower (DRY CREEK. YOU'RE ALMOST SOMEWHERE.), the World's Second-Largest Corn Cob and Gas & Grits' canopy are the places' solids, added after the county's props.
- People spawn on the boardwalks in front of the stores (footpaths with `spawn`), which join the verges at the crossroads' corners.
  A county footpath that crosses a road is a crosswalk on the light of the junction nearest it, which gives the town the crossings over its south and east arms that the verges lack.
- A bust off the city's land walks out of the nearest police station (`bustStation`): the Sheriff's Office in the county, SAPD Central anywhere on the city's land, as before.
- Gas & Grits' four pumps are breakable props: one knocked down, by a car or a blast, goes up a moment later and knocks down the pumps within 13 m, so the forecourt goes up one pump after another (`sim/dryCreek.ts`).
  Each goes once, which caps the chain; the blast is the doing of the nearest player within 40 m.

**The Moonbeam Drive-In** stands on the county's east shore, its 30 by 14 m screen facing inland with the city across the sound behind it.
- The bill runs on the game's hours alone (`sim/driveIn.ts`): a pre-show card from 19:00, THE CORN THAT ATE SAINT-AZUR at 19:30, the dancing hot dog's intermission at 21:00, ATTACK OF THE 50-FOOT SCARECROW at 21:15 and the first film again at 23:00, dark from 00:30.
  A multiplayer client works out the same reel from its mirrored clock, with nothing in the snapshot.
- The screen's canvas is redrawn only when the scene changes, the films' lines burned in under the picture.
- Its forty bays stand in arcs nose to the screen, after every older bay; they fill, nearly all of them, only while the lot is open (19:00 to 01:00), under the parked cars' usual out-of-view rule.
- A player's horn in the lot while a film runs sets the cars round him flashing their lights and a moviegoer shushing him (`driveInShush`, at most once every 4 s).
- The screen's frame is solid, so you can hide behind it; the booth, the concession stand and the marquee's posts are solids too, and the speaker posts break.
  The scaffold's struts behind the screen are drawn only, as the porches are.

**Gravel Gulch** is a dirt loop of about 1.1 km south of the highway, with a hairpin loop up its middle, six whoops and two tabletops.
- The whoops and the tabletops are ramp pairs (a ramp up to a crest, one up to it from beyond) that are not stunt ramps (`Ramp.stunt` false): a jump off one is no stunt, and the stunt jumps' total is still the six.
  A tabletop's top is a deck (`Deck.dirt`, drawn by the track, no pier under it), and its face rises 0.7 m over it, so a rider at speed leaves the ground at the lip.
- The ribbon, the berms round the turns and the flags are drawn only.
- The scramble (`sim/activities/scramble.ts`) is two laps against the clock, nine gates a lap, in anything with wheels; its medals come from a scripted ride on a Viper 600.
  A gate stands at each turn's apex, its centre pushed out from the line so its 8 m reach comes in to the track's inside edge and runs out over the berm, and the ninth on the start line.
  Straight lines from gate to gate save about 20 m a lap on the track's own racing line, cutting a turn's inside by 7 m at most; gates spread evenly round the lap had let a rider save about 95 m across the infield.

**The Les Collines Loop** is the fourth street run, about 3 km: west down Maple Ave, over the Maple Causeway, through Dry Creek and round the Collines Highway, home over the Southgate Bridge and north up Bellevue Ave.
- A course's corners may name a county junction or a gated bend; the legs to and from one take the shortest way on, never back the way it came.
- Its gates stand at junctions and at the apex of each of the Collines Highway's two curves out west, at no other bend, and its distance runs along the road.
  Without the curves' gates the 1.1 km round the west loop from the Hollister T to the Creek T had none, and a U-turn back through Dry Creek and down Creek Road (0.8 km) or a line across the fields (0.6 km) cut it; through both, a line across the fields saves about 45 m on the road's own racing line.
  The Coyote T stands on the highway's west leg, which the loop runs along, so it is a gate of the loop too: 18 checkpoints now, 17 before, the distance (3046 m), the medals and the lap times as they were.
- The green wave walks the course's gates, so it holds the gateways and Dry Creek for the racer; on the city's courses those are the same junctions as before.
- `buildStreetRunCourses` keeps the city's three byte for byte, and the loop comes after them, so multiplayer offers it head-to-head as it does the others.

### Roadside oddities

`buildOddities` (`src/world/country/oddities.ts`) is the last content pass, after the places, the lakeland and the valley's farms: small useless things beside the county's roads, none of them in a plot.
It draws from no generator and only appends: its solids go in `country.oddities.solids`, which `StaticWorld` adds after the places', so every older collider keeps its id, and its nine mailboxes and signs are the last props (`oddities.firstProp`; the valley's farms' props end where they begin).

- **Telephone poles** stand 40 m apart along the right-hand side of every county road, 4 m outside its edge, 8.6 m tall with a crossarm of four insulators.
  A pole is left out within 16 m of a junction's box, 10 m of a farm's drive, sign or mailbox, 14 m of the drive-in's and Gravel Gulch's drives and of the fire road's turn-off (each pass lists its own in `country.approaches`, as a rect and how far to keep from it, so a farm or a place added later adds its drive there and no pole stands in its mouth), in Dry Creek, in a stunt ramp's 300 m run-out lane (`fix_progress_world` keeps every solid off those), and 3 m from any other oddity; a wire spans a gap of two poles (82 m) at most, and none is strung across a longer one.
  Four wires hang between each pair as catenaries (`sagAt`): 0.6 m at mid-span for 40 m, 2.8 m for 82, so the lowest is 5 m over the road.
- A pole's collider is a rock's: solid, and see-through to sight, shots and the camera, as a street lamp's is (it is not a lamp's, which the camera's occluders know for a prop).
  As a pillar it hid cars from the traffic's streaming (which places them out of the player's sight) and slowed the Creek T's soak test by about 9 s on average, and the camera snapped in at every pole.
- **The cow** (BERTHA, on a flatbed, the farm cow of `farmModels.ts` 3.2 times as big), **the stand**, **the diner's sign** (a saucer crashed beside its board, its beacon blinking red and green after dark), **Bigfoot and his plaque** (on a gravel pull-off against the highway's west leg), **the pickup** (flat tyres, hood up, weeds), **the bus** (a henhouse), **the hives** and **the payphone** are drawn in two meshes (the cow wears her hide's texture) and their boards in the places' atlas.
  Each has solids sized to its model, boxes along the axes (so the pickup, parked askew, is solid in the box round it) and cylinders for the posts, the saucer and the statue.
- **Mailboxes and signs** are props of kind `roadside` (their shape in `color`: six mailboxes, the fish among them, and the three hand-painted signs): knocked over by a car like a street lamp.
  Each has a circle for a collider as wide as the make (`ROADSIDE`'s `w`: half a metre for a mailbox, a board's width for a sign), so a car clipping one end of a sign meets its post.
  Every make is one instanced batch, each vertex tagged with its shape and each instance naming its own, so it is one draw and, in `m3_props`' budget, one mesh.
- **The payphone** (`sim/payphone.ts`) rings (`payphoneRing`, every 3 s for 30 s) when a player passes within 25 m of it, with a marker at its foot while it does; E there on foot answers, and a stranger says one of six lines, in an order the city's seed fixes and that goes through all six before it repeats; the number of calls answered is saved (the `payphone` key of a save's `ext`), so a new session goes on down the order.
  It rings again 240 s after an answer or a ring nobody answered.
  It is single player only: a room's phone would ring for everyone and answer to the quickest.
- **The crop circle** is mown into Halfmoon Acres' wheat (a disc, three rings and six small discs, 50 m to its outer ring): the wheat's tufts leave the flat parts out (`cropPlants`), a decal of laid straw lies over the field's slab, and the map draws the pattern.
  From Lookout Point it is 450 m off and a ground this flat is seen at 3 degrees, so it shows as a pale lens with rings in it, not as a circle.
- The places' atlas had 4,696 px of boards on a 4,096 px canvas, so its last bands (the track's) drew as streaks of the edge's colour; it is as tall as its boards need now (`Atlas.growing`: a multiple of 512 px, 6,144 with the oddities' 1,306, a step taller when a board is added; a band's v is measured against 16,384 px and the texture's own `repeat` and `offset` map it back onto the canvas), and `Atlas.band` fails the build rather than let a band run off any atlas again.
  A device whose largest texture is shorter has three scale the canvas down: the boards blur, none streaks.

### The valley's farms

`buildValley` (`src/world/country/valley.ts`) is a content pass after the places and the lakeland, and before the oddities, and fills the valley's south half: Sunset Vineyard, the Lazy Q Ranch and the farmed land between them.
It only appends, from its own generator, so every older prop, building, garage and collider keeps its index (the first 4605 colliders still hash as they did, and Dry Creek's props are still the tail of the places').
It stays south of z 100, 16 m past the Pass Road's edge, and out of the pass's plot, so the pass, the lake, Pinewood and the valley's north half are another pass's; every solid keeps 8 m off every road edge and each building 12, and no drive has a lane: a drive is dirt drawn from a road's edge, as the county's.
The valley's farms have a record of their own, `Country.valley`, kept apart from `Country.farms` so the county's four farms and their tests stay as they were: its fields (the hay fields and the pumpkin patch's furrows, which `FieldsView` draws with the county's), hedgerows (the farms' own `hedge` colliders and sight rule), solids and cover.

- **Sunset Vineyard** stands on the Vineyard Rise (7 m, a bell 105 by 95 m with a flat crown 30 m across).
  Twenty rows run round it on its contours, ellipses of the rise's own shape from 31% to 94% of its semi-axes, 3 m apart, each a string of 3 m runs of trellis laid chord to chord (2401 in all, `VineSegment`): a row is level along its length (the test holds every run's two ends to 2 cm) and climbs from row to row, which is what following the slope means on a bell.
  The rows break for the winery's yard and for the drive, a 148 m gravel strip up the east flank from the loop's edge, climbing 7 m.
  On the crown a stone winery (16 by 10 m, a hall of coursed limestone under a terracotta tile roof, arched windows lit after dark, a pair of arched doors, a chimney) faces the loop across a tasting porch (7 by 16 m, a tile lean-to on posts, barrels for tables), with a barrel stack of nine against its north wall and a wooden sign at the drive's mouth that says SUNSET VINEYARD, TASTINGS 11 TO SUNSET and PLEASE SPIT RESPONSIBLY.
  The winery is a building like the stores at Dry Creek (`district: 'country'`, so the city's renderer leaves it to the county's, which draws it from the stone texture and the valley's atlas), standing from the ground to its eaves on the crown (7 m up), and a barrel stack is a solid.
  Two parking bays are appended in front of it.
  A hedgerow runs along the loop's west verge, open at the drive.
- **The Lazy Q Ranch** stands east of the loop's south bend on flat ground: a gate over its dirt drive (two timber posts under a lintel and a board, LAZY and a Q lying on its side, which is the brand), a ranch house and a red gambrel barn (a garage, as the county's: its door opens on the yard, and its inside is cover) round a gravel yard with a windpump, six round bales (solids) beside the barn, and, south of it, two paddocks and a corral with a shelter at the paddocks' south fence, and the sheep's pasture along the loop.
  The pasture's fence stands 8 m off the loop's edge, which puts a car in the near lane 10 m from the sheep nearest the road, so a car passing scatters them.
  The ranch house takes the city's house facade (and so its windows, lit at night).
- **The farmed land** between them: two hay fields (wheat, with round bales left in them), a pumpkin patch (forty pumpkins, breakable props like Hollister Farm's, and a scarecrow), two hedgerows along the loop, and, over the open land, 76 oaks (the county's trees at their greatest scale, in groves round the knoll and the ranch, a windbreak along the loop's west verge and single trees in the meadows) and 130 bushes, none within 2.5 m of a vine or on a yard, field, pasture or paddock, and none on the ruin.
  The ruin is a stone barn on the Willow Knoll's crown: stumps of its walls in broken columns, a gable end still standing 6.4 m, two rafters leaning from it, a fallen beam and rubble; its walls are solids.
- **Fences** are the county's post-and-rail runs (194 of them, `fence` props, breakable like a bench): the pasture's, the paddocks' and the corral's, each fenced round by whole 4 m runs with a gate of two runs left open.
- **The animals** are presentation only: no collider, no sim state, nothing saved or sent.
  A horse (`stepHorse`) idles, grazes with its head down for 9 to 22 s, flicks its tail every 3 to 9 s and now and then walks to another spot of its paddock's roam, inside its fence and clear of the shelter.
  A flock (`Flock`) of eighteen sheep grazes round a gathering point on the pasture's road side that moves to fresh grass every 45 to 90 s; a person within 15 m of a sheep, or a car within 15 m plus 0.4 of its speed in m/s (20.6 m at 14 m/s), sends it running away from him at 6 m/s for at least 2.2 s, and then the flock walks back to its gathering point and settles to graze, each at its own place round it.
  The sheep keep inside the fence, and parked cars frighten none.
  Both read only the sim's cars and players, and are updated within 420 m of the ranch.
- **The vines' wind** is the foliage's own (`uWindTime`, `uWindAmp`, `uWindDir`), applied at full weight and scaled by the height up the vine, since the foliage's sway starts a metre up from each instance's foot and a 2 m vine would not move; the vines' material joins the fields' crops, so the headlights light the rows by the crops' rule at night.
  The string lights are emissive bulbs on the signs' glow band (lit by `CityView.update` with the city's signs), and a glow round each (additive points, off by day) that fades in with the night.
- **Trees** of the valley's farms (the props from `ValleyFarms.firstProp`) are one batch each, as the orchard's: the trunks, the leaves and the bushes are three meshes for the whole valley rather than three a cell, and the prop-mesh cap counts them as 3 meshes for the valley (the pumpkin patch's cell takes a fourth); the range is `[firstProp, endProp)`, so the lakeland's oaks, appended before them, stay in the cells' batches.

## The Crown Range and Cedar Harbour

Follow Pacific Way west from the vineyard. At the summit a gravel turnout leads to Opal Lookout. From here you can see the blue-green lake and the prairie on the way back to Saint-Azur. The road descends to the Narrows suspension bridge at the edge of Cedar Harbour. North of the bridge the ridge reaches all the way to Raven Head. Boats pass beneath that ridge through Cathedral Reach.

- The road follows six circular bends over 1,195 metres. `crownRoute.ts` measures distance east from the bridge. Its surveyed line supplies the lanes, paint, signs, terrain cuts and map. The 12.7% ramps roll over a 650 metre vertical radius, so the tyres stay in contact at the summit.
- `crown.ts` samples the rock, lake and pass on a two metre grid. The simulation and the near mesh use the same diagonals. Distant tiles keep the detailed road and tile edges so their coarser interiors can change independently. The western sea reads the lake bed from the existing wave shelter texture.
- `cavern.ts` separates the bank, roof and crest. A boat below the roof and a walker above it can share map coordinates. The camera, rain cover, ambience and district name respect their heights.
- The Highline Trail joins the east side of Raven Head to Pacific Way near the 287.5 metre mark. Its graded track follows the upper surface across Cathedral Reach. The same 623 metre survey drives the park guide, trail paint, countdown line, gate positions and GPS. Directions use the track when you start or finish there. Other trips continue along roads.
- To fit the range, the west coast and Mount Kestrel moved 768 metres west. The single-player chart moves existing visits on that side and leaves the new interior for you to explore. The large map and radar conceal unseen landmarks, terrain and road detail. Toggle the mist with V on the large map.

### Downtown Cedar Harbour

The peninsula has ten enclosed blocks and two curved approaches around the point. Inlet Street leads to Pender Gate. Pacific Way bends towards Marine Parade and the public pier. Seawall Drive, Orca Street and Fir Street meet the next district at z = 256.

- `world/country/downtown.ts` supplies the centre lines, crossing approaches, walking routes and survey of the north shore. `blockFaces.ts` follows the kerbs around the closed blocks. The open edges meet the same cuts as the bridge pavement. The shore polygon also defines the chart and the orientation board at the pier.
- In the northeast, Cathedral Reach extends below the quay. Ground sampling first checks the land inside the seawall so a pavement above the submerged grid stays dry. Boats still use the channel between the east headland and the bridge tower.
- In `harbour.ts`, lots on a curve carry a local frame. Use it for solids, window faces, rain cover, lighting, and roof plans. The West End Hotel door follows its own lot. The arcade, shop windows and market counters on Pender use the same coordinates as the vendors and their customers.
- Harbour Lights leaves Fir Street heading east through Pender Gate. Its 38 checkpoints cover 3.57 km through the West End, Glass Inlet and Southbank. The opening gates trace the hairpin beside the wharf. Multiplayer starts two cars abreast on the eastbound side of Pender Street, clear of the oncoming lane.
- The Paddlers Club ground floor is open on the south side of the street, under the Sea Breeze sign. Its walls, entrance and furniture use the shop frame in `world/country/pender.ts`. The fittings in `render/country/paddlers.ts` occupy one mesh, with the lantern light baked into its vertex colours. Retuning moves four vertices on the face of the stereo. The receiver belongs to the local player.
- `sunset.ts` gives walkers and cyclists parallel routes through the West End. The cycle lane meets the inlet at the timber quay. The tiled circle beside the water belongs to Sounding. Across the peninsula, the circular upper deck of Strait Park rests on a smaller ground floor so you can walk up to the gates.

### Glass Inlet and Kiln Point

Gull Bridge takes Seawall Drive to Kiln Point Market. Across the inlet, Orca Bridge connects Orca Street to Keel Street. Fir Street follows the head of the creek and Expo Boulevard curves around Tideglass to the Soundline landing. The cycle path runs from Sunset around both banks of the inlet to the Southbank seawall. It passes underneath both ends of each bridge and breaks at the Glass Gap ramp and landing. The five market counters face north along the lane west of Foundry Way. Their traders share Cedar Public Market’s opening hours and rotate days off.

- `world/country/inletRoads.ts` owns the nine streets and the junctions where they meet. The lanes start at the downtown signals on z = 216. The kerbs and footpaths join the downtown survey at z = 256 and the east arm of Expo at x = −3268. Kiln Lane, Keel Street and Cambie Avenue continue into Southbank. Its lane graph starts at the three southern junctions, while the two paving meshes meet at `YARD_LINE` on z = 550.
- `inlet.ts` traces both banks as one land polygon and omits the shared edge from the waterline. `blockFaces` follows the road tangents through each junction. `inletKerbs` closes the open faces around the abutments, leaving room for level paving underneath. The same outlines drive the collision surface, the triangles in `render/country/inlet.ts` and the printed blocks.
- Both 140 m decks rise from z = 256 to a 5.94 m crest and return to street level at z = 396. `creekHeight` sets the road at two-metre intervals, the two raised shoulders, the parapets and the lamp slopes. Pass the traveller’s current height to `groundHeight` when crossing below a span. The default selects the upper road. `glassInletMap.ts` draws the shadows before the roads and the parapets afterwards.
- `tests/unit/inlet.test.ts` checks the surveyed lanes and walk graph, raycasts the paving, drives buses, sports cars and civilian traffic across both bridges, and sends a speedboat and a bike underneath. It also checks alignment at both cycle path joins, vehicle entry and exit on both levels, the Glass Gap landing, parking on return visits and service at all five market stalls. Run it with `tests/unit/yard_streets.test.ts` and `tests/unit/coastal_ferry.test.ts` in Vitest’s `lake` project to verify the connections at both ends.

### Southbank and Breaker Point

South of Rivet Yard, Cordage Avenue links the beach streets to the shops around the public market. At Cambie Avenue the street grid turns southeast. Kingsway cuts across Main Street and ends at the East Wharf sign on Basin Drive. The 2.65 km seawall follows the working piers, turns inland below Douglas Avenue and returns past Alder Beach to the ferry landing.

- `world/country/westCity.ts` builds 21 streets and 42 junctions from the survey. At a junction each road meets the crossing squarely. On the long diagonals, two arcs join those approaches to a straight middle section. `blockFaces` traces the kerbs for the pavement mesh, tyre contact and chart.
- `southParcels.ts` gives each row of buildings a local frame. The two angled rows use that frame for storefronts, service lanes, collision, rain cover and roof plans. Shops and mailboxes refer to named frontages so adding a block elsewhere leaves delivery addresses intact.
- `westCoast.ts` cuts the 75 m saltwater pool out of both ground layers. It uses the same sea level, swimming and climb-out rules as the quay. `southPlaces.ts` connects the baths, Cooper walk, cannery mural and pier to real pavement vertices. `sim/southbankLife.ts` returns swimmers and dockhands to the public walks at closing time.
- Route 99 runs clockwise and counterclockwise over Gull and Orca bridges. Each circuit covers about 2.45 km and calls at Cedar Pier, Inlet, Keel, Public Market, Rivet Yard and Seawall. `world/cedarLoop.ts` follows the lane graph and locates each boarding queue at an existing lamp. `sim/cedarLoop.ts` brings the buses in with single-player traffic. Players can board at the front door with E, switch views with V and request a stop with F. A second F while held up in traffic lets the passenger off early at a clear kerb. F from the street still takes the wheel.

## Rejected, and why

- **Diagonal or curved roads in the grid.** The grid's lane graph knows four directions, and its lanes, turns, signals, crosswalks, furniture and renderers are built on that.
  A diagonal avenue would mean a new road model.
  Les Collines County's curves are chains of straight lanes through bend nodes instead, outside the grid, so the grid keeps its four directions.
- **Very different block sizes.** Moving road lines shifts every block, which moves places that are offsets from others and the coordinates written into tests, for less variety than the superblocks and the water give.
  Only the canal's two neighbouring columns change width.

## Keeping the rest steady

- The coast (promenade furniture, beach palms, the pier and the Marina) draws from its own generator, seeded with the state the shared generator had when the coast began before, so the beach is exactly as it was.
- Tests that named lanes by their index in `roads.lanes` now name them by their place in the square city (`legacyLane` in `tests/unit/helpers.ts`), because closing segments renumbers lanes.
- Tests that picked the longest lane or a lane by its index modulo the count pick from the grid's own (`roads.gridLanes`), and the police tests' flee bot keeps to the city, so Les Collines County's long straights and gateways leave their scenarios where they were.
- New bays are drowned bodies (see Bays above), so adding one moves only what stood in it and the scenarios that used it.

## The shore

The open coast's sea walls and the headland's edges are fronted by a rocky foreshore drawn in `src/render/city/coast.ts`: boulders heaped at the walls' foot, in a band whose width wanders along the shore (2 to 11 m, 4 to 16 m round Azur Point), so the coast reads as a ragged line of rock and water from the street and from the air.
Port Basin and Cartier Canal keep their plain quays, as built water should.
The rocks are drawn only; the land and the water stay the rectangles above.
The cove, the basin and the canal count as shore for the surf in the ambience (`shoreInfo`), as the outer sea walls do.

More sea cells (a west inlet, a south bay, an extended cove) were tried and set aside for now: each one re-rolls every block generated after it, which moved 20 to 48 of the unit tests' scenarios and recorded hashes at once.

## Cars parked along the kerbs

On the Lakefront (the plan's `kerbside`) and on the streets of Cedar Harbour, Kiln Point and Southbank (`parksAtKerb` in `world/country/harbour.ts`) a strip of 2.2 m along each kerb (`KERB_LANE_W`) belongs to parked cars.
The roads and pavements keep their widths, and the lanes share what the strips leave: two of 2.8 m on a 10 m street, four of 2.9 m on a 16 m avenue, where the grid and the Bend have lanes of 4 m.
Ask a lane for its own `width` and `laneOffset` instead of reckoning with `LANE_W`.
The bridges, the causeways and the country roads keep lanes of 4 m and take no cars.

`src/world/kerbParking.ts` sets the places out once for each world: 6.2 m each, in runs along the lane by the kerb, each car on its own side of the road and facing the way that side drives.
- They keep clear of junctions (9 m short of one, 8 m past it), crosswalks, hydrants, garages and the mouths of lots, doors somebody has business at, petrol stations, stunt ramps, the starts of street runs and the bridges over the water.
- Nor do they stand across the mouth of an alley, by the stands people eat at, or where the stories put a car or somebody who waits (`missionSpots`, `chapter2Spots`, `harbourSpots`).
- No bus stops within 45 m of the safehouse, so that cars stand along the street the game starts in.
- At a bus stop they leave 21 m before the sign and 12 m past it, and by a stop only the streetcar calls at, a way to the pavement.
- On Route 99's round (`world/cedarLoop.ts`) they stand farther back from corners and bends, which an 11.5 m bus cuts.
- How many are taken goes by the quarter (`TAKEN`), and swings from one stretch of five places to the next, so that rows have gaps.
  A hash of the place picks its car, colour and crookedness: nothing here draws from the sim's random stream.
- Downtown, Midtown, the beachfront and the west coast's quarters have their places marked out on the road; along the houses there are none.

`TrafficSystem.streamKerbs` keeps those within 110 m of a player in the sim, where they are parked cars like those in the lots; `render/kerbCars.ts` draws the others itself, as instances of each kind's far version, out to the distance the graphics tier sets (`QUALITY.kerbCars`).
A place whose car was taken stays empty until the players are 260 m away.
A vehicle put where one is parked (a roadblock's cruiser) has the place, and one shoved into the road by a chase is towed once nobody sees it.
`TrafficSystem.clearWay` keeps the kerbs of a route free while a mission drives it: the Big Score's getaway does.
One nobody has touched rests (`Vehicle.rests`): the physics leave it out until something meets it.
It is held more lightly than a car in a lot (`KERB_HOLD`), so that a car pressed against it pushes it along.

Drivers go by a car at its place without slowing where their lane clears it (`DriverAI.passesKerb`), buses draw in behind the row and stand straight at their stops, and a pursuer held up by one pushes it aside.
`tests/unit/kerb_parking.test.ts` checks the places, the streaming and a minute and a half of traffic in four quarters.

## The streetcar

Only the Lakefront has one: `streetcarLine` (`src/world/streetcar.ts`) finds no line on the grid or the Bend, and nothing below is built there.

- **The vehicle** is three vehicles, `streetcar`, `streetcarmid` and `streetcarrear` (22.4 m), each with its own body, so walls, bullets, people and cars meet every part of it where it is drawn. `StreetcarSystem` (`src/sim/streetcars.ts`) puts them on the rails by the metres along the track, two trains each way.
- **On the rails nothing pushes it.** A car that drives into it stops as at a wall of 38 tonnes. It never swerves: it slows for bends, red lights and whatever stands within its way, rings, and waits.
- **What blocks it** goes as the buses' way is cleared: a wreck, or a car nobody drives, is taken away after 40 s when nobody looks or it is far off; the player's own car stays as long as he is near it.
- **Stops.** Its stops are the buses' on its streets and one of its own (`streetcarOnly`), which no bus calls at. It stands in the inner lane with its doors to the kerb, and cars and buses in the lane between wait behind its open doors; a police car after the player does not. If a bus is already at the kerb, it keeps its doors shut until that has gone, at most 10 s.
- **The player** gets in at the doors of the middle and rear sections and rides, and gets out where it next stands, at a stop or a red light.
  He sees the street from his seat by the kerb's window (`seatView` in `src/render/camera.ts`), looks round as he likes, and the camera key takes him out over the car and back.
  At the front door he takes it: it leaves the rails and drives like a heavy bus, the other two sections in tow. Left alone, or burnt out, it is taken away and another comes.
- **On a client** the sections come from the server like any vehicle; whoever drives one sees the rear sections hung on his predicted front one by the same rule (`trailing`).

## AzurLink

A three-car monorail runs along Cartier Canal on a beam 9.6 m up, from Northshore station on the north promenade to Seaview on the south (`src/world/monorail.ts`).

- The beam follows the canal's middle line and passes over every street bridge.
  Its pylons stand in the open water between the bridges, 3 m clear of every deck and at most 40 m apart.
- Each station's platform runs beside the stopped train, over the ring road's bridge and out over the promenade, and rests on the heads of the pylons at either end.
  A walkway leads from it to a stair tower on the promenade's bank, with its door, its sign and the foot of the stairs on the side away from the canal.
  The towers stand clear of the footbridges, the pedestrians' paths and every prop; the platforms stop short of the footbridges and of the south stunt ramp's run-out lane.
- `buildMonorail` runs after the ground floors are assigned and draws nothing from the shared generator, so every block, prop, pickup and mission spot stays where it was.
- The train runs to a timetable of sim time alone (`trainAt`): 15 m/s, easing in and out over 30 m, 20 s at each station.
  A multiplayer client works out where it is from the server's clock, with nothing in the snapshot.
- The stations are solid.
  The pylons stop boats and swimmers but not sight, so shots, the camera and the police see past them, and traffic still streams in where the camera cannot see, as before the line was built.
  The beam has no collider at all.
- The ride is a side activity (`src/sim/activities/monorail.ts`): E at the foot of a station's stairs, $5 as the train leaves.

## Shops to walk into

`PLACE_SPECS` (`src/world/shops.ts`) names twelve shop fronts of the city that have a room behind them: four delis (one across from where a new game starts), two liquor stores, two diners, a bar, a clothes shop and the two city gun shops.
A place is a front that already exists in the storefront plan (a building, a side and the front's index along it); its plan (`src/world/shopRooms.json`) gives the room's size, its door, its fittings, where the clerk stands and where the goods are, in metres across the front from the left as seen from the street and inward.
The front's own width stretches the plan across, so one plan serves every front of its kind.

- The building's collider is cut round the room: walls, a ceiling at 3.2 m, the front with a gap at the door, then the fittings, all after the building's own colliders so that every older collider keeps its id.
- `StaticWorld.isFree` counts a room as taken for anyone not already in one, so nothing of the street's is put there.
- Only the city of the shipped seed (`CITY_SEED`) has them; a world of another seed has none.
- A gun shop's front is a stretch of its building's wall (`run`) round the door its point of interest marks. Bang Bang Guns & Bait in Dry Creek is still a marker on its boardwalk.

## The safehouse's flat

`world.places.home` is a room of the same make behind the safehouse's door (plan `flat` in `src/world/shopRooms.json`), 6.3 by 7.6 m.
Its door goes where the safehouse's point of interest stands along the wall, held clear of the building's corners, so it follows the layout on every plan.

- It is not in `places.list` (nobody serves in it, nothing in it is robbed, and no tip leads to it) but in `places.rooms`, with the bank.
- `src/sim/home.ts` runs the bed, the wardrobe, the radio and the note, and says which of the story's eight keepsakes are there. It saves nothing of its own: they follow from the missions done.
- The hours slept earn no takings from the player's properties, like those skipped in hospital.

## The bank

First Azur Bank (building 238 of the shipped seed) has one room of its own, `world.places.bank`, with a plan like the shops' in `src/world/shopRooms.json` (`bank`).
It is 27.3 by 23.2 m and 6 m high, its floor 0.36 m over the pavement: the hall, the manager's office, the tellers behind their counter, and behind a gate the vault and a corridor to the back door.

- The back door opens on a loading bay cut into the building's alley wall (11.5 m long, 2.4 m deep), where a car or a van stands clear of the alley.
- Its colliders (70) come after the shops', and `world.bankLocks` names those that open: the gate, the vault's door, that door's open leaf and the back door.
- `src/sim/bank.ts` runs it. `takeBank` hands it to a mission with its people, its vault and its alarm, and it is given back when the mission ends.
- While it is robbed, officers on foot go round the block to its front (`roundBlock`) and not through the alley.

## No palms on the Lakefront

The plan's `north` turns every palm of the generated city into another tree once everything stands: a broad-leaved one along the streets, the boardwalk and at the cemetery's gate, a pine on the sand and out on the Isle.
The places are drawn as before, so nothing else in the city moves; the grid and the Bend keep their palms.

## The Lakefront's landmarks

Six buildings of their own stand on the Lakefront (`?plan=lake` in a dev build): the Halcyon Tower (330 m, twice as high as the next), the City Hall with its square, pool and arches, the Halcyon Dome over the bowl, with a forecourt towards the water, the flatiron at Heron Corner, the Market Hall and Wrenfield Castle on Hillcrest Green.
The plan names the block and the street each fronts (`StreetPlan.sights`); `src/world/sights.ts` has the ground each needs, its solids and its square's trees, lamps and raised beds.
`buildRows` places them before the houses; the City Hall and the Market Hall have their blocks to themselves.
The dome stands in the bowl's own box and has its own solids instead of the bowl's.
The flatiron takes the sharpest corner of its block, and its ground reaches 20 m past the painted wall, so that one sees it from both streets.
The castle stands where the park's fountain is on the other plans, at the height of the hill; the path up from the south runs through its gate.
One can walk up the City Hall's stair onto the podium between its towers (`sightFloor`); the others are solid.
None of them is a zone or a place with a name that is spoken; the map alone names them.
`tests/unit/sights.test.ts` holds all this.

## Known limits

- Bridges are decks, like the pier: boats cannot pass under them, so the canal is for looking at from a boat rather than for sailing through, and a swimmer passing under a bridge climbs out onto it.
- The gang turf overlay on the map still covers Port Basin.
- The foreshore's boulders are decoration: a swimmer or a boat passes through them, and through the wreck on Smuggler's Isle.
- The farm stand is decoration too: people and cars pass through it.
- The police helicopter does not steer round the turbines and flies through their blades.
- Nor does it steer round the Halcyon Tower: when its way leads over it, it stops and climbs over the mast, as over any skyscraper, which takes it far up from the chase.
- AzurLink's beam is drawn only, and its pylons stop only boats and swimmers.
- The Maple Causeway and the Southgate Bridge close the middle of Collines Sound, and Loon Harbour with it, to boats: decks and headlands stop them.
- Pedestrians can spawn on the promenade's two crossings at the links' mouths, which keep their places among the walking edges.
- A pursuit into Les Collines County thins out: with no buildings to hide them, units are placed only out of sight, and on the long straights a fast car outruns them; its tuning is the county traffic round's.
- Les Collines Valley has one way in and out, Coyote Pass: a pursuit that goes in meets its units coming through the pass, so a chase there is easy to pin.
  In Last Call the police start in the valley on the Pass Road heading in and nowhere else (`PoliceSystem.passOnly`), so the finale's chase always comes from behind; in free roam they start on any valley road.
  From a lane inside the valley `findRoute`, called with the first step back forbidden, finds no route out (a node-to-node search cannot come back through Valley Cross): the GPS then allows the turn back, and the cab starts from a lane with a drive to its fare instead.
- The Pass Road, the loop, the lake's shore and Pinewood have no pedestrians, since the verges are no spawn ground and nobody spawns in a wood.
- The lookout tower cannot be climbed, only looked at (the plaque says it is staff only): the view of the lake is from the telescope at the pad's west edge, down the fire break, not from the cab.
- The waterfowl, the reeds, the cabins' porches, the tents' guy lines, the track and the lanes are drawn only, as the county's reflector posts are: a dinghy sails through the reeds and the birds, a person walks over the dirt, and the pull-out has no parking bays.
- The county's reflector posts are drawn only: a car passes through them.
- The county's barns get no garage darkening under their roofs (the shader takes the city's five garages); the roof's shadow darkens their floors.
- The ranch's horses and sheep are for looking at: they have no colliders, so a car passes through one that has strayed to a fence (they are fenced in), a bullet does too, and nothing records a sheep run down.
  Sheep are frightened by the sim's cars and players only, not by a pedestrian or an animal, and a flock far from the camera (420 m) is frozen, so it picks up where it was.
- The vineyard's rows are drawn only (no collider): a car or a person walks through the vines, which sway on the wind but not aside for them, and the vines are not cover.
- The winery's porch, the ranch house's and the county farmhouses' are decoration (a person or a car goes through their posts, decks and steps); the winery, the ranch house, the barn, the windpump, the barrels, the bales, the paddocks' shelters' walls, the ruin's walls and the fences are solid.
- The Moonbeam Drive-In's bays fill only out of view, so a lot you are watching at 19:00 fills late.
- Gravel Gulch's berms and flags are drawn only: a rider passes through them, and a tabletop's sides drop sheer.
- The drive-in's films have no sound: their lines are on the screen only.
