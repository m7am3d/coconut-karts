// The end of a cup: a stage with three steps, the best three karts on them, a golden cup, two lamp towers with moving beams, and falling confetti.
// It stands wherever it is told to, hidden until then: 4 draw calls (stage, cup, beams, confetti). No real lights are added, which would make every material in the scene compile again.
import * as THREE from 'three';
import { Builder, paint, ball, box, ring, lathe, loft, tube } from './racers.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, soft = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const DECK = 0.24, FLOOR = 0.45; // height of the stage; how high a kart's middle is above its tyres
const STEPS = [{ x: 0, z: 0.1, top: 1.8, turn: 0, c: 0xffc21a }, { x: 2.86, z: 0.35, top: 1.34, turn: 0.32, c: 0xdce8f4 }, { x: -2.86, z: 0.35, top: 1.0, turn: -0.32, c: 0xff9447 }]; // it faces -z like the karts: the second stands at the winner's right hand
const TOWER = V(6.3, 6.2, 2.9), CUP = V(0, 3.05, 2.95), RED = 0xe2263c, CREAM = 0xfff3dc, NIGHT = 0x2a3f9e, GOLD = 0xffb51f;

const DIGITS = [[[[-0.2, 0.2], [0.03, 0.4], [0.03, -0.4]], [[-0.2, -0.4], [0.26, -0.4]]], [[[-0.25, 0.2], [-0.13, 0.38], [0.1, 0.38], [0.24, 0.2], [0.14, -0.02], [-0.24, -0.4]], [[-0.24, -0.4], [0.27, -0.4]]], [[[-0.24, 0.3], [-0.05, 0.41], [0.18, 0.34], [0.2, 0.12], [-0.02, 0.02]], [[-0.02, 0.02], [0.24, -0.08], [0.22, -0.32], [-0.02, -0.42], [-0.26, -0.3]]]]; // our own numbers, as strokes
function stage() {
  const b = new Builder(), shine = { rough: 0.28 }, drum = (r, y0, y1, c, o) => b.add(lathe([[0, y1], [r - 0.09, y1], [r - 0.03, y1 - 0.025], [r, y1 - 0.09], [r, y0]].reverse(), 64), c, o);
  drum(7.0, -1.2, 0.12, NIGHT, shine); drum(6.55, 0.05, DECK, p => Math.floor((Math.atan2(p.z, p.x) / Math.PI + 1) * 16) % 2 ? 0xffe9bd : 0xf7b04a, { rough: 0.6 }); b.add(ring(7.0, 0.05, 6, 72).rotateX(Math.PI / 2), GOLD, { ...shine, m: [0, 0.06, 0] });
  for (let i = 0; i < 40; i++) { const a = i / 40 * 2 * Math.PI; b.add(ball(0.075, 0.075, 0.075, 8, 6), [0xffa030, 0xff3d7a, 0x2fb8ff, 0x6ad83a][i % 4], { rough: 0.2, glow: 1.3, m: [Math.cos(a) * 6.77, 0.15, Math.sin(a) * 6.77] }); }
  STEPS.forEach((s, i) => {
    const h = s.top - DECK + 0.3, w = 2.84, d = 3.3, y = s.top - h / 2, front = s.z - d / 2; b.add(box(w, h, d, 0.1, 3), CREAM, { ...shine, m: [s.x, y, s.z] }).add(box(w - 0.3, 0.05, d - 0.3, 0.02), RED, { rough: 0.9, m: [s.x, s.top, s.z] }); // carpet
    for (const y1 of [s.top - 0.13, DECK + 0.03]) b.add(box(w + 0.05, 0.07, d + 0.05, 0.03), GOLD, { ...shine, m: [s.x, y1, s.z] });
    const mid = (s.top - 0.17 + DECK + 0.06) / 2, high = s.top - 0.17 - DECK - 0.06, k = high / 1.02; b.add(box(w - 0.42, high - 0.08, 0.08, 0.035), NIGHT, { ...shine, m: [s.x, mid, front] }); // the front, with the number
    for (const line of DIGITS[i]) { const at = line.map(([x, y2]) => [s.x - x * k * 1.05, mid + y2 * k, front - 0.075]), curve = tube(at, 0.09 * k ** 0.6, false, 8, 26); b.add(line.length > 3 ? curve : tube(at.flatMap((p, j) => j ? [p.map((q, n) => mix(at[j - 1][n], q, 0.04)), p.map((q, n) => mix(at[j - 1][n], q, 0.96)), p] : [p]), 0.09 * k ** 0.6, false, 8, 30), s.c, { rough: 0.25, glow: 0.3 }); for (const p of [at[0], at.at(-1)]) b.add(ball(0.09 * k ** 0.6, undefined, undefined, 10, 7), s.c, { rough: 0.25, glow: 0.3, m: p }); }
    for (const e of [-1, 1]) for (let n = 0; n < 2; n++) b.add(ball(0.05, 0.05, 0.03, 8, 5), 0xfff0c0, { glow: 1.6, m: [s.x + e * (w / 2 - 0.1), DECK + 0.2 + n * (high - 0.22), front - 0.01] });
  });
  b.add(lathe([[0.95, 0.2], [0.95, 0.5], [0.78, 0.6], [0.6, 0.75], [0.55, 1.6], [0.56, 2.5], [0.72, 2.7], [0.86, 2.78], [0.86, 2.98], [0.8, CUP.y], [0, CUP.y]], 32), (p, v) => p.y > 2.72 && p.y < 2.99 || p.y < 0.55 ? GOLD : CREAM, { ...shine, m: [CUP.x, 0, CUP.z] }); // the column under the cup
  for (const s of [-1, 1]) { // lamp towers: four posts with cross bars, two lamps
    const x = s * TOWER.x, z = TOWER.z, y = TOWER.y, r = 0.19; b.add(box(0.8, 0.5, 0.8, 0.08, 2), NIGHT, { ...shine, m: [x, 0.3, z] });
    for (const a of [-1, 1]) for (const c of [-1, 1]) b.add(new THREE.CylinderGeometry(0.035, 0.035, y - 0.4, 6), 0xd5dce6, { rough: 0.35, metal: 0.4, m: [x + a * r, y / 2 + 0.2, z + c * r] });
    for (let n = 0; n < 9; n++) { const y0 = 0.6 + n * 0.62, f = n % 2 ? 1 : -1; for (const c of [-1, 1]) b.add(tube([[x - f * r, y0, z + c * r], [x + f * r, y0 + 0.62, z + c * r]], 0.02, false, 4, 1), 0xd5dce6, { rough: 0.35, metal: 0.4 }).add(tube([[x + c * r, y0, z - f * r], [x + c * r, y0 + 0.62, z + f * r]], 0.02, false, 4, 1), 0xd5dce6, { rough: 0.35, metal: 0.4 }); }
    b.add(box(0.56, 0.16, 0.56, 0.05), GOLD, { ...shine, m: [x, y, z] }).add(ball(0.17, 0.17, 0.17, 12, 8), RED, { ...shine, m: [x, y + 0.22, z] });
    for (const n of [0, 1]) { const l = lamp(s, n), m = new THREE.Matrix4().lookAt(l.at, V(l.to.x, l.to.y, l.to.z), V(0, 1, 0)).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).setPosition(l.at); b.add(lathe([[0, -0.3], [0.12, -0.28], [0.17, -0.15], [0.2, 0.08], [0.23, 0.1], [0.23, 0.14], [0.19, 0.14]], 16), NIGHT, { ...shine, m }).add(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 16), 0xfff2cc, { glow: 3, m: m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.11, 0)) }); b.add(tube([[x, l.at.y, z], l.at.toArray()], 0.03, false, 5, 1), 0x39404c); }
  }
  // a string of pennants between the towers
  const line = Array.from({ length: 25 }, (_, i) => { const t = i / 24 * 2 - 1; return [t * TOWER.x, TOWER.y + 0.12 - 0.85 * (1 - t * t), TOWER.z + 0.1]; }); b.add(tube(line, 0.016, false, 4, 48), CREAM);
  for (let i = 1; i < 24; i++) { const [x, y, z] = line[i], g = new THREE.BufferGeometry(), w = 0.2, p = [[-w, 0, 0.02], [w, 0, 0.02], [0, -0.48, 0.05], [-w, 0, -0.02], [w, 0, -0.02], [0, -0.48, 0.01]]; g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3)); g.setIndex([0, 2, 1, 3, 4, 5]); g.computeVertexNormals(); b.add(g, [0xff3d5a, 0xffc21a, 0x23c4e8, 0x5ad13a, 0xb65cf2][i % 5], { rough: 0.8, glow: 0.12, m: [x, y, z] }); }
  return b.geometry();
}
// where lamp n (0 low, 1 high) of the tower on side s hangs and what it points at
function lamp(s, n) { return { at: V(s * (TOWER.x - 0.42), TOWER.y - 0.35 - n * 0.75, TOWER.z - 0.4), to: V(n ? 0 : s * STEPS[1].x, n ? 1.9 : 1.2, n ? 0 : 0.3) }; }

