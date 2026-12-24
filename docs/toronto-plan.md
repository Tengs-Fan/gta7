# The Lakefront: the Bend moved towards a city on a lake

A variant of the Bend's plan, `lakePlan()` in `src/world/lakePlan.ts`, name `lakefront`.
Not a copy of Toronto: a few places one recognises, condensed and re-ordered, on our own map and under invented names.
Junctions, arms, cells, gateways and street names are the Bend's; only geometry differs, and one closed street is open again (`v6,7`).
The Bend itself is unchanged: its plan and the city built from it have the same hash as before.

## Places

Lots are the largest box within the pavements, in the block's frame: width along the plan's x by depth along its z, `rot` as `Frame.rot`.
Positions are in the world, x east, z south.
The lots are measured on the plan as drawn; if a street moves, this table moves with it.
Heights are proposals: the city's tallest building is 149 m today.

| Place | Block or coast | Lot: centre, size, rot | Its own footprint | Stands there now | Missions and jobs |
|---|---|---|---|---|---|
| Needle tower with a round pod | (6,9)-(7,9), west end | block lot (172, 469), 154 x 74, -0.04 | 40 x 40 base at about (117, 471); shaft 14 across, pod 30 across; 260 m high | small houses and shops, up to 27 m | none found |
| Domed stadium | (6,9)-(7,9), the rest | the bowl's box: x 145 to 242, z 435 to 499 | 97 x 64, dome 45 m high | the Azura Bowl, 22 m, same box | none found; `layout.stadium` is read by the generator |
| City hall: square, pool, two curved towers | (5,6)-(6,6) | (71, 157), 94 x 61, -0.49 | square 60 x 61 with a pool of 36 x 16; two curved slabs of 40 x 13, 100 and 80 m, facing each other round a low round hall | Civic Plaza: fountain, two lawns, four buildings up to 104 m | one of the three pickup stops in `missions/spots.ts` is at this cell |
| Flatiron | (5,4), its south-east tip | the junction (6,5) at (92, 56); block lot (42, -46), 39 x 104, -0.03 | a wedge of about 50 degrees, 34 m along Central Ave and 34 m along Coral St, 5 floors, round nose | an office tower's corner, up to 149 m on the block | the game starts at the junction (5,5), about 95 m west of it |
| Brick market hall | (4,9) | (-52, 474), 54 x 75, 0.10 | 30 x 66, gable roof 16 m | eleven houses up to 27 m | none found |
| Old distillery, cobbled | (2,8), on the river | (-265, 337), 36 x 94, 0.13 | the whole lot: four or five brick sheds, 10 to 15 m deep, round a cobbled lane 7 m wide, one chimney of 30 m | four warehouses, 11 m | none on the block; it is Los Tiburones' turf, and Lou's Auto Repair is the next block south |
| Market street | Palmetto St from Magnolia Ave (-381, -268) to the circle (-416, -140): blocks (0,2), (1,2)-(1,3) and (0,3)-(0,4) | (0,2): (-437, -231), 42 x 49, 0; (1,2): (-358, -208), 61 x 81, -0.31; (0,3): (-459, -118), 35 x 105, -0.09 | shop fronts 5 to 7 m wide, 8 to 10 m high, awnings 2 m out | houses, stucco and brick, up to 18 m | Bang Bang Guns stands on (0,3)'s east side and stays |
| Narrow brick houses with gables | (1,4) inside the circle and (1,5)-(1,6) | (-375, -99), 72 x 68, 0.04; (-370, 38), 57 x 126, 0.15 | rows of 6 x 14 m, three floors | houses and brick, up to 19 m | the car Lou wants back is parked in Westside, near (1,5) |
| Castle on the ridge | Hillcrest Green (5,0)-(6,1), on its hill | hilltop (118, -384); block lot 162 x 219, -0.07 | 44 x 30, towers 24 m | lawn on a hill 7 m high with a level top of 14 m radius | none found |
| Ferry dock | the quay at the foot of Azura Ave, x -34 to 22, z 566 to 636 | quay 56 x 70, straight with the axes | terminal 36 x 14 at (-6, 606); the slip east of it, x 22 to 52, is the boat's | open water: the Bend's shore ends near z 562 | none |

`None found` means: not in `SPECIALS`, `SITES`, `ATTRACTIONS`, `missions/spots.ts` or `streetRuns.ts`. Text spoken in missions has not been searched for these places.

The castle's hill has to grow: 12 m high with a level top of 28 m radius, one entry in `layout.rises`.
The dome and the tower share one block, so the tower's base takes the houses at the west end; the bowl's box stays.

## What each feature costs

| Feature | Done in the plan's data | Still to build |
|---|---|---|
| Harbour front, slips, ferry quay | yes | paving and furniture for quays 70 m deep |
| Crescent of islands with lagoons | drawn on the map only | the world's south edge (z 676) moved out by 480 m; the islands as land; lawn, trees and sand on them, for the city has sand only on Ocean Beach; a dock. The largest item together with the valley |
| Open water to the south horizon | no | the far mountains close the south today, their only gap is in the east: a second gap in `render/farRange.ts` |
| Green winding river valley | yes: 20 m of bank on each side, `plan.valley` | the banks are flat ground at the kerb's height until they are drawn as grass with trees; slopes need a new ground height there |
| High bridges | no | see below |
| Main street | yes: Azura Ave is one straight line from the quay to the north shore | nothing |
| Second avenue round a circle | yes: Vista Ave and Central Ave, 60 m radius | its four junctions turn the avenue by 46 to 61 degrees where the plan's rule allows 14: traffic, police and the runs through it must be tried |
| Long narrow blocks | yes, in Southgate and along the valley | the lanes behind the houses: a plan has only dead-end drives now |
| Flatiron corner | yes, about 50 degrees where the plan's rule asks for 60 | the building |
| Spit | yes, 450 m long | the world's south edge, as for the islands; a track along it |

High bridges are the one thing geometry does not give.
The river is the sea's level, one metre under the streets, so a bridge over it stands a metre high.
A real ravine needs either streets that climb, which nothing in the city can do now, or water far below the sea beside it.
Proposal: keep the valley green and shallow, and give Central Ave one steel arch bridge above the deck, which is seen from far off.

## What moves

Every shop, contact and safehouse moves by 60 m at most, along with its street.
Lou's garage 51 m, Bang Bang Guns in Westside 60 m, First Azura Bank 32 m, Moreau Tower 32 m, SAPD Central 38 m, the others less.
Two of the three vans stand about 200 m from where they stood.
One thing breaks: the car Lou wants back is now parked in Midtown, across Vista Ave, while Lou says Westside; (1,5) needs a bay on its own street.
The recorded traces of the Bend do not hold for this plan.
