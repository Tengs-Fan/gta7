// The street plans by name, for whoever may choose one: the dev page (?plan=), the browser tests, the test projects and the
// measuring scripts. The game itself stands on streetPlan() until setStreetPlan names another (layout.ts).

import { lakePlan } from './lakePlan';
import { streetPlan } from './streetPlan';
import { GRID_PLAN, type StreetPlan } from './streets';

const PLANS: Readonly<Record<string, () => StreetPlan>> = { bend: streetPlan, lake: lakePlan, grid: () => GRID_PLAN };

export function planByName(name: string): StreetPlan {
  const plan = PLANS[name];
  if (!plan) throw new Error(`no street plan "${name}"; there are ${Object.keys(PLANS).join(', ')}`);
  return plan();
}
