// The maps everything shares. Metres, Y up, sea level y = 0. Each track is a closed loop; s = metres along it from the start line, x = metres to the RIGHT of its middle.
// useMap(id) loads one: every `export let` below then holds that map's values (importers see the change). Nothing outside this file may keep a copy of them from before.
export const HALF = 7.5;                          // half width of the road
export const EDGE = 10.5;                         // karts are stopped here by the barrier line; HALF..EDGE is rough verge

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }, lattice = (i, j) => hash(i * 57.3 + j * 131.9);
export function noise(x, y) { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (lattice(i, j) * (1 - u) + lattice(i + 1, j) * u) * (1 - v) + (lattice(i, j + 1) * (1 - u) + lattice(i + 1, j + 1) * u) * v; }


/* ---------- the tyres' view of the ground: grip, how much it slows the kart, and which sound and dust it makes ---------- */
export const SURFACES = {
  dirt: { grip: 1, drag: 0 }, stone: { grip: 1.03, drag: 0 }, wood: { grip: 0.93, drag: 0 }, snow: { grip: 0.86, drag: 0.01 }, ice: { grip: 0.5, drag: 0 }, tarmac: { grip: 1.04, drag: 0 }, metal: { grip: 0.94, drag: 0 },
  sand: { grip: 0.84, drag: 0.02 }, glass: { grip: 0.97, drag: 0 },
  water: { grip: 0.66, drag: 0.1 },                                                     // a puddle
  grass: { grip: 0.72, drag: 0.3, rough: 1 }, powder: { grip: 0.66, drag: 0.36, rough: 1 }, scrub: { grip: 0.74, drag: 0.28, rough: 1 }, dust: { grip: 0.72, drag: 0.28, rough: 1 }, kerb: { grip: 0.9, drag: 0.12, rough: 1 },   // the verges, HALF..EDGE
};

