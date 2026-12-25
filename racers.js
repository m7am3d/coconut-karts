// Six beach karts and their animal drivers, all built here. One racer = 2 skinned meshes (kart with arms, driver) + the exhaust flames,
// and a glider that is only drawn while it is open. makeGhost() at the end: the see-through kart of the best run.
import * as THREE from 'three';
import { liveUniforms } from './mirror.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), rad = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);

// ---- shapes ----
export const ball = (rx, ry = rx, rz = rx, a = 14, b = 9) => new THREE.SphereGeometry(1, a, b).scale(rx, ry, rz);
export const ring = (r, t, a = 6, b = 24) => new THREE.TorusGeometry(r, t, a, b);
export function box(w, h, d, r = 0.03, seg = 1) { // rounded box
  const n = 2 * seg + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n), p = g.attributes.position, q = g.attributes.normal, half = [w / 2, h / 2, d / 2], o = V(), s = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    [p.getX(i), p.getY(i), p.getZ(i)].forEach((u, k) => { const j = Math.round((u + 0.5) * n); s[k] = j <= seg ? -1 : 1; o.setComponent(k, j <= seg ? j / seg - 1 : (j - seg - 1) / seg); });
    o.normalize(); q.setXYZ(i, o.x, o.y, o.z); p.setXYZ(i, ...[o.x, o.y, o.z].map((v, k) => s[k] * (half[k] - r) + v * r));
  }
  return g;
}
export function tube(points, r, closed = false, a = 6, b = points.length * 5) { return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => V(...p)), closed), b, r, a, closed); }
export const lathe = (points, n = 20) => new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), n);
// Rings along a path: sections { p: [x, y, z], w, h, e }: half width, half height, squareness (2 = round). `v` runs 0..1 along it. flat: rings stay upright (for bodies along z)
export function loft(secs, { n = 16, sub = 1, flat = false } = {}) {
  if (sub > 1) { const at = i => secs[clamp(i, 0, secs.length - 1)], cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3), out = []; for (let i = 0; i < secs.length - 1; i++) for (let j = 0; j < sub; j++) { const s = [-1, 0, 1, 2].map(k => at(i + k)), f = g => cr(...s.map(g), j / sub); out.push({ p: [0, 1, 2].map(k => f(q => q.p[k])), w: Math.max(0.002, f(q => q.w)), h: Math.max(0.002, f(q => q.h)), e: secs[i].e }); } secs = [...out, secs.at(-1)]; }
  const pos = [], v = [], idx = [], round = [], m = secs.length; let side = null; const t = V(), up = V(), c = V();
  secs.forEach((s, i) => {
    if (flat) t.set(0, 0, 1); else t.set(...secs[Math.min(m - 1, i + 1)].p).sub(V(...secs[Math.max(0, i - 1)].p)).normalize();
    side = (side || (Math.abs(t.x) > 0.9 ? V(0, 0, 1) : V(1, 0, 0))).clone().addScaledVector(t, -t.dot(side || (Math.abs(t.x) > 0.9 ? Z : X))).normalize(); up.crossVectors(t, side);
    for (let j = 0; j < n; j++) { const a = j / n * 2 * Math.PI, e = 2 / (s.e || 2), x = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** e * s.w, y = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** e * s.h; c.set(...s.p).addScaledVector(side, x).addScaledVector(up, y); pos.push(c.x, c.y, c.z); v.push(i / (m - 1)); }
  });
  for (let i = 0; i < m - 1; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; idx.push(a, b, a + n, b, b + n, a + n); round.push((j + 0.5) / n, (j + 0.5) / n); }
  for (const i of [0, m - 1]) { const at = pos.length / 3; for (let j = 0; j < n; j++) { pos.push(...pos.slice((i * n + j) * 3, (i * n + j) * 3 + 3)); v.push(i ? 1 : 0); } pos.push(...secs[i].p); v.push(i ? 1 : 0); for (let j = 0; j < n; j++) i ? idx.push(at + j, at + (j + 1) % n, at + n) : idx.push(at + (j + 1) % n, at + j, at + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('v', new THREE.Float32BufferAttribute(v, 1));
  let vol = 0; const P = k => V(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); for (let i = 0; i < idx.length; i += 3) vol += P(idx[i]).dot(P(idx[i + 1]).cross(P(idx[i + 2]))); if (vol < 0) { idx.reverse(); while (round.length < idx.length / 3) round.push(-1); round.reverse(); }
  g.setIndex(idx); g.computeVertexNormals(); g.userData.round = round; return g;
}
const limb = (len, r0, r1, n = 9) => loft([[r0, 0.15], [r0 * 0.6, 0.8], [0, 1]].map(([y, k]) => ({ p: [0, y, 0], w: r0 * k, h: r0 * k })).concat([[0, 1], [r1 * 0.6, 0.8], [r1, 0.15]].map(([y, k]) => ({ p: [0, -len - y, 0], w: r1 * k, h: r1 * k }))), { n });
// A direction on a head: lon 0 = front (-z), + = right; lat up. In degrees
const dir = (lon, lat) => V(Math.sin(lon * rad) * Math.cos(lat * rad), Math.sin(lat * rad), -Math.cos(lon * rad) * Math.cos(lat * rad));
const on = (H, lon, lat, k = 1) => { const d = dir(lon, lat); return V(H.C[0] + d.x * H.R[0] * k, H.C[1] + d.y * H.R[1] * k, H.C[2] + d.z * H.R[2] * k); };
// A painted stripe lying on an ellipsoid: path of [lon, lat], width in metres at each point; its edges dip into the surface so nothing floats
function stripe(H, path, widths, lift = 0.007, steps = 4) {
  const pts = [], N = (path.length - 1) * steps, idx = [], pos = [], nor = [], c = new THREE.CatmullRomCurve3(path.map(p => dir(...p)));
  const lerpW = t => { const u = t * (widths.length - 1), i = Math.min(widths.length - 2, Math.floor(u)); return mix(widths[i], widths[i + 1], u - i); }, el = d => V(d.x * H.R[0], d.y * H.R[1], d.z * H.R[2]), nr = d => V(d.x / H.R[0], d.y / H.R[1], d.z / H.R[2]).normalize();
  for (let i = 0; i <= N; i++) pts.push(c.getPoint(i / N).normalize());
  pts.forEach((d, i) => { const p = el(d), n = nr(d), t = el(pts[Math.min(N, i + 1)]).sub(el(pts[Math.max(0, i - 1)])).normalize(), s = V().crossVectors(t, n).normalize(), w = lerpW(i / N) / 2; [-1, -0.8, 0, 0.8, 1].forEach(k => { const q = p.clone().addScaledVector(s, k * w), e = V(q.x / H.R[0], q.y / H.R[1], q.z / H.R[2]).normalize(), m = nr(e), g = el(e).addScaledVector(m, Math.abs(k) === 1 ? -0.004 : lift); pos.push(g.x + H.C[0], g.y + H.C[1], g.z + H.C[2]); nor.push(m.x, m.y, m.z); }); });
  for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j; idx.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}

// ---- one vertex-coloured mesh out of many shapes ----
const colours = new Map(), col = h => { if (!colours.has(h)) colours.set(h, new THREE.Color(h)); return colours.get(h); };
export class Builder {
  constructor() { this.a = { position: [], normal: [], color: [], surf: [], skinIndex: [], skinWeight: [], skinLid: [] }; }
  // color: hex, or (centre of a triangle, v, place round a loft 0..1) => hex, which gives crisp edges along the mesh lines. m: Matrix4 or [x, y, z]. bone: index, or (point, v) => [i, wi, j, wj]
  add(geo, color, { m, bone = 0, base, rough = 0.6, metal = 0, glow = 0, lid } = {}) {
    const round = geo.userData.round, g = geo.index ? geo.toNonIndexed() : geo; if (Array.isArray(m)) m = new THREE.Matrix4().makeTranslation(...m); if (m) g.applyMatrix4(m);
    const flip = m && m.determinant() < 0, p = g.attributes.position, n = g.attributes.normal, vv = g.attributes.v, A = this.a, order = flip ? [0, 2, 1] : [0, 1, 2], mid = V(), P = V(), W = V();
    for (let i = 0; i < p.count; i += 3) {
      const at = vv ? (vv.getX(i) + vv.getX(i + 1) + vv.getX(i + 2)) / 3 : 0; mid.set(0, 0, 0); for (let k = 0; k < 3; k++) mid.add(P.fromBufferAttribute(p, i + k)); mid.divideScalar(3);
      const c = col(typeof color === 'function' ? color(mid, at, round?.[i / 3] ?? -1) : color);
      for (const k of order) { P.fromBufferAttribute(p, i + k); const w = typeof bone === 'function' ? bone(P, vv ? vv.getX(i + k) : 0) : [bone, 1, 0, 0]; W.copy(P); if (base) W.add(base); A.position.push(W.x, W.y, W.z); A.normal.push(n.getX(i + k), n.getY(i + k), n.getZ(i + k)); A.color.push(c.r, c.g, c.b); A.surf.push(rough, metal, glow); A.skinIndex.push(w[0], w[2], 0, 0); A.skinWeight.push(w[1], w[3], 0, 0); A.skinLid.push(...(lid ? lid(P) : [0, 0, 0])); }
    }
    return this;
  }
  geometry(skin = false) {
    const names = Object.keys(this.a).filter(k => skin || !k.startsWith('skin')), size = { skinIndex: 4, skinWeight: 4 }, seen = new Map(), out = Object.fromEntries(names.map(k => [k, []])), idx = [], n = this.a.position.length / 3;
    for (let i = 0; i < n; i++) { let key = ''; for (const k of names) { const s = size[k] || 3; for (let j = 0; j < s; j++) key += Math.round(this.a[k][i * s + j] * (k === 'normal' ? 200 : 20000)) + ','; } let at = seen.get(key); if (at === undefined) { at = seen.size; seen.set(key, at); for (const k of names) { const s = size[k] || 3; for (let j = 0; j < s; j++) out[k].push(this.a[k][i * s + j]); } } idx.push(at); }
    const g = new THREE.BufferGeometry(); for (const k of names) g.setAttribute(k, k === 'skinIndex' ? new THREE.Uint16BufferAttribute(out[k], 4) : new THREE.Float32BufferAttribute(out[k], size[k] || 3)); g.setIndex(idx); return g;
  }
}
// roughness, metal and glow come per vertex. Smooth parts (roughness under about .4) are lacquered: a clear coat that mirrors the live cube around the player's kart
// (mirror.js), or else scene.environment, or else a small painted sky, with a sharp glint of the sun on top. Fur, tyres and cloth stay matt.
export function paint(extra = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...extra });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, liveUniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 surf;varying vec3 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf=surf;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSurf;uniform samplerCube uLive;uniform float uLiveOn;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vSurf.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vSurf.y;')
      .replace('#include <emissivemap_fragment>', `vec3 eyeDir=normalize(vViewPosition),mir=inverseTransformDirection(reflect(-eyeDir,normal),viewMatrix);
        float lacquer=smoothstep(.46,.3,vSurf.x)*(1.-vSurf.y),edge=pow(1.-max(dot(eyeDir,normal),0.),4.),soft=mix(vSurf.x,.05,lacquer);
        vec3 sky=mix(vec3(.30,.27,.18),mix(vec3(.85,.95,1.),vec3(.30,.55,.95),smoothstep(.1,.9,mir.y)),smoothstep(-.12,.1,mir.y));
        #if defined(USE_ENVMAP)&&defined(ENVMAP_TYPE_PMREM)
        sky=textureLod(envMap,envMapRotation*mir,roughnessToMip(soft)).rgb;
        #endif
        if(uLiveOn>.5&&vSurf.x<.5)sky=mix(sky,min(textureLod(uLive,mir,soft*6.).rgb,vec3(8.)),smoothstep(.5,.4,vSurf.x));
        totalEmissiveRadiance+=sky*mix(vec3(mix((.03+.5*edge)*(1.-vSurf.x),.07+.75*edge,lacquer)),diffuseColor.rgb*.9,vSurf.y)+diffuseColor.rgb*vSurf.z;
        if(uLiveOn>.5){ // coloured light from around at night, and a soft rim that lifts fur and tyres off a dark road
          vec3 near=min(textureLod(uLive,inverseTransformDirection(normal,viewMatrix),5.).rgb,vec3(2.));float dark=1.-smoothstep(.12,.6,dot(near,vec3(.3,.6,.1)));
          totalEmissiveRadiance+=near*dark*(diffuseColor.rgb*1.1+edge*.5*(1.-lacquer));}`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        #if NUM_DIR_LIGHTS>0
        {float h=max(dot(normal,normalize(directLight.direction+eyeDir)),0.);reflectedLight.directSpecular+=directLight.color*lacquer*(pow(h,1400.)*2.+pow(h,90.)*.07);} // the light's colour already carries its shadow
        #endif`);
  };
  m.customProgramCacheKey = () => 'kart-paint'; return m;
}

