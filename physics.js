// Rigid-body physics. SI units, Y up, a kart faces -Z of its own frame. No drawing here, so it also runs in node for tests.
// A kart is one solid body on four sprung wheels. Every wheel finds the road under it, its spring carries the weight,
// and its tyre can only push as hard as the weight on it allows. Slides, weight shift, jumps and landings follow from that.
import { track, roadTop, wrap, surface, SURFACES, LENGTH, EDGE, RAMPS, AIR } from './world.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const GRAVITY = 15;                       // heavier than real, so jumps stay short and snappy
const MASS = 160, IN = [46, 52, 30];             // pitch, yaw, roll inertia
const SPRING = 4000, SQUEEZE = 430, REBOUND = 640, SWAY = 1500, TOP = 0.02, DROOP = -0.32, STOP = 60000;
export const RADIUS = 0.28;
export const HUBS = [[-0.62, -0.72], [0.62, -0.72], [-0.62, 0.72], [0.62, 0.72]]; // front left, front right, rear left, rear right
const BASE = 1.44, GRIP = 1.95, ARM = 0.13;      // wheelbase; tyre grip; how far below the centre of mass sideways forces pull (low: hard to tip over)

/* ---------- small vector kit on plain arrays ---------- */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], add = (a, b, k = 1) => { a[0] += b[0] * k; a[1] += b[1] * k; a[2] += b[2] * k; return a; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// where on the lap is (x, z)? starts from a guess, so it is cheap
export function locate(x, z, guess) {
  let s = guess, p, off = 0;
  for (let i = 0; i < 3; i++) { p = track(s); const dx = x - p.x, dz = z - p.z, along = dx * p.tx + dz * p.tz; off = dz * p.tx - dx * p.tz; s += clamp(along / clamp(1 - p.curve * off, 0.4, 2), -6, 6); if (Math.abs(along) < 0.01) break; }
  return { s: wrap(s), x: off, p };
}
// road under a point: height and which way it faces
export function ground(x, z, guess) {
  const o = locate(x, z, guess), { s, x: off, p } = o, e = 0.12, side = clamp(off, -13, 13);
  o.h = roadTop(s, side); const along = clamp((o.h - roadTop(s - e, side)) / e, -0.6, 0.6), over = clamp((roadTop(s, side + e) - o.h) / e, -0.4, 0.4);
  o.n = unit([-along * p.tx + over * p.tz, 1, -along * p.tz - over * p.tx]);
  const k = o.kind = surface(s, off), S = SURFACES[k]; o.verge = !!S.rough; o.grip = S.grip; o.drag = S.drag; if (o.verge) o.h += 0.025 * Math.sin(s * 5.1) * Math.sin(off * 4.3); // rough edge shakes the kart
  return o;
}

/* ---------- a solid body ---------- */
class Body {
  constructor(mass, inertia) { this.m = mass; this.I = inertia; this.p = [0, 0, 0]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.f = [0, 0, 0]; this.t = [0, 0, 0]; this.s = 0; this.axes(); }
  axes() { const [x, y, z, w] = this.q; this.X = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)]; this.Y = [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)]; this.Z = [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]; }
  out(x, y, z) { const { X, Y, Z } = this; return [X[0] * x + Y[0] * y + Z[0] * z, X[1] * x + Y[1] * y + Z[1] * z, X[2] * x + Y[2] * y + Z[2] * z]; }
  spin(t) { const a = dot(t, this.X) / this.I[0], b = dot(t, this.Y) / this.I[1], c = dot(t, this.Z) / this.I[2]; return this.out(a, b, c); } // torque -> angular acceleration
  at(r) { return add(cross(this.w, r), this.v); }                                      // speed of a point of the body
  force(F, r) { add(this.f, F); if (r) add(this.t, cross(r, F)); }
  hit(J, r) { add(this.v, J, 1 / this.m); add(this.w, this.spin(cross(r, J))); }       // instant push
  ease(n, r) { return 1 / this.m + dot(cross(this.spin(cross(r, n)), r), n); }         // how easily a push at r along n moves it
  move(h, g = GRAVITY) {
    add(this.v, this.f, h / this.m); this.v[1] -= g * h; add(this.w, this.spin(this.t), h); this.f = [0, 0, 0]; this.t = [0, 0, 0];
    const fast = len(this.w); if (fast > 25) this.w = this.w.map(c => c * 25 / fast);
    add(this.p, this.v, h); const [x, y, z, w] = this.q, [a, b, c] = this.w, k = h / 2;
    const q = [x + k * (a * w + b * z - c * y), y + k * (b * w + c * x - a * z), z + k * (c * w + a * y - b * x), w - k * (a * x + b * y + c * z)], l = Math.hypot(...q); this.q = q.map(v => v / l); this.axes();
  }
}
// two bodies touch at a point: push them apart, with bounce and rubbing. Either may be missing (the solid world). Returns how hard it was in m/s.
function bump(a, b, point, n, deep, bounce, rub) { // n points from b to a
  const ra = a && sub(point, a.p), rb = b && sub(point, b.p), va = a ? a.at(ra) : [0, 0, 0], vb = b ? b.at(rb) : [0, 0, 0], rel = sub(va, vb), into = dot(rel, n), ia = a ? 1 / a.m : 0, ib = b ? 1 / b.m : 0;
  if (deep > 0) { const k = 0.4 * Math.max(0, deep - 0.005) / (ia + ib); if (a) add(a.p, n, k * ia); if (b) add(b.p, n, -k * ib); }
  if (into >= 0) return 0;
  const j = -(1 + (into < -0.8 ? bounce : 0)) * into / ((a ? a.ease(n, ra) : 0) + (b ? b.ease(n, rb) : 0)), J = n.map(c => c * j), slip = add([...rel], n, -into), fast = len(slip);
  if (fast > 0.01) { const t = slip.map(c => -c / fast), most = fast / ((a ? a.ease(t, ra) : 0) + (b ? b.ease(t, rb) : 0)); add(J, t, Math.min(rub * j, most)); }
  if (a) a.hit(J, ra); if (b) b.hit(J.map(c => -c), rb); return -into;
}

