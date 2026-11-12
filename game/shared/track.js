// Item Kart — track builder + geometry queries shared by server and client. DO NOT EDIT: the data lives in
// shared/theme.js. Deterministic (no randomness, integer hashes only) so both sides agree on every metre.
//
// Coordinates: x/z ground plane, +y up, 1 unit = 1 m. yaw: radians, 0 = +z, counter-clockwise.
// forward = (sin yaw, cos yaw), left = (cos yaw, -sin yaw). Progress `s` = 0..1 lap fraction from the start line.
// `lateral` = signed distance from the centerline, positive = left of the driving direction.
import { TRACKS, CUP, BIG } from "./theme.js";
import { RACE, PHYS, ITEMS, MAX_KARTS } from "./tuning.js";

export const SAMPLE_STEP = 2;
export const PAD_SIZE = { length: 5, width: 3 };

function hash01(i) {
  let h = (Math.imul(i | 0, 1103515245) + 12345) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h >>> 8) / 16777216;
}
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Centripetal Catmull-Rom through [x, z, w, y] points. Closed loop or open curve (ends mirrored). */
function catmull(points, sub, closed) {
  const n = points.length, out = [];
  const get = (i) => {
    if (closed) return points[((i % n) + n) % n];
    if (i < 0) { const a = points[0], b = points[1]; return [2 * a[0] - b[0], 2 * a[1] - b[1], a[2], 2 * a[3] - b[3]]; }
    if (i >= n) { const a = points[n - 1], b = points[n - 2]; return [2 * a[0] - b[0], 2 * a[1] - b[1], a[2], 2 * a[3] - b[3]]; }
    return points[i];
  };
  const dist = (a, b) => Math.max(1e-3, Math.hypot(a[0] - b[0], a[1] - b[1]) ** 0.5);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const P0 = get(i - 1), P1 = get(i), P2 = get(i + 1), P3 = get(i + 2);
    const t0 = 0, t1 = dist(P0, P1), t2 = t1 + dist(P1, P2), t3 = t2 + dist(P2, P3);
    const last = !closed && i === segs - 1;
    for (let k = 0; k < sub + (last ? 1 : 0); k++) {
      const u = t1 + ((t2 - t1) * k) / sub, pt = [0, 0, 0, 0];
      for (const c of [0, 1, 3]) {
        const A1 = ((t1 - u) / (t1 - t0)) * P0[c] + ((u - t0) / (t1 - t0)) * P1[c];
        const A2 = ((t2 - u) / (t2 - t1)) * P1[c] + ((u - t1) / (t2 - t1)) * P2[c];
        const A3 = ((t3 - u) / (t3 - t2)) * P2[c] + ((u - t2) / (t3 - t2)) * P3[c];
        const B1 = ((t2 - u) / (t2 - t0)) * A1 + ((u - t0) / (t2 - t0)) * A2;
        const B2 = ((t3 - u) / (t3 - t1)) * A2 + ((u - t1) / (t3 - t1)) * A3;
        pt[c] = ((t2 - u) / (t2 - t1)) * B1 + ((u - t1) / (t2 - t1)) * B2;
      }
      const f = k / sub;
      out.push({ x: pt[0], z: pt[1], y: pt[3], w: P1[2] + (P2[2] - P1[2]) * f, cp: i });
    }
  }
  return out;
}

