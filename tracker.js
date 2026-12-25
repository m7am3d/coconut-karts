// Webcam -> body pose -> an imaginary steering wheel held between the two hands, and the ways the rest of the body plays along:
// wheel -1..1 (right is positive), lean -1..1 (upper body to the side), reach -1..1 (hands to the camera or to the chest), brake 0..1, onPush (a quick push forward), onLift (both hands up).
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (x, a, b) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, TURN = 2 * Math.PI;
const LINKS = [[23, 25], [24, 26], [25, 27], [26, 28], [11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [12, 14], [13, 15], [14, 16]];
const HAND = [[0, 2], [2, 1], [4, 1], [6, 0.5]]; // wrist, little finger, first finger, thumb: how much each says about where the hand is

class Calm { // One-Euro filter: still when held still, quick when it moves; `late` is how far it is behind, in seconds
  constructor(still, quick, speed = 5, soft = 5, rest = 0) { Object.assign(this, { still, quick, speed, soft, rest, on: false, v: 0, rate: 0, late: 0, step: 0, before: 0, pace: 0 }); }
  put(v, dt) {
    if (!this.on) { this.on = true; this.rate = 0; return this.v = this.was = v; }
    const k = hz => 1 / (1 + 1 / (TURN * hz * dt)); this.before = this.step; this.step = (v - this.was) / dt; this.rate += (this.step - this.rate) * k(this.speed); this.was = v;
    this.pace += (this.step - this.pace) * k(this.soft); const hz = this.still + this.quick * Math.max(0, Math.abs(this.pace) - this.rest); this.late = 1 / (TURN * hz); return this.v += (v - this.v) * k(hz);
  }
  off() { this.on = false; this.rate = this.late = this.step = this.before = this.pace = 0; }
}

// the model's files are unpacked once; each player has a model of their own, which keeps its eye on that one person
const packed = {}, unpack = async f => { const b64 = (await import(`./pose/${f}.js`)).default, parts = []; for (let i = 0; i < b64.length; i += 1 << 20) { parts.push(Uint8Array.from(atob(b64.slice(i, i + (1 << 20))), c => c.charCodeAt(0))); await new Promise(r => setTimeout(r)); } packed[f] = URL.createObjectURL(new Blob(parts)); };
let files = null, finer = null; const fetchFiles = () => files ||= Promise.all([new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'pose/pose.js'; s.onload = ok; s.onerror = () => no(new Error('tracker script')); document.head.append(s); }), ...['pose_landmark_lite.tflite', 'pose_solution_packed_assets.data', 'pose_web.binarypb'].map(unpack)]).catch(e => { files = null; throw e; });