/* ---------- the kart ---------- */
export class Kart extends Body {
  constructor(id) {
    super(MASS, IN); this.id = id; this.steer = 0; this.aim = 0; this.go = 0; this.top = 26; this.assist = 0.4; this.hold = true; this.turbo = 0; this.kick = 0; this.draft = 0; this.spinT = 0; this.shield = 0; this.tilt = 0; this.brake = 0; this.trick = 0; this.stage = 0; this.wet = false; this.glide = 0; this.big = 0; this.magnet = 0;
    this.wheels = HUBS.map(() => ({ y: -0.17, turn: 0, spin: 0, load: 0, slip: 0, burn: 0, touch: true, rough: false, was: -0.17 }));
    this.x = 0; this.lap = 0; this.air = 0; this.slide = 0; this.charge = 0; this.stuck = 0; this.gx = this.gy = 0; this.events = [];
  }
  put(s, x) { const p = track(s), g = roadTop(s, x); this.s = wrap(s); this.x = x; this.p = [p.x - p.tz * x, g + 0.46, p.z + p.tx * x]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; const a = Math.atan2(-p.tx, -p.tz); this.q = [0, Math.sin(a / 2), 0, Math.cos(a / 2)]; this.axes(); this.steer = this.air = this.stuck = this.slide = this.charge = this.spinT = this.trick = this.stage = this.glide = 0; this.turbo = this.kick = 0; this.wheels.forEach(w => { w.y = w.was = -0.17; }); }
  get speed() { return -dot(this.v, this.Z); }
  // straightening up after a long slide, a pad or a crate: a push for some seconds
  push(secs, strength = 1) { this.turbo = Math.max(this.turbo, secs); this.kick = Math.max(this.kick, strength); }
  whirl() { if (this.big > 0) return false; if (this.shield > 0) { this.shield = 0; this.events.push(['pop']); return false; } if (this.spinT > 0) return false; this.spinT = 1.1; this.turbo = 0; this.v[1] += 3.4; this.v[0] *= 0.55; this.v[2] *= 0.55; this.events.push(['whirl']); return true; }

