// The scenes of people-strips.mjs. Their functions run in the page and see nothing but their arguments.
const side = [3.4, 1.35, 0];
const front = [0.6, 1.4, 3.4];

const fire = (gun, at = 0.6) => ({
  eye: [2.2, 1.6, 2.2], at: [0, 1.2, 0.2], player: true, frames: 8, every: 4, gun,
  setup: new Function('k', `k.g.give('${gun}'); k.sim.player.inventory.current = '${gun}'; k.track = k.sim.player;`),
  input: new Function('f', `return { aim: true, firePressed: f === 2, fire: f >= 2 && f < 20 };`),
});

/** In at `press` and out at `off` (steps), from `out` m to the car's left and `ahead` m along it. */
const door = ({ kind = 'sedan', out = 1.6, ahead = 0.3, press = 0, off = 100, driver = false, eye, at = [0.7, 0.85, 0], every = press < 0 ? 6 : 7 }) => ({
  eye, at, fov: 40, player: true, frames: 15, cols: 5, size: [440, 360], every, warm: Math.max(100, 60 - press),
  setup: new Function('k', `const v = k.v = k.sim.spawnVehicle('${kind}', k.home.x, k.home.z, 0); v.persistent = true; const p = k.sim.player.pos; p.x = k.home.x + ${out} * (1 + (v.halfW - 0.9) * 0.6); p.z = k.home.z + ${ahead}; if (${driver}) k.sim.seat(k.person(5, 0), v, 0);`),
  input: new Function('f', `return { enterExit: f === ${press} || f === ${off} };`),
});

/** Two on a bike, standing or on the move: from its left, ahead, its right and behind, then the hands and the feet. */
const EYES = [[[3.0, 1.2, 0.2], [0, 0.8, 0]], [[1.7, 1.5, 2.6], [0, 0.85, 0]], [[-3.0, 1.2, 0.2], [0, 0.8, 0]], [[1.6, 1.7, -2.6], [0, 0.85, 0]], [[0.95, 1.55, 1.15], [0.12, 1.05, 0.25]], [[1.1, 0.75, 0.9], [0.12, 0.4, 0]], [[-0.95, 1.6, 0.95], [-0.12, 1.05, 0.25]], [[-1.1, 0.75, 0.9], [-0.12, 0.4, 0]]];
const riders = (kind, { two = true, go = 0, height = 1 } = {}) => ({
  eye: EYES[0][0], at: EYES[0][1], fov: 40, frames: 8, cols: 4, size: [540, 460], every: 12, player: true, warm: go ? 70 : 60,
  setup: new Function('k', `const v = k.v = k.track = k.sim.spawnVehicle('${kind}', k.home.x, k.home.z, 0); v.persistent = true; k.eyes = ${JSON.stringify(EYES)}; const p = k.sim.player; p.pos.x = v.pos.x; p.pos.z = v.pos.z; k.sim.seat(p, v, 0); if (${two}) k.sim.seat(k.person(4, 0, { height: ${height} }), v, 1);`),
  each: (f, k) => { const e = k.eyes[Math.min(7, Math.max(0, Math.floor((f + 1) / 12)))]; k.eye = e[0]; k.at = e[1]; },
  input: new Function('f', `return { throttle: ${go} };`),
});

/** Mama Lou saying a line of hers, seen from `eye`. */
const says = (eye) => ({
  eye, at: [0, 1.57, 0], fov: 16, frames: 24, cols: 6, size: [380, 340], every: 6, warm: 50, player: true,
  before: (k) => { k.log = []; k.game.audio.unlock(); k.sim.events.emit('subtitle', { speaker: 'Mama Lou', text: 'Kai Navarro! Six years inside and you still walk like you own the street.', duration: 8 }); },
  setup: (k) => { delete k.game.audio.dialogue.mouth; const p = k.sim.player; p.pos.x = k.home.x + 0.4; p.pos.z = k.home.z + 2.2; k.lou = k.person(0, 0, { contact: 'lou' }); k.lou.contact = 'lou'; k.lou.talk = { speaks: true, to: p, gives: '' }; k.eye[1] = 1.62 * k.lou.appearance.height; k.at[1] = 1.57 * k.lou.appearance.height; },
  each: (f, k) => {
    if (f < 0) return;
    const t0 = performance.now(); while (performance.now() - t0 < 12);
    if (f % 6 === 0) { const m = { open: 0, wide: 0 }; const is = k.game.audio.mouthOf(k.lou, null, m); k.log.push(is ? `${m.open.toFixed(2)}/${m.wide.toFixed(1)}` : '-'); }
  },
});

/**
 * The story's people face to face: `lines` [s from the start, text, who says it] and `gift` handed over. `id`: a contact in
 * his own place, the buyer, or the sergeant with his hands up; `guest`: the Nightjar's owner beside them, and seen.
 */
const meets = (id, speaker, lines, { gift = null, guest = false, car = null, eye = [-0.95, 1.58, 1.0], at = [0, 1.36, 0], fov = 44, every = 24 } = {}) => {
  const said = lines.map(([t, text, who]) => [t, text, who ?? speaker]);
  return {
    eye, at, fov, frames: 28, cols: 7, size: [360, 400], every, warm: 40, player: true,
    before: new Function('k', `k.log = []; k.game.audio.unlock(); k.clips = []; return (async () => {
      // (Each clip is fetched here, and its mouth goes by the pictures' clock: they take longer than it does.)
      for (const [, text, speaker] of ${JSON.stringify(said)}) { k.sim.events.emit('subtitle', { speaker, text, duration: 1 }); await new Promise((r) => setTimeout(r, 700)); const d = k.game.audio.dialogue; k.clips.push(d.line ? { ...d.line } : null); }
      k.game.audio.dialogue.cut();
    })();`),
    setup: new Function('k', `
      const p = k.sim.player; const people = k.sim.missions.people; k.log = ['clips ' + k.clips.map((c) => !!c)];
      if (people.scene) people.end(people.scene);
      delete people.guestSpeaking; k.scene = null; k.saying = '';
      const d = k.game.audio.dialogue; const own = Object.getPrototypeOf(d).mouth; d.line = null; k.clip = null;
      d.mouth = function (out) { const l = this.line; this.line = k.clip && { ...k.clip, offset: 0, startedAt: this.ctx.currentTime - (k.now - k.from) / 60 }; const r = own.call(this, out); this.line = l; return r; };
      k.g.setTime(12);
      if (${id !== 'buyer' && id !== 'sergeant' && !car}) {
        k.g.markDone(...k.sim.missions.defs.map((d) => d.id));
        const poi = k.g.poi('${id}'); k.g.teleport(poi.x, poi.z); k.home = { x: poi.x, z: poi.z };
        // (The one of a scene before was cleared away with everybody else.)
        people.dismiss('${id}'); people.missed.clear();
        k.c = people.call('${id}');
        const guests = [];
        if (${guest}) { const c = k.person(1, 1, { role: 'mission', height: 0.97, build: 1.05 }); c.contact = 'owner'; guests.push({ c, name: 'The Owner' }); }
        k.scene = people.begin('${id}', { gift: ${JSON.stringify(gift)}, guests });
        k.log.push(k.scene ? 'scene' : 'no scene');
        if (${guest}) { people.guestSpeaking = () => (k.saying === 'The Owner' ? guests[0].c : null); k.c = guests[0].c; }
      } else {
        const up = ${id === 'sergeant'};
        k.c = k.person(0, 0, { role: 'mission', height: up ? 1.02 : 1, build: up ? 1.12 : 1, pretend: up ? { mode: 'cower', threat: p } : undefined });
        p.pos.x = k.home.x; p.pos.z = k.home.z + (up ? 2.6 : 1.55); p.heading = Math.PI;
        if (up) { k.c.contact = 'sergeant'; k.c.surrendered = true; }
        if (${!!car}) { const v = k.v = k.sim.spawnVehicle('${car}', k.home.x, k.home.z, 0); v.persistent = true; k.c.contact = '${id}'; k.sim.seat(p, v, 0); k.sim.seat(k.c, v, 1); }
      }
      k.track = ${!!car} ? k.v : k.c; const h = ${!!car} ? 0 : k.c.heading; const turn = (v) => [v[0] * Math.cos(h) + v[2] * Math.sin(h), v[1], v[2] * Math.cos(h) - v[0] * Math.sin(h)];
      k.eye = turn(${JSON.stringify(eye)}); k.at = turn(${JSON.stringify(at)});`),
    each: new Function('f', 'k', `
      const lines = ${JSON.stringify(said)}; const n = lines.findIndex(([s]) => Math.round(s * 60) === f);
      if (n >= 0) {
        const lasts = k.clips[n] ? k.clips[n].buffer.duration + 0.3 : 3; k.until = f + lasts * 60; k.saying = lines[n][2];
        const people = k.sim.missions.people;
        if (k.scene) { people.line(k.scene, n, lines.length, k.saying); if (k.saying === '${speaker}') { people.talker = k.scene.contact; people.talkUntil = k.sim.time + lasts; } }
        k.R.crowd.noteSaid(k.saying, lines[n][1], lasts);
        k.clip = k.clips[n]; k.from = f;
      }
      if (f > k.until) k.saying = '';
      k.now = f + 1;
      if (${id === 'buyer' && !car}) k.c.talk = f >= 0 ? { speaks: f < k.until, to: k.sim.player, gives: null } : null;
      if (f < 0) return;
      const st = k.R.crowd.avatars.states.get(k.c); const e = st?.body?.eyes;
      if (e) { if (e.blink > 0.5 && !k.shut) k.blinks = (k.blinks ?? 0) + 1; k.shut = e.blink > 0.5; }
      if (f % ${every} === 0) { const m = { open: 0, wide: 0 }; k.log.push((k.c.talk ? (k.c.talk.speaks ? 'says ' : 'hears ') : '- ') + (k.game.audio.mouthOf(k.c, null, m) ? m.open.toFixed(2) : '.') + (e ? ' eyes ' + e.yaw.toFixed(2) : '')); }
      if (f === ${28 * every - 1}) { k.log.push('blinks ' + k.blinks); k.blinks = 0; }`),
  };
};