/* ---------- the maps. Points: x, z, height. Places on the lap are fractions of its length ---------- */
const six = l => l.flatMap(([k, x, dx]) => Array.from({ length: 6 }, (_, i) => [k, x + dx * i, i * 4.5]));
export const MAPS = {
  island: {
    name: 'Coconut Island', look: { sun: [0.45, 0.72, 0.52], sunColor: 0xfff0d2, sunPower: 4.2, sky: 0xa8d4ff, ground: 0x7a7a48, fill: 1.5, fog: { color: 0xbfe0ee, near: 140, far: 900 }, exposure: 0.95 },
    // the start straight runs along the southern beach towards +x
    points: [[-60, 168, 4], [20, 170, 4], [95, 152, 5], [148, 104, 8], [160, 40, 12], [122, -8, 15], [112, -62, 18], [128, -118, 21], [92, -162, 23], [28, -166, 24], [-26, -138, 22], [-44, -84, 19], [-22, -32, 17], [-34, 22, 15], [-88, 38, 13], [-142, 8, 13], [-196, 14, 11], [-222, 66, 8], [-196, 126, 5], [-136, 158, 4]],
    base: 'dirt', verge: 'grass', zones: [[0.43, 0.50, 'stone'], [0.655, 0.725, 'wood']], flat: [[0.655, 0.725, 25]], ramps: [[0.565, 9, 1.7]], humps: [0.835, 40, 0.42, 4],
    puddles: [[0.232, -2.6, 2.0, 4.2], [0.352, -1.6, 2.4, 5], [0.408, 3.2, 1.9, 4]],
    pads: [[0.055, -3], [0.055, 3], [0.20, 0], [0.335, 3.5], [0.545, 0], [0.63, -3], [0.765, 0], [0.885, 3]], crates: [0.115, 0.295, 0.49, 0.735, 0.90],
    fruit: six([[0.025, 0, 0], [0.085, -3, 0.5], [0.16, 3, -0.6], [0.25, -4, 0.7], [0.375, 2, -0.5], [0.445, 0, 0], [0.52, -3, 0.5], [0.605, 3, -0.6], [0.69, 0, 0], [0.80, -3, 0.6], [0.845, 3, -0.5], [0.955, 0, 0]]),
    loose: [[0.14, 'barrel', [[0, 6], [1.1, 6.9], [0, 7.8]]], [0.275, 'barrel', [[0, -6], [1.1, -6.9], [0, -7.8]]], [0.40, 'coconut', [[0, -1], [3, 1.6], [6, -2.6], [9, 2.8]]], [0.785, 'barrel', [[0, 0.6], [1.2, -0.4], [1.2, 1.6]]], [0.915, 'coconut', [[0, -5.5], [2, 5.5]]]],
  },
  frost: { // a snowy mountain in low golden sun: village street, climb, ice cave near the top, slalom down, a frozen lake
    name: 'Snowy Peak', look: { sun: [-0.62, 0.36, 0.5], sunColor: 0xffd3a0, sunPower: 4.8, sky: 0x9fc4ff, ground: 0x9fb4d8, fill: 1.2, fog: { color: 0xc9d8ee, near: 120, far: 1000 }, exposure: 0.9 },
    points: [[154, 74, 9], [150, 6, 11], [132, -50, 15], [88, -84, 20], [34, -80, 24], [-8, -44, 28], [-24, 6, 32], [-66, 32, 35], [-112, 12, 38], [-126, -44, 41], [-116, -100, 43], [-156, -142, 44], [-212, -138, 43], [-248, -90, 40], [-242, -24, 34], [-232, 44, 27], [-196, 104, 19], [-132, 130, 11.5], [-66, 122, 8], [0, 128, 8], [50, 160, 8], [106, 170, 8], [148, 134, 8.4]],
    base: 'snow', verge: 'powder', zones: [[0.955, 0.045, 'stone'], [0.448, 0.555, 'ice'], [0.80, 0.905, 'ice']], flat: [[0.80, 0.905, 25]], ramps: [[0.578, 9, 1.6], [0.70, 10, 1.9]], humps: [0.762, 40, 0.4, 4], puddles: [],
    pads: [[0.05, 0], [0.13, -3], [0.13, 3], [0.235, 0], [0.355, 0], [0.43, 3], [0.565, 0], [0.685, 0], [0.80, 0], [0.93, 3]], crates: [0.09, 0.29, 0.50, 0.665, 0.915],
    fruit: six([[0.02, 0, 0], [0.11, 3, -0.6], [0.185, -3, 0.6], [0.26, 3, -0.5], [0.33, -2, 0.5], [0.405, 0, 0], [0.47, 3, -0.6], [0.53, -3, 0.6], [0.652, 0, 0], [0.735, -3, 0.6], [0.82, 3, -0.6], [0.865, -3, 0.6], [0.96, 0, 0]]),
    loose: [[0.165, 'coconut', [[0, -2], [3, 2.4], [6, -0.5]]], [0.31, 'barrel', [[0, 6], [1.1, 6.9], [0, 7.8]]], [0.54, 'barrel', [[0, -6], [1.1, -6.9], [0, -7.8]]], [0.635, 'coconut', [[0, -1], [3, 1.6], [6, -2.6], [9, 2.8]]], [0.945, 'barrel', [[0, 6.6], [1.2, 6]]]],
  },
  neon: { // a harbour city on a rainy night: boulevard by the water, up onto a high road between towers, a light tunnel, back down to the docks
    name: 'Neon Harbour', look: { sun: [0.35, 0.8, -0.42], sunColor: 0x9db6ff, sunPower: 1.15, sky: 0x5a62c8, ground: 0x3a2a55, fill: 1.25, fog: { color: 0x171a3c, near: 60, far: 620 }, exposure: 1.1, wet: 0.14 },
    points: [[-50, 152, 4], [22, 152, 4], [92, 148, 4], [144, 118, 4], [158, 62, 5], [138, 10, 7.5], [98, -26, 10.5], [88, -82, 14], [50, -126, 15.5], [-10, -138, 15.5], [-66, -118, 14.5], [-92, -68, 11.5], [-82, -12, 8], [-108, 40, 5], [-160, 58, 4], [-214, 42, 4], [-252, 84, 4], [-230, 138, 4], [-172, 160, 4], [-112, 154, 4]],
    base: 'tarmac', verge: 'kerb', zones: [[0.27, 0.50, 'metal']], flat: [[0.50, 0.62, 25]], decks: [[0.285, 0.49]], tunnel: [0.555, 0.645], ramps: [[0.248, 9, 1.6], [0.918, 10, 1.8]], humps: null,
    puddles: [[0.035, 3.4, 1.9, 5], [0.085, -2.2, 2.3, 4.6], [0.165, 2.6, 2.2, 5.4], [0.21, -3.4, 1.8, 4], [0.52, 2.8, 1.9, 4.6], [0.685, -2.4, 2.4, 5], [0.80, 2.4, 2.4, 5.4], [0.855, -3.2, 2, 4.4], [0.957, 1.2, 2.2, 5]],
    pads: [[0.06, -3], [0.06, 3], [0.19, 0], [0.235, 0], [0.33, 3], [0.41, -3], [0.505, 0], [0.60, 0], [0.72, 0], [0.903, 0]], crates: [0.115, 0.30, 0.47, 0.665, 0.875],
    fruit: six([[0.02, 0, 0], [0.09, 3, -0.4], [0.14, -3, 0.6], [0.215, 3, -0.6], [0.28, 0, 0], [0.355, 3, -0.6], [0.435, -3, 0.6], [0.535, -2, 0.4], [0.58, 0, 0], [0.70, 3, -0.6], [0.775, -3, 0.5], [0.83, 0, 0], [0.96, 0, 0]]),
    loose: [[0.175, 'barrel', [[0, 6], [1.1, 6.9], [0, 7.8]]], [0.375, 'coconut', [[0, -2], [3, 2.4], [6, -0.5]]], [0.515, 'barrel', [[0, -6], [1.1, -6.9], [0, -7.8]]], [0.695, 'barrel', [[0, 0.6], [1.2, -0.4], [1.2, 1.6]]], [0.815, 'coconut', [[0, -1], [3, 1.6], [6, -2.6], [9, 2.8]]]],
  },
  canyon: { // red rock canyons in warm evening light where friendly dinosaurs live: river valley, climb to a table mountain, a glide off its edge, hot springs with geysers
    name: 'Dino Canyon', look: { sun: [-0.5, 0.52, 0.42], sunColor: 0xffd9a0, sunPower: 4.6, sky: 0x9fd0ff, ground: 0xb06a3c, fill: 1.35, fog: { color: 0xf0cfa4, near: 150, far: 1000 }, exposure: 0.92 },
    points: [[-60, 160, 4], [20, 162, 4], [92, 150, 5], [142, 110, 8], [150, 52, 12], [112, 8, 16], [60, -18, 19], [48, -68, 22], [84, -114, 25], [68, -166, 27.5], [10, -186, 29], [-46, -164, 29.5], [-78, -116, 28], [-72, -58, 19], [-90, -6, 11], [-144, 14, 8], [-196, -12, 7], [-246, 16, 7], [-252, 74, 6], [-206, 108, 5], [-150, 120, 4], [-108, 148, 4]],
    base: 'dirt', verge: 'scrub', zones: [[0.955, 0.045, 'stone'], [0.225, 0.315, 'stone'], [0.70, 0.86, 'sand']], flat: [], ramps: [[0.185, 9, 1.6], [0.586, 11, 2.3, 1]], humps: [0.40, 40, 0.42, 4],
    puddles: [[0.075, 2.8, 2.1, 5], [0.118, -2.6, 2.3, 4.8], [0.895, 2.6, 2.2, 5]], geysers: [[0.735, -3], [0.765, 3], [0.80, 0]], sky: [[0.605, -1.5, 4.6], [0.614, 0.5, 4.8], [0.623, 2.5, 4.4], [0.632, 1, 3.6]],
    pads: [[0.055, 0], [0.165, 0], [0.30, -3], [0.30, 3], [0.46, 0], [0.568, 0], [0.70, 0], [0.845, 3], [0.93, -3]], crates: [0.10, 0.27, 0.49, 0.685, 0.875],
    fruit: six([[0.02, 0, 0], [0.085, -3, 0.5], [0.14, 3, -0.6], [0.24, -3, 0.6], [0.335, 3, -0.6], [0.375, 0, 0], [0.445, -3, 0.6], [0.52, 0, 0], [0.67, 3, -0.6], [0.75, 0, 0], [0.82, -3, 0.6], [0.905, -3, 0.5], [0.96, 0, 0]]),
    loose: [[0.13, 'coconut', [[0, -2], [3, 2.4], [6, -0.5]]], [0.285, 'barrel', [[0, 6], [1.1, 6.9], [0, 7.8]]], [0.43, 'coconut', [[0, -1], [3, 1.6], [6, -2.6], [9, 2.8]]], [0.695, 'barrel', [[0, -6], [1.1, -6.9], [0, -7.8]]], [0.915, 'barrel', [[0, 0.6], [1.2, -0.4], [1.2, 1.6]]]],
  },
  moon: { // a toy-like base on the moon, the Earth in a starry sky: glowing road over craters. On the road the karts hold on as usual, in the air everything falls slowly
    name: 'Moon Base', look: { sun: [0.55, 0.5, 0.45], sunColor: 0xfff4e4, sunPower: 4.4, sky: 0x7f8cff, ground: 0x6a5f9c, fill: 1.0, fog: { color: 0x1a1740, near: 160, far: 1100 }, exposure: 1.0 }, air: 6.5,
    points: [[-60, 150, 8], [20, 150, 8], [96, 140, 9], [150, 96, 12], [162, 32, 16], [130, -26, 20], [148, -84, 24], [120, -140, 28], [58, -158, 31], [6, -124, 32], [-6, -64, 28], [-52, -26, 21], [-110, -36, 16], [-150, -84, 14], [-208, -98, 13], [-252, -52, 12], [-240, 10, 11], [-192, 50, 10], [-184, 104, 9], [-128, 142, 8]],
    base: 'glass', verge: 'dust', zones: [[0.29, 0.42, 'metal'], [0.70, 0.80, 'sand']], flat: [[0.29, 0.42, 25]], decks: [[0.29, 0.42]], ramps: [[0.17, 9, 1.4], [0.53, 11, 2.2, 1], [0.835, 9, 1.4]], humps: [0.725, 40, 0.36, 4],
    puddles: [], geysers: [[0.655, 3], [0.68, -3], [0.90, 0]], sky: [[0.549, 1.5, 4.6], [0.557, -0.5, 4.9], [0.565, -2.5, 4.6], [0.573, -1, 3.8]],
    pads: [[0.05, -3], [0.05, 3], [0.15, 0], [0.31, 0], [0.40, 0], [0.512, 0], [0.64, 0], [0.78, 3], [0.815, 0], [0.945, 0]], crates: [0.10, 0.255, 0.445, 0.615, 0.875],
    fruit: six([[0.02, 0, 0], [0.075, 3, -0.6], [0.13, -3, 0.6], [0.225, 3, -0.6], [0.275, 0, 0], [0.34, -3, 0.6], [0.38, 3, -0.6], [0.47, 0, 0], [0.59, -3, 0.6], [0.66, 0, 0], [0.75, 3, -0.6], [0.92, -3, 0.6], [0.965, 0, 0]]),
    loose: [[0.115, 'coconut', [[0, -2], [3, 2.4], [6, -0.5]]], [0.24, 'barrel', [[0, 6], [1.1, 6.9], [0, 7.8]]], [0.46, 'barrel', [[0, -6], [1.1, -6.9], [0, -7.8]]], [0.63, 'coconut', [[0, -1], [3, 1.6], [6, -2.6], [9, 2.8]]], [0.795, 'barrel', [[0, 0.6], [1.2, -0.4], [1.2, 1.6]]]],
  },
};

