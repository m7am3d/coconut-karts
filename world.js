// The map everything shares. Metres, Y up, sea level y = 0. The track is a closed loop; s = metres along it from the start line, x = metres to the RIGHT of its middle.
export const SUN = [0.45, 0.72, 0.52];           // from the ground TO the sun: a bright morning
export const SUN_COLOR = 0xfff0d2, SUN_POWER = 4.2, SKY_COLOR = 0xa8d4ff, GROUND_COLOR = 0x7a7a48;
export const FOG = { color: 0xbfe0ee, near: 140, far: 900 };
export const HALF = 7.5;                          // half width of the road
export const EDGE = 10.5;                         // karts are stopped here by the barrier line; HALF..EDGE is rough verge

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }, lattice = (i, j) => hash(i * 57.3 + j * 131.9);
export function noise(x, y) { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (lattice(i, j) * (1 - u) + lattice(i + 1, j) * u) * (1 - v) + (lattice(i, j + 1) * (1 - u) + lattice(i + 1, j + 1) * u) * v; }

// x, z, height. The start straight runs along the southern beach towards +x.
const POINTS = [[-60, 168, 4], [20, 170, 4], [95, 152, 5], [148, 104, 8], [160, 40, 12], [122, -8, 15], [112, -62, 18], [128, -118, 21], [92, -162, 23], [28, -166, 24], [-26, -138, 22], [-44, -84, 19], [-22, -32, 17], [-34, 22, 15], [-88, 38, 13], [-142, 8, 13], [-196, 14, 11], [-222, 66, 8], [-196, 126, 5], [-136, 158, 4]];
const RAW = []; { const n = POINTS.length, S = 60; for (let i = 0; i < n; i++) { const p = [-1, 0, 1, 2].map(k => POINTS[(i + k + n) % n]); for (let j = 0; j < S; j++) { const t = j / S, t2 = t * t, t3 = t2 * t; RAW.push([0, 1, 2].map(c => 0.5 * (2 * p[1][c] + (p[2][c] - p[0][c]) * t + (2 * p[0][c] - 5 * p[1][c] + 4 * p[2][c] - p[3][c]) * t2 + (3 * p[1][c] - p[0][c] - 3 * p[2][c] + p[3][c]) * t3))); } } }
let total = 0; const run = RAW.map((p, i) => { const q = RAW[(i + 1) % RAW.length], at = total; total += Math.hypot(q[0] - p[0], q[1] - p[1]); return at; });
export const LENGTH = total;                      // metres in one lap (measured flat)
const N = 1200, STEP = LENGTH / N; const T = []; { let k = 0; for (let i = 0; i < N; i++) { const s = i * STEP; while (k + 1 < run.length && run[k + 1] <= s) k++; const a = RAW[k], b = RAW[(k + 1) % RAW.length], e = (k + 1 < run.length ? run[k + 1] : LENGTH) - run[k], t = (s - run[k]) / e; T.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, y: a[2] + (b[2] - a[2]) * t }); } }
T.forEach((p, i) => { const a = T[(i + N - 2) % N], b = T[(i + 2) % N], l = Math.hypot(b.x - a.x, b.z - a.z); p.tx = (b.x - a.x) / l; p.tz = (b.z - a.z) / l; p.slope = (b.y - a.y) / l; });
{ const raw = T.map((p, i) => { const a = T[(i + N - 3) % N], b = T[(i + 3) % N]; let d = Math.atan2(b.tz, b.tx) - Math.atan2(a.tz, a.tx); d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; return d / (6 * STEP); }); T.forEach((p, i) => { let c = 0; for (let k = -5; k <= 5; k++) c += raw[(i + k + N) % N]; p.curve = c / 11; }); }
export const wrap = s => ((s % LENGTH) + LENGTH) % LENGTH;
// Middle of the road at s: x, y, z; direction (tx, tz) flat unit, right hand side is (-tz, tx); slope = rise per metre; curve > 0 bends right, 1/radius.
export function track(s) { const u = wrap(s) / STEP, i = Math.floor(u) % N, t = u - Math.floor(u), a = T[i], b = T[(i + 1) % N], o = {}; for (const k in a) o[k] = a[k] + (b[k] - a[k]) * t; const l = Math.hypot(o.tx, o.tz); o.tx /= l; o.tz /= l; return o; }
export function place(s, x = 0, up = 0) { const p = track(s); return { x: p.x - p.tz * x, y: roadTop(s, x) + up, z: p.z + p.tx * x }; } // up = metres above the road surface
// Nearest point of the road to a place on the map: s, x (signed, right is positive), dist (absolute), y of the road there.
export function nearest(px, pz) { let best = 1e12, k = 0; for (let i = 0; i < N; i += 4) { const d = (T[i].x - px) ** 2 + (T[i].z - pz) ** 2; if (d < best) { best = d; k = i; } } for (let i = k - 4; i <= k + 4; i++) { const p = T[(i + N) % N], d = (p.x - px) ** 2 + (p.z - pz) ** 2; if (d < best) { best = d; k = (i + N) % N; } } const p = T[k], along = (px - p.x) * p.tx + (pz - p.z) * p.tz, x = (px - p.x) * -p.tz + (pz - p.z) * p.tx; return { s: wrap(k * STEP + along), x, dist: Math.hypot(px - p.x, pz - p.z), y: p.y + p.slope * along }; }