// The same for a driver, with eyelids: `skinLid` says where on an eye a point lies, and what the two painted lids cover gets the colour of the skin and a dark lash line.
// uLid: height of the upper lid (1.2 = wide open, -0.9 = shut), how much lower it is at the nose, height of the lower lid, its arch. uShut: how far each eye is shut
function faceMaterial(u) {
  const m = paint(), base = m.onBeforeCompile; m.onBeforeCompile = s => {
    base(s); Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replaceAll('vSurf', 'vSurfIn').replace('#include <common>', '#include <common>\nattribute vec3 skinLid;varying vec3 vLid;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLid=skinLid;');
    s.fragmentShader = s.fragmentShader.replace('varying vec3 vSurf;', 'varying vec3 vSurfIn,vLid;vec3 vSurf;uniform vec4 uLid;uniform vec2 uShut,uGaze;uniform vec3 uLidColor;').replace('#include <color_fragment>', `#include <color_fragment>
      vSurf=vSurfIn;
      if(abs(vLid.z)>.5){
        vec2 p=vLid.xy+(abs(vLid.z)>1.5?uGaze:vec2(0.));float q=1.-min(p.x*p.x,1.),shut=vLid.z<0.?uShut.x:uShut.y,w=fwidth(p.y)+.02;
        float top=mix(uLid.x+uLid.y*p.x*sign(vLid.z)-.12*(1.-q),-.62-.3*q,shut),low=uLid.z+uLid.w*q;low=mix(low,min(low,-.62-.3*q),shut);
        float lash=smoothstep(top-.15-w,top-.15+w,p.y),skin=max(smoothstep(top-w,top+w,p.y),1.-smoothstep(low-w,low+w,p.y));
        diffuseColor.rgb=mix(mix(diffuseColor.rgb,vec3(.012),lash*.92),uLidColor,skin);vSurf=mix(vSurf,vec3(.75,0.,0.),max(skin,lash));
      }`);
  }; m.customProgramCacheKey = () => 'kart-face'; return m;
}

// ---- bones: wheel 0-3, suspension 4-7, then these ----
const B = Object.fromEntries(['w0', 'w1', 'w2', 'w3', 'a0', 'a1', 'a2', 'a3', 'root', 'steer', 'torso', 'head', 'eyeL', 'eyeR', 'mouth', 'earL', 'earR', 't0', 't1', 't2', 's0', 's1', 's2', 'upL', 'upR', 'foL', 'foR', 'haL', 'haR', 'pupL', 'pupR', 'browL', 'browR'].map((k, i) => [k, i]));
const WHEELS = [[-0.62, -0.72], [0.62, -0.72], [-0.62, 0.72], [0.62, 0.72]], REST = -0.17, TORSO = V(0, 0.02, 0.2), NECK = V(0, 0.5, 0.17), STEER = V(0, 0.34, -0.3), TILT = new THREE.Quaternion().setFromAxisAngle(X, -0.5), RIM = 0.155, SHOULDER = V(0.17, 0.4, 0.0), UP = 0.27, FORE = 0.27, PIPE = 0.98;
const INK = 0x14161c, RUBBER = 0x24262b, STEEL = 0xc4ccd4, WHITE = 0xfffaf0;

// a tread block without its hidden underside, narrower at the top
const LUG = () => { const g = new THREE.BoxGeometry(0.108, 0.05, 0.07), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.88); p.setZ(i, p.getZ(i) * 0.78); } g.setIndex([...g.index.array].filter((_, i) => Math.floor(i / 6) !== 3)); return g; };