export let ID, MAP, LOOK, SUN, SUN_COLOR, SUN_POWER, SKY_COLOR, GROUND_COLOR, FOG;
export let LENGTH = 0;                            // metres in one lap (measured flat)
export let ZONES, RAMPS, HUMPS, PUDDLES, PADS, CRATES, FRUIT, LOOSE, DECKS, TUNNEL, GEYSERS, AIR; // zones: {a, b, kind}; ramps: {s, length, height, glide}, full road width, karts jump off the end, and glide on when glide is set; geysers: {s, x, at} blow for BLOW of every EVERY seconds, 1.8 m wide; AIR: gravity while off the ground; puddles: {s, x, r, l} r = half width, l = half length; pads: turbo arrows, 3 m wide, 5 m long; crates; fruit; loose things; decks: {a, b} the road stands on pillars here; tunnel: {a, b}
export let RAMP, BRIDGE, TEMPLE, LAGOON, FALLS, VOLCANO; // only on the island
export const EVERY = 6, BLOW = 1.5, blowing = (g, t) => { if (t <= 0) return 0; const u = (t + g.at) % EVERY; return u < BLOW ? 1 : u > EVERY - 1 ? (u - EVERY + 1) * 0.3 : 0; }; // 1 = the geyser throws karts up, 0..0.3 = it bubbles and is about to
const N = 1200; let STEP = 1, T = [];
const f = v => v * LENGTH, between = (s, a, b, soft) => { const d = wrap(s - a), l = wrap(b - a); return d < l ? smooth(0, soft, d) * smooth(0, soft, l - d) : 0; };
export const within = (s, a, b) => wrap(s - a) < wrap(b - a);

