// One race: six karts, laps, places, crates, fruit, turbo pads, items and the rivals' driving. No drawing here.
import * as W from './world.js';
import { Kart, Thing, simulate } from './physics.js';
import { num } from './net.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rand = (a, b) => a + Math.random() * (b - a), pickOne = a => a[Math.floor(Math.random() * a.length)];
const gap = (a, b) => { const d = W.wrap(a - b); return d > W.LENGTH / 2 ? d - W.LENGTH : d; }; // metres from b forward to a
// top: m/s; assist: how much the kart follows the road by itself; nerve: how late it brakes for bends; rivals: their pace; full: how far to turn the wheel for full lock, in radians
export const LEVELS = {
  easy: { top: 22, assist: 0.85, nerve: 0.88, rivals: 0.942, full: 0.6 },
  normal: { top: 26.5, assist: 0.5, nerve: 0.98, rivals: 0.945, full: 0.72 },
  fast: { top: 30, assist: 0.18, nerve: 1.06, rivals: 0.965, full: 0.8 },
};
export const LAPS = 2, LIMIT = 220, START = 3, MATE = 2; // the player starts fourth; the second player, on this Mac or another, has the place beside it
export const ITEMS = ['turbo', 'pineapple', 'bubble', 'coconuts', 'giant', 'magnet'], POINTS = [10, 8, 6, 4, 3, 2]; // POINTS: for the places in a cup
export const NITRO = 5;                           // mangoes for one nitro

export class Race {
  constructor(level, duo = null) { // duo: { host } when the race is shared with another Mac, { local } when both players are here
    this.level = level; const L = this.L = LEVELS[level]; this.t = 0; this.going = false; this.events = []; this.shots = []; this.acts = []; this.act = 0; this.heardAct = -1;
    this.karts = Array.from({ length: 6 }, (_, i) => { const k = new Kart(i); k.put(-6 - 6 * Math.floor(i / 2), i % 2 ? 2.6 : -2.6); k.lap = -1; Object.assign(k, { item: null, roll: 0, held: 0, fruit: 0, done: 0, best: 0, place: i + 1, lane: rand(-1.8, 1.8), wait: rand(2, 6), dodge: 0, tow: 0, bend: 0, brave: false, assist: 0.55, nerve: L.nerve }); return k; });
    const local = !!duo?.local; if (local) duo = null; this.seat = duo && !duo.host ? MATE : START; this.me = this.karts[this.seat]; this.mate = duo ? this.karts[duo.host ? MATE : START] : null; this.pal = local ? this.karts[MATE] : null; for (const k of [this.me, this.mate, this.pal]) if (k) k.assist = L.assist;
    for (const k of this.karts) k.net = !!duo && (k === this.mate || !duo.host && k !== this.me); // net: driven by the other Mac, which owns the truth about it. The host also owns the rivals
    this.karts.forEach((k, i) => { k.skill = 1 + (2.5 - i) * 0.012; });
    this.things = W.LOOSE.map(o => new Thing(o.kind, o.s, o.x));
    this.spare = Array.from({ length: 9 }, () => { const t = new Thing('coconut', 0, 0); t.gone = 9; t.p[1] = -50; t.spare = true; return t; }); this.things.push(...this.spare);
    this.crates = W.CRATES.map(c => ({ ...c, back: 0 })); this.fruit = W.FRUIT.map(c => ({ ...c, back: 0 }));
  }
  far(k) { return k.lap * W.LENGTH + k.s; }                 // metres driven since the line
  say(type, k, more) { this.events.push({ type, k, ...more }); }
  go() { this.going = true; for (const k of this.karts) k.hold = false; }
  own(k) { return k === this.me || k === this.pal; }       // driven by somebody in front of this screen
  rocket(k = this.me) { k.push(1.3, 0.9); this.say('rocket', k); this.tell('rocket', k, 0); } // a perfect start
  // nitro: mangoes turn into speed
  nitro(k) { if (k.fruit < NITRO || k.spinT || k.done || !this.going || k.turbo > 0.4) return false; k.fruit -= NITRO; k.push(1.8, 1); this.say('nitro', k); this.tell('nitro', k, 0); return true; }

