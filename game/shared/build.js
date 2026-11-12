// Item Kart — track builder (GDD v1.2 §7.1). DO NOT EDIT. Lets a theme write a layout the way a designer says it —
// "a 210 m seaside straight, a 180° hairpin at the lighthouse, 130 m to the dock jump…" — instead of raw points.
//
//   import { buildTrack } from "./build.js";
//   const T0 = buildTrack({ width: 14, segments: [
//     ["straight", 210],                       // 0 start straight (the start line goes 60 m in: T0.start)
//     ["turn", 180, 20, { name: "lighthouse hairpin" }],   // 1 left hairpin: degrees (+ left, − right), radius m
//     ["straight", 130, { rise: 3 }],          // 2 climbs 3 m over its length
//     …                                        //   the turns must add up to +360° (or −360°)
//     ["straight", 120, { flex: true }],       //   flex: may be stretched / shortened to close the loop
//   ] });
//   TRACKS[0] = { …, points: T0.points, start: T0.start, jump: { at: T0.at(2, 20), … }, pads: [[T0.at(0, 90), 0]],
//                 itemRows: [T0.at(0, 120), …], shortcut: { ...T0.shortcut(4, 0, 6, 30, { bulge: -12 }), kind: "sand" } }
//
// Segment options: width (m, 12-16), rise (m gained over the segment; the builder makes the loop end at its start
// height), flex (straight that may change length to close the loop — mark two that point in different directions;
// unmarked, the builder picks them). Any problem is reported by shared/check.js (BUILD_ERRORS), never thrown.
// quiet: true (runtime wish tracks, shared/wish.js) keeps errors/notes on the result only.
const D2R = Math.PI / 180;
/** Problems (errors) and notes (how the loop was closed …) from buildTrack calls, reported by shared/check.js. */
export const BUILD_ERRORS = [], BUILD_NOTES = [];
const MIN_STRAIGHT = 12;

