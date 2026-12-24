# The Lakefront: the Bend moved towards a city on a lake

A variant of the Bend's plan, `lakePlan()` in `src/world/lakePlan.ts`, name `lakefront`.
Not a copy of Toronto: a few places one recognises, condensed and re-ordered, on our own map and under invented names.
Junctions, arms, cells, gateways and street names are the Bend's; only geometry differs, and one closed street is open again (`v6,7`).
The Bend itself is unchanged: its plan and the city built from it have the same hash as before.

## Places

Lots are the largest box within the pavements, in the block's frame: width along the plan's x by depth along its z, `rot` as `Frame.rot`.
Positions are in the world, x east, z south.
The lots are measured on the plan as drawn; if a street moves, this table moves with it.
Heights are proposals: the city's tallest building is 156 m today.

| Place | Block or coast | Lot: centre, size, rot | Its own footprint | Stands there now | Missions and jobs |
|---|---|---|---|---|---|
| Needle tower with a round pod | (6,9)-(7,9), west end | block lot (172, 469), 154 x 74, -0.04 | 44 x 44 base west of the bowl's box, door to the west (V6); 330 m high | small houses and shops, up to 27 m | none found |
| Domed stadium | (6,9)-(7,9), the rest | the bowl's box: x 145 to 242, z 435 to 499 | 97 x 64, dome 45 m high | the Azura Bowl, 22 m, same box | none found; `layout.stadium` is read by the generator |
| City hall: square, pool, two curved towers | (5,6)-(6,6) | (73, 161), 97 x 68, -0.49 | 93 x 66, facing Azura Ave: the square with its pool the front 43 m, the building the back 50 m, towers of 95 and 72 m | Civic Plaza: fountain, two lawns, four buildings up to 103 m | one of the three pickup stops in `missions/spots.ts` is at this cell |
| Flatiron | (5,4), its south-east tip | the junction (6,5) at (97, 59); block lot (39, -47), 33 x 105, -0.03 | a wedge of about 50 degrees, 34 m along Central Ave and 34 m along Coral St, 5 floors, round nose | an office tower's corner, up to 156 m on the block | the game starts at the junction (5,5), about 95 m west of it |
| Brick market hall | (4,9) | (-52, 474), 54 x 75, 0.10 | 30 x 66, gable roof 16 m | eleven houses up to 27 m | none found |
| Old distillery, cobbled | (2,8), on the river | (-265, 337), 36 x 94, 0.13 | the whole lot: four or five brick sheds, 10 to 15 m deep, round a cobbled lane 7 m wide, one chimney of 30 m | four warehouses, 11 m | none on the block; it is Los Tiburones' turf, and Lou's Auto Repair is the next block south |
| Market street | Palmetto St from Magnolia Ave (-381, -268) to the circle (-416, -140): blocks (0,2), (1,2)-(1,3) and (0,3)-(0,4) | (0,2): (-435, -234), 45 x 44, 0; (1,2): (-360, -208), 65 x 76, -0.39; (0,3): (-456, -128), 33 x 125, -0.15 | shop fronts 5 to 7 m wide, 8 to 10 m high, awnings 2 m out | houses, stucco and brick, up to 18 m | Bang Bang Guns stands on (0,3)'s east side and stays; the car Lou wants back stands on (0,2)'s east side |
| Narrow brick houses with gables | (1,4) inside the circle and (1,5)-(1,6) | (-375, -99), 72 x 68, 0.04; (-370, 38), 57 x 126, 0.15 | rows of 6 x 14 m, three floors | houses and brick, up to 19 m | none found |
| Castle on the ridge | Hillcrest Green (5,0)-(6,1), on its hill | hilltop (118, -384); block lot 162 x 219, -0.07 | 44 x 30, towers 24 m, gate to the south | lawn on a hill 10 m high with a level top of 25 m radius along x, 34 m along z | none found |
| Ferry dock | the quay at the foot of Azura Ave, x -28 to 30, z 562 to 636 | quay 56 x 72, straight with the axes | terminal 36 x 14 at about (0, 606); the jetty south of it, x 0 to 4, z 634 to 660, is there | paving, the jetty and a speedboat | none |

`None found` means: not in `SPECIALS`, `SITES`, `ATTRACTIONS`, `missions/spots.ts` or `streetRuns.ts`. Text spoken in missions has not been searched for these places.

The castle's hill is `extras.hill`: 32% at its steepest. 12 m with a top of 28 m would have needed 45%.
The dome and the tower share one block, so the tower's base takes the houses at the west end; the bowl's box stays.

## What each feature costs

| Feature | Done in the plan's data | Still to build |
|---|---|---|
| Harbour front, slips, ferry quay | yes | paving and furniture for quays 70 m deep |
| Crescent of islands with lagoons | yes, as land: the county's shore, sand on the lake side, reeds and rock in the lagoons, 220 trees; a jetty with a boat on either side of the harbour; the world reaches 480 m further south | nothing |
| Open water to the south horizon | yes: `extras.mountainsFrom`, the mountains begin in the south-west | nothing |
| Green winding river valley | yes: 20 m of lawn on each side with paths, benches and trees, the shore rock (`plan.valley`) | the banks are level at the kerb's height; slopes would need a new ground height there |
| High bridges | one steel arch, on Central Ave (`extras.arches`), 54 m long and 14 m high | see below |
| Main street | yes: Azura Ave is one straight line from the quay to the north shore | nothing |
| Second avenue round a circle | yes: Vista Ave and Central Ave, 60 m radius | its four junctions turn the avenue by 46 to 61 degrees where the plan's rule allows 14: traffic, police and the runs through it must be tried |
| Long narrow blocks | yes, in Southgate and along the valley | the lanes behind the houses: a plan has only dead-end drives now |
| Narrow gabled houses, market street | yes: `quarters` | nothing |
| Old distillery | yes: `distillery` | nothing |
| Yards with uses | yes: `courts` | nothing |
| Flatiron corner | yes, about 50 degrees where the plan's rule asks for 60 | the building |
| Quays with a use | yes (`extras.quays`): a market of 12 stalls at (-88, 588), a small beach at (124, 595), the small boats' two jetties at (72, 600); the ferry's and the long pier stay lawn | nothing |
| Ways off the street | yes: `src/world/squares.ts` has the ways over City Hall's square, through the distillery, round the market hall and the quays, and where people stop there; `sidewalks.ts` joins them to the pavements, `sim/pavements.ts` has their numbers by hour and rain | nothing |
| Spit | yes, 450 m long, with a dirt track, trees and bushes (`extras.wild`) | nothing |

High bridges are the one thing geometry does not give.
The river is the sea's level, one metre under the streets, so a bridge over it stands a metre high.
A real ravine needs either streets that climb, which nothing in the city can do now, or water far below the sea beside it.
So the valley is green and shallow, and one arch stands above the deck, seen from far off.

## What moves

Every shop, contact and safehouse moves by 60 m at most, along with its street.
Lou's garage 51 m, Bang Bang Guns in Westside 60 m, First Azura Bank 32 m, Moreau Tower 32 m, SAPD Central 38 m, the others less.
One of the three vans stands about 160 m from where it stood, and the car Lou wants back stands in the car park on the side street behind the market, at about (-326, -218), still in Westside.
The recorded traces of the Bend do not hold for this plan.
