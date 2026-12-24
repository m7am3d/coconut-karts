// Coconut Island: a sunny morning in the tropics. Beach, jungle, temple ruins, rope bridge over a lagoon, volcano.
import * as THREE from 'three';
import { SUN, HALF, EDGE, LENGTH, BRIDGE, TEMPLE, LAGOON, FALLS, VOLCANO, RAMP, noise, wrap, within, track, place, nearest, roadTop, ramp, land, groundY } from './world.js';
import { PI, sin, cos, min, max, abs, floor, hypot, V, clamp, smooth, mix, reseed, rnd, pick, rgb, mix3, curveAt, Bag, BOX, CYL, BALL, CONE, TRS, frame, between, canvas, texture, rx, PX, speck, edgeStones, streaks, grassEdge, material, ringOf as ring, Kit } from './kit.js';

// groundY, plus the hills and the volcano that it cuts off at 20 m; only further than 34 m from the road
function ground(x, z) {
  const n = nearest(x, z); if (n.dist < EDGE + 26 && within(n.s, RAMP.s - 1, RAMP.s + RAMP.length + 1)) { const u = ramp(n.s), e = roadTop(n.s, clamp(n.x, -EDGE - 2, EDGE + 2)) - u - 0.12, y = mix(e, land(x, z), smooth(EDGE + 2, EDGE + 26, n.dist)); return mix(y, min(y, 20), smooth(EDGE + 1, EDGE + 12, n.dist)); } // groundY also lifts the land beside the ramp; the ramp should stand on it
  const y = groundY(x, z), l = land(x, z); return l <= 20 ? y : y + (l - 20) * smooth(34, 75, n.dist) * smooth(46, 90, hypot(x - LAGOON.x, z - LAGOON.z));
}

// slow shadows of clouds over land, road and leaves
const CLOUD = 'float cl=smoothstep(.5,.66,texture2D(uN,vW.xz*.0042+vec2(uT*.0035,uT*.0016)).r);diffuseColor.rgb*=mix(vec3(1.04,1.03,1.),vec3(.56,.66,.8),cl);';