// ---- the kart ----
function buildKart(b, c) {
  const at = (x, y, z, r) => { const m = new THREE.Matrix4(); if (r) m.makeRotationFromEuler(new THREE.Euler(...r)); return m.setPosition(x, y, z); }, root = { bone: B.root }, main = { bone: B.root, rough: 0.28 }, dark = { bone: B.root, rough: 0.75 }, chrome = { bone: B.root, rough: 0.3, metal: 0.75 };
  b.add(box(0.74, 0.1, 1.78, 0.045), 0x34383f, { ...dark, m: [0, -0.22, 0.02] });
  const sec = (z, y, w, h, e = 2.8) => ({ p: [0, y, z], w, h, e });
  // nose with a broad stripe, tail, side pods
  b.add(loft([sec(-1.0, -0.12, 0.13, 0.03), sec(-0.985, -0.115, 0.2, 0.065), sec(-0.93, -0.1, 0.265, 0.105), sec(-0.8, -0.06, 0.3, 0.16), sec(-0.62, -0.02, 0.315, 0.21), sec(-0.46, 0.005, 0.345, 0.25), sec(-0.37, 0.01, 0.36, 0.262), sec(-0.33, 0.01, 0.345, 0.25)], { n: 22, flat: true }), (p, v, u) => p.z > -0.332 ? 0x2b2e35 : Math.abs(u - 0.25) < 0.09 ? c.accent : c.main, main);
  b.add(loft([sec(0.5, 0.0, 0.33, 0.17), sec(0.56, 0.0, 0.36, 0.19), sec(0.78, -0.01, 0.35, 0.17), sec(0.93, -0.03, 0.31, 0.13), sec(0.985, -0.04, 0.25, 0.09), sec(1.0, -0.04, 0.18, 0.05)], { n: 22, flat: true }), (p, v, u) => Math.abs(u - 0.25) < 0.09 ? c.accent : c.main, main);
  for (const s of [-1, 1]) {
    b.add(loft([[-0.35, 0.05, 0.05], [-0.33, 0.1, 0.09], [-0.24, 0.145, 0.125], [0.0, 0.155, 0.135], [0.24, 0.145, 0.125], [0.33, 0.1, 0.09], [0.35, 0.05, 0.05]].map(([z, w, h]) => ({ p: [s * 0.47, -0.1, z], w, h, e: 2.7 })), { n: 20, flat: true }), (p, v, u) => u > 0 && Math.min(u, 1 - u) < 0.05 || Math.abs(u - 0.5) < 0.05 ? c.accent : c.main, main);
    b.add(ball(0.062, 0.062, 0.05, 12, 5), WHITE, { bone: B.root, rough: 0.2, glow: 0.35, m: [s * 0.2, 0.1, -0.85] }).add(ring(0.062, 0.018, 5, 14), STEEL, { ...chrome, m: [s * 0.2, 0.1, -0.86] });
    b.add(ball(0.042, 0.042, 0.03, 9, 4), 0xff2a1c, { bone: B.root, rough: 0.2, glow: 0.7, m: [s * 0.23, 0.03, 0.965] });
    b.add(tube([[s * 0.12, 0.2, 0.6], [s * 0.24, 0.24, 0.66], [s * 0.27, 0.22, 0.8], [s * 0.25, 0.2, PIPE - 0.02]], 0.036, false, 7, 9), STEEL, chrome);
    b.add(lathe([[0, 0.1], [0.035, 0.1], [0.045, 0.2], [0.062, 0.2], [0.05, 0.05], [0.036, 0.0]].map(([r, y]) => [r, -y]), 14), p => p.z > PIPE - 0.012 || Math.hypot(p.x - s * 0.25, p.y - 0.2) < 0.036 ? 0x3a2b26 : STEEL, { ...chrome, m: at(s * 0.25, 0.2, PIPE - 0.2, [-Math.PI / 2, 0, 0]) });
  }
  // bumper bars: two rails and posts at each end
  for (const [z, d, ys] of [[-1.0, -1, [-0.2, -0.03]], [0.99, 1, [-0.2, 0.0]]]) {
    for (const y of ys) b.add(tube([[-0.3, y, z - d * 0.2], [-0.37, y, z - d * 0.06], [-0.3, y, z + d * 0.025], [0, y, z + d * 0.035], [0.3, y, z + d * 0.025], [0.37, y, z - d * 0.06], [0.3, y, z - d * 0.2]], 0.024, false, 6, 18), STEEL, chrome);
    for (const x of [-0.17, 0.17]) b.add(new THREE.BoxGeometry(0.04, ys[1] - ys[0] + 0.03, 0.04), c.accent, { ...main, m: [x, (ys[0] + ys[1]) / 2, z + d * 0.033] });
  }
  // engine
  b.add(box(0.26, 0.15, 0.22, 0.03), 0x4a4f58, { ...dark, m: [0, 0.22, 0.66] }); for (let i = 0; i < 4; i++) b.add(new THREE.BoxGeometry(0.3, 0.016, 0.26), STEEL, { ...chrome, m: [0, 0.185 + i * 0.035, 0.66] }); b.add(ball(0.075, 0.035, 0.075, 14, 6), c.accent, { ...main, m: [0, 0.32, 0.66] });
  // seat
  const sh = c.seat; b.add(box(0.5, sh, 0.1, 0.048), c.main, { ...main, m: at(0, 0.02 + sh / 2, 0.47, [0.18, 0, 0]) }).add(box(0.4, sh - 0.08, 0.06, 0.028), 0x33363e, { ...dark, m: at(0, 0.03 + sh / 2, 0.432, [0.18, 0, 0]) }).add(box(0.46, 0.1, 0.42, 0.04), 0x33363e, { ...dark, m: [0, -0.04, 0.22] });
  b.add(box(0.52, 0.05, 0.12, 0.022), c.accent, { ...main, m: at(0, 0.02 + sh * 0.72, 0.482, [0.18, 0, 0]) });
  // steering column and wheel
  b.add(tube([[0, 0.17, -0.47], [0, 0.33, -0.31]], 0.022, false, 7, 1), STEEL, chrome);
  const wm = new THREE.Matrix4().makeRotationFromQuaternion(TILT), st = { bone: B.steer, base: STEER };
  b.add(ring(RIM, 0.021, 7, 26), 0x2a2c33, { ...st, rough: 0.55, m: wm }).add(new THREE.TorusGeometry(RIM, 0.0235, 7, 4, 0.36).rotateZ(Math.PI / 2 - 0.18), c.main, { ...st, rough: 0.55, m: wm }); b.add(ball(0.045, 0.045, 0.025, 14, 7), c.main, { ...st, rough: 0.3, m: wm });
  for (const a of [90, 200, 340]) b.add(new THREE.BoxGeometry(RIM, 0.026, 0.014), STEEL, { ...st, rough: 0.35, metal: 0.6, m: wm.clone().multiply(at(Math.cos(a * rad) * RIM / 2, Math.sin(a * rad) * RIM / 2, -0.005, [0, 0, a * rad])) });
  // wheels: fat tyre, two rows of lugs reaching exactly 0.28, dished rim
  WHEELS.forEach(([x, z], i) => {
    const s = Math.sign(x), base = V(x, REST, z), tm = new THREE.Matrix4().makeRotationZ(-s * Math.PI / 2), o = { bone: i, base };
    b.add(lathe([[0.15, -0.1], [0.2, -0.125], [0.25, -0.11], [0.265, -0.05], [0.265, 0.05], [0.25, 0.11], [0.2, 0.125], [0.15, 0.1]], 22), RUBBER, { ...o, rough: 0.9, m: tm });
    for (let k = 0; k < 14; k++) for (const e of [-1, 1]) { const a = (k + (e > 0 ? 0.5 : 0)) / 14 * 2 * Math.PI; b.add(LUG(), 0x33363c, { ...o, rough: 0.9, m: new THREE.Matrix4().makeRotationX(a).multiply(at(e * 0.058, 0.2535, 0, [0, e * 0.22, 0])) }); }
    b.add(lathe([[0, 0.03], [0.05, 0.03], [0.07, 0.045], [0.12, 0.05], [0.145, 0.085], [0.155, 0.112], [0.168, 0.1]].reverse(), 16), p => Math.hypot(p.y, p.z) > 0.12 ? c.accent : c.rim, { ...o, rough: 0.3, m: tm }); b.add(lathe([[0.16, -0.09], [0.05, -0.07], [0, -0.07]].reverse(), 14), 0x3b3f47, { ...o, m: tm });
    b.add(ball(0.04, 0.03, 0.04, 8, 4), c.accent, { ...o, rough: 0.3, m: tm.clone().multiply(at(0, 0.045, 0)) }); for (let k = 0; k < 5; k++) { const a = k / 5 * 2 * Math.PI; b.add(ball(0.017, 0.013, 0.017, 5, 3), 0x3b3f47, { ...o, m: tm.clone().multiply(at(Math.cos(a) * 0.09, 0.048, Math.sin(a) * 0.09)) }); }
    // suspension: lower and upper arm, upright and spring; the bone shears, so both ends stay joined
    const q = { bone: 4 + i, rough: 0.35, metal: 0.6 }; for (const dz of [-0.11, 0.11]) b.add(tube([[s * 0.24, REST - 0.05, z + dz], [s * 0.52, REST - 0.05, z]], 0.017, false, 5, 1), STEEL, q).add(tube([[s * 0.24, REST + 0.06, z + dz * 0.8], [s * 0.52, REST + 0.05, z]], 0.014, false, 5, 1), STEEL, q);
    b.add(new THREE.BoxGeometry(0.05, 0.15, 0.07), 0x3b3f47, { bone: 4 + i, m: [s * 0.51, REST, z] });
    const coil = []; for (let k = 0; k <= 24; k++) { const t = k / 24, a = t * 4 * 2 * Math.PI; coil.push([s * mix(0.33, 0.45, t) + Math.cos(a) * 0.036, mix(0.13, REST - 0.03, t), z + Math.sin(a) * 0.036]); } b.add(tube(coil, 0.0105, false, 3, 26), c.accent, { bone: 4 + i, rough: 0.35 }); b.add(tube([[s * 0.32, 0.15, z], [s * 0.455, REST - 0.05, z]], 0.017, false, 6, 1), 0x3b3f47, { bone: 4 + i });
  });
  // arms and gloves (they stay in first person)
  for (const s of [-1, 1]) {
    const R = s > 0; b.add(limb(UP, 0.055, 0.042), c.fur, { bone: R ? B.upR : B.upL, rough: 0.8 }).add(limb(FORE, 0.042, 0.034), c.fur, { bone: R ? B.foR : B.foL, rough: 0.8 }).add(loft([[0.045, 0.03], [0.04, 0.046], [0.0, 0.05], [-0.035, 0.05], [-0.042, 0.03]].map(([y, k]) => ({ p: [0, y - FORE, 0], w: k, h: k })), { n: 12 }), c.main, { bone: R ? B.foR : B.foL, rough: 0.6 });
    const h = { bone: R ? B.haR : B.haL, rough: 0.65 }, g = (geo, k, x, y, z, r) => b.add(geo, k, { ...h, m: at(x, y, z, r) });
    g(ball(0.05, 0.062, 0.042, 14, 9), c.glove, 0.024, 0, 0.03, [0, 0.5, 0]);
    for (let k = 0; k < 4; k++) { const y = -0.045 + k * 0.03; b.add(tube([[0.05, y, 0.03], [0.05, y, -0.008], [0.026, y, -0.036], [-0.012, y, -0.034], [-0.026, y, -0.014]], 0.0165, false, 5, 5), c.glove, h).add(ball(0.0165, 0.0165, 0.0165, 5, 3), c.glove, { ...h, m: [-0.026, y, -0.014] }); }
    b.add(tube([[0.01, s * 0.03, 0.046], [-0.012, s * 0.062, 0.04], [-0.018, s * 0.092, 0.026]], 0.019, false, 7, 6), c.glove, h).add(ball(0.019, 0.019, 0.019, 8, 6), c.glove, { ...h, m: [-0.018, s * 0.092, 0.026] });
  }
}

