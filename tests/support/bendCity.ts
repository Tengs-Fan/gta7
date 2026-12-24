// The 'bend' project of vitest.config.ts: the files that run on Saint-Azur's own streets, on the Bend's.

import { setStreetPlan } from '../../src/world/layout';
import { planByName } from '../../src/world/plans';

setStreetPlan(planByName('bend'));