  // a stunt in the air, started by the driver: land it and it pays out as turbo
  stunt() { if (this.air < 0.06 || this.trick || this.spinT > 0) return false; this.trick = 0.001; this.events.push(['trick']); return true; }

  drive(h) {
    const here = locate(this.p[0], this.p[2], this.s), road = here.p, before = this.s; let ds = here.s - before; if (ds > LENGTH / 2) this.lap--; else if (ds < -LENGTH / 2) this.lap++; this.s = here.s; this.x = here.x;
    const v = this.speed, fast = Math.max(Math.abs(v), 1), side = dot(this.v, this.X);
    this.turbo = Math.max(0, this.turbo - h); if (!this.turbo) this.kick = 0; this.shield = Math.max(0, this.shield - h); this.big = Math.max(0, this.big - h); this.magnet = Math.max(0, this.magnet - h);
    this.steer += clamp(this.aim - this.steer, -h * 7, h * 7);                                       // hands take a moment to turn the wheel

    /* wheels: springs first, because the tyres need to know the weight on them */
    const W = this.wheels; let touching = 0, rough = 0, drag = 0, hold = 0, wet = 0, upN = [0, 0, 0];
    HUBS.forEach(([hx, hz], i) => {
      const w = W[i], r = this.out(hx, TOP, hz), P = add([...r], this.p), g = ground(P[0], P[2], this.s), facing = Math.max(0.3, dot(this.Y, g.n)), gap = (P[1] - g.h) * g.n[1] / facing - RADIUS, y = TOP - gap;
      w.g = g; w.r = r; w.touch = y > DROOP && this.Y[1] > 0.2; w.rough = g.verge && w.touch; w.was = w.y; w.over = Math.max(0, y - TOP); w.y = clamp(y, DROOP, TOP);
      if (w.touch) { touching++; add(upN, g.n); drag += g.drag; hold += g.grip; if (w.rough) rough++; if (g.kind === 'water') wet++; }
    });
    this.touching = touching; this.rough = rough / 4; drag /= 4; if (touching) this.firm = hold / touching;      // firm: grip of the ground under the kart
    if (wet && !this.wet && v > 7) this.events.push(['splash', clamp(v / 26, 0.2, 1)]); this.wet = wet > 0;
    if (this.trick) { if (touching > 1) { if (this.trick > 0.8) { this.push(1.2, 0.85); this.events.push(['trickDone']); } this.trick = 0; } else this.trick = Math.min(1, this.trick + h / 0.55); }
    if (touching < 2) this.air += h; else { if (this.air > 0.28) this.events.push(['land', clamp(this.fall / 9, 0.15, 1), this.air]); this.air = 0; } this.fall = Math.max(0, -this.v[1]);
    if (this.glide) { this.glide += h; if (touching > 1 || this.spinT > 0) { this.glide = 0; this.events.push(['folded']); } } else if (touching < 2 && this.air > 0.1 && v > 10 && !this.spinT && RAMPS.some(r => r.glide && wrap(this.s - r.s) > r.length - 2 && wrap(this.s - r.s) < r.length + 14)) { this.glide = h; this.events.push(['glide']); } // the glider opens by itself off a big ramp
    W.forEach((w, i) => {
      if (!w.touch) { w.load = 0; return; }
      const point = add([...w.r], this.Y, w.y - TOP - RADIUS), vp = this.at(point), into = -dot(vp, w.g.n), mate = W[i ^ 1];
      let F = SPRING * (w.y - DROOP) + (into > 0 ? SQUEEZE : REBOUND) * into + (mate.touch ? SWAY * (w.y - mate.y) : 0); if (w.over) F += STOP * w.over + 900 * into;
      w.load = clamp(F, 0, 9000); w.point = point; this.force(w.g.n.map(c => c * w.load), w.r);
    });

    /* what the driver wants */
    const limit = GRIP * GRAVITY * 0.86 * Math.min(1, 0.25 + 0.75 * this.firm), sharp = Math.min(1 / 8.5, limit / (fast * fast));          // tightest bend the tyres can hold at this speed
    const heading = Math.atan2(-this.Z[0], -this.Z[2]), way = Math.atan2(road.tx, road.tz); let off = heading - way; off -= Math.round(off / (2 * Math.PI)) * 2 * Math.PI; // off > 0: facing left of the road
    const out = Math.max(0, Math.abs(this.x) - 4.5) * Math.sign(this.x), help = this.assist * (road.curve / clamp(1 - road.curve * this.x, 0.5, 1.6) * Math.cos(off) + clamp(off * 0.055, -0.05, 0.05) - out * 0.006);
    const turn = this.steer * (0.6 + 0.4 * Math.abs(this.steer));                                    // gentle near the middle, full at the end
    let bend = clamp(turn * sharp * (1 - 0.25 * this.assist) + help, -1.12 * sharp, 1.12 * sharp);
    // leaning into the bend slides on purpose; while the lean lasts, the wheel makes the slide tighter or wider
    const lean = this.tilt * Math.sign(this.slide || this.steer) > 0.45 && v > 10 && touching > 2 && !this.spinT;
    if (lean && this.slide) bend = this.slide * clamp(road.curve * this.slide / clamp(1 - road.curve * this.x, 0.5, 1.6) + (0.42 * this.steer - this.x * 0.03 - Math.sin(Math.atan2(this.v[0] * -road.tz + this.v[2] * road.tx, fast)) * 1.2) * this.slide * sharp, 0.1 * sharp, 1.1 * sharp);
    // a long hard turn makes the rear tyres let go: a power slide. Straighten up and it pays out as turbo
    const want = Math.abs(this.steer) > 0.72 && v > 13 && touching > 2 && Math.abs(bend) > 0.55 * sharp && Math.sign(road.curve) === Math.sign(this.steer) && Math.abs(road.curve) > 0.006, was = this.slide;
    this.lean = want || lean && Math.abs(this.steer) > 0.2 && road.curve * this.steer > 0 && Math.abs(road.curve) > 0.006 ? (this.lean || 0) + (lean ? 3 * h : h) : 0; if (!this.slide && this.lean > 0.35) this.slide = Math.sign(this.steer); if (this.slide && (v < 9 || this.spinT || off * this.slide < -1.1 || lean && road.curve * this.slide < 0.003 || !lean && (Math.abs(this.steer) < 0.3 || Math.sign(this.steer) !== this.slide || Math.abs(road.curve) < 0.003))) this.slide = 0;
    if (this.slide) { this.charge = Math.min(1, this.charge + h / 2.1 * (0.75 + 0.5 * Math.min(1, Math.abs(this.steer)))); const st = this.charge >= 1 ? 3 : this.charge > 0.6 ? 2 : this.charge > 0.25 ? 1 : 0; if (st > this.stage) this.events.push(['stage', st / 3]); this.stage = st; } // the longer the slide, the stronger the turbo: three steps
    else { if (was) this.settle = 0.5; if (was && this.stage) { this.push([0, 0.6, 1, 1.5][this.stage], [0, 0.6, 0.78, 0.95][this.stage]); this.events.push(['slideTurbo', this.stage / 3]); } this.charge = this.stage = 0; }

    // engine and brakes: eases off by itself where the bend ahead is too tight for the speed
    let goal = this.hold ? 0 : this.top * (1 + 0.32 * this.kick * (this.turbo > 0) + 0.07 * this.draft); goal *= 1 - drag; if (this.brake > 0.05) goal *= 1 - 0.8 * this.brake;
    if (!this.hold) for (const [d, k] of [[2, 1], [10, 1], [20, 1.06], [32, 1.2]]) { const c = Math.abs(track(this.s + d).curve), b = Math.abs(track(this.s + d).bank); goal = Math.min(goal, k * Math.sqrt((GRIP * 0.8 * Math.min(1, 0.05 + 0.95 * SURFACES[surface(this.s + d, 0)].grip) + b) * GRAVITY / Math.max(c, 0.004)) * this.nerve); }
    if (this.spinT > 0) goal = 0; else if (Math.abs(off) > 1.2) goal = Math.min(goal, 7);
    const need = (goal - v) * 3, pull = clamp(need, this.hold ? -30 : -17 - 6 * this.brake, this.turbo > 0 ? 24 : 6 + 6 * clamp(1 - v / this.top, 0, 1) + (v < 10 ? 4 : 0)) * MASS;

    /* tyres */
    const share = lean && this.slide ? clamp(Math.abs(bend) * fast * fast / (GRIP * GRAVITY * 0.86 * this.firm), 0.12, 1) : this.settle > 0 && Math.abs(side) > 1.5 ? 0.45 : 1; this.settle = Math.max(0, this.settle - h); // in a slide on purpose the tyres pull only as hard as the bend needs, so the kart drifts along it instead of cutting in; right after a slide they take hold again gently
    const angle = Math.atan(BASE * bend) + clamp(-Math.atan2(side, fast) * 0.35, -0.3, 0.3), carried = W.reduce((n, w) => n + w.load, 0) || 1, rear = W[2].load + W[3].load || 1;
    W.forEach((w, i) => {
      const front = i < 2; w.turn = front ? clamp(angle + this.steer * 0.16, -0.62, 0.62) : 0;
      if (!w.touch) { w.spin += (w.rate || 0) * h; w.slip *= 0.9; return; }
      const n = w.g.n, a = front ? angle : 0, face = this.out(Math.sin(a), 0, -Math.cos(a)), f = unit(add([...face], n, -dot(face, n))), l = cross(f, n), vp = this.at(w.point), along = dot(vp, f), across = dot(vp, l);
      const mu = GRIP * w.g.grip * (w.g.kind === 'water' ? 1.15 - 0.012 * fast : 1) * (front ? 1.03 : this.slide ? 0.8 : 1 - 0.15 * this.brake * Math.abs(this.steer)) * clamp(1.07 - 0.07 * w.load / 600, 0.85, 1.05) * (this.spinT > 0 ? 0.35 : 1), most = mu * w.load; // a tyre pressed twice as hard does not hold quite twice as much; fast through water it swims
      let Fx = pull < 0 ? pull * w.load / carried : front ? 0 : pull * w.load / rear; w.burn += (clamp((Fx / (most + 1) - 0.8) * 2.5, 0, 1) - w.burn) * Math.min(1, h * 9); Fx *= 1 - 0.15 * w.burn; Fx = clamp(Fx, -most * 0.9, most * 0.9); if (!pull) Fx = -along * 20;
      const slip = Math.atan2(across, Math.abs(along) + 1.2), room = Math.sqrt(Math.max(0, most * most - Fx * Fx));
      let Fy = -room * Math.sin(1.45 * Math.atan(9 * slip)); const stopIt = Math.abs(across) * w.load / GRAVITY / h * 0.5; Fy = clamp(Fy, -stopIt, stopIt) * share;   // grows with the slip angle, peaks near 10 degrees, then fades: the slide
      w.slip = Math.max(Math.abs(slip) * Math.min(1, Math.abs(along) / 8), w.slip * 0.85); w.rate = along / RADIUS; w.spin += (w.rate + (front ? 0 : this.slide || this.turbo > 0 ? 12 : 26 * w.burn)) * h;
      const F = f.map((c, k) => c * Fx + l[k] * Fy); this.force(F); const low = add([...w.r], this.Y, -dot(w.r, this.Y) - ARM); add(this.t, cross(low, F));
    });

    /* helping hands: keeps the turn the driver asked for, and the kart the right way up */
    const yaw = dot(this.w, this.Y), drift = Math.atan2(side, fast), hang = this.slide ? this.slide * 0.3 : 0;
    if (touching > 1 && !this.spinT) { const lostWay = clamp((Math.abs(off) - 0.75) * 3, 0, 1), goalYaw = lostWay ? -Math.sign(off) * 3.2 * lostWay - (1 - lostWay) * bend * v : -(bend * v) - (this.slide ? (drift + hang) * 2.6 : drift * (this.settle > 0 ? 4 : 0.8)); add(this.t, this.Y, clamp((goalYaw - yaw) * 11, -45, 45) * IN[1] * (lostWay ? 1 : Math.min(1, fast / 6))); }
    if (this.spinT > 0) { this.spinT = Math.max(0, this.spinT - h); add(this.t, this.Y, ((this.spinT > 0.25 ? 11 : 0) - yaw) * 9 * IN[1]); if (!this.spinT) this.w = this.w.map(c => c * 0.2); if (this.spinT < 0.3) add(this.t, [0, 1, 0], off * -30 * IN[1] - yaw * 6 * IN[1]); }
    const up = touching ? unit(upN) : W[0].g.n, tip = cross(this.Y, up), k = touching ? (touching > 2 ? 0 : 30) : 26, flat = add([...this.w], this.Y, -yaw); add(this.t, tip, k * IN[2]); if (!touching || k) add(this.t, flat, -5 * IN[2]); if (!touching) add(this.t, this.Y, (-(this.steer * 0.7) - yaw) * 2 * IN[1]);
    if (touching < 2 && v > 8 && !this.spinT && (this.glide || AIR < 10 && this.air > 0.1)) this.soar(h, v, off, road, this.glide ? 1 : 0.6); // long flights can be steered, and follow the road
    this.force(this.v.map(c => c * -0.012 * len(this.v) * 4));                                      // air
    this.gx += (-yaw * v / 10 - this.gx) * h * 10; this.gy += (carried / MASS / GRAVITY - 1 - this.gy) * h * 14;
    this.drift = drift; this.pull = pull / MASS; this.bend = bend; this.off = off;
  }
  // under the glider: the wheel turns the flight, the kart follows its nose and keeps its speed
  soar(h, v, off, road, strength) {
    const lane = clamp(this.x, -9, 9), bend = this.steer / 38 * strength + road.curve / clamp(1 - road.curve * this.x, 0.5, 1.6) - clamp(off, -0.6, 0.6) * -0.02 - Math.max(0, Math.abs(lane) - 5) * Math.sign(lane) * 0.008, fast = Math.hypot(this.v[0], this.v[2]) || 1, yaw = dot(this.w, this.Y);
    const k = Math.min(1, h * 6), x = this.v[0] / fast * (1 - k) - this.Z[0] * k, z = this.v[2] / fast * (1 - k) - this.Z[2] * k, l = Math.hypot(x, z) || 1; // the flight turns to where the nose points
    this.v[0] = x / l * fast; this.v[2] = z / l * fast; add(this.t, this.Y, clamp((-(bend * v) - yaw) * 10, -35, 35) * IN[1]);
    if (this.glide) { this.v[1] = Math.max(this.v[1], -7); add(this.v, this.Z, -clamp(this.top * 1.04 - v, -4, 5) * h); }
  }
  get weight() { return this.touching > 1 ? GRAVITY : this.glide > 0 && this.glide < 3.2 ? Math.min(4.6, AIR * 0.62) : AIR; } // on the road the karts hold on everywhere the same; in the air each map has its own gravity
  // barrier posts of the track edge, the ground under a tipped kart, and rescue
  fence(h) {
    let hard = 0, sideHit = 0;
    for (const cx of [-0.74, 0.74]) for (const cz of [-1.02, 1.02]) {
      const r = this.out(cx, 0, cz), P = add([...r], this.p), o = locate(P[0], P[2], this.s), deep = Math.abs(o.x) - EDGE;
      if (deep > 0) { const s = Math.sign(o.x), n = [o.p.tz * s, 0, -o.p.tx * s], j = bump(this, null, P, n, deep, 0.3, 0.12); if (j > hard) { hard = j; sideHit = s; } this.w[0] *= 0.9; this.w[2] *= 0.9; this.w[1] -= clamp(this.off, -1, 1) * h * 14 * (1 + j); }
      const g = ground(P[0], P[2], this.s), low = g.h - (P[1] - 0.25); if (low > 0) bump(this, null, P, g.n, low, 0.05, 0.3);
    }
    if (hard > 1.2) this.events.push(['wall', clamp(hard / 10, 0.1, 1), sideHit]);
    const lost = this.p[1] < roadTop(this.s, this.x) - 1.5 || Math.abs(this.x) > EDGE + 2, idle = !this.hold && !this.spinT && (this.speed < 2 || Math.abs(this.off) > 1.9 || this.Y[1] < 0.35);
    this.stuck = idle ? this.stuck + h : 0; if (lost || this.stuck > 1.8 || !isFinite(this.p[0] + this.q[0])) { const s = isFinite(this.s) ? this.s : 0; if (!isFinite(this.s)) this.s = 0; this.put(s, clamp(this.x || 0, -4, 4)); this.events.push(['rescue']); }
  }
}
Kart.prototype.nerve = 1; Kart.prototype.lean = 0; Kart.prototype.firm = 1; Kart.prototype.settle = 0;