// ---- the drivers ----
const chain = (first, k = 3) => (p, v) => { const x = clamp(v * k - 0.5, 0, k - 1), i = Math.min(k - 2, Math.floor(x)), f = x - i; return [first + i, 1 - f, first + i + 1, f]; };
function face(H, D) { // helpers for things on a head; the head's own origin is the neck
  const b = D.b, h = { bone: B.head, base: NECK, rough: 0.75 };
  const F = {
    h, put: (geo, c, m, o) => b.add(geo, c, { ...h, m, ...o }), paint: (c, path, w, o) => b.add(stripe(o?.on || H, path, w, o?.lift, o?.steps), c, { ...h, ...o }),
    // a soft spot of another colour: a flat ball half sunk in the surface
    spot: (c, lon, lat, r, r2 = r, k = 0.985, o) => { const p = on(H, lon, lat, k), n = p.clone().sub(V(...H.C)); n.set(n.x / H.R[0] ** 2, n.y / H.R[1] ** 2, n.z / H.R[2] ** 2).normalize(); b.add(ball(r, r2, r * 0.22, 12, 5), c, { ...h, ...o, m: new THREE.Matrix4().lookAt(n, V(), Y).setPosition(p) }); },
    // white, iris, pupil and glint. The pupils turn round a point behind the eye; the lids are painted on by faceMaterial, which needs to know where on the eye a point lies
    eyes: (lon, lat, r, iris, k = 0.95, at) => { D.lid.value.set(D.skin); for (const s of [-1, 1]) { const p = at ? V(s * at[0], at[1], at[2]) : on(H, s * lon, lat, k), i = s < 0 ? 0 : 1, base = NECK.clone().add(p), turn = new THREE.Matrix4().makeRotationY(-s * lon * 0.55 * rad), q = (x, y, z, kind) => ({ bone: (kind > 1 ? B.pupL : B.eyeL) + i, base, rough: 0.15, m: turn.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z)), lid: P => [P.x / r, P.y / (r * 1.2), s * kind] }); D.eyes[i] = p; D.pupils[i] = V(0, 0, r * 0.9).applyMatrix4(turn);
      b.add(ball(r, r * 1.2, r * 0.6, 16, 11), WHITE, q(0, 0, 0, 1)).add(ball(r * 0.72, r * 0.86, r * 0.3, 14, 7), iris, q(-s * r * 0.12, 0, -r * 0.4, 2)).add(ball(r * 0.52, r * 0.64, r * 0.24, 14, 7), INK, q(-s * r * 0.12, 0, -r * 0.52, 2)).add(ball(r * 0.2, r * 0.22, r * 0.1, 6, 4), 0xffffff, { ...q(-s * r * 0.12 + r * 0.2, r * 0.3, -r * 0.7, 2), glow: 0.5 }); } },
    brows: (c, lon, lat, r, r2) => { for (const s of [-1, 1]) { const p = on(H, s * lon, lat, 0.985), i = s < 0 ? 0 : 1; D.brows[i] = p; F.spot(c, s * lon, lat, r, r2, 0.985, { bone: B.browL + i }); } },
    mouth: (x, y, z, w, h2) => { D.mouth = V(x, y, z); const o = { bone: B.mouth, base: NECK.clone().add(D.mouth), rough: 0.5 }; b.add(ball(w, h2, 0.03, 14, 9), 0x7a1f28, o).add(ball(w * 0.62, h2 * 0.45, 0.02, 10, 6), 0xff7d86, { ...o, m: [0, -h2 * 0.42, -0.018] }).add(ball(w * 0.7, h2 * 0.26, 0.018, 10, 5), WHITE, { ...o, m: [0, h2 * 0.6, -0.016] }); },
    ear: (s, p, list) => { D.ears[s < 0 ? 0 : 1] = V(s * p[0], p[1], p[2]); const o = { bone: s < 0 ? B.earL : B.earR, base: NECK.clone().add(D.ears[s < 0 ? 0 : 1]), rough: 0.8 }; for (const [r, c, x, y, z, turn = 0] of list) b.add(ball(...r, 16, 8), c, { ...o, m: new THREE.Matrix4().makeRotationZ(-s * turn).setPosition(s * x, y, z) }); },
    goggles: (c, lat, r, lon = 24, R = H) => { for (const s of [-1, 1]) { const p = on(R, s * lon, lat, 1.03), m = new THREE.Matrix4().lookAt(p.clone().sub(V(...H.C)), V(), Y).setPosition(p); b.add(ring(r, 0.022, 5, 16), c, { ...h, rough: 0.4, m }).add(ball(r, r, 0.022, 12, 4), 0x2c5f86, { ...h, rough: 0.08, m }); } b.add(stripe(R, [0, 60, 120, 180, 240, 300, 360].map(l => [l, lat - 14 * (1 - Math.cos(l * rad)) / 2]), [0.05, 0.05], 0.016, 6), 0x2f3238, h); },
  };
  return F;
}
const smile = (F, H, c = INK, lon = 26, lat = -30, sag = 9) => F.paint(c, [[-lon, lat], [-lon * 0.5, lat - sag * 0.75], [0, lat - sag], [lon * 0.5, lat - sag * 0.75], [lon, lat]], [0.004, 0.017, 0.019, 0.017, 0.004]);
function body(D, c, w = 0.21, d = 0.17, h = 0.27) {
  const o = { bone: B.torso, base: TORSO, rough: 0.8 }; D.b.add(loft([[-0.02, 0.6], [0.02, 0.88], [0.12, 1], [0.24, 0.96], [0.36, 0.74], [0.45, 0.45], [0.5, 0.2]].map(([y, k]) => ({ p: [0, y * h / 0.27, 0], w: w * k, h: d * k })), { n: 18 }), (p, v, u) => Math.abs(u - 0.25) < 0.16 && c.belly ? c.belly : c.coat || c.fur, o);
  for (const s of [-1, 1]) D.b.add(tube([[s * 0.1, 0.04, 0.12], [s * 0.15, 0.09, -0.08], [s * 0.15, 0.03, -0.32]], 0.07, false, 9, 6), c.fur, { bone: B.root, rough: 0.8 });
}
function scarf(D, c, c2) {
  const o = { bone: B.torso, base: TORSO, rough: 0.85 }; D.b.add(ring(0.135, 0.052, 7, 18), c, { ...o, m: new THREE.Matrix4().makeRotationX(Math.PI / 2 + 0.12).setPosition(0, 0.44, -0.01) }).add(ball(0.055, 0.055, 0.05, 10, 7), c, { ...o, m: [-0.1, 0.45, 0.15] });
  D.scarf = [-0.1, 0.45, 0.17]; const L = 0.62; for (const [x, k] of [[0, 1], [0.05, 0.82]]) D.b.add(loft([0, 0.1, 0.25, 0.45, 0.7, 0.9, 1].map(v => ({ p: [x * v, -0.02 * x * 20, v * L * k], w: mix(0.035, 0.085, v), h: 0.014, e: 2.6 })), { n: 8, flat: true }), (p, v) => v > 0.6 && v < 0.78 || v > 0.93 ? c2 : c, { bone: chain(B.s0), base: TORSO.clone().add(V(...D.scarf)), rough: 0.85 });
  D.scarfStep = L / 3;
}
function tail(D, pts, radii, color, o = {}) { D.tail = pts; D.b.add(loft(pts.map((p, i) => ({ p, w: radii[i], h: radii[i] * (o.flat || 1) })), { n: 14, sub: o.sub || 4 }), (p, v) => color(v), { bone: chain(B.t0), base: TORSO, rough: 0.85 }); }