/** Resamples a fine polyline every `step` metres into typed arrays (x z y w tx tz k). */
function resample(fine, closed, startArc = 0) {
  const m = fine.length, segs = closed ? m : m - 1;
  const arc = new Float64Array(segs + 1);
  for (let i = 0; i < segs; i++) { const a = fine[i], b = fine[(i + 1) % m]; arc[i + 1] = arc[i] + Math.hypot(b.x - a.x, b.z - a.z); }
  const length = arc[segs];
  const n = Math.max(2, Math.round(length / SAMPLE_STEP)) + (closed ? 0 : 1);
  const step = length / (closed ? n : n - 1);
  const A = { n, length, step, closed, x: new Float32Array(n), z: new Float32Array(n), y: new Float32Array(n), w: new Float32Array(n), tx: new Float32Array(n), tz: new Float32Array(n), k: new Float32Array(n) };
  let j = 0;
  for (let i = 0; i < n; i++) {
    let target = startArc + i * step;
    if (closed) target %= length; else target = Math.min(target, length - 1e-6);
    let guard = 0;
    while (!(arc[j] <= target && target < arc[j + 1]) && guard++ < segs + 2) j = closed ? (j + 1) % segs : Math.min(j + 1, segs - 1);
    const a = fine[j], b = fine[(j + 1) % m], f = (target - arc[j]) / Math.max(arc[j + 1] - arc[j], 1e-9);
    A.x[i] = a.x + (b.x - a.x) * f; A.z[i] = a.z + (b.z - a.z) * f; A.y[i] = a.y + (b.y - a.y) * f; A.w[i] = a.w + (b.w - a.w) * f;
  }
  for (let i = 0; i < n; i++) {
    const p = closed ? (i - 1 + n) % n : Math.max(0, i - 1), q = closed ? (i + 1) % n : Math.min(n - 1, i + 1);
    const dx = A.x[q] - A.x[p], dz = A.z[q] - A.z[p], l = Math.hypot(dx, dz) || 1;
    A.tx[i] = dx / l; A.tz[i] = dz / l;
  }
  for (let i = 0; i < n; i++) { const q = closed ? (i + 1) % n : Math.min(n - 1, i + 1); A.k[i] = (A.tx[q] * A.tz[i] - A.tz[q] * A.tx[i]) / step; }
  return { A, arc };
}

/** Nearest point on a sampled polyline. out = { idx, u, x, z, y, w, tx, tz, k, dist, lateral, f (0..1 along) }. */
function nearestOn(A, px, pz, out) {
  const n = A.n, x = A.x, z = A.z;
  let best = 0, bestD = Infinity;
  const coarse = n > 60 ? 6 : 1;
  for (let i = 0; i < n; i += coarse) { const d = (x[i] - px) ** 2 + (z[i] - pz) ** 2; if (d < bestD) { bestD = d; best = i; } }
  let fb = best; bestD = Infinity;
  if (coarse > 1) for (let d = -8; d <= 8; d++) { const i = A.closed ? (best + d + n) % n : best + d; if (i < 0 || i >= n) continue; const dd = (x[i] - px) ** 2 + (z[i] - pz) ** 2; if (dd < bestD) { bestD = dd; fb = i; } }
  let bi = fb, bu = 0, bd = Infinity;
  for (let seg = -1; seg <= 0; seg++) {
    let i = fb + seg; if (A.closed) i = (i + n) % n; else if (i < 0 || i >= n - 1) continue;
    const j = A.closed ? (i + 1) % n : i + 1;
    const dx = x[j] - x[i], dz = z[j] - z[i], len2 = dx * dx + dz * dz || 1e-9;
    let u = ((px - x[i]) * dx + (pz - z[i]) * dz) / len2; u = u < 0 ? 0 : u > 1 ? 1 : u;
    const cx = x[i] + dx * u, cz = z[i] + dz * u, d = (cx - px) ** 2 + (cz - pz) ** 2;
    if (d < bd) { bd = d; bi = i; bu = u; }
  }
  const j = A.closed ? (bi + 1) % n : Math.min(n - 1, bi + 1);
  out.idx = bi; out.u = bu;
  out.x = x[bi] + (x[j] - x[bi]) * bu; out.z = z[bi] + (z[j] - z[bi]) * bu; out.y = A.y[bi] + (A.y[j] - A.y[bi]) * bu;
  out.w = A.w[bi] + (A.w[j] - A.w[bi]) * bu;
  const ax = A.tx[bi] + (A.tx[j] - A.tx[bi]) * bu, az = A.tz[bi] + (A.tz[j] - A.tz[bi]) * bu, l = Math.hypot(ax, az) || 1;
  out.tx = ax / l; out.tz = az / l; out.k = A.k[bi];
  out.dist = Math.sqrt(bd);
  out.lateral = (px - out.x) * out.tz - (pz - out.z) * out.tx;
  out.f = A.closed ? ((bi + bu) / n) % 1 : (bi + bu) / (n - 1);
  return out;
}
function pointOn(A, f, out) {
  const n = A.n;
  const g = A.closed ? (((f % 1) + 1) % 1) * n : Math.min(Math.max(f, 0), 1) * (n - 1);
  const i = Math.min(Math.floor(g), A.closed ? n - 1 : n - 2), j = A.closed ? (i + 1) % n : i + 1, u = g - i;
  out.x = A.x[i] + (A.x[j] - A.x[i]) * u; out.z = A.z[i] + (A.z[j] - A.z[i]) * u; out.y = A.y[i] + (A.y[j] - A.y[i]) * u;
  out.w = A.w[i] + (A.w[j] - A.w[i]) * u;
  const ax = A.tx[i] + (A.tx[j] - A.tx[i]) * u, az = A.tz[i] + (A.tz[j] - A.tz[i]) * u, l = Math.hypot(ax, az) || 1;
  out.tx = ax / l; out.tz = az / l; out.k = A.k[i];
  return out;
}