const f = v => v * LENGTH;
// Places on the lap, in s
export const BRIDGE = [f(0.655), f(0.725)];       // wooden rope bridge, the lagoon far below
export const TEMPLE = [f(0.43), f(0.50)];         // road runs through old temple ruins: stone gate at the start, broken columns and walls along it, gate at the end
export const BEACH = [f(0.93), f(0.10)];          // sand on both sides, sea to the south (wraps over the start line)
export const LAGOON = (() => { const m = track((BRIDGE[0] + BRIDGE[1]) / 2); return { x: m.x, z: m.z, r: 40 }; })(); // a deep bowl of sea-level water under the bridge
export const FALLS = { x: LAGOON.x + 6, z: LAGOON.z - 44 };  // a waterfall drops into the lagoon from the cliff here, seen from the bridge
export const VOLCANO = { x: 10, z: -400, r: 190, h: 150 };   // smoking backdrop north of the track
export const RAMP = { s: f(0.565), length: 9, height: 1.7 };  // full road width; karts jump off its end
export const PADS = [[0.055, -3], [0.055, 3], [0.20, 0], [0.335, 3.5], [0.545, 0], [0.63, -3], [0.765, 0], [0.885, 3]].map(([k, x]) => ({ s: f(k), x }));          // turbo arrows on the road, 3 m wide, 5 m long
export const CRATES = [0.115, 0.295, 0.49, 0.735, 0.90].flatMap(k => [-4.6, -1.5, 1.5, 4.6].map(x => ({ s: f(k), x })));                                  // mystery crates, about 1.4 m, float and turn
export const FRUIT = [[0.025, 0, 0], [0.085, -3, 0.5], [0.16, 3, -0.6], [0.25, -4, 0.7], [0.375, 2, -0.5], [0.445, 0, 0], [0.52, -3, 0.5], [0.605, 3, -0.6], [0.69, 0, 0], [0.80, -3, 0.6], [0.845, 3, -0.5], [0.955, 0, 0]].flatMap(([k, x, dx]) => Array.from({ length: 6 }, (_, i) => ({ s: f(k) + i * 4.5, x: x + dx * i }))); // mangoes to collect
export const ramp = s => { const d = wrap(s - RAMP.s); return d < RAMP.length ? RAMP.height * (d / RAMP.length) ** 1.3 : 0; };             // extra height of the road surface
export const HUMPS = { s: f(0.835), length: 40, height: 0.42, count: 4 };                                        // a row of rounded humps across the whole road
const between = (s, a, b, soft) => { const d = wrap(s - a), l = wrap(b - a); return d < l ? smooth(0, soft, d) * smooth(0, soft, l - d) : 0; };
T.forEach((p, i) => { let c = 0; for (let k = -14; k <= 14; k++) c += T[(i + k + N) % N].curve; const s = i * STEP; p.bank = clamp(c / 29 * 6.5, -0.17, 0.17) * (1 - between(s, BRIDGE[0] - 25, BRIDGE[1] + 25, 25)) * (1 - between(s, RAMP.s - 25, RAMP.s + RAMP.length + 45, 25)); });
// THE ROAD SURFACE, used by the physics and by the mesh: height at s, x metres right of the middle (good for |x| up to about 13). Corners are banked: the outside is higher.
export function roadTop(s, x = 0) { const p = track(s), h = wrap(s - HUMPS.s); return p.y - p.bank * x + ramp(s) + (h < HUMPS.length ? HUMPS.height * 0.5 * (1 - Math.cos(h / HUMPS.length * HUMPS.count * 2 * Math.PI)) : 0); }

// The land. Under the bridge it is a bowl of water; the road mesh is separate and lies on top of this.
export function land(x, z) {
  const cx = x + 30, r = Math.hypot(cx * 0.92, z > 0 ? z * 1.22 : z * 0.78) + (noise(x / 45, z / 45) - 0.5) * 44, shore = 1 - smooth(208, 262, r);
  let y = -9 + shore * (11 + 15 * smooth(170, 40, z) * smooth(250, 120, r) + (noise(x / 38 + 9, z / 38) * 13 + noise(x / 13, z / 13) * 2.6) * smooth(235, 150, r) * smooth(160, 90, z));
  const v = Math.hypot(x - VOLCANO.x, z - VOLCANO.z) / VOLCANO.r * (1 + (noise(x / 60 + 5, z / 60) - 0.5) * 0.6), cone = VOLCANO.h * Math.max(0, 1 - v) ** 1.35 + 14 * smooth(1.25, 0.85, v) - 9; y = Math.max(y, cone * (0.93 + 0.14 * noise(x / 24, z / 24)) - VOLCANO.h * 0.22 * smooth(0.16, 0.02, v));
  return y;
}
export function groundY(x, z) {
  const n = nearest(x, z), g = land(x, z), onBridge = smooth(BRIDGE[0] - 4, BRIDGE[0] + 6, n.s) * smooth(BRIDGE[1] + 4, BRIDGE[1] - 6, n.s);
  const e = roadTop(n.s, clamp(n.x, -EDGE - 2, EDGE + 2)) - 0.12; let y = e + (g - e) * smooth(EDGE + 2, EDGE + 26, n.dist); y -= 0.1 * smooth(HALF + 1, HALF - 1, n.dist) + ramp(n.s) * smooth(EDGE + 1, EDGE, n.dist); // sinks a little under the road mesh
  const l = Math.hypot(x - LAGOON.x, z - LAGOON.z), bowl = -6 + 26 * smooth(LAGOON.r * 0.55, LAGOON.r * 1.05, l); const k = Math.max(onBridge, smooth(EDGE + 1, EDGE + 12, n.dist)); return y + (Math.min(y, bowl) - y) * k;
}