export function useMap(id) {
  if (!MAPS[id]) id = 'island'; if (id === ID) return MAP; ID = id; const m = MAP = MAPS[id]; LOOK = m.look; SUN = LOOK.sun; SUN_COLOR = LOOK.sunColor; SUN_POWER = LOOK.sunPower; SKY_COLOR = LOOK.sky; GROUND_COLOR = LOOK.ground; FOG = LOOK.fog;
  const POINTS = m.points, RAW = []; { const n = POINTS.length, S = 60; for (let i = 0; i < n; i++) { const p = [-1, 0, 1, 2].map(k => POINTS[(i + k + n) % n]); for (let j = 0; j < S; j++) { const t = j / S, t2 = t * t, t3 = t2 * t; RAW.push([0, 1, 2].map(c => 0.5 * (2 * p[1][c] + (p[2][c] - p[0][c]) * t + (2 * p[0][c] - 5 * p[1][c] + 4 * p[2][c] - p[3][c]) * t2 + (3 * p[1][c] - p[0][c] - 3 * p[2][c] + p[3][c]) * t3))); } } }
  let total = 0; const run = RAW.map((p, i) => { const q = RAW[(i + 1) % RAW.length], at = total; total += Math.hypot(q[0] - p[0], q[1] - p[1]); return at; });
  LENGTH = total; STEP = LENGTH / N; T = []; { let k = 0; for (let i = 0; i < N; i++) { const s = i * STEP; while (k + 1 < run.length && run[k + 1] <= s) k++; const a = RAW[k], b = RAW[(k + 1) % RAW.length], e = (k + 1 < run.length ? run[k + 1] : LENGTH) - run[k], t = (s - run[k]) / e; T.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, y: a[2] + (b[2] - a[2]) * t }); } }
  T.forEach((p, i) => { const a = T[(i + N - 2) % N], b = T[(i + 2) % N], l = Math.hypot(b.x - a.x, b.z - a.z); p.tx = (b.x - a.x) / l; p.tz = (b.z - a.z) / l; p.slope = (b.y - a.y) / l; });
  { const raw = T.map((p, i) => { const a = T[(i + N - 3) % N], b = T[(i + 3) % N]; let d = Math.atan2(b.tz, b.tx) - Math.atan2(a.tz, a.tx); d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; return d / (6 * STEP); }); T.forEach((p, i) => { let c = 0; for (let k = -5; k <= 5; k++) c += raw[(i + k + N) % N]; p.curve = c / 11; }); }
  ZONES = m.zones.map(([a, b, kind]) => ({ a: f(a), b: f(b), kind })); RAMPS = m.ramps.map(([k, length, height, glide]) => ({ s: f(k), length, height, glide: !!glide })); GEYSERS = (m.geysers || []).map(([k, x], i) => ({ s: f(k), x, at: i * 2.1 })); AIR = m.air || 15; HUMPS = m.humps ? { s: f(m.humps[0]), length: m.humps[1], height: m.humps[2], count: m.humps[3] } : { s: 0, length: 0, height: 0, count: 0 };
  PUDDLES = m.puddles.map(([k, x, r, l]) => ({ s: f(k), x, r, l })); PADS = m.pads.map(([k, x]) => ({ s: f(k), x })); CRATES = m.crates.flatMap(k => [-4.6, -1.5, 1.5, 4.6].map(x => ({ s: f(k), x }))); FRUIT = [...m.fruit.map(([k, x, on]) => ({ s: f(k) + on, x, up: 0 })), ...(m.sky || []).map(([k, x, up]) => ({ s: f(k), x, up }))]; // up: metres above the road, for the ones to catch while gliding
  LOOSE = m.loose.flatMap(([k, kind, at]) => at.map(([s, x]) => ({ kind, s: wrap(f(k) + s), x })));
  DECKS = (m.decks || []).map(([a, b]) => ({ a: f(a), b: f(b) })); TUNNEL = m.tunnel ? { a: f(m.tunnel[0]), b: f(m.tunnel[1]) } : null;
  const flat = m.flat.map(([a, b, soft]) => [f(a) - soft, f(b) + soft, soft]);
  T.forEach((p, i) => { let c = 0; for (let k = -14; k <= 14; k++) c += T[(i + k + N) % N].curve; const s = i * STEP; p.bank = clamp(c / 29 * 6.5, -0.17, 0.17); for (const [a, b, soft] of flat) p.bank *= 1 - between(s, a, b, soft); for (const r of RAMPS) p.bank *= 1 - between(s, r.s - 25, r.s + r.length + 45, 25); });
  RAMP = RAMPS[0]; BRIDGE = TEMPLE = LAGOON = FALLS = VOLCANO = null;
  if (id === 'island') {
    BRIDGE = [f(0.655), f(0.725)];                // wooden rope bridge, the lagoon far below
    TEMPLE = [f(0.43), f(0.50)];                  // road runs through old temple ruins: stone gate at the start, broken columns and walls along it, gate at the end
    const o = track((BRIDGE[0] + BRIDGE[1]) / 2); LAGOON = { x: o.x, z: o.z, r: 40 }; // a deep bowl of sea-level water under the bridge
    FALLS = { x: LAGOON.x + 6, z: LAGOON.z - 44 }; // a waterfall drops into the lagoon from the cliff here, seen from the bridge
    VOLCANO = { x: 10, z: -400, r: 190, h: 150 }; // smoking backdrop north of the track
  }
  return m;
}