  /* ---------- the rivals ---------- */
  steer(k, dt) {
    const look = 8 + Math.max(0, k.speed) * 0.36, bend = W.track(k.s + look + 6).curve; let x = clamp(bend * 110, -3.6, 3.6) + k.lane;
    if (!k.item && !k.roll) { const c = this.crates.filter(c => !c.back && gap(c.s, k.s) > 4 && gap(c.s, k.s) < 34).sort((a, b) => Math.abs(a.x - k.x) - Math.abs(b.x - k.x))[0]; if (c) x = c.x; }
    let close = 12; for (const o of this.karts) if (o !== k) { const d = gap(o.s, k.s); if (d > 0.5 && d < close && Math.abs(o.x - k.x) < 1.9 && o.speed < k.speed + 1.5) { close = d; k.dodge = Math.sign(k.x - o.x || 1) * 2.4; if (Math.abs(o.x + k.dodge) > 6) k.dodge *= -1; x = o.x + k.dodge; } }
    for (const t of this.things) if (!t.gone) { const d = gap(t.s, k.s); if (d > 2 && d < 16 && t.home) { const p = W.track(t.s), tx = (t.p[2] - p.z) * p.tx - (t.p[0] - p.x) * p.tz; if (Math.abs(tx - x) < 1.7) x = tx + (tx > 0 ? -2.3 : 2.3); } }
    const to = W.place(k.s + look, clamp(x, -5.8, 5.8)), dx = to.x - k.p[0], dz = to.z - k.p[2], ahead = -(dx * k.Z[0] + dz * k.Z[2]), right = dx * k.X[0] + dz * k.X[2];
    return clamp(Math.atan2(right, ahead) * 2.9, -1, 1);
  }
  choose(k) {
    const n = this.karts.length; if (!this.own(k) && this.level === 'easy') return pickOne(['turbo', 'bubble', 'coconuts', 'magnet']);
    return k.place === 1 ? pickOne(['bubble', 'coconuts', 'coconuts', 'magnet', 'turbo']) : k.place >= n - 1 ? pickOne(['turbo', 'giant', 'giant', 'pineapple']) : pickOne(['turbo', 'turbo', 'pineapple', 'pineapple', 'bubble', 'coconuts', 'magnet', 'giant']);
  }
  use(k) {
    const it = k.item; if (!it || k.spinT || !this.going) return false; k.item = null; this.tell('use', k, ITEMS.indexOf(it)); this.launch(k, it); return true;
  }
  launch(k, it) {
    this.say('use', k, { item: it });
    if (it === 'turbo') k.push(1.7, 1);
    if (it === 'bubble') k.shield = 9;
    if (it === 'giant') { k.big = 7; k.push(1, 0.5); }
    if (it === 'magnet') k.magnet = 8;
    if (it === 'pineapple') this.shots.push({ s: W.wrap(k.s + 2.4), x: k.x, v: Math.max(k.speed, 12) + 15, by: k, t: 0 });
    if (it === 'coconuts') [-1.3, 0, 1.3].forEach((o, i) => { const t = this.spare[(this.nut = (this.nut || 0) + 1) % 9]; t.p = [0, 1, 2].map(a => k.p[a] + k.Z[a] * (2.3 + (i === 1 ? 0.7 : 0)) + k.X[a] * o + (a === 1 ? 0.35 : 0)); t.v = [0, 1, 2].map(a => k.v[a] * 0.25 + k.X[a] * o * 1.2 + (a === 1 ? 2 : 0)); t.w = [0, 0, 0]; t.s = k.s; t.gone = 0; t.over = false; t.awake = true; t.idle = 0; t.armed = 14; t.by = k; });
  }
  hurt(k, by) { if (!k.net && k.whirl()) { k.fruit = Math.max(0, k.fruit - 3); this.say('hurt', k, { by }); this.tell('hurt', k, this.karts.indexOf(by)); } }