// ---------------------------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------------------------
/** Mirror image of a track (x → −x): same driving order, every corner turns the other way (the cup's last race). */
function mirrorDef(d) {
  const flip = (p) => [-p[0], p[1], p[2], p[3] ?? 0];
  return {
    ...d, points: d.points.map(flip),
    shortcut: d.shortcut ? { ...d.shortcut, points: d.shortcut.points.map(flip) } : null,
    pads: (d.pads || []).map(([at, lat]) => [at, -lat]),
    offroad: { ...(d.offroad || {}), zones: ((d.offroad || {}).zones || []).map((z) => ({ ...z, side: z.side === "left" ? "right" : z.side === "right" ? "left" : z.side })) },
  };
}
function buildTrack(def) {
  const CONTROL_POINTS = def.points, START_POINT = def.start ?? 1, OFFROAD = def.offroad || { kind: "grass", zones: [] };
  const SHORTCUT = def.shortcut || null, JUMP = def.jump || null, PADS = def.pads || [], ITEM_ROWS = def.itemRows || [];
  const fine = catmull(CONTROL_POINTS, 24, true);
  const startArc0 = (() => { let a = 0; for (let i = 0; i < fine.length; i++) { if (fine[i].cp === START_POINT) return a; const b = fine[(i + 1) % fine.length]; a += Math.hypot(b.x - fine[i].x, b.z - fine[i].z); } return 0; })();
  const { A, arc } = resample(fine, true, startArc0);
  const L = A.length;
  const cpArc = CONTROL_POINTS.map((_, ci) => { const fi = fine.findIndex((p) => p.cp === ci); return ((arc[fi] - startArc0) % L + L) % L; });
  /** [cp, metres] (or a raw 0..1 fraction) → progress s. */
  const posS = (p) => (typeof p === "number" ? ((p % 1) + 1) % 1 : ((((cpArc[p[0] % cpArc.length] + (p[1] || 0)) % L) + L) % L) / L);
  const T = { ...A, L, cpArc, posS, main: A, cannons: [], rings: [], hazards: [], rail: null, underwater: [], waterY: null, bbox: null, checkpoints: null, pads: null, boxes: null, grid: null, jump: null, shortcut: null, zones: null, slots: null, offroadKind: OFFROAD.kind || "grass" };
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < A.n; i++) { minX = Math.min(minX, A.x[i]); maxX = Math.max(maxX, A.x[i]); minZ = Math.min(minZ, A.z[i]); maxZ = Math.max(maxZ, A.z[i]); }
  T.checkpoints = Array.from({ length: RACE.checkpoints }, (_, i) => i / RACE.checkpoints);
  T.jump = JUMP ? { s: posS(JUMP.at), length: JUMP.length, height: JUMP.height } : null;
  T.zones = (OFFROAD.zones || []).map((z) => ({ s0: posS(z.from), s1: posS(z.to), side: z.side || "both", kind: z.kind }));
  // R4 route sections (optional): underwater stretches (the road dips below def.waterY) and one power-line rail ride
  T.waterY = Number.isFinite(def.waterY) ? def.waterY : null;
  T.underwater = (def.underwater || []).map((z) => ({ s0: posS(z.from), s1: posS(z.to) }));
  // arch tunnels made of artist models (the whale: head … tail), placed along the road by the client
  T.arches = (def.arches || []).map((a) => ({ s0: posS(a.from), s1: posS(a.to), parts: a.parts || [] }));
  T.rail = def.rail ? { s0: posS(def.rail.from), s1: posS(def.rail.to), lanes: def.rail.lanes || [-4.5, 0, 4.5], ground: def.rail.ground ?? 0, poleEvery: def.rail.poleEvery || 24 } : null;
  if (SHORTCUT) {
    const sA = posS(SHORTCUT.from), sB = posS(SHORTCUT.to), P = {};
    const sw = SHORTCUT.points[0]?.[2] ?? 9;
    pointOn(A, sA, P); const a = [P.x, P.z, sw, P.y];
    pointOn(A, sB, P); const b = [P.x, P.z, sw, P.y];
    const pts = [a, ...SHORTCUT.points, b];
    const { A: S } = resample(catmull(pts, 12, false), false);
    const span = (((sB - sA) % 1) + 1) % 1;
    T.shortcut = { ...S, sA, sB, span, kind: SHORTCUT.kind || "sand", mainLength: span * L };
    for (let i = 0; i < S.n; i++) { minX = Math.min(minX, S.x[i]); maxX = Math.max(maxX, S.x[i]); minZ = Math.min(minZ, S.z[i]); maxZ = Math.max(maxZ, S.z[i]); }
  }
  T.bbox = { minX, maxX, minZ, maxZ };
  const P = {};
  T.pads = PADS.map(([at, lat]) => { const s = posS(at); pointOn(A, s, P); return { s, lat, x: P.x + P.tz * lat, z: P.z - P.tx * lat, y: P.y, yaw: Math.atan2(P.tx, P.tz) }; });
  // R5 set pieces (optional): cannons / geysers that launch a gliding flight along the road, boost rings in the
  // air, hazards rolling across the road (from a lap on)
  T.cannons = (def.cannons || []).map((c) => { const s = posS(c.at); pointOn(A, s, P); return { s, len: c.length || 110, h: c.height ?? 16, x: P.x, z: P.z, y: P.y, yaw: Math.atan2(P.tx, P.tz), w: P.w, kind: c.kind || "cannon" }; });
  T.rings = (def.rings || []).map((r) => { const s = posS(r.at); pointOn(A, s, P); const lat = r.lat || 0; return { s, x: P.x + P.tz * lat, z: P.z - P.tx * lat, y: P.y + (r.h ?? 4), yaw: Math.atan2(P.tx, P.tz), r: r.r || 2.6 }; });
  // 11/10 e: boost rings ON the flight arc of a cannon / geyser (cannons[i].rings = fractions of the flight) — the
  // same curve server/physics.js stepFly flies, so a straight launch threads every ring
  for (const c of def.cannons || []) for (const u of c.rings || []) {
    const s0 = posS(c.at), len = c.length || 110, h = c.height ?? 16; pointOn(A, s0, P); const y0 = P.y;
    const s = (s0 + (u * len) / L) % 1; pointOn(A, s, P);
    T.rings.push({ s, x: P.x, z: P.z, y: P.y + (y0 - P.y) * (1 - u) * (1 - u) + h * 4 * u * (1 - u) + 0.6, yaw: Math.atan2(P.tx, P.tz), r: c.ringR || 3 });
  }
  T.hazards = (def.hazards || []).map((h, i) => { const s = posS(h.at); pointOn(A, s, P); return { s, x0: P.x, z0: P.z, y: P.y, nx: P.tz, nz: -P.tx, amp: h.amp ?? P.w / 2 + 1.5, period: h.period || 5, phase: h.phase ?? i * 1.7, r: h.r || 1.6, kind: h.kind || "ball", fromLap: h.fromLap || 1 }; });
  T.boxes = [];
  ITEM_ROWS.forEach((at, row) => {
    const s = posS(at); pointOn(A, s, P);
    const lanes = T.rail && inSpan(T.rail, s) ? T.rail.lanes : null;   // on the power lines: one box per wire
    for (let b = 0; b < (lanes ? lanes.length : ITEMS.boxesPerRow); b++) {
      const lat = lanes ? lanes[b] : ((b + 0.5) / ITEMS.boxesPerRow - 0.5) * P.w * 0.8;
      T.boxes.push({ row, s, x: P.x + P.tz * lat, z: P.z - P.tx * lat, y: P.y + 1.0, yaw: Math.atan2(P.tx, P.tz) });
    }
  });
  T.grid = [];
  for (let i = 0; i < MAX_KARTS; i++) {
    const row = i >> 1, col = i & 1, back = 7 + row * 6.5 + col * 3.2;
    pointOn(A, (1 - back / L) % 1, P);
    const lat = (col ? -1 : 1) * P.w * 0.22;
    T.grid.push({ x: P.x + P.tz * lat, z: P.z - P.tx * lat, y: P.y, yaw: Math.atan2(P.tx, P.tz) });
  }
  return T;
}

