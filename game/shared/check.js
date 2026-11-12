// Item Kart — track/theme rule check (GDD v1.2 §7.2 / §8). The server runs it at start-up: `errors` stop the game
// (validation fails and says why), `warnings` are logged (server_sim / playtest logs). DO NOT EDIT — fix shared/theme.js.
import { TRACK, rampAlong, useTrack, TRACK_COUNT, SERIES_RACES } from "./track.js";
import { TRACKS, CUP, ROSTER, ITEM_SKINS, MAP_DESIGNED, COLORS } from "./theme.js";
import { EXTRA_KIT_LAYOUTS } from "./kitlayouts.js";
import { BUILD_ERRORS, BUILD_NOTES } from "./build.js";
import { DRIVERS } from "./roster.js";
import { PERSONALITIES, PHYS, ITEMS, KART_CLASSES, TRACK_RULES as TR } from "./tuning.js";
const TIMES = ["day", "sunset", "night"];
// The kit's sample layouts (rounded x, z of their control points): TRACKS[0] is the player's track and must not be one.
const KIT_LAYOUTS = [[[0,0],[0,40],[0,60],[0,80],[0,120],[0,160],[0,200],[0,240],[2,249],[9,256],[17,260],[27,259],[35,253],[39,245],[47,215],[56,185],[64,154],[72,124],[80,109],[93,98],[119,87],[129,79],[134,67],[134,54],[127,27],[126,10],[134,-6],[152,-27],[162,-48],[162,-71],[152,-91],[133,-105],[111,-109],[89,-102],[64,-88],[40,-74],[15,-60],[4,-49],[0,-34]],[[0,0],[0,39],[0,60],[0,79],[0,118],[0,157],[0,196],[0,235],[0,275],[2,284],[9,291],[17,294],[27,293],[35,288],[39,280],[47,250],[56,219],[64,189],[72,159],[81,142],[96,130],[128,115],[139,107],[145,94],[144,80],[135,46],[135,27],[143,10],[169,-20],[181,-45],[181,-73],[169,-97],[147,-114],[119,-119],[93,-111],[67,-96],[41,-81],[15,-66],[4,-55],[0,-40]],[[0,0],[0,36],[0,60],[0,73],[0,109],[0,145],[0,182],[0,218],[0,254],[0,291],[2,300],[9,307],[17,311],[27,310],[35,304],[39,296],[48,262],[57,228],[67,195],[76,161],[85,143],[100,132],[132,117],[143,108],[148,96],[148,82],[139,48],[139,29],[147,12],[163,-7],[179,-26],[192,-51],[192,-79],[179,-103],[157,-120],[130,-125],[103,-117],[74,-100],[44,-83],[15,-66],[4,-55],[0,-40]],[[-94,0],[-29,0],[41,0],[105,0],[140,19],[150,53],[131,80],[91,84],[58,87],[42,91],[35,104],[42,116],[58,120],[94,124],[122,129],[138,133],[145,146],[138,160],[122,164],[77,168],[21,167],[-16,163],[-47,152],[-77,168],[-108,157],[-133,133],[-147,103],[-117,67],[-147,32],[-129,6]],[[0,0],[42,0],[84,0],[125,0],[167,0],[209,0],[250,0],[265,3],[278,10],[289,20],[295,34],[298,49],[298,81],[298,112],[300,124],[306,135],[312,147],[314,158],[314,203],[311,212],[306,218],[299,221],[291,220],[284,217],[279,210],[278,202],[278,152],[275,140],[268,130],[257,123],[245,121],[233,121],[222,119],[211,113],[201,107],[189,105],[151,105],[114,105],[77,105],[40,105],[3,105],[-11,103],[-22,96],[-31,87],[-37,75],[-38,63],[-38,38],[-35,23],[-27,11],[-15,3]],[[0,0],[42,0],[84,0],[125,0],[167,0],[209,0],[250,0],[265,2],[279,7],[291,16],[301,27],[308,41],[311,55],[311,70],[307,85],[300,98],[290,109],[278,117],[264,122],[249,124],[203,124],[158,124],[113,124],[105,122],[99,117],[97,110],[97,102],[101,96],[107,91],[114,90],[169,90],[177,88],[183,83],[185,76],[185,68],[181,62],[175,57],[168,56],[138,56],[127,54],[119,49],[100,33],[91,28],[81,27],[70,29],[62,34],[43,49],[34,55],[24,56],[-1,56],[-13,53],[-23,44],[-28,34],[-27,21],[-22,10],[-12,2]],[[0,0],[0,39],[0,60],[0,78],[0,117],[0,156],[0,195],[0,234],[0,273],[0,312],[0,351],[-2,360],[-9,366],[-18,369],[-27,366],[-34,360],[-36,351],[-36,317],[-36,283],[-36,249],[-36,216],[-41,196],[-56,181],[-80,167],[-104,153],[-114,143],[-118,129],[-114,115],[-100,91],[-86,68],[-80,45],[-86,23],[-106,-12],[-113,-37],[-106,-62],[-88,-80],[-63,-87],[-38,-80],[-16,-68],[-4,-56],[0,-40]]];   // the kit's TRACKS[0] (R3 and older), its old raw layouts, the README example
/** Share of a's control points lying within 4 m of b's (1 = same layout). */
function sameLayout(a, b) {
  if (!a || !b || !a.length) return 0;
  let hit = 0; for (const p of a) if (b.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 4)) hit++;
  return hit / a.length;
}

