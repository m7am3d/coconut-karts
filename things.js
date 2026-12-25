// The small objects of the race. Each is { geometry, material } for a THREE.InstancedMesh, centred on its own origin.
import * as THREE from 'three';
import { Builder, paint, ball, box, ring, lathe, loft, tube } from './racers.js';

const at = (x, y, z, r) => { const m = new THREE.Matrix4(); if (r) m.makeRotationFromEuler(new THREE.Euler(...r)); return m.setPosition(x, y, z); };
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

// a coat of varnish: the sky and a lamp show in it, stronger at the edges
const varnish = (m, much) => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    vec3 eyeV=normalize(vViewPosition),mirV=inverseTransformDirection(reflect(-eyeV,normal),viewMatrix);float rim=pow(1.-max(dot(eyeV,normal),0.),3.);
    totalEmissiveRadiance+=${much.toFixed(2)}*(mix(vec3(.25,.24,.2),vec3(.75,.88,1.),smoothstep(-.1,.35,mirV.y))*(.05+.75*rim)+vec3(1.,.97,.9)*(smoothstep(.955,.985,dot(mirV,normalize(vec3(.45,.72,.52))))+.45*smoothstep(.1,.16,mirV.y)*smoothstep(.34,.28,mirV.y)));`); }; m.customProgramCacheKey = () => 'varnish' + much; return m; };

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
  return { geometry: g, material: varnish(new THREE.MeshStandardMaterial({ map, roughness: 0.22, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.26 }), 0.55) };
}
function mango() {
  const b = new Builder(), g = ball(0.25, 0.32, 0.24, 26, 20), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 0.32; p.setX(i, p.getX(i) + 0.07 * (y * y - 0.35) * (y < 0 ? 1.1 : 0.5)); } g.computeVertexNormals();
  b.add(g, 0xffffff, { rough: 0.05, glow: 0.2, m: [0, -0.055, 0] }); const C = b.a.color, P = b.a.position, red = new THREE.Color(0xff3d1a), gold = new THREE.Color(0xffb30a), lime = new THREE.Color(0xa6cf1c), c = new THREE.Color();
  for (let i = 0; i < P.length; i += 3) { const t = THREE.MathUtils.smoothstep(P[i] * 1.6 + P[i + 1] * 1.2, -0.15, 0.5); c.copy(gold).lerp(red, t).lerp(lime, THREE.MathUtils.smoothstep(-P[i] * 1.5 + P[i + 1], 0.32, 0.6) * 0.8); C[i] = c.r; C[i + 1] = c.g; C[i + 2] = c.b; }
  b.add(tube([[0.02, 0.23, 0], [0.015, 0.29, 0], [-0.005, 0.335, 0.01]], 0.02, false, 7, 5), 0x7a4a1c); for (const [r, s, a] of [[0.5, 1, 0], [2.9, 0.72, 0.2]]) b.add(loft([[0, 0.012], [0.15, 0.055], [0.45, 0.085], [0.8, 0.05], [1, 0.006]].map(([v, w]) => ({ p: [v * 0.33 * s, 0.09 * Math.sin(v * 2.6) * s, 0], w: w * s, h: 0.009 })), { n: 8, sub: 3 }), a ? 0x3fae2c : 0x2f9a26, { rough: 0.35, m: at(0.005, 0.28, 0, [0, r, 0]) });
  const m = paint(), more = m.onBeforeCompile; m.onBeforeCompile = s => { more(s); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float lamp=smoothstep(.93,.985,dot(mir,normalize(vec3(.45,.72,.52))))*(1.-vSurf.x);outgoingLight+=vec3(1.7,1.6,1.4)*lamp+diffuseColor.rgb*vec3(1.2,.7,.3)*pow(1.-max(dot(eyeDir,normal),0.),2.)*.5;
    #include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'mango'; // wet looking, with light in the flesh at the edges
  return { geometry: b.geometry().scale(0.9, 0.9, 0.9), material: m };
}
// the balls that lie about: same size everywhere (the physics rolls them), another look on each map
const dice = n => { let r = n; return () => (r = r * 16807 % 2147483647) / 2147483647; };
function snowball() { // lumpy, with blue hollows, and a twig and some grit in it so you see it roll
  const map = canvas(512, 256, (g, W, H) => { const rnd = dice(5); g.fillStyle = '#eef4ff'; g.fillRect(0, 0, W, H); for (let i = 0; i < 260; i++) { const x = rnd() * W, y = rnd() * H, r = 8 + rnd() * 26; for (const d of [-W, 0, W]) { const f = g.createRadialGradient(x + d, y, 0, x + d, y, r); f.addColorStop(0, i % 2 ? '#ffffffcc' : '#cfdef899'); f.addColorStop(1, i % 2 ? '#ffffff00' : '#cfdef800'); g.fillStyle = f; g.fillRect(x + d - r, y - r, r * 2, r * 2); } }
    g.strokeStyle = '#c3d4f2'; g.lineWidth = 7; g.beginPath(); for (let x = 0; x <= W; x += 16) g.lineTo(x, H * 0.5 + Math.sin(x / W * 4 * Math.PI) * 26); g.stroke(); // the track it was rolled along
    g.strokeStyle = '#7a5230'; g.lineCap = 'round'; for (const [x, y, a] of [[110, 90, 0.4], [330, 170, -0.7], [430, 60, 1.2]]) { g.lineWidth = 6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 34, y + Math.sin(a) * 34); g.moveTo(x + Math.cos(a) * 17, y + Math.sin(a) * 17); g.lineTo(x + Math.cos(a + 0.9) * 28, y + Math.sin(a + 0.9) * 28); g.stroke(); } });
  const g = ball(0.42, 0.42, 0.42, 36, 26), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 - 0.022 * (1 + Math.sin(x * 17 + 1) * Math.sin(y * 19) * Math.sin(z * 16 + 2)) - 0.008 * Math.sin(x * 41) * Math.sin(z * 37); p.setXYZ(i, x * k, y * k, z * k); } g.computeVertexNormals();
  const n = g.attributes.normal, row = 37; for (let j = 0; j <= 26; j++) { const a = j * row, b = a + 36, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); } // no seam
  return { geometry: g, material: new THREE.MeshStandardMaterial({ map, roughness: 0.75, emissive: 0xaec4ee, emissiveIntensity: 0.16 }) };
}
function beachBall() { // six bright panels, white caps, wet and shiny
  const map = canvas(512, 256, (g, W, H) => { ['#ff3f7d', '#ffffff', '#19c8e6', '#ffffff', '#ffc21a', '#ffffff'].forEach((c, i) => { g.fillStyle = c; g.fillRect(i * W / 6, 0, W / 6 + 1, H); g.fillStyle = '#00000022'; g.fillRect(i * W / 6 - 1, 0, 3, H); }); g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, 22); g.fillStyle = '#7a4dff'; g.fillRect(0, H - 22, W, 22); g.fillStyle = '#00000022'; g.fillRect(0, 22, W, 3); g.fillRect(0, H - 25, W, 3); });
  return { geometry: ball(0.42, 0.42, 0.42, 36, 24), material: varnish(new THREE.MeshStandardMaterial({ map, roughness: 0.1, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.22 }), 0.8) };
}
function egg() { // a dinosaur's: cream, with big soft spots in three colours and fine freckles
  const map = canvas(512, 256, (g, W, H) => { const rnd = dice(23); g.fillStyle = '#fff0d0'; g.fillRect(0, 0, W, H); const spot = (x, y, r, c) => { const wide = r / Math.max(0.3, Math.sin(y / H * Math.PI)); g.fillStyle = c; for (const d of [-W, 0, W]) { g.beginPath(); g.ellipse(x + d, y, wide, r, 0, 0, 7); g.fill(); } }; // drawn wider near the poles, so they are round on the ball
    for (let i = 0; i < 150; i++) spot(rnd() * W, 12 + rnd() * (H - 24), 1 + rnd() * 1.6, '#c99a5c88');
    const at = []; for (let i = 0; i < 900 && at.length < 26; i++) { const lon = rnd() * 2 * Math.PI, z = rnd() * 1.9 - 0.95, k = Math.sqrt(1 - z * z), p = [k * Math.cos(lon), z, k * Math.sin(lon)], r = 9 + rnd() * 15; if (at.some(o => Math.acos(Math.min(1, o.p[0] * p[0] + o.p[1] * p[1] + o.p[2] * p[2])) * H / Math.PI < o.r + r + 7)) continue; at.push({ p, r }); const y = Math.acos(z) / Math.PI * H, x = lon / 2 / Math.PI * W, c = [['#17a398', '#3cc9b4'], ['#ef6a3a', '#ff935e'], ['#7a58d6', '#9c80ee']][at.length % 3]; spot(x, y, r, c[0]); spot(x - r * 0.1, y - r * 0.12, r * 0.72, c[1]); } });
  return { geometry: ball(0.42, 0.42, 0.42, 36, 24), material: varnish(new THREE.MeshStandardMaterial({ map, roughness: 0.3, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.14 }), 0.3) };
}
function meteor() { // lilac moon rock in plates, with light shining out of the gaps
  const W = 512, H = 256, rnd = dice(9), seeds = Array.from({ length: 22 }, (_, i) => { const z = 1 - (2 * i + 1) / 22, a = i * 2.4 + rnd() * 0.7, k = Math.sqrt(1 - z * z); return [k * Math.cos(a), z, k * Math.sin(a), rnd()]; });
  const paintBy = f => canvas(W, H, g => { const im = g.createImageData(W, H), d = im.data; for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) { const t = (y + 0.5) / H * Math.PI, a = x / W * 2 * Math.PI, w = 0.05, px = Math.sin(t) * Math.cos(a), py = Math.cos(t), pz = Math.sin(t) * Math.sin(a), qx = px + w * Math.sin(py * 13 + pz * 9), qy = py + w * Math.sin(pz * 12 + px * 8), qz = pz + w * Math.sin(px * 11 + py * 10); let d1 = 9, d2 = 9, n = 0; for (let i = 0; i < 22; i++) { const s = seeds[i], l = (qx - s[0]) ** 2 + (qy - s[1]) ** 2 + (qz - s[2]) ** 2; if (l < d1) { d2 = d1; d1 = l; n = i; } else if (l < d2) d2 = l; } const c = f(Math.sqrt(d2) - Math.sqrt(d1), Math.sqrt(d1), seeds[n][3], py); d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; } g.putImageData(im, 0, 0); });
  const S = THREE.MathUtils.smoothstep, map = paintBy((gap, d, k) => { const e = S(gap, 0.03, 0.13), pit = d < 0.13 * (0.6 + k) ? 0.72 : 1, v = (0.72 + 0.4 * k) * (0.45 + 0.55 * e) * pit; return [178 * v, 164 * v, 226 * v]; }), light = paintBy((gap, d, k, y) => { const g = 1 - S(gap, 0.015, 0.075), h = 0.28 * (1 - S(gap, 0.03, 0.2)), v = Math.min(1, g + h), t = S(y, -0.6, 0.6); return [(40 + 200 * t) * v, (215 - 115 * t) * v, 255 * v]; });
  return { geometry: ball(0.42, 0.42, 0.42, 36, 24), material: new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: 0xffffff, emissiveMap: light, emissiveIntensity: 1.9 }) };
}
function coconut() {
  const map = canvas(512, 256, (g, W, H) => { g.fillStyle = '#8a5526'; g.fillRect(0, 0, W, H); let r = 7; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 1500; i++) { const x = rnd() * W, y = rnd() * H, l = 14 + rnd() * 40; g.strokeStyle = ['#6b3e18aa', '#a9723aaa', '#c08a4caa', '#55300faa'][i % 4]; g.lineWidth = 1 + rnd() * 2; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + rnd() * 8 - 4, y + l / 2, x + rnd() * 10 - 5, y + l); g.stroke(); } g.fillStyle = '#e8c48a'; g.fillRect(0, H * 0.46, W, 13); for (const [x, y] of [[128, 70], [154, 74], [140, 97]]) { g.fillStyle = '#2e1a0c'; g.beginPath(); g.ellipse(x, y, 11, 10, 0, 0, 7); g.fill(); } });
  const g = ball(0.42, 0.42, 0.42, 28, 20); // the pale band and the three eyes make its rolling readable
  return { geometry: g, material: new THREE.MeshStandardMaterial({ map, roughness: 0.85 }) };
}
function barrel(look) {
  const b = new Builder(), R = y => 0.42 - 0.055 * (y / 0.55) ** 2, ys = [-0.55, -0.42, -0.3, -0.15, 0, 0.15, 0.3, 0.42, 0.55];
  const shape = lathe([[0, -0.51], [R(0.55) - 0.045, -0.51], [R(0.55) - 0.03, -0.55], ...ys.map(y => [R(y), y]), [R(0.55) - 0.03, 0.55], [R(0.55) - 0.045, 0.51], [0, 0.51]], 24), hoops = (c, o) => { for (const y of [-0.42, -0.15, 0.15, 0.42]) b.add(ring(R(y) - 0.012, 0.02, 6, 24), c, { ...o, m: at(0, y, 0, [Math.PI / 2, 0, 0]) }); };
  if (look === 'neon') { // orange and white, with bands that throw the light back
    b.add(shape, p => Math.hypot(p.x, p.z) < 0.3 ? 0xff8a1e : Math.abs(p.y) > 0.508 ? 0xffa53d : Math.abs(p.y) < 0.15 ? 0xff6a12 : Math.abs(p.y) < 0.42 ? 0xffffff : 0xff6a12, { rough: 0.2, glow: 0.12 }); hoops(0x2a2f45, { rough: 0.25, metal: 0.4 });
    for (const y of [-0.285, 0.285]) b.add(lathe([[R(y) - 0.01, -0.062], [R(y) + 0.012, -0.055], [R(y) + 0.012, 0.055], [R(y) - 0.01, 0.062]], 24), p => Math.floor((Math.atan2(p.z, p.x) / Math.PI * 12 + 24) / 2) % 2 ? 0xc6ff3d : 0x7df6ff, { rough: 0.1, glow: 1.15, m: [0, y, 0] }); return { geometry: b.geometry(), material: paint() };
  }
  if (look === 'frost') { // wooden, with snow on top and snow blown against one side
    b.add(shape, p => Math.hypot(p.x, p.z) < 0.3 && Math.abs(p.y) > 0.5 ? 0xb98350 : Math.abs(p.y) > 0.508 ? 0xa8703c : Math.floor((Math.atan2(p.z, p.x) / Math.PI * 12 + 24)) % 2 ? 0xb5703a : 0xa3622f, { rough: 0.6 }); hoops(0x5d6f8c, { rough: 0.35, metal: 0.5 });
    const top = ball(0.37, 0.12, 0.37, 26, 12), P = top.attributes.position; for (let i = 0; i < P.count; i++) { const a = Math.atan2(P.getZ(i), P.getX(i)); P.setX(i, P.getX(i) * (1 + 0.04 * Math.sin(a * 5))); P.setZ(i, P.getZ(i) * (1 + 0.04 * Math.cos(a * 4))); } top.computeVertexNormals(); b.add(top, 0xf6faff, { rough: 0.7, glow: 0.06, m: [0, 0.505, 0] });
    for (const [a, y, w, h] of [[0.4, 0.27, 0.15, 0.09], [0.85, 0.02, 0.2, 0.08], [0.2, -0.27, 0.13, 0.07], [3.4, 0.28, 0.12, 0.06]]) b.add(ball(w, h, 0.05, 12, 8), 0xeef5ff, { rough: 0.7, glow: 0.05, m: at(Math.cos(a) * (R(y) - 0.012), y, Math.sin(a) * (R(y) - 0.012), [0, Math.PI / 2 - a, 0]) }); return { geometry: b.geometry(), material: paint() };
  }
  if (look === 'canyon') { // a wooden keg bound with rope; a dinosaur has stepped on it with paint under its feet
    b.add(shape, p => Math.hypot(p.x, p.z) < 0.3 && Math.abs(p.y) > 0.5 ? 0xd79a55 : Math.abs(p.y) > 0.508 ? 0xcb8748 : Math.floor((Math.atan2(p.z, p.x) / Math.PI * 12 + 24)) % 2 ? 0xdc9450 : 0xc67e3e, { rough: 0.55 });
    for (const y of [-0.42, 0.42]) for (const d of [-0.028, 0.028]) b.add(ring(R(y) - 0.008, 0.024, 6, 24), d < 0 ? 0xf0d9a4 : 0xe2c485, { rough: 0.8, m: at(0, y + d, 0, [Math.PI / 2, 0, 0]) });
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.13, c = [0x19b5a6, 0xffc62e, 0xff6f4e][i], stick = (da, y, w, h, roll) => { const e = a + da, r = R(y) * 0.99 - 0.004; b.add(ball(w, h, 0.02, 12, 8), c, { rough: 0.35, glow: 0.06, m: at(Math.cos(e) * r, y, Math.sin(e) * r, [0, Math.PI / 2 - e, roll]) }); }; stick(0, -0.1, 0.105, 0.1, 0); stick(0, 0.115, 0.044, 0.105, 0); stick(-0.3, 0.07, 0.042, 0.095, -0.5); stick(0.3, 0.07, 0.042, 0.095, 0.5); } return { geometry: b.geometry(), material: paint() };
  }
  if (look === 'moon') { // a metal drum with a ring of light, orange lids and bolts
    b.add(shape, p => Math.hypot(p.x, p.z) < 0.3 && Math.abs(p.y) > 0.5 ? 0xff9a2e : Math.abs(p.y) > 0.508 ? 0xffb65a : Math.abs(p.y) > 0.42 ? 0xff8a1e : 0xdfe4f4, { rough: 0.22, metal: 0.25 }); hoops(0x5a6288, { rough: 0.25, metal: 0.5 });
    b.add(lathe([[R(0) - 0.012, -0.075], [R(0) + 0.012, -0.066], [R(0) + 0.012, 0.066], [R(0) - 0.012, 0.075]], 24), 0x3fdcff, { rough: 0.1, glow: 0.8 });
    for (let i = 0; i < 8; i++) for (const y of [-0.285, 0.285]) { const e = i * Math.PI / 4; b.add(ball(0.026, 0.026, 0.016, 8, 6), 0x8b94b8, { rough: 0.25, metal: 0.5, m: at(Math.cos(e) * (R(y) - 0.002), y, Math.sin(e) * (R(y) - 0.002), [0, Math.PI / 2 - e, 0]) }); } return { geometry: b.geometry(), material: paint() };
  }
  b.add(shape, p => Math.hypot(p.x, p.z) < 0.3 ? 0xe0a052 : Math.abs(p.y) > 0.508 ? 0xc9803a : Math.abs(p.y) < 0.15 ? 0xfff4dc : Math.abs(p.y) < 0.42 ? 0xf0452f : 0xfff4dc, { rough: 0.3 });
  hoops(0x3f7f9a, { rough: 0.25, metal: 0.4 }); return { geometry: b.geometry(), material: paint() };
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
export function makePlanks() {
  const s = new THREE.Shape([[-0.25, -0.05], [0.17, -0.06], [0.25, -0.03], [0.19, -0.005], [0.24, 0.025], [0.16, 0.06], [-0.18, 0.055], [-0.25, 0.03], [-0.2, -0.01]].map(p => new THREE.Vector2(...p))), b = new Builder();
  b.add(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }), p => Math.abs(p.z) > 0.024 ? 0x25c0c8 : 0xffc870, { rough: 0.6, m: [0, 0, -0.025] }); return { geometry: b.geometry(), material: paint() };
}
// `coconut` is another ball on every map: snowball, beach ball, dinosaur egg, meteor; sizes never change
export function makeThings(map = 'island') { return { crate: crate(), mango: mango(), coconut: ({ frost: snowball, neon: beachBall, canyon: egg, moon: meteor }[map] || coconut)(), barrel: barrel(map), shell: shell(), bubble: bubble(), planks: makePlanks() }; }
