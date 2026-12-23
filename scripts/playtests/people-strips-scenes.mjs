// The scenes of people-strips.mjs. Their functions run in the page and see nothing but their arguments.
const side = [3.4, 1.35, 0];
const front = [0.6, 1.4, 3.4];

const fire = (gun, at = 0.6) => ({
  eye: [2.2, 1.6, 2.2], at: [0, 1.2, 0.2], player: true, frames: 8, every: 4, gun,
  setup: new Function('k', `k.g.give('${gun}'); k.sim.player.inventory.current = '${gun}'; k.track = k.sim.player;`),
  input: new Function('f', `return { aim: true, firePressed: f === 2, fire: f >= 2 && f < 20 };`),
});

export const SCENES = {
  walk: { eye: side, setup: (k) => { k.track = k.person(0, 0, { speed: 1.4 }); }, frames: 8, every: 8 },
  hands: { eye: [0.75, 1.15, 0.9], at: [0.1, 1.0, 0.1], fov: 38, size: [420, 420], frames: 4, every: 30, setup: (k) => { k.track = k.person(0, 0); } },
  guns: {
    eye: [0, 1.5, 4.6], at: [0, 1.05, 0], fov: 46, size: [1500, 640], frames: 1, cols: 1,
    setup: (k) => ['pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'rocket'].forEach((gun, i) => { const c = k.person(-3 + i * 1.2, 0, { gun, heading: 0.5 }); c.aiming = true; c.aimYaw = 0.5; }),
  },
  gunsLow: {
    eye: [0, 1.5, 4.6], at: [0, 1.05, 0], fov: 46, size: [1500, 640], frames: 1, cols: 1,
    setup: (k) => ['pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'rocket'].forEach((gun, i) => { k.person(-3 + i * 1.2, 0, { gun, heading: 0.5 }); }),
  },
  gripPistol: { eye: [-0.9, 1.6, 0.9], at: [-0.05, 1.42, 0.42], fov: 26, size: [500, 500], frames: 2, every: 10, setup: (k) => { const c = k.track = k.person(0, 0, { gun: 'pistol' }); c.aiming = true; c.aimYaw = 0; } },
  gripRifle: { eye: [-0.9, 1.6, 0.9], at: [-0.1, 1.42, 0.25], fov: 34, size: [500, 500], frames: 2, every: 10, setup: (k) => { const c = k.track = k.person(0, 0, { gun: 'rifle' }); c.aiming = true; c.aimYaw = 0; } },
  gripRifleLeft: { eye: [1.1, 1.5, 0.9], at: [0, 1.42, 0.3], fov: 34, size: [500, 500], frames: 2, every: 10, setup: (k) => { const c = k.track = k.person(0, 0, { gun: 'rifle' }); c.aiming = true; c.aimYaw = 0; } },
  aimWalk: { eye: [3.2, 1.4, 1.2], setup: (k) => { const c = k.track = k.person(0, 0, { gun: 'rifle', speed: 1.6 }); c.aiming = true; c.aimYaw = 0; }, frames: 8, every: 8 },
  aimStrafe: { eye: [0.8, 1.4, 3.6], setup: (k) => { const c = k.track = k.person(0, 0, { gun: 'pistol', speed: 1.6, toward: Math.PI / 2 }); c.aiming = true; c.aimYaw = 0; }, each: (f, k) => { k.track.heading = 0; }, frames: 8, every: 8 },
  aimBack: { eye: side, setup: (k) => { const c = k.track = k.person(0, 0, { gun: 'rifle', speed: 1.6, toward: Math.PI }); c.aiming = true; c.aimYaw = 0; }, each: (f, k) => { k.track.heading = 0; }, frames: 8, every: 8 },
  runPistol: { eye: side, setup: (k) => { k.track = k.person(0, 0, { gun: 'pistol', speed: 4.6 }); }, frames: 8, every: 5 },
  runRifle: { eye: side, setup: (k) => { k.track = k.person(0, 0, { gun: 'rifle', speed: 4.6 }); }, frames: 8, every: 5 },
  firePistol: fire('pistol'),
  fireShotgun: fire('shotgun'),
  reload: { eye: [2.0, 1.6, 2.0], at: [0, 1.15, 0.2], player: true, frames: 8, every: 14, setup: (k) => { k.g.give('rifle'); const p = k.sim.player; p.inventory.current = 'rifle'; p.inventory.slot().clip = 5; k.track = p; }, input: (f) => ({ aim: true, reload: f === 0 }) },
  punch: { eye: [3.0, 1.45, 0.4], at: [0, 1.05, 0.5], player: true, frames: 12, cols: 12, size: [230, 400], every: 3, setup: (k) => { k.track = k.sim.player; k.person(0, 1.1, { heading: Math.PI }); }, input: (f) => ({ firePressed: f % 22 === 0 && f >= 0, fire: false }) },
  shotFront: { eye: [4.2, 1.5, 0.4], at: [0, 0.6, -0.4], fov: 40, frames: 12, cols: 6, size: [440, 330], every: 7, setup: (k) => { k.track = null; k.person(0, 0); }, each: (f, k) => { const c = k.made[0]; if (f === 0) k.sim.combat.damageCharacter(c, 30, null, 'bullet', 0, 0, -1); if (f === 24) k.sim.combat.damageCharacter(c, 300, null, 'bullet', 0, 0, -1); } },
  shotRun: { eye: [4.4, 1.5, 0.6], at: [0, 0.55, 0.3], fov: 40, frames: 12, cols: 6, size: [440, 330], every: 7, setup: (k) => { k.track = k.person(0, -1, { speed: 5 }); }, each: (f, k) => { const c = k.made[0]; if (f === 3) k.sim.combat.damageCharacter(c, 300, null, 'bullet', 0.5, 0, 0.8); } },
  shotSide: { eye: [0.6, 1.5, 4.2], at: [0, 0.6, 0], fov: 40, frames: 12, cols: 6, size: [440, 330], every: 7, setup: (k) => { k.track = k.person(0, 0, { gun: 'pistol' }); }, each: (f, k) => { const c = k.made[0]; if (f === 3) k.sim.combat.damageCharacter(c, 300, null, 'bullet', 1, 0, 0); } },
  carHit: {
    eye: [13.5, 1.8, 2.5], at: [7, 0.8, 2.5], fov: 50, frames: 12, cols: 6, size: [500, 330], every: 7, warm: 40,
    setup: (k) => { k.person(7, 0, { heading: 1.2 }); k.v = k.sim.spawnVehicle('sedan', k.home.x + 7, k.home.z - 9, 0); },
    each: (f, k) => { if (f < 14) { k.v.pos.x = k.home.x + 7; if (f < -20) { k.v.pos.z = k.home.z - 9; k.v.vel.z = 0; } else k.v.vel.z = 13; } if (f === 60) k.sim.removeVehicle(k.v); },
  },
  knockUp: { eye: [4.2, 1.5, 0.6], at: [0, 0.6, -0.8], fov: 44, frames: 14, cols: 7, size: [330, 330], every: 12, setup: (k) => { k.person(0, 0); }, each: (f, k) => { const c = k.made[0]; if (f === 0) { c.state = 'knocked'; c.knockTimer = 1.6; c.vel.z = -3.5; c.vel.y = 2.5; c.onGround = false; } } },
  bench: { eye: [2.2, 1.3, 2.4], at: [0, 0.8, 0.2], frames: 8, every: 12, setup: (k) => { const c = k.track = k.person(0, 0); c.sitting = 0; }, each: (f, k) => { k.track.sit = Math.max(0, Math.min(1, f / 54)); } },
  cower: { eye: [2.2, 1.3, 2.4], at: [0, 0.7, 0.2], frames: 6, every: 10, warm: 10, setup: (k) => { k.track = k.person(0, 0, { brain: true }); }, input: (f, k) => { const b = k.track.brain; if (b) { b.mode = f < 0 ? 'idle' : 'cower'; b.modeTimer = 9; } return {}; } },
  phone: { eye: [-0.9, 1.6, 1.9], at: [0, 1.25, 0], frames: 4, every: 20, setup: (k) => { k.track = k.person(0, 0); }, each: (f, k) => { k.track.phoneTimer = 5; } },
  car: { eye: [2.8, 1.75, 2.3], at: [0.3, 0.95, 0.2], fov: 26, size: [560, 420], frames: 2, every: 20, setup: (k) => { const v = k.sim.spawnVehicle('sedan', k.home.x, k.home.z, 0); const c = k.person(3, 0); k.sim.seat(c, v, 0); v.persistent = true; } },
  bike: { eye: [2.4, 1.4, 1.8], at: [0, 0.9, 0], fov: 36, size: [560, 480], frames: 2, every: 20, setup: (k) => { const v = k.sim.spawnVehicle('sportbike', k.home.x, k.home.z, 0); const c = k.person(3, 0); k.sim.seat(c, v, 0); v.persistent = true; } },
  enter: { eye: [5.5, 2.0, 0.5], at: [1, 0.9, 0], fov: 40, player: true, frames: 10, cols: 5, size: [420, 340], every: 9, setup: (k) => { const v = k.sim.spawnVehicle('sedan', k.home.x, k.home.z, 0); v.persistent = true; k.sim.player.pos.x = k.home.x + 3; k.sim.player.pos.z = k.home.z + 1.5; }, input: (f) => ({ enterExit: f === 0 || f === 60 }) },
  swim: { eye: [2.6, 1.6, 1.6], at: [0, 0.9, 0], frames: 8, every: 9, setup: (k) => { const w = k.sim.world; let x = k.home.x, z = k.home.z; for (let r = 50; r < 3000; r += 20) { let hit = false; for (let a = 0; a < 16; a++) { const px = k.home.x + Math.sin(a * 0.39) * r, pz = k.home.z + Math.cos(a * 0.39) * r; if (w.waterDepth(px, pz) > 4 && w.waterDepth(px + 15, pz + 15) > 4) { x = px; z = pz; hit = true; break; } } if (hit) break; } const c = k.track = k.person(x - k.home.x, z - k.home.z, { speed: 1.8 }); k.log = [x, z, c.state]; } },
  crowd: { eye: [0, 1.7, 8], at: [0, 1.2, 0], fov: 60, size: [1600, 900], frames: 1, cols: 1, setup: (k) => { for (let i = 0; i < 24; i++) k.person(-5 + (i % 8) * 1.4 + Math.floor(i / 8) * 0.4, -Math.floor(i / 8) * 2.2, { heading: 0.3 - (i % 5) * 0.15 }); } },
  bat: { eye: [2.6, 1.5, 2.0], at: [0, 1.1, 0.2], player: true, frames: 10, cols: 10, size: [250, 400], every: 3, setup: (k) => { k.g.give('bat'); k.sim.player.inventory.current = 'bat'; k.track = k.sim.player; }, input: (f) => ({ firePressed: f === 2 }) },
  knife: { eye: [2.6, 1.5, 2.0], at: [0, 1.1, 0.2], player: true, frames: 10, cols: 10, size: [250, 400], every: 3, setup: (k) => { k.g.give('knife'); k.sim.player.inventory.current = 'knife'; k.track = k.sim.player; }, input: (f) => ({ firePressed: f === 2 }) },
  throwIt: { eye: [2.6, 1.5, 2.0], at: [0, 1.1, 0.2], player: true, frames: 10, cols: 10, size: [250, 400], every: 6, setup: (k) => { k.g.give('grenade'); k.sim.player.inventory.current = 'grenade'; k.track = k.sim.player; }, input: (f) => ({ aim: f >= 6 && f < 40, firePressed: f === 30 }) },
  chat: { eye: [0.4, 1.5, 3.6], at: [0.4, 1.0, 0], frames: 6, every: 24, size: [400, 400], setup: (k) => { k.a = k.person(0, 0, { heading: 1.2, brain: true }); k.b = k.person(1, 0.3, { heading: -1.9, brain: true }); }, input: (f, k) => { for (const c of [k.a, k.b]) { c.brain.mode = 'chat'; c.brain.group = 3; } return {}; }, each: (f, k) => { for (const c of [k.a, k.b]) if (c.brain) { c.brain.mode = 'chat'; c.brain.group = 3; } k.a.heading = 1.2; k.b.heading = -1.9; k.a.moveSpeed = k.b.moveSpeed = 0; } },
  idle: { eye: [0, 1.5, 4.4], at: [0, 1.0, 0], fov: 44, frames: 3, cols: 1, size: [1400, 520], every: 40, setup: (k) => { for (let i = 0; i < 7; i++) k.person(-3 + i, 0, { heading: 0.2, brain: true }); }, input: (f, k) => { k.made.forEach((c, i) => { if (!c.brain) return; c.brain.mode = 'idle'; c.brain.modeTimer = 9; c.hailTimer = i === 3 ? 2 : 0; c.moveSpeed = 0; }); return {}; } },
  face: { eye: [0.25, 1.68, 0.75], at: [0, 1.62, 0.05], fov: 30, frames: 12, cols: 6, size: [330, 330], every: 9, setup: (k) => { k.track = k.person(0, 0); }, each: (f, k) => { if (f === 60) k.track.phoneTimer = 5; } },
  kerb: { eye: [4.6, 0.7, 0.4], at: [2.6, 0.3, 0], fov: 30, frames: 4, size: [440, 330], every: 10, setup: (k) => { for (let i = 0; i < 4; i++) k.person(2.2 + i * 0.35, -1.2 + i * 0.8, { heading: Math.PI / 2 }); } },
  gangs: { eye: [0, 1.6, 6], at: [0, 1.0, 0], fov: 46, frames: 1, cols: 1, size: [1500, 640], setup: (k) => { for (let i = 0; i < 5; i++) { const c = k.person(-4 + i * 0.8, 0, { role: 'gang', heading: 0.2 }); c.appearance.shirt = i % 2 ? 0x7b1424 : 0x0e7c7b; c.appearance.pants = i % 2 ? 0xd9cfb8 : 0x1b1b1b; } for (let i = 0; i < 3; i++) k.person(0.3 + i * 0.8, 0, { role: 'cop', heading: -0.1 }); k.person(2.9, 0, { role: 'swat', gun: 'rifle' }); } },
};
