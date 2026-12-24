// The island: everything of the world that does not move with the race. Road, barriers, land, sea, sky, buildings, plants.
import * as THREE from 'three';
import { SUN, FOG, HALF, EDGE, LENGTH, BRIDGE, TEMPLE, LAGOON, FALLS, VOLCANO, RAMP, PADS, HUMPS, noise, wrap, track, place, nearest, roadTop, ramp, land, groundY } from './world.js';

const { PI, sin, cos, min, max, abs, floor, hypot } = Math, V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => min(b, max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, pick = a => a[floor(rnd() * a.length)];
const C = {}, rgb = h => C[h] || (C[h] = new THREE.Color(h).toArray()), mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const within = (s, a, b) => wrap(s - a) < wrap(b - a);
const VTILE = LENGTH / 106, SPAN = 24; // one road texture covers 24 m across and about 12 m along
const RAMP_END = RAMP.s + RAMP.length, curveAt = s => { let c = 0; for (let k = -3; k <= 3; k++) c += track(s + k * 3).curve; return c / 7; };

// groundY, plus the hills and the volcano that it cuts off at 20 m; only further than 34 m from the road
function ground(x, z) {
  const n = nearest(x, z); if (n.dist < EDGE + 26 && within(n.s, RAMP.s - 1, RAMP_END + 1)) { const u = ramp(n.s), e = roadTop(n.s, clamp(n.x, -EDGE - 2, EDGE + 2)) - u - 0.12, y = mix(e, land(x, z), smooth(EDGE + 2, EDGE + 26, n.dist)); return mix(y, min(y, 20), smooth(EDGE + 1, EDGE + 12, n.dist)); } // groundY also lifts the land beside the ramp; the ramp should stand on it
  const y = groundY(x, z), l = land(x, z); return l <= 20 ? y : y + (l - 20) * smooth(34, 75, n.dist) * smooth(46, 90, hypot(x - LAGOON.x, z - LAGOON.z));
}

// ---------- a bag of coloured triangles that becomes one mesh ----------
class Bag {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; }
  vert(p, n, c, u = 0, v = 0) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(c[0], c[1], c[2]); this.u.push(u, v); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  // flat four-cornered face, seen from the side where the corners run anticlockwise
  face(a, b, c, d, col, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) { const n = V().crossVectors(V().subVectors(b, a), V().subVectors(d, a)).normalize(), k = [a, b, c, d].map((p, i) => this.vert(p, n, col, ...uv[i])); this.quad(...k); }
  // a three.js geometry, moved; col is one colour or (local point, world point) => colour
  add(geo, m, col) {
    const P = geo.attributes.position, N = geo.attributes.normal, base = this.p.length / 3, p = V(), q = V(), n = V(), nm = new THREE.Matrix3().getNormalMatrix(m), fn = typeof col === 'function';
    for (let i = 0; i < P.count; i++) { q.fromBufferAttribute(P, i); p.copy(q).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); this.vert(p, n, fn ? col(q, p) : col); }
    if (geo.index) for (const k of geo.index.array) this.i.push(base + k); else for (let i = 0; i < P.count; i++) this.i.push(base + i);
    return this;
  }
  geo() { const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.BufferAttribute(new Float32Array(a), k); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('uv', f(this.u, 2)); g.setIndex(this.p.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1)); g.computeBoundingSphere(); return g; }
}
const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(1, 1, 1, 10), BALL = new THREE.SphereGeometry(1, 10, 7), CONE = new THREE.ConeGeometry(1, 1, 10);
const TRS = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz));
// a level frame on the road: +x to the right, +y up, +z back towards the drivers that come
function frame(s, x = 0) { const p = track(s), o = place(s, x); return new THREE.Matrix4().makeBasis(V(-p.tz, 0, p.tx), V(0, 1, 0), V(-p.tx, 0, -p.tz)).setPosition(o.x, o.y, o.z); }
function between(a, b, r) { const d = V().subVectors(b, a), l = d.length(); return new THREE.Matrix4().compose(V().addVectors(a, b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(r, l, r)); }

// ---------- drawn textures ----------
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d', { willReadFrequently: false }), w, h); return c; }
function texture(c, repeat = true) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
const PX = 2048 / SPAN, rx = x => (x + SPAN / 2) * PX; // road metres to texture pixels across
const speck = (g, w, h, n, cols, r0, r1, x0 = -12, x1 = 12) => { for (let i = 0; i < n; i++) { const x = rx(mix(x0, x1, rnd())), y = rnd() * h, r = mix(r0, r1, rnd() ** 2); g.fillStyle = pick(cols); for (const d of [0, y < r * 2 ? h : y > h - r * 2 ? -h : 0]) { g.beginPath(); g.ellipse(x, y + d, r, r * mix(0.6, 1, rnd()), rnd() * 3, 0, 7); g.fill(); if (!d) break; } } };
function edgeStones(g, h, cols, wide = 0.42) { const n = 12, l = h / n; for (const e of [-HALF, HALF]) for (let i = 0; i < n; i++) { const w = wide * PX, x = rx(e) - w / 2, y = i * l + 3; g.fillStyle = 'rgba(70,38,16,.45)'; g.beginPath(); g.roundRect(x - 3, y, w + 9, l - 2, 13); g.fill(); g.fillStyle = cols[i % cols.length]; g.beginPath(); g.roundRect(x, y, w, l - 8, 12); g.fill(); g.fillStyle = 'rgba(255,255,255,.28)'; g.beginPath(); g.roundRect(x + 5, y + 5, w * 0.5, l - 24, 9); g.fill(); } }
function streaks(g, h, n, x0, x1, color, w0, w1) { g.lineCap = 'round'; for (let i = 0; i < n; i++) { const x = rx(mix(x0, x1, rnd())), a = rnd() * 7, b = 3 + rnd() * 9, k = 1 + floor(rnd() * 2); g.strokeStyle = color; g.lineWidth = mix(w0, w1, rnd()); g.beginPath(); for (let y = 0; y <= h; y += 32) g.lineTo(x + sin(y / h * 2 * PI * k + a) * b, y); g.stroke(); } }
function grassEdge(g, h, n, tones, x0, x1) { for (let i = 0; i < n; i++) { const sd = rnd() < 0.5 ? -1 : 1, x = rx(sd * mix(x0, x1, rnd() ** 0.7)), y = rnd() * h; g.strokeStyle = pick(tones); g.lineWidth = 2 + rnd() * 4; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 26, y + (rnd() - 0.5) * 26); g.stroke(); } } }
const sandTexture = () => texture(canvas(2048, 1024, (g, w, h) => {
  g.fillStyle = '#dc9250'; g.fillRect(0, 0, w, h); speck(g, w, h, 260, ['rgba(236,170,100,.16)', 'rgba(190,112,52,.13)'], 30, 90);
  for (const e of [-1, 1]) { g.fillStyle = '#b08a4e'; g.fillRect(rx(e * 10) - 2.5 * PX, 0, 5 * PX, h); }
  for (const c of [-3.6, -1.7, 1.7, 3.6]) { streaks(g, h, 34, c - 0.5, c + 0.5, 'rgba(140,72,28,.075)', 10, 46); streaks(g, h, 12, c - 0.45, c + 0.45, 'rgba(110,54,20,.12)', 2, 6); }
  speck(g, w, h, 5200, ['rgba(255,214,150,.45)', 'rgba(150,84,38,.38)', 'rgba(120,66,30,.3)'], 1.2, 3.4, -7.4, 7.4);
  speck(g, w, h, 420, ['#c08048', '#efbf86', '#a8683a'], 2.5, 6, -7.3, 7.3);
  speck(g, w, h, 500, ['#8f7446', '#cdb27c', '#a3a08c', '#7d8a48'], 4, 13, -12, -7.8); speck(g, w, h, 500, ['#8f7446', '#cdb27c', '#a3a08c', '#7d8a48'], 4, 13, 7.8, 12);
  grassEdge(g, h, 1700, ['#5f8f34', '#7aa93f', '#4d7a2c', '#94b850'], 7.9, 12); edgeStones(g, h, ['#fff4dc', '#fff4dc', '#ff8a4a']);
}));
const stoneTexture = () => texture(canvas(2048, 1024, (g, w, h) => {
  g.fillStyle = '#7c7a52'; g.fillRect(0, 0, w, h);
  const rows = 12, l = h / rows; for (let i = 0; i < rows; i++) { let x = -((i * 0.37) % 1) * 150; while (x < w) { const b = 110 + rnd() * 90, k = 0.86 + rnd() * 0.2, out = abs(x + b / 2 - w / 2) > HALF * PX, t = out ? [158, 152, 116] : [214, 196, 158]; g.fillStyle = `rgb(${t.map(v => v * k | 0)})`; g.beginPath(); g.roundRect(x + 4, i * l + 4, b - 8, l - 8, 12); g.fill(); g.strokeStyle = 'rgba(255,248,220,.35)'; g.lineWidth = 4; g.beginPath(); g.moveTo(x + 14, i * l + 9); g.lineTo(x + b - 14, i * l + 9); g.stroke(); x += b; } }
  for (const c of [-2.6, 2.6]) streaks(g, h, 34, c - 0.7, c + 0.7, 'rgba(110,82,50,.06)', 12, 46); speck(g, w, h, 2600, ['rgba(255,245,215,.35)', 'rgba(110,96,66,.3)'], 1.2, 4);
  grassEdge(g, h, 900, ['#5f8f34', '#7aa93f', '#4d7a2c'], 8.1, 12); grassEdge(g, h, 70, ['#6f9a3c', '#83ab4a'], 0.5, 7); edgeStones(g, h, ['#ffe9a8', '#46bfb4']);
}));
const plankTexture = () => texture(canvas(2048, 1024, (g, w, h) => {
  const n = 24, l = h / n; for (let i = 0; i < n; i++) { const k = 0.84 + rnd() * 0.26, y = i * l; g.fillStyle = `rgb(${[196, 134, 76].map(v => v * k | 0)})`; g.fillRect(0, y, w, l); g.lineWidth = 2; for (let j = 0; j < 9; j++) { g.strokeStyle = rnd() < 0.5 ? 'rgba(110,62,26,.3)' : 'rgba(255,214,160,.25)'; const q = y + 6 + rnd() * (l - 12), x = rnd() * w; g.beginPath(); g.moveTo(x, q); g.lineTo(x + 200 + rnd() * 700, q + (rnd() - 0.5) * 6); g.stroke(); } g.fillStyle = 'rgba(62,32,12,.85)'; g.fillRect(0, y + l - 5, w, 5); g.fillStyle = 'rgba(255,226,176,.35)'; g.fillRect(0, y, w, 3); g.fillStyle = '#5c4632'; for (const x of [-11, -9, -4.5, 0, 4.5, 9, 11]) { g.beginPath(); g.arc(rx(x), y + l / 2, 5, 0, 7); g.fill(); } }
  g.fillStyle = 'rgba(70,36,14,.22)'; g.fillRect(0, 0, rx(-HALF), h); g.fillRect(rx(HALF), 0, w, h);
  for (const e of [-HALF, HALF]) for (let i = 0; i < n; i++) { g.fillStyle = floor(i / 2) % 2 ? '#fff3d6' : '#ff9a3c'; g.fillRect(rx(e) - 17, i * l + 3, 34, l - 8); }
}));
// tileable noise: r = soft detail, g b = slopes for the water
function noiseTexture() {
  const n = 256, H = new Float32Array(n * n), grid = {}, val = (o, i, j) => grid[o * 1e6 + (i % o) * 1e3 + j % o] ??= rnd();
  for (const [o, a] of [[4, 0.3], [8, 0.3], [16, 0.22], [32, 0.14], [64, 0.1]]) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * o, v = y / n * o, i = floor(u), j = floor(v), s = smooth(0, 1, u - i), t = smooth(0, 1, v - j); H[y * n + x] += a * mix(mix(val(o, i, j), val(o, i + 1, j), s), mix(val(o, i, j + 1), val(o, i + 1, j + 1), s), t); }
  const d = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = y * n + x, h = H[k]; d[k * 4] = clamp((h - 0.5) * 1.7 + 0.5, 0, 1) * 255; d[k * 4 + 1] = clamp((H[y * n + (x + 1) % n] - h) * 9 + 0.5, 0, 1) * 255; d[k * 4 + 2] = clamp((H[(y + 1) % n * n + x] - h) * 9 + 0.5, 0, 1) * 255; d[k * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// a standard material with extra lines of shader; vW is the place in the world
function material(opts, uniforms = {}, { vert = '', head = '', color = '', normal = '', glow = '' } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...opts });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = 'varying vec3 vW;\n' + (head.split('//frag')[0] || '') + '\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${vert}\n#ifdef USE_INSTANCING\nvW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;\n#else\nvW=(modelMatrix*vec4(transformed,1.)).xyz;\n#endif`);
    s.fragmentShader = 'varying vec3 vW;\n' + (head.split('//frag')[1] || '') + '\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + color).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + glow);
  }; m.customProgramCacheKey = () => vert + head + color + normal + glow; return m;
}