export const wrap = s => ((s % LENGTH) + LENGTH) % LENGTH;
// Middle of the road at s: x, y, z; direction (tx, tz) flat unit, right hand side is (-tz, tx); slope = rise per metre; curve > 0 bends right, 1/radius.
export function track(s) { const u = wrap(s) / STEP, i = Math.floor(u) % N, t = u - Math.floor(u), a = T[i], b = T[(i + 1) % N], o = {}; for (const k in a) o[k] = a[k] + (b[k] - a[k]) * t; const l = Math.hypot(o.tx, o.tz); o.tx /= l; o.tz /= l; return o; }
export function place(s, x = 0, up = 0) { const p = track(s); return { x: p.x - p.tz * x, y: roadTop(s, x) + up, z: p.z + p.tx * x }; } // up = metres above the road surface
// Nearest point of the road to a place on the map: s, x (signed, right is positive), dist (absolute), y of the road there.
export function nearest(px, pz) { let best = 1e12, k = 0; for (let i = 0; i < N; i += 4) { const d = (T[i].x - px) ** 2 + (T[i].z - pz) ** 2; if (d < best) { best = d; k = i; } } for (let i = k - 4; i <= k + 4; i++) { const p = T[(i + N) % N], d = (p.x - px) ** 2 + (p.z - pz) ** 2; if (d < best) { best = d; k = (i + N) % N; } } const p = T[k], along = (px - p.x) * p.tx + (pz - p.z) * p.tz, x = (px - p.x) * -p.tz + (pz - p.z) * p.tx; return { s: wrap(k * STEP + along), x, dist: Math.hypot(px - p.x, pz - p.z), y: p.y + p.slope * along }; }