const RACERS = [
  { id: 'panda', skin: 0xa83c15, name: 'Maple', color: 0x12b5b0, c: { main: 0x0fb3ae, accent: 0xffe9c4, rim: 0xffb02e, fur: 0x4a1d12, belly: 0x4a1d12, coat: 0xb8451b, glove: 0xfff4de, seat: 0.42 }, draw(D, c) {
    const fur = 0xc24a1c, cream = 0xffedd2, H = { C: [0, 0.3, 0], R: [0.34, 0.3, 0.3] }, F = face(H, D); body(D, c); F.put(ball(...H.R, 24, 16), fur, H.C);
    for (const s of [-1, 1]) { F.put(ball(0.13, 0.1, 0.11, 14, 9), cream, [s * 0.2, 0.2, -0.17]); F.paint(0x7a2a12, [[s * 30, 2], [s * 37, -18], [s * 44, -34]], [0.07, 0.075, 0.03], { lift: 0.022 }); F.ear(s, [0.22, 0.52, 0.02], [[[0.135, 0.15, 0.05], cream, 0.045, 0.07, 0.0, 0.5], [[0.105, 0.12, 0.05], 0x6b2413, 0.043, 0.062, -0.014, 0.5], [[0.1, 0.115, 0.05], fur, 0.043, 0.062, 0.014, 0.5]]); }
    F.put(ball(0.135, 0.1, 0.11, 18, 12), cream, [0, 0.2, -0.24]); F.put(ball(0.045, 0.032, 0.03, 12, 8), INK, [0, 0.258, -0.338], { rough: 0.2 }); const M = { C: [0, 0.2, -0.24], R: [0.135, 0.1, 0.11] }; for (const s of [-1, 1]) F.paint(INK, [[0, -5], [s * 14, -20], [s * 34, -12]], [0.012, 0.014, 0.004], { on: M }); F.mouth(0, 0.155, -0.325, 0.045, 0.045);
    F.brows(cream, 26, 33, 0.062, 0.038); F.eyes(22, 7, 0.062, 0x5a2c12, 0.965); F.goggles(0x12b5b0, 52, 0.075); scarf(D, 0x18bdb6, 0xffe9c4);
    tail(D, [[0.16, 0.04, 0.16], [0.3, 0.14, 0.32], [0.36, 0.34, 0.46], [0.38, 0.6, 0.5], [0.3, 0.8, 0.58]], [0.05, 0.09, 0.125, 0.13, 0.03], v => Math.floor(v * 8) % 2 ? 0xf0a35c : v > 0.87 ? 0x4a1d12 : fur);
  } },
  { id: 'frog', skin: 0x63ad17, name: 'Jojo', color: 0x8a3ee0, c: { main: 0x7d35dc, accent: 0xffd23c, rim: 0xff7bc0, fur: 0x7fd420, belly: 0xf2f7b0, glove: 0xffd23c, seat: 0.4 }, draw(D, c) {
    const H = { C: [0, 0.25, 0], R: [0.38, 0.235, 0.31] }, F = face(H, D), g = 0x7fd420; body(D, c, 0.23, 0.18); F.put(ball(...H.R, 26, 18), p => p.y < 0.2 && p.z < 0.02 ? 0xeef7a8 : g, H.C);
    for (const s of [-1, 1]) { const e = { C: [s * 0.2, 0.47, -0.04], R: [0.135, 0.135, 0.13] }; F.put(ball(...e.R, 18, 12), g, e.C); F.spot(0xff9a8a, s * 56, -4, 0.05, 0.035); F.put(ball(0.012, 0.012, 0.01, 6, 4), 0x3d6d10, [s * 0.035, 0.32, -0.298]); }
    for (const [lon, lat, r] of [[150, 12, 0.07], [205, 28, 0.085], [180, -14, 0.055], [235, 2, 0.05], [120, 30, 0.05]]) F.spot(0x4fa312, lon, lat, r, r * 0.85, 0.99);
    F.paint(0x33590f, [[-68, 2], [-48, -9], [-24, -15], [0, -17], [24, -15], [48, -9], [68, 2]], [0.006, 0.02, 0.022, 0.022, 0.022, 0.02, 0.006], { steps: 4 }); F.mouth(0, 0.155, -0.275, 0.085, 0.05);
    F.eyes(28, 34, 0.09, 0xffb41e, 1, [0.205, 0.485, -0.13]); scarf(D, 0xff6a1f, 0xffd23c);
  } },
  { id: 'toucan', skin: 0x1b84d8, name: 'Tiko', color: 0xffc814, c: { main: 0xffc60f, accent: 0x20242e, rim: 0xffffff, fur: 0x20232d, belly: 0xfffaf0, glove: 0xff7a14, seat: 0.4 }, draw(D, c) {
    const H = { C: [0, 0.29, 0], R: [0.29, 0.28, 0.27] }, F = face(H, D), k = 0x1d2029; body(D, c); F.put(ball(...H.R, 24, 16), k, H.C); F.put(ball(0.235, 0.215, 0.18, 24, 16), WHITE, [0, 0.215, -0.115]);
    F.put(loft([[0.3, -0.18, 0.12, 0.13], [0.33, -0.34, 0.118, 0.14], [0.315, -0.5, 0.1, 0.125], [0.255, -0.64, 0.075, 0.09], [0.18, -0.7, 0.04, 0.05], [0.13, -0.715, 0.012, 0.015]].map(([y, z, w, h]) => ({ p: [0, y, z], w, h, e: 2.2 })), { n: 20, sub: 4 }), (p, v) => v > 0.87 ? k : v > 0.66 ? 0xf0400f : v > 0.4 ? 0xff7a0a : 0xff9d12, null, { rough: 0.25 });
    D.jaw = true; D.mouth = V(0, 0.2, -0.2); b2(D, loft([[0, 0, 0.09, 0.045], [-0.005, -0.18, 0.085, 0.045], [-0.03, -0.32, 0.06, 0.035], [-0.07, -0.4, 0.02, 0.012]].map(([y, z, w, h]) => ({ p: [0, y, z], w, h })), { n: 14, sub: 3 }), 0xffcf2a);
    for (const s of [-1, 1]) F.spot(0x2aa8ff, s * 44, 15, 0.098, 0.105, 1.0); F.eyes(44, 15, 0.062, 0x2a1a10, 1.03);
    D.ears[0] = V(0, 0.54, 0.04); for (const [i, a, l, h] of [[0, -0.55, 0.2, 0xff7a14], [1, 0, 0.27, 0xffc60f], [2, 0.55, 0.2, 0xf0400f]]) D.b.add(loft([[0, 0.02], [0.3, 0.05], [0.7, 0.055], [1, 0.012]].map(([v, w]) => ({ p: [Math.sin(a) * l * v, Math.cos(a) * l * v, 0.1 * v * v + i * 0.004], w, h: w * 0.45 })), { n: 9, sub: 3 }), h, { bone: B.earL, base: NECK.clone().add(D.ears[0]) });
    scarf(D, 0xe8352c, 0xffffff); tail(D, [[0.1, 0.06, 0.14], [0.25, 0.18, 0.3], [0.33, 0.4, 0.42], [0.37, 0.64, 0.5], [0.38, 0.84, 0.58]], [0.05, 0.07, 0.1, 0.125, 0.05], v => v > 0.82 ? 0xf0400f : v > 0.68 ? WHITE : k, { flat: 0.3, sub: 4 });
  } },
  { id: 'turtle', skin: 0x3b9a40, name: 'Tuga', color: 0x1f78f0, c: { main: 0x1a72ee, accent: 0xffffff, rim: 0xffd23c, fur: 0x45b04a, belly: 0xffe9a0, glove: 0xffffff, seat: 0.2 }, draw(D, c) {
    const H = { C: [0, 0.29, -0.03], R: [0.285, 0.275, 0.28] }, F = face(H, D), g = 0x4fbf52; body(D, c); F.put(ball(...H.R, 26, 18), g, H.C);
    const t = { bone: B.torso, base: TORSO, rough: 0.45 }, S = { C: [0, 0.24, 0.2], R: [0.37, 0.36, 0.2] }, plate = (lon, lat, r, col) => { const p = on(S, lon, lat, 0.97), n = V(p.x / S.R[0] ** 2, (p.y - 0.24) / S.R[1] ** 2, (p.z - 0.2) / S.R[2] ** 2).normalize(); D.b.add(new THREE.SphereGeometry(1, 6, 5).rotateX(Math.PI / 2).scale(r, r, 0.045), col, { ...t, m: new THREE.Matrix4().lookAt(n, V(), Y).setPosition(p) }); };
    D.b.add(ball(...S.R, 26, 18), 0x7a4a1c, { ...t, m: S.C }).add(ring(1, 0.12, 8, 30), 0xf2c469, { ...t, m: new THREE.Matrix4().makeScale(0.36, 0.35, 0.36).setPosition(0, 0.24, 0.16) }); plate(180, 0, 0.115, 0xe08a2c); for (let i = 0; i < 6; i++) { const a = (i * 60 + 30) * rad; plate(180 + Math.cos(a) * 46, Math.sin(a) * 46, 0.095, i % 2 ? 0xb8661f : 0xcf7a26); }
    const M = new THREE.Matrix4().makeRotationX(0.32).setPosition(...H.C), O = { C: [0, 0, 0], R: [0.325, 0.32, 0.325] }; F.put(new THREE.SphereGeometry(1, 28, 11, 0, 2 * Math.PI, 0, Math.PI * 0.53).scale(...O.R), 0xff4d3d, M, { rough: 0.25 }); F.paint(WHITE, [[0, 4], [0, 45], [90, 89.9], [180, 45], [180, 4]], [0.1, 0.1], { on: O, m: M, rough: 0.25 }); F.put(ring(0.315, 0.026, 8, 30).rotateX(Math.PI / 2), WHITE, M.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.02, 0)), { rough: 0.35 });
    F.eyes(24, -2, 0.068, 0x3a2a14, 0.98); smile(F, H, 0x1f5a24, 34, -26, 12); F.mouth(0, 0.135, -0.255, 0.05, 0.045); for (const s of [-1, 1]) { F.spot(0xff9a8a, s * 46, -22, 0.042, 0.028); F.put(ball(0.01, 0.012, 0.01, 6, 4), 0x1f5a24, [s * 0.025, 0.225, -0.3]); }
    tail(D, [[0.0, 0.02, 0.2], [0.03, 0.02, 0.27], [0.05, 0.05, 0.32]], [0.05, 0.04, 0.01], () => g, { sub: 2 });
  } },
  { id: 'elephant', skin: 0x6c8cb2, name: 'Momo', color: 0xff6fb0, c: { main: 0xff5fa8, accent: 0xffffff, rim: 0x5fd8e8, fur: 0x7f9fc4, belly: 0xa9c1dc, glove: 0xfff2a8, seat: 0.4 }, draw(D, c) {
    const H = { C: [0, 0.3, 0], R: [0.32, 0.31, 0.29] }, F = face(H, D), g = 0x86a6cb; body(D, c, 0.24, 0.19); F.put(ball(...H.R, 24, 16), g, H.C);
    for (const s of [-1, 1]) { F.ear(s, [0.25, 0.4, 0.06], [[[0.25, 0.27, 0.035], 0x7494bb, 0.2, 0.0, 0.0, 0.25], [[0.185, 0.2, 0.03], 0xffa6c4, 0.19, -0.01, -0.016, 0.25]]); F.spot(0xffa0b4, s * 46, -14, 0.05, 0.034); }
    F.put(loft([[0.25, -0.2, 0.105], [0.2, -0.33, 0.088], [0.17, -0.44, 0.074], [0.21, -0.54, 0.064], [0.31, -0.57, 0.058], [0.38, -0.55, 0.066], [0.385, -0.549, 0.05]].map(([y, z, r]) => ({ p: [0, y, z], w: r, h: r })), { n: 16, sub: 4 }), (p, v) => v > 0.97 ? 0xffa6c4 : Math.floor(v * 24) % 4 === 3 && v < 0.8 ? 0x7494bb : g);
    F.eyes(27, 14, 0.066, 0x2f4f8a, 0.965); F.mouth(0, 0.09, -0.235, 0.05, 0.045); smile(F, H, 0x41587a, 40, -32, 14); F.goggles(0xffd23c, 48, 0.075); scarf(D, 0xffd23c, 0xff5fa8);
    for (const a of [-0.5, 0, 0.5]) F.put(tube([[a * 0.03, 0.6, 0], [a * 0.12, 0.68, 0.0], [a * 0.24, 0.72, -0.02]], 0.012, false, 5, 5), 0x3f5270); tail(D, [[0.2, 0.06, 0.12], [0.3, 0.08, 0.3], [0.36, 0.2, 0.42], [0.4, 0.3, 0.5]], [0.025, 0.022, 0.02, 0.045], v => v > 0.78 ? 0x3f5270 : g, { sub: 4 });
  } },
  { id: 'tiger', skin: 0xe07510, name: 'Zuzu', color: 0x1d7a3c, c: { main: 0x15703a, accent: 0xffd23c, rim: 0xff5a3c, fur: 0xff8a14, belly: 0xfff4e0, glove: 0xffffff, seat: 0.4 }, draw(D, c) {
    const H = { C: [0, 0.29, 0], R: [0.335, 0.29, 0.3] }, F = face(H, D), o = 0xff8d17, k = 0x231a18; body(D, c); F.put(ball(...H.R, 24, 16), o, H.C);
    for (const s of [-1, 1]) { F.put(ball(0.13, 0.105, 0.11, 16, 10), WHITE, [s * 0.195, 0.19, -0.165]); F.ear(s, [0.22, 0.5, 0.03], [[[0.115, 0.115, 0.045], k, 0.03, 0.06, 0.014], [[0.115, 0.115, 0.045], o, 0.03, 0.06, -0.006], [[0.075, 0.075, 0.035], 0xffd9c4, 0.03, 0.055, -0.026], [[0.05, 0.05, 0.03], WHITE, 0.03, 0.065, 0.034]]);
      for (const [lat, w] of [[20, 0.05], [-4, 0.045]]) F.paint(k, [[s * 66, lat - 4], [s * 88, lat], [s * 112, lat + 2]], [0.004, w, 0.03, 0.004]);
      for (const lat of [58, 34, 8, -18]) F.paint(k, [[180 - s * 9, lat - 3], [180 - s * 28, lat + 4], [180 - s * 48, lat - 2]], [0.012, 0.05, 0.04, 0.004]); F.paint(k, [[s * 13, 68], [s * 11, 52], [s * 7, 40]], [0.02, 0.042, 0.004]); }
    F.paint(k, [[0, 78], [0, 56], [0, 34]], [0.02, 0.046, 0.004]); F.put(ball(0.13, 0.092, 0.1, 18, 12), WHITE, [0, 0.19, -0.245]); F.put(ball(0.046, 0.032, 0.03, 12, 8), 0xf0607a, [0, 0.247, -0.334], { rough: 0.2 }); const M = { C: [0, 0.19, -0.245], R: [0.13, 0.092, 0.1] }; for (const s of [-1, 1]) F.paint(k, [[0, -5], [s * 14, -20], [s * 34, -12]], [0.012, 0.014, 0.004], { on: M }); F.mouth(0, 0.147, -0.322, 0.045, 0.045);
    F.brows(WHITE, 23, 31, 0.055, 0.034); F.eyes(23, 8, 0.064, 0x2f9a3c, 0.965); scarf(D, 0xe8352c, 0xffffff); tail(D, [[-0.16, 0.04, 0.16], [-0.3, 0.12, 0.32], [-0.38, 0.32, 0.46], [-0.42, 0.62, 0.5], [-0.34, 0.86, 0.54]].map(p => [-p[0], p[1], p[2]]), [0.045, 0.05, 0.052, 0.055, 0.045], v => Math.floor(v * 10) % 2 ? k : o, { sub: 5 });
  } },
];
const b2 = (D, g, c) => D.b.add(g, c, { bone: B.mouth, base: NECK.clone().add(D.mouth), rough: 0.3 });