// the cup: a golden coconut cut open, on a stem like a palm trunk, with palm leaves for handles and a tyre for a foot
function cup() {
  const b = new Builder(), gold = { rough: 0.22, metal: 0.55, glow: 0.16 }, n = 40;
  b.add(lathe([[0, 0], [0.36, 0], [0.44, 0.04], [0.47, 0.11], [0.44, 0.18], [0.36, 0.22], [0.2, 0.24], [0, 0.25]], n), 0xf0a010, gold); for (let i = 0; i < 18; i++) for (const e of [0, 1]) b.add(box(0.07, 0.085, 0.09, 0.015), GOLD, { ...gold, m: new THREE.Matrix4().makeRotationY((i + e / 2) / 18 * 2 * Math.PI).multiply(new THREE.Matrix4().makeTranslation(0, 0.065 + e * 0.09, 0.455)) });
  const trunk = [[0.2, 0.22]]; for (let i = 0; i < 6; i++) { const y = 0.26 + i * 0.075, r = 0.125 - i * 0.008; trunk.push([r, y], [r + 0.035, y + 0.055]); } trunk.push([0.1, 0.72], [0.2, 0.76]); b.add(lathe(trunk, 24), GOLD, gold);
  const bowl = [[0.0, 0.7], [0.2, 0.73], [0.4, 0.85], [0.52, 1.03], [0.565, 1.2], [0.57, 1.32], [0.56, 1.44], [0.54, 1.56]], rim = [[0.54, 1.56], [0.5, 1.575], [0.47, 1.55], [0.46, 1.4], [0.36, 1.24], [0, 1.18]];
  const wave = g => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 1.5) p.setY(i, p.getY(i) + 0.05 * Math.abs(Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 6))); g.computeVertexNormals(); return g; }; // a scalloped edge
  b.add(wave(lathe(bowl, 60)), p => p.y > 1.2 && p.y < 1.44 ? (Math.floor((Math.atan2(p.z, p.x) / Math.PI + 1) * 10) + (p.y > 1.32)) % 2 ? 0x2a1c10 : CREAM : GOLD, gold).add(wave(lathe(rim, 60)), CREAM, { rough: 0.45, glow: 0.12 });
  for (const y of [1.19, 1.45]) b.add(ring(0.572, 0.02, 6, 48).rotateX(Math.PI / 2), GOLD, { ...gold, m: [0, y, 0] });
  for (const s of [-1, 1]) { // handles: a palm shoot that curls at its end, with one leaf
    const at = [[0.5, 1.36], [0.74, 1.5], [0.98, 1.44], [1.04, 1.2], [0.92, 0.98], [0.7, 0.86], [0.42, 0.88]].map(([x, y]) => [s * x, y, 0]); b.add(loft(at.map((p, i) => ({ p, w: [0.05, 0.06, 0.07, 0.072, 0.066, 0.056, 0.05][i], h: [0.05, 0.06, 0.07, 0.072, 0.066, 0.056, 0.05][i] })), { n: 12, sub: 6 }), GOLD, gold);
    b.add(loft([[0.95, 1.4, 0.03], [1.06, 1.56, 0.1], [1.2, 1.7, 0.125], [1.36, 1.76, 0.09], [1.5, 1.74, 0.012]].map(([x, y, w]) => ({ p: [s * x, y, 0], w, h: 0.028 })), { n: 12, sub: 5 }), 0xffd050, gold).add(ball(0.09, 0.09, 0.09, 14, 10), 0xffd050, { ...gold, m: [s * 0.95, 1.41, 0] });
  }
  for (const s of [0, Math.PI]) { const star = []; for (let i = 0; i < 10; i++) { const a = i / 10 * 2 * Math.PI, r = i % 2 ? 0.075 : 0.16; star.push(new THREE.Vector2(Math.sin(a) * r, Math.cos(a) * r)); } b.add(new THREE.ExtrudeGeometry(new THREE.Shape(star), { depth: 0.03, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 }), 0xffe27a, { ...gold, glow: 0.3, m: new THREE.Matrix4().makeRotationY(s).multiply(new THREE.Matrix4().makeRotationX(0.5).setPosition(0, 0.99, 0.485)) }); }
  return b.geometry();
}