/**
 * Somebody in his own running job: `play(k, run)` takes the mission `id` as far as the first of `lines`, whoever is in it
 * goes by the mission's script from there on, and `who(k)` is the one looked at (`eye` and `at` by his heading then).
 */
const job = (id, lines, { play, who, eye, at, fov, every = 24, frames = 28 }) => ({
  eye, at, fov, frames, cols: 7, size: [360, 400], every, warm: 24, player: true,
  before: new Function('k', `k.game.audio.unlock(); k.spoken = {}; return (async () => {
    for (const [speaker, text] of ${JSON.stringify(lines)}) { k.sim.events.emit('subtitle', { speaker, text, duration: 1 }); await new Promise((r) => setTimeout(r, 700)); const d = k.game.audio.dialogue; k.spoken[text] = d.line ? { ...d.line } : null; }
    k.game.audio.dialogue.cut();
  })();`),
  setup: new Function('k', `
    const { sim, g } = k; const d = k.game.audio.dialogue; const own = Object.getPrototypeOf(d).mouth;
    k.log = ['clips ' + Object.values(k.spoken).map((c) => !!c)]; k.now = 0; k.clip = null; d.line = null;
    d.mouth = function (out) { const l = this.line; this.line = k.clip && { ...k.clip, offset: 0, startedAt: this.ctx.currentTime - (k.now - k.from) / 60 }; const r = own.call(this, out); this.line = l; return r; };
    sim.events.on('subtitle', (e) => { if (!e.text) return; k.log.push((k.now / 60).toFixed(1) + ' ' + e.speaker + ': ' + e.text); k.clip = k.spoken[e.text] ?? null; k.from = k.now; k.last = e.text; });
    const run = (until, max) => { for (let i = 0; i < max * 60; i++) { if (until()) return; k.tick(); } throw new Error('stuck at ' + sim.missions.active?.objectiveText + ' / ' + k.last); };
    const all = sim.missions.defs.map((m) => m.id); sim.progress.missionsDone.length = 0; g.markDone(...all.slice(0, all.indexOf('${id}')));
    if (sim.missions.people.scene) sim.missions.people.end(sim.missions.people.scene);
    g.setTime(15);
    k.log.push('starts ' + g.startMission('${id}'));
    (${play})(k, run);
    k.c = (${who})(k);
    const h = k.c.heading; const turn = (v) => [v[0] * Math.cos(h) + v[2] * Math.sin(h), v[1], v[2] * Math.cos(h) - v[0] * Math.sin(h)];
    k.home = { x: k.c.pos.x, z: k.c.pos.z }; k.eye = turn(${JSON.stringify(eye)}); k.at = turn(${JSON.stringify(at)});
    k.now = k.from = -24;`),
  each: new Function('f', 'k', `k.now = f + 1;
    if (f >= 0 && f % ${every} === 0) { const b = k.R.crowd.avatars.states.get(k.c)?.body; k.log.push((f / 60).toFixed(1) + (b?.gesture ? ' ' + b.gesture.temper + b.gesture.which : '')); }`),
});

/**
 * People stood or sat about in the city: `who` [along (m), what he does, the least and the most of his habits' hash] from the
 * first post of `kind` in `district` (its `skip`th), seen from `eye` (along, up, out from the wall) towards `at`.
 */
const about = ({ kind, district = 'midtown', skip = 0, who = [], eye, at, act = '', ...rest }) => ({
  eye: [0, 0, 0], at: [0, 0, 0], fov: 34, frames: 10, cols: 5, size: [420, 400], every: 48, warm: 90, player: true, ...rest,
  setup: new Function('k', `
    const L = k.sim.peds.life;
    const hash = (id, salt) => { let h = Math.imul(id ^ (salt * 0x9e3779b1), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    let p;
    if ('${kind}' === 'bench') {
      L.want = () => 2;
      const b = L.benches.filter((b) => b.district === '${district}')[${skip}];
      k.sim.player.pos.x = b.x; k.sim.player.pos.z = b.z;
      for (let i = 0; i < 400 && !(b.seats[0] && b.seats[1] && b.seats[0].sit === 1 && b.seats[1].sit === 1 && (${act || 'true'})(b.seats, hash)); i++) { for (const c of [...k.sim.characters]) if (!c.isPlayer && (b.seats.includes(c) || i % 20 === 19)) k.sim.removeCharacter(c); b.seats.fill(null); for (let j = 0; j < 40 && !(b.seats[0] && b.seats[1]); j++) L.spawnSeated(0, true); }
      for (const c of [...k.sim.characters]) if (!c.isPlayer && !b.seats.includes(c)) k.sim.removeCharacter(c);
      for (const c of b.seats) c.persistent = true;
      p = { x: b.x, z: b.z, yaw: Math.atan2(b.fx, b.fz) };
    } else p = L.posts.filter((p) => p.kind === '${kind}' && p.district === '${district}')[${skip}];
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    const to = (along, up, out) => [along * c + out * s, up, -along * s + out * c];
    k.home = { x: p.x, z: p.z };
    k.eye = to(...${JSON.stringify(eye)}); k.at = to(...${JSON.stringify(at)});
    const far = to(${eye[0]} + 3, 0, ${eye[2]} + 5);
    k.sim.player.pos.x = p.x + far[0]; k.sim.player.pos.z = p.z + far[2]; k.sim.player.pos.y = k.sim.world.groundHeight(k.sim.player.pos.x, k.sim.player.pos.z);
    for (const [along, act, lo, hi, turn] of ${JSON.stringify(who)}) {
      const [x, , z] = to(along, 0, 0);
      for (let i = 0; i < 500; i++) {
        const m = k.person(x, z, { heading: p.yaw + (turn ?? 0), speed: act === 'walk' ? 1.4 : 0 });
        m.owner = 'ped'; m.act = act === 'walk' ? 'none' : act;
        const h = hash(m.id, 81);
        if (h >= lo && h < hi) { if (act === 'walk') k.track = m; break; }
        k.made.pop(); k.sim.removeCharacter(m);
      }
    }`),
});

/** The player from the side, going one way and then as `keys` says (by frame). */
const steps = (keys, { eye = [4.6, 1.3, 0.4], at = [0, 0.95, 0.2], frames = 18, every = 4, warm = 70 } = {}) => ({
  eye, at, fov: 34, player: true, frames, cols: 9, size: [240, 330], every, warm,
  setup: (k) => { k.track = k.sim.player; },
  input: new Function('f', `return (${keys})(f);`),
});

/** The player and someone `d` m ahead whose id gives him a nature in [lo, hi) (PedSystem.struckBy), pressing at the frames `at`. */
const brawl = ({ d = 1.2, lo = 0.45, hi = 1, press = [0, 20, 40], run = false, aim = false, role = 'civilian', eye = [5.2, 1.6, 1.1], frames = 24, every = 4, who = 1 }) => ({
  eye, at: [0, 0.95, 1.1], fov: 38, player: true, frames, cols: 6, size: [420, 330], every, warm: role === 'gang' ? 6 : 40,
  setup: new Function('k', `
    k.track = k.sim.player; k.g.godMode(false); const sim = k.sim; const p = sim.player; p.health = p.maxHealth;
    const hash = (id) => { let h = 0x9e3779b9; for (const x of [id, 77]) { let q = Math.imul(x, 0xcc9e2d51); q = (q << 15) | (q >>> 17); q = Math.imul(q, 0x1b873593); h ^= q; h = (h << 13) | (h >>> 19); h = (Math.imul(h, 5) + 0xe6546b64) | 0; } h ^= 2; h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
    for (let n = 0; n < ${who}; n++) for (let i = 0; i < 300; i++) {
      const c = k.person(n ? (n % 2 ? 1.3 : -1.3) : 0, ${d} + n * 0.4, { role: '${role}', brain: true, heading: Math.PI });
      const h = hash(c.id);
      if ('${role}' === 'gang' || (h >= ${lo} && h < ${hi})) { const b = sim.peds.makeGangBrain(c.pos.x, c.pos.z); b.brave = '${role}' === 'gang'; b.mode = 'idle'; b.modeTimer = 1e6; c.brain = b; if ('${role}' === 'gang') sim.peds.fight(c, p); break; }
      k.made.pop(); sim.removeCharacter(c);
    }`),
  input: new Function('f', `return { aim: ${aim}, moveZ: ${run} && f < 0 ? 1 : 0, sprint: ${run}, firePressed: ${JSON.stringify(press)}.includes(f) };`),
});