/* ---------- loose things: coconuts are balls, barrels are two balls joined ---------- */
export class Thing extends Body {
  constructor(kind, s, x) { const ball = kind === 'coconut'; super(ball ? 11 : 16, ball ? [0.8, 0.8, 0.8] : [2.1, 1.4, 2.1]); this.kind = kind; this.r = 0.42; this.balls = ball ? [[0, 0, 0]] : [[0, -0.15, 0], [0, 0.15, 0]]; this.home = { s, x }; this.reset(); }
  reset() { const { s, x } = this.home, p = track(s); this.s = s; this.p = [p.x - p.tz * x, roadTop(s, x) + 0.42 + (this.kind === 'barrel' ? 0.15 : 0), p.z + p.tx * x]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.axes(); this.awake = false; this.idle = 0; this.gone = 0; }
  live(h) {
    if (!this.awake) return; this.move(h, AIR); const wet = Math.exp(-h * 0.25); this.v = this.v.map(c => c * wet); this.w = this.w.map(c => c * Math.exp(-h * 0.7));
    for (const b of this.balls) { const c = add(this.out(...b), this.p), g = ground(c[0], c[2], this.s); this.s = g.s; if (Math.abs(g.x) > EDGE + 0.2 && c[1] > g.h + 1) { this.over = true; } // flew over the barrier: gone until the next lap
      const low = g.h + this.r - c[1]; if (low > 0) bump(this, null, add([...c], g.n, -this.r), g.n, low, 0.45, 0.6);
      const deep = Math.abs(g.x) + this.r - EDGE; if (deep > 0 && !this.over) { const s = Math.sign(g.x), n = [g.p.tz * s, 0, -g.p.tx * s]; bump(this, null, add([...c], n, -this.r), n, deep, 0.5, 0.3); } }
    this.idle = len(this.v) < 0.25 ? this.idle + h : 0; if (this.idle > 0.6) this.awake = false; if (this.p[1] < -3 || this.over) { this.gone += h; if (this.gone > 1.5) this.p[1] = -50; }
  }
}

