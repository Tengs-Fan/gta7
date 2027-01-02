# GTA 7: Grand Turbo Anarchy

An original, GTA-style open-world crime sandbox that runs entirely in the browser.
Steal cars, cause chaos, outrun the cops, and work your way up from a broke ex-con to the top of **Saint-Azur**, a fictional city between a big lake and farm country, part Toronto, part Québec.

The game generates the city, buildings, most sound effects and twelve music stations at runtime. Two more stations stream original recordings when tuned.
The models and textures are free CC0 assets. The game uses prerecorded synthetic speech in English, Mandarin, Cantonese and French (see [Assets](#assets)).

> Fan-made parody.
> Not affiliated with or endorsed by Rockstar Games or Take-Two Interactive.
> All characters, places, vehicles and brands are fictional.

![The harbour front at noon: brick houses and glass towers, the 330 m Halcyon Tower and the Halcyon Dome beside it, and the bay on the right](docs/screenshots/street.jpg)

## Quick start

**Play it now in your browser: https://tengs-fan.github.io/gta7/** (Chrome or Edge, with a keyboard and mouse or a gamepad).
To run it yourself:

Requirements: Node.js 22.12 or newer within 22.x, 24.x or 26+ (the range Vitest 5 supports; 23 and 25 are not), a browser with WebGL 2 and hardware acceleration, and a keyboard and mouse or a gamepad: there are no touch controls.
The game is tested in Chromium, so Chrome and Edge are the safe choice; Firefox and Safari should work but are not tested automatically.

```sh
npm install
npm run dev        # http://localhost:5173
```

Production build:

```sh
npm run build      # type-checks, then bundles to dist/
npm run preview    # serves dist/ at http://localhost:4173
```

`dist/` is a static site with relative paths, so it can be hosted anywhere, under a sub-path too.

The title screen tours eight locations, from East Elm in the rain to sunset over the Narrows.
Use the left and right arrows, D-pad, left stick or the chevrons beside the place name to change views.
Reduced Motion holds your selected view.
The tour runs separately from your save and leaves the discovery map untouched.

Choose NEW GAME on the title screen: a bus lets you off outside the safehouse (Space skips it), and Mama Lou calls with your first job: steal a car (walk up to one and press F) and drive it into her garage in the Docks, following the route on the radar.
Choose **Street Run → Harbour Lights** to start in Cedar Harbour at dusk with a full tank or battery. Take the first left hairpin after Pender Gate or press **T** (D-pad down) to leave the run and explore in your Nightjar GT.
Progress stays in this browser: the game autosaves after every mission passed and street run finished, E at the safehouse saves, and CONTINUE on the title screen picks up from there.
To play with friends on your network, run the optional multiplayer server (see [Multiplayer](#multiplayer-optional)).

## Controls

| Action | Keyboard and mouse | Gamepad |
| --- | --- | --- |
| Move / steer | W A S D or the arrow keys | Left stick |
| Look around from your seat or orbit a vehicle | Mouse | Right stick |
| Sprint (on foot) | Shift | A |
| Walk (on foot, hold) | Z | left stick |
| Crouch (on foot) | C | L3 |
| Take cover behind a wall, a crate or a parked car, or leave it (on foot); aim to lean out, shoot without aiming to fire blind | X | D-pad left |
| Jump, or roll while aiming (on foot) | Space | X |
| Shoot / punch / throw (on foot) | Left click | RT |
| Aim, or the throwing arc for grenades and molotovs, or the sniper scope (on foot) | Right click | LT |
| Scope zoom (sniper rifle, while aiming) | Mouse wheel (Q zooms back out) | LB / RB |
| Reload (on foot) | R | B |
| Choose a weapon | 1–9, mouse wheel, Q (previous) | LB / RB on foot, LB in a vehicle |
| Accelerate / brake and reverse (vehicle) | W or Up / S or Down | RT / LT |
| Handbrake (vehicle) | Space | RB or A |
| Shoot from a vehicle (pistol or SMG), or spray the water cannon in the fire truck | Left click | X |
| Horn, or siren in a police vehicle | E or H | L3 |
| Refuel or charge when stopped by a pump | E | D-pad up |
| Headlights on / off (vehicle) | L | B in a vehicle |
| Radio on, next / previous (vehicle) | R / Q | D-pad right / left |
| Choose a radio station in a vehicle | J | Pause → Car Radio |
| Enter / exit vehicle (also carjacks) | F or Enter | Y |
| Interact: missions, shop, save, retry, skip dialogue | E | D-pad up |
| Start / cancel a street run (road car), taxi job (taxi), vigilante job (police vehicle), the Gull Regatta (boat at the Marina), Beacon Run (Muskie at Cedar Pier), the Seawall Sprint (Viper at Raven Head), Highline Downhill (bike at Pacific Way), Opal Plunge (on foot at Opal Lookout), Beat the Tram (car or bike at Kestrel Base), the Coyote Ridge Hill Climb (at the foot of the fire road), or the Gravel Gulch scramble (anything with wheels at its gate) | T | D-pad down |
| Phone (on foot), answer a call | Tab | D-pad right |
| Camera view (near, far and driver’s seat in supported cars, seat or overhead in a streetcar, window or exterior on Route 99) | V | R3 |
| Look back (in a vehicle) | Hold C | Hold R3 |
| Board Route 99 at the front door / request the next stop | E / F | D-pad up / Y |
| Ride Westwind at a pier or the Sky Tram at either station / change view / skip the ride | E / V / F | D-pad up / R3 / Y |
| Map | M | Back |
| Pause | Esc or P | Start |
| Open Photo Mode in single player | Pause → Photo Mode | Pause → Photo Mode |
| Orbit or look around in Photo Mode | Drag or arrow keys | Left stick |
| Zoom the lens | Wheel or + / − | RB / LB |
| Switch between orbit and forward views | V | R3 |
| Switch between rotating and shifting the frame | C | Y |
| Reset camera / hide guides / save PNG | F / Tab / Enter | L3 / X / A |
| Open the closest postcard clue from Pause | V | R3 |
| Open Postcards in Photo Mode / choose a place | M / arrows or 1–8 | Back / D-pad or left stick |
| Keep shot / compare to a saved shot / remove saved shot | Enter / Tab / F | A / X / L3 |
| Use the summit telescope / cycle views / zoom / leave | E / V / − and + / E | D-pad up / R3 / LB and RB / D-pad up |
| Save a postcard PNG / save the full poster | V / C | R3 / Y |
| Menus | W S or Up Down choose, A D or Left Right adjust, Enter or Space confirm, Esc or Backspace back | D-pad or left stick choose and adjust, A confirm, B back |

- Keys are matched by position and named here as on a US QWERTY keyboard, as bound by default; SETTINGS > Key bindings rebinds any keyboard action.
  In the game, prompts and the CONTROLS screen show the names printed on your own layout, so on AZERTY you move with Z Q S D; Firefox and Safari learn the layout as you press keys.
- The game captures the mouse when you start or resume play, or when you click the game view.
  Mouse look works only while it is captured, and losing it (Esc) pauses the game, as does switching to another tab or window, also on the WASTED or BUSTED screen; RESUME continues.
- Weapon slots: 1 Fists, 2 Pistol, 3 SMG, 4 Shotgun, 5 Assault Rifle, 6 Rocket Launcher, 7 Baseball Bat / Combat Knife, 8 Grenade / Molotov Cocktail, 9 Sniper Rifle; pressing 7 or 8 again switches between the two weapons on that key.
  The wheel, Q and LB / RB step through the weapons you own that still have ammo; in a vehicle only the pistol and SMG fire, Q changes the station, and on a gamepad LB steps the weapons (RB is the handbrake).
- Taking a vehicle: walk up to it, or swim up to a boat, and the prompt at the top left, under the help box, names what F does there.
  "Press F to get in the Velora", "Press F to get on the Viper 600" and "Press F to board the Muskie" are empty ones.
  "Press F to steal the Beluga" is a boat with an owner: a crime only if an officer or a witness sees it.
  "Press F to step across to the Otter", at the wheel of a boat with another alongside, takes you from one to the other.
  "Press F to steal the Patrol Cruiser" is an empty police vehicle, and taking one from the police is a crime in itself, worth at least two stars at once.
  "Press F to carjack the Velora" is one with someone at the wheel, the car stopped at a light or crawling in traffic included.
  A car faster than 7 m/s offers nothing, and a marker's prompt, or a failed mission's "Press E to retry", comes before it.
  The notice that a retry must wait ("Lose the cops before retrying.", "Finish the rampage first.") comes after it, so a wanted player beside a car is offered the car.
  A multiplayer client is offered the same prompts for the vehicles it sees, with the same speed and reach limits, and a marker's reason ("Saving is off in multiplayer.") comes before them.
  On foot beside a vehicle near a head-to-head Street Run's start you are offered the vehicle, not "Press T to race"; T still opens the race from there.
  There is no "Press F to get in the Azur Cab" there, as the phone's cab is single player only.
- Getting out of a moving car: below 3.5 m/s you step out, up to 11 m/s the car brakes first, and faster than that you bail out, tumble and lose 6 health.
- Motorbikes and boats use the vehicle controls: W / S (RT / LT) for throttle and brake or reverse, A / D (left stick) to lean or steer, F (Y) to get on or off.
  The Viper 600 pulls a wheelie at full throttle below about 12 m/s; a boat steers only with way on (the Loon turns on the spot with its oars), has no handbrake and no street runs, and you board it from the pier or climb in from the water with F.
- In multiplayer the same keys apply (see [Multiplayer](#multiplayer-optional)).
  There the phone key, Tab (D-pad right), lists the room's players instead, and T at a course start, or pause > STREET RUNS, opens a head-to-head Street Run for the room.
- The map opens on the streets around you. Press F or click the left stick to see the region, then again to find yourself. Roads, landmarks and place names appear as you explore.
  Click to set a waypoint, or use Enter, Space or A at the center cross. The purple line previews your GPS route on explored streets. Click its distance or set the same waypoint again to clear it.
  A small arrow points toward an offscreen destination. Click it to jump there on the map.
  Click **Checklist** or press C to show your progress. On a controller use X without a legend row selected.
  Drag, the arrow keys, W A S D, the D-pad or the left stick pan; the wheel, + and -, or LB and RB zoom (out far enough to take in the county and the valley beyond it whole); the number keys 1–7 (or a pad's Y to pick a category and X to switch it) turn legend categories on and off; M, Esc or Back close it.
  The legend has a row for each kind of icon on the map, drawn as the map draws it, under its category's header, and the live markers (you, the waypoint, objectives, the police) below them.
  Point at an icon, or bring it under the cross with the keys or a pad, to see its name and more: the place's own name, found or owned, a property's price, a job's progress and best time, the mission a contact has for you.
  Point at a legend row, or pick one with Tab (Shift+Tab steps back), to light up its icons on the map and fade the rest; a category picked with a pad's Y lights up all of its icons.
  Esc, Backspace or B first lets go of a picked row, then closes the map.
  Mist clears as you travel, even with the map closed. Click **Mist**, press V or click the right stick to toggle it. Single-player exploration stays in this browser across reloads and new games. The chart carries over your visits to Cedar Harbour and Mount Kestrel. The new mountain pass starts unexplored. A save from before the mist keeps the roads it knew.
  Focus **Hidden package clues** or **Collectibles** in the legend for counts by neighbourhood and gold rings around past finds. Undiscovered packages stay hidden even with mist off.
  The game is paused while the map is open.
- Gamepads: the first pad the browser reports with the standard mapping is used.
  Buttons are named Xbox-style, and prompts switch to pad buttons as soon as you use the pad, and back to keys when you press a key.

## What's in the game

- **Finding your way.** M opens the map around you. Travel clears the mist, V toggles it for a full view, and F switches between local and regional views. Tab opens the legend and C opens the checklist. Hidden packages have clues instead of pins at their exact locations.
- **On foot and behind the wheel.** An armed officer who dies on dry land leaves a gun and one magazine for 30 seconds. Walk over the gun to pick it up. At speed, a direct hit can fell a tree. A glancing blow or a thick trunk can still stop your car.
- **Postcards.** In single player, click the stamp on Pause or press V to open the nearest illustrated clue. A shot already in frame takes priority. Press Esc for the camera. In Photo Mode you can open the same album with M. The Postcards button turns green when the subject fits in the frame. Press M again from the camera and choose Keep shot.
  Your album lives in this browser across all save slots. It only changes when you keep, replace or remove a photo.
  Use Left and Right to switch between Coast (eight cards), High Country (four) and Pacific (six). Save a single card with V or finish a set and press C for its poster. The regular camera still saves an unframed, full-resolution PNG with Enter.
- **East Elm.** Walk along Elm Street opposite Saint-Azur General and look for the heron on Hôtel Lucerne. If hurt, press E at the striped green awning of East Elm Kitchen for a free meal worth up to 40 health, once per game day during the session.
  In single player, Jo is there from 6 AM to 11 PM. Press E at full health or after a meal to ask her about the block. Stand between the kitchen and North Star TV to hear Jo call out a regular’s coffee order.
  When North Star TV closes at 6 PM, follow the technician to supper under the awning. The neighbours stay until 8:30 PM. The soup stays out all night.
  Press E at 7th Hand Books for a clue. Each note stays in your save until you find its package. Open the map checklist with M then C and turn the notes with Q and E, or use Back, X and the triggers on a controller.
  Look for people browsing the crates at Elm Exchange. The coffee at Café Bleu is always on.
- **The Four O’Clock Van.** In single player, look for a photograph pinned outside East Elm Kitchen and press E to help Jo find her sister. Watch the sweep of the light in Coyote Pass. Bring the van back in one piece for a bonus.
  Follow the lanterns off Pacific Way beside Cedar Public Market. Night Tide Noodles serves hot soup from 7 PM to 3 AM, even in the rain. Press E to order, or chat at full health. Check both kitchens again after the job.
- **Club Orbit.** Look for the Saturn mural beside the laundromat on East Elm. Step under the marquee between 8 PM and 2 AM for a free comedy show in single player. If you arrive early, press E at the door to wait for showtime.
  Lenny Quill drives a cab, Mae Bell used to sell chips at Cedar Pier and Rafi Cruz knows who’s calling that payphone on Hollister Lane. When a comic asks for a show of hands, press E or stay quiet to hear a different comeback. After the applause, press E to bring on the next act. You can walk out whenever you like.
- **Westwind Air.** For a view over the hills in single player, walk out on Azur Pier at Sable Beach. Look for the floatplane near the Ferris wheel and press E at the orange marker or on the boarding ramp. A $45 ticket takes you over Wrenfield Castle, Dry Creek and Coyote Ridge to Cedar Pier in 2 minutes 21 seconds. Listen for the pilot as you bank past the Crown. Look left heading west and right on the return. The return flight leaves from the same pier. Lose the cops and finish any active job before boarding.
  Press V to cycle through the chase camera, cockpit and both windows. Move the camera to look around. Pause and open Photo Mode to keep the view or orbit the aircraft. F skips the rest of the trip and puts you on the arrival pier.
- **Fuel and charging.** Stop between the pumps, check the quote and press E or D-pad up. H or L3 still works the horn. All six stops offer petrol and charging. Look for the pump icon at Harbor Service and Northshore Fuel in Saint-Azur, Gas & Grits in Dry Creek, Valley Cross facing Coyote Pass Road, Fir Street in Cedar Harbour and Cordage Service in Southbank.
  A full tank or battery lasts 78–101 km. Pause while driving to check the percentage and remaining range at any time. Idling costs nothing. Most vehicles start half full or better. About 6% start low, with at least 6.5 km left. At 15% the gauge stays up and the radar points to the nearest working station. At zero the reserve lets you limp to the pumps. Missions and active jobs keep normal throttle.
  The price depends on the missing amount. A full fill costs $18 on a bike, $52 in a regular car, $72 in a heavy vehicle or $28 for an EV. If cash is short you can buy a partial fill. With an empty wallet you can get back to 10% for free.
  Look for green plates, aero wheels and a D indicator on electric compacts, sedans, sports cars, cabs, pickups and vans. Garaged vehicles keep their drivetrain and remaining range in your save.
- **Gas & Grits.** Take Maple Causeway west to Dry Creek and look for the winged wrench on the right, just before the town light. Zoom in on the local map to see the pumps and yellow box. In single player, stop a damaged civilian car in the box and tap the horn (H or L3) to call Tess. She works on flat tyres too. Honk again while she’s walking over to cancel, or pull away at any time. You pay $75 when she finishes. You keep your paint. Lose any police attention first, and keep fire away from the pumps.

- **Soundline Ferry.** Walk to the passenger gates on the waterfront south of Seaview Boulevard, near the AzurLink stop.
  In single player, press E on foot to board the Kittiwake for $8. If it’s still at sea you can wait at the gate and board at the next call.
  In Les Collines, walk across the pier to change for Tideglass in Cedar Harbour, or follow the worn path north to Valley Loop.
  You can also head east from Tideglass. Each leg has its own ticket.
  Press V to change views, or F to finish the crossing. On the map, point at a ferry icon to see both routes through the waters you’ve explored.
- **South Cove.** Follow the south side of Valley Loop to the red ferry hoists. Walk up to the bell beside the ticket office and press E in single player. By day, the prompt offers to wait until 7:50 PM. At night, listen for the answer across the water.
  Walk to the closed gate and press E for a closer view. Press E again or walk away to step back.
- **Crown Range.** Take Pacific Way west from Les Collines Valley. Watch for the 13% grade and brake before the bends. At the summit pull off at the Opal Lake sign and walk between the bollards onto the viewing deck. The lake gets its blue-green colour from fine rock dust. For a view from the water, swim out and look back up at the snowy peaks.
  Press E at the gold telescope to follow a bighorn ram on the ledge above the lake. Zoom with + and −. Pan to release tracking, then press V to find him again. While tracking, V cycles through the lake, Opal Falls, the wind farm and two summits. Press E to step away.
  From the north end of the parking bay, follow the trail to Opal Crossing. Walk across the 103 m suspension bridge and down to the stream above Opal Falls. Turn south and take a running jump with Space for the $100 cliff dive, paid once per game day. Swim north to slip behind the falling water. To get back to your car, swim southwest to the orange triangle on the west bank. Run ashore beside the lifebuoy and follow the red mountain blazes up three switchbacks.
  For **Opal Plunge**, stand by the diving emblem in the parking bay and press T in single player. Run north across the bridge, jump off the falls, swim between both pairs of red-and-white buoys and climb back to the start. Finish in 3:00 for bronze, 2:20 for silver or 2:00 for gold. Improving your medal pays the difference up to $1,500. The course appears on your radar during the run. Pause with Esc and choose Stats to see your personal best.
  For the High Country set, photograph the ram, either end of Cathedral Reach from inside the sea cave, the Kestrel Sky Tram and the northern lights. On the tram, V gives a view from outside the cabin. For the lights, try the summit telescope on a clear night after talking to June at the lodge.
- **Cedar Harbour.** Take Maple Causeway or Southgate Bridge west out of Saint-Azur and follow the green Cedar Harbour signs. Take Coyote Pass Road through the ridge and follow Valley Loop around the vineyard to its west side. Turn west on Pacific Way, follow the six bends over the Crown Range and cross the green suspension bridge into town. The public market is on the right just before Seawall Drive. Stop a car or bike by the truck sign and press T to deliver produce to Les Collines Valley, Dry Creek and East Elm Kitchen. The deliveries count toward the Azur Express courier run.
  The streets are as busy as Saint-Azur's by day: shops and cafe tables along Cedar, Inlet and Pender streets, most people at the two markets and along the water, and a thin crowd late at night.
  Save by the West End Hotel doors on Marine Parade across from the boardwalk. Autosaves from the harbour and Raven Head also put you here when you continue.
  At Cedar Pier, walk out to the anchor at the far end. Press F to board the Muskie speedboat. The larger boats along the pier's fingers can be taken too. An anchor marks every place with boats on the map, and disappears while you can see its berths are empty.
  Cars park beside the hotel, south of Fir Street Fuel and in the two alleys off Cedar Street just north of the old quays.
- **Route 99.** Look for the bus flag on Marine Parade, across from Cedar Pier. In single player, press E by the open front door for a window seat. Press V for an outside view. Press F on the move to request the next stop or at a stop to step out. If traffic holds the bus up, press F again when prompted to get off early. The loop serves Cedar Pier, Inlet, Keel, Public Market, Rivet Yard and Seawall in both directions.
- **Pender Court.** Coming off the green suspension bridge, turn right on Fir and then right at the light. Look for the tiled gate and the red lanterns. Walk through the covered passage to Pender Street. Sunrise Bakery sells a pair of egg tarts for $4. Begonia Tea serves a pineapple bun and milk tea for $6. The traders work daytime shifts in dry weather.
- **Paddlers Club.** Across from Begonia Tea, look for the Sea Breeze FM sign above a wide open door. Walk in past the dragon boat. The speakers play 海風電台 in Cantonese. Press E or D-pad up beside the stereo to tune another station, or choose Club Radio from Pause. Each listener has a separate dial in multiplayer. Leaving silences the club radio and keeps your car and flat presets intact.
- **City Lights.** Frame the masts of Strait Park from the approach to Fir and the whale tail of Sounding from the new seawall. These two bonus photos unlock a poster of their own. Your Pacific and High Country sets keep their original goals.
- **Harbour Walk.** Look for the green walking maps on Cedar Pier, one by the floatplane and one at the foot of Marine Parade. Follow the brass arrows along the planks to a 1.05 km circuit through the West End, past the sails, the steam clock and the old hotels and shops on Inlet Street. The loop brings you back past the market.
- **The Mariner.** Across from the steam clock, the turquoise picture house shows *Last Boat to Pilot Rock* and *The Crown at Dawn*. In single player, press E at the ticket window to see both silent shorts for $7. Enter pauses or resumes, the left and right arrows choose a film, V switches between the auditorium and the full picture, and Esc returns you to the ticket window. The street waits for you during the show.
- **On foot in Cedar Harbour.** Take the glass lift at Orca House on Pacific Way, just east of Cedar Street. Press E to ride up to Meridian Lookout in single player, V to turn to the other window or F to skip the ride. Walk around the observation deck and return to the lift to go down.
  Follow Cedar Street north to the brass clock outside Salt & Pine. Listen for the steam whistle every quarter hour. Across the street, look for the Capstan Hotel’s red neon sign. Press E at the brass doors to save there and return to Inlet Street when you reload. Follow Inlet Street west to the five white sails and walk under Windward Hall to the rail.
- **Harbour Hop.** The little orange-roofed Kingfisher makes a free circuit from Cedar Pier to Pilot Rock, Rivet Yard in Southbank, then back to Cedar Pier. In single player, press E at the orange ferry sign to wait for the next boat and ride one stop. Press V for the bow, roof and stern views or F to skip ahead. Point at a stop on the map to trace the loop.
- **Pilot Rock.** You can also take the Muskie west from Cedar Pier and tie up at the east dock. The short path leads from the trail board to the keeper’s porch and the lighthouse. The longer one climbs North Bluff. A dinghy at the north end of the dock can take you back if you leave your boat behind.
- **Alder Beach.** Follow Cordage Avenue to the west end of Southbank for the beach steps. The two cargo ships anchored outside the swimming area stay put. Take a boat between them to watch the sunset.
- **Pacific postcards.** Photograph Windward Hall, the steam clock, Meridian Lookout, either Alder Beach lifeguard stand and the lighthouse. For the sixth shot, watch for two fins southeast of Pilot Rock. Keep back from the pair, pause when they surface together and zoom in with both in frame.
- **Beacon Run.** At Cedar Pier, board the Muskie and press T while stopped. A daytime start advances the clock to dusk. Steer through 30 pairs of amber lights in order. Blue shows the next turn and green marks a pair you’ve checked.
  Stay between the lights through Cathedral Reach, a sea tunnel under the mountains north of the Narrows. Pass under Cedar Narrows Bridge, round the south coast of Southbank, then turn into Glass Inlet. Slow down for Glass Gap and stop at the first Marine Works slip, close enough to step ashore. Dock within 5:00 for $900. Earn another $240 for an undamaged hull and $200 for finishing in 3:30 or less.
- **Glass Inlet.** On the Cedar Harbour side of the bridge, take Fir Street south to the glowing globe. Walk between the two brass lights at Tideglass and follow the circular gallery around the orca projection. For a photograph without your character, change to forward view in Photo Mode.
  Gull Bridge connects Seawall Drive to Kiln Lane. Orca Bridge takes you over the inlet to Keel Street. The paths on both banks continue underneath the roads. From the West End you can follow the marked cycle route around the wharves to Southbank.
- **Kiln Point.** Continue around the inlet to find Hot Glass, the painted silos and four murals in the lantern-lit lane. For a shorter route, line up a fast car on Cedar Street facing south from Pacific Way. Follow the orange arrows and aim for at least 150 km/h at the Glass Gap ramp.
- **Raven Head.** Follow Cedar Street north from the market district to the green trailhead board. Both summit paths reach the timber lookout above the Narrows.
  For the Seawall Sprint, get on the red Viper with F, press T and stop on the chequered line. Hold the throttle through the countdown, ease off at the cove and ride through all 20 gates.
  The 1.06 km lap pays up to $900 for a gold time of 36 seconds. Silver takes 46 seconds and bronze takes 65. Your best time appears in Stats and the event is optional for 100% completion.
- **Rivet Yard.** Kiln Lane and Keel Street run straight from Kiln Point to Southbank. Turn onto Rivet Avenue between them. Look south through the two red cranes for the market clock. You can drive along the old tracks or follow the cycle path around the waterfront.
- **Southbank.** Kingsway cuts across the eastern neighbourhoods to Breaker Point. Follow the seawall to the 75 m saltwater pool or cross Reef Esplanade to reach the public market. Visit the stalls during the day or buy a $4 bag of fruit from the Sunward honour box after closing.
  Head south from the clock along Wren Lane for Blue Hour Vintage. Try both windows and the door for different outfits.
  Take Douglas Avenue west to the park, or follow the seawall around the south shore to the lookout decks.
- **Highline Trail.** Follow the ochre diamonds from the east bend of the Raven Head Seawall. The 623 m gravel trail climbs over Cathedral Reach and joins Pacific Way. You can walk or ride from the harbour into the mountains on dry ground.
- **Highline Downhill.** From the green bridge, take the first sweeping left on Pacific Way. Look for the red Viper by the motorcycle poster on the left. Press F to get on, then T in single player and stop at the chequered line. Climb over the crest, follow all 16 gates and brake before the Seawall. The 579 m course pays up to $1,100 for gold in 43 seconds. Silver is 56 seconds and bronze is 80. A faster medal earns the difference.
- **Mount Kestrel.** Follow the Seawall around Raven Head to the red arch bridge on the north shore. Across the channel, take the switchbacks up to the lodge. Pull over at Orca Bluff for a view of the water or at Sunrise Point to watch the cabins pass overhead.
- **Sky Tram.** Walk up to either station in single player and press E for a free ride. Press V for a different view or F to get off at the other end. The doors close and the cabins pull away together. Listen to Mira on the way up for directions to the summit.
- **Beat the Tram.** Take the red Viper by the race poster at Kestrel Base or bring your own car or bike. Press T in single player, stop on the chequered line and follow the 29 gates up the 1.41 km course. Brake before each of the three hairpins. Get to the lodge inside the cabin’s 58 seconds for gold and $1,450. Silver takes 71 seconds and bronze takes 100.
- **Summit Trail.** Step in out of the snow and press E at June’s counter for a free hot chocolate if you’re hurt, or a trail tip if you’re well. The flask and notes by the fire work too. Behind the chimney, follow the red posts west for 191 m to the summit at 168 m. Look back for your footprints before the snow fills them in. Press E at the brass telescope, pan with the mouse or stick, use V to pick a landmark and zoom up to 18×.
- **Northern lights.** On the first night, look north between 10 PM and 1 AM if the sky is clear. Try the south shore of Lake Collines or the telescope on Mount Kestrel. June will tell you when the lights are out. Two fainter displays follow on the fourth and sixth nights of each week.
- **A whole city.** Saint-Azur lies on a bay like a city on a lake, with a flavour of Toronto and under invented names: seven districts (Downtown towers, Midtown, the Hillcrest suburbs, Westside, Port Azur Docks, Southgate and the Sable Beach strip) on avenues that bend, slant and meet at sharp corners, round a circle and down to a harbour front of quays and slips (see [docs/map.md](docs/map.md)).
  Six landmarks tell you where you are: the 330 m Halcyon Tower, the Halcyon Dome at its foot, City Hall with its two curved towers, pool and arches, the flatiron at Heron Corner, the brick Market Hall, and Wrenfield Castle on Hillcrest Green.
  Between them stand streets of brick houses with gables and bays, the lane of an old distillery under strings of lamps, a market on the quay by day, and yards with ball courts, garages and garden plots behind the flats.
  Hillcrest Cove bites into the north-west corner, Cartier Canal winds from coast to coast through a green valley between Westside and Downtown under a bridge at every street, Port Basin cuts into the docks with cranes on its wharf and boats moored in it, and Azur Point reaches out into the bay with bluffs of sand and clay up to 13 m high, the lighthouse and a railed lookout at its tip (a plaque, coin telescopes, and the rest of the edge open to drive off).
  The rest of the coast steps in and out too: Gull Bay and Northshore Bay flank Hillcrest Green on the north shore, Loon Harbour bites into Westside and Cedar Bay cuts in west of the beach, with the ring road crossing each bay's mouth on a bridge.
  Hillcrest Green is a park four blocks big that rises into a 7 m hill at the top of Cedar St, its old cross paths climbing to the fountain on the summit; the SAINT-AZUR letters stand on its south slope, the last A slumped on its side and two uplights on them at night, with a summit plaque and coin telescopes looking over them to downtown.
  Azur Park and Southgate Square, Azur Pier and its Ferris wheel (round cabins on a ladder-truss rim, on braced tubular A-frames) and the Marina complete it.
  Between the canal and Gull Bay lies Hollister Farm (EST. 1952. NOT FOR SALE.): a farmhouse with Old Man Hollister in front of its porch, a red gambrel barn roofed in tin with a cupola, a silo, forty pumpkins and a corn maze, and across Hillcrest Rd from the cove, behind wrought iron, Eternal Rest Cemetery with its chapel and bell tower, three family mausoleums and rows of headstones.
  Out in the bay to the north the ten wind turbines of Turbine Row turn with the wind and blink red after dark, and off the mouth of Northshore Bay lies Smuggler's Isle, a rocky island with the ruins of Fort Contraband, its old guns, a wrecked fishing boat, a jetty and a stash of guns and armor in the ruins: get there by boat or swim.
  AzurLink, a three-car monorail, glides along Cartier Canal on a beam 10 m up, over every street bridge, between Northshore station on the north promenade and Seaview on the south; it keeps to its timetable, waits 20 s at each end with its doors open, and after dark its lit windows and underglow slide along the canal.
  Parody shopfronts (DONUTS, PAWN, TACOS, BAIL BONDS, a bar, a diner and more), tower lobbies and house porches line the streets, and lamp posts, traffic signals, fire hydrants, bins and benches break.
  Each kind of shop has its own room behind the glass on High: a pawn shop's guitars and televisions behind bars, a pharmacy's shelves, a laundromat's machines, a record shop's sleeves, a tattoo parlour's flash sheets, a bar's back bar, a gun shop's racks, with a floor, a lit ceiling, a counter and what stands in the window, shifting as you walk past.
  Fascias are painted boards, cut-out letters, lit boxes or neon, with a mark and a second line; some shops hang a blade sign over the pavement, doors have a kick plate, handles, a transom with the street number and a mat, and no two fronts of a kind look the same.
  Lobbies differ by building on High: a reception, a lift lobby, a gallery, a directory board, the bank's counters, the hospital's waiting area, the police station's front desk, a hotel's bell desk.
  Traffic signals hang horizontal LED heads over the road, 7 m up, red, yellow and green left to right: a mast arm reaches over an avenue's two lanes with a head over each (and a twin back to back with it, so the far side of the junction sees the light too), a bracket over a street's one, and a smaller head on the pole faces the cars at the stop line.
  Beside each head a two-digit countdown shows the seconds left in the red or the green, and goes blank in the yellow and while a junction is held for a race.
  Walk heads on the corner poles show the green walking figure, counting down, exactly while people may start across, then a flashing orange hand while those already across finish; at night each lit lens glows towards its own traffic, and on a wet night the heads streak the road.
- **Les Collines County.** West across Collines Sound lies a county of farmland with sandy beaches and two coves (WELCOME TO LES COLLINES COUNTY. POPULATION: MOSTLY COWS.), reached over the Maple Causeway, a rock-armoured highway with lamps every 30 m off Maple Ave at Harbor Blvd, and the Southgate Bridge under its steel arch off Southgate Ave.
  The Collines Highway loops round it through Dry Creek's crossroads, with curves the traffic, the police, the cab and the GPS all follow; Hollister Lane circles the farm and Creek Road runs south to the Creek T.
  Along its west side rises Coyote Ridge, 24 m of grass and scrub with six wind turbines turning along its top (stand under one and look up), tree belts along its foot and foothills rolling between the farms; drop behind it with stars on you and the officers on foot lose sight of you.
  A gravel fire road switchbacks up its south shoulder from the highway to Lookout Point, where a plaque, a coin telescope and a timber fire lookout face the whole skyline across the sound, best at sunset; the Coyote Ridge Hill Climb times you up it.
  Behind the ridge lies Les Collines Valley, 0.85 km² of rolling meadow with a beach and a bluff on its west coast.
  Coyote Pass Road turns off the highway at a stop sign and runs 510 m west through a 35 m cut in the ridge. The fire road crosses at ground level between 10 to 12 m rock walls.
  Beyond the pass the Valley Loop wanders 2.4 km round the valley on curves of 130 to 220 m, past the east shore of Lake Collines, a ragged 2.6 ha lake with a bay, a point and a narrow inlet and a beach all round it that no swell and no boat from the sea can reach, and by Valley Cross, where the Pass Road gives way to it.
  Farms cover the south half. Lake Collines and Pinewood lie to the north. On the west side of Valley Loop, Pacific Way crosses the green bridge to Cedar Harbour.
  Lake Collines has a wooden fishing dock out into its east bay (NO SWIMMING (WE MEAN IT), says the sign by its root), two dinghies, a rowing boat and a jet ski moored along its T-head that you board with F and take out on the lake, which no boat can leave, four log cabins along its north shore with a lantern burning by each door at night, reeds in its shallows (the water is fresh: green over mud, with no surf along its shore), and ducks and loons on the water that call at dawn and dusk.
  A campground on its south-east shore has three tents, a two-tone camper van with a pop-top and its spare on the back, a pit toilet with a moon on its door, picnic tables and a fire ring, whose campfire burns from dusk to the first light: it throws flames and smoke, lights the ground and the tents round it, and crackles.
  Pinewood, between the loop and the ridge, is a forest of nearly two thousand pines of every age (young ones full to the ground, old ones tall over bare trunks with dead branches) on a floor of needles on Pine Rise, with a dirt track that climbs into it to a timber fire lookout tower on the rise's top (its cab's windows lit at night, which nobody can climb: a plaque on its pad, and a coin telescope at the pad's west edge looking down a cleared fire break to the lake).
  The rest of the valley's north is wild country: pines and oaks scattered and thinning toward the lake, boulders, patches of tall golden grass and of wildflowers, and a sign at the pass's west mouth for whoever comes out of it.
  Its beaches have turquoise shallows and surf like Sable Beach's, reflector posts line its roads and shine back in your headlights at night, and away from the city the night sky gathers the city's glow over its skyline and shows more stars.
  The HUD, the map and the police scanner name its places: Dry Creek, Hollister Bottoms, the Cud & Sons Dairy, Pippin Hollow, Halfmoon Acres, the Moonbeam Drive-In, Gravel Gulch and Coyote Ridge, and in the valley Les Collines Valley, Coyote Pass, Sunset Vineyard, the Lazy Q Ranch, Lake Collines and Pinewood; the map also labels Lake Collines Campground and Pinewood Lookout (see [docs/map.md](docs/map.md)).
  Four farms fill its middle: Hollister Bottoms (THE OTHER HOLLISTER FARM. WE DON'T TALK ABOUT IT.), with walls of corn either side of a mown aisle, a red gambrel barn, three grain bins and a windpump; the Cud & Sons Dairy (EST. WHENEVER.), with its twin silos, fifteen cows in a fenced pasture whose farmer, at its gate, shouts at anyone who knocks one over, lettuce, furrows and a propane tank behind the barn that goes up if you ram it; Pippin Hollow (PICK YOUR OWN. PAY FOR WHAT YOU PICK.), rows of apple trees with ladders against them; and Halfmoon Acres, wheat rippling in the wind and sunflowers that turn their heads to the sun.
  Its fields are a patchwork, each in its own state: ripe wheat with tramlines through it that ripples in the wind, green wheat, stubble with small bales left on it, fresh ploughing, a harrowed seedbed, a fallow of rough grass; a standing crop meets the grass in a wall of its stalks.
  Between them the grass is greener on the farms' pastures and by the lake and tawny on the wild ground and the ridge, verges of longer grass and weeds run along the roads and fences, the grass is worn to dirt where the farms' drives leave the road, and Lake Collines has a muddy, stony shore.
  Its barns are roofed in ribbed tin with white trim and a gabled hay hood over the loft door (a cupola and weathervane on the dairy's, Pippin Hollow's and the Lazy Q's), and its farmhouses have porches with railings and steps, front doors and brick chimneys.
  Hedgerows of clipped, lumpy shrubs run along some of the fields with gaps at the gates, and gravel shoulders edge the asphalt of every county road.
  Wooden telephone poles line its roads, 40 m apart with four wires sagging between them, solid but see-through to the camera and the police as a street lamp is.
  Out in the open stand its oddities: BERTHA, a giant fibreglass cow on a flatbed beside a farm stand (THE COW IS NOT FOR SALE), the sign of the LITTLE GREEN DINER (OUT OF THIS WORLD PIE) with a saucer crashed beside it whose beacon blinks red and green after dark, Bigfoot waving from a gravel pull-off beside a plaque of his own, a school bus turned henhouse behind FRESH EGGS, an abandoned pickup with weeds up through it, hives under HONEY (ASK THE BEES), SLOW: KIDS, DOGS, GOATS, GRANDPA, and six mismatched mailboxes, a fish among them, which a car knocks over like a street lamp.
  A payphone at the north tip of Hollister Lane rings when you come within 25 m of it, and E at its foot answers it: a stranger says one of six odd lines (subtitled, down the phone line, in an order the city's seed fixes, which a save carries on down), and it rings again four minutes later, in single player only.
  A crop circle is mown into Halfmoon Acres' wheat, to be seen from Lookout Point, on the map and on the radar.
  Life goes on in its fields.
  Crows perch on its verges, on the telephone wires by the dairy and Halfmoon Acres, on the barns' ridges and on the water tower's cone; when a car or you come within 20 m the flock lifts off with a caw, circles and settles again once nothing has moved near it for a few seconds (fewer birds on Medium and Low).
  The Cud & Sons Dairy keeps a farm dog that gets up from beside the farmhouse, runs out barking along the yard's east edge after any car passing on Creek Road, keeps pace with it as far as the yard goes and trots home to lie down; it never leaves the farm.
  By day, in fair weather, a yellow crop-duster biplane flies in off the sound every two minutes for three low passes over Halfmoon Acres' wheat or the dairy's furrows, spraying a mist where it is over crops, looping at the end of the Acres run, with an engine that rises in pitch as it comes and falls as it goes.
  A combine harvester works the wheat behind a post-and-rail fence from 07:00 to 17:30, a lane at a time and a headland turn between, raising dust, its place on its circuit the hour of the day.
  At dawn, from 05:30 to 08:30, a hot-air balloon swells on a meadow by the Collines Highway's north bend, lifts, drifts south over Pippin Hollow at about 100 m, flaring its burner now and then, and sets down west of the wheat.
  Two more farms fill the valley's south half.
  Sunset Vineyard (TASTINGS 11 TO SUNSET. PLEASE SPIT RESPONSIBLY.) climbs the Vineyard Rise in some two and a half thousand runs of trellis that follow its contours, vines heavy with grapes and swaying in the wind over strips of tilled soil, a few rows turning gold.
  On the crest stands a stone winery with a barrel stack against its wall and a tasting porch under strings of bulbs that come on at dusk, reached by a long gravel drive up from the loop.
  The Lazy Q Ranch has a gate with the brand on it (a Q lying on its side), a ranch house, a red gambrel barn with a windpump and round bales beside it, two paddocks and a corral where six horses graze with their heads down, stand and flick their tails and now and then walk, and a pasture along the loop where a flock of sheep runs from a car or from you within about fifteen metres (farther from a fast car), and walks back together to graze when you are gone.
  The animals are for looking at: no one can shoot them, hit them or tip them, and they take no part in the save or the multiplayer game.
  Between the farms lie two hay fields with round bales left in them, a pumpkin patch whose pumpkins smash under a car, hedgerows and post-and-rail fences along the loop, about eighty oaks, scrub, and, on the Willow Knoll in the loop's south bend, a ruined stone barn with one gable end still standing.
  Dry Creek, the county's crossroads town, has its one traffic light, its heads hung from span wires between wooden poles that carry a head of their own, and false-front stores along timber boardwalks where people stroll, their shop windows in bays with goods behind the glass, a door in the middle under a tin porch roof on braced posts (a striped awning at the diner) and their names on boards under bracketed cornices: DRY CREEK FEED & SEED, BANG BANG GUNS & BAIT, MOO-MOO'S DINER (its neon cow kicks after dark) and a white clapboard SHERIFF'S OFFICE, which you walk out of if you are busted out here.
  Stop by at breakfast to see people meeting outside the diner. Later in the day, look for regulars on the benches by the feed store and evening groups outside the Rusty Spur. They move on as the shops close and leave the benches clear in the rain.
  Ramming a pump at Gas & Grits can blow up all four and close the service bay. The 40 m grain elevator and the painted water tower mark the highway junction. On the edge of town, look for the World’s Second-Largest Corn Cob.
  On the sound the Moonbeam Drive-In shows two B-movies a night from 19:30 on a 30 m screen held up by a steel scaffold you see from the city, THE CORN THAT ATE SAINT-AZUR and ATTACK OF THE 50-FOOT SCARECROW, their lines on the screen and a dancing hot dog at the intermission, and its lot fills for the show; honk during a film and the cars round you flash their lights at you and shush you.
  Gravel Gulch is a 1.1 km dirt track of whoops and tabletops south of the highway, with a two-lap scramble against the clock (see [Gravel Gulch](#gravel-gulch)).
  Its traffic is thinner than the city's and runs to farm pickups and the Haymaker, a slow tractor with an amber beacon and a SLOW MOVING VEHICLE triangle, which you can steal and which the traffic queues behind, honking; oncoming cars come at you down the open highway.
  Hollister Lane, Creek Road and the Pass Road meet the highway at stop signs, and the Pass Road gives way again at Valley Cross: their drivers stop, wait for a gap and pull out, and police in pursuit run them.
  The police out there are the Les Collines County Sheriff's, in tan cruisers with a gold star on the doors, and his own dispatcher calls the chase (Deputies, we got a carjacking out by Hollister Bottoms.).
- **The look.** Stylised low-poly models with PBR materials, all CC0 (see [Assets](#assets) and [Credits](#credits)).
  People are scanned people from Microsoft's Rocketbox library, 49 of them (three are the story's contacts and nobody else), moved by the library's motion capture: they stroll, walk, run and step sideways or backwards at the pace they go, their feet stay where they are put down and stand on kerbs, and they talk with their hands, text, phone, wave, sit and crouch.
  Hands close round what they hold: a gun's grip and forend, a wheel, handlebars, a bat or a phone. Aiming turns the chest, shoulder and cheek to the gun over legs that go on walking, and a shot rocks them back.
  Within about 12 m of the camera their faces move: a mouth opens, spreads and rounds with the recorded line being spoken, eyes go from one of the other's eyes to the other and blink, and a face shows anger in a fight, fear on the run and pain at a blow; people look round at you when you run, hold up a gun or drive past fast.
  A blow bends whoever takes it the way it came, and someone knocked down or killed falls as a jointed body on the ground and kerbs under him, then gets up if he can (drawn only: the simulation still knows him as lying or standing).
  Eyes and heads follow what they look at, eyes blink, and mouths move when they speak; plain shirts and trousers come in other colours, gangs in their own, and the one picked for each newcomer is the one least seen nearby.
  Until the scanned people are loaded, a person is built in code from rounded parts on the game's own jointed skeleton: men and women with sloping shoulders and limbs tapering from the shoulder to the wrist, the top of each arm held in its shoulder however it swings or is raised and each elbow and knee bending as one surface, a rounded head with a jaw, a nose, ears and lidded eyes, brows and lips, faces of their own width, a woman's finer, beards and moustaches on some men, hair worn cropped (fading out under its hairline and showing the nape), swept, long, tied back or full, caps, glasses in frames of their own colour and sunglasses by day, hands with a thumb and four curled fingers that close into a fist round a gun, a bat, a phone, a wheel or handlebars, sleeves to the wrist or bare arms under short ones, trousers, shorts, skirts and dresses, and their own height, build and colours.
  Their clothes are cut and painted: trousers that meet the legs at the fly, a neckline the throat shows above, tees with crew or V necks, shirts with collars whose points lie on the chest, plackets, buttons and pockets, jackets open over a shirt, zipped or buttoned, suits with ties, hoodies with the hood down, tops worn over the belt or tucked in with a clean hem, belts with buckles, jeans with stitched back pockets, shoes with soles of another colour, and backpacks and shoulder bags on some.
  At night a figure takes the light bounced up off the street round him, so a back under a lamp reads and one in a dark street stays dark.
  Someone too far off to show a seam (under 60 pixels tall on High, 78 on Medium, 90 on Low) is drawn as a far figure of under 900 triangles, in his own colours and pose, crossing over through the fade's dither; and only the people in view, or whose shadow is, are posed at all.
  Officers wear a uniform shirt with flapped pockets, epaulettes and sleeve patches, the badge and a duty belt with a holster and pouches.
  Every body part is one instanced draw for the whole crowd (a man's and a woman's torso come out of the same one), and all the far figures one more.
  Someone standing about rests on one leg with the other knee eased, breathes and looks up and down the street; a planted foot stays where it came down through every change of pace (pressing aim at a jog, a dodge, setting off and stopping) and leaves the ground in a step of its own when he has moved away from it, on the kerb or slope under it, a jogger's hands go back past his hips and forward to his chest, a turn is led by the head, someone knocked down gets up onto both feet, and each person swings his arms, sets his feet and carries himself his own way.
  Who is a woman is settled once, by each person's id: the figure, the voice a shout is in and the fare someone is in a cab all follow it.
  The game builds its road vehicles from original designs, from the compact to the fire engine. The sedan and taxi share a body. Each has a fitted cabin, tinted glass, clearcoat paint and moulded lamp lenses. Dents, broken lamps and wrecks show on the body.
  On a cold start the browser requests everyday vehicles first, then special vehicles and the complete storefront kit. A stalled download falls back after 12 seconds. On a slow connection, the game keeps loading the full artwork while data arrives. After 12 seconds you can choose **Start with reduced detail** to use what has already loaded for this session.
  They wear a grille, a dark panel joining their tail lamps, a valance, door handles, sills and exhausts.
  Up close they carry shut lines round the boot lid, bonnet, doors and bumpers, a bezel round each lamp, roof drip rails and an aerial, round arch lips, painted door mirrors at the foot of the windscreen pillars, and wipers, and a dent bends all of it with the paint.
  Every car wears its own plate characters, and its lenses are its own lamp shapes: head lamps with an amber indicator at the outer end, tail lamps in red, amber and white segments, all lit by the car's lamps (running lights, brake, reverse).
  Cars signal: traffic the turn it will take at the next junction, the player's car (and every car on a multiplayer client) when its steering is held at a junction's pace or it changes lane; a standing car its driver left, or a taxi taking or dropping a fare, shows hazards.
  On High the cars have an interior through the glass (seats with headrests, a dashboard with a cowl, the steering wheel on its column, door cards), lenses with reflectors and ribbed glass behind them, side repeaters, a shade band along the windscreen's top, road dust low on some, and the compact, sports car and cruiser have rounded-off outlines.
  Each kind wears its own wheels: dished alloys on the common cars, a twin-spoke on the sports car and a slotted mag on the muscle car, full hubcaps on the taxi and cruiser, painted steel wheels with a hub and lug nuts on the pickup, vans, bus and trucks, and deep dished rims on the tractor.
  The box vans' backs are two doors between tall lamp clusters; the van has a sliding door and a ribbed roof.
  On High the working vehicles are drawn up close with their own detail.
  The bus has folding doors with a step on the kerb side, sealed windows with sliding vents over seats, grab rails and stanchions, a lit destination sign over the windscreen (and on its side and back) showing one of three routes, mirrors on long arms, roof hatches and an air-conditioning pod, an engine grille, and twinned rear wheels.
  The fire engine has a flat-fronted cab over its engine with a light bar across the roof, a pump panel with gauges and outlets, roller-shutter lockers, a ladder on its roof and red and lime chevrons on its back.
  The ambulance's box body stands behind a van's cab, with warning lights across the box's front, beacons at its corners, a red band and the service's own heart-on-a-hexagon emblem, and windows in its back doors over a ribbed step.
  The riot van has grilles over its windscreen and back windows, a ram bumper, a roof hatch and side steps; the cruisers and the riot van carry low bars of red and blue lenses, and the fire engine's and ambulance's lights flash while they are driven.
  The tractor has curved mudguards, a roof over its cab, a framed grille with weights below it, louvres down its bonnet, a heat shield on its exhaust and a three-point linkage behind.
  Buildings have PBR stone, brick, plaster and metal facades with recessed windows, sills, cornices and coped parapets.
  Doorways stand back behind the shop, lobby and house fronts, and stone piers part the bays of a ground floor under its cornice.
  Hotels run balconies along their floors, some apartment blocks have them at every other window, and many brick blocks have a fire escape down a street wall.
  Houses have lap-boarded gables, barge and fascia boards, chimneys, downpipes, a stone plinth and shutters on their upper windows.
  Brick blocks have stone lintels with keystones or gauged-brick arches over their windows, a sill course under the top floor and a corbel table under the cornice; apartment blocks have moulded hoods and a painted frieze; offices have piers between their bays.
  No window runs into a cornice: a top-floor window sits lower and shorter under it, or the band over the top floor is an attic.
  Downtown towers stand on stone podiums; the blue curtain walls have spandrel bands, the teal ones deep fins on every bay, and every tier of glass that ends over 30 m ends in a louvred plant floor.
  Office and glass towers of eight storeys or more carry a plant penthouse on the roof, and warehouses a glazed roof monitor.
  Lou's and the Spray Shacks have a header over the door with the door rolled up under it, striped jambs, corner columns and clerestory windows; car headlights light the shops' doorways with the pavement.
  Many brick and apartment blocks raise the middle of their street parapet in two steps.
  Roofs carry HVAC units, water tanks, stair housings, antennas, vents, roof gardens and printed billboards. Four landmark towers (an Art Deco crown of setbacks, pinnacles and a ringed spire; a banded glass pyramid with ribbed hips; an open crown of capped pylons and rising fins; a stepped glass wedge with a blade) mark the skyline, and the skyline keeps its outline in the afternoon haze. Shops have 178 storefront designs with rooms behind the glass, signs and awnings, lit at night.
  Ground and water: PBR asphalt with repairs, cracks along the joints and across the lanes, lane wear, grit by the kerb, cast-iron manholes and junction tyre marks, and on High oil where cars wait and park, tar-sealed and alligator cracks, worn paint, gum and stains on the paving, mown stripes in the parks and footprints on the beach; sidewalks with a band of kerbstones, flags of varied tone, buff tactile pads where the crossings land, cast-iron grates round the street trees and grass verges in front of the houses; plazas paver by paver; lawns with colour variation and a frayed edge; beach sand with wind ripples, a wet band and the swash's foam. The sea is lit as water: a dark, greyed open-water body beyond turquoise shallows, and the sky mirrored by Fresnel, so it looks deep under the camera and goes bright and silvery towards the horizon; its ripples come in several scales that calm into a sheen with distance (on High read smoothly however close the camera is, with the sun's light netted on the sand in the shallows), the sun or the moon glitters in a path across them, light glows through the crests, and foam rings the pier and Marina pilings. A rocky foreshore of boulders, wandering out into rocky fingers here and there, runs along the foot of the open coast's sea walls and heaps up against Azur Point's cliffs; the harbour basin and the canal keep their plain quays.
  Modelled street furniture (lamps on a fluted cast base under a swelling luminaire, bevelled benches on cast-iron sides, two-tone bins and hydrants, traffic signals, site signs, deck rails and bollards), leaf-card trees on barked trunks that flare at the root and fork under a crown that stays full at a distance, curved ringed palms with a boot of old frond bases and dead fronds hanging under the crown, trees and lamps drawn with cheaper models past 65 m (back inside 55 m, and nearer through a scope), foliage that sways in the wind on High and Medium, beach and yard dressing (umbrellas, towels, loungers, lifeguard towers, volleyball nets, surfboards; picket fences, mailboxes, shrubs, planters, wheelie bins; leafy shrubs in the street planters of the shop and lobby fronts), and furnished garages at Lou's, the spray shacks and the safehouse.
  Motorbikes and boats are sculpted procedural models: a half-faired sport bike with a finned engine, a silencer under its tail, indicators and a plate, and a scooter, both with lugged tyres, spoked or alloy rims, forks, tanks or body panels, seats and mirrors; eight kinds of boat modelled for the game with planked soles, helms, rails and windscreens, the sailing yacht's boom and sails trimmed to the wind and the rowing boat's oars worked by whoever rows it; a foam ring marks each boat's waterline. Bikes and boats (and their riders) fade in where they appear.
  Modelled guns (slide or receiver, grip, trigger guard, sights, hollow muzzle; magazine, pump, handguard, stock, sight or scope per gun) on the sim's weapon points, chamfered side profiles in two or three tones (a grey steel slide or receiver over black polymer, wood, olive or tan) that read from the aiming camera; the muzzle flash rides the gun's recoil.
  Gunfights on foot: each gun kicks its own way (a pistol snaps up, a shotgun shoves the shoulder, the automatics shudder) and works its slide, pump or bolt, a gun comes up from the hip when drawn, reloads take the magazine to the pouch and back or feed shells, the bat swings round with a follow-through and a throw leaves the hand where the grenade does.
  On High a shaped muzzle flash per gun, spent cases that bounce and lie, smoke off a hot gun, bullet marks by surface and a ring off metal; on every tier impacts by surface (brick, concrete, plaster, glass, metal, wood, asphalt, dirt, leaves) and the camera's kick for your own shots.
  The bat, knife, grenade and molotov are modelled too, in the hand and in flight, and a weapon pickup shows that weapon's own model, at its kind's size, over a ring on the ground.
  Explosions: a volumetric fireball (noise-shaded puffs, HDR core) scaled to the blast that rolls and darkens into smoke, a flash that lights the street, a ring of dust, spark streaks, modelled debris (trailing smoke on High) that settles on the ground, a dense dark smoke plume from burning wrecks, scorch marks draped on the ground (not on the sea), and a burnt (soot, char, bare metal) wreck material for cars, bikes and boats that smoulders a while after its fire.
  Smoke is soft, lit puffs that grow, thin and pale as they rise, overlap into one column (a trail behind a moving car; the one you drive smokes thinner and lower, and thins out between you and it) and lean with the wind; fires have flame tongues, embers and a flickering pool of light on the ground; tyre smoke and the dust off unpaved ground hug the ground in its colour.
  Lighting: the city is lit by a sky HDRI blended with the time-of-day sky (smooth dawn and dusk kept); at night a warm city glow on the sky, a lifted black level so streets read, street lamps that lay a broad, soft pool of their own light on the ground, lamp haze that grows in rain and wet-road reflections in each light's colour, strong at grazing angles and faint under your feet as on real wet asphalt, traffic signals included; a golden sunset; darker garage interiors; ambient occlusion at the foot of walls and contact shadows under people.
- **Day and night.** A day lasts 24 minutes, and a new game starts at five in the afternoon: the first minutes play through the golden hour and the lights come on about the end of the first job.
  The sky has heaped cumulus with grey flat bases and sunlit heads, of every size, drifting over blue air, and cirrus above them; overcast closes it into a mottled lid, rain lowers it with scud and grey shafts, and a storm brings it down dark over the roofs, with forked lightning that stands where the thunder comes from.
  At dusk the clouds take the low sun's colour from below and turn pink after it sets, the horizon warms towards the sun and cools away from it, and the earth's shadow rises in the east; dawn is the same, rosier.
  Stars of different brightness and colour turn overhead with a faint band across them, the moon waxes and wanes day by day, and every player in a room sees the same sky.
  Windows light up building by building through the evening and thin out after midnight, and at night the Ferris wheel lights up and the lighthouse beam sweeps round.
  Each building keeps its own hours: offices light whole floors and empty after the evening, apartment blocks keep a stairwell lit all the way up, rooms glow warm or cool, some dim, some behind a blind half down or drawn curtains, a few flicker with a television.
  The landmark crowns are floodlit, red aircraft beacons pulse on their masts and on the tallest roofs, plant rooms glow faintly through their louvres, and porch lamps, shop doorways and garage doors light the ground in front of them.
  Shops keep their own hours: a café opens at seven and shuts at seven, a pawn shop keeps office hours, the bars open at four in the afternoon and stay lit until about four in the morning, the diner and the bail bondsman never close, and the bank is open from eight to eight.
  About half the shops are lit at 22:30 and one in five after 02:00; an open shop's OPEN sign glows by day and night, and on High many shut ones pull a shutter or a grille down over their glass at night.
- **Weather.** Clear, cloudy, overcast, rain and storm skies change every three game hours (the first day is always clear), with greyer skies, softer shadows, closer fog, lightning in storms, and cars turning their lights on when it gets dark. Rain falls around the camera (but not under roofs, in garages or under the pier), wets and darkens the streets with puddles that dry out after the shower, reflects lamps and car lights in streaks on the road, and fast cars throw up spray. Boats under way leave a foam trail and a spreading V wake that fade over ten seconds, and throw spray off the bow (High and Medium); on High the wash behind the stern boils, and a swimmer's strokes ring the water and trail a small V. Weather is visual only: it does not change grip or traffic.
  When a shower starts, some walkers lift a folded umbrella, open it into the wind and lower it again under cover. Try `RAINDANCE` on East Elm.
  The sea has a swell rolling in from the open sea to the east, about a metre high on a calm day and nearly three in a storm, with the wind's chop on it; on High and Medium the surface itself rises and falls, on Low the swell shows in its light.
  The water stays calm in the harbour basin, the coves and bays, the canal and the Marina, along the quays and under the piers' seaward ends; over Sable Beach the swell shoals into breakers that come in sets, crests bunching up as the water shallows, rear up darkening and break further out over the sandbars than in the rips, then roll in as whitewater; the swash runs up the sand after each one and stays where it was.
  Storms break the crests into whitecaps; calm days do not.
  Boats heave and pitch on the swell, and a speedboat run fast through rough water leaves the crests and slams down in spray; swimmers ride it, and the camera with them.
  Wakes, splashes, rounds and rockets fired into the sea, a car's wading spray and the Gull Regatta's buoys all go on the water as it is drawn.
  The waves are drawn only: under them the sea is flat, so they never push a boat or a swimmer about.
- **Living streets.** Traffic follows its lanes, stops at red lights, yields on left turns (judging a fast player car by when it gets there, not only how near it is), honks, overtakes, steers round cars left empty in the road and backs out of blockages, from about 18 cars around you late at night to 42 at rush hour (14 to 30, as before, with the police after you, on a job against the clock and in multiplayer, which are tuned on those).
  The streets are full where you look: when you drive, the crowd on the pavements and the traffic on your road stream in ahead of you (cars from 170 m out, both ways) and let go behind you, and the city is already going about its day when you start a game, load one or walk out of the hospital or the station.
  People get out of the way of a car you drive at them: above 23 km/h someone in your path notices it 7 to 11 m ahead and dashes clear, for the kerb when they are on a road, and stands there until you have gone by.
  At town speeds everyone steps clear, at 50 km/h some are hit, and flat out nobody makes it.
  While a clock runs (a street run, a fare, a timed mission) the streets are the ones those are tuned on: the old numbers of cars and people, and nobody jumps clear.
  Someone who does jump clear has a word for you, six times in ten ("Use the road!").
  A driver whose car you hit hard may get out to have it out with you with his fists, or run for it, once his car has stopped and yours is no longer coming past his door (he used to step out into the side of a car still passing at 50 km/h, which was a murder charge for a scraped wing); keep moving for six seconds and he lets it go and drives on.
  Push a car along with yours and its driver leans on the horn, and about a second later he brakes, swerves, pulls over or puts his foot down, by his temperament.
  Near gunfire drivers brake, reverse out, turn round, speed off or run for it and leave the door open; the traffic behind keeps out of the street until it is quiet, and those who ran come back for their cars.
  People walking see who is in their way and go by on one side of him; they look at you as you stand there, step aside when you run at them, and have a word for you when you walk into them.
  They do not all do the same when something happens: at shots some run, each his own way, some crouch, some stare first or film it from far off; people stop for a burning car or for somebody lying there, one rings for help and one kneels beside him, and they keep back from the fire.
  Not everyone on the pavement is walking somewhere.
  Passers-by sit down on the benches for a minute or so, up to five in the parks and on the front, one or two to a bench, walking in across the grass to the ones in the middle of the parks and squares; more of the benches are taken at lunchtime in Downtown and Midtown and through the afternoon and the evening in the parks and on the front, and hardly any at night.
  Someone sitting gets up and runs from gunfire, from a car coming at the bench or the bench knocked over, and gets up and walks on when it rains.
  Shot dead there he stays slumped over his knees, and nobody sits down beside him.
  They leave the pavement too: over City Hall's square, where they sit on the pool's edge and take pictures of the towers, down the old distillery's lane, which is livelier in the evening than at noon, round the market hall and over the quays, whose market has sellers and buyers till seven; rain and night empty the quays.
  Two or three stop together on the pavement, out of the walkers' way, face each other for half a minute and go their ways, sooner for a car on the pavement, gunfire or you shoving through; a few stop at the shop windows for a look.
  Others stand with their backs to a wall for a minute, with a cigarette, a phone or neither, and wait at the city's bus stops (a blue sign on a lamp post), looking up the road until a bus calls: it draws in to the kerb, one or two get off and on by its front door, and it drives on (only with you near, and never while a clock runs); a pair on a bench may talk, someone alone there may read his phone, and a few walk along on a call.
  At the docks men work at the open doors of the containers and inside the fenced yards.
  Two who meet on a narrow pavement do not wait for each other for ever: one of them goes on, a companion falls in behind where there is no room for two, and whoever was pushed off the pavement's line comes back to it instead of walking on over the road or the quay.
  At a signalised crossing people wait at the kerb facing over the road and set off a moment after the walk signal comes on, not as one; anyone who would still be on the crossing when the traffic gets its green hurries over at a jog, and some cross late at a jog rather than wait out the lights.
  None of it happens on a mission's characters, the police or the gangs, and none of it starts while a clock runs.
  Pedestrians cross on the walk signal, flee from gunfire and explosions, put their hands up, cower or run at gunpoint, and some fight back, above all the street gangs: Les Requins (teal; Docks and Westside) and Les Faucons (red and gold; Southgate), each with its own cars and turf, shown on the map.
  Walk into their turf with a gun out, or attack one of them, and the whole crew comes for you; now and then the two gangs fight it out where their turfs meet.
  Hit someone or open fire with no police around and a bystander may pull out his phone, and a few seconds later you are wanted unless you knock him down first (killing him is a murder, which is always reported; driving off or scaring him into running does not stop the call); while he calls he is an orange ! on the radar with an arrow over his head.
  Ram another car hard and its driver may jump out to fight you or run for it.
- **Driving.** Twenty-two vehicles: the Pipsqueak compact, Velora sedan, Azur Cab, Nightjar GT sports car, Thunderhoof muscle car, Dustrunner pickup, Breadbox van, Citybus, Patrol Cruiser, Riot Van, an ambulance and a fire truck, the Viper 600 sport bike and the Zippa 50 scooter, the Muskie speedboat and Puffin dinghy, and six more boats (below), and you can steal any road vehicle, even with someone inside.
  **Every boat at a pier is yours to take.** The Beluga motor yacht, the Tern sailing yacht, the Homard lobster boat, the Otter jet ski, the Loon rowing boat and the police's Patrol Launch lie at the Marina, along the Harbourfront, at Cedar Pier, the Marine Works and Lake Collines, and at anchor in Port Basin.
  The small ones are for hire and free; a yacht, a sailing yacht or a lobster boat has an owner, so an officer or a witness who sees you take it reports a stolen boat, and the Patrol Launch counts as stealing a police vehicle.
  The Tern hoists its sails once it is under way: across the wind they nearly double what its engine does, and its 12.6 m mast does not pass under the bridges.
  Bring your boat alongside another and F steps you across to it.
  Boats burn fuel too (the Loon only breakfast): top up with E at the pump of the Marina's, the Harbourfront's, Cedar Pier's or Lake Collines's fuel dock.
  An articulated streetcar runs along the main avenue: ride it from a door of its rear two sections, or take it at the front door and drive it off its rails.
  **Drive from the seat.** In the compact, sedan, sports car, muscle car, pickup, taxi or police cruiser, press V twice from the near chase view to move behind the wheel. Tap R3 on a gamepad.
  Your hands turn the wheel and the needles follow road and engine speed. Each civilian car comes with the previous owner’s station or a silent radio. Press R or Q to change the station, or press J to see the dial. The car remembers your choice, including silence, until you leave that game.
  You can hear rain on the roof and each pass of the wipers. Drive under cover and the blades finish their sweep before parking.
  On Medium and High with hardware acceleration, glance at the wing mirror to see traffic behind you.
  The HUD shows your speed when you look away from the gauges or play in a small window. Damage to the car still shows in the corner.
  Hold C or R3 to look back. Release to return to your seat. Photo Mode opens at your eye and V takes the camera outside.
  The chase camera rides close and low behind the car on a longer lens than you have on foot, and swings after it: the car turns first, so its flank shows in a corner and more of it in a slide, and the view leans and looks a little into the turn.
  With speed it drops, draws back and its lens opens; it falls behind as you pull away, closes up as you brake, knocks over kerbs and in crashes, and passes under shop awnings instead of through them.
  Look round with the mouse or stick and the view is yours for two seconds after you let go, or for as long as you stand still, before it swings back behind.
  Above 90 km/h the edges of the frame streak (not on Low, nor with Camera shake off).
  Your car's tyres let go a little at a time: it runs wide when you turn in too hard, the handbrake or a strong engine swings the tail out, full throttle with the key held in holds the slide and the other key catches it; rain takes about a seventh of the grip.
  The body dives, squats and rolls on its springs, is squashed by a landing and rocks over curbs and rough ground, and your passengers are thrown about with it.
  A crash throws and spins both cars by where they met, and sends off chips of paint, sparks, glass and dust by how hard it was; all four tyres mark the road and smoke as they slide.
  Cars dent, lose their lamps, crack and drop their glass pane by pane, hang and shed bumpers, bonnets and boot lids, are scraped to the metal along walls they spark on, gather dust and mud off the roads until rain or a respray cleans them, catch fire when they land on their roof and blow up, and you can see who is inside through the glass.
  A bike you run into is knocked about and may lose its rider, but a bump at town speeds no longer sets it alight (a scooter at the tail of a queue used to burn from a 29 km/h bump and blow up under your bonnet); it takes a blow of well over 60 km/h to finish one off.
  Headlights come on by themselves in the dark (and under dark skies), and L, or B on a gamepad, switches a vehicle's lamps on or off: on by day they show as running lights, and each vehicle keeps its switch when you get out and back in.
  At night headlights light the road ahead the way a lamp does, adding the same light to a dark county road and to lamp-lit asphalt, so a car's beam under a street lamp reads as lit road, not as a light shining at you.
  Cars wade through the surf off the beach but sink in deep water, where the people in them swim out or drown, and Azur Pier and the Marina deck can be driven onto, and off.
  Seven stunt ramps pay a bonus on your first clean landing at each. Repeats show distance and air time. Try the hay-bale kicker down the corn rows on Hollister Farm or clear the water at Glass Gap. Any six count for full completion.
  Corn falls flat under the bumper and only takes a little speed off a car.
  Drive off Azur Point's cliffs and the car sails into the bay and sinks; jump off on foot from more than 8 m up and you come up swimming with a CLIFF DIVE bonus of $100, once a game day.
  The place for it is the gap in the lookout's rail in front of the lighthouse, where a sign says NO DIVING: there the water is deep right under the edge, while the bluffs to either side stand on a strip of beach.
  The bikes lean into turns, the sport bike pulls wheelies, a hard crash throws the rider off, and bikes ride in traffic, park in the bays and can be stolen like cars.
  Boats wait at the Marina: step aboard from the pier (or climb in from the water) with F, run them on the open sea where they ride the waves; they run aground on the beach, stop at quays, piers and the turbines' towers, and leaving one puts you on the pier or in the water.
- **On foot and in the water.** Jog, sprint and jump (long falls hurt), or hold Z to walk.
  You have some weight on your feet: you move the moment you press, take a step or two to stop, and swing round a turn instead of snapping to it.
  C (or the left stick, pressed) crouches: you go slower and lower, behind walls and parked cars, are a smaller target and shoot steadier, and stay down until you press it again, sprint or jump.
  The camera stands close behind you over your right shoulder on a lens a little longer than the Field of view setting, so you fill about half the frame's height with the street close round you; V steps it back to a wider view on the full setting, and aiming draws it in over the shoulder.
  It keeps up with you at any pace, sprinting opens the lens a little, and it has a little weight as you set off, stop and turn, without bob or roll.
  With a wall or a car behind you the camera draws in toward your shoulder at your own pitch and slides along the wall as you turn the view, aiming or not (the crosshair stays where the drawn view points; the sniper scope is still your eye); getting into or out of a vehicle, it swings round to the chase camera and back.
  Swim in deep water: there is no drowning, but no shooting, weapon switching or getting into cars either.
- **Street runs.** Five repeatable timed courses with a launch countdown, ordered checkpoints, turn directions, bronze/silver/gold medals, cash payouts and saved personal bests. Take the fast avenues of Maple Rush, the long coastal sweep of Coastline Circuit, the tight corners of Dockside Switchback, or the Les Collines Loop through farm country. The bonus run, Harbour Lights, crosses Glass Inlet to Southbank.
  On the water, the Gull Regatta runs from the Marina through Turbine Row and round Smuggler's Isle and the lighthouse (see [The Gull Regatta](#the-gull-regatta)).
- **Combat.** Fists, Pistol, SMG, Shotgun, Assault Rifle and Rocket Launcher, and a Baseball Bat and Combat Knife (combos: the bat floors people, the knife makes them bleed), Grenades and Molotov cocktails (hold right mouse for the throwing arc; grenades bounce and blow 3 s later, molotovs start a spreading fire that sets people and cars alight) and a Sniper Rifle (right mouse for the scope, the wheel zooms), sold at Bang Bang Guns and found around the city.
  Hip fire is quick and loose, while aiming zooms over the shoulder and tightens the spread; hit markers show hits, headshots and kills, and red arcs show where fire is coming from.
  With fists, a bat or a knife you step in on whoever is within three metres ahead of you, and a blow sends them reeling for over half a second, so the next one lands too; a press during a blow is the next blow.
  Two or three blows in a row floor someone, fewer with a run behind the first.
  Some people push and hit back, some cower, and most run once they have their feet under them; hold aim with your fists to block what comes from ahead.
  In a gunfight the police and the gangs work from cover: behind parked cars, their own cruisers and the corners of buildings, a few of them taking aim while the others fire over the top, move up, go round your side, reload or fall back hurt, and they call out to each other as they do.
  Their aim settles on you while you stand still in the open, and running, rolling, cover and a hit throw it off.
  **Take cover** with X beside a wall or a car: aim to lean out or come up, fire without aiming to shoot blind over the top or round the end, and press X again, sprint or walk away to leave.
  Jump while you aim and move to **roll**.
  A hit shows where it landed: a shot arm drops, a shot leg gives way and limps for a while, a shotgun up close throws a man down.
  Body armor, jab-jab-hook punch combos, drive-bys with the pistol or SMG, and explosions that throw people and cars and set off damaged or light cars nearby.
  The dead drop their cash, and the police helicopter can be shot down.
- **Wanted level.** Five stars.
  Crimes like carjacking, assault and gunfire count only when the police see them, and so does killing a gang member or an armed mission guard, while murdering anyone else, attacks on the police and explosions are always reported.
  Patrol cars, pursuit units that from two stars cut you off from ahead and shoot from their windows, SWAT Riot Vans from four stars, and a helicopter from three that loses you behind buildings, under bridges and roofs, and at night sees little beyond its spotlight.
  From three stars the harbour police come after you on the water.
  When they lose you, officers on foot search in pairs from where you were last seen, alleys and corners first; the search area is on the radar.
  They look for the clothes and the car they saw: in others, an officer has to come close and look twice, and longer if you walk on calmly with empty hands or drive like everybody else.
  On the city's bent streets a unit is sent by the drive it has before it, not by the straight distance: out of your sight, usually 170 to 280 m by road, so the first officer is with you after about 12 seconds in the median.
  Officers arrest you when they reach you on foot while you are not running, or beside your car once it has stopped, and from two stars they shoot on sight (at any level once you attack one of them); a DISPATCH line on the HUD narrates the chase.
  Stop the car and keep your gun down, and they hold their fire: two come up to its doors, the rest cover them from behind their own, and a few seconds later you are BUSTED.
  In free roam one cruiser patrols the neighbourhood. Routine dispatch sends up to one crew at one star and two crews at two stars. Their shots and rams hurt less at those levels, they give up the search sooner, and an officer at your side takes longer to arrest you.
  From three stars the police also set up roadblocks ahead of you with spike strips; burst tyres slow you down and make the car slide.
  To lose them, break line of sight (behind buildings, or, from officers chasing you on foot, over the crest of Hillcrest Green's hill) and get out of the red search area on the radar (or hide inside it for longer) until the evade bar fills, or pay a Spray Shack $100 a star for a respray, if the police don't see you drive in.
  Losing three stars or more pays $500 a star ("You lost the cops. Getaway: $1,500."), for stars your own crimes earned outside a mission: not for a chase a mission ran during or pinned stars on, not for one COPMAGNET or the debug tools began or raised, and not for a respray, a bust or a death.
  In Hollister Farm's corn maze, and in the corn and the sunflowers of Les Collines County's farms, officers spot you only within 10 m and the helicopter only from almost overhead, and in a farm's barn it can't see you at all; a car drags through the tall crops, and a cow you hit slows it hard.
  BUSTED costs bail ($100 plus $150 a star) and, from two stars, your guns (unless you have vigilante level 5); WASTED costs a hospital bill ($100 plus $100 a star) and your armor.
  From the Crown Range west you come back in Southbank, at its clinic or the Harbour Police.
  A first-time hint says why the first star came (an officer saw it, a witness phoned it in, or it is a crime always reported), and another at two stars that officers now shoot and a bust costs your guns (not shown once vigilante level 5 keeps them).
- **Story.** You are Kai Navarro, just out after six years inside, and a new game opens with the bus that brings you back and a call from Mama Lou (11 seconds; Space, E, F or a click ends it at once).
  The first car worth stealing comes to you: Walt pulls up at the kerb, turns his back to ring a bell, runs after his car when you take it, and then rings it three times about the birthday cake on the back seat (any other car does too, without him). For it Mama Lou gives you the keys of your own old truck, six years under a sheet beside her garage: from then on it stands by the safehouse, keeps its paint and mods, and is back there when you leave it far behind or wreck it.
  **Not One Postcard** starts after Wheels. When Lou calls about a book on East Elm, follow the orange envelope west through Les Collines, the Crown Range and Cedar Harbour to Mount Kestrel.
  On foot, open the phone with Tab or D-pad right and pick **Not One Postcard** to read what you found, pause directions or pick up the trail on an older save.
  Contacts go on phoning meanwhile: pick up, or ring them yourself, and the trail waits while the route leads to their job.
  Use left and right to browse, then Enter or A to turn a card over. Each find is saved. Taking a job puts the trail on hold until you finish.
  On Nell’s round, stop at the slot on foot or on a bike and press E or D-pad up. The three letters pay $300, with another $200 for finishing in 100 seconds. Take as long as you like.
  This story runs alongside the jobs below. It leaves your completion percentage alone.
  Twelve missions in two chapters, and one beside them. Chapter 1: Wheels, Hot Delivery and Repo Man for Lou, then Loose Lips, Heatwave and The Big Score for Dex Moreau, the last a raid on the First Azur Bank: a gun drawn in the hall, the manager and his key, twenty seconds for the vault, a teller who goes for the alarm unless you point the gun that way, the money in ten loads, and out by the back door to a car in the loading bay while the police are at the front; Hot Delivery, Repo Man and Heatwave pit you against the Requins. In Loose Lips the informant gives up once his car is done for: shoot him, or stop a car beside him, let him in and put him on a bus out of town. Both pay, Dex and the news know the difference, and it comes back at the very end. What is in Heatwave's three vans goes up over the city when they burn, and the last one loses its load at whoever chases it.
  The Angel's Share is Lou's own, once Loose Lips is done: at the foot of the tower she sends you by night over the harbour for a cask her first husband buried on Halfmoon Island.
  There are two boats: the patrol hears the Muskie from 180 m off and comes to look, though in open water the Muskie outruns it; the Puffin it has to see, in its searchlight or by the wake close by.
  A riddle says where to dig. The cask is worth $4,000 to Lou in the distillery's lane, or $8,000 at the castle, which the Requins hold, and she remembers which it was.
  The Big Score ends with CHAPTER 1 COMPLETE and a pointer to Vera Salgado, who has work at Hotel Salgado in Southgate (the lime V on the map).
  Chapter 2 for Vera: Shadow Play (tail a courier without being seen, and see who takes the envelope), Room Service (hold the hotel against three waves), Showroom Condition (steal a yellow Nightjar GT, with its owner asleep in it, who has something to say about every knock and every clean stretch; under 70% condition pays half), Off the Road (drive out to the Collines Highway, meet two cars coming the other way and ram them off it, the second with the sergeant himself in the back), Rush Hour (three runners with an envelope each and the banks about to close: one is being beaten up on the pavement, one cannot pay at the Midtown Diner's counter, and one sits in a bus that does not stop; after closing time the envelopes are worth half) and Last Call, the finale: an alarm holds three stars on you all the way out through Coyote Pass. On the way Mama Lou pulls a bus across the Maple Causeway behind you, which stops whoever is after you, and Dex waits by the highway with a crate of fireworks for the police helicopter: keep it over him for four seconds and it turns for home. Then come the sheriff's roadblock, losing the police in Les Collines Valley, and an evening drive to the lake, where the three of them are waiting with the page of the ledger that is about you. They pay $7,000 to $15,000.
  The contacts are the pink L, the teal D and, once The Big Score is done, the lime V on the radar, shown while they have a job for you; a failed mission can be retried with E within 20 seconds, or later from the pause menu, on foot or in a vehicle, as long as you are not wanted or on a rampage; Heatwave (at each burnt van), The Big Score and Chapter 2's missions have checkpoints.
  Mama Lou, Dex and Vera are there in person, each at their own place whenever they are not needed elsewhere: they turn to you, talk with their hands, put them up if you point a gun at them, duck when shots fall and have something to say about being walked into, and nothing can kill them.
  The first job with each, and every hand-over of a car, plays as a short scene with cuts between a wide view, his shoulder and their face, 15 seconds at the most: E goes on to the next line, Space ends it. There is none while you are chased, were just hurt or sit in a car; the lines are then said as you go.
  On the drives of Lou's three jobs she calls about what is going on (a crash, the police, a car that follows you, the last street before the place), and something is met on the road in each: a pile-up, a patrol car, one of the Requins' cars.
  The guns a contact hands out are a loan: when the mission ends, passed or failed, he takes back what is left of his rounds (rounds you fire from a lent gun come out of his first) and a gun you did not own before; what you had, bought or found stays yours, and so does the armor.
  A gun shop sells a gun you hold only on loan at its full price, and it is yours from then on.
  Once the story is done a hint says so, and STATS' "Still to do" row lists what is left of the checklist beyond the story.
- **Phone.** Tab (D-pad right) opens the phone: contacts call when they have work and route your GPS to them (a call never starts a mission by itself; walk into the marker and press E), but not while you stand at their door: then they say it themselves; Texts keep mission rewards and payouts, and Azur Cab picks you up and drives you to your map waypoint for a small fare (refused while wanted, in a vehicle or during a mission; press F to get out early at no charge).
- **Properties.** Look for the illuminated 7 across from the blue house on Maple. Buy the garage for $15,000 to store four cars with their paint and upgrades.
  The Pier Arcade costs $10,000 and earns $1,500 a game day. Pick up as many as five days of earnings at the safehouse. Time skipped in hospital or jail earns nothing.
  Azur Customs in east Midtown (purple C) sells engine, brake and tyre upgrades and paint. Only cars stored in the garage keep those upgrades across saves.
- **Side content.** Taxi fares in an Azur Cab: steal one and people at the curb wave you down, even with the star the theft gets you (pull up beside them; they get in and tell you where to), or stop and press T for a fare across town.
  Vigilante jobs in a police vehicle (press T), paramedic jobs in an ambulance (Saint-Azur General) and firefighter jobs in the fire truck (SAFD Station 1 by SAPD Central; hold fire to use the water cannon), each with levels (a level's pay grows up to level 5 and holds there) and a lasting perk at level 5: vigilante, a bust no longer takes your guns; paramedic, 150 maximum health; firefighter, fire no longer hurts you (announced when earned and listed in STATS), Azur Express courier runs from First Azur Bank in any car or on a bike (press T there), Lou's export list at her garage (ship 8 listed cars at the docks crane), a $5 ride on AzurLink (E at the foot of a station's stairs waits for the train, whose sign counts down to it; the camera rides beside the train, and F skips to the far station), three gang rampages, twenty hidden packages ($25,000 for finding them all), forty pumpkins to smash at Hollister Farm ($2,000 for the set), twenty scarecrows to knock down across Les Collines County's farms ($3,000 for the set), cows to tip at night (E beside a sleeping one between 21:00 and 05:00; they are all back on their feet at 06:00), twelve epitaphs to read at Eternal Rest Cemetery (E at a glinting headstone), unique stunt jumps, health, armor and weapon pickups, and two Bang Bang Guns stores with the seller behind the counter (from the Pistol at $250 to the Rocket Launcher at $8,000, Body Armor $300, First Aid $80).
- **Shops.** Twelve shops in the city have a room to walk into, marked on the map: delis, liquor stores, diners, a bar, a clothes shop and the gun shops.
  E at a shelf or a fridge buys a snack or a drink that restores health, E at a diner's stool sits you down to eat, at the bar's to drink, and the clothes shop sells eight outfits, which you keep.
  Point a gun at the clerk and they put their hands up and empty the till into a bag while you watch the door; walking up and taking it sets off the alarm and brings two stars (the police come in for whoever stays), and now and then the clerk reaches for a gun instead. A robbed shop shuts for a while and stays wary after.
  A diner's till has dinner orders to carry out (three plates, the hotter the bigger the tip), and a gun shop's seller knows of a till worth emptying, which pays double once the police are lost.
- **The flat.** The door by the safehouse's marker opens: walk in to what Kai left behind six years ago.
  E at the bed sleeps six hours, heals you and asks for a slot to save in (no sleep while wanted, on a mission or on a rampage); E at the wardrobe puts on the next outfit you own, E at the radio tunes it, and Lou has left a note on the fridge.
  Eight jobs of the story each leave something there. The marker outside still saves without going in.
- **The bank.** First Azur Bank downtown has a hall to walk into from eight to eight, and a vault.
  Draw a gun and the customers get down; the guard draws too unless he is the first one aimed at, and a teller soon reaches for the alarm, which a gun on them stops.
  The tills give a few hundred dollars each. The vault opens 60 s after its time lock is started, or 30 s after the manager uses his key, and holds ten loads of $1,000, three seconds each.
  The police pull up before the front and wait behind their car doors until the fifth load, call to you by loudhailer and try the door now and then; after that they come in, and soon after close one end of the alley behind, where the EXIT signs lead.
  The bank then stays taped shut for three days. It can only be robbed in single player.
- **Radio and sound.** Civilian cars have individual station preferences. About seven out of ten start on music. The rest play talk or start quiet. Retune with R and Q or choose a station with J. On a gamepad, use D-pad right and left or open Car Radio from Pause. A car remembers your choice, including RADIO OFF, for the rest of that game. The radio in the flat has a separate dial.
  For music without DJ breaks, try BREAKWATER 93.7 for indie rock or NACRE 101.9 for jazz. Each plays four original instrumental recordings on a continuous rotation. The dial follows the broadcast as you change cars. Muting music or skimming past a station skips the download.
  The game generates music live on twelve stations. Tune NEON DRIVE 88.7 for synthwave, VELVET 89.9 for lounge, DOCKSIDE DUB 92.3 for dub, 月光電台 95.3 for city pop, PULSE 96.1 for house, COYOTE 97.7 for outlaw country, RIVAGE 98.9 for French electro, WIPEOUT 99.5 for surf rock, 海風電台 100.7 for Cantonese pop, BOOM BAP 101.3 for hip-hop, BREAKNECK 102.7 for drum and bass and PIXEL 103.9 for chiptune.
  Max hosts Rivage in French. 阿晴 broadcasts from 海風 in Cantonese. 小月 and her producer 阿凱 keep the night owls of Saint-Azur company in Mandarin on 月光電台. Both Chinese stations display song titles in Traditional Chinese using the game's bundled font.
  Each of these twelve stations rotates six named hits by its own fictional artists between endless deep cuts, and the HUD names the song on air under the station.
  Over some intros the DJ talks, with the music ducked under the voice: a station ident, banter, a hit announced so the last word lands on the downbeat, the last hit back-announced, or a line for the night, the rain, a chase or the moment you lose the cops.
  Up the dial from there, the talk stations: AZUR TALK 104.5 runs Chet Bramble's talk show (his rants, callers, Dolores Vance's newsdesk and Skip's traffic from the Skycopter), and SAPR 107.3 is calm public radio, with Reginald Ashcombe-Pryce reviewing the city as fine art, Pru's Garden Line, a pledge drive that never ends and Harbor Lights, a noir serial aired a chapter at a time over the rain, which finally solves the case of the rubber ducks.
  On the AM band, THE BOWL 1090 AM, narrow and hissy, has Big Ron Tackett on the hopeless Saint-Azur Gulls, Sal from Southgate on the phone every night and Nate Pruitt's injury report, and STATIC 1260 AM, where it's always 3 AM, has Lyle Truett's theories about the places you drive past, Gary from the Westside in the field and the Signal read out between calls; RADIO OFF is the last stop, and tuning in shows the station's name and a one-line tag.
  Every talk station is live whether or not you listen, with spoken idents over its own jingle and parody ad breaks that suit it: Morty Fenwick's campaign goes on from one break to the next, the fine print races by, and Azur Cab, Saint-Azur General and Azur Express are hiring.
  AZUR TALK's newsdesk reports on you: after one of Chet's pieces, Dolores Vance breaks in with your chases of two stars or more (where they started and ended, a police helicopter that did not make it home, whether you got away), a car you drove into the water, a pile of burnt cars, and each mission you pass, with a follow-up a game day later; a story airs at most twice.
  Her forecast reads the weather's own schedule, so it comes true: the sky now, the next change today and tomorrow's, then "as promised" when the change arrives while you listen (under Always clear, City Hall has banned weather).
  Songs have an intro, verses, a bridge and an outro with fills, and each station drives harder in its own way while you are wanted, then calms down after: WIPEOUT's tom groove takes over, DOCKSIDE DUB turns to steppers, VELVET's band panics into double-time swing, COYOTE breaks into banjo rolls and PIXEL plays the boss battle.
  The police dispatcher reads each dispatch line over the scanner; sirens drop in pitch as they pass (Doppler); gunfire echoes by district, ringing on between downtown towers and hardly at all on the open beach.
  Mama Lou, Dex and Vera speak every line of their missions, and their calls come down a phone line; officers shout at you to freeze, a cruiser's loudspeaker orders you to pull over, and people in the street say hello, yell after their stolen car, curse a driver who rams them and call for help.
  An ambience of city hum, traffic, surf, gulls, birds by day and crickets at night, the cemetery chapel's bell tolling twelve at noon and midnight, an engine voice for every kind of vehicle, music that ducks under dialogue and nearby explosions, and the world muffled inside a car.
  AzurLink rumbles, whines and whooshes over the bridges, rising in pitch as it comes and falling as it goes, and a station's loudspeaker announces each departure to anyone at the foot of its stairs.
  Tyres squeal in wandering bands of noise when they slide (lower and choppier braking straight, a chirp off the line in a strong car, only a scrub on sand and grass); crashes thud, crunch and ring, breaking glass on hard hits; scrapes grind; explosions crack, roar and rumble on with debris pattering down; sirens sound through a horn speaker.
- **HUD, map and saves.** A radar that turns with the camera, with a road-following GPS route to your waypoint, the objective or the contact who has work, and the police, the helicopter and the search area on the radar and the map while you are wanted.
  A card above the radar gives the bearing and distance to the same place: a panel for your waypoint, a mission's or a job's next stop (only the way and the distance while the objective line at the bottom names the place), and a lighter panel for the contact who has work, which steps aside while you stand on that contact's marker.
  A new player, who has passed no mission yet, is also told at the bottom of the screen where the story starts ("Mama Lou has work: find the L on your radar") as a game starts without Lou's call (or with it called off) and after respawning, after a street run started from the title once the run is over, and the card steps aside while that line says it; after the first mission the card says it alone, and a contact with new work calls.
  Nothing stands on the player or his car at either camera distance: the help box, the prompt (or a contact's offer card) and an incoming call stack at the top left under the district's name, and the objective line stands at the bottom centre under his feet, with a line of dialogue on top of it.
  A title card stands above his head; where the top-left column reaches down beside it, it keeps beside the column or goes below it, and only where it fits nowhere does the column step aside while it is up.
  The job key's offer ("Press T to start a street run", or the taxi's and other side jobs') stands in the prompt's place under any message or hint, and waits only for a title card.
  The HUD keeps to what the moment needs: the keys at the bottom right come up when a game starts, when you get in or out of a vehicle and when you respawn, and fade after eight seconds counted only while no message, line of dialogue or menu is up (F to skip a train ride stays; a swimmer is offered no sprint and no car, a passenger only the door and the map), the district's name comes up at the top left for a few seconds as you enter it, the stars appear with the first one, a mission's clock reads large under them, the police dispatcher's lines read in a panel of their own under the cluster, health is the bar in the top-right cluster (no longer also a ring round the radar), and the drive panel shows speed and condition, the vehicle's name flashing up whenever you are seated in another.
  Prompts and first-time hints drawn for your keyboard layout or gamepad (each shown once, never over dialogue or on a clock: the first gun shop you pass with money, a Spray Shack while wanted, the safehouse garage once you can afford it, a job vehicle's T key, a contact's lent gun), a full-screen map with district names, a waypoint you can set, a legend that names every kind of icon on the map, drawn as the map draws it, under seven categories you can switch off (missions, shops, places, properties grey for sale and green owned, gang turf, collectibles, and the cyan marks of the jobs, the Gull Regatta, the Hill Climb and the Gravel Gulch scramble), the icon under the pointer named as you point at it, a completion checklist (story per contact, collectibles, activities, properties), and a STATS screen with a game completion percentage (see [Completion](#completion)).
  Three save slots in the browser: save at the safehouse with E, at its marker or at the bed inside, which asks for a slot (not while wanted, on a mission or on a rampage), plus an autosave after every mission passed. A slot with a save asks before it is replaced; CONTINUE asks which slot to load; autosaves go to the slot the game was loaded from or last saved to, a new game autosaves into the first empty slot, and with all three full it does not autosave until you save at the safehouse. A save from an earlier version moves into slot 1 on first start.
- **Multiplayer (optional).** Free roam for up to 8 players per room on your own machine or LAN, with a small Node server you run yourself: each player with his own wanted level, police and side jobs in a shared city. Single player stays the default and needs no server; see [Multiplayer](#multiplayer-optional).

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/night-chase.jpg" alt="At night on a downtown avenue, a police cruiser with its light bar flashing red pulls level with the player's green sports car at 111 km/h, with three stars on the wanted meter"><br>Three stars after dark: a cruiser pulls level on a downtown avenue.</td>
    <td width="50%" valign="top"><img src="docs/screenshots/combat.jpg" alt="The player lowers an assault rifle at a street corner as a police cruiser blows up in front of a shop and another one stops behind it, at four stars"><br>Four stars, and one Patrol Cruiser fewer.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/countryside.jpg" alt="A white sports car at 170 km/h on the highway through Les Collines County, past fields edged with brush, with wind turbines in the haze ahead"><br>Out on the highway through Les Collines County.</td>
    <td width="50%" valign="top"><img src="docs/screenshots/beach.jpg" alt="The player runs along Azur Pier under the Ferris wheel, with Sable Beach, the skyline and the Halcyon Tower across the water"><br>Azur Pier and its Ferris wheel, with the skyline and the Halcyon Tower behind.</td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/map.jpg" width="50%" alt="The full-screen map of Saint-Azur: the city on its bay with its bent streets, the islands off its south shore, Les Collines County across the sound, and district names, markers and a legend"><br>The full-screen map: the city, its islands and the county across the sound.</td>
  </tr>
</table>

## Street runs

Choose **STREET RUN** on the title screen and select a course to launch in a Nightjar GT. The picker shows the route, medal times, prize and your best time. Existing saved money, story progress and personal bests carry over.

**Harbour Lights** starts under the red lanterns in Cedar Harbour. Brake early for the left hairpin, follow Inlet Street past the steam clock and swing around the pier. Cross Orca Bridge to Southbank, then come back along Kingsway past Tideglass. This bonus lap has its own payout and saved time. The four original medals still cover the Street Run checklist.
During free roam, press **T** (D-pad down) in an ordinary road car to enter the nearest course. Finish any mission and lose the cops first; taxis and police vehicles keep their own jobs.

Follow the GPS route and stop inside the start gate. The car lines up for a three-second countdown; hold W or RT to launch at GO.
Pass every glowing checkpoint in order, using the turn direction above the radar and the route to prepare for corners. The clock shows your next medal target, and the last gate is the finish line.
During a run the next two junctions with traffic lights on the course hold green for you: cross traffic waits at red and pedestrians stay off your road. Each gate covers the whole junction, so a tight line through a corner still counts.

| Course | Start area | Gold | Silver | Bronze | Gold payout |
| --- | --- | --- | --- | --- | --- |
| Maple Rush | Azur Ave / Maple Ave | 1:00 | 1:16 | 1:43 | $1,000 |
| Coastline Circuit | Sunset Ave / Maple Ave | 1:10 | 1:32 | 2:04 | $1,400 |
| Dockside Switchback | Bellevue Ave / Southgate Ave | 0:58 | 1:14 | 1:41 | $1,250 |
| Les Collines Loop | Bellevue Ave / Maple Ave | 2:33 | 3:16 | 4:27 | $2,200 |
| Harbour Lights (bonus) | Pender St / Fir St | 3:45 | 4:35 | 6:00 | $2,400 |

Silver pays 70% of the gold prize and bronze pays 45%, each medal once per course: a finish pays its medal's prize less the best medal's already paid ("Gold: $1,000" the first time, "Gold again" after, a silver after a bronze the difference), and the start shows what is left to win.
Every successful finish saves your personal best; slower replays retain your faster record.
The courses loop back to their starts, so press T after a finish to line up again. Drive to another start area to enter its nearest course, or choose it from the title screen.
Press T during a run to cancel. Running out of time, leaving the car, or losing it to a wreck ends the attempt without a payout.

### The Gull Regatta

In a boat at the Marina, press **T** (D-pad down), stop in the start gate east of the Marina's deck and wait out the countdown.
Then pass fourteen buoy gates in order: north up the coast past the end of Azur Pier, a slalom through Turbine Row, once round Smuggler's Isle and round the lighthouse on Azur Point, and back down the coast to the Marina, about two minutes in a Muskie.
The next gate's buoys stand out larger with a marker between them, and the map and the radar draw the rest of the course.

| Course | Start | Gold | Silver | Bronze | Gold payout |
| --- | --- | --- | --- | --- | --- |
| Gull Regatta | Marina | 2:11 | 2:35 | 3:19 | $1,500 |

Silver pays 70% and bronze 45%, each medal once (a better medal pays the difference), the best lap is saved (STATS) and a medal ticks the checklist.
T cancels; running out of time or leaving the boat ends it without a payout.
It is single player only.

### The Coyote Ridge Hill Climb

In any road vehicle at the foot of the fire road, the gravel turn-off on the Collines Highway's west leg in Les Collines County, press **T** (D-pad down), stop in the foot gate and wait out the countdown.
Then pass six gates in order round the switchbacks and up the crest to Lookout Point, about 15 seconds in a Nightjar GT.

| Course | Start | Gold | Silver | Bronze | Gold payout |
| --- | --- | --- | --- | --- | --- |
| Coyote Ridge Hill Climb | Fire road foot gate | 0:15.7 | 0:18.7 | 0:23.9 | $1,000 |

Silver pays 70% and bronze 45%, each medal once (a better medal pays the difference), the best run is saved (STATS) and a medal ticks the checklist.
T cancels; running out of time or leaving the vehicle ends it without a payout.
It is single player only.

### Gravel Gulch

At Gravel Gulch's gate on its north straight (a dirt drive leads in from the Collines Highway), press **T** in anything with wheels, stop in the start box and wait out the countdown.
Then ride two laps of the 1.1 km dirt track, through its nine flag gates each lap, one at each turn's apex and one on the start line: six whoops down its east side, a hairpin loop up its middle and two tabletops up its west side, a little over two minutes on a Viper 600.

| Course | Start | Gold | Silver | Bronze | Gold payout |
| --- | --- | --- | --- | --- | --- |
| Gravel Gulch scramble | Gravel Gulch gate | 2:16 | 2:42 | 3:28 | $1,500 |

Silver pays 70% and bronze 45%, each medal once (a better medal pays the difference), the best time is saved (STATS) and a medal ticks the checklist.
The whoops and the tabletops throw you, but they are no stunt jumps.
T cancels; running out of time or leaving your vehicle ends it without a payout.
It is single player only.

## Completion

The STATS screen's completion percentage is made of these shares; a row's own total counts only within its share, so each job, medal or property row weighs the same as the others in its line.

| Share | What counts |
| --- | --- |
| 40% | Story missions, all contacts together |
| 15% | Hidden packages |
| 10% | Any six unique stunt jumps |
| 10% | Rampages |
| 5% | Taxi fares (to 10), vigilante level 5, Street Run medals |
| 10% | Paramedic level 5, firefighter level 5, the Gull Regatta, Hill Climb and Gravel Gulch medals, a courier run, Lou's export list |
| 10% | The safehouse garage and the Pier Arcade |

The pumpkins, scarecrows and epitaphs are on the checklist only.

## Cheats

Type a code during play: no Enter, any mix of upper and lower case, each letter within 1.5 seconds of the one before.
A message confirms it ("Cheat activated", "Cheat: god mode on" and "Cheat: god mode off" for IMMORTAL, or the new weather for RAINDANCE).
The first letters of a code may briefly do their usual job (M opens the map, F gets you out of your car), and the game undoes that once the code is complete.

| Code | Effect |
| --- | --- |
| `CHILLOUT` | Clears the wanted level, but not below the stars a mission fixes (the bank alarm in The Big Score) |
| `GUNSGALORE` | Gives you the Pistol, SMG, Shotgun, Assault Rifle and Rocket Launcher if you lack them and adds 300 rounds to each, every time you type it |
| `FIXMYRIDE` | Repairs the vehicle you are in or, on foot, the nearest one within 30 m that you were the last to drive: full health, fire out, back on its wheels |
| `IMMORTAL` | God mode on or off: no damage to you, or to your vehicle while you drive it; you can still be BUSTED |
| `MONEYTREE` | Adds $50,000 |
| `SUNSET` | Sets the clock to 18:18 |
| `NIGHTOWL` | Sets the clock to 23:00 |
| `SPAWNSPORTS` | An empty Nightjar GT about 6 m ahead of you, if there is room for one within 20 m |
| `COPMAGNET` | Two more wanted stars, up to five |
| `RAINDANCE` | Steps the weather: rain, storm, overcast, clear, then back to the forecast (not saved) |

## Settings and graphics quality

SETTINGS is on the title screen and in the pause menu.
Changes apply at once and are stored in the browser (`localStorage` key `gta7.settings.v1`); the three save slots are stored in the browser too (`gta7.save.slot1` to `gta7.save.slot3`, with the last slot used in `gta7.saves.v1`). A single save from an earlier version (`gta7.save.v1`) is moved into the first empty slot the first time the slots are read, byte for byte, and still loads with all its progress.
The map's legend toggles are remembered with the settings.

| Setting | Range | Default |
| --- | --- | --- |
| Graphics quality | Auto, Low, Medium, High | Auto |
| Master volume, Music (radio), Sound effects | 0–100% each | 80%, 60%, 85% |
| Mouse sensitivity (the right stick too) | 0.20–3.00 | 1.00 |
| Field of view (in a vehicle 10° under it at rest, opening by 17° at speed; narrower when aiming) | 55–90° | 68° |
| Invert look Y (mouse and right stick) | On / Off | Off |
| Tutorial hints (first-time hints) | On / Off | On |
| Weather (Always clear ramps the sky to clear and keeps it so) | Dynamic, Always clear | Dynamic |
| Lightning flashes (off: storms keep their rain and lightning events, without the sky and light flash) | On / Off | On |
| Resolution scale | 50–100% | 100% |
| FPS cap | 30, 60, Unlimited | Unlimited |
| FPS monitor (average delivered FPS and 95th percentile frame time over two seconds of play) | On / Off | Off |
| Subtitle size | Small, Normal, Large | Normal |
| Camera shake (off: also no speed rumble, no kerb knocks, no shake on rough ground, no lean in turns and no speed blur) | On / Off | On |
| Reduced motion (the driving camera stays close behind: no swing in turns, no surge, no widening lens; in-person scenes hold still) | On / Off | the system's setting |
| Key bindings | rebind any keyboard action (a key another action uses is refused, naming it; arrows, Esc, Enter, Backspace, right Shift, number keys and +/- keep their jobs); RESET TO DEFAULTS | |
| DELETE SAVE | deletes one slot, asks first | |

**Auto** picks a tier once per page load from the GPU, and the row shows its choice, such as AUTO (HIGH).
It picks High on discrete GPUs (laptop ones included) and on Apple M-series Pro, Max and Ultra chips, Medium on other integrated GPUs (GeForce MX laptop chips count as integrated), on phone and tablet GPUs and on any GPU it does not recognize, and Low on software renderers and on integrated GPUs driving very large screens (where Medium would draw more than 3.5 million pixels, such as 3440x1440, or 3840x2160 at 100% scaling).

| | High | Medium | Low |
| --- | --- | --- | --- |
| Resolution | full, pixel ratio up to 1.5, capped at 2560×1440 pixels by area | 85%, high-DPI ignored | 75%, high-DPI ignored |
| Anti-aliasing | 4x MSAA | 4x MSAA | FXAA |
| Time-of-day colour grade and vignette | on | on | on |
| Sun shadows | 2048 map | 1024 map | off |
| Bloom | on | on | off |
| Contact shadows on streets and vehicles | on | off | off |
| Building facades (recessed windows, sills, shop interiors) | full depth | full depth | flat |
| Shop and lobby rooms behind the glass | drawn by kind (shelves, machines, a counter, a lit ceiling), shutters at night, wear, street numbers | painted, with depth | flat |
| Texture filtering on the ground / on facades | 16x / 8x anisotropic | 8x / 4x | 4x / 2x |
| Foliage sways in the wind | yes | yes | still |
| Nearby street lamps illuminate cars and facades | six pooled lights | off | off |
| Dynamic lights (sirens, muzzle flashes, explosions) | all | two, shared | none |
| Your headlight beam at night | on | on | off |
| Headlights light the road at night (the eight nearest cars, yours included) | yes | yes | yes |
| Rain streaks around the camera | 6,000 | 3,500 | 1,500 |
| Wet streets | puddles and ripples | puddles and ripples | darker and glossier |
| Tyre spray on wet roads | on | on | off |
| Boat wake and bow spray | on | on | off |
| Sea waves (swell, chop and breakers) | the surface rises and falls | the surface rises and falls (out to 130 m) | in the lighting |
| Sea up close (ripples read smoothly, sun on the shallows' sand, boiling wash, swimmers' ripples) | yes | no | no |
| Traffic, pedestrians | 100%, 100% | 80%, 70% | 65%, 55% |
| Ambient cars drawn | all | all | within 150 m |

Cars beyond about 40 m use a lighter far version on every tier. High computes contact shadows at half resolution from the scene’s depth buffer. They stay visible at driving speed and through fast camera turns, fading with distance out to 110 m.
Cars are the new models on every tier.
Software renderers draw flat facades, the procedural ground maps without anisotropic filtering and still foliage, and keep the analytic hemisphere fill with no grade lift and no garage or wall darkening; [graphics notes](docs/graphics.md) has the per-tier lighting table ("Lighting and sky") and the full per-tier summary.
Colors are the same on every tier; Low loses the bloom, the shadows and some of the sky's detail. Head, tail, brake and reverse lamps glow at night (and in dark weather) on every tier, wet roads reflect them in streaks, and the shallows, surf and quay foam are drawn on every tier.
Everything applies at once except MSAA, which changes after a reload (the Settings screen says so); Low's FXAA follows the tier at once. So a page started on Low and switched to Medium or High has no anti-aliasing until you reload. Software renderers get neither anti-aliasing nor the colour grade.
A lower tier's traffic and pedestrian numbers take effect as cars and people come and go: nobody is removed on the spot.

If the graphics driver resets, the game pauses behind "Graphics reset - restoring..." and returns to the pause menu once WebGL is back; choose RESUME to carry on.
If it has not come back after 10 seconds, the notice offers RELOAD.

## Known issues

All of these are minor; the most noticeable come first.

**Camera**

- With your back right against a wall the camera has no room behind you: it stands at your shoulder and you fade out near the lens until you step away or turn the view.
- Switching camera distance during a fast turn right against the corner of a pier can still pull the view in abruptly.

**Traffic and driving**

- Traffic cannot squeeze between two cars left less than about a car and a half apart on opposite sides of a narrow street, and queues there honking while you stay nearby; move one of the cars or drive off.
- When a car overtaking one left in the road meets oncoming traffic, the drivers can spend half a minute or more backing up and taking turns.
- City buses turning at the four outer corners of the ring road crawl round the bend and swing into the oncoming lanes for a couple of seconds.
- A car or wreck that spins into the tall back corner of a stunt ramp can come to rest with the corner sticking into its side.
- A car or bus sliding slowly off the side of the pier shows part of its body poking up through the deck for a second or two as it falls in, and a car resting half inside the edge of the pier or the Marina deck can be shoved or steered about twice as deep into it, though it still drives away.
- Near the land end of Azur Pier or the Marina deck, getting out of a car on the side that faces the edge can drop you about a meter onto the sand, where you cannot climb back up (walk round to the land end), and a wreck sunk under the deck can block getting out of a car parked above it ("No room to get out here") until you drive off.
- Boats cannot pass under the canal's bridges (they are decks, like the pier), so the canal is for looking at from a boat, not for sailing through.
- On Hillcrest Green's hill a car rolls with the slope only as drawn: the sim keeps the body level across it, so a car never tips over sideways there.
- Seen from the city, the Maple Causeway and the Southgate Bridge carry two cars at a time coming in to a player near where they land, spawned out of view: where each appears, its kind, colour, driver and cruising speed come from a generator of their own, but once on its way its driving (its turns, its honks) draws on the game's own like any car's, so near the links they change the city's traffic (the recorded test runs never come that close, and the Les Collines Loop, which runs over both links, meets them); the county's own traffic appears only once you are off the city's land.
- Out in Les Collines County's open fields oncoming traffic can appear as a speck far down the highway (beyond 320 m, where the fog has only begun) rather than round a bend, since nothing there hides a car yet.
- A stop sign on a busy highway can keep a car turning left from the country road waiting over half a minute: it needs a gap in both streams at once (the longest wait seen in ten-minute runs was 39 s).
- The Moonbeam Drive-In's cars park only out of your sight, so a lot you watch at 19:00 fills late; its films have no sound (their lines are on the screen).
- Gravel Gulch's berms and flags are drawn only, so you ride through them, and a tabletop's sides drop sheer to the ground.

**Multiplayer (limits of this version)**

- Nothing is saved in multiplayer: money, weapons and records last only as long as you stay in the room, and RECONNECT after a lost connection joins you as a new player.
- Story missions, cheats, saving and shops are single player only; properties, Lou's export board and the phone's cab are single-player features too.
- In Les Collines County, tipping cows, the scarecrows' set and the payphone are single player only: in multiplayer E beside a cow does nothing, a knocked-down scarecrow counts for nobody (a cow a car hits still goes over and gets up at dawn), and the payphone never rings.
- Your own movement and driving are predicted on your machine. On a slow or lossy link (a few hundred milliseconds of lag, or lost packets) the server's answer can differ from the prediction, and your character or car is eased back, or jumps when it is more than 3 m off; other players and the traffic are drawn about 0.1 s behind the server and can stutter when snapshots are lost. Play on a LAN or a nearby server.
- If you host a room, rebuild the server and refresh the clients together for protocol 30. Both ends need the new streets, collision map, drivetrain and fuel values.
- A page that the game server did not serve (`npm run dev`, `npm run preview`, the GitHub Pages build) looks for the server on its own host at port 4210 with `?mp=1`, and the MULTIPLAYER screen suggests `ws://localhost:4210`; for any other server, type its address or add `&server=<host>:<port>`.
- An `https://` page (such as the GitHub Pages build) can only reach a `wss://` server or `ws://localhost`; playing over the internet needs your own hosting behind a TLS proxy (see [docs/multiplayer.md](docs/multiplayer.md)).
- The Docker image has not been built or run (Docker was not available where it was written).
- Shooting another player gives you wanted stars like any gunfire the police see, and with stars you cannot open or join a head-to-head Street Run until you lose them.
- A racer who quits a head-to-head Street Run but stays in his race car keeps it: only the empty cars of racers who did not finish are removed, so one left on the grid (which is also the finish line) stays in the way.
- No traffic comes in over the Maple Causeway or the Southgate Bridge in multiplayer: the cars that come in to a player near where they land spawn in single player only.

<details><summary>More, by area</summary>

**Police, combat and people**

- After a police stop that ends calmly, the officer who got out on the passenger side can grind against his cruiser's side for about half a minute, unable to get back in, and is then left behind when it drives off.
- At two stars or more, standing still on top of a stunt ramp to be arrested does not work: no officer climbs up, and about 45 seconds after they arrive they shoot you dead; come down off the ramp first.
- If a car you left behind kills a pedestrian, either because another vehicle smashed it into them or because it was still rolling after you bailed out and died, the death can be pinned on you, with a wanted star, even when you are far away.
- People who flee onto the narrow Marina piers walk off the side into the sea, and some stay paddling against a pier or a moored boat; on the beach beside a pier or the Marina deck a fleeing person can get boxed in and stand frozen for up to about ten seconds.
- Stunt ramps look solid, but bullets, officers' line of sight and explosions pass straight through them.
- Les Collines County's hedgerows stop bullets and line of sight as a wall does (the camera looks through them): you cannot shoot through a hedge, nor be seen through one.
- A cow knocked over by a car at noon stays down until the next dawn: every cow in the county stands up at 06:00, and only then.
- A molotov's fire on the steepest part of Hillcrest Green's hill spreads round the slope more than up or down it.
- AzurLink's beam is drawn only, and its pylons stop boats and swimmers but nothing else: bullets, line of sight and the camera pass through both (its stations are solid).
- At one star, an officer who ends up in the sea while you are swimming treads water until you leave it; swimming away still loses the star.
- Officers on a pier cannot get back to a cruiser standing in the surf beside it: while you are wanted they pace back and forth at the pier's land end, and once you are not they give up and leave the car sitting dark in the water.
- A shot aimed at you that misses can still fly on and hit an officer standing behind you.
- A gunman firing from a tight gap beside a vehicle now and then puts a stray round into it.
- A police car shoved into shallow water stays put there while you are close by.
- At one star far out on Azur Pier, officers on foot can take so long to walk out that the star clears before they reach you.
- The police reach Azur Point's plateau on foot only: their cars stop on the streets.
- Fleeing along the north and west coast, the bays leave fewer ways out than the old straight shore did, and losing two or three stars takes longer there than inland.

**Missions and jobs**

- A Spray Shack respray shows the car's new paint a moment before the screen is fully dark.
- On an AzurLink ride the player waits out of sight at the far station, so the radar and the traffic and people streamed round him are the far station's: the streets along the middle of the canal stay quiet as the camera rides past them (the district's name waits for the arrival).
- AzurLink runs one train: a ride asked for just after it has left waits up to about three minutes for it to come back.

**Graphics**

- On older or low-end GPUs that cannot render to high-precision buffers, paint, glass and chrome don't reflect the sky and bright lights don't glow, at any setting.
- The small porches in front of houses (deck, posts and roof), the porches and steps of Les Collines County's farmhouses and Hollister Farm's, the struts behind the drive-in's screen and the bank's front steps are decoration only: cars, people and bullets pass through them, as they do through Hollister Farm's stand.
- The boulders along the sea walls and round Azur Point and Smuggler's Isle, and the wreck on the Isle, are decoration only: a swimmer or a boat passes through them, and a cliff diver who steps off rather than jumps comes up among them.
- The swell comes only from the east: Collines Sound and the sea west of the county lie in the land's lee and stay calm, so does Lake Collines in its hole in the valley, off the north and south shores it runs along the beach rather than onto it, and only Sable Beach's gently shelving sand has breakers (the county's steeper shores have a wash at the waterline).
- On a calm day, and in plain rain, a speedboat rides the swell rather than leaving it; it slams only in rough water, as a storm builds.
- The police helicopter flies straight through the turbines' blades.
- Les Collines County's reflector posts are drawn only: a car drives through them, and through the farm dog and the combine, and the telephone wires and the saucer's beacon are drawn only too (a pole, the cow, the bus and the statue are solid).
- The crop circle is mown into a field seen from Lookout Point at three degrees: from there it is a pale lens with rings in it, not a circle.
- Facing the whole skyline across the sound from Coyote Ridge or Lookout Point, a frame draws about 500 calls, a little more than the city's pursuit; the city's buildings and their detail are most of it.
- Motorbikes and boats have no lighter far version (a near one costs about 6-8 draw calls on High, about the same as a nearby car).
- At around 10 fps, water from a knocked-over fire hydrant comes out in separate puffs instead of a steady jet.

**Menus, input and small windows**

- In small windows (about 500 px tall or 800 px wide, or less), on-screen text can overlap: a long help message with an offer card under it reaching the radar, or a three-line subtitle over the player's feet.
- Typing a cheat with a menu open can make its first letter do its menu job (MONEYTREE typed on the map closes the map until the code is finished); type cheats during play.
- On Firefox and Safari with a layout that moves letters (AZERTY, Dvorak, Colemak), the CONTROLS screen and key prompts show US letters until you have pressed those keys once; prompts then correct themselves, and the CONTROLS screen does when you reopen it.
- If you open the map while holding a movement key, then press and release the opposite key, the map keeps scrolling until you let go of the first key.
- On a touchpad, a sideways two-finger swipe over the game now and then switches your weapon by one.
- On a gamepad in a vehicle, LB steps through all your weapons, including ones that cannot be fired from a car, on its way to the Pistol or SMG.
- If the browser will not capture the mouse (in an embedded page, say), the camera on foot cannot be turned at all and nothing says why; open the game in its own tab.
- On the title screen, the ambient hum and wind keep playing while the tab is in the background; mute the tab.

</details>

## Architecture

It is strict TypeScript on three.js 0.186, built with Vite 8 and tested with Vitest 5 and Playwright 1.64; three.js and two Fontsource fonts are the only runtime dependencies of the game in the browser (the radio's Chinese font is a file of the game's own, `src/ui/fonts/`), and `ws` (with `tsx` and `@types/ws` for development) is used by the optional multiplayer server only.
The game is split into a **headless simulation** and a **presentation layer**:

```
src/
  core/        math and conventions, seeded RNG, typed event emitter, 2D SAT collision and ray tests
  world/       deterministic city generator, lane graph with signals and A*, sidewalk graph,
               static collider grid with DDA raycasts, ground height, water and zones
  sim/         the game itself: entities, player, vehicle and character physics, driver AI, traffic,
               pedestrians, wanted level, police and dispatch, gangs, roadblocks, witnesses, combat,
               pickups, markers and shops, properties, side activities, story missions, money, stats
               and the save format (three slots, with per-system data in the save's ext section)
  render/      three.js views that mirror the sim each frame: city, props, sky and ocean, vehicles,
               instanced crowd with a planted-foot gait, particles, markers, cameras, quality tiers;
               city/ and textures/ hold the city builders and the procedural canvas textures per family
  render/assets/  the asset library: preload with progress, synchronous lookup, clones, procedural fallback
  assets/      committed models (GLB, meshopt), PBR textures (WebP), the sky HDRI and manifest.json,
               built by `npm run assets` (see Assets)
  ui/          HUD and radar, the phone, menus and the full-screen map, first-time hints, key and button glyphs
  input/       keyboard with layout-aware key names, mouse with pointer lock, gamepad, cheat codes
  audio/       synthesized effects, mixer and ducking, ambience, engine voices, procedural radio (stations/: the
               instrument kit and one style per station), talk stations, recorded speech (dialogue, police scanner,
               voices in the street, station idents), gun echo, Doppler
  net/         multiplayer: the wire protocol (protocol.ts, wire.ts, shared with server/), the room and race types
               (lobby.ts), and the browser client, loaded only for a multiplayer game: session, socket transport,
               snapshot mirror, interpolation, local prediction, the single-player-only places (mpPlaces.ts) and the
               address/URL parsing (client.ts, session.ts, transport.ts, mirror.ts, interp.ts, predictor.ts, url.ts)
  game.ts      frame loop, title and play modes, menus, cheats, crash screen, context-loss notice
  main.ts      boot (WebGL 2 check, fonts, asset preload behind the loading screen, then the game), error hooks
  settings.ts  settings and the three save slots in localStorage
  debug.ts     window.__gta7, the console and test API (in every build)
scripts/assets/ downloads the asset sources (fetch.mjs, sources.json) and builds src/assets (build.mjs, catalog.mjs)
server/        optional Node multiplayer server (rooms, room rules and head-to-head races in lobby.ts, protocol I/O, static file serving); see docs/multiplayer.md
Dockerfile     builds the client and runs the multiplayer server in a container (untested)
```

`src/core`, `src/world`, `src/sim` and `src/net/protocol.ts` never touch the DOM, WebGL, audio, storage or three.js, so the whole simulation runs in Node (the multiplayer server runs it from source); `server/` uses Node but never three.js or the DOM. `tests/unit/cross_determinism.test.ts` and `tests/unit/net_layering.test.ts` check this.
The layers only import downwards: `core` ← `world` ← `sim` ← `render`, `audio`, `input` ← `ui` ← `game.ts`.
`Sim.update(dt, input)` clamps a frame to 0.1 s and runs every system in a fixed order, with physics in substeps of at most 1/120 s.
The sim keeps one `PlayerSlot` per human player in `sim.players` (character, controller, wanted record, progress, camera pose, death state), and `sim.player`, `sim.wanted`, `sim.progress` and the like are aliases for slot 0, the single-player seat; `update` also takes a `Map` of one input per slot id, and player-scoped events carry an optional `playerId` (absent means slot 0 in a one-seat single-player sim; a sim with several slots or a server room tags every slot, 0 included).
With several slots (multiplayer), each player has his own police pursuit, respawn, side job and pickups, traffic and pedestrians stream round every group of players, and players can hurt each other; with one slot everything runs exactly as single player always has.
Missions are generator scripts resumed synchronously inside `Sim.update`, and all randomness in the sim comes from a seeded RNG, so a run from the same seed and inputs repeats exactly; the game itself passes no seed, so Saint-Azur is the same city in every game.
The renderer, HUD and audio subscribe to the typed events in `src/sim/events.ts` (shots, explosions, impacts, messages) and read entity state each frame, through the read-only `ViewState` interface of `src/sim/viewState.ts` and the id of the local player slot rather than the `Sim` class.
Conventions: +X is east, +Z south and +Y up, and heading h faces (sin h, cos h).

### Adding content

New content goes through registries, so a feature adds its own files and a line or two in a table instead of editing the core loops:

| To add | Where |
| --- | --- |
| A story contact and his missions | a row in `CONTACTS` (`src/sim/missions/contacts.ts`, or `registerContact`), a file of `MissionDef` generator scripts like `missions/vera.ts`, and one line in `missions/index.ts` (or `registerContactMissions`); the map, phone, HUD colours and checklist follow the table |
| A side activity (job key T, or a marker) | a file in `src/sim/activities/` implementing `ActivityDef` (`canStart`, `prompt`, `start`, `update`, `end`, `objectives`, `status`, optional completion rows) and `registerActivity` in `activities/index.ts`; the `Activities` facade and the HUD call it by kind |
| A vehicle or weapon | an entry in `VEHICLE_SPECS` or `WEAPONS` in `src/sim/specs.ts` (a vehicle's `class: 'car' \| 'bike' \| 'boat'` and engine voice, a weapon's damage, ammo, shop price and icon are fields there; systems branch on the class, not the kind); number keys follow `WEAPON_ORDER`, and weapons with the same spec `slot` share a key, as on 7 and 8 |
| Saved state | a `SaveCodec` (`key`, `serialize`, `parse`, `apply`) passed to `registerSaveCodec` (`src/sim/saveExt.ts`): it is stored in the save's `ext` section, `SAVE_VERSION` stays 1, a rejected or corrupt entry is dropped without touching the rest of the save, and unknown keys are kept |
| A per-frame system | a `SimSystem` in one of the ordered `SYSTEM_SLOTS` (`src/sim/systems.ts`: `preInput`, `afterPlayers`, `afterTraffic`, `afterPhysics`, `afterCombat`, `afterInteractions`, `afterMissions`, `late`) with `registerSystem` or `sim.addSystem`; within a slot, registration order |
| Checklist, completion and STATS rows | `registerCompletion` (`src/sim/completion.ts`) and `registerStatRow` (`src/sim/statRows.ts`) |
| Map blips and legend rows | a kind in `KINDS` (or `registerBlipKind`) with its name, colour, letter or icon and category, and `registerMapCategory` (`src/ui/mapRender.ts`); contacts, activity sites and gangs are kinds through their own tables; every blip names its kind, the legend lists the kinds on the map, and a unit test keeps every kind drawable, named and unlike the others; the legend keys 1-7 follow the category order |
| A screen or HUD widget | a file in `src/ui/screens/` (opened by name from a marker with `registerScreen`) or `src/ui/widgets/` with its own CSS file imported by the module |
| A console or test hook | `registerDebug(name, api)` (`src/debug.ts`) puts it at `window.__gta7.ext[name]`; the existing hooks and `state()` fields stay as they are |

Render features declare what they do on each quality tier and free their GPU resources on a tier switch or a lost context; new randomness in the sim must not draw from `sim.rng` unless the feature means to change the seeded run (presentation uses `Math.random`).

## Assets

The look of the game comes from free models and textures that are committed in optimised form under `src/assets/`: `models/` (GLB, meshopt-compressed, welded and deduplicated, textures as WebP of at most 1024 px, 512 by default), `textures/<set>/` (PBR sets as albedo, normal and ORM WebP), `env/sky_1k.hdr` and `manifest.json` (per asset: file, kind, bounds, license id, and for characters a bone map, for vehicles wheel sockets).
All of it is CC0 (or credited CC-BY); `LICENSES-ASSETS.md` lists every source with author, URL and license and is generated with the manifest.

```sh
npm run assets:fetch   # downloads the sources listed in scripts/assets/sources.json into ~/Projects/gta7-assets-src (GTA7_ASSETS_SRC overrides) and checks size and sha256; a second run downloads nothing
npm run assets         # rebuilds src/assets/**, manifest.json and LICENSES-ASSETS.md from those sources (scripts/assets/catalog.mjs says what is built); two runs give identical bytes
```

The raw downloads (zips, FBX, JPG sets) are never committed. To add an asset, add its source to `sources.json`, run `assets:fetch -- --record` once to fill in size and hash, add a line to `catalog.mjs` and run `npm run assets`.
The two audience reactions in `src/audio/orbit/` were generated with Sound and load when a performance starts. Handclaps are synthesized in the game.

Speech is built apart: `src/assets/speech/` holds one 32 kbps mono MP3 per clip and `speech.json`, its index (which clip says each line of dialogue and each dispatch phrase, each talk show's pieces and ad campaigns and the shouts, and every clip's length, which the sim uses to keep a line up for as long as it is spoken).
`npm run speech` retains the original French and Cantonese DJ recordings made with Sound. It renders the remaining parts with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0; 月光電台's Mandarin with [Kokoro-82M v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh)): the mission dialogue is read from the mission scripts, the dispatcher's phrases from its tables and the city's zone names, and the rest from `scripts/assets/speech/script.ts` and `shows/`; see [scripts/assets/speech/README.md](scripts/assets/speech/README.md).
Rerun it after changing a line of dialogue, a vehicle, a zone name or a dispatch line: `tests/unit/speech.test.ts` fails until every line the game can say has its clip.
The dialogue, dispatch and shout clips are fetched in the background when sound starts; a talk station piece when the programme comes to it, and it is let go once it is off the air.
At boot `main.ts` requests the fonts and starts `assets.preload` in parallel. The browser reads the manifest and fetches the active assets by content-hashed relative URLs. This works under a subpath such as GitHub Pages `/gta7/`. The progress bar tracks bytes received. A stalled transfer falls back after 12 seconds. The loading screen gives an active transfer up to 150 seconds, ending the extension after 2.5 seconds without new bytes or when the player chooses to skip. Missing files use procedural substitutes. Views ask the library synchronously (`assets.model(id)`, `assets.clone(id)`, `assets.texture(id)`), so Node tests and `?assets=0` run entirely on the procedural models, and a test can load the real files with `loadAssetsFromDisk()` from `src/render/assets/testing.ts`. After preload the renderer's warm-up compiles the asset materials once, and again after a lost WebGL context is restored. `window.__gta7.ext.assets` lists what loaded.

If files are still arriving after one second, the game starts building the street layout, collision grid, radar, cloud and park textures, shoreline and wave maps. It yields between stages for input and decoding, then hands the completed work to the renderer when the download finishes. Cars whose models have already arrived can also be prepared during that time. A fast or cached load goes directly to the usual build.

The shop loader requests room art separately when the camera comes within 140 m of a door. Several shops can enter range together during the title tour or on a drive. They share one pending request for each common texture and unpack the 13 MiB surface sheet once. Each room type still has its own mesh and lighting. A failed download leaves the painted front visible while the game retries.

## Testing

```sh
npm run typecheck                  # tsc --noEmit, strict
npm test                           # unit tests in Node (Vitest); npm run test:watch to watch
npx playwright install chromium    # once, before the first end-to-end run (optional on macOS, see below)
npm run test:e2e                   # end-to-end tests in Chromium (Playwright)
npm run check                      # typecheck + unit + build + e2e
```

### Unit tests

254 files with 4010 tests (one TCP test is skipped unless `GTA7_MP_TEST_PORT` is set to a free port) run in Node, with no browser.
They cover collision math, world invariants, physics, driver AI, pedestrians, the traffic signals (a pole on every signalised approach, at the corner on its right and facing its traffic, each countdown against its junction's cycle, every walk head against what the people it faces may do and the crosswalk ends none of them faces, the arms' clearance over the tallest vehicle and every chase camera at rest on either zoom, the heads' backs, the lit buffers' uploads and the software tier's cull), combat, the camera with your back to a wall, the wanted level and the police, every story mission of both chapters completed by a scripted bot with its failure paths and retries, side jobs, the Gull Regatta, the Coyote Ridge Hill Climb and the Gravel Gulch scramble (a scripted lap or run sets each one's medals), Dry Creek (its stores, busts walking out of the Sheriff's Office, people on its boardwalks, Gas & Grits going up) and the Moonbeam Drive-In (its bill on the clock and on a multiplayer client's, its bays, the SHHH), properties, gangs, roadblocks and witnesses, Turbine Row and Smuggler's Isle (the older colliders and pickups kept as they were), Les Collines County's landscape (its rises off every road, plot and verge, its sight cores buried, the lines of sight it hides, the cars and people that climb it, its near and far ground), Les Collines Valley (Coyote Pass's floor and walls, a route car through the pass and round the loop, the traffic and the sheriff's cruisers on it, a lake no swell or boat reaches), its countryside's life (crows lifting off a car or the player and settling, the dairy's dog on its line, the crop-duster's sorties, the combine's circuit and the balloon's dawn as functions of the clocks, what each draws, and the engines, caws and barks), its beaches in the sea shader, its roadside oddities (the telephone poles on flat dry ground and clear of every road, junction, drive and ramp lane, and see-through to sight and the camera, the statics, mailboxes and signs on open land, a sign's collider as wide as its board, the batch of every make of them that falls when a car hits it, the crop circle's pattern and the payphone's rings, answer, cooldown, lines, the bell cut on an answer and the order saved) and the atlas that grows with the places' boards, saves in three slots (with an old single save, extension data per slot and corrupt entries), the content registries, the multiplayer wire protocol, server rooms, room rules and head-to-head races, interest management, the multi-player sim (per-player wanted, pursuits, respawns and streaming), the client's mirror and prediction, a 10-minute chaotic soak test (36,000 frames with a seeded random player), same-seed determinism runs of the wave-1 behaviour (bikes, boats, grenades and molotovs, witnesses, angry drivers, every new job, a business over a game day, gangs and roadblocks), the layering rules (no three.js or browser code in the sim, the protocol or the server), this README's Controls table against the real key bindings, and the mission 3 asset pipeline and families (the manifest and licenses, the asset library and its warm-up, characters, cars, bikes and boats, buildings, ground and water, props, lighting, guns and effects, and the car reflection cube), with the real models loaded from disk.
The renderer, crowd, HUD, menus, input, audio and `Game` flows run against small in-file fakes (canvas, WebGL renderer, Web Audio, `localStorage`), and one file even runs the particle and skid-mark shaders through a small GLSL interpreter on the CPU.
The police tests are statistics over many deterministic seeds, and they set the suite's run time.
`DUMP_MAP=city.svg npx vitest run tests/unit/world.test.ts` also writes a top-down SVG of the city.

### End-to-end tests

210 tests in 62 files boot the production build in Chromium (1280x720, one worker) and play it with real keyboard and mouse events and a stubbed standard gamepad.
They cover stealing and driving a car and the prompt that names it, the first mission, Hot Delivery and The Big Score, chapter 2, a murder that brings the police, WASTED, mission retries from the pause menu, the menus, the HUD layout in small windows, the gun shop, saving and continuing after a reload, the side jobs and the wave-1 jobs, the phone, properties and the mod shop, save slots, key bindings, the map legend and its icon names, bikes, boats and drifting, the new weapons, gangs, roadblocks, witnesses and angry drivers, the talk radio and a five-star hot mix with the talk station on air throughout, street runs (the Les Collines Loop through the causeway gate among them) and the Gull Regatta's first gate, night rendering and the quality tiers, WebGL context loss, crash screens, nine of the ten cheats (RAINDANCE has unit tests), the multiplayer client against a real server (joining by URL, a lost server, an address with nothing behind it, and single player opening no socket), two and three clients in one room (seeing each other, a chase of one player, the Marina boats, leaving and joining), a head-to-head Street Run between two clients and the Les Collines Loop head to head through its causeway gate, a two-minute chaos session that must average over 30 fps, and the mission 3 models and materials: the asset library (every asset loaded, and a failed model or texture falling back to its family's procedural form), remote players' characters, car glass and models, the sculpted bikes and boats with their fades, building facades, props and foliage, guns, explosions and burnt wrecks, and the lighting tiers.
Most tests also fail on any console error, console warning or page error.

`npm run test:e2e` builds the game and serves it on port 4173, but if a server already answers there (a leftover `npm run preview`), Playwright tests that one without building; set `CI=1` to always build (it then fails if the port is busy).
`npm run check` therefore builds twice, once itself and once in the end-to-end step.

The browser uses the hardware GPU through ANGLE and Vulkan by default on Linux. Set `GTA7_ANGLE=gl` to use desktop OpenGL instead; this path was verified on an RX 6600 XT under Linux. `GTA7_BROWSER=/absolute/path/to/chrome` optionally selects an existing Chromium executable. Both variables also work with `scripts/playtest.mjs`.

On macOS the default is ANGLE Metal (`--use-angle=metal`), because Chrome there has no Vulkan backend and would quietly fall back to software rendering and the Low tier.
If the Playwright browser a run would launch is not installed, the tests and playtests use the installed Google Chrome at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` (only if that file exists), so `npx playwright install chromium` is optional on a Mac.
Headless runs launch Playwright's `chromium-headless-shell` and headed runs (`--headed`) its full Chromium, so a `--only-shell` install falls back to Chrome only when headed and a `--no-shell` install only when headless.
`GTA7_ANGLE` and `GTA7_BROWSER` still override both defaults, and `GTA7_SWIFTSHADER=1` still forces software rendering.
`GTA7_SWIFTSHADER` unset, empty or `0` means hardware rendering; the end-to-end tests also treat any other value as on, while `scripts/playtest.mjs` only accepts `1` (or `--swiftshader`). This setup was verified on an Apple M4 Pro, where the game picks the High tier.
The first test in `tests/e2e/r2_quality.spec.ts` logs the WebGL renderer string and the Auto tier, which shows quickly whether a run got the hardware GPU.
On a machine without a GPU, use software rendering, which is many times slower and may miss the chaos test's 30 fps:

```sh
GTA7_SWIFTSHADER=1 npm run test:e2e
```

Automated browsers run without pointer lock, because headless Chromium that grants it can stop delivering frames.
Under automation the game refuses the lock unless the URL has `?lock=1`, and the test helpers also stub it out; `node scripts/playtest.mjs --pointer-lock` adds `lock=1` and leaves the stub out, for a real lock.

### Playtests

`scripts/playtest.mjs` drives a running build (`npm run build && npm run preview`) in the Chromium that `npx playwright install chromium` fetches (or, on macOS without it, the installed Google Chrome), through `window.__gta7` and real keyboard and mouse input.
It saves numbered screenshots and a `report.json` (console errors, state snapshots, and fps, draw calls and heap per segment), and exits with 1 if the scenario threw.

```sh
node scripts/playtest.mjs --scenario tour --out /tmp/shots
node scripts/playtest.mjs --script my-steps.mjs --url http://localhost:4173/
```

| Flag | Meaning | Default |
| --- | --- | --- |
| `--scenario <name>` | `tour`, `drive`, `chase`, `night`, `rainnight` (rain at 23:00 on High in the `perf` places: the start, downtown, a four-star pursuit and the beach) or `perf` | `tour` |
| `--script <file.mjs>` | your own steps: a module exporting `default async function (t)`, where `t` is the helper object documented at the top of `scripts/playtest.mjs` (`boot`, `newGame`, `game`, `state`, `shot`, `press`, `hold`, `measure` and more) | |
| `--url <url>`, `--port <n>` | the page to open | `http://localhost:4173/` |
| `--out <dir>` | screenshots and `report.json` | `/tmp/gta7-playtest` |
| `--size WxH` | viewport | `1600x900` |
| `--swiftshader` | software rendering (or `GTA7_SWIFTSHADER=1`) | off |
| `--headed` | show the browser window | headless |
| `--pointer-lock` | allow pointer lock (adds `lock=1`) | off |
| `--intro` | keep the opening and Mama Lou's call | off (adds `intro=0`) |
| `--video` | record the whole run to `<out>/video.webm` | off |

`scripts/playtests/motion.mjs` is a custom script that judges the game in motion: an autopilot drives the player's car with the real keys along a route through Midtown and Downtown (a cruise, a flat-out sprint, a three-star chase), and the page logs ten times a second what a player sees: the speed, the camera's distance and field of view, how wide the car is on screen, the cars and people in view, the police, the sim's and the renderer's time.
`report.json` gets a summary per segment and the samples, and with `--video` the run to look at.
`scripts/playtests/footcam.mjs` does the same on foot with the real keys: standing, the far zoom, walking, sprinting, stopping, turning, aiming a pistol at someone 9 m and 3 m off and shooting, a wall at his back, a shop's awning, a doorway, parked cars, a crowd, and a car got into and out of (`FOOTCAM_HOUR=22` runs it at night, `FOOTCAM_SHORT=1` leaves out the tight places).
It logs how tall the player stands in the frame, whether his soles are in it, the camera's distance and lens, every frame's jolt of his head on screen and the people dissolving at the lens and coming back within a quarter second.
`scripts/playtests/tightcam.mjs` plays the camera's tight places for clips (his back to a wall, along it, round a shop's corner, under an awning, a doorway, between parked cars, an alley, aiming with room and against a wall), getting into and out of a car, a bike and a boat, and off a beach and a quay into the sea; the scenes are `scripts/playtests/tightcam-scenes.mjs`, which `npx tsx scripts/camera-scenes.ts` plays in Node at a fixed step to measure, per scene, the largest change of the view's pitch and of the camera's place in a frame, how much of the time he is in the frame, and how often the view is over 30 degrees steeper than the look.
`scripts/playtests/firstjob.mjs` plays a new player's first job with the real keys: New Game with Lou's call, a walk to the nearest standing car, F, and the drive across town to her garage with a driver that brakes for people (run it with `--intro`).
Its notes give the seconds each step took, every person the car hit (with the three seconds before the hit: where he was, what he was about, what the driver was doing), every crime charged, how many people jumped clear and whether "Wheels" was passed; the one step it does not play is lining the car up with her door, which the debug hook does.
Its driver is a crude one: it goes round cars at speed and takes no notice of a red light, and its runs differ from one to the next, so use it to compare builds over several runs, not as a player's score.
With the driver as it is now the car reached Lou in 2 of 6 runs on the build before round 8 (2 of them wanted), in 9 of 12 on round 8 as it first landed (6 wanted, from scooters that blew up when bumped and drivers who got out into the car's side), and in 6 of 6 on this build with nobody hit and no star, the last of 18 runs in a row without either.

```sh
node scripts/playtest.mjs --script scripts/playtests/motion.mjs --video --out /tmp/motion
```

### Several checkouts at once

- `GTA7_PORT=<port> npm run test:e2e` builds and serves this checkout on its own port, so several worktrees can run the suite side by side.
  Add `GTA7_REUSE=1` to test a server already running on that port instead; it must serve this checkout and be up to date.
  `tests/e2e/mp_client.spec.ts`, `mp_cross.spec.ts`, `mp_lobby.spec.ts` and `mp_bystander.spec.ts` start their own multiplayer server on `GTA7_MP_PORT` (default 4210): give each checkout its own.
- `scripts/with-slot.sh browser|cpu <command...>` runs a command while holding one of a few machine-wide slots, so several test runs on one machine don't start more browsers or test suites than it can hold.
  `GTA7_BROWSER_SLOTS` (default 4) and `GTA7_CPU_SLOTS` (default 3) set the number of slots, and the script needs Linux `flock` and bash 4.1 or newer.
  Where `flock` is missing (macOS), it simply runs the command without a slot; it is not required for testing there.

```sh
GTA7_PORT=4181 scripts/with-slot.sh browser npx playwright test
scripts/with-slot.sh cpu npx vitest run
```

### Test hooks

- `?intro=0` turns off the opening and Mama Lou's call, which otherwise starts the first mission 8 s into a new game, or just after the opening is skipped; the end-to-end tests and playtests add it.
- `?lock=1` allows pointer lock under automation (see above).
- `window.__gta7` (`src/debug.ts`) is the console and test API, present in every build, production included.
  `state()` reports the mode, the player, money, the clock, the wanted level, the mission, entity counts, render stats and frame timings; `game` and `sim` are the live objects; `newGame`, `teleport`, `place`, `spawnVehicle`, `give`, `setWanted`, `setTime`, `setClockRate`, `setWeather`, `clearWeather`, `lightning`, `forceWeather`, `setPost`, `godMode`, `startMission`, `markDone`, `setCamera` and `spawnPedAhead` set up a scene; and `poi`, `weather`, `envStats`, `samplePixels` and `characterAlive` look things up.
  Modules add their own hooks under `window.__gta7.ext` with `registerDebug` (`ext.phone` for the phone log, calls and cab, `ext.combat` for fire, throws and the scope, `ext.assets` for what the asset library loaded, `ext.ground` for the ground textures, manholes, tyre marks and sea depth, `ext.fx` with `stats()`, `lobes()`, `debris()`, `scorches()` and `scorchAt(x, z, r)`; `state().render.effects` gives the live, peak and cap count per effect type), and a multiplayer session adds `window.__gta7.net` (see [Multiplayer](#multiplayer-optional)).

## Multiplayer (optional)

The game is single player by default and needs no server: the GitHub Pages build has none, and a single-player game never opens a network connection.
Multiplayer is free roam for 2 to 8 players per room, on a small Node server that runs the game for every room: each player has his own character, weapons, money, wanted level and police, side jobs and respawns, players can shoot and run each other over, and the city (traffic, people, gangs, police, weather and the clock) is shared.

**Local or LAN game** (on the machine that hosts it, from a checkout of this repository):

```sh
npm ci
npm run build      # the server serves the built game from dist/
npm run server     # the game and its WebSocket on port 4210, on all interfaces
```

The server prints the addresses to open. On the host open `http://127.0.0.1:4210/?mp=1&room=<id>&name=<name>`; other people on the same network open `http://<your-ip>:4210/?mp=1&room=<id>&name=<name>`, with one of the LAN addresses it printed (on macOS, allow incoming connections for `node` if the firewall asks).
Everyone with the same room id plays together (rooms are separate worlds; without `room` it is `lobby`; a 9th player is told the room is full). `GET /status` reports the rooms, players and tick times.

**Joining:** a page served by the game server joins that server, whatever port it was started on (`npm run server -- --port <n>`); from any other page (`npm run dev`, `npm run preview`, the GitHub Pages build) `?mp=1` looks on the page's own host at port 4210, so add `&server=<host>:<port>` (or a full `ws://` / `wss://` address) for any other server.
The URL form is `?mp=1&server=<host:port>&room=<id>&name=<name>`, where everything but `mp=1` is optional.

**In the game:** your own movement, driving and trigger pulls are predicted locally (the muzzle flash and the shot sound come at once, the tracer and the hit follow the server's events); other players and the traffic are drawn about 0.1 s behind the newest snapshot.
If the server goes away the screen says so within 3 s and offers RECONNECT (you rejoin as a new player) or RETURN TO TITLE; a server address that does not answer gives COULD NOT JOIN with TRY AGAIN or BACK TO TITLE.
From the title, MULTIPLAYER asks for a name (required, up to 24 characters), a server (the page's own host and port when the game server served it, else `ws://localhost:4210`) and a room (default `lobby`), remembers them in the browser and joins with JOIN or Enter; a failed join offers TRY AGAIN or BACK.

**In the room:** players join side by side on the sidewalk by the safehouse, and players who die together respawn side by side.
Tab (D-pad right), the phone key, or pause > PLAYERS lists the room with each player's stars, kills and deaths.
Other players have name tags (up to 150 m, faint behind buildings, none behind the camera) and diamond blips on the radar and map; each player has their own colour (shirt, name tag, blip and race car) and a look drawn from their name.
The shops work in a room as they do alone, except that a robbed one does not shut, diners and the bar serve standing up, and new clothes, the gun counter, the two jobs and robbing the bank are single player only.
PvP damage is on. Kills appear in a kill feed ("Ann killed Bea"), and kills and damage to another player's car are credited to the attacker; each player respawns on their own at the hospital or, when busted, the police station, and the shared clock does not jump.
Head-to-head Street Runs: pause > STREET RUNS opens a course for the room (or press T at a course start); others join within 20 s and the opener can START NOW. Everyone lines up on one grid in a fresh car, one countdown holds all until GO, each racer sees their own gates and place, and the results (finish order, times, medals; DNF for quitters, leavers and busted or wrecked racers; OUT OF TIME past bronze) are the same on every screen. No money is paid and nothing is saved. Drivers a racer bumps do not get out to fight, and a player with stars has to lose the cops before opening or joining a race.
Story contacts, the safehouse, properties, Lou's export board, gun shops and the phone are marked as single player only and say so when used (the safehouse "Saving is off in multiplayer.", the phone key "The phone (calls, texts and cabs) is single-player only." above the player list), and a typed cheat answers "Cheats are off in multiplayer." See [Known issues](#known-issues) for the other limits.

**Docker** (untested: Docker was not available where this was written):

```sh
docker build -t gta7-server .
docker run --rm -p 4210:4210 gta7-server
# then open http://127.0.0.1:4210/?mp=1 (or http://<host>:4210/?mp=1&room=<id>)
```

**Over the internet:** an `https://` page, such as the GitHub Pages build, may only open `wss://` connections (or `ws://localhost`), so it cannot join a plain `ws://` server on another machine.
Internet play needs your own hosting with the server behind a TLS reverse proxy that forwards the page and the `/ws` WebSocket path; open the game through the proxy's `https://` address, or join it with `&server=wss://<your-host>`.
No cloud hosting is set up and nothing in this repository deploys a server; [docs/multiplayer.md](docs/multiplayer.md) has the server options, the protocol, proxy examples for Caddy and nginx, and the measurements.

For testing, `&lag=<ms>&jitter=<ms>&loss=<fraction>` simulates a slow link and `&predict=0` turns off prediction; `window.__gta7.net` (`state()`, `local()`, `entity()`, `players()`, `police()`, `roster()`, `events()`, `room()`, `race()`, `command()`, `join()`, `reconnect()`, `leave()`, `overlay()`) exists once a session starts.
`GET /status` also lists, per room, the clock, weather, broken props and wrecked vehicles, and for each member his position, state, health, vehicle, wanted level and the police chasing him, how many police rounds passed him and how much health police fire took from him, and `policeUnits`, every police unit with the player it works for and the one it targets; a server started with `--dev` takes `debug` commands (`teleport`, `drive`, `wanted`, `give`, `godMode`, `neverWanted`, `civilians`, `wreck`) for setting up scenes.
A player left standing at 2-3 stars is busted in 15-20 s, as in single player, and a late joiner is sent only the police within 250 m of him.
`tests/e2e/mp_client.spec.ts`, `mp_cross.spec.ts`, `mp_lobby.spec.ts` and `mp_bystander.spec.ts` start their own server on `GTA7_MP_PORT` (default 4210), all with `--dev` (`mp_client` also with `--puppets`): `mp_client` plays one browser against server-side players, `mp_cross` plays two to three clients through the cross-area flows (seeing each other walk and drive, a chase of one player only, the Marina boats for the second player, and leaving and joining), `mp_lobby` races two clients head to head, and `mp_bystander` has one player shoot civilians to 2 stars and run a sidewalk route on foot (god mode for him alone, so the chase lasts) for a measured 60 s of police pursuit while the other stands at 0 stars 14 m off the route, and checks from `/status` that no unit targets him, no round passes him and his health never drops.
`npm run typecheck` also checks `server/` (`tsc -p server/tsconfig.json`).

## Performance

The game targets 60 fps on desktop hardware.

[Run the Pacific test](https://tengs-fan.github.io/gta7/?benchmark=pacific) for a one-minute check of the west coast on High. It measures eight scenes, including a drive past the market, the glass lift, a ride on Kingfisher and the pickup view at Alder Beach.

[Run the High graphics test](https://tengs-fan.github.io/gta7/?benchmark=high) in a foreground tab for about 4 minutes to check the 30 FPS laptop target on your own GPU.
It uses High at full scale with the in-game FPS cap off for 31 scenes, including Southbank’s market and a drive west through Coyote Pass, the climb to Opal Lookout, a rainy night on East Elm, three swimming spots, five legs of a Westwind flight, Kestrel Bridge, the passing tram cabins and a snowstorm at the lodge.
The two driver’s-seat scenes wait for the cabin to load, then stop in traffic on rainy East Elm and drive west across Cedar Narrows at sunset.
Both Narrows drives start with a gap in the westbound lane and target 90 km/h to pass both towers.
The Douglas Avenue drive uses the Street Run green lights at Wren and Kiln so the test car can cross on green. Oncoming drivers can still turn left, and the test flags a drive that covers less than 100 m west.
Traffic continues to spawn and drive during the test.
The report includes frames at the wheel, frames moving faster than 5 m/s, nearby traffic at the start, completed mirror refreshes and wiper sweeps.
The test starts a temporary game and leaves your settings, exploration and save alone.
Check the drawing buffer size, GPU and number of assets loaded before comparing runs. A reduced-detail run can make a slower device look faster. Average FPS includes long frames. The P95 column shows the time 95% of frames stayed within. The count over 33.4 ms allows for timer rounding at 30 Hz.
Download the JSON report for per-scene frame times, CPU times, rendering counters and distances travelled. To run the same route on a local preview, use `node scripts/playtest.mjs --script scripts/playtests/high-fps.mjs --size 1920x1080 --out /tmp/gta7-high`.

To reproduce a first visit with an empty cache, run `node scripts/playtest.mjs --script scripts/playtests/cold-load.mjs --out /tmp/gta7-cold` against the local preview. It limits Chromium to 12 Mbps and 25 ms of latency, checks the complete asset library, then looks up the car body the renderer used outside Club Orbit. Set `GTA7_COLD_MBPS=2` to test the longer download or pass `--url https://tengs-fan.github.io/gta7/` to check the live release.

### Earlier measurements
The upgraded build measured 60 fps at native 1920x1080 High on an RX 6600 XT in the perf playtest's starting street, Downtown, four-star pursuit and beach-at-dusk scenes. These short samples were refresh-capped; their last CPU frames took 5.9–8.3 ms.
With the dawn/dusk smoothing, colour grade, night lights, weather, rain and waves, an Apple M4 Pro at 1920x1080 High measured 60/60/58/60 fps in the same four scenes, and 60 fps in all four segments of `--scenario rainnight` (rain at 23:00). See [graphics notes](docs/graphics.md) for the measurement scope, detailed changes and earlier software-rendering results.
The second update made the busy scenes cheaper before adding to them: a car's tyres, rims, lamps, light bar and taxi sign are drawn in a few shared instanced batches and its shadow by one merged body, so a nearby sedan costs about 7 draw calls on High instead of 38 and a car beyond 40 m about 2; High at the time capped its drawing buffer at 3.5 million pixels (a 1920x1080 window on a Retina screen drew 2494x1403); contact shadows are cheaper; and ground-height lookups use a grid.
The release pass then drew the static city (ground layers as one mesh each, shadow casters and props in 256 m cells on hardware GPUs) with about half the draw calls. Measured back to back against the previous release on the M4 Pro, the JavaScript frame time (95th percentile) is 39-52% lower in the four perf scenes (ratios 0.46-0.61 against the earlier release; the four-star pursuit is 0.59 at the median of five pairs), and the plaza at dpr 2 (a 2494x1403 buffer under the High pixel budget) runs uncapped at about 150 fps (55 before).
With every feature of the update in place (bikes and boats, the new weapons and fire, gangs and roadblocks; the multiplayer client is loaded only for a multiplayer game), the perf playtest measured 60/60/58/60 fps and `rainnight` 60/60/60/60 fps at 1920x1080 High on the M4 Pro, and the two-minute chaos test averaged 59.9 fps.
Motorbikes and boats now cost about as much as a car (6-8 draw calls on High, 14-30 before), but have no lighter far version yet (see Known issues).
Nothing adjusts itself at runtime: there is no dynamic resolution, and the tier only changes when you pick another one (see [Settings and graphics quality](#settings-and-graphics-quality) for what each tier trades away).
`node scripts/playtest.mjs --scenario perf` prints fps, draw calls, triangles and heap at the start, in Downtown, in a four-star pursuit, on the beach at dusk and on Hillcrest Green's summit at 18:30, looking over the SAINT-AZUR letters to downtown.
`window.__gta7.game.renderer.vehicleParts.counts` reports the vehicle part batches and `contactShadows.drawn` the contact-shadow depth draws; `window.__gta7.game.renderer.crowd.firstDrawn` lists the last 400 characters drawn for the first time.
`window.__gta7.state()` reports actual wall-clock `fps`, plus `render.calls` and the latest CPU timings in `perf.frameMs`, `simMs` and `renderMs`. `perf.frameIntervalMs` measures the time between animation frames, including GPU or browser delays that CPU timings miss. Physics still clamps long frames for stability; the FPS counter does not. Sample many frames when comparing performance.

## Credits

Models, textures and the sky come from CC0 sources, listed one by one in [LICENSES-ASSETS.md](LICENSES-ASSETS.md):

- [Quaternius](https://quaternius.com) (via [Poly Pizza](https://poly.pizza)): cars, trucks, street props and the palm tree.
- [Kenney](https://kenney.nl): Car Kit, Watercraft Kit, City Kit (Commercial, Suburban, Roads) and Nature Kit.
- [Poly Haven](https://polyhaven.com): PBR ground and wall textures (worn asphalt, leafy grass, coast sand and more) and the Kloofendal sky HDRI (Greg Zaal, Jarod Guest).
- [ambientCG](https://ambientcg.com): facade materials, and the leaf atlas built from [LeafSet024](https://ambientcg.com/a/LeafSet024).

No asset needs attribution; CC-BY assets, if one is ever added, are credited here by the text in their `LICENSES-ASSETS.md` row.

Every voice is rendered with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) by hexgrad, the Mandarin with [Kokoro-82M v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) (models and voices Apache-2.0); the lines are original.

## License

Code: MIT, see [LICENSE](LICENSE).
Fonts: Anton and Rajdhani, SIL Open Font License (bundled via Fontsource); a subset of Noto Sans CJK TC Bold by Adobe for Google, SIL Open Font License, cut by `scripts/assets/font.py` (`src/ui/fonts/`).