export const SCENES = {
  duck: { eye: [3.4, 1.7, 3.0], at: [0.2, 0.95, 0.2], fov: 30, frames: 12, cols: 6, size: [420, 330], every: 5, setup: (k) => { const v = k.sim.spawnVehicle('sedan', k.home.x, k.home.z, 0); v.persistent = true; k.sim.seat(k.person(5, 0), v, 0); }, each: (f, k) => { k.made[0].act = f > 4 && f < 44 ? 'duck' : 'none'; } },
  bailOut: { eye: [6.2, 1.8, 3.4], at: [1.4, 0.9, 0.6], fov: 44, frames: 16, cols: 4, size: [520, 360], every: 6, setup: (k) => { const v = k.v = k.sim.spawnVehicle('sedan', k.home.x, k.home.z, 0); v.persistent = true; k.sim.seat(k.person(5, 0), v, 0); }, each: (f, k) => { const c = k.made[0]; if (f === 4) { k.sim.unseat(c); c.pos.x = k.v.pos.x + k.v.halfW + 0.7; c.pos.z = k.v.pos.z; c.act = 'none'; k.v.doorOpen = true; } if (f < 4) c.act = 'duck'; if (f > 6) { c.heading = 0.5; c.moveX = Math.sin(0.5); c.moveZ = Math.cos(0.5); c.moveSpeed = 5.6; } } },
  crouchMove: steps('(f) => ({ crouch: f >= 0 && f < 130, moveZ: f > 24 && f < 100 ? 1 : 0 })', { every: 8, warm: 40 }),
  crouchAim: { eye: [2.6, 1.3, 1.6], at: [0, 0.8, 0.2], fov: 40, player: true, frames: 10, cols: 5, size: [360, 330], every: 6, setup: (k) => { k.g.give('rifle'); k.sim.player.inventory.current = 'rifle'; k.track = k.sim.player; }, input: (f) => ({ crouch: true, aim: f > 14, firePressed: f === 40, fire: f >= 40, moveX: f > 46 ? 1 : 0 }) },
  crouchPistol: { eye: [2.0, 1.3, 2.0], at: [0, 0.8, 0.2], fov: 40, player: true, frames: 5, cols: 5, size: [360, 330], every: 8, setup: (k) => { k.g.give('pistol'); k.sim.player.inventory.current = 'pistol'; k.track = k.sim.player; }, input: (f) => ({ crouch: true, aim: true, pitch: f > 20 ? 0.4 : 0 }) },
  crouchView: { playerCamera: true, player: true, frames: 6, cols: 3, size: [640, 360], every: 10, setup: (k) => { const v = k.sim.spawnVehicle('sedan', k.home.x, k.home.z + 2.2, Math.PI / 2); v.persistent = true; k.g.give('pistol'); k.sim.player.inventory.current = 'pistol'; }, input: (f) => ({ crouch: f > 12, aim: f > 36 }) },
  // Faces close up, a row a person: calm, an ah, an ee, an oo, a smile, anger, fear, and struck.
  faces: {
    eye: [0.28, 1.64, 1.0], at: [0, 1.6, 0], fov: 22, frames: 48, cols: 8, size: [300, 330], every: 16, warm: 1,
    setup: (k) => { k.voice = k.R.crowd.voice; k.set = (n) => { for (const c of k.made.splice(0)) k.sim.removeCharacter(c); k.c = k.person(0, 0, { role: n === 4 ? 'player' : n === 5 ? 'gang' : 'civilian' }); k.o = k.person(0.6, 2.4, { heading: Math.PI }); }; },
    each: (f, k) => {
      if (f < 0) return;
      const shot = Math.floor((f + 15) / 16);
      const [who, how] = [Math.floor(shot / 8), shot % 8];
      if (k.who !== who) { k.who = who; k.set(who); const y = k.c.appearance.height * 1.62; k.eye = [0.28, y + 0.03, 1.0]; k.at = [0, y - 0.01, 0]; }
      const say = [null, [1, 0], [0.45, 1], [0.6, -1]][how];
      k.R.crowd.voice = say ? (c, out) => { out.open = say[0]; out.wide = say[1]; return true; } : null;
      const mode = { 4: 'chat', 5: 'fight', 6: 'flee' }[how];
      k.c.pretend = mode ? { mode, threat: null, target: null, group: 1 } : null;
      k.o.pretend = mode === 'chat' ? { ...k.c.pretend } : null;
      if (how === 7 && f % 16 === 12) k.R.crowd.noteHit(k.c, 0.3, -1, 12, 'head', 'melee');
    },
  },
  // Mama Lou says a line of hers, its clip playing as fast as the pictures are taken (log: how her mouth is, s of the clip).
  voice: says([0.05, 1.62, 1.2]),
  voiceSide: says([0.85, 1.62, 0.85]),
  // The story's other people face to face: a line, a second one with what goes with it, and the wait after it.
  dex: meets('dex', 'Dex Moreau', [[0.2, 'The Tiburones keep three vans full of my merchandise. They stole it. I want it gone.'], [6.2, 'Burn every van. A gift for the job.']], { gift: 'gun' }),
  vera: meets('vera', 'Vera Salgado', [[0.2, 'The sergeant told the Tiburones who was watching. Now they are coming here. To my hotel.'], [6.2, 'Take this and hold the door. Nobody walks into Hotel Salgado without a reservation.']], { gift: 'gun' }),
  owner: meets('vera', 'Vera Salgado', [[0.2, 'Kai. There is a man in my car.'], [2.8, 'Look at her! Look what he did to her!', 'The Owner'], [6.6, 'He looked at the dents and paid half. Half, Kai.']], { guest: true }),
  ownerCar: meets('owner', 'The Owner', [[0.2, 'Do you know how long one waits for this yellow? Eleven months!'], [6.2, 'That panel was perfect! I used to say good night to it!']], { car: 'sports', eye: [-2.3, 1.02, 0.6], at: [-0.38, 0.9, -0.3], fov: 26 }),
  ownerCarFront: meets('owner', 'The Owner', [[0.2, 'Do you know how long one waits for this yellow? Eleven months!'], [6.2, 'That panel was perfect! I used to say good night to it!']], { car: 'sports', eye: [-0.8, 1.12, 2.9], at: [-0.36, 0.9, -0.2], fov: 18 }),
  dexFace: meets('dex', 'Dex Moreau', [[0.1, 'Benny will be very quiet from now on. Come see me, there is more.']], { eye: [-0.42, 1.68, 0.95], at: [0, 1.64, 0], fov: 19, every: 9 }),
  veraFace: meets('vera', 'Vera Salgado', [[0.1, 'At my own hotel? You will pay for that, Kai.']], { eye: [-0.42, 1.64, 0.95], at: [0, 1.6, 0], fov: 19, every: 9 }),
  sergeantFace: meets('sergeant', 'The Sergeant', [[0.1, 'You hit a man with his hands up! There are rules! I sell them!']], { eye: [-0.42, 1.7, 0.95], at: [0, 1.66, 0], fov: 19, every: 9 }),
  buyer: meets('buyer', 'Buyer', [[0.6, 'You are late. No, you are early. Even my watch is nervous. Give it here.']]),
  sergeant: meets('sergeant', 'The Sergeant', [[0.4, 'Do not shoot! I am a police officer! No. Wait. Forget I said that.'], [6.4, 'That is my pension! That is my pension, blowing into a field!']], { eye: [-1.0, 1.6, 1.25], at: [0, 1.48, 0], fov: 50 }),
  // Life on the pavement: against a wall, a cigarette close up, a bus stop, a talk on a bench, one reading there, a call.
  walls: about({ kind: 'wall', skip: 6, who: [[0, 'smoke', 0, 1], [1.1, 'lean', 0.25, 0.6], [2.2, 'lean', 0, 0.2], [3.2, 'lean', 0.65, 1]], eye: [3.4, 1.5, 4.6], at: [1.5, 0.95, 0], size: [560, 400], frames: 6, cols: 3 }),
  wallSide: about({ kind: 'wall', district: 'downtown', skip: 4, who: [[0, 'smoke', 0, 1], [1.1, 'lean', 0.25, 0.6]], eye: [-3.2, 1.3, 0.4], at: [0, 0.95, -0.1], frames: 5 }),
  cigarette: about({ kind: 'wall', skip: 6, who: [[0, 'smoke', 0, 1]], eye: [0.6, 1.55, 1.7], at: [0, 1.4, 0], fov: 30, frames: 20, every: 26 }),
  cigaretteSide: about({ kind: 'wall', skip: 6, who: [[0, 'smoke', 0, 1]], eye: [1.5, 1.5, 0.9], at: [0, 1.3, 0], fov: 36, frames: 20, every: 26 }),
  cigaretteNight: about({ kind: 'wall', skip: 6, who: [[0, 'smoke', 0, 1]], eye: [0.9, 1.55, 2.2], at: [0, 1.25, 0], fov: 34, frames: 10, every: 52, time: 23 }),
  busStop: about({ kind: 'bus', who: [[0, 'wait', 0.65, 1], [0.8, 'wait', 0.25, 0.6, -0.3], [1.7, 'wait', 0.65, 1, 0.2]], eye: [-2.2, 1.7, 5.4], at: [0.2, 1.4, 0], frames: 9, cols: 3, size: [560, 420] }),
  benchTalk: about({ kind: 'bench', act: '(s, h) => h(s[0].id + s[1].id, 83) > 0.3', eye: [0.5, 1.35, 3.0], at: [0, 0.85, 0], frames: 10, every: 40 }),
  benchReads: about({ kind: 'bench', skip: 1, act: '(s, h) => h(s[0].id + s[1].id, 83) < 0.3 && h(s[0].id, 81) < 0.4', eye: [0.5, 1.35, 3.0], at: [0, 0.85, 0], frames: 5 }),
  // Two talking, and people the player runs past.
  chatters: { eye: [2.3, 1.55, 0.2], at: [0, 1.35, 0], fov: 30, frames: 12, cols: 6, size: [420, 340], every: 34, warm: 60, player: true, setup: (k) => { k.sim.player.pos.x += 30; for (const [z, h] of [[-0.45, 0], [0.45, Math.PI]]) k.person(0, z, { heading: h, pretend: { mode: 'chat', group: 7 } }); } },
  glance: { eye: [-3.4, 1.6, 6.4], at: [0.6, 1.2, 0], fov: 34, frames: 10, cols: 5, size: [440, 320], every: 14, warm: 1, player: true, setup: (k) => { for (let i = 0; i < 4; i++) k.person(1.2 + (i % 2) * 0.5, -3 + i * 1.7, { heading: -1.2 }); k.sim.player.pos.x = k.home.x - 1.6; k.sim.player.pos.z = k.home.z - 7; }, input: (f) => ({ moveZ: 1, sprint: true }) },
  brawlShove: brawl({ lo: 0, hi: 0.25, press: [0], frames: 36, every: 4 }),
  // Shoved twice with his guard up, by the simulation's own hand: every frame, for the one in which it drops.
  brawlPush: { ...brawl({ press: [0], frames: 36, every: 2 }), each: (f, k) => { const c = k.made[k.made.length - 1]; if (f === 24 || f === 56) { c.fireCooldown = c.staggerTimer = 0; k.sim.combat.shove(c, k.sim.player); } } },
  phoneWalk: about({ kind: 'bus', skip: 3, who: [[0, 'walk', 0, 0.07, 1.57]], eye: [2.6, 1.5, 2.4], at: [0.2, 1.0, 0], frames: 5, every: 14, warm: 30 }),
  // Those whose clothes are dyed, a row of them in new colours: no patch of the shirt's on the trousers.
  // The street as it is at noon by the shops at `poi`: every 2 s through the eyes of whoever walks there with the most people 3 to
  // 15 m before him, and who they are: how far, whose body, how fast, where in his stride, what he is about.
  ...Object.fromEntries([['bank', 'Bank', 1], ['vera', 'Vera', 1], ['guns_west', 'West', 1], ['bank', 'BankFull', 4], ['guns_west', 'WestFull', 4]].map(([poi, name, full]) => [`passers${name}`, {
    fov: full > 1 ? 36 : 50, frames: 6, cols: 2, size: [1600, 900], every: 120, warm: 0,
    setup: new Function('k', `
      const { sim, g } = k; const p = sim.player; const q = g.poi('${poi}');
      sim.ambient = true; k.wasDense ??= sim.peds.density; sim.peds.density = k.wasDense * ${full}; g.setTime(12); g.teleport(q.x, q.z); sim.populate(); k.log = [];
      for (let i = 0; i < 900; i++) k.tick();
      k.pick = () => {
        let best = null;
        const all = sim.characters.filter((c) => !c.isPlayer && !c.vehicle && c.alive && !c.brain?.indoors);
        for (const c of all) {
          if (c.sit > 0 || Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z) > 70) continue;
          for (const turn of [0, Math.PI]) {
            const h = c.heading + turn; const fx = Math.sin(h); const fz = Math.cos(h);
            const seen = all.map((o) => ({ o, z: (o.pos.x - c.pos.x) * fx + (o.pos.z - c.pos.z) * fz, x: (o.pos.x - c.pos.x) * fz - (o.pos.z - c.pos.z) * fx })).filter((e) => e.o !== c && e.z > 3 && e.z < 15 && Math.abs(e.x) < e.z * 0.7);
            if (!best || seen.length > best.seen.length) best = { c, fx, fz, seen };
          }
        }
        k.view = best; k.home = { x: best.c.pos.x, z: best.c.pos.z }; k.eye = [0, 1.62, 0]; k.at = [best.fx * 10, 1.2, best.fz * 10];
        sim.removeCharacter(best.c);
      };
      k.pick();`),
    each: (f, k) => {
      if (f % 120 === 0) {
        const { fx, fz } = k.view;
        const row = k.view.seen.filter(({ o }) => !o.removed).map(({ o }) => {
          const s = k.R.crowd.avatars.states.get(o); const z = (o.pos.x - k.home.x) * fx + (o.pos.z - k.home.z) * fz;
          return `${z.toFixed(0)}m ${s?.person?.name ?? '?'} v${o.speed.toFixed(1)} ph${(s?.body?.phase ?? 0).toFixed(2)} ${o.act || o.brain?.mode}`;
        });
        k.log.push(`${f / 60}s: ${row.length} | ` + row.join(' | '));
      }
      if (f % 120 === 90) k.pick();
      if (f % 120 === 60) {
        // Of those on foot within 45 m: doubles of somebody within 20 m of them, pairs side by side in step, and what they do.
        const on = k.sim.characters.filter((c) => !c.isPlayer && !c.vehicle && c.alive && Math.hypot(c.pos.x - k.home.x, c.pos.z - k.home.z) < 45).map((c) => ({ c, s: k.R.crowd.avatars.states.get(c) })).filter((e) => e.s?.body);
        const n = { all: on.length, walk: 0, doubles: 0, abreast: 0, step: 0, phone: 0, act: 0, gaze: 0 };
        // (How far his left foot is before his right, in strides' own metres.)
        const apart = ({ c, s }) => { const [l, r] = [s.body.p[16], s.body.p[20]]; return (l.x - r.x) * Math.sin(c.heading) + (l.z - r.z) * Math.cos(c.heading); };
        for (const e of on) {
          const { c, s } = e;
          const w = c.speed > 0.5; n.walk += w; n.phone += s.body.phone > 0.5 || s.body.reads > 0.5; n.act += !!c.act && c.act !== 'none'; n.gaze += s.body.gaze > 0.3;
          let twin = false;
          for (const o of on) {
            if (o.c === c) continue;
            const d = Math.hypot(o.c.pos.x - c.pos.x, o.c.pos.z - c.pos.z);
            twin ||= d < 20 && o.s.person === s.person;
            if (o.c.id > c.id && w && o.c.speed > 0.5 && d < 2 && Math.cos(o.c.heading - c.heading) > 0.9) { n.abreast++; if (Math.abs(apart(o) - apart(e)) < 0.12) n.step++; }
          }
          n.doubles += twin;
        }
        k.log.push(JSON.stringify(n).replaceAll('"', ''));
      }
    },
  }])),
  // Put somewhere else in one frame, standing: 4 m to the side, then turned about, every frame of it.
  cut: {
    eye: [2.2, 1.5, 3.4], at: [0, 0.9, 0], fov: 40, frames: 21, cols: 7, size: [360, 400], every: 1, warm: 90, player: true,
    setup: (k) => { k.track = k.sim.player; },
    each: (f, k) => { const p = k.sim.player; if (f === 2) p.pos.x += 4; if (f === 11) p.heading += Math.PI; },
  },
  // The Owner at the hotel and the Sergeant on the highway, in their jobs as they are played.
  ownerJob: job('showroom', [['Vera Salgado', 'Kai. There is a man in my car.'], ['The Owner', 'Look at her! Look what he did to her!'], ['Vera Salgado', 'He looked at the dents and paid half. Half, Kai.']], {
    eye: [2.5, 1.55, 1.5], at: [0, 1.05, 0.1], fov: 44,
    who: (k) => k.owner,
    play: (k, run) => {
      const { sim } = k; const p = sim.player;
      run(() => sim.missions.active?.objectiveText === 'Steal the yellow Nightjar GT', 60);
      const m = sim.missions.active;
      const car = m.vehicles.find((v) => v.kind === 'sports');
      k.owner = car.passengers.find((c) => c);
      for (const c of [...m.characters]) if (c.role === 'gang') sim.removeCharacter(c);
      if (p.vehicle) sim.unseat(p);
      sim.seat(p, car, 0);
      run(() => m.objectiveText.startsWith('Deliver'), 5);
      const to = m.markers.find((o) => !o.vehicle);
      car.health = car.spec.health * 0.55;
      car.pos.x = to.x; car.pos.z = to.z; car.vel.x = car.vel.z = 0;
      run(() => k.last === 'Kai. There is a man in my car.', 20);
    },
  }),
  sergeantJob: job('off_the_road', [['The Sergeant', 'Do not shoot! I am a police officer! No. Wait. Forget I said that.'], ['The Sergeant', 'That is my pension! That is my pension, blowing into a field!']], {
    eye: [-1.5, 1.6, 2.4], at: [0.1, 1.1, 0], fov: 48, every: 36,
    who: (k) => k.sergeant,
    play: (k, run) => {
      const { sim } = k; const p = sim.player;
      run(() => sim.missions.active?.objectiveText === 'Get in the Dustrunner', 60);
      const m = sim.missions.active; const truck = m.vehicles[0];
      if (p.vehicle) sim.unseat(p);
      sim.seat(p, truck, 0);
      run(() => m.objectiveText.startsWith('Drive out'), 5);
      const to = m.markers.find((o) => !o.vehicle);
      truck.pos.x = to.x; truck.pos.z = to.z; truck.vel.x = truck.vel.z = 0;
      const target = () => m.markers.find((o) => o.vehicle && o.vehicle !== truck && o.color === 0xff3b3b)?.vehicle;
      run(target, 12);
      const first = target();
      first.health = first.spec.health * 0.4;
      run(() => target() && target() !== first, 12);
      const car = target();
      k.sergeant = car.passengers.find((c) => c);
      sim.unseat(p);
      car.vel.x = car.vel.z = 0;
      p.pos.x = car.pos.x + 7; p.pos.z = car.pos.z;
      car.health = car.spec.health * 0.45;
      run(() => !k.sergeant.vehicle, 8);
      p.pos.x = k.sergeant.pos.x + (k.sergeant.pos.x - car.pos.x) * 1.6; p.pos.z = k.sergeant.pos.z + (k.sergeant.pos.z - car.pos.z) * 1.6;
      run(() => k.last?.startsWith('Do not shoot'), 6);
      // (Till he has turned to him.)
      k.tick();
    },
  }),
  // Four skins, from pale to dark, without and with the skin's own light (people/skin.ts), at noon, in the evening and at night.
  ...Object.fromEntries([['Noon', 12], ['Dusk', 19], ['Night', 23]].map(([name, time]) => [`skin${name}`, {
    time, eye: [0, 1.62, 2.7], at: [0, 1.45, 0], fov: 38, frames: 2, cols: 1, size: [1600, 700], every: 40, warm: 40,
    setup: (k) => {
      const av = k.R.crowd.avatars;
      ['male_adult_09', 'female_adult_09', 'male_adult_04', 'female_adult_04', 'male_adult_18'].forEach((body, i) => {
        const c = k.person(-1.3 + i * 0.65, 0, { heading: (i - 2) * -0.25 });
        const person = av.people.get(body);
        av.cast.set(c, av.cast instanceof Map ? { person, seen: 999, dye: new Float32Array(8) } : person);
      });
      k.was = [...av.people.values()].map((q) => q.lods[0].mesh.material).map((m) => ({ m, compile: m.onBeforeCompile, key: m.customProgramCacheKey }));
      for (const { m, compile } of k.was) {
        m.onBeforeCompile = (shader, r) => { compile.call(m, shader, r); shader.fragmentShader = shader.fragmentShader.replace('skinHere = skinLike( skinWas )', 'skinHere = 0.0'); };
        m.customProgramCacheKey = () => 'people-without-skin'; m.needsUpdate = true;
      }
    },
    each: (f, k) => { if (f === 5) for (const { m, compile, key } of k.was) { m.onBeforeCompile = compile; m.customProgramCacheKey = key; m.needsUpdate = true; } },
  }])),
  // A docker at a container's doors, all he does there in turn.
  docker: {
    eye: [0, 0, 0], at: [0, 0, 0], fov: 36, frames: 28, cols: 7, size: [420, 420], every: 118, warm: 40,
    setup: (k) => {
      // (The place the game itself has for him, one with nothing in the camera's way.)
      const props = k.sim.world.layout.props;
      const life = [k.sim.peds?.life, k.sim.life, k.sim.streetLife].find((l) => l?.posts);
      const clear = (q) => props.every((o) => o.kind !== 'container' || Math.hypot(o.x - q.x - Math.sin(q.yaw) * 7, o.z - q.z - Math.cos(q.yaw) * 7) < 2 || Math.hypot(o.x - q.x + Math.sin(q.yaw) * 6, o.z - q.z + Math.cos(q.yaw) * 6) > 8);
      const posts = life.posts.filter((q) => q.kind === 'work');
      // (At the end the doors are on, setPieceModels.ts containerGeometry.)
      const p = posts.find((q) => Math.sin(q.yaw) + Math.cos(q.yaw) < -0.5 && clear(q)) ?? posts[0];
      const [ux, uz] = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
      k.home = { x: p.x, z: p.z };
      const { c, b } = life.streamIn(p.x, p.z, p.edgeA, p.edgeB);
      life.startPost(c, b, p);
      b.phase = 1; b.modeTimer = 200; c.act = 'work'; c.heading = p.yaw; c.persistent = true; k.made.push(c);
      k.eye = [ux * 2.0 + uz * 2.4, 1.5, uz * 2.0 - ux * 2.4]; k.at = [0, 0.95, 0];
      k.log = [`${posts.length} places, ${posts.filter(clear).length} clear`, JSON.stringify(p, (key, v) => (key === 'by' ? undefined : v))];
    },
  },
  // Backpacks and shoulder bags on ten bodies, from the front: the straps lie on the chest, not in it.
  packs: {
    eye: [0, 1.35, 4.6], at: [0, 1.2, 0], fov: 46, frames: 2, cols: 1, size: [2000, 800], every: 40, warm: 40,
    setup: (k) => {
      const av = k.R.crowd.avatars;
      ['male_adult_02', 'male_adult_09', 'male_adult_11', 'male_adult_14', 'male_adult_16', 'wood_male_01', 'business_male_06', 'male_adult_18', 'male_adult_08', 'business_male_02'].forEach((body, i) => {
        const c = k.person(-3.15 + i * 0.7, 0, { heading: (i - 4.5) * -0.13 });
        av.cast.set(c, { person: av.people.get(body), seen: 999, dye: new Float32Array(8) });
        k.R.crowd.loads.set(c, { worn: i % 4 === 3 ? 1 : 0, held: null, wornColour: 0x24262b, heldColour: 0 });
      });
    },
  },
  // Each of the four things carried, close, as he walks by (people/carry.ts); then four who run from something.
  carries: {
    eye: [0.6, 1.4, 4.4], at: [0, 0.95, 0], fov: 46, frames: 12, cols: 3, size: [800, 560], every: 11, warm: 40,
    setup: (k) => {
      const load = (worn, held, wornColour, heldColour) => ({ worn, held, wornColour, heldColour });
      [[0, null, 0x2b323f, 0], [1, null, 0x7a5a40, 0], [null, 2, 0, 0xa98660], [null, 3, 0, 0xffffff], [0, 3, 0x24262b, 0xffffff]].forEach((l, i) => {
        const walks = i > 0 && i < 4;
        const c = k.person(-1.7 + i * 0.85, walks ? -1.4 : 0, { heading: i ? 0 : 2.6, speed: walks ? 1.3 : 0 });
        k.R.crowd.loads.set(c, load(...l));
        if (i === 1) { const av = k.R.crowd.avatars; const person = av.people.get('female_adult_07'); av.cast.set(c, { person, seen: 999, dye: new Float32Array(8) }); }
      });
    },
    // (And off they run.)
    each: (f, k) => { if (f === 88) for (const c of k.made.slice(2, 4)) { c.pretend = { threat: null, target: null, group: 0, mode: 'flee' }; c.heading = 1.2; c.moveX = Math.sin(1.2); c.moveZ = Math.cos(1.2); c.moveSpeed = 4.6; } },
  },
  dyed: { eye: [0, 1.3, 7], at: [0, 0.95, 0], fov: 40, frames: 3, cols: 1, size: [1500, 560], every: 30, warm: 40, setup: (k) => { for (let i = 0; i < 9; i++) k.person(-3.6 + i * 0.9, 0, { heading: i % 2 ? Math.PI : 0 }); }, each: (f, k) => { if (f === 0 || f === 31) { const made = k.made.splice(0); for (const c of made) k.sim.removeCharacter(c); for (let i = 0; i < 9; i++) k.person(-3.6 + i * 0.9, 0, { heading: i % 2 ? Math.PI : 0 }); } } },
  // What people do about something that has happened (Character.act): two filming, one calling, staring in a row, one down by someone hurt; a look at the player in the way.
  films: { eye: [-2.6, 1.6, 3.4], at: [0.2, 1.25, 0], fov: 34, frames: 8, cols: 4, size: [520, 400], every: 20, warm: 40, setup: (k) => { for (let i = 0, n = 0; i < 40 && n < 3; i++) { const c = k.person(-0.9 + n, 0); c.act = n === 2 ? 'call' : 'film'; const h = Math.imul(c.id ^ (93 * 0x9e3779b1), 0x85ebca6b); const g = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); if (n < 2 && ((g ^ (g >>> 16)) >>> 0) / 4294967296 < 0.5 !== (n === 1)) { k.sim.removeCharacter(k.made.pop()); continue; } n++; } } },
  gawkers: { eye: [-1.6, 1.6, 5.2], at: [0, 1.15, 0], fov: 40, frames: 12, cols: 4, size: [620, 380], every: 40, warm: 40, setup: (k) => { for (let i = 0; i < 6; i++) k.person(-2 + i * 0.8, (i % 2) * 0.5).act = 'gawk'; } },
  helper: { eye: [2.6, 1.3, 1.6], at: [0, 0.4, 0.5], fov: 40, frames: 12, cols: 4, size: [520, 400], every: 10, warm: 100, setup: (k) => { k.hurt = k.person(0, 0.95, { heading: Math.PI / 2 }); k.sim.combat.damageCharacter(k.hurt, 300, null, 'bullet', 0, 0, -1); k.c = k.person(0, 0); }, each: (f, k) => { if (f >= -20 && k.c.act !== 'help') { const h = k.hurt.pos; k.c.heading = Math.atan2(h.x - k.c.pos.x, h.z - k.c.pos.z); k.c.act = 'help'; } } },
  // A bus at a stop: whoever gets off, then those waiting get on, by the simulation's own hand.
  busCall: {
    eye: [0, 0, 0], at: [0, 0, 0], fov: 48, frames: 35, cols: 7, size: [420, 320], every: 32, warm: 30, player: true,
    setup: (k) => {
      const L = k.sim.peds.life;
      const all = L.posts.filter((p) => p.kind === 'bus' && p.district === 'midtown');
      const stop = all[0].stop;
      const mine = all.filter((p) => p.stop === stop).slice(0, 2);
      const lane = [...k.sim.roads.lanes].map((l) => ({ l, s: (mine[0].x - l.sx) * l.dx + (mine[0].z - l.sz) * l.dz })).filter(({ l, s }) => s > 0 && s < l.length).map((o) => ({ ...o, off: Math.hypot(mine[0].x - o.l.sx - o.l.dx * o.s, mine[0].z - o.l.sz - o.l.dz * o.s) })).sort((a, b) => a.off - b.off)[0];
      const { l } = lane;
      const s = lane.s - 40;
      k.home = { x: mine[0].x, z: mine[0].z };
      const bus = k.bus = k.sim.spawnVehicle('bus', l.sx + l.dx * s, l.sz + l.dz * s, l.heading);
      bus.owner = 'traffic';
      k.sim.addDriver(bus, 'civilian', 'traffic').owner = 'traffic';
      bus.ai.setLane(l, s);
      bus.vel.x = l.dx * 9; bus.vel.z = l.dz * 9;
      k.log = [`buses on ${k.sim.streetCrime.buses}`];
      for (const p of mine) {
        const { c, b } = L.streamIn(p.x, p.z, p.edgeA, p.edgeB);
        L.startPost(c, b, p);
        b.phase = 1; b.modeTimer = 200; c.act = 'wait'; c.heading = p.yaw; c.persistent = true;
      }
      k.stop = stop;
      const right = [-l.dz, l.dx];
      k.eye = [right[0] * 3.4 + l.dx * 4.2, 1.9, right[1] * 3.4 + l.dz * 4.2];
      k.at = [-l.dx * 2.2 - right[0] * 0.8, 1.0, -l.dz * 2.2 - right[1] * 0.8];
      k.sim.player.pos.x = mine[0].x + right[0] * 4 + l.dx * 8; k.sim.player.pos.z = mine[0].z + right[1] * 4 + l.dz * 8;
    },
    each: (f, k) => { const at = k.bus.atStop; if (at !== k.was && k.was !== undefined) k.log.push(`${(f / 60).toFixed(1)} s: at stop ${at}`); k.was = at; },
  },
  copsLow: { eye: [6, 2.2, 3], at: [0, 0.8, 0.6], fov: 44, frames: 8, cols: 4, size: [440, 330], every: 10, setup: (k) => { for (let i = 0; i < 3; i++) { const c = k.person(-1.6 + i * 1.6, 0, { role: i === 1 ? 'swat' : 'cop', gun: i === 1 ? 'rifle' : 'pistol' }); c.aimYaw = 0; } }, each: (f, k) => { for (const c of k.made) { c.aiming = true; c.crouching = f > 8 && f < 60; } } },
  brawlRun: brawl({}),
  brawlLunge: brawl({ d: 2.8, every: 2, frames: 16, press: [0] }),
  brawlBack: brawl({ lo: 0, hi: 0.25, press: [0], frames: 32, every: 6 }),
  brawlMeek: brawl({ lo: 0.25, hi: 0.45, press: [0], every: 5 }),
  brawlGang: brawl({ role: 'gang', d: 3, press: [50, 70, 90, 110, 130], frames: 30, every: 5, who: 2 }),
  brawlGuard: brawl({ role: 'gang', d: 2.4, press: [], aim: true, frames: 24, every: 5 }),
  stopRun: steps('(f) => ({ moveZ: f < 0 ? 1 : 0 })'),
  stopSprint: steps('(f) => ({ moveZ: f < 0 ? 1 : 0, sprint: true })'),
  startRun: steps('(f) => ({ moveZ: f < 2 ? 0 : 1 })'),
  turnBack: steps('(f) => ({ moveZ: f < 0 ? 1 : -1 })'),
  turnSide: steps('(f) => (f < 0 ? { moveZ: 1 } : { moveX: 1 })', { eye: [3.0, 1.6, 3.6] }),
  turnStand: steps('(f) => ({ moveZ: f < 2 ? 0 : -1 })'),
  walkKey: steps('(f) => ({ moveZ: f < 50 ? 1 : 0, walk: true })', { every: 5 }),
  sportbike: riders('sportbike', { go: 0.35 }),
  scooter: riders('scooter', { go: 0.35 }),
  sportbikeStill: riders('sportbike'),
  scooterStill: riders('scooter'),
  bikeOn: door({ eye: [4.2, 1.6, 2.4], at: [0.6, 0.85, 0], kind: 'sportbike', every: 8 }),
  scooterOn: door({ eye: [4.2, 1.6, -2.4], at: [0.6, 0.85, 0], kind: 'scooter', every: 8 }),
  bikeOnNear: door({ eye: [-2.6, 1.5, 1.6], at: [0, 0.9, -0.1], kind: 'sportbike', press: -50, off: 200, every: 6 }),
  bikeOff: door({ eye: [3.4, 1.5, 2.0], at: [0.5, 0.85, 0], kind: 'sportbike', press: -200, off: 4, every: 6 }),
  scooterOff: door({ eye: [3.4, 1.5, 2.0], at: [0.5, 0.85, 0], kind: 'scooter', press: -200, off: 4, every: 6 }),
  pillion: {
    eye: [3.2, 1.6, -2.2], at: [0.4, 0.85, -0.2], fov: 40, player: true, frames: 24, cols: 6, size: [360, 330], every: 9, warm: 60,
    setup: (k) => { const v = k.v = k.sim.spawnVehicle('scooter', k.home.x, k.home.z, 0); v.persistent = true; k.sim.seat(k.sim.player, v, 0); k.c = k.person(1.5, -0.6, { heading: -1.5 }); },
    each: (f, k) => { const { c, v } = k; if (f === 6) k.sim.seat(c, v, 1); if (f === 116) { k.sim.unseat(c); c.pos.x = v.pos.x + 1.1; c.pos.z = v.pos.z - 0.2; c.heading = 0; } },
  },
  bikeStop: {
    eye: [2.9, 1.3, 1.9], at: [0, 0.75, 0], fov: 40, player: true, frames: 18, cols: 6, size: [360, 330], every: 10, warm: 60,
    setup: (k) => { const v = k.v = k.track = k.sim.spawnVehicle('sportbike', k.home.x, k.home.z, 0); v.persistent = true; k.sim.seat(k.sim.player, v, 0); },
    input: (f) => (f < 0 ? { throttle: 0.3 } : f < 90 ? { brake: 0.5, handbrake: true } : { throttle: 0.4 }),
  },
  bikeShort: riders('sportbike', { height: 0.92 }),
  scooterGun: {
    eye: [2.6, 1.6, 2.4], at: [0, 0.9, 0], fov: 40, player: true, frames: 6, size: [360, 400], every: 8, warm: 60,
    setup: (k) => { const v = k.v = k.track = k.sim.spawnVehicle('scooter', k.home.x, k.home.z, 0); v.persistent = true; const p = k.sim.player; k.sim.seat(p, v, 0); p.inventory.give('pistol', 50); p.inventory.current = 'pistol'; },
    each: (f, k) => { const p = k.sim.player; p.aimYaw = 1.1; if (f >= 4) p.shotTimer = 0.3; },
    input: () => ({ throttle: 0.4 }),
  },
  bikeOnRight: door({ eye: [-4.2, 1.6, 2.4], at: [-0.6, 0.85, 0], out: -1.6, kind: 'sportbike', every: 8 }),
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
  punch: { eye: [3.2, 1.45, 0.5], at: [0, 1.1, 0.5], player: true, frames: 12, cols: 6, size: [420, 400], every: 3, setup: (k) => { k.track = k.sim.player; k.person(0, 0.95, { heading: Math.PI }); }, input: (f) => ({ firePressed: f % 22 === 0 && f >= 0, fire: false }) },
  // One wound at 0.05 s, a sixtieth of a second a picture: how soon it shows.
  flinch: { eye: [3.0, 1.5, 0.4], at: [0, 1.0, -0.1], fov: 40, frames: 14, cols: 7, size: [280, 380], every: 1, setup: (k) => { k.track = null; k.person(0, 0); }, each: (f, k) => { if (f === 2) k.sim.combat.damageCharacter(k.made[0], 30, null, 'bullet', 0, 0, -1); } },
  faceMan: { eye: [0.55, 1.75, 0.55], at: [0, 1.66, 0], fov: 30, frames: 6, cols: 6, size: [330, 330], every: 9, setup: (k) => { k.track = k.person(0, 0); const w = k.R.crowd.avatars.people?.get('male_adult_04'); if (w) k.R.crowd.avatars.cast?.set(k.track, w); } },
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
  cower: { eye: [2.2, 1.3, 2.4], at: [0.4, 0.7, 0.2], frames: 4, every: 10, size: [440, 400], setup: (k) => { k.person(0, 0, { pretend: { mode: 'cower' } }); k.person(0.9, 0.2, { pretend: { mode: 'cower' } }); } },
  phone: { eye: [-0.9, 1.6, 1.9], at: [0, 1.25, 0], frames: 4, every: 20, setup: (k) => { k.track = k.person(0, 0); }, each: (f, k) => { k.track.phoneTimer = 5; } },
  car: { eye: [2.8, 1.75, 2.3], at: [0.3, 0.95, 0.2], fov: 26, size: [560, 420], frames: 2, every: 20, setup: (k) => { const v = k.sim.spawnVehicle('sedan', k.home.x, k.home.z, 0); const c = k.person(3, 0); k.sim.seat(c, v, 0); v.persistent = true; } },
  bike: { eye: [2.4, 1.4, 1.8], at: [0, 0.9, 0], fov: 36, size: [560, 480], frames: 2, every: 20, setup: (k) => { const v = k.sim.spawnVehicle('sportbike', k.home.x, k.home.z, 0); const c = k.person(3, 0); k.sim.seat(c, v, 0); v.persistent = true; } },
