// The building kit of the maps: triangle bags, drawn textures, the road, the land that meets it, barriers, signs, paint, plants, sky.
// Everything reads the map that world.js has loaded (useMap) at the moment it is called.
import * as THREE from 'three';
import { MIRROR, mirrorUniforms } from './mirror.js';
import { SUN, HALF, EDGE, LENGTH, RAMPS, PADS, HUMPS, PUDDLES, noise, wrap, within, track, place, nearest, roadTop, ramp, groundY } from './world.js';

export const { PI, sin, cos, min, max, abs, floor, hypot } = Math, V = (x, y, z) => new THREE.Vector3(x, y, z);
export const clamp = (v, a, b) => min(b, max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
let seed = 7; export const reseed = n => { seed = n; }, rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, pick = a => a[floor(rnd() * a.length)];
export const C = {}, rgb = h => C[h] || (C[h] = new THREE.Color(h).toArray()), mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const SPAN = 24, vtile = () => LENGTH / Math.round(LENGTH / 12.06); // one road texture covers 24 m across and about 12 m along
export const curveAt = s => { let c = 0; for (let k = -3; k <= 3; k++) c += track(s + k * 3).curve; return c / 7; };

// ---------- a bag of coloured triangles that becomes one mesh ----------
export class Bag {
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
export const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(1, 1, 1, 10), BALL = new THREE.SphereGeometry(1, 10, 7), CONE = new THREE.ConeGeometry(1, 1, 10);
export const TRS = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz));
// a level frame on the road: +x to the right, +y up, +z back towards the drivers that come
export function frame(s, x = 0) { const p = track(s), o = place(s, x); return new THREE.Matrix4().makeBasis(V(-p.tz, 0, p.tx), V(0, 1, 0), V(-p.tx, 0, -p.tz)).setPosition(o.x, o.y, o.z); }
export function between(a, b, r) { const d = V().subVectors(b, a), l = d.length(); return new THREE.Matrix4().compose(V().addVectors(a, b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(r, l, r)); }

// ---------- drawn textures ----------
export function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d', { willReadFrequently: false }), w, h); return c; }
export function texture(c, repeat = true) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
export const PX = 2048 / SPAN, rx = x => (x + SPAN / 2) * PX; // road metres to texture pixels across
export const speck = (g, w, h, n, cols, r0, r1, x0 = -12, x1 = 12) => { for (let i = 0; i < n; i++) { const x = rx(mix(x0, x1, rnd())), y = rnd() * h, r = mix(r0, r1, rnd() ** 2); g.fillStyle = pick(cols); for (const d of [0, y < r * 2 ? h : y > h - r * 2 ? -h : 0]) { g.beginPath(); g.ellipse(x, y + d, r, r * mix(0.6, 1, rnd()), rnd() * 3, 0, 7); g.fill(); if (!d) break; } } };
export function edgeStones(g, h, cols, wide = 0.42) { const n = 12, l = h / n; for (const e of [-HALF, HALF]) for (let i = 0; i < n; i++) { const w = wide * PX, x = rx(e) - w / 2, y = i * l + 3; g.fillStyle = 'rgba(70,38,16,.45)'; g.beginPath(); g.roundRect(x - 3, y, w + 9, l - 2, 13); g.fill(); g.fillStyle = cols[i % cols.length]; g.beginPath(); g.roundRect(x, y, w, l - 8, 12); g.fill(); g.fillStyle = 'rgba(255,255,255,.28)'; g.beginPath(); g.roundRect(x + 5, y + 5, w * 0.5, l - 24, 9); g.fill(); } }
export function streaks(g, h, n, x0, x1, color, w0, w1) { g.lineCap = 'round'; for (let i = 0; i < n; i++) { const x = rx(mix(x0, x1, rnd())), a = rnd() * 7, b = 3 + rnd() * 9, k = 1 + floor(rnd() * 2); g.strokeStyle = color; g.lineWidth = mix(w0, w1, rnd()); g.beginPath(); for (let y = 0; y <= h; y += 32) g.lineTo(x + sin(y / h * 2 * PI * k + a) * b, y); g.stroke(); } }
export function grassEdge(g, h, n, tones, x0, x1) { for (let i = 0; i < n; i++) { const sd = rnd() < 0.5 ? -1 : 1, x = rx(sd * mix(x0, x1, rnd() ** 0.7)), y = rnd() * h; g.strokeStyle = pick(tones); g.lineWidth = 2 + rnd() * 4; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 26, y + (rnd() - 0.5) * 26); g.stroke(); } } }
// tileable noise: r = soft detail, g b = slopes for the water
export function noiseTexture() {
  const n = 256, H = new Float32Array(n * n), grid = {}, val = (o, i, j) => grid[o * 1e6 + (i % o) * 1e3 + j % o] ??= rnd();
  for (const [o, a] of [[4, 0.3], [8, 0.3], [16, 0.22], [32, 0.14], [64, 0.1]]) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * o, v = y / n * o, i = floor(u), j = floor(v), s = smooth(0, 1, u - i), t = smooth(0, 1, v - j); H[y * n + x] += a * mix(mix(val(o, i, j), val(o, i + 1, j), s), mix(val(o, i, j + 1), val(o, i + 1, j + 1), s), t); }
  const d = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = y * n + x, h = H[k]; d[k * 4] = clamp((h - 0.5) * 1.7 + 0.5, 0, 1) * 255; d[k * 4 + 1] = clamp((H[y * n + (x + 1) % n] - h) * 9 + 0.5, 0, 1) * 255; d[k * 4 + 2] = clamp((H[(y + 1) % n * n + x] - h) * 9 + 0.5, 0, 1) * 255; d[k * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// a standard material with extra lines of shader; vW is the place in the world, uN (if you pass it) the tileable noise.
// mirror: lines that set `mirror` (0..1, how much of a mirror this spot is) and, if you like, `mirrorRough` (0..1), `mirrorN` (world normal, for ripples), `mirrorF` (0..1, how much of it is left when you look straight down; .06 = real water, .3 = polished) and
// `mirrorSky` (0..1, how much of scene.environment shows where the picture around has no answer; use 0..0.3 under a roof). The surroundings then show in it.
export function material(opts, uniforms = {}, { vert = '', head = '', color = '', normal = '', glow = '', rough = '', mirror = '' } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...opts });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms, mirror ? mirrorUniforms : {});
    s.vertexShader = 'varying vec3 vW;\n' + (head.split('//frag')[0] || '') + '\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${vert}\n#ifdef USE_INSTANCING\nvW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;\n#else\nvW=(modelMatrix*vec4(transformed,1.)).xyz;\n#endif`);
    s.fragmentShader = 'varying vec3 vW;\n' + (mirror ? MIRROR + '\n' : '') + (head.split('//frag')[1] || '') + '\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + color).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + glow);
    if (mirror) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `{ float mirror=0.,mirrorRough=.05,mirrorF=.06,mirrorSky=1.;vec3 mirrorN=inverseTransformDirection(normal,viewMatrix);\n${mirror}\n
      vec3 look=normalize(vW-cameraPosition),R=reflect(look,mirrorN);if(mirrorN.y>.5)R.y=max(R.y,.004);R=normalize(R);float k=mirror>.004?mirror*(mirrorF+(1.-mirrorF)*pow(1.-clamp(dot(-look,mirrorN),0.,1.),4.)):0.;
      vec4 q=vec4(0.),live=vec4(0.);mirrorShare=k;mirrorGrain=fwidth(vViewPosition.z);if(k>.015){q=mirrorAt(vW,R,mirrorRough);live.r=1.;}
      q=mirrorBlend(vec4(q.rgb*q.a,q.a));live=mirrorBlend(live);q/=max(live.r,.25);q.rgb/=max(q.a,1e-4); // soft over 2x2 pixels
      if(k>0.){
        #if defined(USE_ENVMAP)&&defined(ENVMAP_TYPE_PMREM)
        float sky=(1.-q.a)*mirrorSky,all=q.a+sky;q.rgb=(textureLod(envMap,envMapRotation*R,roughnessToMip(mirrorRough)).rgb*sky+q.rgb*q.a)/max(all,1e-3);q.a=all;
        #endif
        outgoingLight=mix(outgoingLight,q.rgb,k*min(q.a,1.));}}
      #include <opaque_fragment>`);
  }; m.customProgramCacheKey = () => vert + head + color + normal + glow + rough + mirror; return m;
}

