// For a file of the grid's project that stands on the Lakefront all the same (the streetcar's: no other plan has one):
// imported before anything that builds a world.

import { setStreetPlan } from '../../src/world/layout';
import { planByName } from '../../src/world/plans';

setStreetPlan(planByName('lake'));
