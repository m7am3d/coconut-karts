import * as THREE from 'three';
import * as W from './world.js';
import { Race, LEVELS, LAPS, LIMIT, START, MATE } from './race.js';
import { Link, num } from './net.js';
import { Tracker } from './tracker.js';
import { makePost } from './post.js';

const $ = id => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const rand = (a, b) => a + Math.random() * (b - a);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`, nth = n => ['st', 'nd', 'rd'][n - 1] || 'th';
// players: 1 to 5 taking turns here, or 0 for a race between two Macs
let level = LEVELS[store.get('kart-level')] ? store.get('kart-level') : 'easy', view = store.get('kart-view') === 'eyes' ? 'eyes' : 'behind', players = store.get('kart-players') === '0' ? 0 : clamp(+store.get('kart-players') || 1, 1, 5), driver = clamp(+store.get('kart-driver') || 0, 0, 5);

/* ---------- scene ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(66, 1, 0.1, 4000);
scene.fog = new THREE.Fog(W.FOG.color, W.FOG.near, W.FOG.far); scene.background = new THREE.Color(W.FOG.color);
const sun = new THREE.DirectionalLight(W.SUN_COLOR, W.SUN_POWER), sunDir = V(...W.SUN).normalize(), sunX = V(0, 1, 0).cross(sunDir).normalize(), sunY = sunDir.clone().cross(sunX); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 240 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target, new THREE.HemisphereLight(W.SKY_COLOR, W.GROUND_COLOR, 1.5));
const post = makePost(renderer, scene, camera);
let size = [0, 0], quality = 2, ratio = Math.min(devicePixelRatio, 1.5), slow = 0;
function fit() {
  const w = innerWidth, h = innerHeight; if (w === size[0] && h === size[1]) return;
  size = [w, h]; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); post.setSize(w, h, ratio); camera.aspect = w / h; camera.updateProjectionMatrix();
}
function pace(dt) { // drop resolution, then effects, when frames keep running long
  slow = clamp(slow + (dt > 0.021 ? dt : -dt * 2), 0, 3); if (slow < 2 || document.hidden) return; slow = 0;
  if (ratio > 1.25) ratio = 1.25; else if (quality > 0) post.setQuality(--quality); else if (ratio > 0.8) ratio = 0.8; else return;
  size = [0, 0];
}

/* ---------- sound ---------- */
let ac, out, tuneOut, noTune = store.get('kart-tune') === 'off', playing = null; const takes = {}, last = {}, loops = {}, tunes = {};
const files = Promise.all([import('./assets/sounds.js'), import('./assets/music.js')]).catch(e => { console.warn('sounds', e); return null; });
const decode = b64 => ac.decodeAudioData(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer);
function audio() {
  if (ac) return ac.resume();
  ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createDynamicsCompressor(); out.threshold.value = -12; out.ratio.value = 4; out.attack.value = 0.004; out.release.value = 0.18; out.connect(ac.destination);
  tuneOut = ac.createGain(); tuneOut.gain.value = noTune ? 0 : 1; tuneOut.connect(out);
  files.then(f => { if (!f) return; const [fx, music] = f;
    for (const n in fx.default) fx.default[n].forEach(async (b, i) => { (takes[n] ||= [])[i] = await decode(b); });
    for (const n in fx.loops) decode(fx.loops[n].data).then(buffer => { const d = fx.loops[n].d; if (n === 'rival') { loops.rivals = [0, 1].map(() => hum(buffer, d, true)); } else loops[n] = hum(buffer, d); });
    for (const n in music.default) decode(music.default[n].data).then(buffer => { tunes[n] = { buffer, d: music.default[n].loop }; if (wantTune === n) tune(n); });
  });
}
function hum(buffer, d, pan) { // an endless sound whose loudness and pitch follow the game
  const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter(), p = ac.createStereoPanner(); s.buffer = buffer; s.loop = true; s.loopStart = 0.12; s.loopEnd = 0.12 + d; f.type = 'lowpass'; f.frequency.value = 9000; g.gain.value = 0; s.connect(f).connect(g).connect(p).connect(out); s.start(0, 0.12 + Math.random() * d);
  return (vol, rate = 1, tone = 9000, side = 0) => { const t = ac.currentTime; g.gain.setTargetAtTime(vol, t, 0.06); s.playbackRate.setTargetAtTime(rate, t, 0.05); f.frequency.setTargetAtTime(tone, t, 0.08); p.pan.setTargetAtTime(clamp(side, -0.9, 0.9), t, 0.06); };
}
let wantTune = '';
function tune(name, rate = 1) { // race and menu go round and round, the winning tune plays once
  wantTune = name; if (!ac) return; if (playing) { playing.g.gain.setTargetAtTime(0, ac.currentTime, 0.12); playing.s.stop(ac.currentTime + 0.8); playing = null; } const t = tunes[name]; if (!t) return;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = t.buffer; if (t.d) { s.loop = true; s.loopStart = 0.15; s.loopEnd = 0.15 + t.d; } s.playbackRate.value = rate; g.gain.value = { race: 0.42, menu: 0.36, win: 0.6 }[name]; s.connect(g).connect(tuneOut); s.start(0, t.d ? 0.3 : 0.02); playing = { s, g, name };
}
function sound(name, vol, { rate = rand(0.95, 1.05), pan = 0 } = {}) {
  const list = takes[name]?.filter(Boolean); if (!list?.length || vol < 0.02) return;
  let i = Math.floor(Math.random() * list.length); if (i === last[name]) i = (i + 1) % list.length; last[name] = i;
  const s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner(); s.buffer = list[i]; s.playbackRate.value = rate; g.gain.value = vol; p.pan.value = clamp(pan, -0.8, 0.8); s.connect(g).connect(p).connect(out); s.start();
}
function note(f, d = 0.35, vol = 0.3, at = 0) { // a soft wooden note for the countdown, laps and places
  if (!ac) return; const t = ac.currentTime + at; for (const [m, v, k] of [[1, 1, d], [3.93, 0.3, d * 0.3], [2, 0.25, d * 0.7]]) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + k); o.connect(g).connect(out); o.start(t); o.stop(t + k + 0.05); }
}
const rival = k => { const a = race.me.p, d = Math.hypot(k.p[0] - a[0], k.p[2] - a[2]); return { d, pan: ((k.p[0] - a[0]) * right.x + (k.p[2] - a[2]) * right.z) / Math.max(d, 4) }; };
const heard = (k, name, vol, o = {}) => { if (k === race.me) return sound(name, vol, o); const r = rival(k); sound(name, vol * 0.7 * clamp(1 - r.d / 38, 0, 1) ** 1.5, { ...o, pan: r.pan }); };
let voiceT = -9; const voice = (name, vol = 0.55) => { if (T - voiceT < 3.5) return; voiceT = T; sound(name, vol, { rate: 0.94 + driver * 0.03 }); };
let rev = 0.5, gear = 0;
function engines(dt) {
  if (!loops.engine) return; const me = race.me, on = mode === 'menu' ? 0.25 : mode === 'over' ? 0.5 : 1, v = clamp(me.speed / race.L.top, 0, 1.35), G = [0, 0.4, 0.72, 1.5];
  if (v > G[gear + 1] && gear < 2) { gear++; rev -= 0.2; } if (gear && v < G[gear] - 0.06) gear--; // three gears: the note climbs, drops, and climbs again
  const inGear = (v - G[gear]) / (Math.min(1.08, G[gear + 1]) - G[gear]), air = me.air > 0.12, goal = me.hold ? (mode === 'count' ? 0.72 + 0.35 * Math.max(0, Math.sin(T * 5)) : 0.5) : air ? 1.55 : 0.62 + gear * 0.13 + clamp(inGear, 0, 1) * (gear === 2 ? 0.42 : 0.5) + (me.turbo > 0 ? 0.16 : 0); rev += (goal - rev) * ease(air ? 9 : 7, dt);
  loops.engine((0.15 + 0.12 * clamp(me.pull / 8, 0, 1)) * on, rev, 1500 + 3800 * clamp(me.pull / 10 + v * 0.4, 0, 1));
  const slip = me.touching ? Math.max(me.wheels[2].slip, me.wheels[3].slip) : 0, rub = clamp((slip - 0.09) * 2.4, 0, 0.6) * clamp(me.speed / 12, 0, 1), rough = me.rough * clamp(me.speed / 16, 0, 1); loops.skid?.((mode === 'menu' ? 0 : 1) * Math.max(rub, rough * 0.4), rub > rough * 0.4 ? 1 + slip * 0.5 : 0.72);
  const near = race.karts.filter(k => k !== me).map(k => ({ k, ...rival(k) })).sort((a, b) => a.d - b.d); loops.rivals?.forEach((h, i) => { const { k, d, pan } = near[i], toward = d > 1 ? ((k.v[0] - me.v[0]) * (k.p[0] - me.p[0]) + (k.v[2] - me.v[2]) * (k.p[2] - me.p[2])) / d : 0; h(0.2 * on * clamp(1 - d / 45, 0, 1) ** 2, (0.7 + 0.6 * clamp(k.speed / race.L.top, 0, 1.2)) * (340 / (340 + clamp(toward, -40, 40) * 2)) * (1 + (k.id - 3) * 0.03), 3600, pan); });
  loops.isle?.(mode === 'menu' ? 0.7 : 0.3); const home = Math.min(me.s, W.LENGTH - me.s); loops.crowd?.(mode === 'menu' ? 0.03 : 0.55 * clamp(1 - home / 90, 0, 1) ** 1.5 * (me.done ? 1.6 : 1));
}

/* ---------- small things: smoke, sparks, skid marks, splinters ---------- */
function puffs(n, add) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 4), siz = new Float32Array(n), all = Array.from({ length: n }, () => ({ p: V(0, -99, 0), v: V(), life: 0, max: 1, size: 1, grow: 0, c: [1, 1, 1], a: 1, g: 0 })); let i = 0;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('tint', new THREE.BufferAttribute(col, 4)); g.setAttribute('size', new THREE.BufferAttribute(siz, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { tall: { value: 900 } },
    vertexShader: 'attribute vec4 tint;attribute float size;uniform float tall;varying vec4 c;void main(){c=tint;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=min(size*tall*projectionMatrix[1][1]*.5/max(.2,-p.z),tall*.5);}',
    fragmentShader: `varying vec4 c;void main(){vec2 q=gl_PointCoord-.5;float d=length(q)*2.;float a=${add ? 'pow(max(0.,1.-d),1.6)' : 'smoothstep(1.,.25,d)'}*c.a;if(a<.004)discard;gl_FragColor=vec4(c.rgb,a);}` })); m.frustumCulled = false; scene.add(m);
  return { put(p, v, o) { const s = all[i++ % n]; s.p.copy(p); s.v.copy(v); Object.assign(s, { grow: 0, g: 0, a: 1 }, o); s.life = s.max = o.life; },
    step(dt) { m.material.uniforms.tall.value = size[1] * ratio; all.forEach((s, j) => { const k = s.life > 0 ? s.life / s.max : 0; s.life -= dt; if (k) { s.v.y -= s.g * dt; s.v.multiplyScalar(Math.exp(-dt * 1.2)); s.p.addScaledVector(s.v, dt); } s.p.toArray(pos, j * 3); col.set([s.c[0], s.c[1], s.c[2], k ? s.a * Math.min(1, k * 1.6) : 0], j * 4); siz[j] = k ? s.size + s.grow * (s.max - s.life) : 0; }); for (const a in g.attributes) g.attributes[a].needsUpdate = true; } };
}
const smoke = puffs(260, false), sparks = puffs(260, true), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), ONE = V(1, 1, 1), NONE = new THREE.Matrix4().makeScale(0, 0, 0), UP = V(0, 1, 0);
const shower = (p, n, c, force, o = {}) => { for (let i = 0; i < n; i++) sparks.put(p, V(rand(-1, 1), rand(0.1, 1.2), rand(-1, 1)).multiplyScalar(force), { c, life: rand(0.25, 0.7), size: rand(0.1, 0.3), g: 9, ...o }); };
const cloud = (p, n, c, force, o = {}) => { for (let i = 0; i < n; i++) smoke.put(p, V(rand(-1, 1), rand(0.1, 0.9), rand(-1, 1)).multiplyScalar(force), { c, life: rand(0.4, 0.9), size: 0.5, grow: 1.8, a: 0.4, ...o }); };
const MARKS = 700, marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.62).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3a2417, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), MARKS); marks.frustumCulled = false; for (let i = 0; i < MARKS; i++) marks.setMatrixAt(i, NONE); scene.add(marks); let markI = 0;
const SAND = [0.78, 0.55, 0.32], GRASS = [0.45, 0.5, 0.22];
function dust(dt) {
  for (const k of race.karts) {
    if (Math.abs(k.p[0] - camera.position.x) + Math.abs(k.p[2] - camera.position.z) > 90) continue; const fast = k.speed;
    [2, 3].forEach(i => { const w = k.wheels[i]; if (!w.touch || !w.point) return; const sl = w.slip, p = V(...w.point).addScaledVector(V(...k.v), 0.01);
      if (sl > 0.2 || w.rough || (k.turbo > 0 && Math.random() < 0.3)) if (Math.random() < dt * (w.rough ? 26 : 44) * clamp(fast / 15, 0, 1)) smoke.put(p, V(...k.v).multiplyScalar(0.2).add(V(rand(-1, 1), rand(0.6, 1.8), rand(-1, 1))), { c: w.rough ? GRASS : SAND, life: rand(0.4, 0.8), size: 0.35, grow: 2.2, a: 0.34 });
      if (k.slide && k.charge > 0.33 && Math.random() < dt * 60) sparks.put(p, V(...k.v).multiplyScalar(0.55).add(V(rand(-2, 2), rand(1, 3.5), rand(-2, 2))), { c: k.charge > 0.8 ? [6, 1.3, 0.2] : [5, 3, 0.4], life: rand(0.15, 0.4), size: rand(0.12, 0.28), g: 12 });
      if (sl > 0.2 && !w.rough) { w.gone = (w.gone || 0) + fast * dt; if (w.gone > 0.45) { w.gone = 0; const n = V(...w.g.n); Q.setFromUnitVectors(UP, n).multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(k.Z[0], k.Z[2]))); marks.setMatrixAt(markI++ % MARKS, M.compose(V(...w.point).setY(w.g.h + 0.02), Q, ONE)); marks.instanceMatrix.needsUpdate = true; } } });
  }
}
let mesh = {}; const boards = Array.from({ length: 48 }, () => ({ p: V(), v: V(), r: new THREE.Euler(), w: V(), life: 0 })); let boardI = 0;
function props(dt) {
  const put = (m, i, p, q = Q.identity(), s = ONE) => m.setMatrixAt(i, M.compose(p, q, s)), cam = camera.position, far = p => (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2 > 220 ** 2;
  race.crates.forEach((c, i) => { const p = c.at ||= V(...Object.values(W.place(c.s, c.x, 1.05))), k = c.back ? clamp(1 - c.back / 0.4, 0, 1) : 1; if (k <= 0 || far(p)) return mesh.crate.setMatrixAt(i, NONE); put(mesh.crate, i, p.clone().setY(p.y + Math.sin(T * 2 + i) * 0.09), Q.setFromEuler(new THREE.Euler(0.12, T * 0.9 + i, 0.1)), V(k, k, k)); });
  race.fruit.forEach((c, i) => { const p = c.at ||= V(...Object.values(W.place(c.s, c.x, 0.75))), k = c.back ? clamp(1 - c.back / 0.4, 0, 1) : 1; if (k <= 0 || far(p)) return mesh.mango.setMatrixAt(i, NONE); put(mesh.mango, i, p.clone().setY(p.y + Math.sin(T * 2.6 + i * 0.7) * 0.07), Q.setFromAxisAngle(UP, T * 2 + i * 0.5), V(k, k, k)); });
  let c = 0, b = 0; for (const t of race.things) { const m = t.kind === 'barrel' ? mesh.barrel : mesh.coconut, i = t.kind === 'barrel' ? b++ : c++; t.gone && t.p[1] < -3 ? m.setMatrixAt(i, NONE) : put(m, i, V(...t.p), Q.set(...t.q)); }
  for (let i = 0; i < 8; i++) { const q = race.shots[i]; if (!q) { mesh.shell.setMatrixAt(i, NONE); continue; } const p = V(...Object.values(W.place(q.s, q.x, 0.45))), d = W.track(q.s); put(mesh.shell, i, p, Q.setFromEuler(new THREE.Euler(0, Math.atan2(-d.tx, -d.tz), T * 14, 'YXZ'))); if (Math.random() < 0.5) smoke.put(p, V(0, 0.6, 0), { c: [0.95, 0.75, 0.2], life: 0.4, size: 0.3, grow: 1, a: 0.4 }); }
  race.karts.forEach((k, i) => { const on = k.shield > 0 && !(eyes() && k === race.me), s = clamp((9 - k.shield) * 4, 0.1, 1) * (1 + Math.sin(T * 7) * 0.02); on && (k.shield > 1.5 || T * 6 % 1 > 0.4) ? put(mesh.bubble, i, V(k.p[0], k.p[1] + 0.35, k.p[2]), Q.setFromAxisAngle(UP, T * 0.5), V(s, s, s)) : mesh.bubble.setMatrixAt(i, NONE); });
  boards.forEach((o, i) => { if ((o.life -= dt) <= 0) return mesh.planks.setMatrixAt(i, NONE); o.v.y -= 15 * dt; o.p.addScaledVector(o.v, dt); if (o.p.y < o.floor) { o.p.y = o.floor; o.v.y *= -0.4; o.v.x *= 0.7; o.v.z *= 0.7; o.w.multiplyScalar(0.6); } o.r.x += o.w.x * dt; o.r.y += o.w.y * dt; o.r.z += o.w.z * dt; const s = Math.min(1, o.life * 2); put(mesh.planks, i, o.p, Q.setFromEuler(o.r), V(s, s, s)); });
  for (const n in mesh) mesh[n].instanceMatrix.needsUpdate = true;
}
const tag = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 112; const m = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, depthWrite: false, fog: false, toneMapped: false }), o = new THREE.Sprite(m); m.map.colorSpace = THREE.SRGBColorSpace; o.visible = false; o.renderOrder = 9; scene.add(o); return { o, write(t) { if (t === this.t) return; this.t = t; const x = c.getContext('2d'); x.clearRect(0, 0, 256, 112); x.fillStyle = '#ffd21f'; x.beginPath(); x.roundRect(8, 4, 240, 72, 24); x.fill(); x.beginPath(); x.moveTo(104, 74); x.lineTo(152, 74); x.lineTo(128, 106); x.fill(); x.fillStyle = '#08303a'; x.font = '700 44px Figtree, sans-serif'; x.textAlign = 'center'; x.fillText(t, 128, 56); m.map.needsUpdate = true; } }; })();
function label() { const k = race.mate; tag.o.visible = !!k && mode !== 'menu'; if (!tag.o.visible) return; tag.write(other()); const d = Math.hypot(k.p[0] - camera.position.x, k.p[2] - camera.position.z), s = clamp(d * 0.13, 1.3, 9); tag.o.scale.set(s, s * 112 / 256, 1); tag.o.position.set(k.p[0], k.p[1] + 1.75 + s * 0.2, k.p[2]); }
function smash(c, k) { const p = c.at || V(...Object.values(W.place(c.s, c.x, 1.05))); for (let i = 0; i < 9; i++) { const o = boards[boardI++ % 48]; o.p.copy(p).add(V(rand(-0.5, 0.5), rand(-0.5, 0.5), rand(-0.5, 0.5))); o.v.set(k.v[0] * 0.6 + rand(-5, 5), rand(2, 7), k.v[2] * 0.6 + rand(-5, 5)); o.w.set(rand(-12, 12), rand(-12, 12), rand(-12, 12)); o.r.set(rand(0, 6), rand(0, 6), rand(0, 6)); o.floor = p.y - 1; o.life = rand(0.9, 1.6); } cloud(p, 6, [0.85, 0.62, 0.35], 2.5); shower(p, 10, [4, 2.6, 0.5], 4); }

/* ---------- the race ---------- */
const tracker = new Tracker($('cam')), keys = {}, right = V(1, 0, 0);
let racers, island, race, seats = [], T = 0, mode = 'menu', input = 'keys', pointer = 0, hand = 0, use = false, comp = null, pause = 0, heldFor = 0, countT = 0, endT = 0, lastBeep = 0, lastTurn = '', shake = 0;
const eyes = () => view === 'eyes' && (mode === 'ready' || mode === 'count' || mode === 'play');
const mine = () => (driver + (comp ? comp.turn : 0)) % 6;
let sayT = 0; function say(a, b, secs = 1.2) { $('callA').textContent = a; $('callB').textContent = b || ''; $('call').classList.add('on'); sayT = T + secs; }
function line() { // a fresh grid
  const own = {}; if (link.mate) { const [h, g] = link.host ? [driver, duo.theirs] : [duo.theirs, driver]; own[START] = h; own[MATE] = g === h ? (g + 1) % 6 : g; race = new Race(duo.level, { host: link.host }); } else { own[START] = mine(); race = new Race(level); }
  const rest = [0, 1, 2, 3, 4, 5].filter(i => !Object.values(own).includes(i)); seats = race.karts.map((k, i) => racers[own[i] ?? rest.shift()]); for (const k of race.karts) k.show = { bump: 0, cheer: 0, gy: 0 }; race.step(1 / 60, 0); cut = true; gear = 0; shownPlace = 0; hand = 0; use = false;
}
function wanted(dt) {
  if (window.kart.bot) return window.kart.bot(race);
  if (input === 'camera') return tracker.seen ? tracker.wheel : 0;
  const k = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0); if (k) pointer = 0; hand += (k - hand) * ease(k ? 6 : 12, dt); return k || Math.abs(hand) > 0.05 ? hand : pointer;
}
const NAMES = { turbo: 'Turbo', pineapple: 'Rolling pineapple', bubble: 'Bubble shield', coconuts: 'Three coconuts' };
function hear(e) {
  const { type, k, v = 0 } = e, me = k === race.me, p = V(...k.p);
  if (type === 'wall') { heard(k, 'wall', 0.25 + v * 0.7, { rate: rand(0.9, 1.05), pan: e.more * 0.5 }); k.show.bump = Math.max(k.show.bump, v); const at = p.clone().add(V(...k.X).multiplyScalar(e.more * 0.9)); shower(at, 6 + v * 14, [4, 2, 0.5], 3 + v * 3); cloud(at, 3, SAND, 2); if (me) { shake = Math.max(shake, v); if (v > 0.6) voice('whoa'); } }
  if (type === 'kart') { if (me || e.more !== race.me) heard(k, 'kart', 0.2 + v * 0.8, { rate: rand(0.88, 1.12) }); k.show.bump = Math.max(k.show.bump, v * 0.7); if (me) { shake = Math.max(shake, v * 0.6); shower(p.clone().lerp(V(...e.more.p), 0.5), 8, [5, 3.4, 1], 3); } }
  if (type === 'thing') { heard(k, e.more.kind === 'barrel' ? 'wall' : 'bonk', 0.4 + v * 0.6, { rate: e.more.kind === 'barrel' ? rand(1.2, 1.4) : rand(0.8, 1.15) }); if (me) shake = Math.max(shake, v * 0.5); }
  if (type === 'land') { heard(k, 'land', 0.3 + v * 0.7); cloud(p.clone().setY(p.y - 0.4), 4 + v * 8, SAND, 3); if (me) shake = Math.max(shake, v * 0.7); }
  if (type === 'jump' && me) { sound('turbo', 0.35, { rate: 1.25 }); say(e.air > 0.8 ? 'Super jump' : 'Nice jump', ''); voice('yay'); k.show.cheer = 1; }
  if (type === 'pad') { heard(k, 'turbo', 0.6); if (me) { shower(p, 16, [0.4, 4, 5], 4); voice('yay', 0.4); } }
  if (type === 'slideTurbo') { heard(k, 'turbo', 0.35 + v * 0.3, { rate: 1.15 }); if (me && v > 0.75) say('Slide turbo', '', 0.8); }
  if (type === 'crate') { heard(k, 'crate', 0.75); smash(e.c, k); }
  if (type === 'fruit') { if (me) { note(620 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][k.fruit] / 12) / 1.2, 0.22, 0.1); sound('fruit', 0.4, { rate: 1 + k.fruit * 0.03 }); } if (e.c.at) shower(e.c.at, 5, [4, 2.2, 0.2], 2.5); }
  if (type === 'item' && me) { note(784, 0.25, 0.2); note(1175, 0.4, 0.2, 0.09); }
  if (type === 'use') { if (e.item === 'turbo') { heard(k, 'turbo', 0.75, { rate: 0.95 }); if (me) voice('yay'); } if (e.item === 'bubble') heard(k, 'bubble', 0.7); if (e.item === 'pineapple' || e.item === 'coconuts') heard(k, 'throw', 0.8, { rate: e.item === 'coconuts' ? 1.25 : 1 }); }
  if (type === 'pop') { heard(k, 'bubble', 0.6, { rate: 1.7 }); shower(p, 22, [1.5, 3.5, 5], 5); }
  if (type === 'whirl') { heard(k, 'whirl', 0.75); k.show.bump = 1; cloud(p, 8, SAND, 4); if (me) { shake = 1; voice('whoa', 0.65); } }
  if (type === 'boom') { heard(k, 'crate', 0.6, { rate: 1.2 }); shower(p, 26, [5, 3, 0.3], 6); }
  if (type === 'hurt' && e.by === race.me && !me) { say(`You got ${k === race.mate ? other() : seats[race.karts.indexOf(k)].name}`, '', 1); race.me.show.cheer = 1; }
  if (type === 'hurt' && me && e.by && e.by === race.mate) say(`${other()} got you`, '', 1);
  if (type === 'lap' && me) { say('Final lap', '', 1.6); [784, 988, 1175, 1568].forEach((f, i) => note(f, 0.4, 0.28, i * 0.11)); tune('race', 1.07); }
  if (type === 'finish' && me) finish();
  if (type === 'finish' && k === race.mate) { if (mode === 'play') say(`${other()} has finished`, '', 2); if (mode === 'over' && !endT) results(); }
}

/* ---------- turns ---------- */
const player = () => comp ? `Player ${comp.turn + 1}` : 'You', other = () => link.host || race.seat === START ? 'Player 2' : 'Player 1', self = () => race.seat === START ? 'Player 1' : 'Player 2';
const bodyClass = c => { document.body.className = input === 'camera' && c ? c + ' cam' : c; };
function start(by) { input = by; if (!players) { comp = null; if (!link.on) { duo = { round: 1 }; link.open({ d: driver, lv: Object.keys(LEVELS).indexOf(level) }, code); } else if (duo.ran) { duo.round++; } duo.ready = duo.ran = false; duo.goAt = 0; tracker.full = LEVELS[link.mate ? duo.level : level].full; return ready(0); } tracker.full = LEVELS[level].full; comp = players > 1 ? { turn: 0, results: [] } : null; ready(0); }
function ready(wait) { line(); mode = 'ready'; tracker.follow(false); heldFor = 0; pause = T + wait; pointer = 0; bodyClass('ready'); $('menu').hidden = $('end').hidden = true; $('coach').hidden = false; $('call').classList.remove('on'); if (wantTune !== 'menu') tune('menu'); }
/* two Macs: both say they are ready, the host names the moment to start on its clock, and from then on each sends its own karts */
const OPEN = !window.claude, link = new Link(), ABC = 'BCDFGHJKLMNPRSTVWXZ'; let code = store.get('kart-code') || Array.from({ length: 4 }, () => ABC[Math.random() * ABC.length | 0]).join(''); let duo = null;
link.onMeet = pr => { const names = Object.keys(LEVELS); duo = { round: 1, ready: false, ran: false, goAt: 0, theirs: Math.round(num(pr.d, 0, 5)), theirReady: 0, level: names[Math.min(names.indexOf(level), Math.round(num(pr.lv, 0, 2)))] }; if (mode !== 'ready') return; line(); heldFor = 0; tracker.full = LEVELS[duo.level].full; note(784, 0.3, 0.25); note(1175, 0.5, 0.25, 0.12); voice('yay', 0.5); };
link.onData = pr => { duo.theirReady = num(pr.ready); if (!link.host && Array.isArray(pr.go) && pr.go[0] === duo.round && duo.ready && mode === 'ready') { const at = link.mine(num(pr.go[1])); if (at > performance.now() - 500) { duo.goAt = at; count(); } } if (race.mate && mode !== 'ready' && Array.isArray(pr.k) && pr.k[0] === duo.round) { race.take(pr.k[1], link.mine(num(pr.c))); race.takeActs(pr.a); } };
link.onLeft = () => { const was = race.mate; if (was) race.adopt(); if (duo) { duo.ready = duo.ran = false; duo.round = 1; } if (mode === 'ready') { line(); heldFor = 0; } else if (was && mode !== 'menu') { say('The other Mac has left', mode === 'over' ? '' : 'Finish the race against the rivals', 3); if (mode === 'over' && !endT) results(); } };
function share() {
  if (!link.on) return; const racing = race.mate && mode !== 'ready' && mode !== 'menu';
  link.tick(racing ? 40 : 200, () => ({ ready: duo.ready ? duo.round : 0, go: link.host && duo.goAt ? [duo.round, Math.round(duo.goAt)] : null, k: racing ? [duo.round, race.pack()] : null, a: racing ? race.acts : null }));
  if (link.host && link.mate && mode === 'ready' && duo.ready && duo.theirReady === duo.round) { duo.goAt = performance.now() + 4000; count(); }
}
function count() { tracker.follow(true); mode = 'count'; countT = 3.6; lastBeep = 4; if (duo) duo.ran = true; bodyClass('playing'); $('coach').hidden = true; hud(); if (playing) { playing.g.gain.setTargetAtTime(0, ac.currentTime, 0.25); wantTune = ''; } }
function finish() {
  const me = race.me; mode = 'over'; endT = T + 3; me.show.cheer = 1; bodyClass(''); say(race.mate ? 'Finish' : me.place === 1 ? 'You win' : `${me.place}${nth(me.place)} place`, clock(me.done || race.t), 3); tune('win'); if (me.place <= 3) voice('yay', 0.7); const p = V(...me.p); for (let i = 0; i < 90; i++) sparks.put(p.clone().add(V(rand(-6, 6), rand(2, 7), rand(-6, 6))), V(rand(-1, 1), rand(-1, 2), rand(-1, 1)), { c: [[5, 1, 0.6], [0.6, 4, 5], [5, 4, 0.5], [1, 5, 1]][i % 4], life: rand(1, 2.4), size: rand(0.12, 0.3), g: 2 });
}
function results() {
  if (race.mate || duo) return duoResults(); endT = 0; const me = race.me, r = { who: comp ? comp.turn + 1 : 0, name: seats[race.seat].name, place: me.place, time: me.done || Infinity, far: race.far(me) };
  if (comp && comp.results.push(r) < players) { comp.turn++; lastTurn = `Player ${r.who} came ${r.place}${nth(r.place)}`; ready(7); return; }
  tracker.follow(false); $('call').classList.remove('on'); $('end').hidden = false; $('rank').hidden = !comp; $('endScore').hidden = !!comp; const t = x => x.time < 999 ? clock(x.time) : 'Out of time';
  if (comp) { const list = [...comp.results].sort((a, b) => a.time - b.time || b.far - a.far || 0); $('endTitle').textContent = `Player ${list[0].who} wins`; $('rank').replaceChildren(...list.map((r, i) => { const li = document.createElement('li'); for (const s of [i + 1, `Player ${r.who}`, `${t(r)}, ${r.place}${nth(r.place)} in the race`]) li.append(Object.assign(document.createElement('span'), { textContent: s })); return li; })); $('endNote').textContent = 'The fastest time wins.'; }
  else { const key = 'kart-best-' + level, best = +store.get(key) || Infinity, record = r.time < best; if (record) store.set(key, r.time.toFixed(2)); $('endTitle').textContent = r.place === 1 ? 'You win the race' : r.place <= 3 ? 'On the podium' : 'Good race'; $('endScore').textContent = r.place + nth(r.place); $('endNote').textContent = `Your time: ${t(r)}.` + (record ? ' That is your best yet.' : best < 999 ? ` Your best is ${clock(best)}.` : ''); }
}
function duoResults() { // shown again when the other player finishes
  endT = 0; tracker.follow(false); $('call').classList.remove('on'); const { me, mate } = race, both = [[me, self()]]; if (mate) both.push([mate, other()]); both.sort((a, b) => a[0].place - b[0].place); const waiting = mate && !mate.done && race.t < LIMIT;
  $('end').hidden = false; $('rank').hidden = false; $('endScore').hidden = true; $('endTitle').textContent = !mate ? 'You finished' : both[0][0] === me ? 'You win' : `${other()} wins`;
  $('rank').replaceChildren(...both.map(([k, who], i) => { const li = document.createElement('li'); for (const s of [i + 1, k === me ? `${who} (you)` : who, k.done ? `${clock(k.done)}, ${k.place}${nth(k.place)} in the race` : k === mate && waiting ? 'Still racing' : 'Out of time']) li.append(Object.assign(document.createElement('span'), { textContent: s })); return li; }));
  $('endNote').textContent = mate ? 'For another race, both press Race again.' : 'The other Mac has left. Race again waits for it to come back.';
}
function toMenu() { tracker.stop(); link.close(); duo = null; comp = null; mode = 'menu'; line(); bodyClass(''); $('end').hidden = $('coach').hidden = true; $('menu').hidden = false; $('note').textContent = ''; $('call').classList.remove('on'); if (wantTune !== 'menu') tune('menu'); }
function coach(dt) {
  const wait = Math.ceil(pause - T), who = comp ? `${player()}, ` : '';
  const s = duo && !link.mate ? (link.fail ? ['The Macs cannot connect here', OPEN ? 'Check the internet on both Macs, then press Leave and try again.' : 'Open the game from its claude.ai link, signed in, on both Macs.'] : ['Waiting for the other Mac', link.id ? OPEN ? `There, choose 2 Macs, type the code ${code} and press Play.` : 'Open this page there too, choose 2 Macs and press Play.' : 'Connecting…']) : duo?.ready ? [`You are ${self()}`, `Ready. Waiting for ${other()}.`] : duo && input === 'keys' ? [`You are ${self()}`, `Racing on ${duo.level}. Click or press Space when you are ready.`] : wait > 0 && comp?.turn ? [lastTurn, `${player()} is next. Swap places: ${wait}`] : input === 'keys' ? [comp ? `${player()}, your turn` : 'Ready to race', 'Click or press Space to start. Steer with the mouse or arrow keys.'] : !tracker.seen ? ['Come into view', 'Stand or sit so your head, shoulders and hands are in the picture.'] : !tracker.fits ? ['A little further back', 'Your hands need room in the picture.'] : [who ? `${who}take the wheel` : 'Take the wheel', 'Hold both hands up in front of you, as if on a steering wheel.'];
  $('coachA').textContent = s[0]; $('coachB').textContent = s[1]; if (wait > 0 || input !== 'camera' || duo && (!link.mate || duo.ready)) return;
  heldFor = tracker.seen && tracker.holding && Math.abs(tracker.raw) < 0.5 ? heldFor + dt : Math.max(0, heldFor - dt * 2); if (heldFor > 0.9) { tracker.level(); if (duo) { duo.ready = true; note(784, 0.3, 0.25); } else count(); }
}
let shownPlace = 0, shownItem = '';
const icon = $('icon').getContext('2d');
function draw(it) {
  const c = icon, dot = (x, y, r, f) => { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }; c.clearRect(0, 0, 128, 128);
  if (it === 'turbo') for (const [o, f] of [[0, '#ff5a36'], [26, '#ffd21f'], [52, '#fff6c9']]) { c.fillStyle = f; c.beginPath(); c.moveTo(18 + o, 24); c.lineTo(52 + o, 64); c.lineTo(18 + o, 104); c.lineTo(36 + o, 104); c.lineTo(70 + o, 64); c.lineTo(36 + o, 24); c.fill(); }
  if (it === 'bubble') { dot(64, 64, 46, '#8fe9ff'); dot(64, 64, 38, '#2f93ad'); dot(48, 46, 10, '#fff'); }
  if (it === 'coconuts') { dot(42, 80, 25, '#8a5a34'); dot(86, 80, 25, '#7a4c2a'); dot(64, 44, 25, '#9b6a40'); for (const [x, y] of [[58, 38], [70, 38], [64, 48]]) dot(x, y, 4, '#3a2213'); }
  if (it === 'pineapple') { c.fillStyle = '#3fb25a'; for (const a of [-0.5, 0, 0.5]) { c.save(); c.translate(64, 50); c.rotate(a); c.beginPath(); c.ellipse(0, -26, 8, 24, 0, 0, 7); c.fill(); c.restore(); } c.fillStyle = '#ffc12e'; c.beginPath(); c.ellipse(64, 80, 30, 38, 0, 0, 7); c.fill(); c.strokeStyle = '#d98613'; c.lineWidth = 4; for (const o of [-24, 0, 24]) { c.beginPath(); c.moveTo(42 + o / 2, 58); c.lineTo(88 + o / 2, 104); c.moveTo(86 + o / 2, 58); c.lineTo(40 + o / 2, 104); c.stroke(); } }
}
function hud() {
  const me = race.me; if (me.place !== shownPlace) { if (shownPlace && mode === 'play' && race.t > 2) note(me.place < shownPlace ? 1047 : 523, 0.25, 0.16); shownPlace = me.place; $('place').innerHTML = `${me.place}<sup>${nth(me.place)}</sup>`; $('place').classList.remove('up'); void $('place').offsetWidth; $('place').classList.add('up'); }
  $('name').textContent = comp || race.mate ? `${comp ? player() : self()}, ${seats[race.seat].name}` : seats[race.seat].name; const l = clamp(me.lap + 1, 1, LAPS), left = LIMIT - race.t; $('lap').textContent = left < 20 ? `${Math.max(0, Math.ceil(left))} seconds left` : `Lap ${l} of ${LAPS} · ${clock(race.t)}`; $('lap').className = l === LAPS || left < 20 ? 'last' : '';
  $('speed').innerHTML = `${Math.round(Math.max(0, me.speed) * 3.6)} <small>km/h</small>`; $('fruit').textContent = me.fruit ? `${me.fruit} ${me.fruit === 1 ? 'mango' : 'mangoes'}` : '';
  const it = me.roll ? Object.keys(NAMES)[Math.floor(T * 12) % 4] : me.item || ''; $('item').classList.toggle('on', !!it); if (it && it !== shownItem) { draw(it); $('itemName').textContent = me.roll ? 'What is it?' : NAMES[it]; $('itemHow').textContent = me.roll ? '' : input === 'camera' ? 'Lift both hands' : 'Press Space'; } if (it && !me.roll && $('itemHow').textContent === '') { $('itemName').textContent = NAMES[it]; $('itemHow').textContent = input === 'camera' ? 'Lift both hands' : 'Press Space'; } shownItem = it;
}
function engine() {
  $('found').textContent = tracker.blocked ? 'Someone is in the way' : !tracker.seen ? 'Looking for you' : tracker.wasUp ? 'Hands up' : !tracker.holding ? 'Hands on the wheel' : tracker.wheel > 0.08 ? 'Turning right' : tracker.wheel < -0.08 ? 'Turning left' : 'Straight on'; $('rate').textContent = `${Math.round(tracker.fps)} per second`;
  $('turn').firstChild.style.transform = `translateX(${tracker.wheel * $('turn').clientWidth * 0.46}px)`;
}

/* ---------- controls ---------- */
const pick = (kind, v) => document.querySelectorAll(`[data-${kind}]`).forEach(b => b.setAttribute('aria-pressed', b.dataset[kind] === String(v)));
function setLevel(v) { level = v; store.set('kart-level', v); pick('level', v); if (mode === 'menu') line(); }
function setCode(c) { code = c.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); $('code').value = code; if (code.length === 4) store.set('kart-code', code); }
function setPlayers(n) { players = n; $('codeRow').hidden = n || !OPEN; store.set('kart-players', n); pick('players', n); $('rules').textContent = !n ? (OPEN ? 'On both Macs, open this page, choose 2 Macs, type the same code and press Play.' : 'Open this page on both Macs, choose 2 Macs on each and press Play.') + ' The easier speed counts. The Macs share only what the karts do.' : n > 1 ? `Each player races ${LAPS} laps, one after the other. The fastest time wins.` : `${LAPS} laps against five rivals.`; }
function setView(v) { view = v; store.set('kart-view', v); pick('view', v); $('swap').textContent = v === 'eyes' ? 'View from behind' : 'First person'; cut = true; }
function setDriver(i) { driver = (i + 6) % 6; store.set('kart-driver', driver); $('driver').textContent = racers[driver].name; if (mode === 'menu') { line(); race.me.show.cheer = 1; if (ac) { voiceT = -9; voice('yay', 0.4); } } }
for (const [kind, set] of [['level', setLevel], ['view', setView], ['players', n => setPlayers(+n)]]) document.querySelectorAll(`[data-${kind}]`).forEach(b => b.onclick = () => { audio(); set(b.dataset[kind]); });
$('prev').onclick = () => { audio(); setDriver(driver - 1); }; $('next').onclick = () => { audio(); setDriver(driver + 1); };
const swapView = () => setView(view === 'eyes' ? 'behind' : 'eyes');
function setTune(off) { noTune = off; store.set('kart-tune', off ? 'off' : 'on'); $('tune').textContent = off ? 'Music on' : 'Music off'; tuneOut?.gain.setTargetAtTime(off ? 0 : 1, ac.currentTime, 0.1); }
const fullScreen = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(e => { console.warn('Full screen refused: ' + e.message); $('full').textContent = 'Not allowed, click again'; setTimeout(() => { if (!document.fullscreenElement) $('full').textContent = 'Full screen'; }, 2500); }); };
$('full').hidden = !document.fullscreenEnabled; $('full').onclick = e => { fullScreen(); e.currentTarget.blur(); };
addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });
$('swap').onclick = e => { swapView(); e.currentTarget.blur(); }; $('tune').onclick = e => { setTune(!noTune); e.currentTarget.blur(); };
async function playCamera() {
  if (!codeOk()) return; audio(); const b = $('camBtn'), msg = $('note'); b.disabled = true;
  try { msg.textContent = 'Allow the camera when your browser asks.'; await tracker.openCamera(); msg.textContent = 'Loading body tracking…'; await tracker.load(); start('camera'); }
  catch (e) { console.warn(e); tracker.stop(); msg.textContent = e.name === 'NotAllowedError' ? 'The camera is blocked here. Allow it for this page and try again, or play with the mouse.' : e.name === 'NotFoundError' ? 'No camera found. You can play with the mouse or arrow keys.' : 'Body tracking could not start. You can play with the mouse or arrow keys.'; }
  b.disabled = false;
}
$('camBtn').onclick = playCamera; $('keyBtn').onclick = () => { if (!codeOk()) return; audio(); tracker.stop(); start('keys'); $('keyBtn').blur(); }; $('again').onclick = () => start(input); $('back').onclick = $('quit').onclick = toMenu;
const act = () => { if (mode === 'ready' && input === 'keys' && T > pause) { if (!duo) count(); else if (link.mate) duo.ready = true; } else if (mode === 'play') use = true; }; tracker.onLift = () => { if (mode === 'play') use = true; };
$('code').oninput = e => setCode(e.target.value); $('code').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
const codeOk = () => { if (players || !OPEN || code.length === 4) return true; $('note').textContent = 'Type the 4 letters of the code, the same on both Macs.'; $('code').focus(); return false; };
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.target === $('code')) return; if (e.code === 'KeyF' && !e.repeat) fullScreen(); if (e.code === 'KeyM' && !e.repeat) setTune(!noTune);
  if (mode === 'menu' || mode === 'over') return;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) act(); }
  if (/^Arrow(Left|Right)$|^Key[AD]$/.test(e.code)) { keys[e.code] = true; e.preventDefault(); }
  if (e.code === 'KeyV' && !e.repeat) swapView(); if (e.code === 'Escape') toMenu();
});
addEventListener('keyup', e => { keys[e.code] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
$('view').addEventListener('pointerdown', act);
addEventListener('pointermove', e => { if (input === 'keys') { const p = (e.clientX / innerWidth - 0.5) * 2.4; pointer = clamp(Math.sign(p) * Math.max(0, Math.abs(p) - 0.06), -1, 1); } });

/* ---------- pictures ---------- */
let cut = true, tall = 0, dip = 0; const eye = V(), aim = V(), way = V(0, 0, -1), at = V(), to = V(), qq = new THREE.Quaternion();
function direct(dt) {
  const me = race.me, first = eyes();
  race.karts.forEach((k, i) => {
    const r = seats[i], s = k.show; r.group.position.set(...k.p); r.group.quaternion.set(...k.q); s.bump = Math.max(0, s.bump - dt * 1.1); s.cheer = Math.max(0, s.cheer - dt * 0.7); r.setFirstPerson(first && k === me);
    r.update(dt, { wheels: k.wheels, steer: k.steer, speed: clamp(k.speed / 30, 0, 1), side: clamp(-k.gx, -1.5, 1.5), up: clamp(k.gy, -1.5, 1.5), boost: k.turbo > 0 ? k.kick : 0, bump: s.bump, cheer: clamp(s.cheer * 2, 0, 1), look: clamp(k.steer * 0.6, -1, 1) });
  });
  const p = V(...me.p), d = W.track(me.s), k = cut ? 1 : 0, narrow = clamp(1.35 - camera.aspect, 0, 0.9), menu = mode === 'menu' || mode === 'over', boost = me.turbo > 0 ? me.kick : 0;
  to.set(-me.Z[0], 0, -me.Z[2]); if (me.spinT > 0 || Math.abs(me.off) > 1.3 || to.lengthSq() < 0.1) to.set(d.tx, 0, d.tz); way.lerp(to.normalize(), k || ease(me.spinT > 0 ? 3 : 8, dt)).normalize(); // straight behind the kart; while it spins, along the road
  right.set(-way.z, 0, way.x); let fov;
  if (first) { const r = seats[race.seat]; r.group.updateMatrixWorld(true); r.eye.getWorldPosition(at); r.eye.getWorldQuaternion(qq); if (me.spinT > 0) qq.setFromRotationMatrix(M.lookAt(V(), way, UP)); camera.position.copy(at); camera.quaternion.slerp(qq, k || ease(calm ? 9 : 16, dt)); fov = 72 + narrow * 12; eye.copy(at); }
  else {
    if (menu) { const a = mode === 'menu' ? 2.5 + Math.sin(T * 0.22) * 0.35 : T * 0.35, R = mode === 'menu' ? 5 : 6.5, s = camera.aspect > 1 && (mode === 'menu' || !endT) ? 1.7 : 0; at.copy(p).addScaledVector(way, -Math.cos(a) * R).addScaledVector(right, Math.sin(a) * R).setY(p.y + 1.25); const g = V(p.x - at.x, 0, p.z - at.z).normalize(); to.copy(p).setY(p.y + (s ? 0.35 : -0.9)); to.x += g.z * s; to.z -= g.x * s; fov = 46 + narrow * 16; }
    else { const back = 5.1 + narrow * 2.4 + (calm ? 0 : boost * 0.5), climb = -me.Z[1]; at.copy(p).addScaledVector(way, -back); at.y = p.y + 2.05 + narrow * 0.5 - clamp(climb, -0.2, 0.2) * back * 0.75; to.copy(p).addScaledVector(way, 11); to.y = p.y + 0.55 + clamp(climb, -0.25, 0.25) * 6; fov = 66 + narrow * 14 + (calm ? 0 : clamp((me.speed - 15) * 0.4, 0, 7) + boost * 6); }
    const y = eye.y, ay = aim.y; if (menu) { eye.lerp(at, k || ease(6, dt)); aim.lerp(to, k || ease(8, dt)); } else { eye.copy(at); aim.copy(to); if (!k) { eye.y = mix(y, at.y, ease(11, dt)); aim.y = mix(ay, to.y, ease(9, dt)); } }
    camera.position.copy(eye); camera.lookAt(aim);
  }
  shake *= Math.exp(-dt * 7); if (!calm && !menu) { camera.position.x += Math.sin(T * 71) * shake * 0.14; camera.position.y += Math.sin(T * 93) * shake * 0.14; }
  if (Math.abs(camera.fov - fov) > 0.03) { camera.fov = cut ? fov : mix(camera.fov, fov, ease(4, dt)); camera.updateProjectionMatrix(); } cut = false;
  const q = p.clone().addScaledVector(way, menu ? 0 : 20), step = 76 / 2048, a = Math.round(q.dot(sunX) / step) * step, b = Math.round(q.dot(sunY) / step) * step; sun.target.position.copy(sunX).multiplyScalar(a).addScaledVector(sunY, b).addScaledVector(sunDir, q.dot(sunDir)); sun.position.copy(sun.target.position).addScaledVector(sunDir, 120);
  post.focus({ distance: 5, amount: mode === 'menu' ? 0.25 : 0 });
}
function step(dt) {
  T += dt; const aimed = mode === 'play' ? wanted(dt) : 0; if (mode === 'ready') coach(dt);
  if (mode === 'ready' || mode === 'count') race.me.steer += ((input === 'camera' ? tracker.wheel : pointer) - race.me.steer) * ease(12, dt);
  share(); const clockT = duo?.goAt && (race.mate || mode === 'count') ? (performance.now() - duo.goAt) / 1000 : null; if (clockT !== null && mode !== 'ready' && race.going) race.t = Math.max(0, clockT - dt); // one race clock for both Macs
  if (mode === 'count') { countT = clockT === null ? countT - dt : 0.6 - clockT; const n = Math.ceil(countT - 0.6); if (n !== lastBeep && n <= 3) { lastBeep = n; if (n > 0) { say(String(n), '', 0.8); note(523, 0.4, 0.4); } } if (countT <= 0.6) { mode = 'play'; race.go(); say('Go!', 'Turn your wheel to steer', 1.3); note(1047, 0.9, 0.45); tune('race'); sound('turbo', 0.4); } }
  for (const e of race.step(dt, aimed, use)) hear(e); use = false;
  if (mode === 'play') { hud(); if (race.t > LIMIT) finish(); } if (mode === 'over' && endT && T > endT) results();
  if (sayT && T > sayT) { $('call').classList.remove('on'); sayT = 0; }
  direct(dt); label(); dust(dt); props(dt); smoke.step(dt); sparks.step(dt); island.update(dt, T, camera); engines(dt);
  if (input === 'camera' && (mode === 'ready' || mode === 'count' || mode === 'play')) engine();
}

(async () => {
  const done = [0, 0], bar = i => p => { done[i] = p; $('bar').style.width = 6 + (done[0] * 0.7 + done[1] * 0.3) * 94 + '%'; };
  window.kart = { frozen: false }; let things;
  [island, racers, things] = await Promise.all([import('./island.js').then(m => m.makeIsland(renderer, bar(0))), import('./racers.js').then(m => m.makeRacers(bar(1))), import('./things.js').then(m => m.makeThings())]);
  scene.add(island.group, ...racers.map(r => r.group)); if (island.background) scene.background = island.background; if (island.environment) { scene.environment = island.environment; scene.environmentIntensity = 0.35; }
  for (const [n, count, shadow] of [['crate', 20, 1], ['mango', 72, 1], ['coconut', 24, 1], ['barrel', 12, 1], ['shell', 8, 1], ['bubble', 6, 0], ['planks', 48, 1]]) { const m = mesh[n] = new THREE.InstancedMesh(things[n].geometry, things[n].material, count); m.castShadow = !!shadow; m.receiveShadow = !!shadow; m.frustumCulled = false; for (let i = 0; i < count; i++) m.setMatrixAt(i, NONE); scene.add(m); }
  line(); setCode(code); setLevel(level); setPlayers(players); setView(view); setDriver(driver); setTune(noTune); toMenu(); fit(); step(0.016);
  let before = performance.now();
  Object.assign(window.kart, { tracker, link, step, start, ready, count, finish, toMenu, setLevel, setPlayers, setView, setDriver, post, renderer, scene, camera, racers, island, W, THREE, takes, loops, tunes });
  Object.defineProperty(window.kart, 'state', { get: () => ({ mode, T, comp, duo, input, level, view, race, quality, ratio, heldFor, wantTune, rev, gear, ac }) });
  renderer.setAnimationLoop(t => { fit(); const dt = Math.min(0.05, (t - before) / 1000); before = t; tracker.tick(); if (dt > 0 && !window.kart.frozen) { step(dt); pace(dt); post.render(); } });
  $('load').hidden = true;
  if (location.hash === '#check') tracker.load().then(() => { $('note').textContent = 'Body tracking works here.'; }, e => { $('note').textContent = 'Body tracking failed: ' + (e.message || e); });
})().catch(e => { console.error(e); $('load').textContent = 'This browser could not start the 3D view.'; });