/** The track in use (live binding: reassigned by useTrack, importers always see the current one). */
export let TRACK = null;
let L = 0;
const cache = new Map();
/** Number of track layouts in shared/theme.js TRACKS, and races per series (the CUP). */
export const TRACK_COUNT = TRACKS.length;
export const SERIES_RACES = Math.max(1, Math.min(RACE.seriesRaces || 99, (CUP || []).length || TRACKS.length));
/** CUP entry for race n (1-based): { track, mirror, time }. */
export function cupEntry(n) { const c = (CUP && CUP.length ? CUP : TRACKS.map((_, i) => ({ track: i })))[(((n - 1) % SERIES_RACES) + SERIES_RACES) % SERIES_RACES] || { track: 0 }; return { track: Math.min(TRACKS.length - 1, Math.max(0, c.track | 0)), mirror: !!c.mirror, time: c.time || TRACKS[c.track | 0]?.time || "day" }; }
/** Registers (or replaces) a runtime track at `index` ≥ TRACK_COUNT — a wish track from the garage (shared/wish.js
 *  wishDef). Server and clients register the same spec at the same index. */
export function setTrack(index, def) {
  TRACKS[index] = def;
  for (const k of [...cache.keys()]) if (k.startsWith(`${index}|`)) cache.delete(k);
}
/** Switches every query in this module to track `index` (mirrored or not). Builds once per layout, then cached. */
export function useTrack(index = 0, mirror = false) {
  const i = Math.min(TRACKS.length - 1, Math.max(0, index | 0)), key = `${i}|${mirror ? 1 : 0}`;
  let T = cache.get(key);
  if (!T) {
    const def = mirror ? mirrorDef(TRACKS[i]) : TRACKS[i];
    T = buildTrack(def); T.index = i; T.mirror = !!mirror; T.def = def;
    TRACK = T; L = T.L; T.slots = buildSlots();
    cache.set(key, T);
  }
  TRACK = T; L = T.L;
  return T;
}