const CURVE = 0.012;      // |curvature| above this (radius < ~83 m) counts as "in a corner"
/** Corner runs along the main loop: { i0, i1 (sample indices), turn (rad), minR, len } */
export function cornerRuns() {
  const t = TRACK.main, n = t.n;
  let start = 0; for (let i = 0; i < n; i++) if (Math.abs(t.k[i]) <= CURVE) { start = i; break; }
  const runs = []; let cur = null, gap = 0;
  for (let q = 0; q <= n; q++) {
    const i = (start + q) % n, c = Math.abs(t.k[i]) > CURVE && q < n;
    if (c) { if (!cur) cur = { i0: i, i1: i, turn: 0, kmax: 0, len: 0 }; cur.i1 = i; cur.turn += Math.abs(t.k[i]) * t.step; cur.kmax = Math.max(cur.kmax, Math.abs(t.k[i])); cur.len += t.step; gap = 0; }
    else if (cur) { gap += t.step; if (gap > 12 || q >= n) { runs.push(cur); cur = null; gap = 0; } }
  }
  return runs.map((r) => ({ ...r, minR: 1 / Math.max(r.kmax, 1e-6), deg: (r.turn * 180) / Math.PI }));
}
const inRun = (r, i, n) => (r.i0 <= r.i1 ? i >= r.i0 && i <= r.i1 : i >= r.i0 || i <= r.i1);