// ---------- road ----------
const KNOT = LENGTH / 1200;
function rows(a, b) { const out = [a]; for (let i = floor(a / KNOT) + 1; i * KNOT < b - 1e-4; i++) { const s = i * KNOT, fine = (s > HUMPS.s - 2 && s < HUMPS.s + HUMPS.length + 1) || (s > RAMP.s - 1.2 && s < RAMP_END); if (s - out[out.length - 1] > 1e-3) out.push(s); if (fine) for (const f of [1 / 3, 2 / 3]) if (s + f * KNOT < b - 1e-3) out.push(s + f * KNOT); } out.push(b); return out; }
const COLS = [-EDGE - 1, -EDGE, -HALF, -5, -2.5, 0, 2.5, 5, HALF, EDGE, EDGE + 1];
function roadBag(a, b, wood) {
  const g = new Bag(), S = rows(a, b), W = COLS.length;
  for (const s of S) { const t = track(s), sa = max(a, s - 0.35), sb = min(b, s + 0.35), ds = (roadTop(sb) - roadTop(sa)) / (sb - sa), k = 0.93 + 0.14 * noise(s / 9, 3) , n = V(-t.tz * t.bank - t.tx * ds, 1, t.tx * t.bank - t.tz * ds).normalize(); for (const x of COLS) { const q = place(s, x), l = k * (0.95 + 0.1 * noise(s / 5, x / 4 + 9)); g.vert(q, n, [l, l, l], x / SPAN + 0.5, s / VTILE); } }
  for (let r = 0; r + 1 < S.length; r++) for (let c = 0; c + 1 < W; c++) { const k = r * W + c; g.quad(k, k + 1, k + W + 1, k + W); }
  if (wood) { // sides, and the underside
    const D = 0.45, low = (s, x) => { const q = place(s, x); return V(q.x, q.y - (wood === 'ramp' ? (s > RAMP.s && s < RAMP_END ? RAMP.height * ((s - RAMP.s) / RAMP.length) ** 1.3 : 0) + 0.5 : D), q.z); }, top = (s, x) => { const q = place(s, x); return V(q.x, q.y, q.z); }, E = EDGE + 1, dark = [0.72, 0.72, 0.72];
    for (let r = 0; r + 1 < S.length; r++) { const p = S[r], q = S[r + 1], y0 = s => top(s, E).y - low(s, E).y; for (const x of [-E, E]) { const f = [low(p, x), low(q, x), top(q, x), top(p, x)], uv = [[p / 3, 0], [q / 3, 0], [q / 3, y0(q) / VTILE], [p / 3, y0(p) / VTILE]]; if (x > 0) { f.reverse(); uv.reverse(); } g.face(...f, dark, uv); } if (wood === 'bridge') g.face(low(p, E), low(q, E), low(q, -E), low(p, -E), [0.45, 0.42, 0.4], [[1, p / VTILE], [1, q / VTILE], [0, q / VTILE], [0, p / VTILE]]); }
    if (wood === 'ramp') { const N = 8, h = RAMP.height + 0.5; for (let i = 0; i < N; i++) { const x0 = mix(-E, E, i / N), x1 = mix(-E, E, (i + 1) / N); g.face(low(b, x1), low(b, x0), top(b, x0), top(b, x1), [0.85, 0.85, 0.85], [[x1 / SPAN + 0.5, 0], [x0 / SPAN + 0.5, 0], [x0 / SPAN + 0.5, h / VTILE], [x1 / SPAN + 0.5, h / VTILE]]); } }
  }
  return g;
}

// ---------- colours of the land ----------
function groundColor(x, y, z, ny) {
  const n = noise(x / 17, z / 17), f = noise(x / 5 + 40, z / 5), v = hypot(x - VOLCANO.x, z - VOLCANO.z) / VOLCANO.r;
  let c = mix3(mix3(rgb('#558f30'), rgb('#7fb343'), n), rgb('#4b8a35'), f * 0.45);
  const rock = mix3(rgb('#a98a66'), rgb('#c9ab80'), f); c = mix3(c, rock, smooth(0.8, 0.66, ny + (n - 0.5) * 0.1));
  c = mix3(c, mix3(rgb('#f0d59a'), rgb('#e6c380'), n), smooth(0.3, -0.7, y - 3.1 - n * 1.6 - 1.7 * smooth(100, 135, z)));
  if (v < 1.15) { c = mix3(c, mix3(rgb('#8a5f4c'), rgb('#6d4a44'), f), smooth(0.85, 0.55, v + (n - 0.5) * 0.3)); c = mix3(c, rgb('#ff8f3a'), smooth(0.13, 0.07, v) * 0.8); }
  return c;
}