/* ---------- everything together ---------- */
const CAP = 0.3, WIDE = 0.74;                    // a kart's bumper outline: a rounded bar along its length
function closest(a, b) { // nearest points of two kart bars
  const p1 = add(a.out(0, -0.05, CAP), a.p), d1 = a.Z.map(c => c * -2 * CAP), p2 = add(b.out(0, -0.05, CAP), b.p), d2 = b.Z.map(c => c * -2 * CAP), r = sub(p1, p2), A = dot(d1, d1), E = dot(d2, d2), F = dot(d2, r), C = dot(d1, r), B = dot(d1, d2), D = A * E - B * B;
  let s = D > 1e-6 ? clamp((B * F - C * E) / D, 0, 1) : 0.5, t = (B * s + F) / E; if (t < 0) { t = 0; s = clamp(-C / A, 0, 1); } else if (t > 1) { t = 1; s = clamp((B - C) / A, 0, 1); }
  return [add(p1, d1, s), add(p2, d2, t)];
}
export function simulate(karts, things, dt) {
  const n = Math.max(1, Math.ceil(dt * 125)), h = dt / n;
  for (let k = 0; k < n; k++) {
    for (const a of karts) { a.drive(h); a.move(h, a.weight); a.fence(h); }
    for (let i = 0; i < karts.length; i++) for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j]; if (Math.abs(a.p[0] - b.p[0]) > 2.4 || Math.abs(a.p[2] - b.p[2]) > 2.4 || Math.abs(a.p[1] - b.p[1]) > 1) continue;
      const [ca, cb] = closest(a, b), d = sub(ca, cb), l = len(d), deep = WIDE * (2 + 0.55 * ((a.big > 0) + (b.big > 0))) - l; if (deep <= 0 || l < 1e-4) continue;
      const nn = unit([d[0], d[1] * 0.2, d[2]]); for (const q of [a, b]) if (q.big > 0) q.m = MASS * 5; /* a giant is five times as heavy */ const hard = bump(a, b, ca.map((c, m) => (c + cb[m]) / 2), nn, deep, 0.45, 0.15); a.m = b.m = MASS; if (!a.big !== !b.big) (a.big ? b : a).events.push(['flat', 1, a.big ? a : b]); 
      if (hard > 0.8) { a.events.push(['kart', clamp(hard / 8, 0.1, 1), b]); b.events.push(['kart', clamp(hard / 8, 0.1, 1), a]); }
    }
    for (const t of things) {
      t.live(h); if (t.gone) continue;
      for (const a of karts) {
        const d = sub(t.p, a.p); if (Math.abs(d[0]) > 2.2 || Math.abs(d[2]) > 2.2 || Math.abs(d[1]) > 1.6) continue;
        const along = clamp(-dot(d, a.Z), -CAP, CAP), c = add([...a.p], a.Z, -along); c[1] -= 0.05; for (const b of t.balls) { const B = add(t.out(...b), t.p), e = sub(B, c), l = len(e), deep = WIDE + t.r - l; if (deep <= 0) continue; t.awake = true; const nn = unit([e[0], Math.max(0.12, e[1]) + 0.1, e[2]]); const hard = bump(t, a, add([...B], nn, -t.r), nn, deep, 0.5, 0.2); if (hard > 1.5) a.events.push(['thing', clamp(hard / 18, 0.15, 1), t]); }
      }
      if (t.awake) for (const o of things) if (o !== t && !o.gone && Math.abs(o.p[0] - t.p[0]) < 1.4 && Math.abs(o.p[2] - t.p[2]) < 1.4) for (const b of t.balls) for (const c of o.balls) { const B = add(t.out(...b), t.p), C = add(o.out(...c), o.p), e = sub(B, C), l = len(e), deep = t.r + o.r - l; if (deep > 0) { o.awake = true; const nn = unit(e); bump(t, o, add([...B], nn, -t.r), nn, deep, 0.4, 0.3); } }
    }
  }
}