/** Rules for the track in use (useTrack). */
export function checkTrack() {
  const errors = [], warnings = [];
  const t = TRACK.main, L = TRACK.L, n = t.n, D = TRACK.def;
  const CONTROL_POINTS = D.points || [], SHORTCUT = D.shortcut || null, JUMP = D.jump || null, PADS = D.pads || [], ITEM_ROWS = D.itemRows || [];
  if (CONTROL_POINTS.length < 6) errors.push(`only ${CONTROL_POINTS.length} control points — a lap needs at least 6`);
  if (CONTROL_POINTS.some((p) => p.length < 4 || p.some((v) => typeof v !== "number" || !isFinite(v)))) errors.push("every control point must be [x, z, width, height] numbers");
  // estimated lap time of a good driver: full speed on straights, corner speed limited by the curvature
  const sampleTime = new Float64Array(n);
  let lapTime = 0;
  for (let i = 0; i < n; i++) {
    let kmax = 0; for (let d = -3; d <= 3; d++) kmax = Math.max(kmax, Math.abs(t.k[(i + d + n) % n]));
    sampleTime[i] = t.step / Math.min(PHYS.maxSpeed * 0.92, kmax > 1e-4 ? Math.sqrt(22 / kmax) : 99);
    lapTime += sampleTime[i];
  }
  const [lo, hi] = TR.lap;
  if (L < 400 || L > 1600 || lapTime < TR.lapHard[0] || lapTime > TR.lapHard[1]) errors.push(`estimated lap ${lapTime.toFixed(0)} s (${L.toFixed(0)} m) — far outside the ${lo}-${hi} s lap (Mario Kart 8 pace, about 0.8-0.9 km)`);
  else if (lapTime < lo || lapTime > hi) warnings.push(`estimated lap ${lapTime.toFixed(0)} s (${L.toFixed(0)} m) — aim for ${lo}-${hi} s (Mario Kart 8 pace): ${lapTime < lo ? "lengthen the track or add corners" : "shorten it or open the corners"}`);
  CONTROL_POINTS.forEach((p, i) => {
    if (p[2] < 8 || p[2] > 24) errors.push(`control point ${i}: width ${p[2]} m (allowed 12-16 m, hard limit 8-24)`);
    else if (p[2] < 12 || p[2] > 16) warnings.push(`control point ${i}: width ${p[2]} m — aim for 12-16 m`);
  });
  // the road must never cross or touch another part of itself
  const minGap = 40 / t.step;
  let overlap = null;
  for (let i = 0; i < n && !overlap; i += 2) for (let j = i + 2; j < n; j += 2) {
    const di = Math.min(j - i, n - (j - i)); if (di < minGap) continue;
    const d = Math.hypot(t.x[i] - t.x[j], t.z[i] - t.z[j]);
    if (d < (t.w[i] + t.w[j]) / 2 + 3) { overlap = [i, j]; break; }
  }
  if (overlap) errors.push(`the track crosses or touches itself near (${t.x[overlap[0]].toFixed(0)}, ${t.z[overlap[0]].toFixed(0)}) and (${t.x[overlap[1]].toFixed(0)}, ${t.z[overlap[1]].toFixed(0)}) — keep ≥ 3 m of grass between road sections`);
  let steep = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; steep = Math.max(steep, Math.abs(t.y[j] - t.y[i]) / t.step); }
  if (steep > 0.2) errors.push(`slope ${(steep * 100).toFixed(0)} % — keep height changes gentle (≤ 12 %)`);
  else if (steep > 0.12) warnings.push(`slope ${(steep * 100).toFixed(0)} % — aim for ≤ 12 %`);
  // corners (TRACK_RULES): count, at least one hairpin and one long sweeper, and DRIFT WINDOWS like Mario Kart 8 —
  // at least one corner long enough for the third mini-turbo and two for the second
  const runs = cornerRuns(), corners = runs.filter((r) => r.deg >= 30);
  if (corners.length < TR.corners[0] || corners.length > TR.corners[1]) warnings.push(`${corners.length} corners — aim for ${TR.corners[0]}-${TR.corners[1]} (turns closer than 12 m count as one)`);
  const tiers = PHYS.driftTiers || [0.83, 2.2, 3.67];
  for (const r of corners) { let s = 0; for (let q = r.i0; ; q = (q + 1) % n) { s += sampleTime[q]; if (q === r.i1) break; } r.window = s + 2 * TR.driftLead; }
  const purple = corners.filter((r) => r.window >= tiers[2]).length, orange = corners.filter((r) => r.window >= tiers[1]).length;
  if (purple < TR.purpleCorners) warnings.push(`no corner allows the third drift tier (needs a ${tiers[2]} s drift; longest corner ${Math.max(0, ...corners.map((r) => r.window)).toFixed(1)} s) — make one long sweeper (≥ 120° at radius ≥ 40 m, or a chain of bends that can be drifted in one go)`);
  if (orange < TR.orangeCorners) warnings.push(`only ${orange} corner(s) allow the second drift tier (${tiers[1]} s) — aim for ≥ ${TR.orangeCorners}`);
  const hairpins = runs.filter((r) => r.deg >= 150 && r.minR <= 25);
  if (!hairpins.length) warnings.push("no hairpin — add one tight turn of ≥ 150° (radius ≤ 25 m)");
  if (!runs.some((r) => r.deg >= 70 && r.len / Math.max(r.turn, 1e-3) >= 35)) warnings.push("no long sweeper — add one wide bend of ≥ 70° with a radius ≥ 35 m");
  let longest = 0, curLen = 0;
  for (let q = 0; q < 2 * n; q++) { const i = q % n; if (Math.abs(t.k[i]) < 1 / 150) { curLen += t.step; longest = Math.max(longest, Math.min(curLen, L)); } else curLen = 0; }
  if (longest < TR.straight) warnings.push(`longest straight ${longest.toFixed(0)} m — add one ≥ ${TR.straight} m straight for overtaking`);
  if (!SHORTCUT) warnings.push("no SHORTCUT — the GDD asks for exactly one");
  else {
    const S = TRACK.shortcut;
    if (!(S.span > 0.02 && S.span < 0.4)) errors.push("SHORTCUT.from/to: `to` must come after `from` in driving direction and skip less than 40 % of the lap");
    if (S.length >= S.mainLength) warnings.push(`the shortcut (${S.length.toFixed(0)} m) is not shorter than the road it skips (${S.mainLength.toFixed(0)} m)`);
    else if (S.length < 0.78 * S.mainLength) warnings.push(`the shortcut is only ${Math.round((100 * S.length) / S.mainLength)} % of the road it skips — on ${S.kind} it then pays off even without a boost: make it ≥ 78 % (longer path / bulge, or skip less road)`);
    for (let i = 3; i < S.n - 3; i++) {
      for (let j = 0; j < n; j += 2) {
        const s = j / n, nearEnds = Math.abs(((s - S.sA + 1.5) % 1) - 0.5) * L < 25 || Math.abs(((s - S.sB + 1.5) % 1) - 0.5) * L < 25;
        if (nearEnds) continue;
        if (Math.hypot(S.x[i] - t.x[j], S.z[i] - t.z[j]) < (S.w[i] + t.w[j]) / 2 + 2) { errors.push(`the shortcut touches the main road near (${S.x[i].toFixed(0)}, ${S.z[i].toFixed(0)}) — move its points further away`); i = S.n; break; }
      }
    }
  }
  if (!JUMP) warnings.push("no JUMP — the GDD asks for one jump per track");
  else {
    if (JUMP.height > 3 || JUMP.length < 6) warnings.push("JUMP: keep height ≤ 3 m and length ≥ 6 m");
    // landing zone: from the lip, ≥ 85 m without a corner (≈ 25 m of flight + 60 m of straight)
    const lip = Math.floor(((TRACK.jump.s + TRACK.jump.length / L) % 1) * n);
    let clear = 0; for (let d = 0; d < n; d++) { if (Math.abs(t.k[(lip + d) % n]) > CURVE) break; clear += t.step; }
    if (clear < 85) warnings.push(`only ${clear.toFixed(0)} m of straight after the jump lip — keep ≥ 85 m (flight + 60 m landing straight)`);
  }
  if (PADS.length < 4 || PADS.length > 6) warnings.push(`${PADS.length} boost pads — aim for 4-6`);
  TRACK.pads.forEach((p, i) => { if (Math.abs(t.k[Math.floor(p.s * n) % n]) > 0.025) warnings.push(`boost pad ${i} sits in a corner — put pads on corner exits and straights`); });
  if (ITEM_ROWS.length < TR.itemRows[0] || ITEM_ROWS.length > TR.itemRows[1]) warnings.push(`${ITEM_ROWS.length} item rows — aim for ${TR.itemRows[0]}-${TR.itemRows[1]} (Mario Kart 8: an item set about every quarter lap)`);
  const rowS = [...new Set(TRACK.boxes.map((b) => b.s))];
  const sorted = [...rowS].sort((a, b) => a - b);
  sorted.forEach((s, r) => { const next = sorted[(r + 1) % sorted.length], gap = ((next - s + 1) % 1) || 1; if (sorted.length > 1 && gap < TR.itemGap) warnings.push(`item rows at ${(s * L).toFixed(0)} m and ${(next * L).toFixed(0)} m are only ${(gap * L).toFixed(0)} m apart — spread them over the lap (≥ ${(TR.itemGap * L).toFixed(0)} m)`); });
  rowS.forEach((s, r) => {
    const i = Math.floor(s * n) % n;
    if (runs.some((run) => inRun(run, i, n))) warnings.push(`item row ${r} sits inside a corner — put it ≥ 20 m after a corner exit`);
    for (const h of hairpins) { const ahead = ((h.i0 - i + n) % n) * t.step; if (ahead > 0 && ahead < 40) warnings.push(`item row ${r} is ${ahead.toFixed(0)} m before a hairpin — keep ≥ 40 m`); }
  });
  // SuperTuxKart track rule (R3): the player must always see where the road is — road vs off-road brightness contrast
  const C = { ...COLORS, ...(D.colors || {}) }, lum = (h) => { const c = [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const offKinds = [...new Set([TRACK.offroadKind || "grass", ...((D.offroad?.zones || []).map((z) => z.kind))])].filter((k) => C[k] != null);
  for (const k of offKinds) { const a = lum(C.road), b = lum(C[k]), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (ratio < 1.6) warnings.push(`road and ${k} colours are too close (contrast ${ratio.toFixed(2)}:1) — make the road clearly darker or lighter than the ${k} (aim ≥ 1.6:1)`); }
  return { errors, warnings, stats: { length: Math.round(L), lap: Math.round(lapTime), corners: corners.length, hairpins: hairpins.length, purple, orange, windows: corners.map((r) => +r.window.toFixed(1)), straight: Math.round(longest), shortcut: TRACK.shortcut ? Math.round(TRACK.shortcut.length) : 0 } };
}

/** Roster, kart classes, item skins, cup. */
export function checkTheme() {
  const errors = [], warnings = [];
  if (!Array.isArray(TRACKS) || !TRACKS.length) errors.push("TRACKS needs at least one track");
  if (TRACKS.length < 3) warnings.push(`${TRACKS.length} track(s) in TRACKS — the GDD asks for 3 layouts per cup`);
  (CUP || []).forEach((c, i) => { if (!Number.isInteger(c.track) || !TRACKS[c.track]) errors.push(`CUP[${i}].track ${c.track} is not an index of TRACKS`); });
  TRACKS.forEach((d, i) => { if (!d.name || !d.name.en || !d.name.zh) errors.push(`TRACKS[${i}].name needs en + zh`); if (d.time && !TIMES.includes(d.time)) errors.push(`TRACKS[${i}].time "${d.time}" — use ${TIMES.join(" | ")}`); });
  // roster: 4 karts × 2 drivers, unique names
  if (!Array.isArray(ROSTER) || !ROSTER.length) errors.push("ROSTER needs at least the hero kart");
  ROSTER.forEach((k, i) => { if (!Array.isArray(k.drivers) || k.drivers.length !== 2) errors.push(`ROSTER[${i}].drivers needs exactly 2 drivers (main + co-driver)`); });
  if (ROSTER.length !== 4) warnings.push(`${ROSTER.length} karts in ROSTER — the GDD asks for 4 (8 drivers)`);
  const names = new Set();
  DRIVERS.forEach((d, i) => {
    if (!d.name || d.name.length > 12) warnings.push(`driver ${i} name must be 1-12 characters`);
    if (names.has(d.name)) errors.push(`driver name "${d.name}" is used twice — every driver needs a unique name`);
    names.add(d.name);
    if (!d.slogan || (d.slogan.en || "").length > 30) warnings.push(`driver ${d.name}: slogan.en must be ≤ 30 characters`);
    if (!PERSONALITIES[d.personality]) errors.push(`driver ${d.name}: personality "${d.personality}" — use aggressive | steady | defensive | opportunist`);
    if (typeof d.color !== "number") errors.push(`driver ${d.name}: color must be a number like 0xff4d4d`);
  });
  for (const k of ITEMS.kinds) if (!ITEM_SKINS[k] || !ITEM_SKINS[k].en || !ITEM_SKINS[k].zh) errors.push(`ITEM_SKINS.${k} needs en + zh names`);
  ROSTER.forEach((k, i) => { if (!KART_CLASSES[k.class]) errors.push(`ROSTER[${i}].class "${k.class}" — use light | medium | heavy`); });
  // TRACKS[0] is the player's track: once the map is declared designed it must be a new layout
  const t0 = TRACKS[0] && TRACKS[0].points;
  if (MAP_DESIGNED && t0) {
    if ([...KIT_LAYOUTS, ...EXTRA_KIT_LAYOUTS].some((k) => sameLayout(t0, k) >= 0.6)) errors.push("TRACKS[0] is still a kit sample layout — it is the player's track: write it from their wishes as segments with buildTrack (see the comment above TRACKS in shared/theme.js); keep TRACKS[1] and [2] as ready layouts");
    else for (let i = 1; i < TRACKS.length; i++) if (sameLayout(t0, TRACKS[i].points) >= 0.6) errors.push(`TRACKS[0] repeats the layout of TRACKS[${i}] — the player's track needs its own layout (buildTrack)`);
  }
  const cls = new Set(ROSTER.map((k) => k.class));
  if (cls.size < 3) warnings.push("use at least 3 different kart classes in ROSTER (sport, truck, bike, offroad, or light / medium / heavy) so the choice matters");
  return { errors, warnings };
}

/** Every track layout of the cup + the theme. Errors stop the game. stats: one entry per track. */
export function checkAll() {
  const errors = [], warnings = [], stats = [];
  const keep = { index: TRACK.index, mirror: TRACK.mirror };
  for (let i = 0; i < TRACK_COUNT; i++) {
    useTrack(i, false);
    const r = checkTrack(), tag = `track ${i} (${TRACKS[i].name?.en || "?"})`;
    errors.push(...r.errors.map((e) => `${tag}: ${e}`)); warnings.push(...r.warnings.map((w) => `${tag}: ${w}`)); stats.push({ track: i, ...r.stats });
  }
  useTrack(keep.index, keep.mirror);
  errors.push(...new Set(BUILD_ERRORS)); warnings.push(...new Set(BUILD_NOTES));
  const th = checkTheme();
  errors.push(...th.errors); warnings.push(...th.warnings);
  return { errors, warnings, stats, races: SERIES_RACES };
}
void rampAlong;