const END = '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
function beams() {
  const g = new THREE.CylinderGeometry(1, 0.13, 1, 28, 1, true).translate(0, 0.5, 0), m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vN,vV,vC;varying float vT;void main(){mat4 m=modelViewMatrix*instanceMatrix;vec4 p=m*vec4(position,1.);vT=position.y;vC=instanceColor;vec3 axis=normalize(m[1].xyz),out1=normalize((m*vec4(position.x,0.,position.z,0.)).xyz);vN=normalize(out1);vV=-p.xyz;gl_Position=projectionMatrix*p;}',
    fragmentShader: `varying vec3 vN,vV,vC;varying float vT;void main(){float e=abs(dot(normalize(vN),normalize(vV)));gl_FragColor=vec4(vC*e*e*pow(max(1.-vT,0.),1.4)*.34,1.);${'\n' + END}}` }), 4);
  [0xfff0c0, 0xff9ad0, 0xfff0c0, 0x8fe0ff].forEach((c, i) => m.setColorAt(i, new THREE.Color(c))); m.frustumCulled = false; m.renderOrder = 20; m.userData.live = false; return m;
}
function paper(count = 320) {
  const g = new THREE.InstancedBufferGeometry(); g.index = new THREE.PlaneGeometry(1, 1).index; g.setAttribute('position', new THREE.PlaneGeometry(0.11, 0.17).attributes.position); g.instanceCount = count; const seed = new Float32Array(count * 4), tint = new Float32Array(count * 3), pal = [0xff3d5a, 0xffb70a, 0x23c4e8, 0x5ad13a, 0xb65cf2, 0xff7ac0, 0xfff3d6].map(h => new THREE.Color(h));
  for (let i = 0; i < count; i++) { for (let k = 0; k < 4; k++) seed[i * 4 + k] = Math.random(); pal[i % 7].toArray(tint, i * 3); } g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); g.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uTime: { value: 0 } }, vertexShader: `attribute vec4 seed;attribute vec3 tint;uniform float uTime;varying vec3 vC;
    void main(){float t=uTime*(.09+.05*seed.w)+seed.y,round1=floor(t),f=fract(t),a=uTime*(2.+3.*seed.w)+seed.x*40.,b=uTime*(1.5+2.*seed.x)+seed.z*30.;
      vec2 jump=fract(vec2(seed.x,seed.z)+round1*vec2(.37,.61));vec3 at=vec3((jump.x-.5)*13.,8.5-8.3*f,(jump.y-.5)*11.);at.xz+=vec2(sin(a*.4),cos(b*.5))*.35;
      vec3 p=position*smoothstep(0.,.05,f)*smoothstep(1.,.97,f)*step(t,uTime*.2+1.6);p=vec3(p.x,p.y*cos(a),p.y*sin(a));p=vec3(p.x*cos(b)-p.z*sin(b),p.y,p.x*sin(b)+p.z*cos(b));
      vC=tint*(.55+.55*abs(cos(a)));gl_Position=projectionMatrix*modelViewMatrix*vec4(at+p,1.);}`, fragmentShader: `varying vec3 vC;void main(){gl_FragColor=vec4(vC,1.);${'\n' + END}}` }));
  m.frustumCulled = false; m.userData.live = false; return m;
}