export const ramp = s => { for (const r of RAMPS) { const d = wrap(s - r.s); if (d < r.length) return r.height * (d / r.length) ** 1.3; } return 0; }; // extra height of the road surface
// THE ROAD SURFACE, used by the physics and by the mesh: height at s, x metres right of the middle (good for |x| up to about 13). Corners are banked: the outside is higher.
export function roadTop(s, x = 0) { const p = track(s), h = wrap(s - HUMPS.s); return p.y - p.bank * x + ramp(s) + (h < HUMPS.length ? HUMPS.height * 0.5 * (1 - Math.cos(h / HUMPS.length * HUMPS.count * 2 * Math.PI)) : 0); }
// what is under a tyre at s, x: one of SURFACES by name
export function surface(s, x) {
  if (Math.abs(x) > HALF) return MAP.verge; for (const p of PUDDLES) { const d = wrap(s - p.s + 50) - 50; if (Math.abs(d) < p.l && ((x - p.x) / p.r) ** 2 + (d / p.l) ** 2 < 1) return 'water'; }
  return zone(s);
}
export function zone(s) { for (const z of ZONES) if (within(s, z.a, z.b)) return z.kind; return MAP.base; }

/* ---------- the land ---------- */
function islandLand(x, z) {
  const cx = x + 30, r = Math.hypot(cx * 0.92, z > 0 ? z * 1.22 : z * 0.78) + (noise(x / 45, z / 45) - 0.5) * 44, shore = 1 - smooth(208, 262, r);
  let y = -9 + shore * (11 + 15 * smooth(170, 40, z) * smooth(250, 120, r) + (noise(x / 38 + 9, z / 38) * 13 + noise(x / 13, z / 13) * 2.6) * smooth(235, 150, r) * smooth(160, 90, z));
  const v = Math.hypot(x - VOLCANO.x, z - VOLCANO.z) / VOLCANO.r * (1 + (noise(x / 60 + 5, z / 60) - 0.5) * 0.6), cone = VOLCANO.h * Math.max(0, 1 - v) ** 1.35 + 14 * smooth(1.25, 0.85, v) - 9; y = Math.max(y, cone * (0.93 + 0.14 * noise(x / 24, z / 24)) - VOLCANO.h * 0.22 * smooth(0.16, 0.02, v));
  return y;
}
function islandGround(x, z) {
  const n = nearest(x, z), g = islandLand(x, z), onBridge = smooth(BRIDGE[0] - 4, BRIDGE[0] + 6, n.s) * smooth(BRIDGE[1] + 4, BRIDGE[1] - 6, n.s);
  const e = roadTop(n.s, clamp(n.x, -EDGE - 2, EDGE + 2)) - 0.12; let y = e + (g - e) * smooth(EDGE + 2, EDGE + 26, n.dist); y -= 0.1 * smooth(HALF + 1, HALF - 1, n.dist) + ramp(n.s) * smooth(EDGE + 1, EDGE, n.dist); // sinks a little under the road mesh
  const l = Math.hypot(x - LAGOON.x, z - LAGOON.z), bowl = -6 + 26 * smooth(LAGOON.r * 0.55, LAGOON.r * 1.05, l); const k = Math.max(onBridge, smooth(EDGE + 1, EDGE + 12, n.dist)); return y + (Math.min(y, bowl) - y) * k;
}