// ---------------------------------------------------------------------------------------------
// Queries (allocation free: pass an `out` object)
// ---------------------------------------------------------------------------------------------
/** Point on the main centerline at progress s. out = { x, z, y, w, tx, tz, k }. */
export const trackPoint = (s, out = {}) => pointOn(TRACK.main, s, out);
/** Nearest main-centerline point. out = { s, lateral, dist, idx, x, z, y, w, tx, tz, k }. */
export function nearestProgress(x, z, out = {}) { nearestOn(TRACK.main, x, z, out); out.s = out.f; return out; }
/** Point on the shortcut at fraction u (0 = leaves the road, 1 = rejoins). */
export const shortcutPoint = (u, out = {}) => (TRACK.shortcut ? pointOn(TRACK.shortcut, u, out) : null);
export function nearestShortcut(x, z, out = {}) { if (!TRACK.shortcut) return null; nearestOn(TRACK.shortcut, x, z, out); out.s = (TRACK.shortcut.sA + out.f * TRACK.shortcut.span) % 1; return out; }
/** Height of the jump ramp at progress s (0 outside the ramp) and the distance travelled on it. */
export function rampAt(s) {
  const j = TRACK.jump; if (!j) return 0;
  const d = ((((s - j.s) % 1) + 1) % 1) * L;
  return d < j.length ? (j.height * d) / j.length : 0;
}
/** R5: where hazard h is at race time t → out { x, z, y } (server physics and clients use the same clock: race.ht). */
export function hazardPos(h, t, out = {}) { const lat = h.amp * Math.sin((t / h.period) * Math.PI * 2 + h.phase); out.x = h.x0 + h.nx * lat; out.z = h.z0 + h.nz * lat; out.y = h.y; return out; }
/** s inside a {s0, s1} span (wraps over the start line). */
export const inSpan = (z, s) => (z.s0 <= z.s1 ? s >= z.s0 && s <= z.s1 : s >= z.s0 || s <= z.s1);
/** true inside (or within 8 m of) an arch tunnel (TRACK.arches, e.g. the whale) — no roadside dressing there. */
export function underArch(s) { for (const a of TRACK.arches || []) { const m = 8 / L; if (inSpan({ s0: (a.s0 - m + 1) % 1, s1: (a.s1 + m) % 1 }, s)) return true; } return false; }
/** 11/10 h: inside an arch tunnel proper (no margin) — the server walls the road in there (the whale's sides are solid). */
export function inArch(s) { for (const a of TRACK.arches || []) if (inSpan(a, s)) return true; return false; }
/** The rail-ride section when progress s is on it, else null. */
export const railAt = (s) => (TRACK.rail && inSpan(TRACK.rail, s) ? TRACK.rail : null);
/** true when progress s is on an underwater stretch. */
export function underwaterAt(s) { for (const z of TRACK.underwater) if (inSpan(z, s)) return true; return false; }
export const rampAlong = (s) => (TRACK.jump ? ((((s - TRACK.jump.s) % 1) + 1) % 1) * L : Infinity);
function zoneKind(s, lateral) {
  for (const z of TRACK.zones) {
    const inside = z.s0 <= z.s1 ? s >= z.s0 && s <= z.s1 : s >= z.s0 || s <= z.s1;
    if (inside && (z.side === "both" || (z.side === "left") === lateral > 0)) return z.kind;
  }
  return TRACK.offroadKind;
}
const _M = {}, _S = {};
/** Terrain height away from the roads: follows the nearest road, fades to 0 far away. */
function terrainFrom(M, S) {
  let y = M.y, ex = Math.abs(M.lateral) - M.w / 2;
  if (S && S.dist < 40) { const dm = Math.max(0.1, ex), ds = Math.max(0.1, S.dist - S.w / 2); y = (M.y * ds + S.y * dm) / (dm + ds); ex = Math.min(ex, S.dist - S.w / 2); }
  return y * (1 - smooth(25, 110, ex));
}
/**
 * Where is (x, z)? out = { s, lateral, w, tx, tz, k, y (ground), surface: "road"|"grass"|"sand"|"dirt",
 * onRoad, onShortcut, credit (close enough to a road for checkpoint credit), dist }.
 */