// ---------- drawn textures ----------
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
  reseed(7); const kit = new Kit(), { group, uT, uN } = kit, mesh = (...a) => kit.mesh(...a), part = s => kit.part(s), put = (...a) => kit.put(...a), extrude = (...a) => kit.extrude(...a), tick = async p => { onProgress(p); await new Promise(r => setTimeout(r, 0)); }; await tick(0.05);

  // ---------- road ----------
  const uTN = { uN, uT }, road = map => material({ map, vertexColors: true, roughness: 0.95 }, uTN, { head: '//frag\nuniform sampler2D uN;uniform float uT;', color: 'diffuseColor.rgb*=.86+.3*texture2D(uN,vW.xz*.037).r;' + CLOUD }), sand = road(sandTexture()); await tick(0.12); const stone = road(stoneTexture()), wood = road(plankTexture()); await tick(0.18);
  kit.road([[0, TEMPLE[0], sand], [TEMPLE[0], TEMPLE[1], stone], [TEMPLE[1], BRIDGE[0], sand], [BRIDGE[0], BRIDGE[1], wood, 'bridge'], [BRIDGE[1], LENGTH, sand]], wood); await tick(0.25);

  // ---------- land ----------
  const landMat = material({ vertexColors: true, roughness: 0.96 }, uTN, { head: '//frag\nuniform sampler2D uN;uniform float uT;', color: `float d1=texture2D(uN,vW.xz*.11).r,d2=texture2D(uN,vW.xz*.023+.3).r,d3=texture2D(uN,vW.xz*vec2(.62,.41)).r,near=smoothstep(70.,12.,distance(vW,cameraPosition));
    float green=smoothstep(.02,.16,diffuseColor.g-diffuseColor.r);vec3 warm=vec3(1.24,1.1,.62),cool=vec3(.66,.94,.92);diffuseColor.rgb*=mix(vec3(1.),mix(cool,warm,smoothstep(.3,.7,d2*.65+d1*.35)),green*.85);
    diffuseColor.rgb*=(.56+.6*d1+.26*d2)*mix(1.,.7+.6*d3,near);${CLOUD}` });
  await kit.land({ x: [-362, -262, 206, 296], z: [-650, -210, 214, 254], ground, color: groundColor, mat: landMat, gaps: [[BRIDGE[0] + 1.5, BRIDGE[1] - 1.5]], tick: p => tick(0.25 + 0.25 * p) }); await tick(0.5);

  // ---------- sea and lagoon ----------
  const hx = 300, hz = 380, R = [-362, -650, 660, 910], depth = new Uint8Array(hx * hz); for (let j = 0; j < hz; j++) { for (let i = 0; i < hx; i++) { const x = R[0] + (i + 0.5) / hx * R[2], z = R[1] + (j + 0.5) / hz * R[3]; depth[j * hx + i] = clamp((3 - groundOr(x, z)) / 12, 0, 1) * 255; } if (j % 60 === 0) await tick(0.5 + 0.12 * j / hz); }
  function groundOr(x, z) { const l = land(x, z); return l < -5 && nearest(x, z).dist > 40 ? l : groundY(x, z); }
  const depthMap = new THREE.DataTexture(depth, hx, hz, THREE.RedFormat); depthMap.minFilter = depthMap.magFilter = THREE.LinearFilter; depthMap.unpackAlignment = 1; depthMap.needsUpdate = true;
  const seaMat = material({ color: 0xffffff, roughness: 0.13 }, { uN, uT, uSun: { value: V(...SUN).normalize() }, uD: { value: depthMap }, uR: { value: new THREE.Vector4(...R) } }, {
    head: '//frag\nuniform sampler2D uN,uD;uniform float uT;uniform vec4 uR;uniform vec3 uSun;',
    color: `vec2 q=(vW.xz-uR.xy)/uR.zw;float d=9.;if(q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.)d=texture2D(uD,q).r*12.-3.;
      float fn=texture2D(uN,vW.xz*.06+vec2(uT*.012,0.)).r,fm=texture2D(uN,vW.xz*.21-vec2(0.,uT*.02)).r,fw=texture2D(uN,mat2(.8,.6,-.6,.8)*vW.xz*.0065+uT*.001).r;
      vec3 w=mix(vec3(.38,.86,.74),vec3(.035,.52,.6),smoothstep(0.,3.6,d));w=mix(w,vec3(.012,.24,.5),smoothstep(3.5,9.,d+fn*1.5-.7));w*=(.72+.56*fw)*mix(1.,.86+.28*fn,smoothstep(500.,60.,distance(vW,cameraPosition)));
      float wave=d-.55-.4*sin(uT*.9+fn*7.),foam=smoothstep(.34,.1,d-.15+fm*.3)+smoothstep(.3,.0,abs(wave))*smoothstep(.42,.6,fm)*step(d,3.);foam+=smoothstep(.66,.8,fm*fn*1.75)*.35*smoothstep(170.,40.,length(vW-cameraPosition));
      diffuseColor.rgb=mix(w,vec3(.95,.98,.97),clamp(foam,0.,1.));`,
    normal: 'vec2 turned=mat2(.8,.6,-.6,.8)*vW.xz;float gone=distance(cameraPosition,vW);vec2 g1=(texture2D(uN,vW.xz*.045+vec2(uT*.014,uT*.008)).gb*.6+texture2D(uN,turned*.019-vec2(uT*.006,0.)).gb*.6+texture2D(uN,turned*.12+vec2(-uT*.02,uT*.017)).gb*.8-1.)*mix(1.25,.3,smoothstep(30.,420.,gone));normal=normalize((viewMatrix*vec4(normalize(vec3(g1.x*.75,1.,g1.y*.75)*vec3(1.,1.,1.)),0.)).xyz);',
    // the path of light under the sun: many small waves that flash for a moment
    glow: `{vec3 e=normalize(cameraPosition-vW);float dist=distance(cameraPosition,vW);vec2 g2=texture2D(uN,vW.xz*.33+vec2(uT*.05,-uT*.03)).gb+texture2D(uN,vW.xz*.61-vec2(uT*.04,uT*.06)).gb-1.;vec3 h=normalize(e+uSun);float up=max(dot(normalize(vec3(g1.x*.9+g2.x*1.5,1.,g1.y*.9+g2.y*1.5)),h),0.);totalEmissiveRadiance+=vec3(1.,.93,.78)*smoothstep(.972,.996,up)*5.*(1.-clamp(foam,0.,1.))*smoothstep(500.,60.,dist);}`,
    mirror: `mirror=(.8-.52*smoothstep(50.,420.,gone))*(1.-clamp(foam,0.,1.));mirrorF=.05;mirrorRough=.09;mirrorN=normalize(vec3(g1.x*.32,1.,g1.y*.32));` });
  { const g = new THREE.CircleGeometry(3200, 48); g.rotateX(-PI / 2); mesh(g, seaMat, { name: 'sea' }); }
  // ---------- barriers ----------
  const tyre = [rgb('#f0503c'), rgb('#fff2de')], sea = ['#ffffff', '#ff6a55', '#ffffff', '#23b3c6'].map(rgb), jungle = ['#ffd042', '#f27b2c', '#fff3d8', '#4fb35a'].map(rgb), bark = rgb('#8a5a34'), rope = rgb('#f1d9a0');
  kit.barriers(s => within(s, ...BRIDGE) ? 'rope' : within(s, ...TEMPLE) ? 'wall' : abs(curveAt(s)) > 0.0125 ? 'tyre' : 'log', {
    tyre: { size: 0.85, draw: (s, e1, sd, i) => kit.tyres((s + e1) / 2, sd, i) },
    log: { size: 2.13, draw: (s, e1, sd, i) => { const pal = wrap(s + 170) < 400 ? sea : jungle; extrude(s, e1, sd, ring(0.23, 0.18, 0.23), pal[i % 4]); extrude(s, e1, sd, ring(0.23, 0.66, 0.23), pal[(i + 1) % 4]); if (i % 2) extrude(s - 0.13, s + 0.13, sd, [[0.4, -0.5], [0.66, -0.5], [0.66, 1.05], [0.4, 1.05]].reverse(), bark); } },
    wall: { size: 1.7, draw: (s, e1, sd) => { const k = 0.84 + rnd() * 0.24, h = 0.86 + rnd() * 0.16; extrude(s + 0.02, e1 - 0.02, sd, [[0, -0.3], [0, h - 0.07], [0.07, h], [0.6, h], [0.62, -0.3]], rgb('#c9b98f').map(v => v * k)); if (rnd() < 0.5) extrude(s + 0.1, e1 - 0.3, sd, [[0.09, h - 0.04], [0.12, h + 0.06], [0.5, h + 0.06], [0.58, h - 0.04]], rgb('#6fa23c')); } },
    rope: { size: 2.98, draw: (s, e1, sd, i) => { extrude(s - 0.12, s + 0.12, sd, [[0, -0.3], [0, 0.95], [0.24, 0.95], [0.24, -0.3]], bark); extrude(s - 0.15, s + 0.15, sd, [[-0.0, 0.95], [0.03, 1.12], [0.21, 1.12], [0.26, 0.95]], tyre[i % 2]); extrude(s, e1, sd, ring(0.12, 0.84, 0.075, 6), rope, { steps: 5, sag: 0.12, caps: false }); extrude(s, e1, sd, ring(0.12, 0.5, 0.06, 6), rope, { steps: 5, sag: 0.09, caps: false }); extrude(s, e1, sd, [[0.03, 0], [0.03, 0.24], [0.15, 0.24], [0.15, 0]], sea[i % 2 ? 3 : 0], { caps: false }); } },
  }, [...BRIDGE, ...TEMPLE]); await tick(0.68);
  kit.signs({ skip: [[BRIDGE[0] - 6, BRIDGE[1] + 6], [TEMPLE[0] - 4, TEMPLE[1] + 4]] });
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
  { const n = 64, bag = part((BRIDGE[0] + BRIDGE[1]) / 2); const D = 4, wall = (i, j) => { const a = mix(-0.62, 0.62, i / n), k = min(prof.length - 2, floor(j / D)), f = j / D - k, p = cliff(a, k).lerp(cliff(a, k + 1), f), e = smooth(0.05, 0.13, abs(a)) * smooth(0.62, 0.55, abs(a)) * smooth(20.5, 18, p.y); // ledges and cracks, not behind the water
      const o = ((noise(p.y * 0.5, a * 5 + 3) - 0.5) * 2.4 + (noise(a * 17 + 5, p.y * 0.22) - 0.5) * 3) * e; return p.add(V(cos(fallDir + a) * o, 0, sin(fallDir + a) * o)); };
    for (let i = 0; i < n; i++) for (let j = 0; j < (prof.length - 1) * D; j++) { const k = floor(j / D), tone = p => { const l = noise(p.y * 1.1 + noise(p.x / 5, p.z / 5) * 2.4, 3), m = noise(p.x / 4 + 9, p.y / 5 + p.z / 4); return k > 6 ? mix3(rgb('#5f9a35'), rgb('#8cc44c'), m) : mix3(mix3(rgb('#8a6b4e'), rgb('#d6b98a'), l), rgb('#6d8f3e'), smooth(0.62, 0.8, m) * 0.6 + smooth(14, 19, p.y) * 0.3); }, q = [wall(i, j), wall(i + 1, j), wall(i + 1, j + 1), wall(i, j + 1)], J = (prof.length - 1) * D, nn = (x, y) => V().crossVectors(V().subVectors(wall(x + 1, y), wall(x - 1, y)), V().subVectors(wall(x, min(J, y + 1)), wall(x, max(0, y - 1)))).normalize(); bag.quad(...[[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map((c, h) => bag.vert(q[h], nn(...c), tone(q[h])))); } }
  kit.solid(); await tick(0.78);

  // waterfall
  { const g = new Bag(), dir = V(cos(fallDir), 0, sin(fallDir)), side = V(-dir.z, 0, dir.x), path = [[45, 20.5], [40, 20.95], [35, 20.85], [31.6, 20.6], [30.2, 19.3], [29.3, 16], [28.6, 11], [28.1, 5], [27.8, -0.4]]; let v = 0; path.forEach(([l, y], k) => { if (k) v += hypot(l - path[k - 1][0], y - path[k - 1][1]); for (let i = 0; i <= 8; i++) { const x = (i / 8 - 0.5) * (6 + k * 0.35), p = V(LAGOON.x, y, LAGOON.z).addScaledVector(dir, l - 0.5 * cos((i / 8 - 0.5) * PI)).addScaledVector(side, x); g.vert(p, V(-dir.x * (k > 3 ? 1 : 0), k > 3 ? 0.35 : 1, -dir.z * (k > 3 ? 1 : 0)).normalize(), [1, 1, 1], i / 8, v); } }); for (let k = 0; k + 1 < path.length; k++) for (let i = 0; i < 8; i++) { const a = k * 9 + i; g.quad(a + 1, a, a + 9, a + 10); }
    mesh(g.geo(), material({ side: THREE.DoubleSide, roughness: 0.4 }, { uN, uT }, { head: 'varying vec2 vQ;//frag\nvarying vec2 vQ;uniform sampler2D uN;uniform float uT;', vert: 'vQ=uv;', color: 'float a=texture2D(uN,vec2(vQ.x*.9,vQ.y*.022-uT*.26)).r,b=texture2D(uN,vec2(vQ.x*2.1+.4,vQ.y*.05-uT*.5)).r,e=abs(vQ.x-.5)*2.;if(e>.86+a*.22-.05)discard;diffuseColor.rgb=mix(vec3(.3,.78,.86),vec3(.97),clamp(smoothstep(.42,.7,a*.6+b*.45)+smoothstep(.62,.95,e)*.8+smoothstep(17.,37.,vQ.y)*.35,0.,1.));', glow: 'totalEmissiveRadiance+=diffuseColor.rgb*.06;' }), { receive: false, name: 'waterfall' }); }
  const PUFF = new THREE.IcosahedronGeometry(1, 2), puffMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.22 });
  const spray = new THREE.InstancedMesh(PUFF, puffMat, 14); spray.frustumCulled = false; spray.name = 'spray'; group.add(spray); const foot = V(LAGOON.x + cos(fallDir) * 27.4, 0, LAGOON.z + sin(fallDir) * 27.4);
  kit.marks(); kit.puddles(); kit.pads(); kit.name(); { const t = track(26); kit.crowd(seats, Math.atan2(-t.tz, t.tx)); } await tick(0.84);

  // ---------- plants ----------
  const leaves = material({ vertexColors: true, roughness: 0.74, side: THREE.DoubleSide }, uTN, { head: 'uniform float uT;varying float vUp;//frag\nuniform sampler2D uN;uniform float uT;varying float vUp;', vert: `vec2 ip=instanceMatrix[3].xz;vUp=position.y;float gust=.55+.45*sin(uT*.6+ip.x*.045+ip.y*.03),reach=length(position.xz-vec2(1.5,0.)*step(6.,position.y)),sw=position.y*position.y*.0022+length(position.xz)*.02;
      transformed.x+=(sin(uT*1.4+ip.x*.3+ip.y*.2+position.y*.3)*.7+.6)*sw*gust;transformed.z+=cos(uT*1.1+ip.x*.2+position.x)*sw*gust*.8;transformed.y+=sin(uT*3.1+ip.x+position.x*1.7+position.z*1.3)*min(reach*reach,9.)*.012*gust;`,
    color: `float tone=texture2D(uN,vW.xz*.016+.6).r,leafy=smoothstep(.0,.12,diffuseColor.g-diffuseColor.r);diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.6,.88,.86),vec3(1.28,1.12,.6),smoothstep(.32,.68,tone)),leafy*.8);${CLOUD}`,
    glow: 'totalEmissiveRadiance+=diffuseColor.rgb*vec3(.9,1.,.35)*leafy*.1*smoothstep(1.,7.,vUp);' });
  const { beside, plant, done } = kit.scatter(plants(), { mat: leaves, ground, keep: (x, z, n, r) => !(within(n.s, TEMPLE[0] - 6, TEMPLE[1] + 6) && n.dist < EDGE + 6.6 + r || within(n.s, 4, 48) && n.x < 0 && n.dist < EDGE + 11 + r || within(n.s, LENGTH - 5, 5) && n.dist < EDGE + 3 + r || hypot(x - LAGOON.x, z - LAGOON.z) < 48 + r || within(n.s, BRIDGE[0] - 4, BRIDGE[1] + 4) && n.dist < 18 + r) });
  const B0 = LENGTH * 0.87, B1 = LENGTH * 1.17, J0 = LENGTH * 0.17, J1 = B0; // beach, jungle
  beside(460, 'palm', 14.5, 48, 1.3, B0, B1, 0.8, 1.25); beside(1900, 'tree', 14, 62, 1.25, J0, J1, 0.75, 1.3); beside(150, 'palm', 14, 40, 1, J0, J1, 0.85, 1.15); await tick(0.88);
  beside(180, 'rock', 13, 40, 1.4, 0, LENGTH, 0.5, 1.5); beside(900, 'bush', 13, 34, 1.7, J0, J1, 0.6, 1.3); beside(120, 'bush', 13, 30, 1.6, B0, B1, 0.5, 0.95); beside(900, 'fern', 12.5, 26, 1.6, J0, J1, 0.7, 1.3); beside(900, 'flower', 12.5, 24, 1.5, 0, LENGTH, 0.8, 1.4);
  for (let i = 0; i < 1300; i++) { const x = mix(-300, 240, rnd()), z = mix(-330, 200, rnd()); if (nearest(x, z).dist > 45) plant(land(x, z) < 4 ? 'palm' : 'tree', x, z, mix(0.9, 1.5, rnd())); } await tick(0.93);
  const cull = done(); await tick(0.96);

  // ---------- clouds, smoke, sky ----------
  const clouds = (() => { const g = new Bag(), B = new THREE.SphereGeometry(1, 14, 9); for (const [az, el, w] of [[-1.65, 0.1, 120], [0.2, 0.09, 150], [2.25, 0.1, 170], [3.05, 0.42, 110], [4.5, 0.12, 180], [5.1, 0.4, 100], [-1.35, 0.2, 170], [-0.75, 0.31, 120], [-0.1, 0.24, 190], [0.55, 0.17, 130], [1.15, 0.3, 160], [1.9, 0.2, 200], [2.6, 0.28, 140], [3.4, 0.18, 190], [4.05, 0.3, 130]]) { const D = 1500, c = V(cos(az) * D, el * D, sin(az) * D), t = V(-sin(az), 0, cos(az)); for (let i = 0; i < 11; i++) { const f = (i + 0.5) / 11 * 2 - 1, r = w * (0.15 + 0.25 * (1 - f * f)) * mix(0.8, 1.2, rnd()), p = c.clone().addScaledVector(t, f * w).add(V(0, r * 0.45 + (rnd() - 0.4) * w * 0.12, 0)); g.add(B, TRS(p.x, p.y, p.z, r, r * 0.78, r), q => { const sd = V(...SUN).normalize(), k = smooth(-0.75, 0.85, q.y * 0.62 + (q.x * sd.x + q.z * sd.z) * 0.75), l = smooth(-1, 0.2, q.y); return [mix(0.62, 1.5, k) * mix(0.82, 1, l), mix(0.76, 1.44, k) * mix(0.88, 1, l), mix(0.98, 1.36, k)]; }); } }
    const m = mesh(g.geo(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), { receive: false, name: 'clouds' }); m.matrixAutoUpdate = true; m.frustumCulled = false; return m; })();
  const smoke = new THREE.InstancedMesh(PUFF, new THREE.MeshStandardMaterial({ color: 0xf3ece6, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.12 }), 12); smoke.frustumCulled = false; smoke.name = 'smoke'; group.add(smoke);
  const top = land(VOLCANO.x, VOLCANO.z);
  const { background, environment } = kit.sky(renderer, (g, w, h, env) => { const l = g.createLinearGradient(0, 0, 0, h); for (const [p, c] of [[0, '#1d6fd6'], [0.2, '#3292e8'], [0.34, '#5fb6f2'], [0.43, '#97d3f4'], [0.475, '#c3e6f0'], [0.497, '#bfe0ee'], [0.503, env ? '#8fae7a' : '#bfe0ee'], [1, env ? '#6f7a45' : '#bfe0ee']]) l.addColorStop(p, c); g.fillStyle = l; g.fillRect(0, 0, w, h);
    if (!env) { // thin high streaks
      for (let i = 0; i < 26; i++) { const x = rnd() * w, y = mix(0.24, 0.41, rnd()) * h, a = mix(120, 330, rnd()), b = a * mix(0.03, 0.07, rnd()); for (let k = 0; k < 7; k++) { const px = x + (rnd() - 0.5) * a, py = y + (rnd() - 0.5) * b * 3 + (px - x) * -0.05, r = a * mix(0.2, 0.45, rnd()); for (const d of [0, px < a ? w : -w]) { g.save(); g.translate(px + d, py); g.scale(1, b / a); const q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, 'rgba(255,255,255,.16)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore(); } } } }
    const s = V(...SUN).normalize(), u = (Math.atan2(s.z, s.x) / (2 * PI) + 0.5) * w, v = (0.5 - Math.asin(s.y) / PI) * h, r = h * 0.24, q = g.createRadialGradient(u, v, 0, u, v, r); q.addColorStop(0, 'rgba(255,253,235,1)'); q.addColorStop(0.09, 'rgba(255,250,225,.95)'); q.addColorStop(0.16, 'rgba(255,246,215,.4)'); q.addColorStop(1, 'rgba(255,246,215,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); });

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