  /* ---------- two Macs ---------- */
  tell(type, k, more) { if (this.mate) { this.acts.push([++this.act, type, this.karts.indexOf(k), more]); if (this.acts.length > 10) this.acts.shift(); } } // the last few are sent again and again, so a lost message does not matter
  pack() { const R = (a, m) => a.map(c => Math.round(c * m)); return this.karts.map((k, i) => k.net ? null : [i, ...R(k.p, 100), ...R(k.v, 50), ...R(k.q, 2000), ...R(k.w, 50), ...R([k.tilt * 100, k.brake * 100, k.trick * 100, k.aim * 100, k.top * 10, k.turbo * 20, k.kick * 100, k.shield * 20, k.spinT * 50, this.far(k) * 10, (k.done || 0) * 1000, k.big * 20, k.magnet * 20], 1)]).filter(Boolean); }
  take(list, at) { // states of the other Mac's karts, as they were at time `at`
    for (const a of Array.isArray(list) ? list.slice(0, 6) : []) {
      const k = Array.isArray(a) && this.karts[a[0]]; if (!k || !k.net || a.length !== 27) continue; const n = (i, m) => num(a[i]) / m, l = Math.hypot(a[7], a[8], a[9], a[10]); if (!(l > 1000)) continue;
      const g = k.got = { at, p: [n(1, 100), n(2, 100), n(3, 100)], v: [n(4, 50), n(5, 50), n(6, 50)], q: [a[7] / l, a[8] / l, a[9] / l, a[10] / l], w: [n(11, 50), n(12, 50), n(13, 50)], aim: clamp(n(17, 100), -1, 1), top: clamp(n(18, 10), 0, 45), far: n(23, 10) };
      k.tilt = clamp(n(14, 100), -1, 1); k.brake = clamp(n(15, 100), 0, 1); if (a[16] > 0 && !k.trick && k.air > 0.06) k.stunt(); const pop = k.shield > 0.4 && !a[21]; k.turbo = clamp(n(19, 20), 0, 3); k.kick = clamp(n(20, 100), 0, 1); k.shield = clamp(n(21, 20), 0, 9); k.spinT = clamp(n(22, 50), 0, 2); k.big = clamp(n(25, 20), 0, 9); k.magnet = clamp(n(26, 20), 0, 9); if (pop) this.say('pop', k);
      k.lap = Math.round((g.far - k.s) / W.LENGTH); if (a[24] > 0 && !k.done) { k.done = n(24, 1000); this.say('finish', k); }
    }
  }
  takeActs(list) {
    for (const a of Array.isArray(list) ? list.slice(0, 10) : []) {
      if (!Array.isArray(a) || !(num(a[0]) > this.heardAct)) continue; this.heardAct = num(a[0]); const k = this.karts[a[2]]; if (!k || !k.net) continue;
      if (a[1] === 'nitro' || a[1] === 'rocket') this.say(a[1], k); if (a[1] === 'use' && ITEMS[a[3]]) this.launch(k, ITEMS[a[3]]); if (a[1] === 'hurt') { k.shield = k.spinT = 0; k.whirl(); this.say('hurt', k, { by: this.karts[a[3]] }); }
    }
  }
  follow(k, dt) { // our own physics moves the kart between messages; this eases it to where the other Mac says it is by now
    const g = k.got, age = clamp((performance.now() - g.at) / 1000, 0, 0.4), turn = g.w[1] * age, c = Math.cos(turn / 2), s = Math.sin(turn / 2), v = [g.v[0] * c + g.v[2] * s, g.v[1], g.v[2] * c - g.v[0] * s], e = [0, 1, 2].map(i => g.p[i] + (i === 1 ? 0 : v[i] * age) - k.p[i]), jump = Math.hypot(...e) > 6;
    const a = jump ? 1 : 1 - Math.exp(-dt * 9), b = jump ? 1 : 1 - Math.exp(-dt * 12), [x, y, z, w] = g.q, q = [x * c + z * s, y * c + w * s, z * c - x * s, w * c - y * s], sign = q.reduce((n, c, i) => n + c * k.q[i], 0) < 0 ? -1 : 1;
    k.p = k.p.map((c, i) => c + e[i] * (i === 1 && !jump ? a * 0.35 : a)); k.v = k.v.map((c, i) => c + (v[i] - c) * (i === 1 && !jump ? b * 0.35 : b)); k.w = k.w.map((c, i) => c + (g.w[i] - c) * b); k.q = k.q.map((c, i) => c + (q[i] * sign - c) * a); const l = Math.hypot(...k.q); k.q = k.q.map(c => c / l); k.axes(); if (jump) k.s = W.wrap(g.far);
  }
  adopt() { for (const k of this.karts) if (k.net) { k.net = false; k.assist = 0.55; } this.mate = null; } // the other Mac is gone: drive its karts from here