// ---- movement ----
class Spring { constructor(k, d) { this.k = k; this.d = d; this.x = this.v = 0; } to(goal, dt) { for (let n = Math.ceil(dt / 0.009), h = dt / n; n > 0; n--) { this.v += ((goal - this.x) * this.k - this.v * this.d) * h; this.x += this.v * h; } return this.x; } }
const FLAME = (() => { const b = new Builder(); for (const s of [-1, 1]) for (const [r, l, c] of [[0.075, 0.62, 0xff6a10], [0.05, 0.4, 0xffe25a]]) b.add(lathe([[0, 0], [r * 0.7, 0], [r, l * 0.18], [r * 0.7, l * 0.5], [r * 0.25, l * 0.85], [0, l]].reverse(), 12).rotateX(Math.PI / 2), c, { m: [s * 0.25, 0.2, r < 0.06 ? 0.012 : 0] }); return b; });
let flameGeo, flameMat, skinMat, unseen;

// ---- the glider: a padded cloth wing on two struts and four lines. Its own small skeleton: 0 = the kart, 1-7 = across the wing, 8 = the feet of the struts, so it can fold up, bend and flutter ----
const CELLS = 9, BOW = 0.6, SPAN = 1.55 / Math.sin(BOW), WING = V(0, 2.55, 0.12), PITCH = 0.34, wingAt = u => V(SPAN * Math.sin(BOW * u), SPAN * (Math.cos(BOW * u) - 1), 0);
const PATTERN = { // which of the kart's three colours: k = panel 0..8, r = row 0 (front edge) .. 9 (back edge)
  panda: (k, r) => r < 2 ? 'rim' : k % 2 ? 'accent' : 'main', frog: (k, r) => r > 7 || r < 1 ? 'accent' : k % 3 === 1 && r > 2 && r < 6 ? 'rim' : 'main', toucan: (k, r) => r > 7 || r < 2 ? 'accent' : k % 4 === 0 ? 'rim' : 'main',
  turtle: (k, r) => r < 1 ? 'rim' : (k + Math.floor((r - 1) / 3)) % 2 ? 'accent' : 'main', elephant: (k, r) => r < 2 || r > 8 ? 'rim' : Math.abs(k - 4) % 3 === 1 ? 'accent' : 'main', tiger: (k, r) => r < 1 ? 'rim' : (Math.abs(k - 4) + Math.floor((r - 1) / 2)) % 3 === 1 ? 'accent' : 'main',
};
function makeWing(def) {
  const b = new Builder(), c = def.c, nu = CELLS * 4, nv = 10, open = new THREE.Matrix4().makeRotationX(PITCH).setPosition(WING), across = u => { const t = clamp((u + 1) * 3, 0, 6), i = Math.min(5, Math.floor(t)); return [i + 1, 1 - t + i, i + 2, t - i]; };
  const spot = (u, v, up) => { const cell = Math.abs(Math.sin(u * CELLS / 2 * Math.PI + Math.PI / 2 * (CELLS % 2))), p = wingAt(u), chord = 1.2 * (1 - 0.32 * u * u) + 0.07 * cell, a = BOW * u, fat = Math.sqrt(Math.min(1, v * 9)) * (1 - v) ** 0.6 * Math.min(1, (1 - Math.abs(u)) * 8), h = 0.15 * Math.sin(Math.PI * v ** 0.75) * (1 - 0.5 * u * u) + up * fat * (up > 0 ? 0.03 + 0.05 * cell : 0.018 + 0.02 * cell); return V(p.x + Math.sin(a) * h, p.y + Math.cos(a) * h, -0.58 + 0.26 * u * u + chord * v); };
  for (const up of [1, -1]) { // upper and lower sheet meet at the edges
    const pos = [], v = [], idx = [], round = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(...spot(i / nu * 2 - 1, j / nv, up).toArray()); v.push(j / nv); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, d = a + nu + 1; idx.push(...up > 0 ? [a, d, a + 1, a + 1, d, d + 1] : [a, a + 1, d, a + 1, d + 1, d]); round.push((i + 0.5) / nu, (i + 0.5) / nu); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('v', new THREE.Float32BufferAttribute(v, 1)); g.setIndex(idx); g.computeVertexNormals(); g.userData.round = round;
    const back = open.clone().invert(), P = V(); b.add(g, (p, w, u) => c[PATTERN[def.id](Math.floor(u * CELLS), Math.floor(w * nv))], { m: open, rough: 0.7, glow: 0.12, bone: q => across(Math.asin(clamp(P.copy(q).applyMatrix4(back).x / SPAN, -0.99, 0.99)) / BOW) });
  }
  const join = (from, u, v, r, colour, o, foot = 0) => { const w = across(u), at = V(...from), to = spot(u, v, -1).applyMatrix4(open), g = loft([0, 1].map(k => ({ p: at.clone().lerp(to, k).toArray(), w: r, h: r })), { n: 6 }); b.add(g, colour, { ...o, bone: (p, k) => k < 0.5 ? [foot, 1, 0, 0] : w }); };
  for (const s of [-1, 1]) {
    join([s * 0.27, 0.1, 0.52], s / 3, 0.42, 0.021, STEEL, { rough: 0.3, metal: 0.75 }, 8); join([s * 0.46, 0.02, -0.26], s / 3, 0.05, 0.0085, WHITE); join([s * 0.46, 0.02, -0.26], s * 0.96, 0.12, 0.0085, WHITE); join([s * 0.3, 0.02, 0.94], s * 0.96, 0.9, 0.0085, WHITE);
    b.add(ball(0.04, 0.03, 0.04, 8, 5), c.accent, { m: [s * 0.27, 0.1, 0.52], rough: 0.3, bone: 8 });
  }
  const bar = []; for (let i = 0; i <= 12; i++) bar.push(spot(i / 6 - 1, 0.42, -1).add(V(0, -0.012, 0)).toArray()); b.add(tube(bar, 0.02, false, 6, 24), STEEL, { rough: 0.3, metal: 0.75, m: open, bone: (p, v) => across(clamp(Math.asin(clamp(p.x / SPAN, -0.99, 0.99)) / BOW, -1, 1)) });
  const group = new THREE.Group(), wing = new THREE.Object3D(), bones = Array.from({ length: 9 }, () => new THREE.Bone()); group.add(bones[0], bones[8], wing); wing.position.copy(WING); wing.rotation.x = PITCH; for (let i = 1; i < 8; i++) { bones[i].position.copy(wingAt((i - 4) / 3)); wing.add(bones[i]); }
  group.updateMatrixWorld(true); const m = new THREE.SkinnedMesh(b.geometry(true), skinMat); m.geometry.deleteAttribute('skinLid'); m.bind(new THREE.Skeleton(bones), new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(V(0, 1.4, -0.3), 3.2); group.add(m); group.visible = false;
  return { group, wing, bones, mesh: m };
}

const REST_POSE = {}; // for the ghost
function makeRacer(def) {
  flameGeo ||= FLAME().geometry(); if (!flameMat) { flameMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.88, depthWrite: false }); flameMat.color.setScalar(2.6); } skinMat ||= paint(); unseen ||= new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const c = def.c, group = new THREE.Group(), kart = new Builder(), face = { uLid: { value: new THREE.Vector4(0.9, 0, -1.2, 0) }, uShut: { value: new THREE.Vector2() }, uGaze: { value: new THREE.Vector2() }, uLidColor: { value: new THREE.Color() } }, D = { b: new Builder(), lid: face.uLidColor, skin: def.skin, pupils: [V(), V()], brows: [V(), V()], eyes: [V(), V()], ears: [V(), V()], mouth: V(), tail: null, scarf: null };
  buildKart(kart, c); def.draw(D, c);
  const bones = Object.keys(B).map(k => { const o = new THREE.Bone(); o.name = k; return o; }), at = k => bones[B[k]], rest = {}, hang = (k, parent, p) => { (parent ? at(parent) : group).add(at(k)); at(k).position.copy(p); rest[k] = p.clone(); };
  WHEELS.forEach(([x, z], i) => { hang('w' + i, null, V(x, REST, z)); hang('a' + i, null, V()); at('a' + i).matrixAutoUpdate = false; }); for (const k of ['root', 'upL', 'upR', 'foL', 'foR', 'haL', 'haR']) hang(k, null, V());
  hang('steer', null, STEER); hang('torso', null, TORSO); hang('head', 'torso', NECK.clone().sub(TORSO)); hang('eyeL', 'head', D.eyes[0]); hang('eyeR', 'head', D.eyes[1]); hang('pupL', 'eyeL', D.pupils[0]); hang('pupR', 'eyeR', D.pupils[1]); hang('browL', 'head', D.brows[0]); hang('browR', 'head', D.brows[1]); hang('mouth', 'head', D.mouth); hang('earL', 'head', D.ears[0]); hang('earR', 'head', D.ears[1]);
  if (D.tail) { const curve = new THREE.CatmullRomCurve3(D.tail.map(p => V(...p))), p = [0, 1 / 3, 2 / 3].map(t => curve.getPoint(t)); hang('t0', 'torso', p[0]); hang('t1', 't0', p[1].clone().sub(p[0])); hang('t2', 't1', p[2].clone().sub(p[1])); } else for (const k of ['t0', 't1', 't2']) hang(k, 'torso', V());
  const sp = D.scarf ? V(...D.scarf) : V(), step = V(0, 0, D.scarfStep || 0); hang('s0', 'torso', sp); hang('s1', 's0', step); hang('s2', 's1', step);
  group.updateMatrixWorld(true); const skeleton = new THREE.Skeleton(bones), mesh = (b, mat) => { const m = new THREE.SkinnedMesh(b.geometry(true), mat); if (mat === skinMat) m.geometry.deleteAttribute('skinLid'); m.bind(skeleton, new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(V(0, 0.3, 0), 1.9); group.add(m); return m; };
  const faceMat = faceMaterial(face), kartMesh = mesh(kart, skinMat), driver = mesh(D.b, faceMat), flames = new THREE.Mesh(flameGeo, flameMat); flames.position.z = PIPE; flames.visible = false; group.add(flames);
  const eye = new THREE.Object3D(); eye.position.set(0, 0.64, 0.22); group.add(eye); const glider = makeWing(def); group.add(glider.group);

  const S = { lean: new Spring(110, 13), nod: new Spring(130, 13), headLean: new Spring(70, 8), headNod: new Spring(90, 9), earSide: new Spring(120, 6), earBack: new Spring(120, 6), tailSide: new Spring(38, 4), tailUp: new Spring(38, 4), scarfSide: new Spring(30, 4), look: new Spring(60, 14), cheer: new Spring(90, 14), bump: new Spring(200, 22), big: new Spring(60, 11), gazeX: new Spring(240, 28), gazeY: new Spring(240, 28), wing: new Spring(150, 17), wingRoll: new Spring(40, 7) };
  let time = Math.random() * 20, blink = 2 + Math.random() * 3, boost = 0, wind = 0, first = false, glance = 1, glanceX = 0, glanceY = 0; const A = { steer: 0, lean: 0, cheer: 0, big: 0, L: null, R: null };
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), rim = new THREE.Quaternion(), sh = V(), tg = V(), el = V(), dv = V(), pole = V(), wq = V(), GRIP = [155 * rad, 25 * rad], down = V(0, -1, 0), AHEAD = V(0, 0, -1), free = new THREE.Quaternion();
  const segment = (bone, a, b, len) => { dv.subVectors(b, a); const l = dv.length(); bone.position.copy(a); bone.quaternion.setFromUnitVectors(down, dv.divideScalar(l)); bone.scale.set(1, l / len, 1); };
  const idle = { wheels: WHEELS.map(() => ({ y: REST, turn: 0, spin: 0 })), steer: 0, speed: 0, side: 0, up: 0, boost: 0, bump: 0, cheer: 0, look: 0, glide: 0, big: 0, dance: null };

  function update(dt, state = idle) {
    const s = { ...idle, ...state }; dt = clamp(dt, 0, 0.05); time += dt;
    s.wheels.forEach((w, i) => { const o = bones[i], sx = Math.sign(WHEELS[i][0]), k = (w.y - REST) / 0.24; o.position.y = w.y; o.rotation.set(-w.spin, -w.turn, 0, 'YXZ'); const m = bones[4 + i].matrix.identity(); m.elements[1] = sx * k; m.elements[13] = -0.28 * k; bones[4 + i].matrixWorldNeedsUpdate = true; });
    const side = clamp(s.side, -1.8, 1.8), up = clamp(s.up, -3, 3), wob = S.bump.to(s.bump, dt), ch = clamp(S.cheer.to(s.cheer, dt), 0, 1.1), breathe = Math.sin(time * 2.2) * 0.006, rumble = s.speed * Math.sin(time * 41) * 0.0025;
    const lean = S.lean.to(side, dt), nod = S.nod.to(up, dt), hl = S.headLean.to(side, dt), hn = S.headNod.to(up, dt), look = S.look.to(s.look, dt), big = clamp(S.big.to(s.big, dt), 0, 1.15), dn = s.dance || {}; boost += (s.boost - boost) * (1 - Math.exp(-dt * 14)); const push = boost * (1 - Math.min(1, ch));
    at('torso').position.y = rest.torso.y - clamp(nod, -2.5, 2.5) * 0.018 + rumble + (dn.hop || 0); at('torso').rotation.set(-0.06 * s.speed + nod * 0.03 - push * 0.16 + big * 0.12, dn.twist || 0, -lean * 0.17 - s.steer * 0.05 * s.speed + ch * 0.06 + (dn.sway || 0)); at('torso').scale.set(1 + big * 0.3, 1 + breathe + big * (0.07 + breathe * 2), 1 + big * 0.36);
    const chest = at('torso').scale; at('head').scale.set(1 / chest.x, 1 / chest.y, 1 / chest.z); // only the body is puffed up
    at('head').position.y = rest.head.y - clamp(hn, -2.5, 2.5) * 0.014 + wob * 0.02; at('head').rotation.set(hn * 0.07 + wob * 0.13 * Math.sin(time * 9) + ch * 0.12 + push * 0.08 + big * 0.1 + (dn.nod || 0), -look * 0.75 - s.steer * 0.12, -hl * 0.16 + lean * 0.06 + wob * 0.17 * Math.cos(time * 9) + (dn.sway || 0) * 0.6, 'YXZ');
    // eyes: they lead the head into a bend; with nothing to do they glance about
    const calmly = clamp(1 - s.speed * 4 - wob - ch, 0, 1); if ((glance -= dt) < 0) { glance = 0.6 + Math.random() * 2; const g = Math.random() < 0.45; glanceX = g ? 0 : Math.random() * 2 - 1; glanceY = g ? 0 : (Math.random() - 0.4) * 0.8; }
    const gx = S.gazeX.to(clamp(s.steer * 0.75 + s.look * 0.6 + glanceX * calmly * 0.8, -1, 1), dt) * (1 - 0.7 * wob), gy = S.gazeY.to(clamp(-up * 0.25 + glanceY * calmly, -0.7, 0.7), dt) * (1 - wob), pupil = 1 - 0.4 * Math.min(1, wob) + 0.1 * ch;
    for (const k of ['pupL', 'pupR']) { at(k).rotation.set(gy * 0.2, -gx * 0.27, 0); at(k).scale.set(pupil, pupil, 1); } face.uGaze.value.set(gx * 0.4, gy * 0.25);
    if ((blink -= dt) < -0.17) blink = Math.random() < 0.2 ? 0.12 : 1.6 + Math.random() * 3; const shut = blink < 0 && wob < 0.3 ? 1 - Math.abs(clamp((blink + 0.085) / 0.085, -1, 1)) ** 3 : 0, wide = 1 + 0.3 * wob; face.uShut.value.set(Math.max(shut, dn.wink || 0), shut); for (const k of ['eyeL', 'eyeR']) at(k).scale.set(wide, wide, 1 + 0.15 * wob);
    const w1 = Math.min(1, wob * 1.5); face.uLid.value.set(mix(0.88 - 0.32 * push - 0.5 * big * (1 - ch), 1.4, w1), mix(0.3 * push + 0.1 * big, 0, w1), mix(-1.12 + 0.3 * push + 0.22 * ch, -1.5, w1), mix(0.72 * Math.min(ch, 1) + 0.25 * big, 0, w1));
    for (const [i, k] of [[-1, 'browL'], [1, 'browR']]) { at(k).position.y = (i < 0 ? rest.browL : rest.browR).y + 0.03 * wob + 0.014 * ch - 0.022 * push - 0.006 * big; at(k).rotation.z = i * (0.4 * push - 0.3 * wob); }
    const say = clamp(Math.max(wob * 0.98, ch * 0.8, push * 0.5, big * 0.12), 0, 1), broad = clamp(wob * 0.7 + ch * 0.85 + push * 1.05 + big * 0.55, 0, 1.15); if (D.jaw) at('mouth').rotation.x = -say * 0.44; else at('mouth').scale.set(0.35 + 0.65 * broad, Math.max(0.03, say * (1 + 0.3 * wob)), 0.1 + 0.9 * Math.min(1, say * 1.6));
    // floppy parts answer to the springs' speed as well as their place
    const es = S.earSide.to(-hl * 0.18 - S.headLean.v * 0.03, dt), eb = S.earBack.to(s.speed * 0.32 + wob * -0.2 + hn * 0.1, dt), fl = s.speed * Math.sin(time * 17) * 0.05;
    if (def.id === 'toucan') at('earL').rotation.set(eb * 0.8 + fl, 0, -es * 2 + fl); else if (def.id === 'elephant') { at('earL').rotation.set(0, eb * 1.3 - 0.15 + fl, es - hn * 0.12); at('earR').rotation.set(0, -eb * 1.3 + 0.15 - fl, es + hn * 0.12); } else { at('earL').rotation.set(eb * 0.5, 0, es + wob * 0.25 + fl * 0.5); at('earR').rotation.set(eb * 0.5, 0, es - wob * 0.25 - fl * 0.5); }
    const ts = S.tailSide.to(lean, dt), tu = S.tailUp.to(nod, dt); ['t0', 't1', 't2'].forEach((k, i) => at(k).rotation.set(s.speed * 0.12 + tu * 0.1, 0, -ts * 0.1 + Math.sin(time * (2 + s.speed * 5) - i * 0.9) * (0.05 + 0.05 * i)));
    wind += (s.speed - wind) * (1 - Math.exp(-dt * 4)); const ss = S.scarfSide.to(side, dt); ['s0', 's1', 's2'].forEach((k, i) => at(k).rotation.set((i ? 0.45 : 0.25) * (1 - wind) - (i ? 0 : 0.12 * wind) - tu * 0.1 + Math.sin(time * (3 + wind * 13) - i * 1.5) * (0.05 + 0.17 * wind), ss * 0.28 + Math.sin(time * 7.3 - i * 1.3) * 0.13 * wind, 0));
    // steering wheel, hands, arms
    rim.setFromAxisAngle(Z, -clamp(s.steer, -1, 1) * 1.745).premultiply(TILT); at('steer').quaternion.copy(rim).multiply(q.copy(TILT).invert()); at('torso').updateMatrix();
    A.lean = lean; A.cheer = ch; A.big = big; A.L = dn.L; A.R = dn.R; arms();
    flames.visible = boost > 0.02; flames.scale.set(1, 1, Math.max(0.01, boost * (0.85 + 0.2 * Math.sin(time * 47) + 0.12 * Math.sin(time * 83))));
    spread(dt, s);
  }
  // hands on the wheel, or free: a cheer (right), a fist on the hip (left, for a giant), or wherever a dance wants them. In first person the arms come from lower down and leave the view free
  function arms() {
    for (const i of [0, 1]) {
      const R = i === 1, sx = R ? 1 : -1, hand = at(R ? 'haR' : 'haL'), dance = R ? A.R : A.L, hip = !dance && !R && !first ? Math.min(1, A.big) : 0, up2 = dance ? 1 : R ? A.cheer : hip; hand.quaternion.copy(rim).multiply(q.setFromAxisAngle(Z, GRIP[i])); hand.position.set(RIM, 0, 0).applyQuaternion(hand.quaternion).add(STEER);
      if (first) sh.set(sx * 0.13 + hand.position.x * 0.5, 0.2, 0.08); else sh.copy(SHOULDER).setX(SHOULDER.x * sx).applyMatrix4(at('torso').matrix);
      if (up2 > 0.001) {
        if (dance) tg.set(...dance); else if (hip) tg.set(-0.27, 0.17, 0.13); else tg.set(0.5 + Math.max(0, A.lean) * 0.13, 0.86 + Math.sin(time * 9) * 0.04, 0.02 + Math.sin(time * 9) * 0.03); // the fist follows on from the arm
        if (hip) dv.set(1, -0.5, -0.2); else dv.subVectors(tg, sh); free.setFromUnitVectors(AHEAD, dv.normalize()); if (hip) free.multiply(q.setFromAxisAngle(Z, 1.2));
        const k = Math.min(1, up2); hand.position.lerp(tg, up2); hand.position.y += Math.sin(k * Math.PI) * 0.05; hand.quaternion.slerp(free, k);
      }
      tg.set(0.04 * (1 - Math.min(1, up2) * 0.6), -0.01, 0.055).applyQuaternion(hand.quaternion).add(hand.position);
      dv.subVectors(tg, sh); const d = Math.min(dv.length(), UP + FORE - 0.004), a = (UP * UP - FORE * FORE + d * d) / (2 * d), h = Math.sqrt(Math.max(0, UP * UP - a * a)); dv.normalize(); pole.set(sx * 0.9, -0.75 + up2 * (hip ? 0.6 : 0.3), hip ? 0.4 : 0.1); pole.addScaledVector(dv, -dv.dot(pole)).normalize(); el.copy(sh).addScaledVector(dv, a).addScaledVector(pole, h);
      wq.copy(tg); segment(at(R ? 'upR' : 'upL'), sh, el, UP); segment(at(R ? 'foR' : 'foL'), el, wq, FORE);
    }
  }
  // the glider: first the struts push the bundle up from behind the seat, then the wing springs open from the middle
  function spread(dt, s) {
    const open = Math.max(0, S.wing.to(s.glide, dt)), g = glider; if (s.glide <= 0 && open < 0.03 || s.glide <= 0 && !g.group.visible) { g.group.visible = false; S.wing.x = S.wing.v = 0; return; } g.group.visible = true;
    const rise = clamp(open / 0.45, 0, 1), up = rise * rise * (3 - 2 * rise), wide = Math.max(0.05, (open - 0.25) / 0.75), fold = clamp(1 - wide, 0, 1), roll = S.wingRoll.to(s.steer, dt); g.up = up; g.roll = roll; g.sway = Math.sin(time * 1.9) * 0.02;
    for (let j = -3; j <= 3; j++) { const u = j / 3, o = g.bones[j + 4], p = wingAt(u), brake = Math.max(0, roll * u) * 0.22; o.position.set(p.x * wide, p.y * wide + (Math.abs(j) % 2 ? -0.16 : 0.02) * fold + u * u * 0.05 * Math.sin(time * 4.3) + Math.sin(time * 7 - Math.abs(j) * 1.1) * 0.018, 0); o.rotation.set(Math.sin(time * 11 - Math.abs(j) * 1.3) * (0.02 + 0.03 * u * u) - brake, 0, (j % 2 ? 1.1 : -1.1) * Math.sign(j) * fold + BOW * u * fold); o.scale.set(Math.max(0.12, Math.min(1.1, wide)), 1, 0.45 + 0.55 * (1 - fold)); }
    hold();
  }
  // where the wing hangs: above the kart, or for the driver's own eyes further ahead and lower, along the upper edge of the picture
  function hold() { const g = glider; if (!g.group.visible) return; const w = g.wing, feet = g.bones[8]; feet.scale.x = first ? 2.1 : 1; feet.position.set(0, first ? -0.1 : 0, first ? -0.85 : 0); if (first) w.position.set(g.roll * 0.12, mix(0.9, 1.7, g.up), mix(-0.6, -1.5, g.up)); else w.position.set(g.roll * 0.22, mix(0.62, WING.y, g.up), mix(0.85, WING.z, g.up)); w.rotation.set((first ? 0.12 : PITCH) * g.up + g.sway, -g.roll * 0.12, -g.roll * (first ? 0.16 : 0.26)); }
  function setFirstPerson(on) { if (first === !!on) return; first = !!on; driver.material = on ? unseen : faceMat; arms(); hold(); } // the driver keeps his shadow. Only poses change, so this may be called between two pictures of one frame
  update(0); group.updateMatrixWorld(true); REST_POSE[def.id] = { kart: kartMesh.geometry, driver: driver.geometry, bones: bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, skeleton.boneInverses[i])) };
  return { id: def.id, name: def.name, color: def.color, group, eye, update, setFirstPerson, get firstPerson() { return first; }, meshes: { kart: kartMesh, driver, flames, glider: glider.mesh } };
}
export async function makeRacers(onProgress) { const out = []; for (const def of RACERS) { out.push(makeRacer(def)); onProgress?.(out.length / RACERS.length); await new Promise(r => setTimeout(r)); } return out; }