export async function makeIsland(renderer, onProgress = () => {}) {
  seed = 7; const group = new THREE.Group(), uT = { value: 0 }, tick = async p => { onProgress(p); await new Promise(r => setTimeout(r, 0)); };
  const mesh = (geo, mat, { cast = false, receive = true, name = '' } = {}) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; m.name = name; m.matrixAutoUpdate = false; group.add(m); return m; };
  const noiseMap = noiseTexture(), uN = { value: noiseMap }; await tick(0.05);

  // ---------- road ----------
  const road = map => new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.95 }), sand = road(sandTexture()); await tick(0.12); const stone = road(stoneTexture()), wood = road(plankTexture()); await tick(0.18);
  for (const [a, b] of [[0, TEMPLE[0]], [TEMPLE[1], RAMP.s], [RAMP_END, BRIDGE[0]], [BRIDGE[1], LENGTH]]) { const n = Math.ceil((b - a) / 190); for (let i = 0; i < n; i++) mesh(roadBag(mix(a, b, i / n), mix(a, b, (i + 1) / n)).geo(), sand, { name: 'road' }); }
  mesh(roadBag(...TEMPLE).geo(), stone, { name: 'road temple' }); mesh(roadBag(...BRIDGE, 'bridge').geo(), wood, { cast: true, name: 'road bridge' }); mesh(roadBag(RAMP.s, RAMP_END - 1e-4, 'ramp').geo(), wood, { cast: true, name: 'ramp' });
  await tick(0.25);

  // ---------- land: an even grid near the track, wide outside, and a strip along both sides of the road that fits it exactly ----------
  const line = (a, b, c, d, fine, wide) => { const o = []; for (let v = a; v < b; v += wide) o.push(v); for (let v = b; v < c; v += fine) o.push(v); for (let v = c; v <= d + 1; v += wide) o.push(v); return o; };
  const X = line(-362, -262, 206, 296, 4, 10), Z = line(-650, -210, 214, 254, 4, 10), nx = X.length, tiles = [0, 1, 2, 3].map(() => new Bag()), H = new Float32Array(nx * Z.length);
  const normalAt = (x, z, y, e = 1.2) => V(y - ground(x + e, z), e, y - ground(x, z + e)).normalize();
  { const P = [], ids = tiles.map(() => new Map());
    for (let j = 0; j < Z.length; j++) { for (let i = 0; i < nx; i++) { const x = X[i], z = Z[j], y = ground(x, z), n = nearest(x, z), nn = y < -8.6 ? V(0, 1, 0) : normalAt(x, z, y); H[j * nx + i] = y; P.push([V(x, y - 1.2 * smooth(EDGE + 4.5, EDGE + 1.5, n.dist), z), nn, y < -8.6 ? [0.5, 0.5, 0.4] : groundColor(x, y, z, nn.y)]); } if (j % 40 === 0) await tick(0.25 + 0.2 * j / Z.length); }
    for (let j = 0; j + 1 < Z.length; j++) for (let i = 0; i + 1 < nx; i++) { const k = [j * nx + i, (j + 1) * nx + i, (j + 1) * nx + i + 1, j * nx + i + 1]; if (k.every(q => H[q] < -7)) continue; const t = (X[i] > -30 ? 1 : 0) + (Z[j] > 0 ? 2 : 0), b = tiles[t], v = k.map(q => { if (!ids[t].has(q)) ids[t].set(q, b.vert(P[q][0], P[q][1], P[q][2], X[q % nx] / 9, Z[floor(q / nx)] / 9)); return ids[t].get(q); }); b.quad(...v); } }
  { const off = [0.8, 1.6, 3, 5, 7.5], bot = [0.06, 0, 0, 0, -0.5];
    for (const [a, b] of [[0, RAMP_END], [RAMP_END, BRIDGE[0] + 1.5], [BRIDGE[1] - 1.5, LENGTH]]) for (const sd of [-1, 1]) { const S = rows(a, b).filter((s, i, all) => i % 2 === 0 || i === all.length - 1 || s > HUMPS.s && s < HUMPS.s + 41); let last = null, tile = null;
      for (const s of S) { const p = track(s), t = (p.x > -30 ? 1 : 0) + (p.z > 0 ? 2 : 0), ring = off.map((o, i) => { const x = p.x - p.tz * sd * (EDGE + o), z = p.z + p.tx * sd * (EDGE + o), y = i === 0 ? roadTop(s, sd * (EDGE + o)) - 0.06 - (s < RAMP_END && s > RAMP.s ? roadTop(s) - p.y : 0) : ground(x, z) + bot[i], n = normalAt(x, z, ground(x, z)); return [V(x, y, z), n, groundColor(x, y, z, n.y), x / 9, z / 9]; });
        const put = (bag, r) => r.map(v => bag.vert(...v)); if (last) { const bag = tiles[t], A = tile === t && last.k ? last.k : put(bag, last.r), B = put(bag, ring); for (let i = 0; i + 1 < off.length; i++) sd > 0 ? bag.quad(A[i], A[i + 1], B[i + 1], B[i]) : bag.quad(A[i + 1], A[i], B[i], B[i + 1]); last = { r: ring, k: B }; } else last = { r: ring, k: null }; tile = t; } } }
  const landMat = material({ vertexColors: true, roughness: 0.96 }, { uN }, { head: '//frag\nuniform sampler2D uN;', color: 'float d1=texture2D(uN,vW.xz*.11).r,d2=texture2D(uN,vW.xz*.023+.3).r;diffuseColor.rgb*=.62+.5*d1+.26*d2;' });
  tiles.forEach((b, i) => mesh(b.geo(), landMat, { name: 'land' + i })); await tick(0.5);

  // ---------- sea and lagoon ----------
  const hx = 300, hz = 380, R = [-362, -650, 660, 910], depth = new Uint8Array(hx * hz); for (let j = 0; j < hz; j++) { for (let i = 0; i < hx; i++) { const x = R[0] + (i + 0.5) / hx * R[2], z = R[1] + (j + 0.5) / hz * R[3]; depth[j * hx + i] = clamp((3 - groundOr(x, z)) / 12, 0, 1) * 255; } if (j % 60 === 0) await tick(0.5 + 0.12 * j / hz); }
  function groundOr(x, z) { const l = land(x, z); return l < -5 && nearest(x, z).dist > 40 ? l : groundY(x, z); }
  const depthMap = new THREE.DataTexture(depth, hx, hz, THREE.RedFormat); depthMap.minFilter = depthMap.magFilter = THREE.LinearFilter; depthMap.unpackAlignment = 1; depthMap.needsUpdate = true;
  const seaMat = material({ color: 0xffffff, roughness: 0.16 }, { uN, uT, uD: { value: depthMap }, uR: { value: new THREE.Vector4(...R) } }, {
    head: '//frag\nuniform sampler2D uN,uD;uniform float uT;uniform vec4 uR;',
    color: `vec2 q=(vW.xz-uR.xy)/uR.zw;float d=9.;if(q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.)d=texture2D(uD,q).r*12.-3.;
      float fn=texture2D(uN,vW.xz*.06+vec2(uT*.012,0.)).r,fm=texture2D(uN,vW.xz*.21-vec2(0.,uT*.02)).r;
      vec3 w=mix(vec3(.38,.86,.74),vec3(.035,.52,.6),smoothstep(0.,3.6,d));w=mix(w,vec3(.012,.24,.5),smoothstep(3.5,9.,d+fn*1.5-.7));w*=.86+.28*fn;
      float wave=d-.55-.4*sin(uT*.9+fn*7.),foam=smoothstep(.34,.1,d-.15+fm*.3)+smoothstep(.3,.0,abs(wave))*smoothstep(.42,.6,fm)*step(d,3.);foam+=smoothstep(.66,.8,fm*fn*1.75)*.35*smoothstep(400.,60.,length(vW-cameraPosition));
      diffuseColor.rgb=mix(w,vec3(.95,.98,.97),clamp(foam,0.,1.));`,
    normal: 'vec2 g1=texture2D(uN,vW.xz*.045+vec2(uT*.014,uT*.008)).gb+texture2D(uN,vW.xz*.12+vec2(-uT*.02,uT*.017)).gb-1.;normal=normalize((viewMatrix*vec4(normalize(vec3(g1.x*.75,1.,g1.y*.75)*vec3(1.,1.,1.)),0.)).xyz);' });
  { const g = new THREE.CircleGeometry(3200, 48); g.rotateX(-PI / 2); mesh(g, seaMat, { name: 'sea' }); }

  // ---------- everything solid beside the road, in 12 parts along the lap ----------
  const parts = Array.from({ length: 12 }, () => new Bag()), part = s => parts[floor(wrap(s) / LENGTH * 12) % 12];
  // a closed outline [outward, up] drawn along the road from s0 to s1 at the barrier line
  function extrude(s0, s1, sd, outline, col, { steps = 1, caps = true, sag = 0, grow = null } = {}) {
    const b = part((s0 + s1) / 2), n = outline.length, cx = outline.reduce((a, p) => a + p[0], 0) / n, cy = outline.reduce((a, p) => a + p[1], 0) / n; let prev = null; const at = (s, o, u) => { const q = place(s, sd * (EDGE + o), u); return V(q.x, q.y, q.z); };
    for (let k = 0; k <= steps; k++) { const f = k / steps, s = mix(s0, s1, f), t = track(s), dy = -sag * 4 * f * (1 - f), r = []; for (let i = 0; i < n; i++) { const [o, u] = outline[i], l = hypot(o - cx, u - cy), no = (o - cx) / l, nu = (u - cy) / l; r.push(b.vert(at(s, o, u + dy), V(-t.tz * sd * no, nu, t.tx * sd * no), col)); }
      if (prev) for (let i = 0; i < n; i++) { const j = (i + 1) % n; sd > 0 ? b.quad(prev[i], r[i], r[j], prev[j]) : b.quad(prev[j], r[j], r[i], prev[i]); } prev = r;
      if (caps && (k === 0 || k === steps)) { const e = k ? 1 : -1, nn = V(t.tx * e, 0, t.tz * e), c = [col[0] * 0.8 + 0.12, col[1] * 0.8 + 0.1, col[2] * 0.8 + 0.06], v = outline.map(([o, u]) => b.vert(at(s, o, u + dy), nn, c)); for (let i = 1; i + 1 < n; i++) (e * sd > 0) ? b.i.push(v[0], v[i + 1], v[i]) : b.i.push(v[0], v[i], v[i + 1]); } }
  }
  const ring = (o, u, r, n = 8) => Array.from({ length: n }, (_, i) => { const a = -i / n * 2 * PI + PI; return [o + cos(a) * r, u + sin(a) * r]; }).reverse();
  const kindAt = s => within(s, ...BRIDGE) ? 'rope' : within(s, ...TEMPLE) ? 'wall' : abs(curveAt(s)) > 0.0125 ? 'tyre' : 'log';
  const cuts = [BRIDGE[0], BRIDGE[1], TEMPLE[0], TEMPLE[1], RAMP.s, RAMP_END, LENGTH].sort((a, b) => a - b), tyre = [rgb('#f0503c'), rgb('#fff2de')], sea = ['#ffffff', '#ff6a55', '#ffffff', '#23b3c6'].map(rgb), jungle = ['#ffd042', '#f27b2c', '#fff3d8', '#4fb35a'].map(rgb), bark = rgb('#8a5a34'), rope = rgb('#f1d9a0');
  function tyres(s, sd, i) { // the half of a stack of three that shows, plus its top
    const b = part(s), t = track(s), o0 = 0.42, col = tyre[floor(i / 2) % 2], prof = [[0.34, -0.12], [0.42, 0.11], [0.35, 0.27], [0.42, 0.43], [0.35, 0.58], [0.42, 0.75], [0.3, 0.9]], N = 6; let prev = null, tops = [];
    prof.forEach(([r, u], k) => { const row = []; for (let j = 0; j <= N; j++) { const a = mix(-0.62, 0.62, j / N) * PI, o = o0 - cos(a) * r, along = sin(a) * r, p = place(s, sd * (EDGE + o), u), nu = k === prof.length - 1 ? 0.8 : 0; const groove = k === 2 || k === 4 ? 0.42 : k === 0 ? 0.6 : 1; row.push(b.vert(V(p.x + t.tx * along, p.y, p.z + t.tz * along), V(t.tz * sd * cos(a) + t.tx * sin(a), nu, -t.tx * sd * cos(a) + t.tz * sin(a)).normalize(), [col[0] * groove, col[1] * groove, col[2] * groove])); } if (prev) for (let j = 0; j < N; j++) sd > 0 ? b.quad(prev[j + 1], prev[j], row[j], row[j + 1]) : b.quad(prev[j], prev[j + 1], row[j + 1], row[j]); prev = row; });
    const c = place(s, sd * (EDGE + o0), 0.84), dark = rgb('#4a3b44'), m = b.vert(V(c.x, c.y, c.z), V(0, 1, 0), dark), e = b.p.length / 3 - 1 - (N + 1); for (let j = 0; j <= N; j++) { const k = (e + j) * 3; tops.push(b.vert(V(b.p[k], b.p[k + 1], b.p[k + 2]), V(0, 1, 0), dark)); } for (let j = 0; j < N; j++) sd > 0 ? b.i.push(m, tops[j + 1], tops[j]) : b.i.push(m, tops[j], tops[j + 1]);
  }
  for (const sd of [-1, 1]) { let s = 0, i = 0; while (s < LENGTH - 0.05) {
    const kind = kindAt(s + 0.4), cut = cuts.find(c => c > s + 0.02), size = { rope: 2.98, wall: 1.7, tyre: 0.85, log: 2.13 }[kind]; let e = s + size; if (e > cut - size * 0.45) e = cut; const e1 = e === RAMP_END ? e - 1e-3 : e; i++;
    if (kind === 'tyre') tyres((s + e1) / 2, sd, i);
    else if (kind === 'log') { const pal = wrap(s + 170) < 400 ? sea : jungle; extrude(s, e1, sd, ring(0.23, 0.18, 0.23), pal[i % 4]); extrude(s, e1, sd, ring(0.23, 0.66, 0.23), pal[(i + 1) % 4]); if (i % 2) extrude(s - 0.13, s + 0.13, sd, [[0.4, -0.5], [0.66, -0.5], [0.66, 1.05], [0.4, 1.05]].reverse(), bark); }
    else if (kind === 'wall') { const k = 0.84 + rnd() * 0.24, h = 0.86 + rnd() * 0.16; extrude(s + 0.02, e1 - 0.02, sd, [[0, -0.3], [0, h - 0.07], [0.07, h], [0.6, h], [0.62, -0.3]], rgb('#c9b98f').map(v => v * k)); if (rnd() < 0.5) extrude(s + 0.1, e1 - 0.3, sd, [[0.09, h - 0.04], [0.12, h + 0.06], [0.5, h + 0.06], [0.58, h - 0.04]], rgb('#6fa23c')); }
    else { extrude(s - 0.12, s + 0.12, sd, [[0, -0.3], [0, 0.95], [0.24, 0.95], [0.24, -0.3]], bark); extrude(s - 0.15, s + 0.15, sd, [[-0.0, 0.95], [0.03, 1.12], [0.21, 1.12], [0.26, 0.95]], tyre[i % 2]); extrude(s, e1, sd, ring(0.12, 0.84, 0.075, 6), rope, { steps: 5, sag: 0.12, caps: false }); extrude(s, e1, sd, ring(0.12, 0.5, 0.06, 6), rope, { steps: 5, sag: 0.09, caps: false }); extrude(s, e1, sd, [[0.03, 0], [0.03, 0.24], [0.15, 0.24], [0.15, 0]], sea[i % 2 ? 3 : 0], { caps: false }); }
    s = e; } }
  await tick(0.68);
  const put = (s, m, geo, trs, col) => part(s).add(geo, m.clone().multiply(trs), col);
  // arrow signs on the outside of sharp corners
  for (let s = 6; s < LENGTH; s += 1) { const c = curveAt(s); if (abs(c) < 0.0155 || within(s, BRIDGE[0] - 6, BRIDGE[1] + 6) || within(s, TEMPLE[0] - 4, TEMPLE[1] + 4) || within(s, RAMP.s - 3, RAMP_END + 3)) continue;
    const dir = Math.sign(c), m = frame(s, -dir * (EDGE + 2.5)).multiply(TRS(0, 0, 0, 1, 1, 1, 0, -dir * -0.35, 0)), b = part(s), red = rgb('#e8402f'), P = (x, y) => V(x, y, 0.09).applyMatrix4(m);
    for (const x of [-1, 1]) put(s, m, CYL, TRS(x, 0.3, -0.1, 0.09, 3.4, 0.09), bark); put(s, m, BOX, TRS(0, 1.95, 0, 3.1, 1.5, 0.12), rgb('#fff6e0')); put(s, m, BOX, TRS(0, 1.95, -0.02, 3.34, 1.74, 0.1), rgb('#e8402f'));
    for (const x of [-0.95, 0, 0.95]) for (const u of [-1, 1]) { const q = [P(x - 0.42 * dir, 1.95 + u * 0.58), P(x + 0.02 * dir, 1.95 + u * 0.58), P(x + 0.44 * dir, 1.95), P(x, 1.95)]; if (u * dir > 0) q.reverse(); b.face(...q, red); }
    s += 9; }
  // start gantry
  { const m = frame(0), F = (geo, trs, c) => put(1, m, geo, trs, c), white = rgb('#ffffff'), ink = rgb('#2d3150');
    for (const x of [-1, 1]) { F(CYL, TRS(x * (EDGE + 1.6), 3.1, 0, 0.5, 9, 0.5), rgb('#ff6a55')); for (let i = 0; i < 4; i++) F(CYL, TRS(x * (EDGE + 1.6), 0.6 + i * 1.7, 0, 0.53, 0.8, 0.53), white); F(BALL, TRS(x * (EDGE + 1.6), 8.6, 0, 1.0, 1.0, 1.0), rgb('#ffd042')); F(CYL, TRS(x * (EDGE + 1.6), 0.1, 0, 0.8, 0.8, 0.8), rgb('#c9b98f')); }
    F(BOX, TRS(0, 7.35, 0, 24.4, 1.5, 0.5), rgb('#23b3c6')); for (let i = 0; i < 27; i++) for (const r of [0, 1]) F(BOX, TRS((i - 13) * 0.9, 6.42 - r * 0.3 + 0.15, 0, 0.9, 0.3, 0.56), (i + r) % 2 ? white : ink); }
  // stand with a striped roof on the land side of the start straight
  const seats = []; { const s0 = 26, m = frame(s0, 0), F = (geo, trs, c) => put(s0, m, geo, trs, c), pal = ['#ff6a55', '#fff6e0'].map(rgb);
    for (let r = 0; r < 4; r++) { F(BOX, TRS(-(EDGE + 4.2 + r * 1.5), -0.9 + r * 0.45, 0, 1.5, 3 + r * 0.9, 34), rgb(r % 2 ? '#d9a15e' : '#c98a49')); F(BOX, TRS(-(EDGE + 3.5 + r * 1.5), 0.42 + r * 0.9, 0, 0.12, 0.3, 34.05), rgb('#23b3c6')); for (let i = 0; i < 17; i++) if (rnd() < 0.86) { const q = V(-(EDGE + 4.25 + r * 1.5), 0.6 + r * 0.9, (i - 8) * 1.92 + (rnd() - 0.5) * 0.5).applyMatrix4(m); seats.push(q); } }
    F(BOX, TRS(-(EDGE + 9.7), 2.6, 0, 0.3, 8, 34), rgb('#b97a40')); for (let i = 0; i < 17; i++) F(BOX, TRS(-(EDGE + 6.2), 7.45, (i - 8) * 2.04, 8.2, 0.2, 2.04, 0, 0, -0.16), pal[i % 2]); for (const z of [-16.6, -5.5, 5.5, 16.6]) F(CYL, TRS(-(EDGE + 3), 3, z, 0.14, 10, 0.14), rgb('#fff6e0')); }
  // temple: gates at both ends, columns and bits of wall between
  { const st = [rgb('#cbbb90'), rgb('#b9a87d'), rgb('#dccfa6')], moss = rgb('#6fa23c'), gold = rgb('#ffc53d'), teal = rgb('#38b8ab');
    for (const s of [TEMPLE[0] + 1.2, TEMPLE[1] - 1.2]) { const m = frame(s), F = (geo, trs, c) => put(s, m, geo, trs, c);
      for (const x of [-1, 1]) { for (let i = 0; i < 6; i++) F(BOX, TRS(x * (EDGE + 2.3), -2 + i * 1.8, 0, 2.9 - i * 0.1, 1.76, 2.9 - i * 0.1), st[i % 3]); F(BOX, TRS(x * (EDGE + 2.3), 4.5, 0, 1.5, 1.5, 2.86, 0, 0, PI / 4), teal); F(BOX, TRS(x * (EDGE + 2.3), 4.5, 0, 0.8, 0.8, 2.95, 0, 0, PI / 4), gold); }
      F(BOX, TRS(0, 8.7, 0, 30, 1.5, 2.6), st[2]); F(BOX, TRS(0, 9.65, 0, 28, 0.35, 3), teal); F(BOX, TRS(0, 10.4, 0, 14, 1.2, 2.2), st[0]); F(BOX, TRS(0, 11.4, 0, 8, 0.9, 1.9), st[1]); F(CYL, TRS(0, 9.6, 0, 1.6, 3.2, 1.6, PI / 2), gold); F(CYL, TRS(0, 9.6, 0, 1.05, 3.35, 1.05, PI / 2), rgb('#ff8a4a')); for (const x of [-9, -4, 5, 10]) F(BOX, TRS(x, 9.5, 0, 1.6, 0.14, 3.1), moss); }
    for (let s = TEMPLE[0] + 9; s < TEMPLE[1] - 6; s += 9) for (const sd of [-1, 1]) { const m = frame(s, sd * (EDGE + 2.5)), F = (geo, trs, c) => put(s, m, geo, trs, c), n = 1 + floor(rnd() * 5); F(BOX, TRS(0, -0.6, 0, 1.9, 2.2, 1.9), st[1]); for (let i = 0; i < n; i++) F(CYL, TRS((rnd() - 0.5) * 0.06, 1.1 + i * 1.2, 0, 0.72, 1.18, 0.72, 0, rnd(), 0), st[i % 3]); if (n === 5) { F(BOX, TRS(0, 7.25, 0, 2, 0.5, 2), st[2]); F(BALL, TRS(0, 7.9, 0, 0.6, 0.6, 0.6), gold); } else F(CYL, TRS(0, 0.56 + n * 1.2, 0, 0.6, 0.1, 0.6), moss);
      const w = frame(s + 4.5, sd * (EDGE + 5)); if (rnd() < 0.75) for (let i = 0; i < 3; i++) put(s, w, BOX, TRS(0, -0.6 + 0, (i - 1) * 1.9, 0.9, 2.6 + rnd() * 3.4, 1.86), pick(st)); } }
  // bridge: stone ends, posts down into the lagoon, long ropes
  { const [a, b] = BRIDGE, wd = rgb('#9a6538'), dk = rgb('#7c4d2a'), st = rgb('#b3a27c'), at = (s, x, u) => { const q = place(s, x, u); return V(q.x, q.y, q.z); }, bar = (s, p, q, r, c) => part(s).add(CYL, between(p, q, r), c);
    for (const [s, d] of [[a, 1], [b, -1]]) { const m = frame(s); for (let i = 0; i < 6; i++) put(s, m, BOX, TRS(0, -1.6 - i * 2.4, -d * (0.4 + i * 0.3) + 0, 25.5 + i * 0.6, 2.38, 3), st.map(v => v * (0.9 + 0.12 * (i % 2)))); }
    const N = 5, S = Array.from({ length: N + 1 }, (_, i) => mix(a + 0.6, b - 0.6, i / N)); S.forEach((s, i) => { const end = i === 0 || i === N; for (const sd of [-1, 1]) { const x = sd * (EDGE + 0.72), top = 4.6, foot = end ? at(s, x, -3) : V(at(s, x + sd * 1.6, 0).x, -7, at(s, x + sd * 1.6, 0).z); bar(s, foot, at(s, x, -0.3), 0.36, dk); bar(s, at(s, x, -0.4), at(s, x, top), 0.26, wd); part(s).add(BALL, TRS(...at(s, x, top + 0.15).toArray(), 0.42, 0.42, 0.42), tyre[i % 2]);
        if (i < N) for (let k = 0; k < 8; k++) { const h = f => 1.7 + (top - 0.3 - 1.7) * (2 * f - 1) ** 2, p = k / 8, q = (k + 1) / 8, e = S[i + 1]; bar(mix(s, e, p), at(mix(s, e, p), x, h(p)), at(mix(s, e, q), x, h(q)), 0.09, rope); if (k) bar(mix(s, e, p), at(mix(s, e, p), x, h(p)), at(mix(s, e, p), x, -0.1), 0.035, rope); } }
      if (!end) { bar(s, at(s, -EDGE - 1.6, -0.75), at(s, EDGE + 1.6, -0.75), 0.3, dk); bar(s, at(s, -EDGE - 1.6, -1), at(s, EDGE + 2, -11), 0.17, wd); bar(s, at(s, EDGE + 1.6, -1), at(s, -EDGE - 2, -11), 0.17, wd); bar(s, at(s, -EDGE - 2.2, -8.5), at(s, EDGE + 2.2, -8.5), 0.22, dk); } }); }
  // rock cliff behind the waterfall
  const fallDir = Math.atan2(FALLS.z - LAGOON.z, FALLS.x - LAGOON.x), prof = [[26, -7], [28.5, -1], [29.6, 3], [30, 7], [31, 11], [31.4, 15], [32.4, 18.6], [34.5, 20.4], [39, 20.7], [46, 20.2], [50, 18]]; const cliff = (a, k) => { const [l, y] = prof[k], w = abs(a) / 0.62, d = (noise(a * 9 + 20, y / 3.4) - 0.5) * 3.2 * smooth(0.06, 0.16, abs(a)) + smooth(0.6, 1, w) * 4; return V(LAGOON.x + cos(fallDir + a) * (l + d), y - (k > 5 ? smooth(0.5, 1, w) * 2.6 : 0) + (k > 6 && k < 10 ? smooth(0.05, 0.2, abs(a)) * smooth(1, 0.5, w) * 1.6 : 0), LAGOON.z + sin(fallDir + a) * (l + d)); };
  { const n = 26, bag = part((BRIDGE[0] + BRIDGE[1]) / 2); for (let i = 0; i < n; i++) for (let k = 0; k + 1 < prof.length; k++) { const a = mix(-0.62, 0.62, i / n), b = mix(-0.62, 0.62, (i + 1) / n), c = mix3(rgb('#a98a66'), rgb('#cdb186'), noise(i * 0.7, k * 0.9)); bag.face(cliff(a, k), cliff(b, k), cliff(b, k + 1), cliff(a, k + 1), k > 6 ? mix3(rgb('#6fa53a'), rgb('#86bd48'), noise(i, k)) : c); } }
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }); parts.forEach((b, i) => mesh(b.geo(), solid, { cast: true, name: 'solid' + i })); await tick(0.78);

  // waterfall
  { const g = new Bag(), dir = V(cos(fallDir), 0, sin(fallDir)), side = V(-dir.z, 0, dir.x), path = [[45, 20.5], [40, 20.95], [35, 20.85], [31.6, 20.6], [30.2, 19.3], [29.3, 16], [28.6, 11], [28.1, 5], [27.8, -0.4]]; let v = 0; path.forEach(([l, y], k) => { if (k) v += hypot(l - path[k - 1][0], y - path[k - 1][1]); for (let i = 0; i <= 8; i++) { const x = (i / 8 - 0.5) * (6 + k * 0.35), p = V(LAGOON.x, y, LAGOON.z).addScaledVector(dir, l - 0.5 * cos((i / 8 - 0.5) * PI)).addScaledVector(side, x); g.vert(p, V(-dir.x * (k > 3 ? 1 : 0), k > 3 ? 0.35 : 1, -dir.z * (k > 3 ? 1 : 0)).normalize(), [1, 1, 1], i / 8, v); } }); for (let k = 0; k + 1 < path.length; k++) for (let i = 0; i < 8; i++) { const a = k * 9 + i; g.quad(a + 1, a, a + 9, a + 10); }
    mesh(g.geo(), material({ side: THREE.DoubleSide, roughness: 0.4 }, { uN, uT }, { head: 'varying vec2 vQ;//frag\nvarying vec2 vQ;uniform sampler2D uN;uniform float uT;', vert: 'vQ=uv;', color: 'float a=texture2D(uN,vec2(vQ.x*.9,vQ.y*.022-uT*.26)).r,b=texture2D(uN,vec2(vQ.x*2.1+.4,vQ.y*.05-uT*.5)).r,e=abs(vQ.x-.5)*2.;if(e>.86+a*.22-.05)discard;diffuseColor.rgb=mix(vec3(.3,.78,.86),vec3(.97),clamp(smoothstep(.42,.7,a*.6+b*.45)+smoothstep(.62,.95,e)*.8+smoothstep(17.,37.,vQ.y)*.35,0.,1.));', glow: 'totalEmissiveRadiance+=diffuseColor.rgb*.06;' }), { receive: false, name: 'waterfall' }); }
  const PUFF = new THREE.IcosahedronGeometry(1, 2), puffMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.22 });
  const spray = new THREE.InstancedMesh(PUFF, puffMat, 14); spray.frustumCulled = false; spray.name = 'spray'; group.add(spray); const foot = V(LAGOON.x + cos(fallDir) * 27.4, 0, LAGOON.z + sin(fallDir) * 27.4);

  // ---------- paint on the road: chequered line, grid slots, turbo pads ----------
  { const g = new Bag(), rect = (s0, s1, x0, x1, c, up = 0.012) => { const n = Math.ceil(abs(s1 - s0) / 0.6), v = []; for (let k = 0; k <= n; k++) for (const x of [x0, x1]) { const q = place(mix(s0, s1, k / n), x, up); v.push(g.vert(V(q.x, q.y, q.z), V(0, 1, 0), c)); } for (let k = 0; k < n; k++) g.quad(v[k * 2], v[k * 2 + 1], v[k * 2 + 3], v[k * 2 + 2]); }, white = rgb('#fffdf4'), ink = rgb('#2b2b3a');
    for (let i = 0; i < 16; i++) for (let r = 0; r < 3; r++) rect(-0.9 + r * 0.8, -0.1 + r * 0.8, -7.2 + i * 0.9, -6.3 + i * 0.9, (i + r) % 2 ? white : ink);
    for (const s of [-6, -12, -18]) for (const x of [-2.6, 2.6]) { const c = s === -6 ? rgb('#ffd042') : white; rect(s + 1.35, s + 1.55, x - 1.1, x + 1.1, c); for (const e of [-1, 1]) rect(s - 0.6, s + 1.35, x + e * 1.1 - 0.1, x + e * 1.1 + 0.1, c); }
    for (let k = 0; k < HUMPS.count; k++) for (let i = 0; i < 10; i++) rect(HUMPS.s + (k + 0.5) * HUMPS.length / HUMPS.count - 0.5, HUMPS.s + (k + 0.5) * HUMPS.length / HUMPS.count + 0.5, -7.2 + i * 1.44, -6.24 + i * 1.44, i % 2 ? white : rgb('#ffd042'));
    for (const u of [1.2, 3.8, 6.4]) for (const sd of [-1, 1]) for (let i = 0; i < 6; i++) { const e = 0.5, p = [[u + (5 - i) * 0.22, i * e], [u + (4 - i) * 0.22, (i + 1) * e], [u + 0.9 + (4 - i) * 0.22, (i + 1) * e], [u + 0.9 + (5 - i) * 0.22, i * e]].map(([s, x]) => { const q = place(RAMP.s + s, sd * x, 0.015); return g.vert(V(q.x, q.y, q.z), V(0, 1, 0), rgb('#ffd042')); }); sd > 0 ? g.quad(p[0], p[1], p[2], p[3]) : g.quad(p[3], p[2], p[1], p[0]); }
    mesh(g.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { name: 'paint' }); }
  { const g = new Bag(); for (const p of PADS) { const S = [p.s - 2.5, ...rows(p.s - 2.5, p.s + 2.5).slice(1)], v = []; for (const s of S) for (const x of [-1.5, 0, 1.5]) { const q = place(s, p.x + x, 0.02); v.push(g.vert(V(q.x, q.y, q.z), V(0, 1, 0), [1, 1, 1], x, s - p.s)); } for (let k = 0; k + 1 < S.length; k++) for (const c of [0, 1]) g.quad(v[k * 3 + c], v[k * 3 + c + 1], v[k * 3 + c + 4], v[k * 3 + c + 3]); }
    mesh(g.geo(), material({ roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }, { uT }, { head: 'varying vec2 vQ;//frag\nvarying vec2 vQ;uniform float uT;', vert: 'vQ=uv;', color: `float f=(vQ.y+abs(vQ.x)*.75)*.8-uT*2.4,k=fract(f),aa=fwidth(vQ.y)*.8+.02,ch=smoothstep(0.,aa,k)*smoothstep(.5+aa,.5,k);vec2 r=abs(vQ)-vec2(1.28,2.28);float rim=smoothstep(-.02,.03,max(r.x,r.y));ch*=1.-rim;diffuseColor.rgb=mix(mix(vec3(.03,.1,.32),vec3(.05,.75,1.),ch),vec3(1.,.5,.04),rim);`, glow: 'totalEmissiveRadiance+=vec3(.05,1.,1.5)*ch+vec3(.9,.36,.02)*rim;' }), { name: 'turbo' }); }
  // the name on the gantry, both sides
  { const map = texture(canvas(1536, 96, (g, w, h) => { g.fillStyle = '#23b3c6'; g.fillRect(0, 0, w, h); g.font = '900 78px "Arial Rounded MT Bold", "Baloo 2", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 14; g.strokeStyle = '#2d3150'; g.strokeText('COCONUT  KARTS', w / 2, h / 2 + 5); g.fillStyle = '#ffd042'; g.fillText('COCONUT  KARTS', w / 2, h / 2 + 5); }), false), b = new Bag(), m = frame(0), P = (x, y, z) => V(x, y, z).applyMatrix4(m); b.face(P(-11.5, 6.65, 0.27), P(11.5, 6.65, 0.27), P(11.5, 8.05, 0.27), P(-11.5, 8.05, 0.27), [1, 1, 1]); b.face(P(11.5, 6.65, -0.27), P(-11.5, 6.65, -0.27), P(-11.5, 8.05, -0.27), P(11.5, 8.05, -0.27), [1, 1, 1]); mesh(b.geo(), new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.45 }), { name: 'name' }); }
  await tick(0.84);

  // ---------- animals that cheer ----------
  { const g = new Bag(), kind = [], put = (n, geo, trs, c) => { g.add(geo, trs, c); while (kind.length < g.p.length / 3) kind.push(n); }, B = new THREE.SphereGeometry(1, 8, 5), S = new THREE.OctahedronGeometry(1.1, 0), fur = [1, 1, 1], light = [1.5, 1.45, 1.35], ink = [0.05, 0.04, 0.05];
    put(0, B, TRS(0, 0.42, 0, 0.36, 0.44, 0.32), fur); put(0, B, TRS(0, 0.4, 0.09, 0.26, 0.32, 0.26), light); put(0, B, TRS(0, 1.02, 0, 0.36, 0.33, 0.33), fur); put(0, B, TRS(0, 0.94, 0.26, 0.17, 0.12, 0.12), light); put(0, S, TRS(0, 0.99, 0.37, 0.055, 0.04, 0.04), ink);
    for (const e of [-1, 1]) { put(0, S, TRS(e * 0.14, 1.09, 0.28, 0.05, 0.07, 0.04), ink); put(0, S, TRS(e * 0.42, 0.9, 0.05, 0.1, 0.3, 0.1, 0, 0, -e * 0.45), fur); put(0, S, TRS(e * 0.17, 0.04, 0.12, 0.13, 0.09, 0.19), fur); put(1, S, TRS(e * 0.27, 1.31, 0, 0.13, 0.13, 0.07), fur); put(2, S, TRS(e * 0.13, 1.56, -0.02, 0.08, 0.32, 0.06, 0, 0, -e * 0.14), fur); put(3, S, TRS(e * 0.22, 1.32, 0, 0.13, 0.24, 0.08, 0, 0, -e * 0.25), fur); }
    const geo = g.geo(); geo.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(kind), 1)); const n = seats.length; geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(seats.map(() => 1 + floor(rnd() * 3))), 1));
    const m = new THREE.InstancedMesh(geo, material({ vertexColors: true, roughness: 0.85 }, { uT }, { head: 'attribute float aPart,aKind;uniform float uT;//frag\n', vert: 'if(aPart>.5&&abs(aPart-aKind)>.5)transformed*=0.;float ph=float(gl_InstanceID)*1.7;transformed.y+=abs(sin(uT*(4.+mod(ph,2.))+ph))*.22;transformed.x+=sin(uT*3.+ph)*.05*position.y;' }), n), t = track(26), face = Math.atan2(-t.tz, t.tx); seats.forEach((p, i) => { m.setMatrixAt(i, TRS(p.x, p.y, p.z, 1.15, 1.15, 1.15, 0, face + (rnd() - 0.5) * 0.7, 0)); m.setColorAt(i, new THREE.Color(pick(['#c98a4a', '#f0a24c', '#e8e0d4', '#9aa2b0', '#8a5a3c', '#f4c35a', '#e88a8a']))); }); m.computeBoundingSphere(); m.receiveShadow = true; m.name = 'crowd'; group.add(m); }

  // ---------- plants ----------
  const kinds = plants(), at = Object.fromEntries(Object.keys(kinds).map(k => [k, []])), used = new Map();
  const free = (x, z, r) => { const i = floor(x / 6), j = floor(z / 6); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of used.get((i + a) * 1000 + j + b) || []) if (hypot(q[0] - x, q[1] - z) < r + q[2]) return false; return true; };
  const plant = (k, x, z, size) => { const K = kinds[k], n = nearest(x, z), r = K.r * size; if (n.dist < max(EDGE + 1.5 + (K.tall ? 0.6 : r), EDGE + r + 0.3)) return; if (within(n.s, TEMPLE[0] - 6, TEMPLE[1] + 6) && n.dist < EDGE + 6.6 + r) return; if (within(n.s, 4, 48) && n.x < 0 && n.dist < EDGE + 11 + r) return; if (within(n.s, LENGTH - 5, 5) && n.dist < EDGE + 3 + r) return;
    if (abs(curveAt(n.s)) > 0.014 && n.dist < EDGE + 4.8 + r) return; if (hypot(x - LAGOON.x, z - LAGOON.z) < 48 + r || within(n.s, BRIDGE[0] - 4, BRIDGE[1] + 4) && n.dist < 18 + r) return;
    const y = ground(x, z); if (y < K.low || y > 48 || abs(ground(x + 1.5, z) - y) + abs(ground(x, z + 1.5) - y) > K.steep) return; const own = K.gap * size; if (own && !free(x, z, own)) return; if (own) { const c = floor(x / 6) * 1000 + floor(z / 6); used.has(c) ? used.get(c).push([x, z, own]) : used.set(c, [[x, z, own]]); }
    at[k].push([x, y - 0.12 * size, z, size]); };
  const beside = (n, k, d0, d1, pow, s0, s1, z0, z1) => { for (let i = 0; i < n; i++) { const s = s0 + rnd() * (s1 - s0), sd = rnd() < 0.5 ? -1 : 1, d = d0 + (d1 - d0) * rnd() ** pow, p = track(s); plant(typeof k === 'function' ? k(s) : k, p.x - p.tz * sd * d, p.z + p.tx * sd * d, mix(z0, z1, rnd())); } };
  const B0 = LENGTH * 0.87, B1 = LENGTH * 1.17, J0 = LENGTH * 0.17, J1 = B0; // beach, jungle
  beside(460, 'palm', 14.5, 48, 1.3, B0, B1, 0.8, 1.25); beside(1900, 'tree', 14, 62, 1.25, J0, J1, 0.75, 1.3); beside(150, 'palm', 14, 40, 1, J0, J1, 0.85, 1.15); await tick(0.88);
  beside(180, 'rock', 13, 40, 1.4, 0, LENGTH, 0.5, 1.5); beside(900, 'bush', 13, 34, 1.7, J0, J1, 0.6, 1.3); beside(120, 'bush', 13, 30, 1.6, B0, B1, 0.5, 0.95); beside(900, 'fern', 12.5, 26, 1.6, J0, J1, 0.7, 1.3); beside(900, 'flower', 12.5, 24, 1.5, 0, LENGTH, 0.8, 1.4);
  for (let i = 0; i < 1300; i++) { const x = mix(-300, 240, rnd()), z = mix(-330, 200, rnd()); if (nearest(x, z).dist > 45) plant(land(x, z) < 4 ? 'palm' : 'tree', x, z, mix(0.9, 1.5, rnd())); } await tick(0.93);
  const leafMat = material({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }, { uT }, { head: 'uniform float uT;//frag\n', vert: 'vec2 ip=instanceMatrix[3].xz;float sw=position.y*position.y*.0016+length(position.xz)*.012;transformed.x+=sin(uT*1.3+ip.x*.3+ip.y*.2+position.y*.3)*sw;transformed.z+=cos(uT*1.1+ip.x*.2+position.x)*sw*.7;' });
  const CELL = 30, scatter = Object.entries(kinds).map(([k, K]) => { const cells = new Map(); for (const q of at[k]) { const c = floor(q[0] / CELL) + ',' + floor(q[2] / CELL); cells.has(c) ? cells.get(c).push(q) : cells.set(c, [q]); }
    const n = at[k].length, all = new Float32Array(n * 16), tint = new Float32Array(n * 3), list = []; let i = 0; for (const c of cells.values()) { const box = new THREE.Box3(), start = i; for (const [x, y, z, s] of c) { TRS(x, y, z, s, s * mix(0.9, 1.12, rnd()), s, 0, rnd() * 7, 0).toArray(all, i * 16); const l = mix(0.82, 1.12, rnd()), w = (rnd() - 0.5) * 0.16; tint.set([l + w, l, l - w], i * 3); box.expandByPoint(V(x, y, z)); box.expandByPoint(V(x, y + K.h * s, z)); i++; } const sp = box.getBoundingSphere(new THREE.Sphere()); sp.radius += K.r * 1.4 + 2.5; list.push({ sp, start, n: c.length }); }
    const m = new THREE.InstancedMesh(K.geo, leafMat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = K.cast; m.receiveShadow = true; m.name = k; group.add(m); let m2 = null; if (K.lod) { m2 = new THREE.InstancedMesh(K.lod, leafMat, n); m2.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m2.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); m2.frustumCulled = false; m2.name = k + ' far'; group.add(m2); } return { m, m2, all, tint, list, far: K.far, near: K.cast ? 34 : 0 }; });
  const fru = new THREE.Frustum(), pm = new THREE.Matrix4(), eye = V(), fwd = V(), oldEye = V(1e9, 0, 0), oldFwd = V(), mid = V();
  // only the cells of plants that the camera sees, or whose shadow it may see
  function cull(camera) { camera.updateMatrixWorld(); camera.getWorldPosition(eye); camera.getWorldDirection(fwd); if (eye.distanceToSquared(oldEye) < 1 && fwd.dot(oldFwd) > 0.9998) return; oldEye.copy(eye); oldFwd.copy(fwd); fru.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); mid.copy(eye).addScaledVector(fwd, 18);
    for (const k of scatter) { k.m.count = 0; if (k.m2) k.m2.count = 0;
      for (const c of k.list) { const d = c.sp.center.distanceTo(eye) - c.sp.radius; if (d > k.far || !(fru.intersectsSphere(c.sp) || k.near && c.sp.center.distanceTo(mid) - c.sp.radius < k.near)) continue; const m = k.m2 && d > 28 ? k.m2 : k.m, n = m.count; m.instanceMatrix.array.set(k.all.subarray(c.start * 16, (c.start + c.n) * 16), n * 16); m.instanceColor.array.set(k.tint.subarray(c.start * 3, (c.start + c.n) * 3), n * 3); m.count += c.n; }
      for (const m of k.m2 ? [k.m, k.m2] : [k.m]) { m.visible = m.count > 0; for (const [a, w] of [[m.instanceMatrix, 16], [m.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * w); a.needsUpdate = true; } } } }
  await tick(0.96);

  // ---------- clouds, smoke, sky ----------
  const clouds = (() => { const g = new Bag(), B = new THREE.SphereGeometry(1, 14, 9); for (const [az, el, w] of [[-1.35, 0.2, 170], [-0.75, 0.31, 120], [-0.1, 0.24, 190], [0.55, 0.17, 130], [1.15, 0.3, 160], [1.9, 0.2, 200], [2.6, 0.28, 140], [3.4, 0.18, 190], [4.05, 0.3, 130]]) { const D = 1500, c = V(cos(az) * D, el * D, sin(az) * D), t = V(-sin(az), 0, cos(az)); for (let i = 0; i < 8; i++) { const f = (i + 0.5) / 8 * 2 - 1, r = w * (0.2 + 0.24 * (1 - f * f)) * mix(0.8, 1.2, rnd()), p = c.clone().addScaledVector(t, f * w).add(V(0, r * 0.45 + (rnd() - 0.4) * w * 0.12, 0)); g.add(B, TRS(p.x, p.y, p.z, r, r * 0.78, r), q => { const k = smooth(-0.9, 0.5, q.y); return [mix(0.72, 1.35, k), mix(0.86, 1.35, k), mix(1, 1.35, k)]; }); } }
    const m = mesh(g.geo(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), { receive: false, name: 'clouds' }); m.matrixAutoUpdate = true; m.frustumCulled = false; return m; })();
  const smoke = new THREE.InstancedMesh(PUFF, new THREE.MeshStandardMaterial({ color: 0xf3ece6, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.12 }), 12); smoke.frustumCulled = false; smoke.name = 'smoke'; group.add(smoke);
  const top = land(VOLCANO.x, VOLCANO.z);
  const skyCanvas = env => canvas(env ? 256 : 1024, env ? 128 : 512, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); for (const [p, c] of [[0, '#2f86dc'], [0.22, '#4aa3ea'], [0.38, '#86caf2'], [0.47, '#b4def0'], [0.497, '#bfe0ee'], [0.503, env ? '#8fae7a' : '#bfe0ee'], [1, env ? '#6f7a45' : '#bfe0ee']]) l.addColorStop(p, c); g.fillStyle = l; g.fillRect(0, 0, w, h);
    const s = V(...SUN).normalize(), u = (Math.atan2(s.z, s.x) / (2 * PI) + 0.5) * w, v = (0.5 - Math.asin(s.y) / PI) * h, r = h * 0.24, q = g.createRadialGradient(u, v, 0, u, v, r); q.addColorStop(0, 'rgba(255,253,235,1)'); q.addColorStop(0.09, 'rgba(255,250,225,.95)'); q.addColorStop(0.16, 'rgba(255,246,215,.4)'); q.addColorStop(1, 'rgba(255,246,215,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); });
  const background = texture(skyCanvas(false), false); background.mapping = THREE.EquirectangularReflectionMapping;
  const envSource = texture(skyCanvas(true), false); envSource.mapping = THREE.EquirectangularReflectionMapping; const pmrem = new THREE.PMREMGenerator(renderer), environment = pmrem.fromEquirectangular(envSource).texture; pmrem.dispose(); envSource.dispose();

  const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), vp = V(), vs = V();
  function update(dt, time, camera) {
    uT.value = time; if (camera) { cull(camera); clouds.position.set(camera.position.x, 0, camera.position.z); } clouds.rotation.y = time * 0.0012;
    for (let i = 0; i < 12; i++) { const f = (time * 0.028 + i / 12) % 1, r = (9 + 30 * f) * smooth(0, 0.08, f) * smooth(1, 0.65, f); vp.set(VOLCANO.x + sin(i * 2.4) * 9 + f * f * 70, top + 6 + f * 120, VOLCANO.z + cos(i * 2.4) * 9 + f * 20); smoke.setMatrixAt(i, m4.compose(vp, q0, vs.set(r, r * 0.85, r))); } smoke.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 14; i++) { const f = (time * 0.7 + i * 0.37) % 1, a = (i / 13 - 0.5) * 9, r = (0.4 + 0.8 * f) * smooth(0, 0.15, f) * smooth(1, 0.5, f); vp.set(foot.x - sin(fallDir) * a - cos(fallDir) * f * 1.6, -0.2 + sin(f * PI) * 0.8, foot.z + cos(fallDir) * a - sin(fallDir) * f * 1.6); spray.setMatrixAt(i, m4.compose(vp, q0, vs.set(r, r * 0.8, r))); } spray.instanceMatrix.needsUpdate = true;
  }
  update(0, 0, null); onProgress(1); return { group, background, environment, update };
}

