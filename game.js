import * as THREE from 'three';
import * as W from './world.js';
import { Race, LEVELS, LAPS, LIMIT, START, MATE, NITRO, POINTS } from './race.js';
import { BUILD } from './maps.js';
import { makeEffects } from './effects.js';
import { makeThings } from './things.js';
import { Link, num } from './net.js';
import { Tracker } from './tracker.js';
import { makePost } from './post.js';
import { makeRacers, makeGhost } from './racers.js';
import { makePodium } from './podium.js';

const $ = id => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const rand = (a, b) => a + Math.random() * (b - a);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`, nth = n => ['st', 'nd', 'rd'][n - 1] || 'th';
// players: 1 to 5 here, or 0 for a race between two Macs. Two of them can drive at the same time (same), the others take turns. races: 1, or 3 or 5 for a cup
let level = LEVELS[store.get('kart-level')] ? store.get('kart-level') : 'easy', view = store.get('kart-view') === 'eyes' ? 'eyes' : 'behind', players = store.get('kart-players') === '0' ? 0 : clamp(+store.get('kart-players') || 1, 1, 5), driver = clamp(+store.get('kart-driver') || 0, 0, 5), driver2 = clamp(+(store.get('kart-driver2') ?? 1) || 0, 0, 5), same = store.get('kart-same') !== '0', races = [3, 5].includes(+store.get('kart-races')) ? +store.get('kart-races') : 1, map = Object.hasOwn(W.MAPS, store.get('kart-map') || '') ? store.get('kart-map') : 'island';

/* ---------- scene ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0, 1, 2);
const sun = new THREE.DirectionalLight(), fill = new THREE.HemisphereLight(), sunDir = V(), sunX = V(), sunY = V(); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 240 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target, fill);
function light() { // the light and air of the map now loaded
  const L = W.LOOK; scene.fog.color.set(L.fog.color); scene.fog.near = L.fog.near; scene.fog.far = L.fog.far; sun.color.set(L.sunColor); sun.intensity = L.sunPower; fill.color.set(L.sky); fill.groundColor.set(L.ground); fill.intensity = L.fill; renderer.toneMappingExposure = L.exposure;
  sunDir.set(...L.sun).normalize(); sunX.set(0, 1, 0).cross(sunDir).normalize(); sunY.copy(sunDir).cross(sunX);
}
// everything that belongs to one player in front of this screen: a half of it (or all of it), a camera, hands and an engine
function makeSeat(i) {
  let box = $('half0'); if (i) { box = box.cloneNode(true); box.id = 'half1'; $('half0').after(box); } const q = n => box.querySelector('.' + n), camera = new THREE.PerspectiveCamera(66, 1, 0.1, 4000);
  return { i, box, q, camera, post: makePost(renderer, scene, camera), tracker: new Tracker(q('cam')), icon: q('icon').getContext('2d'), map: q('map').getContext('2d'), mapT: -1, kart: null, right: V(1, 0, 0), way: V(0, 0, -1), eye: V(), aim: V(), at: V(), to: V(), qq: new THREE.Quaternion(), cut: true, shake: 0, rev: 0.5, gear: 0, hand: 0, use: false, push: false, pressedAt: -9, heldFor: 0, voiceT: -9, sayT: 0 };
}
const B = makeSeat(1), A = makeSeat(0), post = A.post, camera = A.camera; let on = [A]; // on: the players driving now
let size = [0, 0, 0], quality = 2, ratio = Math.min(devicePixelRatio, 1.5), slow = 0;
function fit() {
  const w = innerWidth, h = innerHeight, n = on.length; if (w === size[0] && h === size[1] && n === size[2]) return;
  size = [w, h, n]; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); on.forEach((v, i) => { const x = Math.round(w / n * i), W = Math.round(w / n * (i + 1)) - x; v.part = n > 1 ? { x, w: W, h } : null; v.post.setSize(W, h, ratio); v.camera.aspect = W / h; v.camera.updateProjectionMatrix(); });
}
function picture(q, r) { quality = q; ratio = Math.min(devicePixelRatio, r); for (const v of [A, B]) v.post.setQuality(q); size = [0, 0, 0]; slow = 0; }
function pace(dt) { // drop resolution, then effects, when frames keep running long
  slow = clamp(slow + (dt > 0.021 ? dt : -dt * 2), 0, 3); if (slow < 2 || document.hidden) return; slow = 0;
  if (ratio > 1.25) ratio = 1.25; else if (quality > 0) { quality--; for (const v of [A, B]) v.post.setQuality(quality); } else if (ratio > 0.8) ratio = 0.8; else return;
  size = [0, 0, 0];
}

function draw() { // one picture per player; what faces the camera or belongs to the eyes we look through is set right before each
  on.forEach((v, i) => { const r = race.karts.map((k, n) => seats[n]), first = eyes(); r.forEach((s, n) => s.setFirstPerson(first && race.karts[n] === v.kart)); label(v); shine(v); if (i) world.update(0, T, v.camera); fx.view?.(v.camera, i, (v.part?.h || size[1]) * ratio); v.post.render(v.part); });
}
function shine(v) { // the sun's shadows cover the ground in front of this player
  const q = v.focus, step = 76 / 2048, a = Math.round(q.dot(sunX) / step) * step, b = Math.round(q.dot(sunY) / step) * step; sun.target.position.copy(sunX).multiplyScalar(a).addScaledVector(sunY, b).addScaledVector(sunDir, q.dot(sunDir)); sun.position.copy(sun.target.position).addScaledVector(sunDir, 120); sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
}

/* ---------- sound ---------- */
let ac, out, tuneOut, noTune = store.get('kart-tune') === 'off', playing = null; const takes = {}, last = {}, loops = {}, tunes = {};
const files = Promise.all([import('./assets/sounds.js'), import('./assets/music.js')]).then(([fx, music]) => ({ takes: fx.default, loops: fx.loops, tunes: music.default })).catch(e => { console.warn('sounds', e); return null; });
const extra = {}; const mapSounds = id => id === 'island' ? null : extra[id] ||= import(`./assets/${id}.js`).catch(e => { console.warn('sounds', e); return null; }); // a map brings its own sounds and tune
const decode = b64 => ac.decodeAudioData(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer);
function audio() {
  if (ac) return ac.resume();
  ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createDynamicsCompressor(); out.threshold.value = -12; out.ratio.value = 4; out.attack.value = 0.004; out.release.value = 0.18; out.connect(ac.destination);
  tuneOut = ac.createGain(); tuneOut.gain.value = noTune ? 0 : 1; tuneOut.connect(out);
  files.then(unpack); mapSounds(W.ID)?.then(unpack);
}
const opened = new Set();
function unpack(f) {
  if (!f || opened.has(f) || !ac) return; opened.add(f);
  for (const n in f.takes) f.takes[n].forEach(async (b, i) => { (takes[n] ||= [])[i] = await decode(b); });
  for (const n in f.loops) if (!loops[n]) decode(f.loops[n].data).then(buffer => { const d = f.loops[n].d; loops[n] ||= n === 'rival' || n === 'engine' || n === 'skid' ? [0, 1].map(() => hum(buffer, d)) : hum(buffer, d); });
  for (const n in f.tunes) decode(f.tunes[n].data).then(buffer => { tunes[n] = { buffer, d: f.tunes[n].loop, from: f.tunes[n].from }; if (wantTune === n) tune(n); });
}
function hum(buffer, d, pan) { // an endless sound whose loudness and pitch follow the game
  const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter(), p = ac.createStereoPanner(); s.buffer = buffer; s.loop = true; s.loopStart = 0.12; s.loopEnd = 0.12 + d; f.type = 'lowpass'; f.frequency.value = 9000; g.gain.value = 0; s.connect(f).connect(g).connect(p).connect(out); s.start(0, 0.12 + Math.random() * d);
  return (vol, rate = 1, tone = 9000, side = 0) => { const t = ac.currentTime; g.gain.setTargetAtTime(vol, t, 0.06); s.playbackRate.setTargetAtTime(rate, t, 0.05); f.frequency.setTargetAtTime(tone, t, 0.08); p.pan.setTargetAtTime(clamp(side, -0.9, 0.9), t, 0.06); };
}
let wantTune = ''; const raceTune = () => W.ID === 'island' ? 'race' : 'race_' + W.ID;
function tune(name, rate = 1) { // race and menu go round and round, the winning tune plays once
  wantTune = name; if (!ac) return; if (playing) { playing.g.gain.setTargetAtTime(0, ac.currentTime, 0.12); playing.s.stop(ac.currentTime + 0.8); playing = null; } const t = tunes[name]; if (!t) return;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = t.buffer; if (t.d) { s.loop = true; s.loopStart = t.from || 0.15; s.loopEnd = s.loopStart + t.d; } s.playbackRate.value = rate; g.gain.value = { menu: 0.36, win: 0.6, podium: 0.55 }[name] || 0.42; s.connect(g).connect(tuneOut); s.start(0, t.d ? 0.3 : 0.02); playing = { s, g, name };
}
function sound(name, vol, { rate = rand(0.95, 1.05), pan = 0, take } = {}) {
  const list = takes[name]?.filter(Boolean); if (!list?.length || vol < 0.02) return;
  let i = Math.floor(Math.random() * list.length); if (i === last[name]) i = (i + 1) % list.length; i = take ?? i; last[name] = i; if (!list[i]) return;
  const s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner(); s.buffer = list[i]; s.playbackRate.value = rate; g.gain.value = vol; p.pan.value = clamp(pan, -0.8, 0.8); s.connect(g).connect(p).connect(out); s.start();
}
function note(f, d = 0.35, vol = 0.3, at = 0) { // a soft wooden note for the countdown, laps and places
  if (!ac) return; const t = ac.currentTime + at; for (const [m, v, k] of [[1, 1, d], [3.93, 0.3, d * 0.3], [2, 0.25, d * 0.7]]) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + k); o.connect(g).connect(out); o.start(t); o.stop(t + k + 0.05); }
}
const rival = k => { let best = { d: 1e9, pan: 0 }; for (const v of on) { const a = v.kart.p, d = Math.hypot(k.p[0] - a[0], k.p[2] - a[2]); if (d < best.d) best = { d, v, pan: ((k.p[0] - a[0]) * v.right.x + (k.p[2] - a[2]) * v.right.z) / Math.max(d, 4) }; } return best; }; // as heard by the nearest player
const mineOf = k => on.find(v => v.kart === k), side = v => on.length > 1 ? v.i ? 0.45 : -0.45 : 0;
const heard = (k, name, vol, o = {}) => { const v = mineOf(k); if (v) return sound(name, vol, { ...o, pan: (o.pan || 0) + side(v) }); const r = rival(k); sound(name, vol * 0.7 * clamp(1 - r.d / 38, 0, 1) ** 1.5, { ...o, pan: r.pan }); };
const voice = (v, name, vol = 0.55) => { if (T - v.voiceT < 3.5) return; v.voiceT = T; sound(name, vol, { rate: 0.94 + racers.indexOf(seats[race.karts.indexOf(v.kart)]) * 0.03, pan: side(v) }); };
let animalT = 6;
function engines(dt) {
  if (!loops.engine) return; const loud = mode === 'menu' ? 0.25 : mode === 'over' ? 0.5 : mode === 'podium' ? 0 : 1, G = [0, 0.4, 0.72, 1.5], quiet = mode === 'menu' || mode === 'podium' ? 0.7 : 0.3, most = {}, all = (n, vol, rate = 1) => { if (!most[n] || vol > most[n][0]) most[n] = [vol, rate]; };
  for (const v of on) {
    const me = v.kart, s = clamp(me.speed / race.L.top, 0, 1.35); if (s > G[v.gear + 1] && v.gear < 2) { v.gear++; v.rev -= 0.2; } if (v.gear && s < G[v.gear] - 0.06) v.gear--; // three gears: the note climbs, drops, and climbs again
    const gear = v.gear, inGear = (s - G[gear]) / (Math.min(1.08, G[gear + 1]) - G[gear]), air = me.air > 0.12, goal = me.hold ? (mode === 'count' ? 0.72 + 0.35 * Math.max(0, Math.sin(T * 5)) : 0.5) : me.glide ? 0.85 : air ? 1.55 : 0.62 + gear * 0.13 + clamp(inGear, 0, 1) * (gear === 2 ? 0.42 : 0.5) + (me.turbo > 0 ? 0.16 : 0); v.rev += (goal - v.rev) * ease(air ? 9 : 7, dt);
    loops.engine[v.i]((0.15 + 0.12 * clamp(me.pull / 8, 0, 1)) * loud * (me.glide ? 0.45 : 1) * (on.length > 1 ? 0.8 : 1), v.rev * (me.big > 0 ? 0.72 : 1) * (v.i ? 1.09 : 1), 1500 + 3800 * clamp(me.pull / 10 + s * 0.4, 0, 1), side(v));
    const slip = me.touching ? Math.max(me.wheels[2].slip, me.wheels[3].slip) : 0, rub = clamp((slip - 0.09) * 2.4, 0, 0.6) * clamp(me.speed / 12, 0, 1), rough = me.rough * clamp(me.speed / 16, 0, 1), under = me.touching ? me.wheels[2].g.kind : '', soft = /snow|powder|ice|water|sand|dust/.test(under) ? 0.25 : 1, roll = loud * clamp(me.speed / 24, 0, 1.2) * (me.touching ? 1 : 0); loops.skid?.[v.i]((loud < 0.3 ? 0 : soft) * Math.max(rub, rough * 0.4), rub > rough * 0.4 ? 1 + slip * 0.5 : 0.72, 9000, side(v));
    const inside = (W.TUNNEL ? W.within(me.s, W.TUNNEL.a, W.TUNNEL.b) : W.ID === 'frost' && W.within(me.s, 0.448 * W.LENGTH, 0.555 * W.LENGTH)) ? 1 : 0, wet = W.ID === 'neon' && !inside && (under === 'tarmac' || under === 'metal') || under === 'water', home = Math.min(me.s, W.LENGTH - me.s);
    all('amb_neon', W.ID === 'neon' ? quiet * (inside ? 0.35 : 1.4) : 0); all('tunnel', inside * 0.6 * roll); all('wet', wet ? 0.45 * roll : 0, 0.8 + 0.3 * s); all('snow', /snow|powder/.test(under) ? 0.45 * roll + 0.25 * rub : 0, 0.8 + 0.3 * s); all('sand', /sand|dust/.test(under) ? 0.45 * roll + 0.25 * rub : 0, 0.8 + 0.3 * s); all('ice', under === 'ice' ? 0.45 * roll + 0.3 * rub : 0, 0.85 + 0.25 * s);
    all('wind', loud < 0.3 ? 0 : 0.4 * clamp((me.speed - 12) / 24, 0, 1) ** 1.5 + (air ? 0.12 : 0), 0.85 + 0.3 * s); all('crowd', mode === 'podium' ? 0.6 : mode === 'menu' ? 0.03 : 0.55 * clamp(1 - home / 90, 0, 1) ** 1.5 * (me.done ? 1.6 : 1));
    all('soar', me.glide ? 0.5 * clamp(me.glide * 3, 0, 1) : 0, 0.8 + 0.3 * s); all('giant', me.big > 0 ? 0.5 * roll : 0, 0.8 + 0.3 * s); all('pull', me.magnet > 0 ? 0.3 * loud : 0);
    let near = 0; for (const g of W.GEYSERS) { const p = W.place(g.s, g.x), d = Math.hypot(p.x - me.p[0], p.z - me.p[2]), b = W.blowing(g, race.t); near = Math.max(near, (b === 1 ? 1 : b) * clamp(1 - d / 60, 0, 1) ** 2); } all('hiss', loud < 0.3 ? 0 : 0.6 * near);
  }
  if (on.length < 2) { loops.engine[1](0); loops.skid?.[1](0); } for (const n in most) loops[n]?.(...most[n]); loops.isle?.(W.ID === 'island' ? quiet : 0); for (const n of ['frost', 'canyon', 'moon']) loops['amb_' + n]?.(W.ID === n ? quiet * 1.4 : 0);
  const near = race.karts.filter(k => !mineOf(k)).map(k => ({ k, ...rival(k) })).sort((a, b) => a.d - b.d); loops.rival?.forEach((h, i) => { const { k, d, pan, v } = near[i], me = v.kart, toward = d > 1 ? ((k.v[0] - me.v[0]) * (k.p[0] - me.p[0]) + (k.v[2] - me.v[2]) * (k.p[2] - me.p[2])) / d : 0; h(0.2 * loud * clamp(1 - d / 45, 0, 1) ** 2, (0.7 + 0.6 * clamp(k.speed / race.L.top, 0, 1.2)) * (340 / (340 + clamp(toward, -40, 40) * 2)) * (1 + (k.id - 3) * 0.03), 3600, pan); });
  const call = { canyon: 'dino', moon: 'robot' }[W.ID]; if (call && T > animalT) { animalT = T + rand(7, 16); sound(call, rand(0.12, 0.3), { pan: rand(-0.8, 0.8) }); } // somebody who lives here
}

/* ---------- things on the road ---------- */
const fx = makeEffects({ scene, camera, renderer, calm }), ghost = { o: makeGhost(), rec: null, run: null }, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), ONE = V(1, 1, 1), NONE = new THREE.Matrix4().makeScale(0, 0, 0), UP = V(0, 1, 0), podium = makePodium(scene); scene.add(ghost.o.group); ghost.o.group.visible = false;
const mesh = {};
function furnish() { // crates, fruit and loose things in the look of this map
  const things = makeThings(W.ID);
  for (const [n, count, shadow] of [['crate', 20, 1], ['mango', 80, 1], ['coconut', 24, 1], ['barrel', 12, 1], ['shell', 8, 1], ['bubble', 6, 0]]) {
    if (mesh[n]) { mesh[n].geometry = things[n].geometry; mesh[n].material = things[n].material; continue; }
    const m = mesh[n] = new THREE.InstancedMesh(things[n].geometry, things[n].material, count); m.castShadow = m.receiveShadow = !!shadow; m.frustumCulled = false; for (let i = 0; i < count; i++) m.setMatrixAt(i, NONE); scene.add(m);
  }
}
function props(dt) {
  const put = (m, i, p, q = Q.identity(), s = ONE) => m.setMatrixAt(i, M.compose(p, q, s)), far = p => on.every(v => (p.x - v.camera.position.x) ** 2 + (p.z - v.camera.position.z) ** 2 > 220 ** 2);
  race.crates.forEach((c, i) => { const p = c.at ||= V(...Object.values(W.place(c.s, c.x, 1.05))), k = c.back ? clamp(1 - c.back / 0.4, 0, 1) : 1; if (k <= 0 || far(p)) return mesh.crate.setMatrixAt(i, NONE); put(mesh.crate, i, p.clone().setY(p.y + Math.sin(T * 2 + i) * 0.09), Q.setFromEuler(new THREE.Euler(0.12, T * 0.9 + i, 0.1)), V(k, k, k)); });
  race.fruit.forEach((c, i) => { const p = c.at ||= V(...Object.values(W.place(c.s, c.x, 0.75 + (c.up || 0)))), k = c.back ? clamp(1 - c.back / 0.4, 0, 1) : 1; if (c.fly) { c.fly.t += dt * 3.2; const u = c.fly.t, q = c.fly.k.p; if (u >= 1) c.fly = null; else return put(mesh.mango, i, p.clone().lerp(V(q[0], q[1] + 0.5, q[2]), u * u), Q.setFromAxisAngle(UP, T * 9), V(1, 1, 1).multiplyScalar(1 - u * 0.6)); } if (k <= 0 || far(p)) return mesh.mango.setMatrixAt(i, NONE); put(mesh.mango, i, p.clone().setY(p.y + Math.sin(T * 2.6 + i * 0.7) * 0.07), Q.setFromAxisAngle(UP, T * 2 + i * 0.5), V(k, k, k)); });
  let c = 0, b = 0; for (const t of race.things) { const m = t.kind === 'barrel' ? mesh.barrel : mesh.coconut, i = t.kind === 'barrel' ? b++ : c++; t.gone && t.p[1] < -3 ? m.setMatrixAt(i, NONE) : put(m, i, V(...t.p), Q.set(...t.q)); }
  for (let i = 0; i < 8; i++) { const q = race.shots[i]; if (!q) { mesh.shell.setMatrixAt(i, NONE); continue; } const p = V(...Object.values(W.place(q.s, q.x, 0.45))), d = W.track(q.s); put(mesh.shell, i, p, Q.setFromEuler(new THREE.Euler(0, Math.atan2(-d.tx, -d.tz), T * 14, 'YXZ'))); }
  race.karts.forEach((k, i) => { const lit = k.shield > 0 && !(eyes() && race.own(k)), s = clamp((9 - k.shield) * 4, 0.1, 1) * (1 + Math.sin(T * 7) * 0.02) * (k.show.size || 1); lit && (k.shield > 1.5 || T * 6 % 1 > 0.4) ? put(mesh.bubble, i, V(k.p[0], k.p[1] + 0.35, k.p[2]), Q.setFromAxisAngle(UP, T * 0.5), V(s, s, s)) : mesh.bubble.setMatrixAt(i, NONE); });
  for (const n in mesh) mesh[n].instanceMatrix.needsUpdate = true;
}
const tag = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 112; const m = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, depthWrite: false, fog: false, toneMapped: false }), o = new THREE.Sprite(m); m.map.colorSpace = THREE.SRGBColorSpace; o.visible = false; o.renderOrder = 9; scene.add(o); return { o, write(t) { if (t === this.t) return; this.t = t; const x = c.getContext('2d'); x.clearRect(0, 0, 256, 112); x.fillStyle = '#ffd21f'; x.beginPath(); x.roundRect(8, 4, 240, 72, 24); x.fill(); x.beginPath(); x.moveTo(104, 74); x.lineTo(152, 74); x.lineTo(128, 106); x.fill(); x.fillStyle = '#08303a'; x.font = '700 44px Figtree, sans-serif'; x.textAlign = 'center'; x.fillText(t, 128, 56); m.map.needsUpdate = true; } }; })();
function label(v) { const k = race.mate || (race.pal ? v.kart === race.me ? race.pal : race.me : null); tag.o.visible = !!k && mode !== 'menu' && mode !== 'podium'; if (!tag.o.visible) return; tag.write(whoIs(k)); const c = v.camera.position, d = Math.hypot(k.p[0] - c.x, k.p[2] - c.z), s = clamp(d * 0.13, 1.3, 9); tag.o.scale.set(s, s * 112 / 256, 1); tag.o.position.set(k.p[0], k.p[1] + 1.75 * (k.show.size || 1) + (k.glide ? 1.4 : 0) + s * 0.2, k.p[2]); }
/* the ghost: the best run on this map at this speed, driven again beside you */
const bestKey = () => `kart3-ghost-${W.ID}-${level}`, solo = () => !race.mate && !race.pal && !duo;
function readGhost() { if (comp) return comp.ghost || null; try { const g = JSON.parse(store.get(bestKey())); return g && g.time > 20 && Array.isArray(g.d) && g.d.length % 7 === 0 && g.d.every(Number.isFinite) ? g : null; } catch { return null; } }
function haunt(dt) {
  const r = ghost.rec, k = race.me, o = ghost.o.group; if (mode === 'play' && r && !k.done) while (r.length / 7 <= race.t * 10) r.push(...k.p.map(c => Math.round(c * 100)), ...k.q.map(c => Math.round(c * 1000)));
  const g = mode === 'play' && ghost.run, i = g ? race.t * 10 : 0, a = Math.floor(i) * 7, u = i % 1; o.visible = !!g && a + 13 < g.d.length; if (!o.visible) return;
  const d = g.d, l = n => mix(d[a + n], d[a + 7 + n], u), flip = d[a + 3] * d[a + 10] + d[a + 4] * d[a + 11] + d[a + 5] * d[a + 12] + d[a + 6] * d[a + 13] < 0 ? -1 : 1, m = n => mix(d[a + n], d[a + 7 + n] * flip, u);
  o.position.set(l(0) / 100, l(1) / 100, l(2) / 100); o.quaternion.set(m(3), m(4), m(5), m(6)).normalize(); ghost.o.update(dt, { speed: clamp(Math.hypot(d[a + 7] - d[a], d[a + 9] - d[a + 2]) / 300, 0, 1), steer: 0 });
}

/* ---------- the race ---------- */
const keys = {}, KEYS = [{ l: 'KeyA', r: 'KeyD', up: 'KeyW', down: 'KeyS', lean: 'ShiftLeft', act: 'Space' }, { l: 'ArrowLeft', r: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', lean: 'ShiftRight', act: 'Enter' }];
let racers, world, race, seats = [], T = 0, mode = 'menu', input = 'keys', pointer = 0, comp = null, cup = null, pause = 0, countT = 0, endT = 0, lastBeep = 0, lastTurn = '';
const eyes = () => view === 'eyes' && (mode === 'ready' || mode === 'count' || mode === 'play'), together = () => players === 2 && same, cupOn = () => races > 1 && (players === 1 || together());
const mine = () => (driver + (comp ? comp.turn : 0)) % 6, down = (v, n) => (on.length > 1 ? [KEYS[v.i]] : KEYS).some(k => keys[k[n]]);
function say(a, b, secs = 1.2, to = on) { for (const v of [to].flat()) { v.q('callA').textContent = a; v.q('callB').textContent = b || ''; v.q('call').classList.add('on'); v.sayT = T + secs; } }
const hush = () => { for (const v of [A, B]) v.q('call').classList.remove('on'); };
function line() { // a fresh grid
  const own = {}; if (link.mate) { const [h, g] = link.host ? [driver, duo.theirs] : [duo.theirs, driver]; own[START] = h; own[MATE] = g === h ? (g + 1) % 6 : g; race = new Race(duo.level, { host: link.host }); } else if (mode !== 'menu' && together()) { own[START] = driver; own[MATE] = driver2 === driver ? (driver + 1) % 6 : driver2; race = new Race(level, { local: true }); } else { own[START] = mine(); race = new Race(level); }
  const rest = [0, 1, 2, 3, 4, 5].filter(i => !Object.values(own).includes(i)); seats = race.karts.map((k, i) => racers[own[i] ?? rest.shift()]); A.kart = race.me; B.kart = race.pal; on = race.pal ? [A, B] : [A]; document.body.classList.toggle('split', on.length > 1);
  for (const k of race.karts) k.show = { bump: 0, cheer: 0, gy: 0, glide: 0, size: 1 }; for (const v of on) { v.post.follow([seats[race.karts.indexOf(v.kart)], ...seats.filter((r, i) => race.karts[i] !== v.kart)].map(r => r.group)); Object.assign(v, { cut: true, gear: 0, shownPlace: 0, shownItem: '', hand: 0, use: false, push: false, hinted: false, pressedAt: -9, heldFor: 0, over: false, shake: 0 }); }
  race.step(1 / 60, 0); fx.clear(); ghost.rec = null; ghost.run = null;
}
function wanted(v, dt) {
  if (window.kart.bot) return window.kart.bot(race, v.kart); const t = v.tracker;
  if (input === 'camera') return t.seen ? t.wheel : 0;
  const k = down(v, 'r') - down(v, 'l'); if (k) pointer = 0; v.hand += (k - v.hand) * ease(k ? 6 : 12, dt); return k || Math.abs(v.hand) > 0.05 || on.length > 1 ? v.hand : pointer;
}
function moves(v) { // what the body does besides steering
  if (window.kart.bot?.more) return window.kart.bot.more(race, v.kart); const p = v.push, t = v.tracker; v.push = false;
  if (input === 'camera') return t.seen ? { tilt: t.lean || 0, brake: t.brake || 0, push: p } : {};
  return { tilt: down(v, 'lean') ? Math.sign(v.kart.steer) : 0, brake: down(v, 'down') ? 1 : 0, push: p };
}
const NAMES = { turbo: 'Turbo', pineapple: 'Rolling pineapple', bubble: 'Bubble shield', coconuts: 'Three coconuts', giant: 'Giant', magnet: 'Mango magnet' };
const nameOf = k => seats[race.karts.indexOf(k)].name, whoIs = k => race.karts.indexOf(k) === START ? 'Player 1' : 'Player 2', human = k => k === race.mate || race.pal && race.own(k);
function hear(e) {
  const { type, k, v = 0 } = e, me = mineOf(k), hit = x => { if (me) me.shake = Math.max(me.shake, x); }; fx.event(e);
  if (type === 'wall') { const deep = me && W.ID === 'frost'; heard(k, deep ? 'snowhit' : 'wall', 0.25 + v * 0.7, { rate: rand(0.9, 1.05), pan: e.more * 0.5 }); k.show.bump = Math.max(k.show.bump, v); hit(v); if (me && v > 0.6) voice(me, 'whoa'); }
  if (type === 'kart') { if (me || !mineOf(e.more)) heard(k, 'kart', 0.2 + v * 0.8, { rate: rand(0.88, 1.12) }); k.show.bump = Math.max(k.show.bump, v * 0.7); hit(v * 0.6); }
  if (type === 'thing') { const barrel = e.more.kind === 'barrel'; heard(k, barrel ? 'wall' : W.ID === 'frost' ? 'snowhit' : 'bonk', 0.4 + v * 0.6, { rate: barrel ? rand(1.2, 1.4) : rand(0.8, 1.15) }); hit(v * 0.5); }
  if (type === 'land') { const on = k.wheels[2].g.kind; heard(k, on === 'snow' || on === 'powder' ? 'snowhit' : 'land', 0.3 + v * 0.7); if (on === 'ice') heard(k, 'icecrack', 0.5); hit(v * 0.7); }
  if (type === 'jump' && me) { sound('turbo', 0.35, { rate: 1.25 }); if (!k.stunts) say(e.air > 2 ? 'Great flight' : e.air > 0.8 ? 'Super jump' : 'Nice jump', '', 1.2, me); voice(me, 'yay'); k.show.cheer = 1; }
  if (type === 'trick') { heard(k, 'trick', 0.6); if (me) k.stunts = 1; }
  if (type === 'trickDone') { heard(k, 'turbo', 0.55, { rate: 1.1 }); if (me) { say('Stunt turbo', '', 1, me); sound('cheer', 0.45); me.voiceT = -9; voice(me, 'yay'); k.show.cheer = 1; k.stunts = 0; } }
  if (type === 'splash') heard(k, 'splash', 0.3 + v * 0.5);
  if (type === 'pad') { heard(k, 'turbo', 0.6); if (me) voice(me, 'yay', 0.4); }
  if (type === 'stage' && me) sound('spark', 0.3 + v * 0.15, { rate: 1, take: Math.round(v * 3) - 1 });
  if (type === 'slideTurbo') { heard(k, 'turbo', 0.35 + v * 0.3, { rate: 1 + v * 0.2 }); if (me) say(v > 0.9 ? 'Super slide turbo' : 'Slide turbo', '', 0.9, me); }
  if (type === 'draft') { heard(k, 'draft', 0.6); if (me) say('Slipstream', '', 0.8, me); }
  if (type === 'nitro') { heard(k, 'rocket', 0.7); if (me) { say('Nitro', '', 0.8, me); voice(me, 'yay'); } }
  if (type === 'rocket') { heard(k, 'rocket', 0.8); if (me) { say('Rocket start', '', 1.2, me); voice(me, 'yay', 0.6); } }
  if (type === 'crate') heard(k, 'crate', 0.75);
  if (type === 'fruit' && me) { note(620 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][k.fruit] / 12) / 1.2, 0.22, 0.1); sound('fruit', 0.4, { rate: 1 + k.fruit * 0.03 }); if (k.fruit === NITRO && !k.told) { k.told = true; say('Nitro is ready', k.item ? 'Use your item first' : howTo(me), 1.8, me); } }
  if (type === 'item' && me) { note(784, 0.25, 0.2); note(1175, 0.4, 0.2, 0.09); }
  if (type === 'use') { if (e.item === 'turbo') { heard(k, 'turbo', 0.75, { rate: 0.95 }); if (me) voice(me, 'yay'); } if (e.item === 'giant') { heard(k, 'grow', 0.8); if (me) { say('You are a giant', 'Bump into the others', 1.4, me); voice(me, 'yay'); } } if (e.item === 'magnet') heard(k, 'magnet', 0.7); if (e.item === 'bubble') heard(k, 'bubble', 0.7); if (e.item === 'pineapple' || e.item === 'coconuts') heard(k, 'throw', 0.8, { rate: e.item === 'coconuts' ? 1.25 : 1 }); }
  if (type === 'pop') heard(k, 'bubble', 0.6, { rate: 1.7 });
  if (type === 'whirl') { heard(k, 'whirl', 0.75); k.show.bump = 1; hit(1); if (me) voice(me, 'whoa', 0.65); }
  if (type === 'boom') heard(k, 'crate', 0.6, { rate: 1.2 });
  if (type === 'hurt' && e.by !== k) { const by = mineOf(e.by); if (e.by?.big > 0) heard(k, 'squash', 0.8); if (by) { say(`You got ${human(k) ? whoIs(k) : nameOf(k)}`, '', 1, by); by.kart.show.cheer = 1; } if (me && e.by && human(e.by)) say(`${whoIs(e.by)} got you`, '', 1, me); }
  if (type === 'glide') { heard(k, 'glide', 0.8); if (me) { say('Glide', 'Steer in the air', 1.2, me); voice(me, 'yay'); k.show.cheer = 1; } }
  if (type === 'folded') heard(k, 'fold', 0.5);
  if (type === 'geyser') { heard(k, 'geyser', 0.8); hit(0.5); if (me) voice(me, 'whoa'); }
  if (type === 'lap' && me) { say('Final lap', '', 1.6, me); [784, 988, 1175, 1568].forEach((f, i) => note(f, 0.4, 0.28, i * 0.11)); if (!race.last) { race.last = true; tune(raceTune(), 1.07); } }
  if (type === 'finish' && me) finish(me);
  if (type === 'finish' && !me && human(k)) { if (mode === 'play') say(`${whoIs(k)} has finished`, '', 2); if (mode === 'over' && !endT) results(); }
}

const howTo = v => input === 'camera' ? 'Lift both hands' : on.length > 1 && v.i ? 'Press Enter' : 'Press Space';

/* ---------- turns, cups ---------- */
const player = () => comp ? `Player ${comp.turn + 1}` : 'You', other = () => link.host || race.seat === START ? 'Player 2' : 'Player 1', self = () => race.seat === START ? 'Player 1' : 'Player 2';
const bodyClass = c => { document.body.className = (input === 'camera' && c ? c + ' camera' : c) + (on.length > 1 ? ' split' : ''); }, needed = () => cup ? cup.order[cup.n] : duo?.map || map;
function start(by) {
  input = by; podium.hide(); if (!players) { cup = comp = null; if (!link.on) { duo = { round: 1 }; link.open({ d: driver, lv: Object.keys(LEVELS).indexOf(level), m: Object.keys(W.MAPS).indexOf(map) }, code); } else if (duo.ran) { duo.round++; } duo.ready = duo.ran = false; duo.goAt = 0; return ready(0); }
  comp = players > 1 && !same || players > 2 ? { turn: 0, results: [] } : null; if (by === 'camera') A.tracker.pair?.(together() ? B.tracker : null);
  if (cupOn()) { const ids = Object.keys(W.MAPS), n = ids.indexOf(map); cup = { n: 0, order: ids.map((_, i) => ids[(n + i) % ids.length]).slice(0, races), points: [0, 0, 0, 0, 0, 0] }; } else cup = null; // a cup begins on the chosen map
  heads();
}
async function heads() { mode = 'ready'; $('menu').hidden = $('end').hidden = true; while (loading) await new Promise(f => setTimeout(f, 50)); if (needed() !== W.ID) await loadMap(needed()); if (mode === 'ready' && needed() === W.ID) ready(0); }
function ready(wait) { mode = 'ready'; line(); for (const v of on) { v.tracker.follow(false); v.tracker.full = race.L.full; v.q('coach').hidden = false; } pause = T + wait; pointer = 0; bodyClass('ready'); $('menu').hidden = $('end').hidden = true; hush(); if (wantTune !== 'menu') tune('menu'); }
/* two Macs: both say they are ready, the host names the moment to start on its clock, and from then on each sends its own karts */
const OPEN = !window.claude, link = new Link(), ABC = 'BCDFGHJKLMNPRSTVWXZ'; let code = store.get('kart-code') || Array.from({ length: 4 }, () => ABC[Math.random() * ABC.length | 0]).join(''); let duo = null;
link.onMeet = pr => { const names = Object.keys(LEVELS); duo = { round: 1, ready: false, ran: false, goAt: 0, theirs: Math.round(num(pr.d, 0, 5)), theirReady: 0, level: names[Math.min(names.indexOf(level), Math.round(num(pr.lv, 0, 2)))] }; duo.map = link.host ? map : Object.keys(W.MAPS)[Math.round(num(pr.m, 0, Object.keys(W.MAPS).length - 1))]; if (mode !== 'ready') return; if (duo.map !== W.ID) loadMap(duo.map); else line(); note(784, 0.3, 0.25); note(1175, 0.5, 0.25, 0.12); voice(A, 'yay', 0.5); };
link.onData = pr => { duo.theirReady = num(pr.ready); if (!link.host && Array.isArray(pr.go) && pr.go[0] === duo.round && duo.ready && mode === 'ready') { const at = link.mine(num(pr.go[1])); if (at > performance.now() - 500) { duo.goAt = at; count(); } } if (race.mate && mode !== 'ready' && Array.isArray(pr.k) && pr.k[0] === duo.round) { race.take(pr.k[1], link.mine(num(pr.c))); race.takeActs(pr.a); } };
link.onLeft = () => { const was = race.mate; if (was) race.adopt(); if (duo) { duo.ready = duo.ran = false; duo.round = 1; } if (mode === 'ready') line(); else if (was && mode !== 'menu') { say('The other Mac has left', mode === 'over' ? '' : 'Finish the race against the rivals', 3); if (mode === 'over' && !endT) results(); } };
function share() {
  if (!link.on) return; const racing = race.mate && mode !== 'ready' && mode !== 'menu';
  link.tick(racing ? 40 : 200, () => ({ ready: duo.ready ? duo.round : 0, go: link.host && duo.goAt ? [duo.round, Math.round(duo.goAt)] : null, k: racing ? [duo.round, race.pack()] : null, a: racing ? race.acts : null }));
  if (link.host && link.mate && mode === 'ready' && duo.ready && duo.theirReady === duo.round) { duo.goAt = performance.now() + 4000; count(); }
}
function count() { for (const v of on) { v.tracker.follow(true); v.q('coach').hidden = true; } mode = 'count'; countT = 3.6; lastBeep = 4; if (duo) duo.ran = true; if (solo()) { ghost.rec = []; ghost.run = readGhost(); if (ghost.run) ghost.o.set(clamp(ghost.run.id | 0, 0, 5)); } bodyClass('playing'); on.forEach(hud); if (playing) { playing.g.gain.setTargetAtTime(0, ac.currentTime, 0.25); wantTune = ''; } }
function finish(v) { // one player is through; the race here is over when the other one is too
  if (v.over) return; const k = v.kart, last = on.every(o => o === v || o.over); v.over = true; k.show.cheer = 1; say(human(k) || race.mate ? 'Finish' : k.place === 1 ? 'You win' : `${k.place}${nth(k.place)} place`, `${human(k) || race.mate ? `${k.place}${nth(k.place)} place, ` : ''}${clock(k.done || race.t)}`, 3, v); if (k.place <= 3) { voice(v, 'yay', 0.7); sound('cheer', 0.7); } fx.fireworks(k.place, 0, on.indexOf(v));
  if (last) { mode = 'over'; endT = T + 3; tune('win'); } else note(1047, 0.6, 0.4);
}
const place = k => k.place + nth(k.place), timeOf = x => x < 999 ? clock(x) : 'Out of time';
const rows = (list, cls = '') => { $('rank').hidden = false; $('rank').className = cls; $('rank').replaceChildren(...list.map(([own, ...cells]) => { const li = document.createElement('li'); if (own) li.className = 'own'; for (const s of cells) li.append(Object.assign(document.createElement('span'), { textContent: s })); return li; })); };
function results() {
  if (race.mate || duo) return duoResults(); endT = 0; const me = race.me, r = { who: comp ? comp.turn + 1 : 0, place: me.place, time: me.done || Infinity, far: race.far(me) };
  if (ghost.rec && me.done) { const old = readGhost(), g = { time: +me.done.toFixed(2), id: racers.indexOf(seats[race.seat]), d: ghost.rec }; r.best = old?.time; if (!old || g.time < old.time) { r.record = true; if (comp) comp.ghost = g; let kept = null; try { kept = JSON.parse(store.get(bestKey())); } catch {} if (!(kept?.time <= g.time)) store.set(bestKey(), JSON.stringify(g)); } }
  if (comp && comp.results.push(r) < players) { comp.turn++; lastTurn = `Player ${r.who} came ${r.place}${nth(r.place)}`; ready(7); return; }
  for (const v of on) v.tracker.follow(false); hush(); $('end').hidden = false; $('rank').hidden = $('endScore').hidden = true; $('again').textContent = 'Race again'; $('endNote').textContent = '';
  if (cup) return cupResults();
  if (comp) { const list = [...comp.results].sort((a, b) => a.time - b.time || b.far - a.far || 0); $('endTitle').textContent = `Player ${list[0].who} wins`; rows(list.map((r, i) => [0, i + 1, `Player ${r.who}`, `${timeOf(r.time)}, ${r.place}${nth(r.place)} in the race`])); $('endNote').textContent = `${W.MAP.name}. The fastest time wins.`; }
  else if (race.pal) { const list = [me, race.pal].sort((a, b) => a.place - b.place); $('endTitle').textContent = `${whoIs(list[0])} wins`; rows(list.map((k, i) => [0, i + 1, whoIs(k), `${timeOf(k.done || Infinity)}, ${place(k)} in the race`])); $('endNote').textContent = `${W.MAP.name}.`; star(list[0]); }
  else { $('endScore').hidden = false; $('endTitle').textContent = r.place === 1 ? 'You win the race' : r.place <= 3 ? 'On the podium' : 'Good race'; $('endScore').textContent = place(me); $('endNote').textContent = `${W.MAP.name}. Your time: ${timeOf(r.time)}.` + (r.record ? r.best ? ' That is your best yet. Your ghost now drives this run.' : ' Next time you race against your own ghost.' : r.best ? ` Your best is ${clock(r.best)}.` : ''); }
}
function star(k) { on = [A]; A.kart = k; A.cut = true; bodyClass(''); post.follow([seats[race.karts.indexOf(k)], ...seats.filter((s, i) => race.karts[i] !== k)].map(r => r.group)); } // the camera goes round the winner
function cupResults() { // points for every place; after the last race the podium
  const id = k => racers.indexOf(seats[race.karts.indexOf(k)]), who = k => race.own(k) ? race.pal ? whoIs(k) : 'You' : nameOf(k); for (const k of race.karts) { k.gain = POINTS[k.place - 1]; cup.points[id(k)] += k.gain; }
  const list = [...race.karts].sort((a, b) => cup.points[id(b)] - cup.points[id(a)] || a.place - b.place), end = cup.n === cup.order.length - 1, first = who(list[0]); rows(list.map((k, i) => [race.own(k), i + 1, who(k), '+' + k.gain, `${cup.points[id(k)]} points`]), 'cup');
  $('endTitle').textContent = end ? first === 'You' ? 'You win the cup' : `${first} wins the cup` : `Race ${cup.n + 1} of ${cup.order.length}`; $('again').textContent = end ? 'New cup' : 'Next race'; $('endNote').textContent = end ? '' : `Next: ${W.MAPS[cup.order[cup.n + 1]].name}`; if (!end) return star(list[0]);
  star(list[0]); mode = 'podium'; race.shots.length = 0; for (const c of [...race.fruit, ...race.crates]) c.back = 9; const at = W.place(W.LENGTH - 34, 0), d = W.track(W.LENGTH - 34); podium.show(list.slice(0, 3).map(k => seats[race.karts.indexOf(k)]), V(at.x, at.y, at.z), Math.atan2(-d.tx, -d.tz)); race.karts.forEach((k, i) => { seats[i].group.visible = list.indexOf(k) < 3; }); tune('podium'); sound('cup', 0.8); fx.fireworks(1); cup.over = true;
}
function again() { if (cup && !cup.over) { cup.n++; heads(); } else start(input); }
function duoResults() { // shown again when the other player finishes
  endT = 0; A.tracker.follow(false); hush(); $('again').textContent = 'Race again'; const { me, mate } = race, both = [[me, self()]]; if (mate) both.push([mate, other()]); both.sort((a, b) => a[0].place - b[0].place); const waiting = mate && !mate.done && race.t < LIMIT;
  $('end').hidden = false; $('endScore').hidden = true; $('endTitle').textContent = !mate ? 'You finished' : both[0][0] === me ? 'You win' : `${other()} wins`;
  rows(both.map(([k, who], i) => [0, i + 1, k === me ? `${who} (you)` : who, k.done ? `${clock(k.done)}, ${place(k)} in the race` : k === mate && waiting ? 'Still racing' : 'Out of time']));
  $('endNote').textContent = mate ? 'For another race, both press Race again.' : 'The other Mac has left. Race again waits for it to come back.';
}
function toMenu() { A.tracker.stop(); podium.hide(); link.close(); duo = comp = cup = null; mode = 'menu'; if (W.ID !== map) loadMap(map); else line(); bodyClass(''); $('end').hidden = true; for (const v of [A, B]) v.q('coach').hidden = true; $('menu').hidden = false; $('note').textContent = ''; hush(); if (wantTune !== 'menu') tune('menu'); }
function coach(dt) {
  const wait = Math.ceil(pause - T), pair = on.length > 1;
  for (const v of on) {
    const t = v.tracker, who = pair ? `Player ${v.i + 1}, ` : comp ? `${player()}, ` : '';
    const s = duo && !link.mate ? (link.fail ? ['The Macs cannot connect here', OPEN ? 'Check the internet on both Macs, then press Leave and try again.' : 'Open the game from its claude.ai link, signed in, on both Macs.'] : ['Waiting for the other Mac', link.id ? OPEN ? `There, choose 2 Macs, type the code ${code} and press Play.` : 'Open this page there too, choose 2 Macs and press Play.' : 'Connecting…']) : duo?.ready ? [`You are ${self()}`, `Ready. Waiting for ${other()}.`] : duo && input === 'keys' ? [`You are ${self()}`, `${W.MAP.name}, ${duo.level}. Click or press Space when you are ready.`] : wait > 0 && comp?.turn ? [lastTurn, `${player()} is next. Swap places: ${wait}`] : input === 'keys' ? pair ? [`Player ${v.i + 1}`, v.i ? 'Steer with the left and right arrows. Enter uses items.' : 'Steer with A and D. Space uses items, and starts the race.'] : [comp ? `${player()}, your turn` : 'Ready to race', 'Click or press Space to start. Steer with the mouse or arrow keys.'] : !t.seen ? [pair ? `Player ${v.i + 1}, come into view` : 'Come into view', pair ? `Stand on the ${v.i ? 'right' : 'left'}, with your head, shoulders and hands in the picture.` : 'Stand or sit so your head, shoulders and hands are in the picture.'] : !t.fits ? ['A little further back', 'Your hands need room in the picture.'] : pair && v.heldFor > 0.9 ? ['Ready', 'Keep your hands up.'] : [who ? `${who}take the wheel` : 'Take the wheel', 'Hold both hands up in front of you, as if on a steering wheel.'];
    v.q('coachA').textContent = s[0]; v.q('coachB').textContent = s[1]; if (wait > 0 || input !== 'camera' || duo && (!link.mate || duo.ready)) continue;
    v.heldFor = clamp(t.seen && t.holding && Math.abs(t.raw) < 0.5 ? v.heldFor + dt : v.heldFor - dt * (pair ? 1 : 2), 0, 1.6);
  }
  if (on.every(v => v.heldFor > 0.9)) { for (const v of on) { v.heldFor = 0; v.tracker.level(); } if (duo) { duo.ready = true; note(784, 0.3, 0.25); } else count(); }
}
function picture2(c, it) { // the little pictures of the items
  const dot = (x, y, r, f) => { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }; c.clearRect(0, 0, 128, 128);
  if (it === 'turbo') for (const [o, f] of [[0, '#ff5a36'], [26, '#ffd21f'], [52, '#fff6c9']]) { c.fillStyle = f; c.beginPath(); c.moveTo(18 + o, 24); c.lineTo(52 + o, 64); c.lineTo(18 + o, 104); c.lineTo(36 + o, 104); c.lineTo(70 + o, 64); c.lineTo(36 + o, 24); c.fill(); }
  if (it === 'bubble') { dot(64, 64, 46, '#8fe9ff'); dot(64, 64, 38, '#2f93ad'); dot(48, 46, 10, '#fff'); }
  if (it === 'coconuts') { dot(42, 80, 25, '#8a5a34'); dot(86, 80, 25, '#7a4c2a'); dot(64, 44, 25, '#9b6a40'); for (const [x, y] of [[58, 38], [70, 38], [64, 48]]) dot(x, y, 4, '#3a2213'); }
  if (it === 'giant') { c.fillStyle = '#ffd21f'; c.beginPath(); c.moveTo(64, 14); c.lineTo(104, 58); c.lineTo(80, 58); c.lineTo(80, 78); c.lineTo(48, 78); c.lineTo(48, 58); c.lineTo(24, 58); c.fill(); c.fillStyle = '#ff5a36'; c.beginPath(); c.roundRect(34, 86, 60, 22, 10); c.fill(); }
  if (it === 'magnet') { c.lineWidth = 22; c.strokeStyle = '#e8432e'; c.beginPath(); c.moveTo(36, 100); c.lineTo(36, 58); c.arc(64, 58, 28, Math.PI, 0); c.lineTo(92, 100); c.stroke(); c.strokeStyle = '#f4fbf6'; for (const x of [36, 92]) { c.beginPath(); c.moveTo(x, 84); c.lineTo(x, 104); c.stroke(); } }
  if (it === 'pineapple') { c.fillStyle = '#3fb25a'; for (const a of [-0.5, 0, 0.5]) { c.save(); c.translate(64, 50); c.rotate(a); c.beginPath(); c.ellipse(0, -26, 8, 24, 0, 0, 7); c.fill(); c.restore(); } c.fillStyle = '#ffc12e'; c.beginPath(); c.ellipse(64, 80, 30, 38, 0, 0, 7); c.fill(); c.strokeStyle = '#d98613'; c.lineWidth = 4; for (const o of [-24, 0, 24]) { c.beginPath(); c.moveTo(42 + o / 2, 58); c.lineTo(88 + o / 2, 104); c.moveTo(86 + o / 2, 58); c.lineTo(40 + o / 2, 104); c.stroke(); } }
}
function hud(v) {
  const me = v.kart, q = v.q; if (me.place !== v.shownPlace) { if (v.shownPlace && mode === 'play' && race.t > 2) note(me.place < v.shownPlace ? 1047 : 523, 0.25, 0.16); v.shownPlace = me.place; q('place').innerHTML = `${me.place}<sup>${nth(me.place)}</sup>`; q('place').classList.remove('up'); void q('place').offsetWidth; q('place').classList.add('up'); }
  q('name').textContent = comp || race.mate || race.pal ? `${comp ? player() : whoIs(me)}, ${nameOf(me)}` : nameOf(me); const l = clamp(me.lap + 1, 1, LAPS), left = LIMIT - race.t; q('lap').textContent = left < 20 ? `${Math.max(0, Math.ceil(left))} seconds left` : `Lap ${l} of ${LAPS} · ${clock(me.done || race.t)}`; q('lap').className = 'lap' + (l === LAPS || left < 20 ? ' last' : '');
  q('speed').innerHTML = `${Math.round(Math.max(0, me.speed) * 3.6)} <small>km/h</small>`; q('fruit').textContent = me.fruit ? `${me.fruit} ${me.fruit === 1 ? 'mango' : 'mangoes'}` : ''; q('nitro').textContent = me.fruit < NITRO ? '' : me.item || me.roll ? 'Nitro ready' : `Nitro: ${howTo(v).toLowerCase()}`;
  const names = Object.keys(NAMES), it = me.roll ? names[Math.floor(T * 12) % names.length] : me.item || '', key = it + (me.roll ? '?' : ''); q('item').classList.toggle('on', !!it); if (it && key !== v.shownItem) { picture2(v.icon, it); q('itemName').textContent = me.roll ? 'What is it?' : NAMES[it]; q('itemHow').textContent = me.roll ? '' : howTo(v); } v.shownItem = key;
}
/* the mini map: the whole lap from above, a dot for every kart, a bigger one for each player */
let plan = null;
function survey() { // the road of this map, fitted into 320 pixels
  const at = Array.from({ length: 160 }, (_, i) => W.track(i / 160 * W.LENGTH)), xs = at.map(p => p.x), zs = at.map(p => p.z), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, h = Math.max(...zs) - z0, k = 276 / Math.max(w, h), to = (x, z) => [22 + (x - x0) * k, 22 + (z - z0) * k], road = new Path2D();
  at.forEach((p, i) => road[i ? 'lineTo' : 'moveTo'](...to(p.x, p.z))); road.closePath(); return { id: W.ID, road, to, w: Math.round(w * k + 44), h: Math.round(h * k + 44) };
}
function chart(v) {
  if (T - v.mapT < 0.04 && T >= v.mapT) return; v.mapT = T; if (plan?.id !== W.ID) plan = survey(); const c = v.map, { road, to, w, h } = plan; if (c.canvas.width !== w || c.canvas.height !== h) { c.canvas.width = w; c.canvas.height = h; }
  c.clearRect(0, 0, w, h); c.lineJoin = c.lineCap = 'round'; c.lineWidth = 24; c.strokeStyle = '#05252dc4'; c.stroke(road); c.lineWidth = 12; c.strokeStyle = '#f4fbf6'; c.stroke(road);
  const o = W.track(0), [sx, sy] = to(o.x, o.z); c.lineWidth = 7; c.lineCap = 'butt'; c.strokeStyle = '#05252d'; c.beginPath(); c.moveTo(sx - o.tz * 13, sy + o.tx * 13); c.lineTo(sx + o.tz * 13, sy - o.tx * 13); c.stroke(); // the start line
  const dot = (x, z, r, color, ring) => { const [a, b] = to(x, z); c.beginPath(); c.arc(a, b, r + ring, 0, 7); c.fillStyle = ring > 4 ? '#ffffff' : '#05252d'; c.fill(); c.beginPath(); c.arc(a, b, r, 0, 7); c.fillStyle = color; c.fill(); return [a, b]; };
  if (ghost.o.group.visible) { c.globalAlpha = 0.55; dot(ghost.o.group.position.x, ghost.o.group.position.z, 9, '#bfe9ff', 3); c.globalAlpha = 1; }
  const rank = k => k === v.kart ? 2 : human(k) ? 1 : 0; for (const k of [...race.karts].sort((a, b) => rank(a) - rank(b))) { const r = rank(k), [a, b] = dot(k.p[0], k.p[2], [9, 13, 17][r], '#' + seats[race.karts.indexOf(k)].color.toString(16).padStart(6, '0'), r === 2 ? 6 : 3); if (r && (race.mate || race.pal)) { c.font = `700 ${r === 2 ? 24 : 19}px Figtree, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 4; c.strokeStyle = '#05252d'; c.strokeText(whoIs(k).slice(-1), a, b + 1); c.fillStyle = '#ffffff'; c.fillText(whoIs(k).slice(-1), a, b + 1); } }
}
function engine(v) {
  const t = v.tracker; v.q('found').textContent = t.blocked ? 'Someone is in the way' : !t.seen ? 'Looking for you' : t.wasUp ? 'Hands up' : t.brake > 0.4 ? 'Braking' : t.reach > 0.6 ? 'Pushing' : Math.abs(t.lean) > 0.45 ? (t.lean > 0 ? 'Leaning right' : 'Leaning left') : !t.holding ? 'Hands on the wheel' : t.wheel > 0.08 ? 'Turning right' : t.wheel < -0.08 ? 'Turning left' : 'Straight on'; v.q('rate').textContent = on.length > 1 ? `Player ${v.i + 1}` : `${Math.round(t.fps)} per second`;
  v.q('turn').firstChild.style.transform = `translateX(${t.wheel * v.q('turn').clientWidth * 0.46}px)`;
}

