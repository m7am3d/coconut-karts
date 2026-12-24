// Webcam -> body pose -> an imaginary steering wheel held between the two hands: how far it is turned, whether it is held, and whether both hands go up.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const LINKS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [15, 19], [16, 20], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];

export class Tracker {
  constructor(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.seen = false; this.fits = false; this.wheel = this.raw = this.zero = 0; this.full = 0.7; this.holding = this.up = this.wasUp = false; this.onLift = null; this.fps = 0;
    this.ref = null; this.locked = this.blocked = false; this.odd = 0; // who we follow: shirt colours, place, size
    this.eye = Object.assign(document.createElement('canvas'), { width: 4, height: 6 }).getContext('2d', { willReadFrequently: true });
    this.zone = document.createElement('canvas');
  }
  follow(on) { this.locked = on; this.blocked = false; this.odd = 0; if (!on) this.ref = null; }
  async load() {
    if (this.pose) return;
    await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'pose/pose.js'; s.onload = ok; s.onerror = () => no(new Error('tracker script')); document.head.append(s); });
    const packed = {};
    await Promise.all(['pose_landmark_lite.tflite', 'pose_solution_packed_assets.data', 'pose_web.binarypb'].map(async f => {
      const b64 = (await import(`./pose/${f}.js`)).default;
      packed[f] = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))]));
    }));
    const pose = new window.Pose({ locateFile: f => packed[f] || new URL('pose/' + f, location.href).href });
    pose.setOptions({ modelComplexity: 0, smoothLandmarks: true, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    pose.onResults(r => this.read(r));
    await pose.initialize();
    this.pose = pose;
  }
  async openCamera() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, min: 15 }, facingMode: 'user' } });
    await this.start(stream);
  }
  async start(stream) {
    this.stop();
    const v = document.createElement('video'); v.muted = v.playsInline = true; v.srcObject = stream; await v.play();
    this.video = v; this.stream = stream; this.fresh = true;
    const next = () => { this.fresh = true; if (this.video === v) v.requestVideoFrameCallback(next); }; v.requestVideoFrameCallback?.(next); // the clock of a live video runs on between pictures, so ask for the pictures themselves
  }
  async tick() { // called once per drawn frame; skips when the camera has nothing new
    const v = this.video;
    if (!v || !this.pose || this.busy || v.readyState < 2 || (v.requestVideoFrameCallback ? !this.fresh : v.currentTime === this.last)) return;
    this.busy = true; this.fresh = false; this.last = v.currentTime; const t0 = this.stamp = performance.now();
    try { await this.pose.send({ image: this.blocked && t0 - this.since < 5000 ? this.around(v) : v }); } catch (e) { console.warn('pose', e); }
    this.busy = false; const t1 = performance.now();
    this.cost = t1 - t0; this.fps += (1000 / Math.max(1, t1 - (this.done || 0)) - this.fps) * 0.1; this.done = t1;
  }
  stop() { this.stream?.getTracks().forEach(t => t.stop()); this.stream = this.video = null; this.seen = this.fits = this.holding = this.up = false; this.wheel = this.raw = 0; }
  level() { this.zero = clamp(this.zero + this.raw * 0.8, -0.2, 0.2); this.wheel = this.raw = 0; } // how the hands are held now counts as straight on

  around(v) { // only the part of the picture where the player was, so whoever walked past drops out of it
    const z = this.zone, w = z.width = v.videoWidth, h = z.height = v.videoHeight, half = 2.3 * this.ref.size * h, a = Math.max(0, this.ref.mid * w - half), b = Math.min(w, this.ref.mid * w + half);
    if (!this.blank) z.getContext('2d').drawImage(v, a, 0, b - a, h, a, 0, b - a, h); this.blank = false; return z; // one empty picture makes it let go of the wrong person
  }
  same(lm, v, mid, size) { // is this still our player? compares shirt colours, then place and size
    const x0 = Math.min(lm[11].x, lm[12].x), x1 = Math.max(lm[11].x, lm[12].x), y0 = Math.min(lm[11].y, lm[12].y), W = v.videoWidth, H = v.videoHeight;
    this.eye.drawImage(v, (x0 + (x1 - x0) * 0.15) * W, (y0 + size * 0.15) * H, Math.max(2, (x1 - x0) * 0.7 * W), size * 1.1 * H, 0, 0, 4, 6);
    const d = this.eye.getImageData(0, 0, 4, 6).data, now = [];
    for (let i = 0; i < 96; i += 4) { const y = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; now.push([y * 0.5, (d[i] - y) * 1.6, (d[i + 2] - y) * 1.6]); }
    const ref = this.ref; if (!ref) { this.ref = { look: now, mid, size }; return true; }
    const near = now.filter(c => ref.look.some(o => Math.hypot(c[0] - o[0], c[1] - o[1], c[2] - o[2]) < 32)).length / 24, bigger = size / ref.size; this.near = near;
    const ok = !this.locked || !(near < 0.25 || (near < 0.5 && (bigger > 1.2 || Math.abs(mid - ref.mid) > 0.1)) || bigger > 1.6);
    if (ok) { const k = this.locked ? 0.01 : 0.15; ref.look.forEach((o, i) => o.forEach((_, j) => o[j] += (now[i][j] - o[j]) * k)); ref.size += (size - ref.size) * (this.locked ? 0.03 : 0.15); ref.mid = mid; }
    return ok;
  }
  read(r) {
    const v = this.video; if (!v) return;
    const c = this.canvas, x = this.ctx, w = c.width, h = c.height, aspect = v.videoWidth / v.videoHeight;
    const lm = r.poseLandmarks, wl = r.poseWorldLandmarks || r.ea;
    const cw = Math.min(1, (w / h) / aspect), ox = (1 - cw) / 2; // centre crop
    x.save(); x.translate(w, 0); x.scale(-1, 1); x.drawImage(v, ox * v.videoWidth, 0, cw * v.videoWidth, v.videoHeight, 0, 0, w, h); x.restore();
    this.seen = !!lm && lm[11].visibility > 0.5 && lm[12].visibility > 0.5;
    const mid = this.seen ? (lm[11].x + lm[12].x) / 2 : 0, across = this.seen ? Math.hypot((lm[11].x - lm[12].x) * aspect, lm[11].y - lm[12].y) : 0, torso = this.seen && lm[23].visibility > 0.4 ? Math.hypot((lm[11].x - lm[23].x) * aspect, lm[11].y - lm[23].y) * 0.68 : 0;
    // somebody else, or nobody: hold the pose, ignore swings, and look again where the player was
    if ((this.locked || this.seen) && !(this.seen && this.same(lm, v, mid, Math.max(across, torso, 0.04)))) {
      this.odd = Math.max(1, this.odd + 1);
      if (this.ref && !this.blocked && this.odd > 3) { this.blocked = true; this.since = this.again = performance.now(); this.blank = true; }
      if (this.blocked) { const t = performance.now(); if (this.seen && t - this.again > 400) { this.again = t; this.blank = true; } if (t - this.since > 9000) { this.ref = null; this.blocked = false; } }
      this.seen = false; this.lost(); return;
    }
    if (this.odd > 0) { this.odd = this.blocked ? -2 : 0; } // back: two sure frames before going on
    if (this.odd < 0) { this.odd++; return; }
    this.blocked = false;
    if (!this.seen) { this.fits = false; this.lost(); return; }
    const px = p => [w - (p.x - ox) / cw * w, p.y * h];
    x.lineWidth = 4; x.lineCap = 'round'; x.strokeStyle = 'rgba(255,250,235,.9)';
    for (const [a, b] of LINKS) if (lm[a].visibility > 0.4 && lm[b].visibility > 0.4) { x.beginPath(); x.moveTo(...px(lm[a])); x.lineTo(...px(lm[b])); x.stroke(); }
    x.fillStyle = '#ffc22e'; lm.forEach((p, i) => { if (p.visibility > 0.4) { x.beginPath(); x.arc(...px(p), i < 11 ? 2 : 4.5, 0, 7); x.fill(); } });

    this.mid = mid; const L = lm[11], R = lm[12], size = Math.max(across, torso, 0.04);
    this.fits = L.y > 0.06 && Math.abs(L.x - R.x) < 0.5;
    // the wheel: the line between the hands. Right is positive; the picture is not mirrored, so the left hand has the larger x
    const l = lm[15], g = lm[16], sure = l.visibility > 0.3 && g.visibility > 0.3 && l.y < 1.04 && g.y < 1.04, dx = (l.x - g.x) * aspect, dy = g.y - l.y, wide = Math.hypot(dx, dy);
    this.up = sure && Math.max(l.y, g.y) < lm[0].y - size * 0.12; if (this.up && !this.wasUp) this.onLift?.(); this.wasUp = this.up || (this.wasUp && sure && Math.min(l.y, g.y) < lm[0].y); // both hands above the nose
    const held = sure && !this.wasUp && wide > size * 0.3 && wide < size * 3.4 && (l.y + g.y) / 2 > lm[0].y;
    if (!held) { this.lost(); return; }
    let now = Math.atan2(dy, dx); if (this.holding) now += Math.round((this.raw + this.zero - now) / (2 * Math.PI)) * 2 * Math.PI; now = clamp(now - this.zero, -2.4, 2.4); // hands may cross over
    const gap = clamp((this.stamp - (this.wheelAt || 0)) / 1000, 0.015, 0.2), was = this.raw, jump = Math.abs(now - was); this.wheelAt = this.held = this.stamp;
    this.raw = this.holding ? was + (now - was) * clamp(0.4 + jump * 3, 0, 0.92) : now; this.rate = this.holding ? (this.rate || 0) * 0.4 + (this.raw - was) / gap * 0.6 : 0; this.holding = true;
    const lead = this.raw + clamp(this.rate * 0.09, -0.25, 0.25), dead = clamp(0.09 - wide / size * 0.02, 0.045, 0.08); this.wheel = Math.sign(lead) * clamp((Math.abs(lead) - dead) / (this.full - dead), 0, 1); // moving hands are already further than the picture shows
    const a = px(l), b = px(g), cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, rad = Math.hypot(a[0] - b[0], a[1] - b[1]) / 2;
    x.strokeStyle = '#ffd21f'; x.lineWidth = 9; x.beginPath(); x.arc(cx, cy, rad, 0, 7); x.stroke(); x.lineWidth = 6; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.moveTo(cx, cy); x.lineTo(cx + (b[1] - a[1]) / 2 * -1, cy + (b[0] - a[0]) / 2); x.stroke();
    x.fillStyle = '#ff5a36'; for (const p of [a, b]) { x.beginPath(); x.arc(...p, 11, 0, 7); x.fill(); }
  }
  lost() { if (!this.holding || performance.now() - this.held < 350) return; this.holding = false; this.wheel = this.rate = 0; } // a hidden hand keeps the last turn for a moment
}