function frostLand(x, z) { // a wide mountainside that falls from the north west to the lake in the south, with peaks around it
  const up = smooth(150, -170, z) * 0.55 + smooth(150, -230, x) * 0.45, hills = noise(x / 52 + 3, z / 52) * 16 + noise(x / 19, z / 19) * 4.5; let y = 5 + up * 42 + (hills - 8) * smooth(180, 60, z);
  const lake = Math.hypot((x + 20) / 1.75, z - 172); y = Math.min(y, 7.4 + 40 * smooth(52, 120, lake)); if (lake < 52) y = 7.4;
  const r = Math.hypot(x + 40, z - 10), far = smooth(270, 520, r) * (z > 150 ? smooth(150, 330, z) * 0.55 + 0.1 : 1); return y + far * (60 + 120 * noise(x / 120 + 7, z / 120) + 60 * noise(x / 47, z / 47 + 5));
}
function canyonLand(x, z) { // a wide valley floor between red table mountains
  const mesa = noise(x / 70 + 11, z / 70), step = smooth(0.42, 0.5, mesa) * 0.5 + smooth(0.62, 0.68, mesa) * 0.5, up = smooth(90, -150, z) * smooth(-200, -60, x), r = Math.hypot(x + 45, z + 10), far = smooth(235, 330, r);
  return 3 + up * 23 + step * (6 + 8 * smooth(120, -60, z)) + noise(x / 17, z / 17) * 1.8 + far * (26 + 70 * smooth(0.35, 0.6, noise(x / 95 + 3, z / 95)) + 30 * smooth(0.55, 0.62, noise(x / 60, z / 60 + 8)));
}
function moonLand(x, z) { // soft hills and round craters with raised rims
  let y = 6 + smooth(120, -170, z) * 20 * smooth(-190, 40, x) + (noise(x / 60, z / 60) - 0.4) * 10 + noise(x / 16, z / 16) * 1.4; const r = Math.hypot(x + 45, z), far = smooth(250, 480, r) * (24 + 60 * noise(x / 110 + 4, z / 110));
  for (const [cx, cz, R, d] of CRATERS) { const l = Math.hypot(x - cx, z - cz) / R; if (l < 1.5) y += d * (l < 1 ? l * l * 1.25 - 1 : 0.25 * (1 - smooth(1, 1.5, l))); } return y + far;
}
export const CRATERS = [[60, 60, 46, 11], [-60, 62, 34, 8], [60, -70, 42, 12], [-90, -120, 30, 8], [-150, -10, 26, 6], [210, 90, 40, 12], [220, -80, 52, 15], [-60, -210, 48, 12], [-300, -120, 44, 12], [-280, 100, 40, 10], [40, 230, 50, 12], [-160, 210, 40, 9]]; // x, z, radius, depth
function neonLand(x, z) { return z > 176 + 3 * Math.sin(x / 40) ? -6 : 3.6; } // a level city; the harbour begins behind the boulevard
const LANDS = { frost: frostLand, neon: neonLand, canyon: canyonLand, moon: moonLand };
export const land = (x, z) => (LANDS[ID] || islandLand)(x, z);
export function groundY(x, z) { // the land shaped to meet the road; the road mesh is separate and lies on top of this
  if (ID === 'island') return islandGround(x, z);
  const n = nearest(x, z), g = land(x, z), edge = roadTop(n.s, clamp(n.x, -EDGE - 2, EDGE + 2)) - 0.12 - ramp(n.s); let e = edge;
  if (n.dist > EDGE + 2 && n.dist < EDGE + 60) { let sum = 0, all = 0; for (let i = 0; i < N; i += 4) { const p = T[i], w = 1 / ((p.x - x) ** 2 + (p.z - z) ** 2) ** 3; sum += w * p.y; all += w; } e += (sum / all - e) * smooth(EDGE + 2, EDGE + 11, n.dist); } // between two parts of the road the land slopes from one to the other
  let y = e + (g - e) * smooth(EDGE + 2, EDGE + (ID === 'neon' ? 14 : 34), n.dist); y -= 0.1 * smooth(HALF + 1, HALF - 1, n.dist);
  let deck = 0; for (const d of DECKS) deck = Math.max(deck, between(n.s, d.a, d.b, 3)); return y + (Math.min(y, g) - y) * deck;
}
useMap('island');