/* ---------- controls ---------- */
const pick = (kind, v) => document.querySelectorAll(`[data-${kind}]`).forEach(b => b.setAttribute('aria-pressed', b.dataset[kind] === String(v)));
function setLevel(v) { level = v; store.set('kart-level', v); pick('level', v); if (mode === 'menu') line(); }
let loading = false; const worlds = {};
async function loadMap(id) { // the first visit builds the map, after that it is kept
  if (loading) return; loading = true; $('load').hidden = false; $('loadA').textContent = `Building ${W.MAPS[id].name}`; $('bar').style.width = '4%'; await new Promise(f => setTimeout(f, 40));
  try {
    if (world) { scene.remove(world.group); if (world.lights) scene.remove(...[world.lights].flat()); } podium.hide(); W.useMap(id);
    world = worlds[id] ||= await (await BUILD[id]())(renderer, p => { $('bar').style.width = 4 + p * 92 + '%'; });
    scene.add(world.group); if (world.lights) scene.add(...[world.lights].flat()); scene.background = world.background || new THREE.Color(W.FOG.color); scene.environment = world.environment || null; scene.environmentIntensity = world.environmentIntensity ?? 0.35;
    light(); furnish(); fx.setMap(id); for (const { post } of [A, B]) { post.grade(world.grade || {}); post.wet(W.LOOK.wet || 0); post.cut(); } if (ac) mapSounds(id)?.then(unpack);
    line(); fit(); step(0.016); draw(); $('load').hidden = true;
  } catch (e) { console.error(e); return window.mend('This map could not load. Reload the page to try again.'); } // still counts as loading, so nothing runs half built
  loading = false; try { sessionStorage.removeItem('kart-mend'); } catch {} const need = mode === 'menu' ? map : needed(); if (need !== W.ID) await loadMap(need); // chosen again meanwhile
}
function setMap(id) { map = id; store.set('kart-map', id); pick('map', id); if (mode === 'menu' && world && id !== W.ID) loadMap(id); }
function setCode(c) { code = c.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); $('code').value = code; if (code.length === 4) store.set('kart-code', code); }
function setSame(v) { same = v === '1' || v === true; store.set('kart-same', same ? 1 : 0); pick('same', same ? 1 : 0); setPlayers(players); }
function setRaces(n) { races = +n; store.set('kart-races', n); pick('races', n); setPlayers(players); }
function setPlayers(n) { players = n; $('codeRow').hidden = n || !OPEN; $('sameRow').hidden = n !== 2; $('who2').hidden = !together(); $('who').parentNode.classList.toggle('two', together()); $('cupRow').hidden = !(n === 1 || together()); store.set('kart-players', n); pick('players', n); $('rules').textContent = cupOn() ? `${races} maps, ${LAPS} laps each, starting with the one you chose. Points for every place, and a podium at the end.` : together() ? `Stand side by side in front of the camera. ${LAPS} laps on a split screen, with four rivals.` : !n ? (OPEN ? 'On both Macs, open this page, choose 2 Macs, type the same code and press Play.' : 'Open this page on both Macs, choose 2 Macs on each and press Play.') + ' The easier speed counts. The Macs share only what the karts do.' : n > 1 ? `Each player races ${LAPS} laps, one after the other. The fastest time wins.` : `${LAPS} laps against five rivals.`; }
function setView(v) { view = v; store.set('kart-view', v); pick('view', v); $('swap').textContent = v === 'eyes' ? 'View from behind' : 'First person'; A.cut = B.cut = true; }
function setDriver(i) { driver = (i + 6) % 6; store.set('kart-driver', driver); $('driver').textContent = racers[driver].name; if (mode === 'menu') { line(); race.me.show.cheer = 1; if (ac) { A.voiceT = -9; voice(A, 'yay', 0.4); } } }
function setDriver2(i) { driver2 = (i + 6) % 6; store.set('kart-driver2', driver2); $('driver2').textContent = racers[driver2].name; }
for (const [kind, set] of [['map', setMap], ['level', setLevel], ['view', setView], ['players', n => setPlayers(+n)], ['same', setSame], ['races', setRaces]]) document.querySelectorAll(`[data-${kind}]`).forEach(b => b.onclick = () => { audio(); set(b.dataset[kind]); });
$('prev').onclick = () => { audio(); setDriver(driver - 1); }; $('next').onclick = () => { audio(); setDriver(driver + 1); }; $('prev2').onclick = () => setDriver2(driver2 - 1); $('next2').onclick = () => setDriver2(driver2 + 1);
const swapView = () => setView(view === 'eyes' ? 'behind' : 'eyes');
function setTune(off) { noTune = off; store.set('kart-tune', off ? 'off' : 'on'); $('tune').textContent = off ? 'Music on' : 'Music off'; tuneOut?.gain.setTargetAtTime(off ? 0 : 1, ac.currentTime, 0.1); }
const fullScreen = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(e => { console.warn('Full screen refused: ' + e.message); $('full').textContent = 'Not allowed, click again'; setTimeout(() => { if (!document.fullscreenElement) $('full').textContent = 'Full screen'; }, 2500); }); };
$('full').hidden = !document.fullscreenEnabled; $('full').onclick = e => { fullScreen(); e.currentTarget.blur(); };
addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });
$('swap').onclick = e => { swapView(); e.currentTarget.blur(); }; $('tune').onclick = e => { setTune(!noTune); e.currentTarget.blur(); };
async function playCamera() {
  if (!codeOk()) return; audio(); const b = $('camBtn'), msg = $('note'); b.disabled = true;
  try { msg.textContent = 'Allow the camera when your browser asks.'; A.tracker.pair?.(together() ? B.tracker : null); await A.tracker.openCamera(); msg.textContent = 'Loading body tracking…'; await A.tracker.load(); start('camera'); }
  catch (e) { console.warn(e); A.tracker.stop(); msg.textContent = e.name === 'NotAllowedError' ? 'The camera is blocked here. Allow it for this page and try again, or play with the mouse.' : e.name === 'NotFoundError' ? 'No camera found. You can play with the mouse or arrow keys.' : 'Body tracking could not start. You can play with the mouse or arrow keys.'; }
  b.disabled = false;
}
$('camBtn').onclick = playCamera; $('keyBtn').onclick = () => { if (!codeOk()) return; audio(); A.tracker.stop(); start('keys'); $('keyBtn').blur(); }; $('again').onclick = again; $('back').onclick = $('quit').onclick = toMenu;
const lift = v => { if (mode === 'count') v.pressedAt = T; else if (mode === 'play') { if (race.t < 0.3 && T - v.pressedAt > 2) race.rocket(v.kart); else v.use = true; } }; // right at Go it is a rocket start
const act = v => { if (mode === 'ready' && input === 'keys' && T > pause) { if (!duo) count(); else if (link.mate) duo.ready = true; } else lift(v); }; for (const v of [A, B]) { v.tracker.onLift = () => lift(v); v.tracker.onPush = () => { if (mode === 'play') v.push = true; }; }
$('code').oninput = e => setCode(e.target.value); $('code').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
const codeOk = () => { if (players || !OPEN || code.length === 4) return true; $('note').textContent = 'Type the 4 letters of the code, the same on both Macs.'; $('code').focus(); return false; };
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.target === $('code')) return; if (e.code === 'KeyF' && !e.repeat) fullScreen(); if (e.code === 'KeyM' && !e.repeat) setTune(!noTune);
  if (mode === 'menu' || mode === 'over' || mode === 'podium') return; const v = on.length > 1 && Object.values(KEYS[1]).includes(e.code) ? B : A;
  if (e.code === 'Space' || e.code === 'Enter' && on.length > 1) { e.preventDefault(); if (!e.repeat) act(v); }
  if (/^Arrow|^Key[WASD]$|^Shift/.test(e.code)) { keys[e.code] = true; e.preventDefault(); if (!e.repeat && mode === 'play' && (e.code === 'ArrowUp' || e.code === 'KeyW')) v.push = true; }
  if (e.code === 'KeyV' && !e.repeat) swapView(); if (e.code === 'Escape') toMenu();
});
addEventListener('keyup', e => { keys[e.code] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
$('view').addEventListener('pointerdown', () => act(A));
addEventListener('pointermove', e => { if (input === 'keys') { const p = (e.clientX / innerWidth - 0.5) * 2.4; pointer = clamp(Math.sign(p) * Math.max(0, Math.abs(p) - 0.06), -1, 1); } });

/* ---------- pictures ---------- */
function pose(dt) { // the karts and drivers
  race.karts.forEach((k, i) => {
    const r = seats[i], s = k.show, own = eyes() && race.own(k); const tall = k.big > 0.4; if (s.tall && !tall) heard(k, 'shrink', 0.6); s.tall = tall; s.size += ((tall ? 1.6 : 1) - s.size) * ease(7, dt); s.glide += ((k.glide ? 1 : 0) - s.glide) * ease(k.glide ? 9 : 14, dt); if (s.glide < 0.02 && !k.glide) s.glide = 0;
    r.group.visible = true; r.group.position.set(k.p[0], k.p[1] + 0.44 * (s.size - 1), k.p[2]); r.group.scale.setScalar(s.size); r.group.quaternion.set(...k.q); s.bump = Math.max(0, s.bump - dt * 1.1); s.cheer = Math.max(0, s.cheer - dt * 0.7); if (k.trick && !own) { const u = k.trick, e = u * u * (3 - 2 * u); r.group.quaternion.multiply(A.qq.setFromAxisAngle(UP, e * Math.PI * 2 * (k.id % 2 ? 1 : -1))); r.group.position.y += Math.sin(u * Math.PI) * 0.35; } // a stunt: once round in the air
    r.update(dt, { wheels: k.wheels, steer: k.steer * (own ? 0.6 : 1), speed: clamp(k.speed / 30, 0, 1), side: clamp(-k.gx, -1.5, 1.5), up: clamp(k.gy, -1.5, 1.5), boost: k.turbo > 0 ? k.kick : 0, bump: s.bump, cheer: clamp(Math.max(s.cheer, k.trick) * 2, 0, 1), look: clamp(k.steer * 0.6, -1, 1), glide: s.glide, big: clamp((s.size - 1) / 0.6, 0, 1) });
  });
}
function film(v, dt) {
  const { camera, eye, aim, way, right, at, to, qq, post } = v, me = v.kart, first = eyes(); if (mode === 'podium') { eye.copy(podium.camera.position); camera.position.copy(eye); to.copy(podium.camera.target); if (camera.aspect > 1) { const g = to.clone().sub(eye).setY(0).normalize(); eye.addScaledVector(g, -1.5); camera.position.copy(eye); to.x += g.z * 1.9; to.z -= g.x * 1.9; } camera.lookAt(to); v.focus = podium.camera.target.clone(); if (Math.abs(camera.fov - 42) > 0.03) { camera.fov = 42 + clamp(1.35 - camera.aspect, 0, 0.9) * 22; camera.updateProjectionMatrix(); } if (v.cut) post.cut(); v.cut = false; post.focus({ distance: 5, amount: 0 }); post.speed(0); return; }
  const p = V(...me.p), d = W.track(me.s), k = v.cut ? 1 : 0, narrow = clamp(1.35 - camera.aspect, 0, 0.9), menu = mode === 'menu' || mode === 'over', boost = me.turbo > 0 ? me.kick : 0, size = me.show.size, fly = me.show.glide;
  to.set(-me.Z[0], 0, -me.Z[2]); if (me.spinT > 0 || Math.abs(me.off) > 1.3 || to.lengthSq() < 0.1) to.set(d.tx, 0, d.tz); way.lerp(to.normalize(), k || ease(me.spinT > 0 ? 3 : 8, dt)).normalize(); // straight behind the kart; while it spins, along the road
  right.set(-way.z, 0, way.x); let fov;
  if (first) { const r = seats[race.karts.indexOf(me)]; r.group.updateMatrixWorld(true); r.eye.getWorldPosition(at); r.eye.getWorldQuaternion(qq); if (me.spinT > 0) qq.setFromRotationMatrix(M.lookAt(V(), way, UP)); camera.position.copy(at); camera.quaternion.slerp(qq, k || ease(calm ? 9 : 16, dt)); fov = 72 + narrow * 12; eye.copy(at); }
  else {
    if (menu) { const a = mode === 'menu' ? 2.5 + Math.sin(T * 0.22) * 0.35 : T * 0.35, R = mode === 'menu' ? 5 : 6.5, s = camera.aspect > 1 && (mode === 'menu' || !endT) ? 1.7 : 0; at.copy(p).addScaledVector(way, -Math.cos(a) * R).addScaledVector(right, Math.sin(a) * R).setY(p.y + 1.25); const g = V(p.x - at.x, 0, p.z - at.z).normalize(); to.copy(p).setY(p.y + (s ? 0.35 : endT ? 1.4 : -0.9)); to.x += g.z * s; to.z -= g.x * s; fov = 46 + narrow * 16; }
    else { const back = (5.1 + narrow * 2.4 + (calm ? 0 : boost * 0.5)) * (1 + (size - 1) * 0.45) + fly * 1.6, climb = -me.Z[1]; at.copy(p).addScaledVector(way, -back); at.y = p.y + 2.05 + narrow * 0.5 + (size - 1) * 1.1 + fly * 1.5 - clamp(climb, -0.2, 0.2) * back * 0.75; to.copy(p).addScaledVector(way, 11); to.y = p.y + 0.55 - fly * 1.6 + clamp(climb, -0.25, 0.25) * 6; fov = 66 + narrow * 14 + (calm ? 0 : clamp((me.speed - 15) * 0.4, 0, 7) + boost * 6 + fly * 5); }
    const y = eye.y, ay = aim.y; if (menu) { eye.lerp(at, k || ease(6, dt)); aim.lerp(to, k || ease(8, dt)); } else { eye.copy(at); aim.copy(to); if (!k) { eye.y = mix(y, at.y, ease(11, dt)); aim.y = mix(ay, to.y, ease(9, dt)); } }
    camera.position.copy(eye); camera.lookAt(aim);
  }
  v.shake *= Math.exp(-dt * 7); if (!calm && !menu) { camera.position.x += Math.sin(T * 71) * v.shake * 0.14; camera.position.y += Math.sin(T * 93) * v.shake * 0.14; }
  if (Math.abs(camera.fov - fov) > 0.03) { camera.fov = v.cut ? fov : mix(camera.fov, fov, ease(4, dt)); camera.updateProjectionMatrix(); } if (v.cut) post.cut(); v.cut = false; v.focus = p.clone().addScaledVector(way, menu ? 0 : 20);
  post.focus({ distance: 5, amount: mode === 'menu' ? 0.25 : 0 }); post.speed(calm || menu ? 0 : clamp((me.speed - 24) / 16, 0, 0.7) + boost * 0.3);
}
function step(dt) {
  T += dt; const aims = on.map(v => mode === 'play' ? wanted(v, dt) : 0), more = on.map(v => mode === 'play' ? moves(v) : {}); if (mode === 'ready') coach(dt);
  if (mode === 'ready' || mode === 'count') for (const v of on) v.kart.steer += ((input === 'camera' ? v.tracker.wheel : on.length > 1 ? wanted(v, dt) : pointer) - v.kart.steer) * ease(12, dt);
  share(); const clockT = duo?.goAt && (race.mate || mode === 'count') ? (performance.now() - duo.goAt) / 1000 : null; if (clockT !== null && mode !== 'ready' && race.going) race.t = Math.max(0, clockT - dt); // one race clock for both Macs
  if (mode === 'count') { countT = clockT === null ? countT - dt : 0.6 - clockT; const n = Math.ceil(countT - 0.6); if (n !== lastBeep && n <= 3) { lastBeep = n; if (n > 0) { for (const v of on) say(String(n), n === 1 ? input === 'camera' ? 'Lift your hands right at Go' : `${howTo(v)} right at Go` : '', 0.95, v); note(523, 0.4, 0.4); } } if (countT <= 0.6) { mode = 'play'; race.go(); say('Go!', '', 1.3); for (const v of on) if (T - v.pressedAt < 0.35) race.rocket(v.kart); note(1047, 0.9, 0.45); tune(raceTune()); sound('turbo', 0.4); } }
  if (mode !== 'podium') for (const e of race.step(dt, aims[0], A.use, more[0], race.pal && on[1] ? { aim: aims[1], use: B.use, more: more[1] } : {})) hear(e); A.use = B.use = false;
  if (mode === 'play') { for (const v of on) { const me = v.kart, r = !v.hinted && me.lap < 1 && W.RAMPS.find(r => W.wrap(r.s - me.s) < 45); if (r) { v.hinted = !r.glide || !W.RAMPS.some(o => !o.glide); say(r.glide ? 'Big jump ahead' : 'Jump ahead', r.glide ? 'Your glider opens by itself' : `${howTo(v)} in the air for a stunt`, 1.9, v); if (r.glide) v.hinted = true; } const pulls = me.brake > 0.5 && me.speed > 11; if (pulls && !v.squeal && me.touching) sound('brake', 0.3, { pan: side(v) }); v.squeal = pulls; hud(v); } if (race.t > LIMIT) on.forEach(finish); }
  if (mode === 'over' && endT && T > endT) results(); for (const v of [A, B]) if (v.sayT && T > v.sayT) { v.q('call').classList.remove('on'); v.sayT = 0; }
  if (mode === 'count' || mode === 'play' || mode === 'over') on.forEach(chart);
  if (mode === 'podium') podium.update(dt, T); else pose(dt); on.forEach(v => film(v, dt)); haunt(dt); props(dt); fx.update(dt, { T, race, seats, me: on.map(v => v.kart), eyes: on.map(() => eyes()), mode, height: size[1] * ratio }); world.update(dt, T, A.camera); engines(dt);
  if (input === 'camera' && (mode === 'ready' || mode === 'count' || mode === 'play')) on.forEach(engine);
}

(async () => {
  window.kart = { frozen: false }; racers = await makeRacers(p => { $('bar').style.width = 4 + p * 30 + '%'; }); scene.add(...racers.map(r => r.group)); fit();
  await loadMap(map);
  setCode(code); setMap(map); setLevel(level); setRaces(races); setSame(same); setPlayers(players); setView(view); setDriver(driver); setDriver2(driver2); setTune(noTune); toMenu();
  let before = performance.now();
  Object.assign(window.kart, { tracker: A.tracker, A, B, link, step, draw: () => { fit(); draw(); }, start, ready, count, finish, again, toMenu, setLevel, setPlayers, setSame, setRaces, setView, setDriver, setDriver2, setMap, loadMap, fx, picture, post, podium, ghost, renderer, scene, camera, racers, W, THREE, takes, loops, tunes });
  Object.defineProperty(window.kart, 'state', { get: () => ({ mode, T, comp, cup, duo, on, input, level, map, view, race, world, loading, quality, ratio, wantTune, ac }) });
  renderer.setAnimationLoop(t => { fit(); const dt = Math.min(0.05, (t - before) / 1000); before = t; A.tracker.tick(); if (loading) return share(); if (dt > 0 && !window.kart.frozen) { step(dt); fit(); pace(dt); draw(); } });
  if (location.hash === '#check') A.tracker.load().then(() => { $('note').textContent = 'Body tracking works here.'; }, e => { $('note').textContent = 'Body tracking failed: ' + (e.message || e); });
})().catch(e => { console.error(e); $('load').hidden = false; $('loadA').textContent = 'This browser could not start the 3D view.'; });