// everybody is glad in their own way: hands [x, y, z] in the kart's own space (null = on the wheel), hop, sway, twist, nod; t = seconds, k = how wildly (less on the lower steps)
const s1 = Math.sin, hump = v => Math.abs(Math.sin(v));
const DANCES = {
  panda: (t, k) => { const a = s1(t * 3.4); return { L: [-0.44 + a * 0.1, 0.84 - a * 0.07 * k, 0.05], R: [0.44 + a * 0.1, 0.84 + a * 0.07 * k, 0.05], sway: -a * 0.17 * k, hop: hump(t * 3.4) * 0.03, nod: 0.05 }; }, // sways with both arms up
  frog: (t, k) => { const h = hump(t * 4.6) ** 0.8; return { L: [-0.5, 0.5 + 0.32 * h, 0], R: [0.5, 0.5 + 0.32 * h, 0], hop: h * 0.17 * k, nod: 0.12 - h * 0.1, twist: s1(t * 1.15) * 0.2 }; }, // jumps in the seat
  toucan: (t, k) => { const on = soft(s1(t * 1.1) * 3 + 1.2), f = s1(t * 15) * on; return { L: [-0.56, 0.5 + 0.22 * f * k, 0.1], R: [0.56, 0.5 + 0.22 * f * k, 0.1], hop: on * 0.07 * k + f * 0.012, nod: 0.18 * on + 0.06 * s1(t * 6), sway: s1(t * 2.2) * 0.06 }; }, // beats the wings
  turtle: (t, k) => { const u = (t * 0.55) % 2, r = u < 1, p = s1(Math.PI * (u % 1)) ** 0.7, up = [0.44, 0.42 + 0.44 * p, -0.02]; return { L: r ? [-0.3, 0.42, -0.14] : [-up[0], up[1], up[2]], R: r ? up : [0.3, 0.42, -0.14], sway: (r ? 1 : -1) * 0.1 * p * k, nod: 0.12 * p - 0.03, twist: (r ? 1 : -1) * 0.12 * p, wink: r && p > 0.75 ? 1 : 0 }; }, // one slow fist after the other, and a wink
  elephant: (t, k) => { const c = hump(t * 5.2), x = 0.075 + 0.27 * c; return { L: [-x, 0.43 + 0.07 * c, -0.14], R: [x, 0.43 + 0.07 * c, -0.14], sway: s1(t * 2.6) * 0.1 * k, nod: 0.05 + 0.1 * s1(t * 5.2), hop: 0.02 * c }; }, // claps
  tiger: (t, k) => { const p = hump(t * 5) * k, roar = soft(s1(t * 0.9) * 4 - 1); return { L: roar > 0.5 ? [-0.46, 0.8, 0] : [-0.27, 0.13, 0.12], R: [0.42, 0.6 + 0.28 * p, -0.04], nod: 0.08 + roar * 0.2, twist: 0.12 * s1(t * 2.5), hop: 0.03 * p, sway: 0.05 * p }; }, // pumps a fist and roars
};

