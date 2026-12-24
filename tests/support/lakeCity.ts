// The 'lake' project of vitest.config.ts: the files that run on San Azura's own streets, on the Lakefront's.

import { setStreetPlan } from '../../src/world/layout';
import { planByName } from '../../src/world/plans';

setStreetPlan(planByName('lake'));