// ---- the ghost of the best run: kart and driver as one see-through shape. Drawn twice: first only its depth, then the nearest surface, so nothing shows through itself ----
const GHOST_VERTEX = `attribute vec4 hub;uniform float uSpin,uSteer;uniform vec3 uBob;varying vec3 vN,vV;varying float vY;
#include <fog_pars_vertex>
void main(){vec3 p=position,n=normal;
  if(hub.w>.5){float c=cos(uSpin),s=sin(uSpin);mat3 r=mat3(1.,0.,0.,0.,c,-s,0.,s,c);if(hub.w>1.5){c=cos(uSteer);s=sin(uSteer);r=mat3(c,0.,s,0.,1.,0.,-s,0.,c)*r;}p=r*(p-hub.xyz)+hub.xyz;n=r*n;}
  vY=p.y;vec4 mvPosition=modelViewMatrix*vec4(p+uBob,1.);vN=normalMatrix*n;vV=-mvPosition.xyz;gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}`, GHOST_FRAGMENT = `uniform float uTime,uPower;varying vec3 vN,vV;varying float vY;
#include <common>
#include <dithering_pars_fragment>
#include <fog_pars_fragment>
void main(){vec3 n=normalize(vN),v=normalize(vV);float rim=pow(1.-abs(dot(n,v)),2.),band=smoothstep(.9,1.,sin(vY*9.-uTime*2.6)),up=n.y*.5+.5;
  vec3 c=mix(vec3(.10,.34,.95),vec3(.55,.85,1.),up*.7)+vec3(.55,.8,1.)*(rim*1.1+band*.25);
  gl_FragColor=vec4(c,(.26+.5*rim+.1*band)*uPower*smoothstep(1.6,6.,length(vV)));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
const baked = {};
function bake(id) {
  const def = RACERS[id]; if (baked[id]) return baked[id]; if (!REST_POSE[def.id]) makeRacer(def);
  const { kart, driver, bones } = REST_POSE[def.id], pos = [], nor = [], hub = [], idx = [], p = V(), n = V(), a = V(), b = V();
  for (const g of [kart, driver]) { const P = g.attributes.position, N = g.attributes.normal, I = g.attributes.skinIndex, W = g.attributes.skinWeight, from = pos.length / 3; for (let i = 0; i < P.count; i++) { a.set(0, 0, 0); b.set(0, 0, 0); for (let k = 0; k < 2; k++) { const w = W.getComponent(i, k); if (!w) continue; const m = bones[I.getComponent(i, k)]; a.addScaledVector(p.fromBufferAttribute(P, i).applyMatrix4(m), w); b.addScaledVector(n.fromBufferAttribute(N, i).transformDirection(m), w); } b.normalize(); pos.push(a.x, a.y, a.z); nor.push(b.x, b.y, b.z); const w = g === kart && I.getX(i) < 4 ? WHEELS[I.getX(i)] : null; hub.push(...w ? [w[0], REST, w[1], I.getX(i) < 2 ? 2 : 1] : [0, 0, 0, 0]); } for (const i of g.index.array) idx.push(i + from); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('hub', new THREE.Float32BufferAttribute(hub, 4)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(V(0, 0.3, 0), 1.9); return baked[id] = g;
}
// set(id) takes the shape of racer number id. update(dt, { speed: 0..1, steer: -1..1 }) is optional: wheels turn and it hovers a little. power 0..1 fades it. Within 6 m of the eye it fades away by itself
export function makeGhost() {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uSpin: { value: 0 }, uSteer: { value: 0 }, uBob: { value: V() }, uTime: { value: 0 }, uPower: { value: 1 } }]), o = { uniforms, vertexShader: GHOST_VERTEX, transparent: true, fog: true };
  const depth = new THREE.ShaderMaterial({ ...o, fragmentShader: 'void main(){gl_FragColor=vec4(0.);}', colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }), glow = new THREE.ShaderMaterial({ ...o, fragmentShader: GHOST_FRAGMENT, depthWrite: false });
  const group = new THREE.Group(), empty = new THREE.BufferGeometry(), meshes = [depth, glow].map((m, i) => { const x = new THREE.Mesh(empty, m); x.renderOrder = 50 + i; x.name = 'ghost'; x.userData.live = false; group.add(x); return x; }); // after all other see-through things, so its depth hides none of them
  return { group, set(id) { const g = bake(id); for (const m of meshes) m.geometry = g; }, get power() { return uniforms.uPower.value; }, set power(v) { uniforms.uPower.value = v; group.visible = v > 0; },
    update(dt, { speed = 0, steer = 0 } = {}) { uniforms.uTime.value += dt; uniforms.uSpin.value = (uniforms.uSpin.value - speed * 30 / 0.28 * dt) % (2 * Math.PI); uniforms.uSteer.value = -steer * 0.5; uniforms.uBob.value.y = 0.03 + Math.sin(uniforms.uTime.value * 2.4) * 0.025; } };
}
