// Ansel Whitlock's missions, the third chapter: six years of true weights, and the woman who paid for the false ones.

import type { MissionDef } from './runner';
import { counterweight } from './counterweight';
import { deadWeight } from './deadWeight';
import { grossWeight } from './grossWeight';
import { lightGoods } from './lightGoods';
import { poundForPound } from './poundForPound';
import { thinAir } from './thinAir';

export const WHITLOCK_MISSIONS: readonly MissionDef[] = [lightGoods, grossWeight, counterweight, deadWeight, poundForPound, thinAir];