export function locate(x, z, out = {}) {
  const M = nearestOn(TRACK.main, x, z, _M);
  out.s = M.f; out.lateral = M.lateral; out.w = M.w; out.tx = M.tx; out.tz = M.tz; out.k = M.k; out.dist = M.dist;
  out.onShortcut = false;
  if (Math.abs(M.lateral) <= M.w / 2 + PHYS.offTrackMargin) { out.surface = "road"; out.onRoad = true; out.credit = true; out.y = M.y + rampAt(M.f); return out; }
  const S = TRACK.shortcut ? nearestOn(TRACK.shortcut, x, z, _S) : null;
  if (S && Math.abs(S.lateral) <= S.w / 2 + PHYS.offTrackMargin) {
    out.surface = TRACK.shortcut.kind; out.onRoad = TRACK.shortcut.kind === "road"; out.onShortcut = true; out.credit = true;
    out.s = (TRACK.shortcut.sA + S.f * TRACK.shortcut.span) % 1; out.lateral = S.lateral; out.w = S.w; out.tx = S.tx; out.tz = S.tz; out.k = S.k; out.y = S.y;
    return out;
  }
  out.onRoad = false; out.surface = zoneKind(M.f, M.lateral);
  out.credit = Math.abs(M.lateral) <= M.w / 2 + 6 || (!!S && S.dist <= S.w / 2 + 6);
  out.y = terrainFrom(M, S);
  if (TRACK.rail && inSpan(TRACK.rail, M.f)) out.y = Math.min(out.y, TRACK.rail.ground);   // the wires span a valley
  return out;
}
/** Ground height at any point (terrain mesh, props). */
export function groundY(x, z) { return locate(x, z, _L).y; }
const _L = {};
/** true when (x, z) keeps `margin` metres away from every road (main + shortcut). */
export function clearOfRoads(x, z, margin) {
  const M = nearestOn(TRACK.main, x, z, _M);
  if (Math.abs(M.lateral) < M.w / 2 + margin) return false;
  if (TRACK.shortcut) { const S = nearestOn(TRACK.shortcut, x, z, _S); if (S.dist < S.w / 2 + margin) return false; }
  return true;
}
/** Largest |curvature| between s + fromM and s + toM metres. */
export function maxCurvatureAhead(s, fromM, toM) {
  const t = TRACK.main, i0 = Math.floor((((s % 1) + 1) % 1) * t.n);
  const a = Math.max(0, Math.floor(fromM / t.step)), b = Math.ceil(toM / t.step);
  let best = 0, bestAt = toM;
  for (let d = a; d <= b; d++) { const kk = Math.abs(t.k[(i0 + d) % t.n]); if (kk > best) { best = kk; bestAt = d * t.step; } }
  return { k: best, at: bestAt };
}
export const curvatureAt = (s) => TRACK.main.k[Math.floor((((s % 1) + 1) % 1) * TRACK.main.n) % TRACK.main.n];
/** Signed forward progress delta from s0 to s1 (wrap aware), in lap fractions. */
export const progressDelta = (s0, s1) => ((s1 - s0 + 1.5) % 1) - 0.5;