// ---------- plant shapes: r = reach, h = height, low = lowest ground, gap = room to the next one, far = drawn up to ----------
function plants() {
  const blob = new THREE.IcosahedronGeometry(1, 1), lump = (() => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, v = V(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(0.88 + 0.26 * noise(v.x * 2.3 + v.z + 7, v.y * 2.3 + 5 - v.z)); p.setXYZ(i, v.x, v.y, v.z); } return g; })();
  // rounded normals for the shapes that three.js leaves with one normal per triangle corner
  for (const g of [blob, lump]) { const p = g.attributes.position, n = g.attributes.normal, v = V(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); } }
  const shade = (a, b, y0, y1) => (q, p) => mix3(rgb(a), rgb(b), smooth(y0, y1, p.y));
  const leaf = (g, yaw, len, wide, rise, fall, y0, a, b, n = 7, tooth = 0.35) => { const d = V(cos(yaw), 0, sin(yaw)), s = V(-d.z, 0, d.x); let prev = null; for (let i = 0; i <= n; i++) { const f = i / n, w = wide * sin(PI * min(1, 0.12 + f * 0.88)) ** 0.7 * (i % 2 ? 1 : 1 - tooth), y = y0 + rise * f - fall * f * f, c = mix3(rgb(a), rgb(b), 0.25 + f * 0.75), m = d.clone().multiplyScalar(len * f); m.y = y; const row = [-1, 0, 1].map(e => { const p = m.clone().addScaledVector(s, e * w); p.y -= abs(e) * w * 0.45; return g.vert(p, V(s.x * e * 0.5, 1, s.z * e * 0.5).normalize(), e ? c : c.map(v => v * 1.18)); }); if (prev) for (const k of [0, 1]) g.quad(prev[k], prev[k + 1], row[k + 1], row[k]); prev = row; } };
  const makePalm = (fronds, sides, seg, cuts) => { const palm = new Bag(); const P = f => V(1.5 * f * f, 7.2 * f, 0), N = seg; let prev = null; for (let i = 0; i <= N; i++) { const f = i / N, r = mix(0.34, 0.19, f) * (i === 0 ? 1.35 : 1), row = [], c = mix3(rgb('#8f6a42'), rgb('#c79f66'), i % 2 ? 0.9 : 0.35); for (let k = 0; k < sides; k++) { const a = k / sides * 2 * PI, p = P(f).add(V(cos(a) * r, 0, sin(a) * r)); row.push(palm.vert(p, V(cos(a), 0, sin(a)), c)); } if (prev) for (let k = 0; k < sides; k++) { const j = (k + 1) % sides; palm.quad(prev[j], prev[k], row[k], row[j]); } prev = row; } const T = new Bag(); for (let i = 0; i < fronds; i++) leaf(T, i / fronds * 2 * PI + (i % 2) * 0.2, i % 2 ? 3.3 : 2.9, 0.62, i % 2 ? 1.0 : 2.3, i % 2 ? 2.9 : 2.7, 0, '#3f8a2e', '#8fce45', cuts); palm.add(T.geo(), TRS(1.5, 7.1, 0), [0, 0, 0]); const base = palm.p.length / 3 - T.p.length / 3; T.c.forEach((v, i) => { palm.c[base * 3 + i] = v; }); for (const a of [0.4, 2.5, 4.6]) palm.add(new THREE.IcosahedronGeometry(1, 0), TRS(1.5 + cos(a) * 0.3, 6.85, sin(a) * 0.3, 0.24, 0.26, 0.24), rgb('#7a4a26')); return palm; };
  const dodeca = new THREE.DodecahedronGeometry(1, 0); { const p = dodeca.attributes.position, n = dodeca.attributes.normal; for (let i = 0; i < p.count; i++) n.setXYZ(i, p.getX(i), p.getY(i), p.getZ(i)); }
  const makeTree = (blob, sides) => { const tree = new Bag(); tree.add(new THREE.CylinderGeometry(0.28, 0.55, 5, sides, 1, true), TRS(0, 2.2, 0), rgb('#8a6240')); for (const [x, y, z, r] of [[0, 6.6, 0, 2.3], [1.7, 5.4, 0.5, 1.6], [-1.5, 5.6, 0.9, 1.65], [-0.2, 5.3, -1.7, 1.7], [0.6, 5.1, 1.7, 1.4]]) tree.add(blob, TRS(x, y, z, r, r * 0.82, r, 0, x * 3, 0), shade('#2f7031', '#86c644', 4, 8.2)); return tree; };
  const bush = new Bag(); for (const [x, y, z, r] of [[0, 0.55, 0, 0.95], [0.75, 0.35, 0.25, 0.65], [-0.65, 0.4, 0.35, 0.7]]) bush.add(x ? dodeca : blob, TRS(x, y, z, r, r * 0.85, r, 0, x * 4, 0), shade('#357a33', '#9bd050', 0, 1.3));
  const fern = new Bag(); for (let i = 0; i < 8; i++) leaf(fern, i / 8 * 2 * PI, 1.05 + (i % 2) * 0.15, 0.2, 1.5 + (i % 2) * 0.4, 1.5, 0, '#2f7a36', '#7fce4a', 5, 0.45);
  const flower = new Bag(); { for (const [x, z, h, tone] of [[0, 0, 0.62, '#ff5a7a'], [0.28, 0.16, 0.48, '#fff8ee'], [-0.2, 0.26, 0.42, '#ffb52e']]) { const m = V(x, h, z); for (let i = 0; i < 5; i++) { const a = i / 5 * 2 * PI, b = a + 0.62, c = a - 0.62, P = (t, r, u) => V(m.x + cos(t) * r, m.y + u, m.z + sin(t) * r); flower.face(P(a, 0.03, 0), P(c, 0.13, 0.04), P(a, 0.21, 0.02), P(b, 0.13, 0.04), rgb(tone)); } flower.add(new THREE.OctahedronGeometry(0.065), TRS(m.x, m.y + 0.04, m.z), rgb('#ffe27a')); flower.add(new THREE.CylinderGeometry(0.018, 0.022, h, 3, 1, true), TRS(x, h / 2, z), rgb('#4f9a3a')); } for (let i = 0; i < 4; i++) leaf(flower, i * 1.6, 0.42, 0.07, 0.4, 0.3, 0, '#3f8a36', '#7fbe48', 2, 0); }
  const rock = new Bag(); rock.add(lump, TRS(0, 0.35, 0, 1.15, 0.8, 0.95), shade('#8d7a60', '#d3c19a', -0.2, 1.1)); rock.add(dodeca, TRS(1.0, 0.15, 0.4, 0.5, 0.4, 0.5), shade('#8d7a60', '#cbb891', -0.2, 0.6));
  return {
    palm: { geo: makePalm(10, 7, 6, 7).geo(), lod: makePalm(8, 4, 2, 3).geo(), r: 4.9, h: 9.6, low: 1.6, steep: 1.6, gap: 1.5, far: 420, cast: true, tall: true }, tree: { geo: makeTree(blob, 7).geo(), lod: makeTree(dodeca, 4).geo(), r: 3.4, h: 8.6, low: 3.4, steep: 2.4, gap: 1.9, far: 420, cast: true, tall: true },
    bush: { geo: bush.geo(), r: 1.4, h: 1.4, low: 2.6, steep: 2.4, gap: 0.8, far: 130, cast: true }, rock: { geo: rock.geo(), r: 1.5, h: 1.2, low: 0.8, steep: 2, gap: 0.9, far: 220, cast: true },
    fern: { geo: fern.geo(), r: 1.1, h: 1.2, low: 3.2, steep: 2.2, gap: 0, far: 65, cast: false }, flower: { geo: flower.geo(), r: 0.4, h: 0.7, low: 2.4, steep: 2, gap: 0, far: 60, cast: false },
  };
}