export function makePodium(scene) {
  const group = new THREE.Group(), mat = paint(), solid = (g, name) => { const m = new THREE.Mesh(g, mat); m.name = name; m.castShadow = m.receiveShadow = true; group.add(m); return m; }; solid(stage(), 'podium'); const prize = solid(cup(), 'cup'), rays = beams(), bits = paper(); prize.position.copy(CUP); prize.scale.setScalar(1.25); group.add(rays, bits); group.visible = false; scene.add(group);
  const camera = { position: V(0, 3, -10), target: V(0, 2, 0) }, spots = STEPS.map(() => V()), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = V(0, 1, 0), d = V(), size = V(); let guests = [], t = 0, yaw = 0;
  function place(r, i) { const s = STEPS[i]; r.group.position.set(s.x, s.top + 0.025 + FLOOR, s.z).applyQuaternion(group.quaternion).add(group.position); r.group.rotation.set(0, yaw + s.turn, 0); r.group.scale.setScalar(1); r.group.visible = true; }
  function hide() { for (const { r, position, quaternion, scale, visible, first } of guests) { r.group.position.copy(position); r.group.quaternion.copy(quaternion); r.group.scale.copy(scale); r.group.visible = visible; r.setFirstPerson(first); r.update(0); } guests = []; group.visible = false; }
  function show(racers, at, turn = 0) {
    hide(); yaw = turn; t = 0; group.position.copy(at); group.rotation.set(0, yaw, 0); group.visible = true; group.updateMatrixWorld(true); STEPS.forEach((s, i) => spots[i].set(s.x, s.top, s.z).applyMatrix4(group.matrixWorld));
    guests = racers.slice(0, 3).filter(Boolean).map(r => ({ r, position: r.group.position.clone(), quaternion: r.group.quaternion.clone(), scale: r.group.scale.clone(), visible: r.group.visible, first: r.firstPerson })); for (const g of guests) g.r.setFirstPerson(false); update(0);
  }
  function update(dt) {
    if (!group.visible) return; t += dt;
    guests.forEach(({ r }, i) => { place(r, i); const u = Math.max(0, t - 0.5 - i * 0.35), k = [1, 0.8, 0.65][i], dance = u > 0 ? DANCES[r.id](u + i, k) : null; r.update(dt, { cheer: u > 0 ? 0.75 + 0.2 * Math.sin(u * 2) : 0, look: 0.25 * Math.sin(t * 0.7 + i * 2) - (i === 1 ? -0.1 : i === 2 ? 0.1 : 0), dance }); });
    prize.rotation.y = t * 0.6; prize.position.y = CUP.y; bits.material.uniforms.uTime.value = t;
    for (let i = 0; i < 4; i++) { const s = i < 2 ? -1 : 1, l = lamp(s, i % 2), to = l.to; to.x += Math.sin(t * 0.8 + i * 1.7) * 0.8; to.z += Math.cos(t * 0.65 + i) * 0.4; d.subVectors(to, l.at); const len = d.length() * 1.12; Q.setFromUnitVectors(Y, d.normalize()); rays.setMatrixAt(i, M.compose(l.at, Q, size.set(1.25, len, 1.25))); } rays.instanceMatrix.needsUpdate = true;
    // the camera comes in from the side and close to the ground, then swings gently to and fro in front
    const come = 1 - (1 - clamp(t / 4.5, 0, 1)) ** 3, a = mix(-0.95, 0, come) + 0.34 * Math.sin(t * 0.21) * come, far = mix(7.8, 10, come) + 0.5 * Math.sin(t * 0.17); camera.position.set(Math.sin(a) * far, mix(1.5, 3.3, come) + 0.35 * Math.sin(t * 0.26), -Math.cos(a) * far).applyMatrix4(group.matrixWorld); camera.target.set(Math.sin(a) * 0.6, mix(2.0, 2.45, come), 0.4).applyMatrix4(group.matrixWorld);
  }
  return { group, show, hide, update, camera, spots };
}
