// Eight fixed views down the city's streets, to count the people in them (scripts/react/views.ts) and to look at
// (react.mjs, part views): each stands near one end of the pavement whose middle is nearest (x, z) and looks along it.
export const VIEWS = [
  { name: 'shop-avenue', x: 6, z: -218 },
  { name: 'shop-street', x: 88, z: -218 },
  { name: 'offices', x: -48, z: -163 },
  { name: 'hills', x: -193, z: -420 },
  { name: 'docks', x: -322, z: 178 },
  { name: 'south-shops', x: -14, z: 218 },
  { name: 'beach-avenue', x: 459, z: 44 },
  { name: 'promenade', x: 500, z: 0, promenade: true },
];

/** Where the view stands and which way it looks (yaw as a heading). `promenade`: only the walks on the sea's side of the last road along the beach. */
export function standOf(walk, view) {
  // (On a plan whose beach road is no straight line at x = 480: the walk furthest out to sea there.)
  if (view.promenade && !walk.walkEdges.some(([a, b]) => Math.min(walk.nodes[a].x, walk.nodes[b].x) >= 480 && Math.abs(walk.nodes[a].x - walk.nodes[b].x) <= 5 && Math.abs(walk.nodes[a].z - walk.nodes[b].z) >= 40)) {
    const out = ([a, b]) => {
      const [p, q] = [walk.nodes[a], walk.nodes[b]];
      return Math.hypot(p.x - q.x, p.z - q.z) < 40 || Math.abs(p.z + q.z) > 300 ? -Infinity : Math.min(p.x, q.x);
    };
    const [a, b] = walk.walkEdges.reduce((m, e) => (out(e) > out(m) ? e : m));
    const m = { x: (walk.nodes[a].x + walk.nodes[b].x) / 2, z: (walk.nodes[a].z + walk.nodes[b].z) / 2 };
    return standOf(walk, { ...view, ...m, promenade: false });
  }
  let best = null;
  let near = Infinity;
  for (const [a, b] of walk.walkEdges) {
    const [p, q] = [walk.nodes[a], walk.nodes[b]];
    const length = Math.hypot(p.x - q.x, p.z - q.z);
    if (length < 40 || (view.promenade && (Math.min(p.x, q.x) < 480 || Math.abs(p.x - q.x) > 5))) continue;
    const d = Math.hypot((p.x + q.x) / 2 - view.x, (p.z + q.z) / 2 - view.z);
    if (d >= near) continue;
    near = d;
    best = { x: p.x + ((q.x - p.x) * 5) / length, z: p.z + ((q.z - p.z) * 5) / length, yaw: Math.atan2(q.x - p.x, q.z - p.z) };
  }
  return best;
}
