// The small objects of the race. Each is { geometry, material } for a THREE.InstancedMesh, centred on its own origin.
import * as THREE from 'three';
import { Builder, paint, ball, box, ring, lathe, loft, tube } from './racers.js';

const at = (x, y, z, r) => { const m = new THREE.Matrix4(); if (r) m.makeRotationFromEuler(new THREE.Euler(...r)); return m.setPosition(x, y, z); };
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

// the crate: a painted frame round four planks, with a question mark that is a curling wave over a coconut
function crate() {
  const map = canvas(512, 512, (g, S) => {
    ['#22c3c9', '#1fb4c4', '#28cdd0', '#1db0bd'].forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * 128, S, 128); g.strokeStyle = '#ffffff30'; g.lineWidth = 3; for (let k = 0; k < 4; k++) { g.beginPath(); const y = i * 128 + 22 + k * 27; g.moveTo(0, y); g.bezierCurveTo(170, y + 14 * Math.sin(k + i * 2), 340, y - 14 * Math.cos(k * 2 + i), S, y); g.stroke(); } g.fillStyle = '#0d6f7c'; g.fillRect(0, i * 128 - 4, S, 8); });
    const mark = (c, w, dx, dy) => { g.save(); g.translate(256 + dx, 246 + dy); g.strokeStyle = g.fillStyle = c; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(-72, -52); g.bezierCurveTo(-70, -140, 78, -146, 82, -56); g.bezierCurveTo(84, 0, 4, 0, 2, 62); g.stroke(); g.beginPath(); g.arc(2, 134, w * 0.56, 0, 7); g.fill(); g.restore(); };
    mark('#0a5563', 82, 7, 9); mark('#ffffff', 78, 0, 0); mark('#ffb300', 50, 0, 0);
    g.fillStyle = '#7a4210'; for (const [x, y] of [[250, 372], [268, 374], [258, 389]]) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); } // the three eyes of a coconut
    const wood = (x, y, w, h) => { g.fillStyle = '#ffc24a'; g.fillRect(x, y, w, h); g.strokeStyle = '#c97a1a'; g.lineWidth = 5; g.strokeRect(x + 2, y + 2, w - 4, h - 4); }; wood(0, 0, S, 66); wood(0, S - 66, S, 66); wood(0, 0, 66, S); wood(S - 66, 0, 66, S);
    for (const x of [33, S - 33]) for (const y of [33, S - 33]) { g.fillStyle = '#8f5512'; g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill(); g.fillStyle = '#fff1c8'; g.beginPath(); g.arc(x - 2, y - 2, 9, 0, 7); g.fill(); }
  });
  const g = box(1.4, 1.4, 1.4, 0.07, 2), p = g.attributes.position, n = new THREE.BoxGeometry(1, 1, 1, 5, 5, 5).attributes.normal, uv = g.attributes.uv; // flat projection on each side
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 1.4, y = p.getY(i) / 1.4, z = p.getZ(i) / 1.4, a = n.getX(i), b = n.getY(i), c = n.getZ(i); Math.abs(a) > 0.5 ? uv.setXY(i, 0.5 - z * Math.sign(a), 0.5 + y) : Math.abs(b) > 0.5 ? uv.setXY(i, 0.5 + x, 0.5 - z * Math.sign(b)) : uv.setXY(i, 0.5 + x * Math.sign(c), 0.5 + y); }
  return { geometry: g, material: new THREE.MeshStandardMaterial({ map, roughness: 0.45, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.28 }) };
}
function mango() {
  const b = new Builder(), g = ball(0.25, 0.32, 0.24, 26, 20), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 0.32; p.setX(i, p.getX(i) + 0.07 * (y * y - 0.35) * (y < 0 ? 1.1 : 0.5)); } g.computeVertexNormals();
  b.add(g, 0xffffff, { rough: 0.18, glow: 0.12, m: [0, -0.055, 0] }); const C = b.a.color, P = b.a.position, red = new THREE.Color(0xff3d1a), gold = new THREE.Color(0xffb30a), lime = new THREE.Color(0xa6cf1c), c = new THREE.Color();
  for (let i = 0; i < P.length; i += 3) { const t = THREE.MathUtils.smoothstep(P[i] * 1.6 + P[i + 1] * 1.2, -0.15, 0.5); c.copy(gold).lerp(red, t).lerp(lime, THREE.MathUtils.smoothstep(-P[i] * 1.5 + P[i + 1], 0.32, 0.6) * 0.8); C[i] = c.r; C[i + 1] = c.g; C[i + 2] = c.b; }
  b.add(tube([[0.02, 0.23, 0], [0.015, 0.29, 0], [-0.005, 0.335, 0.01]], 0.02, false, 7, 5), 0x7a4a1c); for (const [r, s, a] of [[0.5, 1, 0], [2.9, 0.72, 0.2]]) b.add(loft([[0, 0.012], [0.15, 0.055], [0.45, 0.085], [0.8, 0.05], [1, 0.006]].map(([v, w]) => ({ p: [v * 0.33 * s, 0.09 * Math.sin(v * 2.6) * s, 0], w: w * s, h: 0.009 })), { n: 8, sub: 3 }), a ? 0x3fae2c : 0x2f9a26, { rough: 0.35, m: at(0.005, 0.28, 0, [0, r, 0]) });
  return { geometry: b.geometry().scale(0.9, 0.9, 0.9), material: paint() };
}
function coconut() {
  const map = canvas(512, 256, (g, W, H) => { g.fillStyle = '#8a5526'; g.fillRect(0, 0, W, H); let r = 7; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 1500; i++) { const x = rnd() * W, y = rnd() * H, l = 14 + rnd() * 40; g.strokeStyle = ['#6b3e18aa', '#a9723aaa', '#c08a4caa', '#55300faa'][i % 4]; g.lineWidth = 1 + rnd() * 2; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + rnd() * 8 - 4, y + l / 2, x + rnd() * 10 - 5, y + l); g.stroke(); } g.fillStyle = '#e8c48a'; g.fillRect(0, H * 0.46, W, 13); for (const [x, y] of [[128, 70], [154, 74], [140, 97]]) { g.fillStyle = '#2e1a0c'; g.beginPath(); g.ellipse(x, y, 11, 10, 0, 0, 7); g.fill(); } });
  const g = ball(0.42, 0.42, 0.42, 28, 20); // the pale band and the three eyes make its rolling readable
  return { geometry: g, material: new THREE.MeshStandardMaterial({ map, roughness: 0.85 }) };
}
function barrel() {
  const b = new Builder(), R = y => 0.42 - 0.055 * (y / 0.55) ** 2, ys = [-0.55, -0.42, -0.3, -0.15, 0, 0.15, 0.3, 0.42, 0.55];
  b.add(lathe([[0, -0.51], [R(0.55) - 0.045, -0.51], [R(0.55) - 0.03, -0.55], ...ys.map(y => [R(y), y]), [R(0.55) - 0.03, 0.55], [R(0.55) - 0.045, 0.51], [0, 0.51]], 24), p => Math.hypot(p.x, p.z) < 0.3 ? 0xe0a052 : Math.abs(p.y) > 0.508 ? 0xc9803a : Math.abs(p.y) < 0.15 ? 0xfff4dc : Math.abs(p.y) < 0.42 ? 0xf0452f : 0xfff4dc, { rough: 0.45 });
  for (const y of [-0.42, -0.15, 0.15, 0.42]) b.add(ring(R(y) - 0.012, 0.02, 6, 24), 0x3f7f9a, { rough: 0.35, metal: 0.3, m: at(0, y, 0, [Math.PI / 2, 0, 0]) }); return { geometry: b.geometry(), material: paint() };
}
// a pineapple flying nose (-z) first, with a silly grin
function shell() {
  const b = new Builder(), N = 9; b.add(ball(0.215, 0.215, 0.27, 20, 14), 0xc97a10, { m: [0, 0, -0.12] });
  for (let i = 0; i < 6; i++) { const v = (i + 0.7) / 6.4, z = -0.4 + v * 0.56, r = Math.sqrt(Math.max(0.01, 1 - ((z + 0.12) / 0.275) ** 2)) * 0.215; for (let k = 0; k < N; k++) { const a = (k + (i % 2) / 2) / N * 2 * Math.PI, y = Math.sin(a); if (i < 2 && y > -0.45) continue; b.add(new THREE.OctahedronGeometry(1).scale(0.075 * r / 0.2, 0.062, 0.04), i % 2 ? 0xffb81c : 0xffc93c, { rough: 0.4, m: new THREE.Matrix4().makeRotationZ(a).multiply(at(r, 0, z, [0, Math.PI / 2 - (z + 0.12) * 2.6, 0])) }); } }
  for (let k = 0; k < 13; k++) { const a = k * 2.4, l = 0.32 - (k % 3) * 0.05, o = k < 6 ? 0.55 : 0.2; b.add(loft([[0, 0.03], [0.4, 0.04], [0.8, 0.02], [1, 0.003]].map(([v, w]) => ({ p: [Math.cos(a) * (0.05 + o * v * v * 0.35), Math.sin(a) * (0.05 + o * v * v * 0.35), 0.11 + v * l], w, h: w * 0.35 })), { n: 6, sub: 2 }), k % 2 ? 0x2f9a26 : 0x56bf34, { rough: 0.5 }); }
  for (const s of [-1, 1]) b.add(ball(0.078, 0.088, 0.06, 14, 10), 0xffffff, { rough: 0.15, m: [s * 0.082, 0.09, -0.32] }).add(ball(0.036, 0.04, 0.02, 10, 7), 0x14161c, { rough: 0.1, m: [s * 0.07, 0.085 + s * 0.012, -0.374] }).add(tube([[s * 0.03, 0.19, -0.33], [s * 0.09, 0.215, -0.31], [s * 0.15, 0.185, -0.29]], 0.014, false, 6, 5), 0x7a4210);
  b.add(ball(0.09, 0.045, 0.03, 14, 8), 0x7a1f28, { m: at(0, -0.055, -0.375, [0.25, 0, 0]) }).add(box(0.09, 0.026, 0.016, 0.006), 0xffffff, { m: at(0, -0.034, -0.4, [0.25, 0, 0]) }).add(ball(0.045, 0.018, 0.02, 10, 6), 0xff7d86, { m: [0, -0.078, -0.386] }); return { geometry: b.geometry(), material: paint() };
}
function bubble() {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.08, transparent: true, depthWrite: false });
  material.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `vec3 nn=normalize(vNormal);float f=1.-abs(dot(normalize(vViewPosition),nn)),film=nn.y*3.+nn.x*2.+f*7.;
    vec3 tint=.55+.45*cos(6.2832*(film*.16+vec3(0.,.33,.67)));vec3 w=inverseTransformDirection(nn,viewMatrix);float shine=smoothstep(.985,.995,dot(w,normalize(vec3(.35,.75,.5))))+.6*smoothstep(.99,.996,dot(w,normalize(vec3(-.5,.35,.6))));
    outgoingLight=mix(tint,vec3(.8,.95,1.),.35)*1.1+shine*2.;diffuseColor.a=clamp(.05+.75*pow(f,2.6)+shine*.8,0.,.9);
    #include <opaque_fragment>`); };
  return { geometry: ball(1.55, 1.55, 1.55, 40, 28), material };
}
function planks() {
  const s = new THREE.Shape([[-0.25, -0.05], [0.17, -0.06], [0.25, -0.03], [0.19, -0.005], [0.24, 0.025], [0.16, 0.06], [-0.18, 0.055], [-0.25, 0.03], [-0.2, -0.01]].map(p => new THREE.Vector2(...p))), b = new Builder();
  b.add(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }), p => Math.abs(p.z) > 0.024 ? 0x25c0c8 : 0xffc870, { rough: 0.6, m: [0, 0, -0.025] }); return { geometry: b.geometry(), material: paint() };
}
export function makeThings() { return { crate: crate(), mango: mango(), coconut: coconut(), barrel: barrel(), shell: shell(), bubble: bubble(), planks: planks() }; }
