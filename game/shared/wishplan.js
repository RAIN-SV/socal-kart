// Item Kart — wish track planner (GDD v1.3 "Wish Cup"). Server side only: playground-server's garage imports it from
// the template. DO NOT EDIT. Takes the sections an LLM wrote for a player's wish (or nothing) and returns a spec that
// passes the same rules as every designed track (shared/check.js): it normalises the turns to one closed lap,
// scales the lap to 45-50 s, tries variations until the road never touches itself, then places the jump, item rows,
// boost pads and a shortcut. Falls back to a random layout (keeping the wish's names and looks) when nothing fits.
import { wishDef, WEATHERS, WISH_TIMES } from "./wish.js";
import { setTrack, useTrack, TRACK, TRACK_COUNT } from "./track.js";
import { checkTrack, cornerRuns } from "./check.js";

const SLOT = TRACK_COUNT;   // scratch TRACKS index the planner checks candidates in
const TARGET_LEN = 1060;    // ≈ 47 s lap
const D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && isFinite(+v) && v.trim() !== "" ? +v : d);
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const bi = (v, max = 24) => {
  if (!v) return null;
  if (typeof v === "string") return { en: v.slice(0, max), zh: v.slice(0, max) };
  const en = String(v.en || v.zh || "").slice(0, max), zh = String(v.zh || v.en || "").slice(0, max);
  return en || zh ? { en, zh } : null;
};
const hexNum = (v) => {
  if (typeof v === "number" && v >= 0 && v <= 0xffffff) return v | 0;
  const m = /^#?([0-9a-f]{6})$/i.exec(String(v || "").trim());
  return m ? parseInt(m[1], 16) : null;
};
const lum = (c) => (0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255;
const shade = (c, f) => { const ch = (s) => clamp(Math.round(((c >> s) & 255) * f), 0, 255); return (ch(16) << 16) | (ch(8) << 8) | ch(0); };

/** Accepts ["straight", m, {name}] / ["turn", deg, r, {name}] or { kind|type, m|length, deg|degrees, r|radius, name }. */
function readSections(list) {
  const out = [];
  for (const s of Array.isArray(list) ? list.slice(0, 24) : []) {
    let kind, len, deg, r, name;
    if (Array.isArray(s)) { kind = s[0]; if (kind === "straight") { len = num(s[1], 0); name = s[2]?.name; } else { deg = num(s[1], 0); r = num(s[2], 30); name = s[3]?.name; } }
    else if (s && typeof s === "object") { kind = s.kind || s.type; len = num(s.m ?? s.length ?? s.len, 0); deg = num(s.deg ?? s.degrees ?? s.angle, 0); r = num(s.r ?? s.radius, 30); name = s.name; }
    if (kind === "straight" && len > 0) out.push({ kind, len, name: bi(name, 22) });
    else if (kind === "turn" && Math.abs(deg) >= 5) out.push({ kind, deg, r, name: bi(name, 22) });
  }
  return out;
}

/** Sections → buildTrack segments: start straight first, turns summing to ±360°, a ≈ 1.06 km lap, two flex straights. */
function shape(input) {
  let s = [];
  for (const x of input) {   // merge consecutive straights
    const last = s[s.length - 1];
    if (x.kind === "straight" && last?.kind === "straight") { last.len += x.len; last.name = last.name || x.name; }
    else s.push({ ...x });
  }
  if (!s.length || s[0].kind !== "straight") s.unshift({ kind: "straight", len: 230 });
  if (s.length > 1 && s[s.length - 1].kind === "straight") { s[0].len += s[s.length - 1].len; s[0].name = s[0].name || s[s.length - 1].name; s.pop(); }
  for (const x of s) {
    if (x.kind === "straight") x.len = clamp(x.len, 20, 320);
    else { x.deg = Math.sign(x.deg) * clamp(Math.abs(x.deg), 15, 200); x.r = clamp(x.r, 15, 90); }
  }
  if (s.filter((x) => x.kind === "turn").length < 3) return null;
  let sum = s.reduce((a, x) => a + (x.deg || 0), 0);
  const dir = sum >= 0 ? 1 : -1;
  if (Math.abs(sum) < 240) {   // not enough turning: close the loop with extra corners at the end
    let need = 360 * dir - sum;
    while (Math.abs(need) > 1) { const d = clamp(need, -170, 170); s.push({ kind: "straight", len: 45 }, { kind: "turn", deg: d, r: 32 }); need -= d; }
  }
  for (let it = 0; it < 8; it++) {
    sum = s.reduce((a, x) => a + (x.deg || 0), 0);
    const f = (360 * dir) / sum; let clamped = false;
    for (const x of s) if (x.kind === "turn") { x.deg *= f; if (Math.abs(x.deg) > 200) { x.deg = Math.sign(x.deg) * 200; clamped = true; } }
    if (!clamped) break;
  }
  // lengths: corners ≤ 760 m of the lap, straights fill the rest up to TARGET_LEN
  let ta = s.reduce((a, x) => a + (x.kind === "turn" ? Math.abs(x.deg) * D2R * x.r : 0), 0);
  if (ta > 760) for (const x of s) if (x.kind === "turn") x.r = Math.max(15, x.r * (760 / ta));
  ta = s.reduce((a, x) => a + (x.kind === "turn" ? Math.abs(x.deg) * D2R * x.r : 0), 0);
  const sa = s.reduce((a, x) => a + (x.kind === "straight" ? x.len : 0), 0);
  const f = clamp((TARGET_LEN - ta) / Math.max(sa, 1), 0.45, 2.4);
  for (const x of s) if (x.kind === "straight") x.len = clamp(x.len * f, 25, 320);
  s[0].len = Math.max(s[0].len, 190);
  // flex: the start straight + the straight most perpendicular to it
  let h = 0, best = -1, bestV = 0;
  s.forEach((x, k) => { if (x.kind === "turn") h += x.deg * D2R; else if (k > 0) { const v = Math.abs(Math.sin(h)) * Math.min(x.len, 120); if (v > bestV) { bestV = v; best = k; } } });
  // round, then put the rounding remainder on the biggest turn so the total is exactly ±360°
  const segs = s.map((x, k) => {
    const o = {};
    if (x.name) o.name = x.name;
    if (x.kind === "straight") { if (k === 0 || k === best) o.flex = true; return ["straight", Math.round(x.len * 10) / 10, o]; }
    return ["turn", Math.round(x.deg * 100) / 100, Math.round(x.r * 10) / 10, o];
  });
  const rem = 360 * dir - segs.reduce((a, x) => a + (x[0] === "turn" ? x[1] : 0), 0);
  let big = -1; segs.forEach((x, k) => { if (x[0] === "turn" && (big < 0 || Math.abs(x[1]) > Math.abs(segs[big][1]))) big = k; });
  if (big >= 0) segs[big][1] = Math.round((segs[big][1] + rem) * 100) / 100;
  return segs;
}

function trial(spec) {
  const def = wishDef(spec);
  if (def.errors.length) return { def, errors: def.errors, warnings: [], stats: null };
  setTrack(SLOT, def); useTrack(SLOT, false);
  return { def, ...checkTrack() };
}

/** Jump, item rows, boost pads (no shortcut yet) from the final segment lengths. */
function features(segs, lengths) {
  const n = segs.length, S = (i) => segs[(i + n) % n];
  const isHairpin = (x) => x && x[0] === "turn" && Math.abs(x[1]) >= 150 && x[2] <= 25;
  const straights = segs.map((x, i) => i).filter((i) => segs[i][0] === "straight");
  const f = { pads: [], rows: [] };
  const byLen = straights.filter((i) => i > 0).sort((a, b) => lengths[b] - lengths[a]);
  const jumpSeg = byLen.find((i) => lengths[i] >= 125);
  if (jumpSeg != null) f.jump = [jumpSeg, 25];
  else if (lengths[0] >= 200) f.jump = [0, 95];
  // item rows: start straight + two more straights (≥ 20 m after the corner exit, ≥ 40 m before a hairpin)
  f.rows.push([0, Math.round(Math.max(100, Math.min(140, lengths[0] - 30)))]);
  for (const i of byLen) {
    if (f.rows.length >= 3) break;
    const L = lengths[i]; if (L < 45) continue;
    let m = i === f.jump?.[0] ? Math.min(L - 15, 90) : clamp(L * 0.45, 20, L - 12);
    if (isHairpin(S(i + 1)) && L - m < 40) m = L - 40;
    if (m < 20 || (i === f.jump?.[0] && m < 85)) continue;
    f.rows.push([i, Math.round(m)]);
  }
  // pads: after the start line, then on corner exits of the longer straights
  f.pads.push([0, Math.round(Math.min(110, lengths[0] - 40)), 0]);
  const lats = [1.5, -1.5, 0, 1.5];
  for (const i of byLen) {
    if (f.pads.length >= 5) break;
    if (lengths[i] < 40) continue;
    f.pads.push([i, Math.round(Math.min(18, lengths[i] / 2)), lats[(f.pads.length - 1) % lats.length]]);
  }
  return f;
}

/** A shortcut across the inside of the widest long corner: clear of the road and ≥ 78 % of the road it skips. */
function addShortcut(spec, lengths) {
  const segs = spec.segments;
  const cands = segs.map((x, i) => i).filter((i) => segs[i][0] === "turn" && Math.abs(segs[i][1]) >= 70 && segs[i][2] >= 26).sort((a, b) => segs[b][2] - segs[a][2]);
  let fallback = null;
  for (const k of cands.slice(0, 3)) {
    const arc = lengths[k], sign = Math.sign(segs[k][1]);
    for (const b of [4, 8, 12, 16, 20, 26]) {
      const sc = [k, Math.round(arc * 0.1), k, Math.round(arc * 0.9), sign * b];
      const r = trial({ ...spec, features: { ...spec.features, shortcut: sc } });
      if (r.errors.length || !TRACK.shortcut) continue;
      const ratio = TRACK.shortcut.length / TRACK.shortcut.mainLength;
      if (ratio >= 0.78 && ratio < 0.98) return sc;
      if (ratio >= 0.68 && ratio < 0.98 && !fallback) fallback = sc;
    }
  }
  return fallback;
}

function randomSections(r, names) {
  const dir = r() < 0.5 ? 1 : -1, turns = 5 + Math.floor(r() * 3), hp = Math.floor(r() * turns), sw = (hp + 2 + Math.floor(r() * (turns - 3))) % turns;
  const longAt = Math.floor(r() * turns), s = [{ kind: "straight", len: 220 + r() * 40 }];
  let ni = 0;
  for (let i = 0; i < turns; i++) {
    const opp = i !== hp && i !== sw && r() < 0.35 ? -1 : 1;
    const t = i === hp ? { deg: 165 + r() * 20, r: 16 + r() * 6 } : i === sw ? { deg: 95 + r() * 45, r: 45 + r() * 20 } : { deg: 40 + r() * 60, r: 22 + r() * 18 };
    s.push({ kind: "turn", deg: dir * opp * t.deg, r: t.r, name: names[ni++] || null });
    if (i < turns - 1) s.push({ kind: "straight", len: i === longAt ? 150 + r() * 50 : 30 + r() * 100 });
  }
  return s;
}

/**
 * planWish(raw, { seed }) → { spec, preview, report }.
 * raw: what the LLM returned for the wish — { name, pitch, time, weather, base, colors {hex}, offroad, sections } —
 * plus { kid, by, text } for attribution. Never throws: the worst case is a random layout with the wish's looks.
 */
export function planWish(raw = {}, { seed = 1, tries = 48 } = {}) {
  const t0 = Date.now(), r = mulberry(seed | 0 || 1);
  const colors = {};
  for (const k of ["grass", "grass2", "sand", "dirt", "road", "road2", "kerbA", "kerbB"]) { const c = hexNum(raw.colors?.[k]); if (c != null) colors[k] = c; }
  if (colors.road != null && (lum(colors.road) < 0.12 || lum(colors.road) > 0.62)) colors.road = shade(colors.road, lum(colors.road) < 0.12 ? 2.2 : 0.6);
  if (colors.road != null && colors.road2 == null) colors.road2 = shade(colors.road, 1.06);
  if (colors.grass != null && colors.grass2 == null) colors.grass2 = shade(colors.grass, 0.9);
  const base = {
    v: 1, kid: raw.kid || null, by: String(raw.by || "").slice(0, 24), text: String(raw.text || "").slice(0, 80),
    name: bi(raw.name, 16) || { en: "Wish Track", zh: "心愿赛道" }, pitch: bi(raw.pitch, 60) || null,
    time: WISH_TIMES.includes(raw.time) ? raw.time : "day", weather: WEATHERS.includes(raw.weather) ? raw.weather : "clear",
    base: clamp(num(raw.base, 0) | 0, 0, 2), offroad: ["grass", "sand", "dirt"].includes(raw.offroad) ? raw.offroad : "grass",
    width: clamp(num(raw.width, 14), 12, 16), colors: Object.keys(colors).length ? colors : undefined,
  };
  const secs = readSections(raw.sections);
  const names = secs.filter((x) => x.kind === "turn" && x.name).map((x) => x.name);
  let best = null, tried = 0, fallback = false;
  const consider = (input) => {
    tried++;
    const segs = shape(input); if (!segs) return;
    let res = trial({ ...base, segments: segs, features: {} });
    // aim the lap at ≈ 47 s: rescale the straights from the measured lap (closing the loop changes lengths)
    for (let k = 0; k < 3 && !res.errors.length && Math.abs(res.stats.lap - 47) > 2.5; k++) {
      const L = res.stats.length, st = segs.reduce((a, x, i) => a + (x[0] === "straight" ? res.def.lengths[i] : 0), 0), want = L * (47 / res.stats.lap);
      const f = clamp((want - (L - st)) / Math.max(st, 1), 0.5, 1.8);
      for (const x of segs) if (x[0] === "straight") x[1] = Math.round(clamp(x[1] * f, 25, 320) * 10) / 10;
      segs[0][1] = Math.max(segs[0][1], 190);
      res = trial({ ...base, segments: segs, features: {} });
    }
    if (res.errors.length || res.def.lengths[0] < 160 || res.stats.lap < 43 || res.stats.lap > 52) return;
    const spec = { ...base, segments: segs, features: { ...features(segs, res.def.lengths), kind: base.offroad === "dirt" ? "dirt" : "sand" } };
    const sc = addShortcut(spec, res.def.lengths); if (sc) spec.features.shortcut = sc;
    res = trial(spec);
    if (res.errors.length) return;
    const st = res.stats, score = res.warnings.length + Math.abs(st.lap - 47) / 2 + (st.corners < 5 || st.corners > 9 ? 2 : st.corners < 6 || st.corners > 8 ? 1 : 0) + (st.hairpins ? 0 : 2) + (sc ? 0 : 2);
    if (!best || score < best.score) best = { score, spec, res };
  };
  if (secs.length >= 4) {
    consider(secs);
    for (let t = 1; t < tries && !(best && best.score < 1.5); t++) {
      let v = secs.map((x) => (x.kind === "straight" ? { ...x, len: x.len * (0.7 + r() * 0.6) } : { ...x, deg: x.deg * (0.85 + r() * 0.3), r: x.r * (0.8 + r() * 0.45) }));
      if (t % 3 === 2 && v.length > 4) { const a = 1 + Math.floor(r() * (v.length - 1)), b = 1 + Math.floor(r() * (v.length - 1)); [v[a], v[b]] = [v[b], v[a]]; }
      if (t % 5 === 4) v = v.map((x) => (x.kind === "turn" ? { ...x, deg: -x.deg } : x));
      if (t % 4 === 3 && !v.some((x) => x.kind === "turn" && Math.abs(x.deg) >= 150)) {   // no hairpin: make the biggest corner one
        let b = -1; v.forEach((x, i) => { if (x.kind === "turn" && (b < 0 || Math.abs(x.deg) > Math.abs(v[b].deg))) b = i; });
        if (b >= 0) v[b] = { ...v[b], deg: Math.sign(v[b].deg) * 175, r: 18 };
      }
      consider(v);
    }
  }
  if (!best) {
    fallback = true;
    for (let t = 0; t < 80 && !(best && best.score < 1.5); t++) consider(randomSections(r, names));
  }
  if (!best) return { spec: null, preview: null, report: { ok: false, tries: tried, ms: Date.now() - t0, error: "no valid layout" } };
  setTrack(SLOT, best.res.def); useTrack(SLOT, false);
  const T = TRACK, every = Math.max(1, Math.round(T.main.n / 72)), pts = [];
  for (let i = 0; i < T.main.n; i += every) pts.push([Math.round(T.main.x[i]), Math.round(T.main.z[i])]);
  const sc = [];
  if (T.shortcut) for (let i = 0; i < T.shortcut.n; i += 3) sc.push([Math.round(T.shortcut.x[i]), Math.round(T.shortcut.z[i])]);
  const P = (s) => { const i = Math.floor((((s % 1) + 1) % 1) * T.main.n) % T.main.n; return [Math.round(T.main.x[i]), Math.round(T.main.z[i])]; };
  const runs = cornerRuns();
  const preview = {
    pts, sc, start: P(0), jump: T.jump ? P(T.jump.s) : null,
    sections: (best.res.def.sections || []).map((x) => ({ at: P(T.posS(x.at)), name: x.name })),
    length: best.res.stats.length, lap: best.res.stats.lap, corners: runs.filter((q) => q.deg >= 30).length, hairpins: best.res.stats.hairpins,
  };
  return { spec: best.spec, preview, report: { ok: true, tries: tried, fallback, warnings: best.res.warnings, ms: Date.now() - t0 } };
}