enter: door({ eye: [4.2, 1.5, -2.6], out: 1.6, ahead: -0.6 }),
  enterFront: door({ eye: [3.8, 1.5, 3.2], out: 1.6, ahead: 0.3, press: 0, off: 9999 }),
  exit: door({ eye: [3.6, 1.6, 3.4], press: -88, off: 6 }),
  exitBack: door({ eye: [4.0, 1.6, -2.8], press: -88, off: 6, kind: 'compact' }),
  enterPolice: door({ eye: [4.2, 1.5, -2.6], kind: 'police', off: 9999 }),
  enterSports: door({ eye: [4.2, 1.5, -2.6], kind: 'sports', off: 9999 }),
  enterVan: door({ eye: [4.6, 1.8, -2.6], kind: 'van', off: 9999 }),
  enterTruck: door({ eye: [4.6, 1.8, -2.6], kind: 'pickup', off: 9999 }),
  enterBus: door({ eye: [-5.4, 1.8, 7.6], at: [-1.3, 1.25, 4.4], out: -1.6, kind: 'bus', off: 9999, every: 11 }),
  enterBusLeft: door({ eye: [5.5, 3.2, 10.5], at: [-0.6, 1.1, 4.2], kind: 'bus', off: 9999, every: 13 }),
  enterTractor: door({ eye: [5.0, 1.9, 2.6], at: [0.8, 1.3, -0.2], kind: 'tractor', off: 9999, every: 10 }),
  exitTractor: door({ eye: [4.6, 1.9, -3.8], at: [0.9, 1.3, 0], kind: 'tractor', press: -160, off: 6, every: 8 }),
  tractorGun: {
    eye: [4.4, 2.2, 2.0], at: [0.5, 1.7, -0.4], fov: 40, frames: 8, cols: 4, size: [520, 420], every: 4,
    setup: (k) => { const v = k.v = k.sim.spawnVehicle('tractor', k.home.x, k.home.z, 0); v.persistent = true; k.driver = k.person(4, 0, { gun: 'pistol' }); k.sim.seat(k.driver, v, 0); },
    each: (f, k) => { if (f === 4) k.driver.shotTimer = 0.3; k.driver.aimYaw = 1.4; },
  },
  busDriver: { eye: [2.6, 2.0, 8.4], at: [0.3, 1.5, 4.5], fov: 40, frames: 2, cols: 2, size: [620, 480], every: 20, setup: (k) => { const v = k.v = k.sim.spawnVehicle('bus', k.home.x, k.home.z, 0); v.persistent = true; k.sim.seat(k.person(4, 0), v, 0); } },
  enterRight: door({ eye: [-4.2, 1.5, -2.6], out: -1.6, off: 9999 }),
  jack: door({ eye: [4.6, 2.0, -4.2], off: 9999, driver: true, ahead: -0.6 }),
  passengers: {
    eye: [4.6, 1.9, 3.4], at: [0.4, 0.8, 0], fov: 46, frames: 8, cols: 4, size: [520, 380], every: 9,
    setup: (k) => { const v = k.v = k.sim.spawnVehicle('police', k.home.x, k.home.z, 0); v.persistent = true; for (let i = 0; i < 4; i++) k.sim.seat(k.person(4, i), v, i); },
    each: (f, k) => { if (f === 2) k.made.forEach((c, i) => { k.sim.unseat(c); c.state = 'normal'; const s = i % 2 ? -1 : 1; c.pos.x = k.v.pos.x + s * (k.v.halfW + 0.7); c.pos.z = k.v.pos.z + (i < 2 ? 0.3 : -0.8); }); },
  },
  swim: { eye: [2.6, 1.6, 1.6], at: [0, 0.9, 0], frames: 8, every: 9, setup: (k) => { const w = k.sim.world; let x = k.home.x, z = k.home.z; for (let r = 50; r < 3000; r += 20) { let hit = false; for (let a = 0; a < 16; a++) { const px = k.home.x + Math.sin(a * 0.39) * r, pz = k.home.z + Math.cos(a * 0.39) * r; if (w.waterDepth(px, pz) > 4 && w.waterDepth(px + 15, pz + 15) > 4) { x = px; z = pz; hit = true; break; } } if (hit) break; } const c = k.track = k.person(x - k.home.x, z - k.home.z, { speed: 1.8 }); k.log = [x, z, c.state]; } },
  crowd: { eye: [0, 1.7, 8], at: [0, 1.2, 0], fov: 60, size: [1600, 900], frames: 1, cols: 1, setup: (k) => { for (let i = 0; i < 24; i++) k.person(-5 + (i % 8) * 1.4 + Math.floor(i / 8) * 0.4, -Math.floor(i / 8) * 2.2, { heading: 0.3 - (i % 5) * 0.15 }); } },
  bat: { eye: [2.6, 1.5, 2.0], at: [0, 1.1, 0.2], player: true, frames: 10, cols: 10, size: [250, 400], every: 3, setup: (k) => { k.g.give('bat'); k.sim.player.inventory.current = 'bat'; k.track = k.sim.player; }, input: (f) => ({ firePressed: f === 2 }) },
  knife: { eye: [2.6, 1.5, 2.0], at: [0, 1.1, 0.2], player: true, frames: 10, cols: 10, size: [250, 400], every: 3, setup: (k) => { k.g.give('knife'); k.sim.player.inventory.current = 'knife'; k.track = k.sim.player; }, input: (f) => ({ firePressed: f === 2 }) },
  throwIt: { eye: [2.6, 1.5, 2.0], at: [0, 1.1, 0.2], player: true, frames: 10, cols: 10, size: [250, 400], every: 6, setup: (k) => { k.g.give('grenade'); k.sim.player.inventory.current = 'grenade'; k.track = k.sim.player; }, input: (f) => ({ aim: f >= 6 && f < 40, firePressed: f === 30 }) },
  chat: { eye: [0.4, 1.5, 3.6], at: [0.4, 1.0, 0], frames: 6, every: 24, size: [400, 400], setup: (k) => { k.person(0, 0, { heading: 1.2, pretend: { mode: 'chat', group: 3 } }); k.person(1, 0.3, { heading: -1.9, pretend: { mode: 'chat', group: 3 } }); } },
  idle: { eye: [0, 1.5, 4.4], at: [0, 1.0, 0], fov: 44, frames: 3, cols: 1, size: [1400, 520], every: 40, setup: (k) => { for (let i = 0; i < 7; i++) k.person(-3 + i, 0, { heading: 0.2, pretend: { mode: 'idle' } }); }, each: (f, k) => { k.made[3].hailTimer = 2; } },
  face: { eye: [0.25, 1.68, 0.75], at: [0, 1.62, 0.05], fov: 30, frames: 12, cols: 6, size: [330, 330], every: 9, setup: (k) => { k.track = k.person(0, 0); const w = k.R.crowd.avatars.people?.get('female_adult_03'); if (w) k.R.crowd.avatars.cast?.set(k.track, w); }, each: (f, k) => { if (f === 60) k.track.phoneTimer = 5; } },
  kerb: { eye: [4.6, 0.7, 0.4], at: [2.6, 0.3, 0], fov: 30, frames: 4, size: [440, 330], every: 10, setup: (k) => { for (let i = 0; i < 4; i++) k.person(2.2 + i * 0.35, -1.2 + i * 0.8, { heading: Math.PI / 2 }); } },
  gangs: { eye: [0, 1.6, 6], at: [0, 1.0, 0], fov: 46, frames: 1, cols: 1, size: [1500, 640], setup: (k) => { for (let i = 0; i < 5; i++) { const c = k.person(-4 + i * 0.8, 0, { role: 'gang', heading: 0.2 }); c.appearance.shirt = i % 2 ? 0x7b1424 : 0x0e7c7b; c.appearance.pants = i % 2 ? 0xd9cfb8 : 0x1b1b1b; } for (let i = 0; i < 3; i++) k.person(0.3 + i * 0.8, 0, { role: 'cop', heading: -0.1 }); k.person(2.9, 0, { role: 'swat', gun: 'rifle' }); } },
  // The street seen by someone standing in it, a third of a second between the pictures: how they walk, and where they look.
  ...Object.fromEntries([['guns_west', 'West'], ['bank', 'Bank'], ['vera', 'Vera']].map(([poi, name]) => [`street${name}`, {
    fov: 30, frames: 8, cols: 2, size: [960, 540], every: 20, warm: 0,
    setup: new Function('k', `
      const { sim, g } = k; const p = sim.player; const q = g.poi('${poi}');
      sim.ambient = true; k.wasDense ??= sim.peds.density; sim.peds.density = k.wasDense * 3; g.setTime(12); g.teleport(q.x, q.z); sim.populate(); k.log = [];
      for (let i = 0; i < 900; i++) k.tick();
      let best = null;
      const all = sim.characters.filter((c) => !c.isPlayer && !c.vehicle && c.alive && !c.brain?.indoors);
      for (const c of all) {
        if (c.sit > 0 || Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z) > 70) continue;
        for (const turn of [0, Math.PI]) {
          const h = c.heading + turn; const fx = Math.sin(h); const fz = Math.cos(h);
          const n = all.filter((o) => { const z = (o.pos.x - c.pos.x) * fx + (o.pos.z - c.pos.z) * fz; const x = (o.pos.x - c.pos.x) * fz - (o.pos.z - c.pos.z) * fx; return o !== c && z > 4 && z < 15 && Math.abs(x) < z * 0.45 && o.speed > 0.5; }).length;
          if (!best || n > best.n) best = { c, fx, fz, n };
        }
      }
      k.log.push('walkers ' + best.n);
      k.home = { x: best.c.pos.x, z: best.c.pos.z }; k.eye = [0, 1.62, 0]; k.at = [best.fx * 10, 1.15, best.fz * 10];
      sim.removeCharacter(best.c);`),
  }])),
  // The same street, along with one who walks towards others: his face from 2 m ahead of him.
  ...Object.fromEntries([0, 1, 2].map((nth) => [`eyes${nth}`, {
    fov: 20, frames: 12, cols: 6, size: [320, 400], every: 24, warm: 0,
    setup: new Function('k', `
      const { sim, g } = k; const p = sim.player; const q = g.poi('guns_west');
      sim.ambient = true; k.wasDense ??= sim.peds.density; sim.peds.density = k.wasDense * 3; g.setTime(12); g.teleport(q.x, q.z); sim.populate(); k.log = [];
      for (let i = 0; i < 900; i++) k.tick();
      const all = sim.characters.filter((c) => !c.isPlayer && !c.vehicle && c.alive && !c.brain?.indoors && c.speed > 0.8);
      const met = (c) => all.filter((o) => { const z = (o.pos.x - c.pos.x) * Math.sin(c.heading) + (o.pos.z - c.pos.z) * Math.cos(c.heading); return z > 3 && z < 14 && Math.hypot(o.pos.x - c.pos.x, o.pos.z - c.pos.z) < z * 1.1 && Math.cos(o.heading - c.heading) < -0.7; }).length;
      k.track = all.map((c) => ({ c, n: met(c) })).sort((a, b) => b.n - a.n || a.c.id - b.c.id)[${nth}].c;`),
    each: (f, k) => { const c = k.track; const s = Math.sin(c.heading); const z = Math.cos(c.heading); k.eye = [s * 2 + z * 0.35, 1.62, z * 2 - s * 0.35]; k.at = [0, 1.55, 0]; },
  }])),
  // Someone who walks close by the lens, and one who comes straight at it.
  ...Object.fromEntries([[0.35, 'By'], [0.05, 'At']].map(([off, name]) => [`lens${name}`, {
    eye: [0, 1.62, 0], at: [0, 1.5, 6], fov: 60, frames: 12, cols: 4, size: [480, 320], every: 4, warm: 40,
    setup: new Function('k', `for (const [x, z] of [[${off}, 2.75], [-1.1, 4.4], [0.9, 6]]) k.person(x, z, { heading: Math.PI, speed: 1.4 });`),
  }])),
  // Ten side by side at one pace, then waiting: each has his own walk and his own way to wait.
  waysRow: {
    eye: [0, 1.5, 9.5], at: [0, 0.95, 0], fov: 30, frames: 8, cols: 1, size: [1700, 300], every: 14, warm: 60,
    setup: (k) => { for (let i = 0; i < 10; i++) k.person(-4 + i * 0.9, -5, { heading: 0, speed: 1.35 }); },
    each: (f, k) => { k.eye = [0, 1.5, k.made[0].pos.z - k.home.z + 7.5]; k.at = [0, 0.95, k.made[0].pos.z - k.home.z]; },
  },
  waitRow: {
    eye: [0, 1.5, 7.5], at: [0, 0.95, 0], fov: 30, frames: 8, cols: 1, size: [1700, 300], every: 90, warm: 60,
    setup: (k) => { for (let i = 0; i < 10; i++) k.person(-4 + i * 0.9, 0, { heading: 0 }); },
  },
  // Packs and shopping on a bench and against a wall.
  benchPack: { ...about({ kind: 'bench', eye: [1.3, 1.5, 3.0], at: [0, 0.6, 0], frames: 4, cols: 2, size: [640, 480], every: 40 }), each: (f, k) => {
    const L = k.sim.peds.life; const b = L.benches.find((b) => b.seats[0] && b.seats[1] && Math.hypot(b.x - k.home.x, b.z - k.home.z) < 1);
    if (f === -90) b?.seats.forEach((c, i) => k.R.crowd.loads.set(c, { worn: i ? null : 0, held: i ? 2 : null, wornColour: 0x2b323f, heldColour: 0xd8d2c4 }));
  } },
  benchDown: { eye: [2.6, 1.4, 2.6], at: [0, 0.6, 0.2], frames: 12, cols: 6, size: [320, 360], every: 9, warm: 20,
    setup: (k) => { [0, 2].forEach((kind, i) => { const c = k.person(i * 0.8 - 0.4, 0); c.sitting = 0; k.R.crowd.loads.set(c, { worn: kind ? null : 0, held: kind || null, wornColour: 0x5a2a2c, heldColour: 0xd8d2c4 }); }); },
    each: (f, k) => { for (const c of k.made) c.sit = Math.max(0, Math.min(1, f / 54)); } },
  wallPack: { ...about({ kind: 'wall', skip: 6, who: [[0, 'smoke', 0, 1], [1.1, 'lean', 0.25, 0.6], [2.2, 'lean', 0, 0.2], [3.2, 'lean', 0.65, 1]], eye: [3.4, 1.5, 4.6], at: [1.5, 0.75, 0], size: [960, 640], frames: 1, cols: 1 }), each: (f, k) => {
    if (f === -90) k.made.forEach((c, i) => k.R.crowd.loads.set(c, { worn: i % 2 ? null : 0, held: i % 2 ? 2 : null, wornColour: 0x2b323f, heldColour: 0xd8d2c4 }));
  } },
};