export class Tracker {
  constructor(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.seen = false; this.fits = false; this.wheel = this.raw = this.angle = this.rate = this.zero = this.mid = 0; this.full = 0.7; this.holding = this.up = this.wasUp = false; this.onLift = this.onPush = null; this.fps = 0; this.cost = 0;
    this.miss = this.missAt = 0; this.blend = 22; this.slow = 0.3; this.most = 0.5; this.gate = 0.45; this.lean = this.reach = this.brake = 0; this.to = { lean: 0, reach: 0, brake: 0 }; this.pushAt = -1e4;
    this.ref = null; this.locked = this.blocked = false; this.odd = 0; // who we follow: shirt colours, place, size
    const small = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true }); this.eye = small(4, 6); this.meter = small(16, 12);
    this.zone = document.createElement('canvas'); this.sent = { x: 0, y: 0, w: 1, h: 1 }; this.win = null; this.show = null; this.missed = 0; this.gain = 1; this.model = 'light';
    this.mate = this.host = null; this.side = 0; this.line = 0.5; // two players
    this.turn = new Calm(0.4, 5, 14, 3, 0.8); this.tilt = new Calm(1.6, 0.05); this.place = new Calm(1.6, 1.5); this.far = new Calm(2.2, 1.2, 4); this.trail = []; this.past = []; this.gone = 0; this.rest = null; this.wide = null; this.loop();
  }
  follow(on) { if (on) this.lockedAt = performance.now(); this.locked = on; this.blocked = false; this.odd = 0; if (!on) { this.ref = this.wear = null; this.full = 0.7; this.rest = this.wide = null; this.peak = 0; if (this.slowOnce === 1) { this.slowOnce = 2; this.finer = true; } } } // the exact model gets one more chance after a slow moment

  /* ---------- two players beside each other ---------- */
  pair(b) { // this one is the player on the left as they see themselves (on the right in the camera's own picture) and has the camera; b is the one on the right. pair(null): alone again
    if (this.mate === b) return; if (this.mate) { this.mate.quiet(); this.mate.host = this.mate.video = null; this.mate.side = 0; } this.mate = b || null; this.side = b ? 1 : 0; this.line = 0.5; this.win = this.show = null;
    if (b) { b.host = this; b.side = -1; b.video = this.video; b.fresh = false; b.win = b.show = null; if (this.pose) return b.load(); }
  }
  get other() { return this.host || this.mate; }
  between() { // the line between the two, across the camera's picture: each model sees nothing of what is beyond it
    const a = this.host || this, b = a.mate, asp = this.video.videoWidth / this.video.videoHeight, at = q => q.ref && (q.seen || q.locked) ? { x: q.ref.mid, w: q.ref.size / asp } : null, p = at(a), q = at(b); let x = 0.5;
    if (p && q) { if (p.x - q.x < 0.4 * (p.w + q.w)) return a.line; const l = q.x + q.w / 2, r = p.x - p.w / 2; x = l + (r - l) * q.w / (p.w + q.w); } else if (p) x = Math.min(0.5, p.x - 1.3 * p.w); else if (q) x = Math.max(0.5, q.x + 1.3 * q.w);
    return a.line += (clamp(x, 0.25, 0.75) - a.line) * 0.3;
  }

  /* ---------- the model ---------- */
  async load() {
    if (!this.pose) await (this.coming ||= this.make().catch(e => { this.coming = null; throw e; }));
    if (this.mate) await this.mate.load();
  }
  async make() {
    await fetchFiles(); const pose = new window.Pose({ locateFile: f => packed[f] || new URL('pose/' + f, location.href).href });
    pose.setOptions({ modelComplexity: 0, smoothLandmarks: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 }); // smoothing is done here, where the age of the picture is known
    pose.onResults(r => this.read(r));
    await pose.initialize();
    this.pose = pose;
    (finer ||= unpack('pose_landmark_full.tflite').catch(e => { finer = null; throw e; })).then(() => { this.finer = true; }, e => console.warn('finer model', e)); // comes later, play can start without it
  }
  async use(model) { // 'full' is more exact, 'light' is for slow computers; changing over takes about 0.2 s, once
    this.busy = true; try { this.pose.setOptions({ modelComplexity: model === 'full' ? 1 : 0 }); await this.pose.initialize(); const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d').fillRect(0, 0, 64, 64); this.deaf = true; await this.pose.send({ image: c }); this.model = model; } catch (e) { console.warn('model', e); }
    this.deaf = this.busy = false; this.finer = false; this.count = 0;
  }

  /* ---------- the camera ---------- */
  async openCamera() {
    const ask = (width, height, rate) => navigator.mediaDevices.getUserMedia({ video: { width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: rate }, facingMode: 'user' } });
    await this.start(await ask(1280, 720, 60).catch(e => { if (e.name === 'NotAllowedError' || e.name === 'NotFoundError') throw e; return ask(640, 480, 30); }));
  }
  async start(stream) {
    this.stop();
    const v = document.createElement('video'); v.muted = v.playsInline = true; v.srcObject = stream; await v.play();
    this.stream = stream; this.watch(v);
  }
  watch(v) { // ask for the pictures themselves: when each was taken tells how old it is
    const came = taken => { for (const q of [this, this.mate]) if (q) { q.video = v; q.fresh = true; q.taken = taken; } }; came(performance.now() - 45);
    const next = (now, m) => { if (this.video !== v) return; const t = performance.now(); came(clamp(m?.captureTime ?? (m?.expectedDisplayTime ?? t) - 45, t - 140, t - 8)); v.requestVideoFrameCallback(next); }; v.requestVideoFrameCallback?.(next);
  }
  stop() { this.stream?.getTracks().forEach(t => t.stop()); this.stream = this.video = null; this.quiet(); if (this.mate) { this.mate.video = null; this.mate.quiet(); } }
  quiet() { this.seen = this.fits = this.holding = this.up = this.wasUp = false; this.wheel = this.raw = this.rate = this.lean = this.reach = this.brake = 0; this.to = { lean: 0, reach: 0, brake: 0 }; this.win = this.show = null; this.missed = 0; this.trail = []; this.turn.off(); }
  tick() { // once per drawn frame, on player 1: moves the wheels on, and has the camera's newest picture read
    if (this.host) return; const t = performance.now(); this.asked = true; this.glide(t); this.mate?.glide(t);
  }
  loop() { // runs before the game in every frame, because it was there first: reading has to wait for all that was drawn before it, and at the start of a frame that is done
    requestAnimationFrame(() => this.loop()); const v = this.video, two = this.mate ? [this, this.mate] : [this], t = performance.now(); if (!this.asked || this.host || !v || v.readyState < 2 || two.some(q => q.busy)) return; this.asked = false;
    if (!v.requestVideoFrameCallback && v.currentTime !== this.last) { this.last = v.currentTime; for (const q of two) { q.fresh = true; q.taken = t - 45; } }
    two.filter(q => q.pose && q.fresh && t - (q.stamp || 0) >= Math.min((q.cost || 0) * 2.2, 30)).sort((a, b) => (a.stamp || 0) - (b.stamp || 0))[0]?.look(v, t); // two players take turns, one reading in a frame, and the rest of the time belongs to the game
  }
  async look(v, t0) {
    if (this.finer && this.count > 25 && (!this.locked || t0 - this.lockedAt < 2000)) { await this.use('full'); return; }
    this.busy = true; this.fresh = false; this.stamp = t0; this.shot = this.taken;
    try { await this.pose.send({ image: this.picture(v, t0) }); } catch (e) { console.warn('pose', e); }
    this.busy = false; const t1 = performance.now();
    this.cost = t1 - t0; this.fps += (1000 / Math.max(1, t1 - (this.done || 0)) - this.fps) * 0.1; this.done = t1;
    this.count = (this.count || 0) + 1; if (this.count > 4) this.mean = this.count < 8 ? this.cost : this.mean + (Math.min(this.cost, 60) - this.mean) * 0.04; // what reading costs on average
    if (this.model === 'light') this.cheap = this.mean; else if (this.count > 70 && ((!this.other && this.mean > Math.max(14, (this.cheap || 0) * 1.35)) || this.mean > 28)) { this.slowOnce = (this.slowOnce || 0) + 1; await this.use('light'); } // with two players the game draws twice and reading waits for that: the light model would hardly be quicker, and changing over costs a jerk
  }
  level() { this.zero = clamp(this.zero + this.raw * 0.8, -0.2, 0.2); this.start0 = this.zero; this.turn.off(); this.wheel = this.raw = this.rate = this.miss = 0; this.rest = null; this.past = []; this.gone = 0; this.shot0 = this.shot; } // how the hands are held now counts as straight on, and as the middle for reach and lean

  /* ---------- what the model gets to see ---------- */
  picture(v, t) { // the whole picture; or a window round a small player, a strip where the player was, a brightened copy
    const S = this.side, C = 0.5 + S * 0.22, asp = v.videoWidth / v.videoHeight, box = (cx, top, h, w = h / asp) => { w = Math.min(1, w); return { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(top, 0, 1 - h), w, h }; }; let b = null, blank = false;
    if (t - (this.metered || -1e4) > 400) { this.metered = t; const m = this.meter; m.drawImage(v, 0, 0, 16, 12); const d = m.getImageData(0, 0, 16, 12).data, l = []; for (let i = 0; i < d.length; i += 4) l.push(d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11); l.sort((a, b) => a - b); const want = clamp(135 / Math.max(8, l[150]), 1, 4); if (Math.abs(want - this.gain) > 0.15 * this.gain) this.gain += (want - this.gain) * 0.6; }
    if (this.blocked && t - this.since < 5000) { const h = Math.min(1, 8 * this.ref.size); b = box(this.ref.mid, this.ref.y - 0.32 * h, h, 4.6 * this.ref.size / asp); blank = this.blank; this.blank = false; } // whoever walked past drops out of it; one empty picture makes it let go of the wrong person
    else if (this.missed > 8) { const k = Math.floor(this.missed / 8) % 4; b = k === 1 ? box(C, 0.2, 0.62) : k === 3 ? box(C, 0.3, 0.42) : null; } // nobody yet: somebody small may be far away
    else if (this.win) b = box(this.win.x, this.win.y - 0.32 * this.win.s, this.win.s);
    if (S && !b) b = box(C, 0, 1);
    this.sent = b || { x: 0, y: 0, w: 1, h: 1 }; if (!b && this.gain < 1.12) return v;
    const z = this.zone, s = this.sent, W = v.videoWidth, H = v.videoHeight, k = Math.min(1, 720 / (s.h * H)), w = z.width = Math.round(s.w * W * k), h = z.height = Math.round(s.h * H * k), c = z.getContext('2d'); if (blank) return z;
    const put = () => c.drawImage(v, s.x * W, s.y * H, s.w * W, s.h * H, 0, 0, w, h); put(); this.brighten(c, put); if (S) { const e = clamp((this.between() - s.x) / s.w, 0, 1) * w; c.fillStyle = '#777'; c.fillRect(S > 0 ? 0 : e, 0, S > 0 ? e : w - e, h); } return z;
  }
  brighten(c, put) { c.globalCompositeOperation = 'lighter'; for (let g = this.gain - 1; g > 0.1; g--) { c.globalAlpha = Math.min(1, g); put(); } c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
  frame(mid, y, size) { // the window glides after the player, and only when it has to: the model reads best from a steady one
    const want = clamp(8 * size, 0.34, 1), w = this.win; if (!w) { if (want < 0.72) this.win = { x: mid, y, s: want, go: false }; return; }
    if (want > 0.85) { this.win = null; return; }
    const off = Math.max(Math.abs(mid - w.x) * 1.6, Math.abs(y - w.y), Math.abs(want - w.s) * 0.5) / w.s; w.go = off > (w.go ? 0.02 : 0.08); if (w.go) { w.x += (mid - w.x) * 0.12; w.y += (y - w.y) * 0.12; w.s += (want - w.s) * 0.08; }
  }
  same(lm, v, mid, size) { // is this still our player? compares shirt colours, then place and size
    const x0 = Math.min(lm[11].x, lm[12].x), x1 = Math.max(lm[11].x, lm[12].x), y0 = Math.min(lm[11].y, lm[12].y), W = v.videoWidth, H = v.videoHeight, G = this.gain;
    this.eye.drawImage(v, (x0 + (x1 - x0) * 0.15) * W, (y0 + size * 0.15) * H, Math.max(2, (x1 - x0) * 0.7 * W), size * 1.1 * H, 0, 0, 4, 6);
    const d = this.eye.getImageData(0, 0, 4, 6).data, now = [];
    for (let i = 0; i < 96; i += 4) { const y = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; now.push([y * 0.5 * G, (d[i] - y) * 1.6 * G, (d[i + 2] - y) * 1.6 * G]); }
    const top = (lm[11].y + lm[12].y) / 2, ref = this.ref, like = look => now.filter(c => look.some(o => Math.hypot(c[0] - o[0], c[1] - o[1], c[2] - o[2]) < 32)).length / 24;
    const O = this.other, his = O?.wear && this.locked && !O.seen ? like(O.wear) : 0; // the neighbour, stepped over to this side, does not get this wheel
    if (!ref) { if (his > 0.6 || (O && (mid - (this.host || this).line) * this.side < 0)) return false; this.ref = { look: now, mid, size, y: top }; this.wear = now; return true; }
    const near = like(ref.look), bigger = size / ref.size; this.near = near;
    const ok = !this.locked || !(his > near + 0.25 || near < 0.25 || (near < 0.5 && (bigger > 1.2 || Math.abs(mid - ref.mid) > 0.1)) || bigger > 1.6);
    if (ok) { const k = this.locked ? 0.01 : 0.15; ref.look.forEach((o, i) => o.forEach((_, j) => o[j] += (now[i][j] - o[j]) * k)); ref.size += (size - ref.size) * (this.locked ? 0.03 : 0.15); ref.mid = mid; ref.y = top; this.wear = ref.look; }
    return ok;
  }

  /* ---------- reading the pose ---------- */
  read(r) {
    const v = this.video; if (!v || this.deaf) return;
    const aspect = v.videoWidth / v.videoHeight, s = this.sent, lm = r.poseLandmarks?.map(p => ({ x: s.x + p.x * s.w, y: s.y + p.y * s.h, visibility: p.visibility ?? 0 })), wl = r.poseWorldLandmarks || r.ea;
    const across = lm ? Math.hypot((lm[11].x - lm[12].x) * aspect, lm[11].y - lm[12].y) : 0;
    this.seen = !!lm && lm[11].visibility > 0.5 && lm[12].visibility > 0.5; this.missed = this.seen ? 0 : this.missed + 1; if (this.missed > 8) this.win = null;
    const mid = this.seen ? (lm[11].x + lm[12].x) / 2 : 0, torso = this.seen && lm[23].visibility > 0.4 ? Math.hypot((lm[11].x - lm[23].x) * aspect, lm[11].y - lm[23].y) * 0.68 : 0, size = Math.max(across, torso, 0.04);
    // somebody else, or nobody: hold the pose, ignore swings, and look again where the player was
    if ((this.locked || this.seen) && !(this.seen && this.same(lm, v, mid, size))) {
      this.odd = Math.max(1, this.odd + 1);
      if (this.ref && !this.blocked && this.odd > 3) { this.blocked = true; this.since = this.again = performance.now(); this.blank = true; }
      if (this.blocked) { const t = performance.now(); if (this.seen && t - this.again > 400) { this.again = t; this.blank = true; } if (t - this.since > 9000) { this.ref = null; this.blocked = false; } }
      this.seen = false; this.lost(); this.draw(v, null); return;
    }
    if (this.odd > 0) { this.odd = this.blocked ? -2 : 0; } // back: two sure frames before going on
    if (this.odd < 0) { this.odd++; this.draw(v, null); return; }
    this.blocked = false;
    if (!this.seen) { this.fits = false; this.lost(); this.draw(v, null); return; }
    const top = (lm[11].y + lm[12].y) / 2; this.mid = mid; this.frame(mid, top, size);
    this.fits = Math.min(lm[11].y, lm[12].y) > 0.06 && Math.abs(lm[11].x - lm[12].x) * aspect < (this.side ? 0.4 : 0.667);
    const dt = clamp((this.shot - (this.shotWas ?? 0)) / 1000, 0.012, 0.2); this.shotWas = this.shot;
    this.hands(lm, aspect, mid, top, size, dt); this.body(lm, wl, aspect, mid, top, size, dt);
    this.draw(v, lm);
  }
  hands(lm, aspect, mid, top, size, dt) { // the wheel: the line between the hands. Right is positive; the picture is not mirrored, so the left hand has the larger x
    const at = i => { let x = 0, y = 0, n = 0; for (const [j, w] of HAND) { const p = lm[i + j], k = w * (0.02 + p.visibility ** 2); x += p.x * k; y += p.y * k; n += k; } const w = lm[i], vis = (w.visibility + lm[i + 4].visibility) / 2; return { x: x / n, y: y / n, vis, ok: w.visibility > 0.3 && w.y < 1.15 && w.x > -0.03 && w.x < 1.03 }; };
    const l = at(15), g = at(16), both = l.ok && g.ok, nose = lm[0].y; this.grip = [l, g];
    const hi = Math.max(lm[15].y, lm[16].y), lo = Math.min(lm[15].y, lm[16].y); this.up = both && hi < nose - size * 0.12 && this.near > 0.45; if (this.up && !this.wasUp) this.onLift?.(); this.wasUp = this.up || (this.wasUp && both && lo < nose); // both hands above the nose
    const dx = (l.x - g.x) * aspect, dy = g.y - l.y, wide = Math.hypot(dx, dy); let now, m = this.wide;
    // the middle and size of the wheel belong to the shoulders: with them one hand is enough
    const from = (p, s, m) => { const x = -s * ((p.x - mid) * aspect / size - m.x), y = s * ((p.y - top) / size - m.y); return (Math.atan2(y, x) + Math.asin(clamp(y / Math.max(m.r, 0.38), -1, 1))) / 2; }, one = (p, m) => { const a = from(p, p === l ? -1 : 1, m); return a + Math.round(((now ?? this.raw + this.zero) - a) / TURN) * TURN; };
    const sure = p => p.ok ? 1 / (1.02 - p.vis) : 0, k = both ? Math.max(smooth(Math.min(sure(l), sure(g)) / Math.max(sure(l), sure(g)), 0.2, 0.6), smooth(Math.min(l.vis, g.vis), 0.55, 0.75)) : 0; // a hand that is hidden counts less, one that is well seen always counts
    if (this.wasUp || (!l.ok && !g.ok) || (!both && !(m && this.holding))) { this.lost(); return; }
    if (both) { if (!(wide > size * 0.3 && wide < size * 3.4 && (l.y + g.y) / 2 > nose)) { this.lost(); return; } now = Math.atan2(dy, dx); }
    const t = performance.now(); if (!this.holding) { this.past = []; this.gone = 0; } const P = this.past; while (P.length && t - P[0].t > 900) P.shift();
    if (both) {
      // a hand that lets go falls alone, while the other one stays or steers: from then on that one steers by itself, round the middle the wheel had just before
      const L = (l.y - top) / size, G = (g.y - top) / size; let doubt = 0, half = 0;
      if (!this.gone) for (const [y, o, i, j, s, p] of [[L, G, 'l', 'g', 1, g], [G, L, 'g', 'l', -1, l]]) {
        const near = P.filter(q => t - q.t < 480), high = Math.min(...near.map(q => q[i])), q = near.findLast(q => q[i] < high + 0.08), e = P.find(q => t - q.t < 170); if (!q || y < o - 0.4) continue;
        const d = y - q[i]; if (d > 0.4 && Math.abs(o - q[j]) < d * 0.5 && y > q.y + 0.2) { this.gone = s; this.goneAt = t; this.fit = 0; this.level0 = q[i]; this.wide = m = q; break; }
        const w = e ? smooth(y - e[i] - Math.abs(o - e[j]) * 1.5, 0.1, 0.3) * 0.8 : 0; if (w > doubt) { doubt = w; half = one(p, e); } // perhaps it is just falling
      }
      if (this.gone) { const [y, o] = this.gone > 0 ? [L, G] : [G, L]; this.fit = Math.abs(Math.log(wide / size / 2 / Math.max(m.r, 0.2))) < 0.15 ? this.fit + dt : 0; if (this.fit > 1.2 || y < this.level0 + 0.25 || (o - m.y > 0.6 && y - m.y > 0.6) || (t - this.goneAt > 2500 && Math.abs(now) < 0.4)) { this.gone = 0; if (y > this.level0 + 0.4) this.past = []; } } // both are as far apart as on the wheel, or it is back, or both are down, or this is how the player holds the wheel now
      if (this.gone) { this.goneTill = t; now = one(this.gone > 0 ? g : l, m); } else { now += (half - now) * doubt; if (k > 0.6) this.past.push(this.wide = { t, x: ((l.x + g.x) / 2 - mid) * aspect / size, y: (L + G) / 2, r: wide / size / 2, l: L, g: G }); }
    }
    if (k < 1 && m) { const a = one(sure(l) > sure(g) ? l : g, m); now = both ? a + (now - a) * k : a; }
    if (this.holding) now += Math.round((this.raw + this.zero - now) / TURN) * TURN; now = clamp(now - this.zero, -2.4, 2.4); // hands may cross over
    const T = this.turn, said = this.holding ? this.shown(t) : 0; if (!this.holding) T.off(); this.raw = T.put(now, dt); this.rate = T.rate; this.holding = true; this.held = t; this.shot0 = this.shot; this.miss = said - this.ahead(t); this.missAt = t; // the new picture corrects the old guess softly
    this.wideNow = wide / size;
    // straight on corrects itself while driving straight, and full lock comes to where this player comfortably turns
    this.calm = Math.abs(this.raw) < 0.14 && Math.abs(this.rate) < 0.4 ? (this.calm || 0) + dt : 0; if (this.calm > 0.5) { const d = clamp(this.zero + this.raw * dt / 9, (this.start0 ?? 0) - 0.12, (this.start0 ?? 0) + 0.12) - this.zero; this.zero += d; this.raw -= d; T.v -= d; T.was -= d; }
    const a = Math.abs(this.raw); if (a > (this.peak || 0)) this.peak = a; else if (a < this.peak * 0.7) { if (this.peak > 0.36) { const want = clamp(this.peak * 0.95, 0.5, 0.95); this.full += (want - this.full) * (want > this.full ? 0.2 : 0.07); } this.peak = 0; }
  }
  ahead(t) { // where the wheel is now: the picture is already old, and moving hands have gone on, but not as far when they are slowing down
    const T = this.turn, old = clamp(t - this.shot0, 0, 130) / 1000 + Math.min(T.late, 0.04) + 0.008, r = this.rate * smooth(Math.abs(T.pace), this.gate, this.gate * 3); let go = r; // trembling is no movement
    if (T.step * r > 0 && Math.abs(T.step) < Math.abs(T.before)) { go = T.step + (T.step - T.before) * this.slow; go = go * r < 0 ? 0 : Math.sign(r) * Math.min(Math.abs(go), Math.abs(r)); } else if (T.step * r <= 0) go = 0;
    return this.raw + clamp(go * 0.2 * (1 - Math.exp(-old / 0.2)), -this.most, this.most);
  }
  shown(t) { return this.ahead(t) + this.miss * Math.exp(-(t - this.missAt) / this.blend); }
  glide(t) { // called for every drawn frame, so everything the game reads moves smoothly between the pictures
    const dt = clamp((t - (this.glided || 0)) / 1000, 0, 0.1), k = 1 - Math.exp(-dt * 14); this.glided = t;
    if (this.holding) { this.angle = this.shown(t); const a = Math.abs(this.angle), dead = clamp(0.075 - this.wideNow * 0.02, 0.035, 0.06); this.wheel = Math.sign(this.angle) * clamp((a - dead) / (this.full - dead), 0, 1); }
    else { this.angle = 0; this.wheel *= Math.exp(-dt * 12); if (Math.abs(this.wheel) < 0.005) this.wheel = 0; }
    this.lean += (this.to.lean - this.lean) * k; this.reach += (this.to.reach - this.reach) * k; this.brake += (this.to.brake - this.brake) * (1 - Math.exp(-dt * (this.to.brake ? 9 : 16)));
    for (const n of ['lean', 'reach', 'brake']) if (Math.abs(this[n]) < 0.01 && !this.to[n]) this[n] = 0;
  }
  lost() { // a hidden hand keeps the last turn for a moment; the other signals just end
    this.to.reach = this.to.brake = 0; this.pull = this.low = 0; this.swell = []; if (!this.seen) this.to.lean = 0;
    if (!this.holding || performance.now() - this.held < 700) return; this.holding = false; this.rate = 0; this.turn.off(); this.far.off(); this.trail = [];
  }

  /* ---------- the rest of the body ---------- */
  body(lm, wl, aspect, mid, top, size, dt) {
    const deg = 180 / Math.PI, hx = (lm[23].x + lm[24].x) / 2, hy = (lm[23].y + lm[24].y) / 2, hips = smooth((lm[23].visibility + lm[24].visibility) / 2, 0.4, 0.8) * smooth(1.12 - hy, 0, 0.1);
    // lean: how far the back and the shoulders tilt, and how far the upper body went to the side; steering hard tilts the shoulders a little too, which must not count
    const back = Math.atan2((hx - mid) * aspect, hy - top) * deg, line = Math.atan2(lm[12].y - lm[11].y, (lm[11].x - lm[12].x) * aspect) * deg, tilt = this.tilt.put(line + (back - line) * 0.65 * hips, dt), place = this.place.put(-(mid * 0.6 + lm[0].x * 0.4) * aspect / size, dt);
    const R = this.rest ||= { tilt, place, y: 0, el: 0, arm: 0, n: 0 }, ease = s => 1 - Math.exp(-dt / s), twist = this.holding ? this.raw * deg : 0;
    let v = tilt - R.tilt + (place - R.place) * 26; this.hard = Math.max(Math.abs(twist), (this.hard || 0) - 70 * dt); const help = Math.min(16.5, this.hard * 0.28); v = Math.sign(v) * Math.max(0, Math.abs(v) - help);
    this.tip = Math.abs(v) > ((this.leaning ? 6.5 : 10) + (1 - hips) * 8) ? (this.tip || 0) + dt : 0; this.leaning = this.leaning ? this.tip > 0 : this.tip > (Math.abs(this.rate) > 1.5 ? 0.16 : 0.12); this.to.lean = this.leaning ? Math.sign(v) * clamp((Math.abs(v) - 4) / 20, 0, 1) : 0; if (!this.leaning) R.tilt += (tilt - R.tilt) * ease(12); R.place += (place - R.place) * ease(this.leaning ? 8 : 4);
    // reach: straight arms bring the elbows in, bent ones push them out; the model's own depth helps a little
    const [l, g] = this.grip, both = this.holding && !this.wasUp && !this.gone && l.ok && g.ok && performance.now() - this.held < 1; if (!both || this.near < 0.7) { this.swell = []; this.pull = this.low = 0; if (this.near < 0.7 || this.gone) this.to.brake = this.to.reach = 0; return; } // somebody or something covers the player: nothing of this is meant
    const D = (a, b) => Math.hypot(wl[a].x - wl[b].x, wl[a].y - wl[b].y, wl[a].z - wl[b].z), el = Math.hypot((lm[13].x - lm[14].x) * aspect, lm[13].y - lm[14].y) / size, arm = wl ? (D(15, 11) + D(16, 12)) / 2 : 0, y = ((l.y + g.y) / 2 - top) / size;
    const calm = 1 - smooth(Math.abs(this.raw), 0.5, 0.8) * 0.9; // in a hard turn the arms look different: nothing to learn from
    if (R.n < 1) { if (calm < 0.5) return; const q = Math.max(ease(0.4), dt / (R.n + dt)); R.el += (el - R.el) * q; R.arm += (arm - R.arm) * q; R.y += (y - R.y) * q; R.n += dt; this.far.off(); return; } // the first second shows how this player holds the wheel
    const drop = y - R.y, f = this.far.put(clamp((R.el - el) / 0.2 * 0.8 + (arm - R.arm) / 0.1 * 0.25, -1.4, 1.4) * (1 - smooth(Math.abs(drop), 0.3, 0.6)), dt); this.to.reach = Math.abs(f) < 0.12 ? 0 : clamp(f, -1, 1);
    { const q = ease(f > 0.25 ? 20 : f < -0.45 ? 10 : 5) * calm; R.el += (el - R.el) * q; R.arm += (arm - R.arm) * q; } R.y += (y - R.y) * ease(this.low ? 10 : 4) * calm; // arms get tired and the wheel wanders: only a quick change is meant
    // a push, but not a hand or both coming back: from the normal hold or nearer to far forward within a third of a second, hands level with where they were, not in the middle of a hard turn
    const t = performance.now(), W = this.swell ||= [], far = smooth(Math.abs(this.raw), 0.6, 1); W.push({ t, f, y, r: Math.abs(this.rate) }); while (t - W[0].t > 340) W.shift(); const from = W.reduce((a, b) => b.f < a.f ? b : a);
    if (f < 0.3) this.armed = true; this.out = f > 0.55 ? (this.out || 0) + 1 : 0; if (this.armed && this.out > 1 && f > 0.55 + far * 0.3 && f - from.f > 0.55 && Math.abs(y - from.y) < 0.4 && Math.max(...W.map(q => q.r)) < 2.2 && t - this.pushAt > 900 && t - Math.max(this.goneTill || 0, this.pullTill || 0) > 1200) { this.armed = false; this.pushAt = t; this.onPush?.(); }
    // the brake: both hands held at the chest, or dropped towards the lap, and really both
    const q = this.past[0], fell = q && Math.min((l.y - top) / size - q.l, (g.y - top) / size - q.g) > 0.15;
    this.pull = f < (this.pull ? -0.45 : -0.9 - far * 0.4) && (this.pull > 0.2 || (Math.abs(this.rate) < 1.5 && t - (this.goneTill || 0) > 1200)) ? (this.pull || 0) + dt : 0; this.low = drop > (this.low ? 0.36 : 0.5) && (this.low || (fell && t - (this.goneTill || 0) > 1200)) ? (this.low || 0) + dt : 0;
    if (this.pull) this.pullTill = t; this.to.brake = Math.max(this.pull > 0.2 ? clamp((-f - 0.3) / 0.6, 0.3, 1) : 0, this.low > 0.12 ? clamp((drop - 0.2) / 0.4, 0.3, 1) : 0);
  }

  /* ---------- the little picture ---------- */
  draw(v, lm) {
    const c = this.canvas, x = this.ctx, w = c.width, h = c.height, aspect = v.videoWidth / v.videoHeight, u = h / 360, t = performance.now();
    const size = this.ref?.size || 0.2, ts = clamp(8.5 * size, 0.42, 1), half = this.side ? Math.min(1, 0.54 * aspect * h / w) : 1, S = this.show ||= { x: 0.5 + this.side * 0.24, y: 0.5, s: half }, cx = lm ? this.mid : 0.5 + this.side * 0.24, cy = lm ? (lm[11].y + lm[12].y) / 2 + 0.12 * ts : 0.5, k = lm ? 0.06 : 0.02; S.x += (cx - S.x) * k; S.y += (cy - S.y) * k; S.s += ((lm ? Math.min(ts, half) : half) - S.s) * k;
    const sh = Math.min(S.s, aspect / (w / h)), sw = sh * (w / h) / aspect, sx = clamp(S.x - sw / 2, 0, 1 - sw), sy = clamp(S.y - sh / 2, 0, 1 - sh), px = p => [w - (p.x - sx) / sw * w, (p.y - sy) / sh * h];
    x.save(); x.translate(w, 0); x.scale(-1, 1); const put = () => x.drawImage(v, sx * v.videoWidth, sy * v.videoHeight, sw * v.videoWidth, sh * v.videoHeight, 0, 0, w, h); put(); if (this.gain > 1.12) this.brighten(x, put); x.restore();
    x.fillStyle = lm ? 'rgba(10,22,46,.36)' : 'rgba(10,22,46,.55)'; x.fillRect(0, 0, w, h); if (this.side) { const e = clamp(px({ x: (this.host || this).line, y: 0 })[0], 0, w); x.fillStyle = 'rgba(10,22,46,.62)'; x.fillRect(this.side > 0 ? e : 0, 0, this.side > 0 ? w - e : e, h); } x.lineCap = x.lineJoin = 'round'; // the neighbour's side is darker
    if (lm) { this.skeleton(lm, px, u); if (this.holding && this.grip) this.steering(px, u, size); }
    this.lights(u, w, h, t);
  }
  skeleton(lm, px, u) { // arms are in front of the body: nearer parts are thicker and brighter
    const x = this.ctx, line = (a, b, wide, c) => { x.lineWidth = wide * u; x.strokeStyle = c; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); }, depth = i => i > 22 ? 0 : i === 11 || i === 12 ? 0.35 : i === 13 || i === 14 ? 0.65 : 1;
    for (const [a, b] of LINKS) if (lm[a].visibility > 0.4 && lm[b].visibility > 0.4) { const d = (depth(a) + depth(b)) / 2, p = px(lm[a]), q = px(lm[b]); line(p, q, 5 + d * 8, `rgba(8,18,40,${0.3 + d * 0.3})`); line(p, q, 2 + d * 5, `rgba(${150 + d * 105 | 0},${205 + d * 45 | 0},${235 + d * 10 | 0},${0.45 + d * 0.5})`); }
    for (const i of [11, 12, 13, 14, 23, 24]) if (lm[i].visibility > 0.4) { x.fillStyle = i < 15 ? '#fff6d8' : 'rgba(200,225,240,.7)'; x.beginPath(); x.arc(...px(lm[i]), (2.5 + depth(i) * 4) * u, 0, 7); x.fill(); }
  }
  steering(px, u, size) {
    const x = this.ctx, [l, g] = this.grip, m = this.wide, W = this.wide && !(l.ok && g.ok); let a = px(l), b = px(g); const one = W && (l.ok ? a : b), t = this.raw + this.zero;
    const old = this.at || { x: 0, y: 0, r: 0 }, mid = one ? [old.x, old.y] : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], R = one ? old.r : clamp(Math.hypot(a[0] - b[0], a[1] - b[1]) / 2, 24 * u, 130 * u); this.at = { x: mid[0], y: mid[1], r: R };
    if (one) { const o = [2 * mid[0] - one[0], 2 * mid[1] - one[1]]; l.ok ? b = o : a = o; } this.trail.push([a, b]); if (this.trail.length > 9) this.trail.shift();
    const ring = (r, wide, c, from = 0, to = 7) => { x.lineWidth = wide * u; x.strokeStyle = c; x.beginPath(); x.arc(0, 0, r, from, to); x.stroke(); }, up = -Math.PI / 2, F = this.full, on = clamp(this.raw, -F, F);
    x.save(); x.translate(...mid); // how far it is turned, with marks at full lock
    const O = R + 24 * u; ring(O, 7, 'rgba(8,18,40,.55)', up - F, up + F); if (Math.abs(on) > 0.02) ring(O, 5, Math.abs(on) >= F ? '#ff7a3c' : '#5fe0c8', Math.min(up, up + on), Math.max(up, up + on));
    for (const q of [-F, 0, F]) { const e = up + q, i = q ? 9 : 5; x.lineWidth = (q ? 4 : 3) * u; x.strokeStyle = q ? '#fff' : 'rgba(255,255,255,.7)'; x.beginPath(); x.moveTo(Math.cos(e) * (O - i * u), Math.sin(e) * (O - i * u)); x.lineTo(Math.cos(e) * (O + i * u), Math.sin(e) * (O + i * u)); x.stroke(); }
    x.save(); x.translate(3 * u, 7 * u); ring(R, 15, 'rgba(0,0,0,.3)'); x.restore(); x.rotate(t); // the wheel
    for (const e of [0, Math.PI, Math.PI / 2]) { const c = Math.cos(e) * R, s = Math.sin(e) * R; x.lineWidth = 12 * u; x.strokeStyle = '#1b2540'; x.beginPath(); x.moveTo(0, 0); x.lineTo(c, s); x.stroke(); x.lineWidth = 6 * u; x.strokeStyle = '#8fa3c4'; x.stroke(); }
    ring(R, 17, '#141c33'); ring(R, 12.5, '#e2572f'); x.rotate(-t); const s = x.createLinearGradient(0, -R, 0, R); s.addColorStop(0, 'rgba(255,240,200,.85)'); s.addColorStop(0.45, 'rgba(255,200,120,.12)'); s.addColorStop(1, 'rgba(40,0,20,.5)'); ring(R, 12.5, s); ring(R + 2.5 * u, 2.5, 'rgba(255,255,255,.65)', -2.5, -0.9); x.rotate(t);
    ring(R, 13, '#ffd34a', up - 0.09, up + 0.09); const k = 15 * u, G = x.createRadialGradient(-k * 0.3, -k * 0.4, 1, 0, 0, k); G.addColorStop(0, '#fff3c0'); G.addColorStop(1, '#f0a020'); x.fillStyle = '#141c33'; x.beginPath(); x.arc(0, 0, k + 3 * u, 0, 7); x.fill(); x.fillStyle = G; x.beginPath(); x.arc(0, 0, k, 0, 7); x.fill(); x.restore();
    this.trail.forEach((p, i, T) => { if (!i) return; x.lineWidth = (i / T.length * 9 + 1) * u; x.strokeStyle = `rgba(120,240,220,${i / T.length * 0.5})`; for (const j of [0, 1]) { x.beginPath(); x.moveTo(...T[i - 1][j]); x.lineTo(...p[j]); x.stroke(); } });
    [[a, l], [b, g]].forEach(([p, q]) => { const r = 24 * u, G = x.createRadialGradient(...p, 2, ...p, r); G.addColorStop(0, q.ok ? 'rgba(160,255,235,.95)' : 'rgba(200,200,210,.5)'); G.addColorStop(0.35, q.ok ? 'rgba(90,230,210,.55)' : 'rgba(200,200,210,.2)'); G.addColorStop(1, 'rgba(90,230,210,0)'); x.fillStyle = G; x.beginPath(); x.arc(...p, r, 0, 7); x.fill(); x.fillStyle = q.ok ? '#fff' : 'rgba(255,255,255,.5)'; x.beginPath(); x.arc(...p, 6 * u, 0, 7); x.fill(); });
  }
  lights(u, w, h, t) { // lean, push, brake, hands up
    const x = this.ctx, r = 15 * u, push = clamp(1 - (t - this.pushAt) / 600, 0, 1), tri = (dx, dy, k) => { x.beginPath(); x.moveTo(dx * k, dy * k); x.lineTo(-dx * k * 0.5 - dy * k * 0.8, -dy * k * 0.5 - dx * k * 0.8); x.lineTo(-dx * k * 0.5 + dy * k * 0.8, -dy * k * 0.5 + dx * k * 0.8); x.fill(); };
    [[Math.max(0, -this.lean), '#ffb52e', () => tri(-1, 0, r * 0.6)], [this.brake, '#ff4d4d', () => x.fillRect(-r * 0.42, -r * 0.42, r * 0.84, r * 0.84)], [push, '#46d9ff', () => { x.translate(0, -r * 0.24); tri(0, -1, r * 0.5); x.translate(0, r * 0.5); tri(0, -1, r * 0.5); }], [this.wasUp ? 1 : 0, '#7dff8a', () => { for (const s of [-1, 1]) { x.fillRect(s * r * 0.35 - r * 0.12, -r * 0.3, r * 0.24, r * 0.75); x.beginPath(); x.arc(s * r * 0.35, -r * 0.35, r * 0.22, 0, 7); x.fill(); } }], [Math.max(0, this.lean), '#ffb52e', () => tri(1, 0, r * 0.6)]].forEach(([on, c, icon], i) => {
      x.save(); x.translate(w / 2 + (i - 2) * r * 2.5, h - r * 1.35); x.fillStyle = 'rgba(8,18,40,.6)'; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); if (on > 0.02) { x.globalAlpha = 0.35 + on * 0.65; x.fillStyle = c; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); x.globalAlpha = 0.3 * on; x.beginPath(); x.arc(0, 0, r * 1.4, 0, 7); x.fill(); x.globalAlpha = 1; } x.fillStyle = on > 0.02 ? '#10182e' : 'rgba(255,255,255,.5)'; icon(); x.restore(); });
  }
}
