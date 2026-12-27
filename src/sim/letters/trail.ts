// The same stops drive the phone, the walking prompts, the map and the
// compass. A roadside pin steps onto its footpath only once you arrive.
import type { V2 } from '../../core/math';
import { crownPoint, OPAL_LOOKOUT, OPAL_STATION } from '../../world/country/crownRoute';
import { inLake } from '../../world/country';
import { KESTREL_CAIRN } from '../../world/country/kestrelTrail';
import { PLATFORMS } from '../../world/country/kestrelVenues';
import { MARKET } from '../../world/country/westPlaza';
import { toWorld } from '../../world/frame';
import type { StaticWorld } from '../../world/staticWorld';
import type { ViewState } from '../viewState';
import { MAIL_ROUND } from './round';
import { LAKE_START, salvageTargets } from './salvage';
import { mailState, trackedMail, type MailStage, type MailState } from './state';

export const MAIL_TITLE = 'Not One Postcard';
export const INK = 0xffad66;
export const MAIL_COLOR = '#ffad66';
export const CORN = { x: -909, z: -418.5 };
export const MAIL_DEPUTY = { x: -909, z: -405.5 };
export const TESS = { x: -788, z: -301.9 };
export const HOLLISTER = { x: -847.5, z: -366.9 };
export const GLASS = toWorld(OPAL_LOOKOUT.frame, 3.6, 2.3);
export const BIRD = toWorld(KESTREL_CAIRN, 0, 1.5);
export const POST_OFFICE = MARKET.job;
const PULL_OFF = crownPoint(OPAL_STATION, -10);

const bookEnds = new WeakMap<StaticWorld, { table: V2; kerb: V2 }>();
export function endStack(w: StaticWorld, roadside = false): V2 | undefined {
  let pos = bookEnds.get(w);
  if (!pos) for (const { frame, stands } of w.eastElm.values()) {
    for (const [kind, x] of stands) if (kind === 'books') {
      pos = { table: toWorld(frame, x - 2.2, 1.48), kerb: toWorld(frame, x, 6.5) };
      bookEnds.set(w, pos);
    }
  }
  return roadside ? pos?.kerb : pos?.table;
}

type Lead = readonly [card: number, title: string, clue: string];
export const MAIL_LEADS: Record<MailStage, Lead> = {
  books: [0, 'Return to sender', '7th Hand Books found a card for Lou. Check the end of the table on East Elm.'],
  tess: [1, 'Lost property', 'The book has a Gas & Grits sticker. Walk up to the service bay in Dry Creek.'],
  hollister: [1, 'Lost property', 'Look in the roadside mailbox at Hollister Bottoms before the deputy collects it.'],
  corn: [2, 'Out of sight', 'Take cover in the corn behind the farm. Listen for the deputy on his radio.'],
  launch: [2, 'Dead letters', 'Follow the fishing dock to the boats on Lake Collines. Check the water at the far end.'],
  lake: [2, 'Dead letters', 'Swim or take a dinghy through the three red mailbags. Bring them in any order.'],
  scope: [4, 'The fourth wheel', 'Use the telescope at Opal Lookout. Match the windmills on the fourth card.'],
  market: [4, 'Postage due', 'Find Nell at the mail counter under the clock at Southbank Public Market.'],
  round: [4, 'Postage due', 'Stop at each red postbox. You can deliver on foot or from a bike.'],
  base: [5, 'The last stop', 'Take the free Sky Tram or drive the switchbacks to Kestrel Lodge.'],
  summit: [5, 'The last stop', 'Follow the red posts behind the lodge. Vic is waiting by the bronze kestrel.'],
  decide: [6, 'Sunday driver', 'Read the last card by the bronze kestrel. You choose where it goes.'],
  sent: [6, 'Delivered', 'Vic took your last card down the mountain. Lou saved it for the fridge.'],
  kept: [6, 'Under the bird', 'The last card is staying under the bronze bird until you and Lou make the drive.'],
};
export interface MailGoal extends V2 {
  label: string;
  radius: number;
  bag?: number;
}