export function buildTrack({ width = 14, start = 60, segments = [], label = "buildTrack", quiet = false } = {}) {
  const errs = [], notes = [];
  const segs = segments.map((s, i) => {
    const kind = s && s[0];
    if (kind === "straight") { const o = (typeof s[2] === "object" && s[2]) || {}; return { i, kind, len: +s[1], deg: 0, r: 0, o }; }
    if (kind === "turn") { const o = (typeof s[3] === "object" && s[3]) || {}; return { i, kind, deg: +s[1], r: +s[2], len: Math.abs(+s[1]) * D2R * +s[2], o }; }
    errs.push(`segment ${i}: use ["straight", metres, opts?] or ["turn", degrees, radius, opts?]`); return null;
  }).filter(Boolean);
  segs.forEach((s) => {
    if (!(s.len > 0)) errs.push(`segment ${s.i}: length must be > 0`);
    if (s.kind === "turn" && !(s.r >= 12)) errs.push(`segment ${s.i}: turn radius ${s.r} m — at least 12 m (hairpins 15-25 m)`);
  });
  const total = segs.reduce((a, s) => a + s.deg, 0);
  if (Math.abs(Math.abs(total) - 360) > 0.5) errs.push(`turns add up to ${total.toFixed(1)}° — a closed lap needs +360° (left-hand loop) or −360° (right-hand loop)`);

  // walk: heading yaw (0 = +z, + = left), forward (sin, cos), left (cos, −sin) — same convention as track.js
  const walk = (lens) => {
    let x = 0, z = 0, yaw = 0; const at = [];
    segs.forEach((s, k) => {
      at.push({ x, z, yaw });
      if (s.kind === "straight") { x += Math.sin(yaw) * lens[k]; z += Math.cos(yaw) * lens[k]; }
      else { const a = s.deg * D2R, sg = Math.sign(a), cx = x + Math.cos(yaw) * s.r * sg, cz = z - Math.sin(yaw) * s.r * sg; yaw += a; x = cx - Math.cos(yaw) * s.r * sg; z = cz + Math.sin(yaw) * s.r * sg; }
    });
    return { x, z, yaw, at };
  };
  const lens = segs.map((s) => s.len);
  if (!errs.length) {
    const w0 = walk(lens), ex = w0.x, ez = w0.z;
    if (Math.hypot(ex, ez) > 0.05) {
      const straights = segs.map((s, k) => ({ k, s, h: [Math.sin(w0.at[k].yaw), Math.cos(w0.at[k].yaw)] })).filter((q) => q.s.kind === "straight");
      const flex = straights.filter((q) => q.s.o.flex);
      let best = null;
      // marked straights first, then any two (the pair that changes least, relative to their lengths)
      for (const pool of flex.length >= 2 ? [flex, straights] : [straights]) {
        for (let a = 0; a < pool.length; a++) for (let b = a + 1; b < pool.length; b++) {
          const A = pool[a], B = pool[b], det = A.h[0] * B.h[1] - A.h[1] * B.h[0];
          if (Math.abs(det) < 0.3) continue;
          const da = (-ex * B.h[1] + ez * B.h[0]) / det, db = (-A.h[0] * ez + A.h[1] * ex) / det;
          if (lens[A.k] + da < MIN_STRAIGHT || lens[B.k] + db < MIN_STRAIGHT) continue;
          const cost = Math.max(Math.abs(da) / lens[A.k], Math.abs(db) / lens[B.k]);
          if (!best || cost < best.cost) best = { cost, A, B, da, db };
        }
        if (best) break;
      }
      if (!best) errs.push(`the loop ends ${Math.hypot(ex, ez).toFixed(0)} m from its start and no two straights can close it — change lengths or turns (end offset x ${ex.toFixed(0)}, z ${ez.toFixed(0)})`);
      else {
        lens[best.A.k] += best.da; lens[best.B.k] += best.db;
        if (Math.max(Math.abs(best.da), Math.abs(best.db)) >= 1) notes.push(`closed the loop: segment ${best.A.k} ${best.da >= 0 ? "+" : ""}${best.da.toFixed(0)} m, segment ${best.B.k} ${best.db >= 0 ? "+" : ""}${best.db.toFixed(0)} m`);
        if (best.cost > 0.5 && Math.max(Math.abs(best.da), Math.abs(best.db)) > 25) notes.push("that is a big change — check the shape (or mark the two straights you want stretched with flex: true)");
      }
    }
  }

  // emit control points: straights every ≤ 40 m, turns every ≤ 30°; one point exactly `start` m into segment 0
  const W = walk(lens), pts = [], cum = [], segFirst = [], segArc = [];
  let arc = 0, rise = 0;
  const totalRise = segs.reduce((a, s) => a + (+s.o.rise || 0), 0), totalLen = lens.reduce((a, b) => a + b, 0);
  if (Math.abs(totalRise) > 0.01) notes.push(`rises add up to ${totalRise.toFixed(1)} m — spread back over the lap so it ends where it starts`);
  let startIdx = 0;
  segs.forEach((s, k) => {
    const L = lens[k], p0 = W.at[k], wd = +s.o.width || width, dr = (+s.o.rise || 0) - (totalRise * L) / Math.max(totalLen, 1);
    segFirst.push(pts.length); segArc.push(arc);
    const push = (x, z, d) => { pts.push([x, z, wd, rise + (dr * d) / L]); cum.push(arc + d); };
    if (s.kind === "straight") {
      const cuts = new Set(); const n = Math.max(1, Math.ceil(L / 40)); for (let q = 0; q < n; q++) cuts.add((L * q) / n);
      if (k === 0 && L > start + 20) cuts.add(start);
      for (const d of [...cuts].sort((a, b) => a - b)) { if (k === 0 && d === start) startIdx = pts.length; push(p0.x + Math.sin(p0.yaw) * d, p0.z + Math.cos(p0.yaw) * d, d); }
    } else {
      const a = s.deg * D2R, sg = Math.sign(a), n = Math.max(2, Math.ceil(Math.abs(s.deg) / 30));
      const cx = p0.x + Math.cos(p0.yaw) * s.r * sg, cz = p0.z - Math.sin(p0.yaw) * s.r * sg;
      for (let q = 0; q < n; q++) { const y = p0.yaw + (a * q) / n; push(cx - Math.cos(y) * s.r * sg, cz + Math.sin(y) * s.r * sg, (L * q) / n); }
    }
    arc += L; rise += dr;
  });
  const minY = Math.min(...pts.map((p) => p[3]));
  for (const p of pts) { p[0] = Math.round(p[0] * 10) / 10; p[1] = Math.round(p[1] * 10) / 10; p[3] = Math.round((p[3] - minY) * 100) / 100; }
  if (pts.length < 6) errs.push("fewer than 6 control points — add segments");
  if (!startIdx && segs[0] && segs[0].kind !== "straight") notes.push("segment 0 should be the start straight (≥ 100 m) — the grid stands behind the start line");

  /** [controlPointIndex, metresAfterIt] for "m metres into segment seg" — the position format theme.js uses. */
  const at = (seg, m = 0) => {
    if (!(seg >= 0 && seg < segs.length)) { errs.push(`at(${seg}, ${m}): there is no segment ${seg}`); return [0, 0]; }
    if (m < 0 || m > lens[seg] + 0.5) notes.push(`at(${seg}, ${m}): segment ${seg} is only ${lens[seg].toFixed(0)} m long`);
    const target = segArc[seg] + Math.max(0, Math.min(m, lens[seg]));
    let i = 0; while (i + 1 < cum.length && cum[i + 1] <= target + 1e-6) i++;
    return [i, Math.round((target - cum[i]) * 10) / 10];
  };
  /** A shortcut that leaves m1 into segment s1 and rejoins m2 into segment s2 along a straight chord, pushed `bulge` m
   *  sideways (+ = left of the chord's direction) to keep clear of the road. Returns { from, to, points }. */
  const shortcut = (s1, m1, s2, m2, { bulge = 0, width: sw = 9 } = {}) => {
    const P = (seg, m) => { const [i, d] = at(seg, m), a = pts[i], b = pts[(i + 1) % pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, f = Math.min(1, d / l); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[3] + (b[3] - a[3]) * f]; };
    const A = P(s1, m1), B = P(s2, m2), dx = B[0] - A[0], dz = B[1] - A[1], l = Math.hypot(dx, dz) || 1, lx = dz / l, lz = -dx / l;
    const mid = (f) => [Math.round((A[0] + dx * f + lx * bulge) * 10) / 10, Math.round((A[1] + dz * f + lz * bulge) * 10) / 10, sw, Math.round((A[2] + (B[2] - A[2]) * f) * 100) / 100];
    return { from: at(s1, m1), to: at(s2, m2), points: [mid(1 / 3), mid(2 / 3)] };
  };
  const result = { points: pts, start: startIdx, at, shortcut, seg: (i) => segFirst[i] ?? 0, length: Math.round(totalLen), lengths: lens.map((l) => Math.round(l)), notes, errors: errs };
  if (!quiet) { for (const e of errs) BUILD_ERRORS.push(`${label}: ${e}`); for (const m of notes) BUILD_NOTES.push(`${label}: ${m}`); }
  return result;
}