// ---------- road ----------
export function rows(a, b) { const KNOT = LENGTH / 1200; const out = [a]; for (let i = floor(a / KNOT) + 1; i * KNOT < b - 1e-4; i++) { const s = i * KNOT, fine = (s > HUMPS.s - 2 && s < HUMPS.s + HUMPS.length + 1) || RAMPS.some(r => s > r.s - 1.2 && s < r.s + r.length); if (s - out[out.length - 1] > 1e-3) out.push(s); if (fine) for (const f of [1 / 3, 2 / 3]) if (s + f * KNOT < b - 1e-3) out.push(s + f * KNOT); } out.push(b); return out; }
const COLS = [-EDGE - 1, -EDGE, -HALF, -5, -2.5, 0, 2.5, 5, HALF, EDGE, EDGE + 1];
// under: nothing, 'bridge' (sides and an underside) or one of RAMPS
export function roadBag(a, b, under) {
  const VTILE = vtile(), g = new Bag(), S = rows(a, b), W = COLS.length;
  for (const s of S) { const t = track(s), sa = max(a, s - 0.35), sb = min(b, s + 0.35), ds = (roadTop(sb) - roadTop(sa)) / (sb - sa), k = 0.93 + 0.14 * noise(s / 9, 3) , n = V(-t.tz * t.bank - t.tx * ds, 1, t.tx * t.bank - t.tz * ds).normalize(); for (const x of COLS) { const q = place(s, x), l = k * (0.95 + 0.1 * noise(s / 5, x / 4 + 9)); g.vert(q, n, [l, l, l], x / SPAN + 0.5, s / VTILE); } }
  for (let r = 0; r + 1 < S.length; r++) for (let c = 0; c + 1 < W; c++) { const k = r * W + c; g.quad(k, k + 1, k + W + 1, k + W); }
  if (under) { // sides, and the underside
    const D = 0.45, low = (s, x) => { const q = place(s, x); return V(q.x, q.y - (under.height ? ramp(s) + 0.5 : D), q.z); }, top = (s, x) => { const q = place(s, x); return V(q.x, q.y, q.z); }, E = EDGE + 1, dark = [0.72, 0.72, 0.72];
    for (let r = 0; r + 1 < S.length; r++) { const p = S[r], q = S[r + 1], y0 = s => top(s, E).y - low(s, E).y; for (const x of [-E, E]) { const f = [low(p, x), low(q, x), top(q, x), top(p, x)], uv = [[p / 3, 0], [q / 3, 0], [q / 3, y0(q) / VTILE], [p / 3, y0(p) / VTILE]]; if (x > 0) { f.reverse(); uv.reverse(); } g.face(...f, dark, uv); } if (under === 'bridge') g.face(low(p, E), low(q, E), low(q, -E), low(p, -E), [0.45, 0.42, 0.4], [[1, p / VTILE], [1, q / VTILE], [0, q / VTILE], [0, p / VTILE]]); }
    if (under.height) { const N = 8, h = under.height + 0.5; for (let i = 0; i < N; i++) { const x0 = mix(-E, E, i / N), x1 = mix(-E, E, (i + 1) / N); g.face(low(b, x1), low(b, x0), top(b, x0), top(b, x1), [0.85, 0.85, 0.85], [[x1 / SPAN + 0.5, 0], [x0 / SPAN + 0.5, 0], [x0 / SPAN + 0.5, h / VTILE], [x1 / SPAN + 0.5, h / VTILE]]); } }
  }
  return g;
}