export function mailGoal(view: ViewState, mail: MailState): MailGoal | undefined {
  const { stage } = mail;
  const pos = view.players[0]!.pos();
  const goal = (p: V2, label: string, radius = 1.6) => ({ x: p.x, z: p.z, label, radius });
  switch (stage) {
    case 'books': {
      const books = endStack(view.world);
      return books && goal(books, '7th Hand Books', 0.9);
    }
    case 'tess': return goal(TESS, 'Gas & Grits', 1.45);
    case 'hollister': return goal(HOLLISTER, 'Hollister mailbox', 1.65);
    case 'corn': return goal(CORN, 'Hide in the corn', 2.9);
    case 'launch': return goal(LAKE_START, 'Fishing dock', 2);
    case 'lake': {
      // After loading at a safehouse, route along roads back to the dock.
      // A paused search can also be picked up in person at the fishing rods.
      const nearDock = Math.hypot(pos.x - LAKE_START.x, pos.z - LAKE_START.z) < 9;
      if (!mail.tracking || (!nearDock && !inLake(pos.x, pos.z))) return goal(LAKE_START, 'Fishing dock', 2);
      const targets = salvageTargets(view.time, mail.salvage);
      const range = (p: V2) => Math.hypot(pos.x - p.x, pos.z - p.z);
      const next = targets.sort((a, b) => range(a) - range(b))[0];
      return next && { ...goal(next, 'Red bags · ' + (3 - targets.length) + '/3', 2.3), bag: next.id };
    }
    case 'scope': return goal(GLASS, 'Opal Lookout');
    case 'market': return goal(POST_OFFICE, 'Nell at the market', 2.35);
    case 'round': {
      const post = MAIL_ROUND[mail.delivery]!;
      return goal(post, post.label + ' · ' + (mail.delivery + 1) + '/3', 1.88);
    }
    case 'base': return goal(PLATFORMS[0]!.board, 'Kestrel Sky Tram');
    case 'summit': case 'decide': return goal(BIRD, 'Bronze kestrel', 2.1);
    case 'kept': case 'sent': return;
  }
}

/** A saved unfinished letter still has a place in the world when driving
 * somewhere else. Only one personal lead can draw a route at a time. */
export function mailPin(view: ViewState): MailGoal | undefined {
  const state = mailState(view);
  if (!state || view.missions.active || view.activities.busy) return;
  if (state.stage === 'scope' && state.tracking) {
    const { x, z } = view.players[0]!.pos();
    if (inLake(x, z)) return mailRoute(view);
  }
  return mailGoal(view, state);
}

export function mailRoute(view: ViewState): MailGoal | undefined {
  const mail = trackedMail(view);
  if (!mail || view.missions.retryOffer() || view.missions.retryAfterCops()) return;
  const goal = mailGoal(view, mail);
  if (!goal) return;
  const me = view.players[0]!, { x, z } = me.pos(), v = me.character.vehicle;
  // Avoid routing to the back of a garage, over the water at the T-head,
  // or straight up the cut through the guard rail at the lookout.
  if (mail.stage === 'books' && v) return { ...goal, ...endStack(view.world, true) };
  if (mail.stage === 'tess' && (v || Math.hypot(x - TESS.x, z - TESS.z) > 34)) return { ...goal, x: -790, z: -277 };
  if ((mail.stage === 'launch' || mail.stage === 'lake' && goal.bag === undefined) &&
      (v || Math.hypot(x - goal.x, z - goal.z) > 51)) return { ...goal, x: -1855, z: -275 };
  if (mail.stage === 'scope') {
    // A swimmer climbs automatically. The Puffin has to stop between the two
    // moorings, within stepping distance of the west edge of the T-head.
    if (inLake(x, z)) {
      const { minX, minZ, maxZ } = view.world.layout.country.lakeland.dock.head;
      const mid = (minZ + maxZ) / 2;
      if (v?.spec.class === 'boat') {
        const alongside = x >= minX - 3.4 && Math.abs(z - mid) < 2.5 && v.speed < 3.5;
        return { ...goal, x: minX - 2.4, z: mid, label: alongside ? 'F to step ashore' : 'Return to dock' };
      }
      if (me.character.state === 'swimming') return { ...goal, x: minX + 2, z: mid, label: 'Swim to the ladder' };
    }
    if (v || Math.hypot(x - goal.x, z - goal.z) > 19) return { ...goal, x: PULL_OFF.x, z: PULL_OFF.z };
  }
  return goal;
}

/** Give the player a precise place to stand. Fade out of the way for
 * reading the prop or speaking to a person. The bags flag themselves. */
export function mailMarks(sim: ViewState) {
  const mail = trackedMail(sim);
  if (!mail || mail.stage === 'lake' || mail.stage === 'scope' || mail.stage === 'base') return [];
  const goal = mailGoal(sim, mail);
  if (!goal) return [];
  const pos = sim.players[0]!.pos();
  const range = Math.hypot(pos.x - goal.x, pos.z - goal.z);
  if (range < goal.radius || range > 95) return [];
  return [{ ...goal, color: INK }];
}
