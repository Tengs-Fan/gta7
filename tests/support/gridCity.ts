// The unit tests' city is the straight grid of streets the engine grew up on: their coordinates, recorded traces and hashes
// are its own. What the player's city must do is tested on San Azura's plan: the files of the 'bend' project in vitest.config.ts.

import { setStreetPlan } from '../../src/world/layout';
import { GRID_PLAN } from '../../src/world/streets';

setStreetPlan(GRID_PLAN);