  /* ---------- one frame ---------- */
  // more: { tilt: lean of the body -1..1, brake: 0..1, push: nitro now }
  // second: { aim, use, more } of the second player at this Mac
  step(dt, aim, use, more = {}, second = {}) {
    const { karts, me, pal, L } = this, hands = k => k === me ? { aim, use, more } : { aim: 0, use: false, more: {}, ...second }; if (this.going) this.t += dt;
    const two = this.mate || pal, lap = two ? (this.far(me) + this.far(two)) / 2 : this.far(me); // the rivals keep near the players
    for (const k of karts) {
      if (k.net) { const fresh = k.got && performance.now() - k.got.at < 800; k.aim = fresh ? k.got.aim : this.steer(k, dt); k.top = fresh ? k.got.top : L.top * 0.92; if (fresh) this.follow(k, dt); continue; }
      const own = this.own(k), h = own && hands(k), bot = !own || k.done; if (bot) { // now and then a rival slides through a long bend, or shows a stunt
        const c = W.track(k.s + 8).curve, long = Math.abs(c) > 0.014; if (long && !k.bend) k.brave = this.level !== 'easy' && Math.random() < 0.45; k.bend = long ? 1 : 0; k.tilt = long && k.brave && k.speed > 14 ? Math.sign(c) : 0; k.brake = 0; if (k.air > 0.12 && !k.trick && Math.random() < dt * 2.5) k.stunt();
      } else { k.tilt = h.more.tilt || 0; k.brake = h.more.brake || 0; }
      const lead = clamp((this.far(k) - lap) / 110, -1, 1); k.aim = bot ? this.steer(k, dt) : h.aim;
      const base = own ? 1 + (k.place > 4 ? 0.03 : 0) : L.rivals * k.skill * (1 - lead * (this.level === 'fast' ? 0.07 : 0.1)); k.top = L.top * base * (1 + Math.min(10, k.fruit) * 0.006) * (k.done ? 0.72 : 1); if (own && k.done) k.assist = 0.7;
      let pull = 0; for (const o of karts) if (o !== k) { const d = gap(o.s, k.s); if (d > 2 && d < 13 && Math.abs(o.x - k.x) < 1.3 && o.speed > 12) pull = 1; } k.draft += (pull - k.draft) * Math.min(1, dt * 1.6);
      if (pull && k.speed > 15) { k.tow += dt; if (k.tow > 1.4) { k.tow = -1.5; k.push(1, 0.55); this.say('draft', k); } } else k.tow += clamp(-k.tow, -dt * 2, dt * 2); // long enough behind another kart: the slipstream throws it forward
      if (k.roll) { k.roll = Math.max(0, k.roll - dt); if (!k.roll) { k.item = this.choose(k); k.held = 0; k.wait = rand(1.5, 6); this.say('item', k, { item: k.item }); } }
      if (k.item) { k.held += dt; if (!own && k.held > k.wait && Math.abs(W.track(k.s + 8).curve) < 0.02) this.use(k); }
    }
    for (const k of pal ? [me, pal] : [me]) { const h = hands(k), easy = this.level === 'easy'; if (h.use && !k.done && !(k.air > 0.1 && k.stunt()) && !this.use(k) && !k.roll) this.nitro(k); if (h.more.push || easy && k.fruit >= 10) this.nitro(k); if (easy && k.item && k.held > 5) this.use(k); } // one move for everything: a stunt in the air, else the item, else nitro. Small children do not have to use items themselves
    simulate(karts, this.things, dt);

    for (const k of karts) {
      for (const [type, v, more] of k.events) { if (type === 'thing' && more.armed > 0 && !(more.by === k && more.armed > 13)) { more.armed = 0; this.hurt(k, more.by); } if (type === 'flat' && k.air < 0.5) { this.hurt(k, more); continue; } if (type === 'land' && more > 0.45) { if (!k.net) k.push(0.7, 0.5); this.say('jump', k, { air: more }); } this.say(type, k, { v, more }); } k.events = [];
      const flat = k.air < 0.6;
      if (flat) for (const p of W.PADS) if (Math.abs(gap(k.s, p.s)) < 3 && Math.abs(k.x - p.x) < 2.2 && !(k.pad > 0)) { k.pad = 0.8; if (!k.net) k.push(1.1, 1); this.say('pad', k); } k.pad = Math.max(0, (k.pad || 0) - dt);
      for (const g of W.GEYSERS) if (k.air < 0.3 && Math.abs(gap(k.s, g.s)) < 1.9 && Math.abs(k.x - g.x) < 1.7 && !(k.blown > 0) && W.blowing(g, this.t) === 1) { k.blown = 1.5; if (!k.net) k.v[1] = Math.max(k.v[1], Math.sqrt(2 * W.AIR * 2.1)); this.say('geyser', k, { g }); } k.blown = Math.max(0, (k.blown || 0) - dt);
      for (const c of this.crates) if (!c.back && Math.abs(gap(k.s, c.s)) < 1.7 && Math.abs(k.x - c.x) < 1.55) { c.back = 4; if (!k.net && !k.item && !k.roll) k.roll = 1.1; this.say('crate', k, { c }); }
      for (const c of this.fruit) if (!c.back && Math.abs(gap(k.s, c.s)) < (k.magnet ? 8 : 1.4) && Math.abs(k.x - c.x) < (k.magnet ? 9 : 1.45) && (!c.up || k.magnet || Math.abs(k.p[1] - W.roadTop(c.s, c.x) - c.up) < 2.6)) { c.back = this.own(k) ? 14 : 5; if (k.magnet) c.fly = { k, t: 0 }; k.fruit = Math.min(10, k.fruit + 1); this.say('fruit', k, { c }); }
      if (!k.net && !k.done && k.lap >= LAPS) { k.done = this.t; this.say('finish', k); }
      if (k.lap > (k.top_ || 0)) { k.top_ = k.lap; if (k.lap > 0 && k.lap < LAPS) this.say('lap', k); }
    }
    for (const c of this.crates) c.back = Math.max(0, c.back - dt); for (const c of this.fruit) c.back = Math.max(0, c.back - dt);
    this.shots = this.shots.filter(q => {
      q.t += dt; q.s = W.wrap(q.s + q.v * dt); const near = karts.filter(k => k !== q.by && gap(k.s, q.s) > -1 && gap(k.s, q.s) < 45).sort((a, b) => gap(a.s, q.s) - gap(b.s, q.s))[0]; if (near) q.x += clamp(near.x - q.x, -7 * dt, 7 * dt);
      const hit = karts.find(k => (k !== q.by || q.t > 0.8) && Math.abs(gap(k.s, q.s)) < 1.8 && Math.abs(k.x - q.x) < 1.35 && k.air < 0.7); if (hit) { this.hurt(hit, q.by); this.say('boom', hit); } return !hit && q.t < 5;
    });
    for (const t of this.things) { t.armed = Math.max(0, (t.armed || 0) - dt); if (!t.spare && (t.awake || t.moved || t.gone)) { t.moved = true; if (karts.every(k => { const d = gap(t.home.s, k.s); return d > 70 || d < -25; })) { t.reset(); t.moved = t.over = false; } } }
    [...karts].sort((a, b) => (a.done && b.done ? a.done - b.done : a.done ? -1 : b.done ? 1 : this.far(b) - this.far(a))).forEach((k, i) => { k.place = i + 1; });
    const e = this.events; this.events = []; return e;
  }
}