/* ---------- one map under construction ---------- */
export class Kit {
  constructor() {
    this.group = new THREE.Group(); this.uT = { value: 0 }; this.uN = { value: noiseTexture() }; // time; tileable noise
    this.parts = Array.from({ length: 12 }, () => new Bag());                                       // everything solid beside the road, in 12 parts along the lap
  }
  mesh(geo, mat, { cast = false, receive = true, name = '' } = {}) { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; m.name = name; m.matrixAutoUpdate = false; this.group.add(m); return m; }
  part(s) { return this.parts[floor(wrap(s) / LENGTH * 12) % 12]; }
  put(s, m, geo, trs, col) { this.part(s).add(geo, m.clone().multiply(trs), col); }                // a shape in a frame(s, x), as part of the solid things
  solid(mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 })) { this.parts.forEach((b, i) => { if (b.i.length) this.mesh(b.geo(), mat, { cast: true, name: 'solid' + i }); }); } // call once, after the last put
  // the whole road. pieces: [[a, b, material, 'bridge' or nothing]] in lap order, covering 0..LENGTH; ramps are cut out of them and drawn with rampMat
  road(pieces, rampMat) {
    for (const [a, b, mat, under] of pieces) { let at = a; for (const r of [...RAMPS].sort((p, q) => p.s - q.s).concat({ s: 1e9 })) { const to = min(b, r.s); if (to > at) { const n = under ? 1 : Math.ceil((to - at) / 190); for (let i = 0; i < n; i++) this.mesh(roadBag(mix(at, to, i / n), mix(at, to, (i + 1) / n), under).geo(), mat, { cast: !!under, name: 'road' }); } if (r.s >= a && r.s < b) at = r.s + r.length; } }
    for (const r of RAMPS) this.mesh(roadBag(r.s, r.s + r.length - 1e-4, r).geo(), rampMat, { cast: true, name: 'ramp' });
  }
  // the land: an even grid near the track, wide outside, and a strip along both sides of the road that fits it exactly.
  // x, z: [far, near, near, far]; ground(x, z) height; color(x, y, z, ny); mat; gaps: [[a, b]] parts of the lap without a strip (bridges, decks); low: nothing is drawn where the land is deeper than this
  async land({ x, z, fine = 4, wide = 10, ground = groundY, color, mat, gaps = [], low = -7, tick = async () => {} }) {
    const line = (a, b, c, d) => { const o = []; for (let v = a; v < b; v += wide) o.push(v); for (let v = b; v < c; v += fine) o.push(v); for (let v = c; v <= d + 1; v += wide) o.push(v); return o; };
    const X = line(...x), Z = line(...z), nx = X.length, tiles = [0, 1, 2, 3].map(() => new Bag()), H = new Float32Array(nx * Z.length), cx = (x[1] + x[2]) / 2, cz = (z[1] + z[2]) / 2;
  const normalAt = (x, z, y, e = 1.2) => V(y - ground(x + e, z), e, y - ground(x, z + e)).normalize();
    { const P = [], ids = tiles.map(() => new Map());
    for (let j = 0; j < Z.length; j++) { for (let i = 0; i < nx; i++) { const x = X[i], z = Z[j], y = ground(x, z), n = nearest(x, z), nn = y < low - 1.6 ? V(0, 1, 0) : normalAt(x, z, y); H[j * nx + i] = y; P.push([V(x, y - 1.2 * smooth(EDGE + 4.5, EDGE + 1.5, n.dist), z), nn, y < low - 1.6 ? [0.5, 0.5, 0.4] : color(x, y, z, nn.y)]); } if (j % 40 === 0) await tick(j / Z.length); }
    for (let j = 0; j + 1 < Z.length; j++) for (let i = 0; i + 1 < nx; i++) { const k = [j * nx + i, (j + 1) * nx + i, (j + 1) * nx + i + 1, j * nx + i + 1]; if (k.every(q => H[q] < low)) continue; const t = (X[i] > cx ? 1 : 0) + (Z[j] > cz ? 2 : 0), b = tiles[t], v = k.map(q => { if (!ids[t].has(q)) ids[t].set(q, b.vert(P[q][0], P[q][1], P[q][2], X[q % nx] / 9, Z[floor(q / nx)] / 9)); return ids[t].get(q); }); b.quad(...v); } }
    const cuts = [0, LENGTH, ...RAMPS.map(r => r.s + r.length), ...gaps.flat()].sort((a, b) => a - b), spans = cuts.slice(1).map((b, i) => [cuts[i], b]).filter(([a, b]) => b - a > 0.01 && !gaps.some(([p, q]) => (a + b) / 2 > p && (a + b) / 2 < q));
    { const off = [0.8, 1.6, 3, 5, 7.5], bot = [0.06, 0, 0, 0, -0.5];
    for (const [a, b] of spans) for (const sd of [-1, 1]) { const S = rows(a, b).filter((s, i, all) => i % 2 === 0 || i === all.length - 1 || s > HUMPS.s && s < HUMPS.s + 41); let last = null, tile = null;
      for (const s of S) { const p = track(s), t = (p.x > cx ? 1 : 0) + (p.z > cz ? 2 : 0), ring = off.map((o, i) => { const x = p.x - p.tz * sd * (EDGE + o), z = p.z + p.tx * sd * (EDGE + o), y = i === 0 ? roadTop(s, sd * (EDGE + o)) - 0.06 - ramp(s) : ground(x, z) + bot[i], n = normalAt(x, z, ground(x, z)); return [V(x, y, z), n, color(x, y, z, n.y), x / 9, z / 9]; });
        const put = (bag, r) => r.map(v => bag.vert(...v)); if (last) { const bag = tiles[t], A = tile === t && last.k ? last.k : put(bag, last.r), B = put(bag, ring); for (let i = 0; i + 1 < off.length; i++) sd > 0 ? bag.quad(A[i], A[i + 1], B[i + 1], B[i]) : bag.quad(A[i + 1], A[i], B[i], B[i + 1]); last = { r: ring, k: B }; } else last = { r: ring, k: null }; tile = t; } } }
    tiles.forEach((b, i) => { if (b.i.length) this.mesh(b.geo(), mat, { name: 'land' + i }); });
  }

  // a closed outline [outward, up] drawn along the road from s0 to s1 at the barrier line
  extrude(s0, s1, sd, outline, col, { steps = 1, caps = true, sag = 0, grow = null } = {}) {
    const b = this.part((s0 + s1) / 2), n = outline.length, cx = outline.reduce((a, p) => a + p[0], 0) / n, cy = outline.reduce((a, p) => a + p[1], 0) / n; let prev = null; const at = (s, o, u) => { const q = place(s, sd * (EDGE + o), u); return V(q.x, q.y, q.z); };
    for (let k = 0; k <= steps; k++) { const f = k / steps, s = mix(s0, s1, f), t = track(s), dy = -sag * 4 * f * (1 - f), r = []; for (let i = 0; i < n; i++) { const [o, u] = outline[i], l = hypot(o - cx, u - cy), no = (o - cx) / l, nu = (u - cy) / l; r.push(b.vert(at(s, o, u + dy), V(-t.tz * sd * no, nu, t.tx * sd * no), col)); }
      if (prev) for (let i = 0; i < n; i++) { const j = (i + 1) % n; sd > 0 ? b.quad(prev[i], r[i], r[j], prev[j]) : b.quad(prev[j], r[j], r[i], prev[i]); } prev = r;
      if (caps && (k === 0 || k === steps)) { const e = k ? 1 : -1, nn = V(t.tx * e, 0, t.tz * e), c = [col[0] * 0.8 + 0.12, col[1] * 0.8 + 0.1, col[2] * 0.8 + 0.06], v = outline.map(([o, u]) => b.vert(at(s, o, u + dy), nn, c)); for (let i = 1; i + 1 < n; i++) (e * sd > 0) ? b.i.push(v[0], v[i + 1], v[i]) : b.i.push(v[0], v[i], v[i + 1]); } }
  }
  // a stack of three tyres, seen from the road
  tyres(s, sd, i, tyre = [rgb('#f0503c'), rgb('#fff2de')]) { // the half of a stack of three that shows, plus its top
    const b = this.part(s), t = track(s), o0 = 0.42, col = tyre[floor(i / 2) % 2], prof = [[0.34, -0.12], [0.42, 0.11], [0.35, 0.27], [0.42, 0.43], [0.35, 0.58], [0.42, 0.75], [0.3, 0.9]], N = 6; let prev = null, tops = [];
    prof.forEach(([r, u], k) => { const row = []; for (let j = 0; j <= N; j++) { const a = mix(-0.62, 0.62, j / N) * PI, o = o0 - cos(a) * r, along = sin(a) * r, p = place(s, sd * (EDGE + o), u), nu = k === prof.length - 1 ? 0.8 : 0; const groove = k === 2 || k === 4 ? 0.42 : k === 0 ? 0.6 : 1; row.push(b.vert(V(p.x + t.tx * along, p.y, p.z + t.tz * along), V(t.tz * sd * cos(a) + t.tx * sin(a), nu, -t.tx * sd * cos(a) + t.tz * sin(a)).normalize(), [col[0] * groove, col[1] * groove, col[2] * groove])); } if (prev) for (let j = 0; j < N; j++) sd > 0 ? b.quad(prev[j + 1], prev[j], row[j], row[j + 1]) : b.quad(prev[j], prev[j + 1], row[j + 1], row[j]); prev = row; });
    const c = place(s, sd * (EDGE + o0), 0.84), dark = rgb('#4a3b44'), m = b.vert(V(c.x, c.y, c.z), V(0, 1, 0), dark), e = b.p.length / 3 - 1 - (N + 1); for (let j = 0; j <= N; j++) { const k = (e + j) * 3; tops.push(b.vert(V(b.p[k], b.p[k + 1], b.p[k + 2]), V(0, 1, 0), dark)); } for (let j = 0; j < N; j++) sd > 0 ? b.i.push(m, tops[j + 1], tops[j]) : b.i.push(m, tops[j], tops[j + 1]);
  }
  // both barrier lines along the whole lap. kindAt(s) names a kind; kinds[name] = { size: metres of one piece, draw(s0, s1, side, i) }; cuts: places where a piece must end
  barriers(kindAt, kinds, cuts = []) {
    const ends = RAMPS.map(r => r.s + r.length), all = [...cuts, ...RAMPS.map(r => r.s), ...ends, LENGTH].sort((a, b) => a - b);
    for (const sd of [-1, 1]) { let s = 0, i = 0; while (s < LENGTH - 0.05) { const K = kinds[kindAt(s + 0.4)], cut = all.find(c => c > s + 0.02); let e = s + K.size; if (e > cut - K.size * 0.45) e = cut; K.draw(s, ends.includes(e) ? e - 1e-3 : e, sd, i++); s = e; } }
  }
  // arrow signs on the outside of sharp corners
  signs({ post = rgb('#8a5a34'), board = rgb('#fff6e0'), arrow = rgb('#e8402f'), skip = [] } = {}) {
    for (let s = 6; s < LENGTH; s += 1) { const c = curveAt(s); if (abs(c) < 0.0155 || skip.some(([a, b]) => within(s, a, b)) || RAMPS.some(r => within(s, r.s - 3, r.s + r.length + 3))) continue;
      const dir = Math.sign(c), m = frame(s, -dir * (EDGE + 2.5)).multiply(TRS(0, 0, 0, 1, 1, 1, 0, -dir * -0.35, 0)), b = this.part(s), P = (x, y) => V(x, y, 0.09).applyMatrix4(m);
      for (const x of [-1, 1]) this.put(s, m, CYL, TRS(x, 0.3, -0.1, 0.09, 3.4, 0.09), post); this.put(s, m, BOX, TRS(0, 1.95, 0, 3.1, 1.5, 0.12), board); this.put(s, m, BOX, TRS(0, 1.95, -0.02, 3.34, 1.74, 0.1), arrow);
      for (const x of [-0.95, 0, 0.95]) for (const u of [-1, 1]) { const q = [P(x - 0.42 * dir, 1.95 + u * 0.58), P(x + 0.02 * dir, 1.95 + u * 0.58), P(x + 0.44 * dir, 1.95), P(x, 1.95)]; if (u * dir > 0) q.reverse(); b.face(...q, arrow); }
      s += 9; }
  }
  // the game's name over the start line, on a board from y 6.65 to 8.05 and 23 m wide; you build what holds it
  name({ back = '#23b3c6', ink = '#2d3150', fill = '#ffd042', glow = 0.45 } = {}) {
    const map = texture(canvas(1536, 96, (g, w, h) => { g.fillStyle = back; g.fillRect(0, 0, w, h); g.font = '900 78px "Arial Rounded MT Bold", "Baloo 2", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 14; g.strokeStyle = ink; g.strokeText('COCONUT  KARTS', w / 2, h / 2 + 5); g.fillStyle = fill; g.fillText('COCONUT  KARTS', w / 2, h / 2 + 5); }), false), b = new Bag(), m = frame(0), P = (x, y, z) => V(x, y, z).applyMatrix4(m); b.face(P(-11.5, 6.65, 0.27), P(11.5, 6.65, 0.27), P(11.5, 8.05, 0.27), P(-11.5, 8.05, 0.27), [1, 1, 1]); b.face(P(11.5, 6.65, -0.27), P(-11.5, 6.65, -0.27), P(-11.5, 8.05, -0.27), P(11.5, 8.05, -0.27), [1, 1, 1]); this.mesh(b.geo(), new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow }), { name: 'name' });
  }
  // paint on the road: chequered line, grid slots, humps, ramp arrows
  marks({ white = rgb('#fffdf4'), ink = rgb('#2b2b3a'), gold = rgb('#ffd042'), mat = null } = {}) {
    const g = new Bag(), rect = (s0, s1, x0, x1, c, up = 0.012) => { const n = Math.ceil(abs(s1 - s0) / 0.6), v = []; for (let k = 0; k <= n; k++) for (const x of [x0, x1]) { const q = place(mix(s0, s1, k / n), x, up); v.push(g.vert(V(q.x, q.y, q.z), V(0, 1, 0), c)); } for (let k = 0; k < n; k++) g.quad(v[k * 2], v[k * 2 + 1], v[k * 2 + 3], v[k * 2 + 2]); };
    for (let i = 0; i < 16; i++) for (let r = 0; r < 3; r++) rect(-0.9 + r * 0.8, -0.1 + r * 0.8, -7.2 + i * 0.9, -6.3 + i * 0.9, (i + r) % 2 ? white : ink);
    for (const s of [-6, -12, -18]) for (const x of [-2.6, 2.6]) { const c = s === -6 ? gold : white; rect(s + 1.35, s + 1.55, x - 1.1, x + 1.1, c); for (const e of [-1, 1]) rect(s - 0.6, s + 1.35, x + e * 1.1 - 0.1, x + e * 1.1 + 0.1, c); }
    for (let k = 0; k < HUMPS.count; k++) for (let i = 0; i < 10; i++) rect(HUMPS.s + (k + 0.5) * HUMPS.length / HUMPS.count - 0.5, HUMPS.s + (k + 0.5) * HUMPS.length / HUMPS.count + 0.5, -7.2 + i * 1.44, -6.24 + i * 1.44, i % 2 ? white : gold);
    for (const r of RAMPS) for (const u of [1.2, 3.8, 6.4]) for (const sd of [-1, 1]) for (let i = 0; i < 6; i++) { const e = 0.5, p = [[u + (5 - i) * 0.22, i * e], [u + (4 - i) * 0.22, (i + 1) * e], [u + 0.9 + (4 - i) * 0.22, (i + 1) * e], [u + 0.9 + (5 - i) * 0.22, i * e]].map(([s, x]) => { const q = place(r.s + s, sd * x, 0.015); return g.vert(V(q.x, q.y, q.z), V(0, 1, 0), gold); }); sd > 0 ? g.quad(p[0], p[1], p[2], p[3]) : g.quad(p[3], p[2], p[1], p[0]); }
    this.mesh(g.geo(), mat || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { name: 'paint' });
  }
  pads() { // turbo arrows; they glow by themselves
    const g = new Bag(); for (const p of PADS) { const S = [p.s - 2.5, ...rows(p.s - 2.5, p.s + 2.5).slice(1)], v = []; for (const s of S) for (const x of [-1.5, 0, 1.5]) { const q = place(s, p.x + x, 0.02); v.push(g.vert(V(q.x, q.y, q.z), V(0, 1, 0), [1, 1, 1], x, s - p.s)); } for (let k = 0; k + 1 < S.length; k++) for (const c of [0, 1]) g.quad(v[k * 3 + c], v[k * 3 + c + 1], v[k * 3 + c + 4], v[k * 3 + c + 3]); }
    this.mesh(g.geo(), material({ roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }, { uT: this.uT }, { head: 'varying vec2 vQ;//frag\nvarying vec2 vQ;uniform float uT;', vert: 'vQ=uv;', color: `float f=(vQ.y+abs(vQ.x)*.75)*.8-uT*2.4,k=fract(f),aa=fwidth(vQ.y)*.8+.02,ch=smoothstep(0.,aa,k)*smoothstep(.5+aa,.5,k);vec2 r=abs(vQ)-vec2(1.28,2.28);float rim=smoothstep(-.02,.03,max(r.x,r.y));ch*=1.-rim;diffuseColor.rgb=mix(mix(vec3(.03,.1,.32),vec3(.05,.75,1.),ch),vec3(1.,.5,.04),rim);`, glow: 'totalEmissiveRadiance+=vec3(.05,1.,1.5)*ch+vec3(.9,.36,.02)*rim;' }), { name: 'turbo' });
  }
  // the PUDDLES of world.js, shallow and with a crooked shore, on top of the road; they mirror what stands around them. Call it after road().
  // water: colour of the bottom seen through it; rim: the wet ground around it; clear: 0..1 how much of the road shows through; shine: how much it still mirrors seen from above; rain: 0..1 rings of falling drops; sky: see mirrorSky
  puddles({ water = '#5a3d26', rim = '#4a2e1a', clear = 0.25, shine = 0.34, rain = 0, ripple = 1, sky = 1 } = {}) {
    if (!PUDDLES.length) return; const g = new Bag(), n = 16, m = 8, E = 1.36;
    for (const p of PUDDLES) { const v = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= m; i++) { const a = mix(-E, E, i / m), b = mix(-E, E, j / n), q = place(p.s + b * p.l, p.x + a * p.r, 0.014); v.push(g.vert(V(q.x, q.y, q.z), V(0, 1, 0), [1, 1, 1], a, b)); } for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { const k = j * (m + 1) + i; g.quad(v[k], v[k + 1], v[k + m + 2], v[k + m + 1]); } }
    const col = h => ({ value: new THREE.Color(h) }), mat = material({ roughness: 0.12, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }, { uN: this.uN, uT: this.uT, uWater: col(water), uRim: col(rim), uPud: { value: new THREE.Vector4(1 - clear, shine, rain, ripple) }, uPudSky: { value: sky } }, {
      head: `varying vec2 vQ;//frag\nvarying vec2 vQ;uniform sampler2D uN;uniform float uT,uPudSky;uniform vec3 uWater,uRim;uniform vec4 uPud;
        vec2 rings(vec2 p,float n){vec2 c=floor(p),f=fract(p)-.5;vec3 h=fract(sin(vec3(dot(c,vec2(127.1,311.7)),dot(c,vec2(269.5,183.3)),dot(c,vec2(41.3,289.1)))+n)*43758.5453);float t=fract(uT*(.9+.5*h.z)+h.x);vec2 d=f-(h.xy-.5)*.45;float l=length(d),w=l-t*.45;return d/max(l,.01)*sin(w*60.)*exp(-abs(w)*26.)*(1.-t)*smoothstep(.5,.42,l);}`,
      vert: 'vQ=uv;',
      color: `float shore=length(vQ)+(texture2D(uN,vW.xz*.09).r-.5)*.42+(texture2D(uN,vW.xz*.37+.4).r-.5)*.1,wetIn=smoothstep(1.03,.97,shore),soak=smoothstep(1.3,1.02,shore);
        diffuseColor.rgb=mix(uRim,uWater*(.75+.5*smoothstep(.4,1.,shore)),wetIn);diffuseColor.a=max(soak*soak*.62,wetIn*uPud.x);if(diffuseColor.a<.01)discard;`,
      rough: 'roughnessFactor=mix(.45,.08,wetIn);',
      mirror: `vec2 rip=(texture2D(uN,vW.xz*.19+vec2(uT*.03,uT*.02)).gb+texture2D(uN,vW.xz*.31-vec2(uT*.025,-uT*.03)).gb-1.)*.05*uPud.w;if(uPud.z>0.)rip+=(rings(vW.xz*1.7,0.)+rings(vW.xz*2.6+.5,3.))*.11*uPud.z;
        mirrorN=normalize(mirrorN+vec3(rip.x,0.,rip.y)*wetIn);mirror=mix(.35*soak,1.,wetIn);mirrorRough=mix(.35,.012,wetIn);mirrorF=mix(.06,uPud.y,wetIn);mirrorSky=uPudSky;
        float seen=mirror*(mirrorF+(1.-mirrorF)*pow(1.-clamp(dot(normalize(cameraPosition-vW),mirrorN),0.,1.),4.));diffuseColor.a=max(diffuseColor.a,seen*wetIn);` });
    this.mesh(g.geo(), mat, { name: 'puddles' });
  }
  // small animals that jump and cheer. seats: Vector3 of their feet; face: which way they look (y rotation); size
  crowd(seats, face, size = 1.15) {
    const uT = this.uT; const g = new Bag(), kind = [], put = (n, geo, trs, c) => { g.add(geo, trs, c); while (kind.length < g.p.length / 3) kind.push(n); }, B = new THREE.SphereGeometry(1, 8, 5), S = new THREE.OctahedronGeometry(1.1, 0), fur = [1, 1, 1], light = [1.5, 1.45, 1.35], ink = [0.05, 0.04, 0.05];
    put(0, B, TRS(0, 0.42, 0, 0.36, 0.44, 0.32), fur); put(0, B, TRS(0, 0.4, 0.09, 0.26, 0.32, 0.26), light); put(0, B, TRS(0, 1.02, 0, 0.36, 0.33, 0.33), fur); put(0, B, TRS(0, 0.94, 0.26, 0.17, 0.12, 0.12), light); put(0, S, TRS(0, 0.99, 0.37, 0.055, 0.04, 0.04), ink);
    for (const e of [-1, 1]) { put(0, S, TRS(e * 0.14, 1.09, 0.28, 0.05, 0.07, 0.04), ink); put(0, S, TRS(e * 0.42, 0.9, 0.05, 0.1, 0.3, 0.1, 0, 0, -e * 0.45), fur); put(0, S, TRS(e * 0.17, 0.04, 0.12, 0.13, 0.09, 0.19), fur); put(1, S, TRS(e * 0.27, 1.31, 0, 0.13, 0.13, 0.07), fur); put(2, S, TRS(e * 0.13, 1.56, -0.02, 0.08, 0.32, 0.06, 0, 0, -e * 0.14), fur); put(3, S, TRS(e * 0.22, 1.32, 0, 0.13, 0.24, 0.08, 0, 0, -e * 0.25), fur); }
    const geo = g.geo(); geo.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(kind), 1)); const n = seats.length; geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(seats.map(() => 1 + floor(rnd() * 3))), 1));
    const m = new THREE.InstancedMesh(geo, material({ vertexColors: true, roughness: 0.85 }, { uT }, { head: 'attribute float aPart,aKind;uniform float uT;//frag\n', vert: 'if(aPart>.5&&abs(aPart-aKind)>.5)transformed*=0.;float ph=float(gl_InstanceID)*1.7;transformed.y+=abs(sin(uT*(4.+mod(ph,2.))+ph))*.22;transformed.x+=sin(uT*3.+ph)*.05*position.y;' }), n); seats.forEach((p, i) => { m.setMatrixAt(i, TRS(p.x, p.y, p.z, size, size, size, 0, face + (rnd() - 0.5) * 0.7, 0)); m.setColorAt(i, new THREE.Color(pick(['#c98a4a', '#f0a24c', '#e8e0d4', '#9aa2b0', '#8a5a3c', '#f4c35a', '#e88a8a']))); }); m.computeBoundingSphere(); m.receiveShadow = true; m.name = 'crowd'; this.group.add(m);
  }
  // plants and other things standing in the land, many of each. kinds[name] = { geo, lod (simple shape for far away, optional), r reach, h height, low lowest ground, high highest ground, steep, gap room to the next one, far drawn up to, cast, tall, mat (optional) }
  // keep(x, z, near, r) says no to a place; near = nearest(x, z), r = reach. Returns { plant(kind, x, z, size), beside(count, kind, from, to, power, s0, s1, size0, size1), done() -> cull(camera) }
  scatter(kinds, { ground = groundY, keep = () => true, mat = null } = {}) {
    const uT = this.uT, group = this.group, at = Object.fromEntries(Object.keys(kinds).map(k => [k, []])), used = new Map();
  const free = (x, z, r) => { const i = floor(x / 6), j = floor(z / 6); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of used.get((i + a) * 1000 + j + b) || []) if (hypot(q[0] - x, q[1] - z) < r + q[2]) return false; return true; };
  const plant = (k, x, z, size) => { const K = kinds[k], n = nearest(x, z), r = K.r * size; if (n.dist < max(EDGE + 1.5 + (K.tall ? 0.6 : r), EDGE + r + 0.3)) return; if (!keep(x, z, n, r)) return; if (within(n.s, LENGTH - 5, 5) && n.dist < EDGE + 3 + r) return;
    if (abs(curveAt(n.s)) > 0.014 && n.dist < EDGE + 4.8 + r) return;
    const y = ground(x, z); if (y < K.low || y > (K.high || 48) || abs(ground(x + 1.5, z) - y) + abs(ground(x, z + 1.5) - y) > K.steep) return; const own = K.gap * size; if (own && !free(x, z, own)) return; if (own) { const c = floor(x / 6) * 1000 + floor(z / 6); used.has(c) ? used.get(c).push([x, z, own]) : used.set(c, [[x, z, own]]); }
    at[k].push([x, y - 0.12 * size, z, size]); };
  const beside = (n, k, d0, d1, pow, s0, s1, z0, z1) => { for (let i = 0; i < n; i++) { const s = s0 + rnd() * (s1 - s0), sd = rnd() < 0.5 ? -1 : 1, d = d0 + (d1 - d0) * rnd() ** pow, p = track(s); plant(typeof k === 'function' ? k(s) : k, p.x - p.tz * sd * d, p.z + p.tx * sd * d, mix(z0, z1, rnd())); } };
    const done = () => {
  const leafMat = mat || material({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }, { uT }, { head: 'uniform float uT;//frag\n', vert: 'vec2 ip=instanceMatrix[3].xz;float sw=position.y*position.y*.0016+length(position.xz)*.012;transformed.x+=sin(uT*1.3+ip.x*.3+ip.y*.2+position.y*.3)*sw;transformed.z+=cos(uT*1.1+ip.x*.2+position.x)*sw*.7;' });
  const CELL = 30, scatter = Object.entries(kinds).map(([k, K]) => { const cells = new Map(); for (const q of at[k]) { const c = floor(q[0] / CELL) + ',' + floor(q[2] / CELL); cells.has(c) ? cells.get(c).push(q) : cells.set(c, [q]); }
    const n = at[k].length, all = new Float32Array(n * 16), tint = new Float32Array(n * 3), list = []; let i = 0; for (const c of cells.values()) { const box = new THREE.Box3(), start = i; for (const [x, y, z, s] of c) { TRS(x, y, z, s, s * mix(0.9, 1.12, rnd()), s, 0, rnd() * 7, 0).toArray(all, i * 16); const l = mix(0.82, 1.12, rnd()), w = (rnd() - 0.5) * 0.16; tint.set([l + w, l, l - w], i * 3); box.expandByPoint(V(x, y, z)); box.expandByPoint(V(x, y + K.h * s, z)); i++; } const sp = box.getBoundingSphere(new THREE.Sphere()); sp.radius += K.r * 1.4 + 2.5; list.push({ sp, start, n: c.length }); }
    const m = new THREE.InstancedMesh(K.geo, K.mat || leafMat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = K.cast; m.receiveShadow = true; m.name = k; group.add(m); let m2 = null; if (K.lod) { m2 = new THREE.InstancedMesh(K.lod, K.mat || leafMat, n); m2.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m2.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); m2.frustumCulled = false; m2.name = k + ' far'; group.add(m2); } return { m, m2, all, tint, list, far: K.far, near: K.cast ? 34 : 0 }; });
  const fru = new THREE.Frustum(), pm = new THREE.Matrix4(), eye = V(), fwd = V(), oldEye = V(1e9, 0, 0), oldFwd = V(), mid = V();
  // only the cells of plants that the camera sees, or whose shadow it may see
  return function cull(camera) { camera.updateMatrixWorld(); camera.getWorldPosition(eye); camera.getWorldDirection(fwd); if (eye.distanceToSquared(oldEye) < 1 && fwd.dot(oldFwd) > 0.9998) return; oldEye.copy(eye); oldFwd.copy(fwd); fru.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); mid.copy(eye).addScaledVector(fwd, 18);
    for (const k of scatter) { k.m.count = 0; if (k.m2) k.m2.count = 0;
      for (const c of k.list) { const d = c.sp.center.distanceTo(eye) - c.sp.radius; if (d > k.far || !(fru.intersectsSphere(c.sp) || k.near && c.sp.center.distanceTo(mid) - c.sp.radius < k.near)) continue; const m = k.m2 && d > 28 ? k.m2 : k.m, n = m.count; m.instanceMatrix.array.set(k.all.subarray(c.start * 16, (c.start + c.n) * 16), n * 16); m.instanceColor.array.set(k.tint.subarray(c.start * 3, (c.start + c.n) * 3), n * 3); m.count += c.n; }
      for (const m of k.m2 ? [k.m, k.m2] : [k.m]) { m.visible = m.count > 0; for (const [a, w] of [[m.instanceMatrix, 16], [m.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * w); a.needsUpdate = true; } } } }
    };
    return { plant, beside, done };
  }
  // sky(g, w, h, env) paints a panorama: left to right all the way round, top to bottom from straight up to straight down. env = true asks for the small picture that lights and mirrors in things.
  sky(renderer, paint) {
    const make = env => { const t = texture(canvas(env ? 256 : 2048, env ? 128 : 1024, (g, w, h) => paint(g, w, h, env)), false); t.mapping = THREE.EquirectangularReflectionMapping; return t; }, background = make(false), source = make(true), pmrem = new THREE.PMREMGenerator(renderer), environment = pmrem.fromEquirectangular(source).texture; pmrem.dispose(); source.dispose(); return { background, environment };
  }
}
export const ringOf = (o, u, r, n = 8) => Array.from({ length: n }, (_, i) => { const a = -i / n * 2 * PI + PI; return [o + cos(a) * r, u + sin(a) * r]; }).reverse();
// where a direction (x, y, z) lies in the panorama of sky(): [across, down] from 0 to 1
export const inSky = (x, y, z) => { const l = hypot(x, y, z); return [Math.atan2(z, x) / (2 * PI) + 0.5, 0.5 - Math.asin(y / l) / PI]; };