// ---------------------------------------------------------------------------------------------
// Prop slots (decoration positions for client/world.js) + the colliders the server uses for them
// ---------------------------------------------------------------------------------------------
function buildSlots() {
  const t = TRACK.main, roadside = [], barriers = [], landmarks = [];
  const nearJump = (i) => TRACK.jump && rampAlong(i / t.n) < TRACK.jump.length + 30;
  // R3 (MK8 reference: the road is framed by close, dense dressing): a roadside slot every 8 m (was 11), 3.5-8 m
  // from the road edge (was 4.5-10.5); landmarks every 150 m (was 200)
  const every = 8, count = Math.floor(L / every);
  for (let i = 0; i < count; i++) {
    const idx = Math.floor((i * every) / t.step) % t.n, side = i & 1 ? 1 : -1;
    const h1 = hash01(i * 7 + 1), h2 = hash01(i * 7 + 2), h3 = hash01(i * 7 + 3);
    const off = t.w[idx] / 2 + 3.5 + h1 * 4.5;
    const x = t.x[idx] + t.tz[idx] * side * off + t.tx[idx] * (h2 - 0.5) * 4, z = t.z[idx] - t.tx[idx] * side * off + t.tz[idx] * (h2 - 0.5) * 4;
    if (!clearOfRoads(x, z, 3.2) || (TRACK.rail && inSpan(TRACK.rail, idx / t.n))) continue;
    // SuperTuxKart track rule (R3): keep the INSIDE of corners free — no roadside prop where the road bends toward it
    let inside = false; for (let d = -5; d <= 5 && !inside; d++) { const k = t.k[(idx + d + t.n) % t.n]; inside = Math.abs(k) > 0.025 && side === (k > 0 ? 1 : -1); }
    if (inside) continue;
    roadside.push({ x, z, y: groundY(x, z), side, s: idx / t.n, scale: 0.8 + h3 * 0.6, rot: h2 * 6.283, kind: Math.floor(hash01(i * 7 + 4) * 3), r: 0.8 });
  }
  let last = -100;
  for (let i = 0; i < t.n; i++) {
    if (Math.abs(t.k[i]) > 0.04 && i - last >= 3 && !nearJump(i) && !(TRACK.rail && inSpan(TRACK.rail, i / t.n))) {
      last = i;
      const side = t.k[i] > 0 ? -1 : 1, off = t.w[i] / 2 + 2.6;
      const x = t.x[i] + t.tz[i] * side * off, z = t.z[i] - t.tx[i] * side * off;
      if (!clearOfRoads(x, z, 1.2)) continue;
      barriers.push({ x, z, y: groundY(x, z), side, s: i / t.n, rot: Math.atan2(t.tx[i], t.tz[i]), r: 0.75 });
    }
  }
  const lmEvery = 150, lmCount = Math.max(3, Math.round(L / lmEvery));
  for (let i = 0; i < lmCount; i++) {
    const idx = Math.floor(((i + 0.5) * L) / lmCount / t.step) % t.n, side = i & 1 ? 1 : -1;
    for (const extra of [0, 8, 16]) {
      const off = t.w[idx] / 2 + 16 + extra;
      const x = t.x[idx] + t.tz[idx] * side * off, z = t.z[idx] - t.tx[idx] * side * off;
      if (!clearOfRoads(x, z, 10)) continue;
      landmarks.push({ x, z, y: groundY(x, z), side, s: idx / t.n, rot: Math.atan2(t.tx[idx], t.tz[idx]) + (side > 0 ? -Math.PI / 2 : Math.PI / 2), r: 3 });
      break;
    }
  }
  const colliders = [...roadside.map((c) => ({ ...c, r: c.r * BIG.road * c.scale })), ...barriers, ...landmarks.map((c) => ({ ...c, r: c.r * 1.3 }))].map((c) => ({ x: c.x, z: c.z, r: c.r }));
  const cell = 16, cells = new Map();
  colliders.forEach((c, i) => { const key = `${Math.floor(c.x / cell)},${Math.floor(c.z / cell)}`; (cells.get(key) || cells.set(key, []).get(key)).push(i); });
  return { roadside, barriers, landmarks, colliders, cell, cells };
}
useTrack(0, false);
/** Decoration slots: { roadside: [{x,y,z,side,s,scale,rot,kind}], barriers: [...], landmarks: [...] } — each has a collider. */
export const propSlots = () => TRACK.slots;
export function forEachColliderNear(x, z, fn) {
  const p = TRACK.slots, cx = Math.floor(x / p.cell), cz = Math.floor(z / p.cell);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    const list = p.cells.get(`${cx + dx},${cz + dz}`);
    if (list) for (let i = 0; i < list.length; i++) fn(p.colliders[list[i]]);
  }
}
/** Dense centerline samples: [{ x, y, z, tx, tz, w, s }]. */
export function sampleCenterline(step = SAMPLE_STEP) {
  const t = TRACK.main, every = Math.max(1, Math.round(step / t.step)), out = [];
  for (let i = 0; i < t.n; i += every) out.push({ x: t.x[i], y: t.y[i], z: t.z[i], tx: t.tx[i], tz: t.tz[i], w: t.w[i], s: i / t.n });
  return out;
}
export function fmtTime(sec) {
  if (sec == null || !isFinite(sec)) return "--:--.--";
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${m}:${s < 10 ? "0" : ""}${s.toFixed(2)}`;
}
export const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
