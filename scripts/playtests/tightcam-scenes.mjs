// The scenes the on-foot camera is judged on in tight places, getting into and out of vehicles and going into the water:
// where each starts (found in the world, which is the same everywhere) and what the player does, frame by frame at
// 60 fps. scripts/camera-scenes.ts plays them in Node at a fixed step and measures the camera; the playtest
// scripts/playtests/tightcam.mjs plays them in the page for the clips.
//
// `scenes(world)` uses nothing but the world it is given, so the page can run it from its source text.
//
// A scene: { name, at: { x, z, heading, yaw, pitch }, cars?: [{ kind, x, z, heading }], weapon?, steps }. A step lasts `f` frames
// and holds `move` ([x, z]: right, forward, on foot), `throttle` and `brake` (in a vehicle), `sprint`, `aim`, and turns the view at `pan` (rad/s, + to his right) and
// `tilt` (rad/s, + up); `press: 'F'` is the enter/exit key pressed at its start.

export function scenes(world) {
  const hit = { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, collider: null };
  const building = (c) => c.tag === 'building';
  const wallAt = (x, z, dx, dz, len) => (world.grid.raycast(x, world.groundHeight(x, z) + 1, z, dx, 0, dz, len, hit, building) ? hit.t : null);
  const yawOf = (dx, dz) => Math.atan2(dx, dz);
  const out = [];

  // A Midtown sidewalk (road node 7,3): the shop front east of it (with an awning), and that block's north-west corner.
  const n = world.roads.node(7, 3);
  const sx = n.x + n.halfX + 2.2;
  const wz = n.z + n.halfZ + 20;
  const wx = sx + wallAt(sx, wz, 1, 0, 30);
  const block = world.layout.buildings.map((b) => b.tiers[0]).find((t) => t && Math.abs(t.minX - wx) < 0.01 && t.minZ < wz && t.maxZ > wz);
  const west = -Math.PI / 2;

  out.push({
    name: 'wall-back',
    at: { x: wx - 0.4, z: wz, heading: west, yaw: west, pitch: -0.12 },
    steps: [{ f: 45 }, { f: 75, pan: 1 }, { f: 150, pan: -1 }, { f: 75, pan: 1 }, { f: 60, tilt: -1.4 }, { f: 90, tilt: 1.4 }, { f: 30, tilt: -1.4 }, { f: 30 }],
  });
  out.push({
    name: 'wall-backup',
    at: { x: wx - 4.5, z: wz, heading: west, yaw: west, pitch: -0.12 },
    steps: [{ f: 30 }, { f: 100, move: [0, -1] }, { f: 60 }],
  });
  // Walking north along the shop front, the wall at his right hand, the view swinging round toward it and back.
  out.push({
    name: 'along-wall',
    at: { x: wx - 0.75, z: wz - 8, heading: 0, yaw: 0, pitch: -0.12 },
    steps: [{ f: 30 }, { f: 60, move: [0, 1] }, { f: 60, move: [0, 1], pan: 1.3 }, { f: 60, move: [0, 1] }, { f: 60, move: [0, 1], pan: -2.6 }, { f: 60, move: [0, 1], pan: 1.3 }, { f: 30 }],
  });
  // Round the block's north-west corner: north along its west face, then east along its north face, the view following.
  out.push({
    name: 'shop-corner',
    at: { x: block.minX - 0.7, z: block.maxZ - 6, heading: 0, yaw: 0, pitch: -0.12 },
    steps: [{ f: 30 }, { f: 75, move: [0, 1] }, { f: 60, move: [0, 1], pan: Math.PI / 2 }, { f: 30, move: [0, 1] }, { f: 30 }, { f: 120, pan: -Math.PI / 2 }, { f: 120, pan: Math.PI / 2 }, { f: 60, move: [0, 1] }, { f: 30 }],
  });
  // Under the awning: facing out at 0.9 m from the window, the view panning along the front both ways.
  out.push({
    name: 'awning',
    at: { x: wx - 0.9, z: wz - 1, heading: west, yaw: west, pitch: -0.12 },
    steps: [{ f: 45 }, { f: 90, pan: 1.2 }, { f: 180, pan: -1.2 }, { f: 90, pan: 1.2 }, { f: 90, move: [0, 1] }, { f: 30 }],
  });
  // A doorway: the bank's west entrance (x 9.2, z -128 on the round 9 walk), facing out of it, then out.
  out.push({
    name: 'doorway',
    at: { x: 9.2 - 0.6, z: -128, heading: west, yaw: west, pitch: -0.12 },
    steps: [{ f: 45 }, { f: 75, pan: 1.2 }, { f: 150, pan: -1.2 }, { f: 75, pan: 1.2 }, { f: 75, move: [0, 1] }, { f: 30 }],
  });
  // Between two parked sedans 3 m apart side by side, walking in, then a full turn of the view.
  const cz = n.z + n.halfZ + 30;
  const cx = sx - 4.6;
  out.push({
    name: 'between-cars',
    at: { x: cx, z: cz - 4, heading: 0, yaw: 0, pitch: -0.12 },
    cars: [{ kind: 'sedan', x: cx - 1.5, z: cz + 1, heading: 0 }, { kind: 'sedan', x: cx + 1.5, z: cz + 1, heading: 0 }],
    steps: [{ f: 30 }, { f: 75, move: [0, 1] }, { f: 30 }, { f: 240, pan: (2 * Math.PI) / 4 }, { f: 30 }],
  });
  // A narrow alley: the first gap of 1.8 to 4 m between two buildings' walls running north-south, 8 m long or more.
  const rects = world.layout.buildings.map((b) => b.tiers[0]).filter((t) => t);
  let alley = null;
  for (const a of rects) {
    for (const b of rects) {
      const gap = b.minX - a.maxX;
      if (alley || gap < 1.8 || gap > 4) continue;
      const z0 = Math.max(a.minZ, b.minZ);
      const z1 = Math.min(a.maxZ, b.maxZ);
      if (z1 - z0 < 12) continue;
      const mid = (a.maxX + b.minX) / 2;
      let open = true;
      for (let z = z0 + 1; z < z1 - 1 && open; z += 1) open = world.isFree(mid, z, 0.35);
      if (open) alley = { x: mid, z0, z1 };
    }
  }
  out.push({
    name: 'alley',
    at: { x: alley.x, z: alley.z0 + 2, heading: 0, yaw: 0, pitch: -0.12 },
    steps: [{ f: 30 }, { f: 90, move: [0, 1] }, { f: 60, move: [0, 1], pan: 1.5 }, { f: 60, move: [0, 1], pan: -3 }, { f: 60, move: [0, 1], pan: 1.5 }, { f: 30 }],
  });

  // Aiming a pistol: in the open on the sidewalk, then his back 1.2 m from the shop front, the view panning a little.
  out.push({
    name: 'aim',
    weapon: 'pistol',
    at: { x: sx, z: n.z + n.halfZ + 6, heading: 0, yaw: 0, pitch: -0.05 },
    steps: [{ f: 60, aim: true }, { f: 60, aim: true, pan: 0.5 }, { f: 60, aim: true, pan: -0.5 }, { f: 30, aim: true }],
  });
  out.push({
    name: 'aim-wall',
    weapon: 'pistol',
    at: { x: wx - 1.2, z: wz, heading: west, yaw: west, pitch: -0.05 },
    steps: [{ f: 60, aim: true }, { f: 60, aim: true, pan: 0.5 }, { f: 60, aim: true, pan: -0.5 }, { f: 30, aim: true }],
  });

  // Getting into and out of a car, a bike and a boat: him a step off the driver's side, the view on it from behind him
  // at an angle; a short drive, out again.
  const lane = world.roads.nearestLane(sx, n.z + n.halfZ + 10).lane;
  const s = Math.max(5, Math.min(lane.length - 5, (sx - lane.sx) * lane.dx + (n.z + n.halfZ + 10 - lane.sz) * lane.dz));
  const vx = lane.sx + lane.dx * s;
  const vz = lane.sz + lane.dz * s;
  const h = lane.heading;
  // Left of the vehicle is (cos h, -sin h).
  for (const kind of ['sedan', 'sportbike']) {
    const off = kind === 'sedan' ? 0.9 + 1.2 : 1.4;
    const px = vx + Math.cos(h) * off;
    const pz = vz - Math.sin(h) * off;
    out.push({
      name: kind === 'sedan' ? 'car' : 'bike',
      at: { x: px, z: pz, heading: yawOf(vx - px, vz - pz), yaw: yawOf(vx - px, vz - pz) + 0.5, pitch: -0.12 },
      cars: [{ kind, x: vx, z: vz, heading: h }],
      steps: [{ f: 30 }, { f: 150, press: 'F' }, { f: 90, throttle: true }, { f: 75, brake: true }, { f: 45 }, { f: 120, press: 'F' }],
    });
  }
  // Out of the car at speed: a bail.
  {
    const px = vx + Math.cos(h) * 2.1;
    const pz = vz - Math.sin(h) * 2.1;
    out.push({
      name: 'car-bail',
      at: { x: px, z: pz, heading: yawOf(vx - px, vz - pz), yaw: yawOf(vx - px, vz - pz) + 0.5, pitch: -0.12 },
      cars: [{ kind: 'sedan', x: vx, z: vz, heading: h }],
      steps: [{ f: 30 }, { f: 150, press: 'F' }, { f: 120, throttle: true }, { f: 150, press: 'F' }],
    });
  }
  // A speedboat beside the Marina's main deck, him on the deck's edge facing it.
  const m = world.layout.pois.find((p) => p.id === 'marina');
  let edge = m.z;
  while (world.groundHeight(m.x, edge + 0.25) > -1) edge += 0.25;
  out.push({
    name: 'boat',
    at: { x: m.x, z: edge - 0.8, heading: 0, yaw: 0.5, pitch: -0.12 },
    cars: [{ kind: 'speedboat', x: m.x, z: edge + 2.2, heading: Math.PI / 2 }],
    steps: [{ f: 30 }, { f: 150, press: 'F' }, { f: 120, throttle: true }, { f: 90, brake: true }, { f: 60 }, { f: 150, press: 'F' }],
  });

  // Off the beach into the sea (he swims from about 1.05 m deep) and back out, the view kept on him.
  const bz = (world.layout.bounds.landMinZ + world.layout.bounds.landMaxZ) / 2;
  const bx = world.layout.bounds.beachStartX + 40;
  out.push({
    name: 'beach',
    at: { x: bx, z: bz, heading: Math.PI / 2, yaw: Math.PI / 2, pitch: -0.12 },
    steps: [{ f: 30 }, { f: 660, move: [0, 1] }, { f: 90 }, { f: 90, pan: Math.PI / 1.5 }, { f: 720, move: [0, 1] }, { f: 30 }],
  });
  // Off the west quay into the sea: a few steps to its edge and over, a moment treading water, then a look round.
  const b = world.layout.bounds;
  let quay = null;
  for (let z = b.landMinZ + 40; z < b.landMaxZ - 40 && !quay; z += 7) {
    for (let x = b.landMinX + 6; x > b.landMinX - 1; x -= 0.5) {
      if (!world.isFree(x, z, 0.6) || world.waterDepth(x, z) > -0.3) continue;
      let deep = true;
      for (let d = 15; d <= 60 && deep; d += 5) deep = world.waterDepth(x - d, z) > 1.5;
      if (deep) {
        quay = { x, z };
        break;
      }
    }
  }
  let qx = quay.x;
  while (world.groundHeight(qx - 0.25, quay.z) > -1) qx -= 0.25;
  out.push({
    name: 'quay',
    at: { x: qx + 4, z: quay.z, heading: west, yaw: west, pitch: -0.12 },
    steps: [{ f: 30 }, { f: 120, move: [0, 1] }, { f: 120 }, { f: 120, pan: Math.PI / 2 }, { f: 120, pan: -Math.PI / 2 }, { f: 60, move: [0, 1] }, { f: 30 }],
  });
  return out;
}
