// Item Kart — authoritative simulation: race flow (4-race series), driver picks, ranking, karts, items and bots.
// DO NOT EDIT unless you add a mechanic on purpose: the theme lives in shared/theme.js, numbers in shared/tuning.js.
import { TICK_RATE, PHYS_SUBSTEPS, MAX_KARTS, RACE, PHYS, KART_CLASSES, BOTS } from "../shared/tuning.js";
import { ROSTER, TRACKS } from "../shared/theme.js";
import { TRACK, locate, progressDelta, rampAlong, useTrack, cupEntry, SERIES_RACES, setTrack, TRACK_COUNT } from "../shared/track.js";
import { wishDef } from "../shared/wish.js";
import { DRIVERS, HUMAN_PREF, BOT_PREF } from "../shared/roster.js";
import { checkAll } from "../shared/check.js";
import { setTune, getTune, applyTune, tuneOverrides, TUNE_DEFAULTS } from "../shared/tune.js";
import { useSolids } from "./solids.js";
import { readControls, stepKart, collideAll, giveBoost, slipstream } from "./physics.js";
import { createItems } from "./items.js";
import { createBots } from "./bots.js";
import * as TUNING from "../shared/tuning.js";
// 11/10 f: impact simulation hook (scripts/sim-impact.mjs): SIM_SET = {"PHYS.maxSpeed": 30, "ITEMS.bombRadius": 10,
// "KART_CLASSES.loco.steam": 0.2, "PHYS.driftBoost": "*1.3"} — set (or scale with "*k") any tuning value before the cup.
if (typeof process !== "undefined" && process.env?.SIM_SET) {
  try {
    for (const [path, v] of Object.entries(JSON.parse(process.env.SIM_SET))) {
      const keys = path.split("."), last = keys.pop(); let o = TUNING; for (const k of keys) o = o?.[k];
      if (!o || (typeof v === "string" && !(last in o))) { console.error(`[sim] unknown ${path}`); continue; }
      const scale = typeof v === "string" && v.startsWith("*") ? +v.slice(1) : null;
      o[last] = scale == null ? v : Array.isArray(o[last]) ? o[last].map((x) => x * scale) : o[last] * scale;
    }
  } catch (e) { console.error("[sim] bad SIM_SET", e.message); }
}

export const config = {
  tickRate: TICK_RATE, minPlayers: 1, maxPlayers: MAX_KARTS, botFill: true, teams: 0,
  // Platform match flow (ENGINE.md): one match = one series (the CUP in shared/theme.js). A human joining mid-race
  // watches from the pit camera and gets a kart at the next race of the series.
  match: { teams: 0, minPlayers: 1, joinInProgress: "nextRound", autoStart: false, gameUi: { lobby: true, results: true } },   // driver select + podium / race card are drawn by the game
};
const ITEM_CODE = { boost: 1, shot: 2, trap: 3, shield: 4, rush: 5, tri: 6, duo: 7, homing: 8, bomb: 9, mega: 10, ink: 11, ghost: 12, zap: 13 };
// flag bits of entities[id].f (decoded by client/game.js)
const F = { driftL: 1, driftR: 2, boost: 4, air: 8, fin: 16, roll: 32, shield: 64, spin: 128, sc: 256, rush: 512, trick: 1024, slip: 2048, draft: 4096, away: 8192, rail: 16384, wet: 32768, mega: 65536, ink: 131072, ghost: 262144, small: 524288 };

/** Garage bolt-on parts (card.parts, ≤ 3): small additive bonuses on the kart class (optimization plan D). */
export function withParts(cls, parts) {
  if (!Array.isArray(parts) || !parts.length) return cls;
  const c = { ...cls, boostTime: cls.boostTime ?? 1 };
  for (const p of parts.slice(0, 3)) {
    if (!p || typeof p !== "object") continue;
    for (const key of ["maxSpeed", "accel", "steer", "offroad", "weight", "boostTime"]) {
      const v = Number(p[key]); if (!Number.isFinite(v)) continue;
      c[key] = (c[key] ?? 1) * (1 + Math.max(-0.3, Math.min(0.3, v)));
    }
  }
  return c;
}

export function createGame(api) {
  // the game's saved feel tune (data/games/<id>/tune.json, written from the tuner's "save") applies to every room
  { const saved = api.room()?.tune; if (saved && typeof saved === "object") { const k = applyTune(saved); if (k.length) api.log(`saved tune applied: ${k.join(", ")}`); } }
  const report = checkAll();
  if (report.errors.length) throw new Error("track check failed (fix shared/theme.js):\n- " + report.errors.join("\n- "));
  for (const w of report.warnings) api.warn(`track check: ${w}`);
  for (const st of report.stats) api.log(`track ${st.track}: ${st.length} m, ~${st.lap} s lap, ${st.corners} corners, ${st.hairpins} hairpin(s), straight ${st.straight} m, shortcut ${st.shortcut} m`);

  let L = TRACK.L, resultsSent = 0, resultsTick = 0;
  const N = RACE.checkpoints;
  let cup = cupEntry(1);   // { track, mirror, time } of the current race (GDD v1.2: a cup of 4 races on 3 tracks)
  /** Switches the world to the cup entry of race n: every shared query (locate, trackPoint…) follows. */
  function loadTrack(n) { cup = plan?.[n - 1] ?? cupEntry(n); useTrack(cup.track, cup.mirror); useSolids(cup.track, cup.mirror); L = TRACK.L; items.reset(); for (const id in karts) karts[id].ai = null; }

  // ---- Wish Cup (GDD v1.3): humans who built a kart in the garage drive it (class + paint from its card) and their
  // track wishes become races — races 1, 3, 2, 4 of the cup in join order — registered at TRACK_COUNT + j on the
  // server and (from the card ids in the snapshot, `race.wk`) on every client.
  const WISH_SLOTS = [0, 2, 1, 3].filter((i) => i < SERIES_RACES);
  let plan = null, wishes = [];
  const wishKarts = () => list().filter((k) => !k.isBot && k.card?.track?.segments).sort((a, b) => a.joinSeq - b.joinSeq).slice(0, WISH_SLOTS.length);
  function collectWishes() {
    wishes = [];
    for (const k of wishKarts()) {
      let def = null;
      try { def = wishDef(k.card.track); } catch (e) { api.warn(`wish track ${k.card.kid}: ${e.message}`); }
      if (!def || def.errors.length) { if (def) api.warn(`wish track ${k.card.kid}: ${def.errors.join("; ")}`); continue; }
      const index = TRACK_COUNT + wishes.length;
      setTrack(index, def); useSolids("wish" + index, false);
      wishes.push({ kid: k.card.kid, by: k.card.by || k.pname, text: k.card.track.text || "", index, time: def.time });
    }
    plan = Array.from({ length: SERIES_RACES }, (_, i) => cupEntry(i + 1));
    wishes.forEach((w, j) => { plan[WISH_SLOTS[j]] = { track: w.index, mirror: false, time: w.time, wish: { kid: w.kid, by: w.by, text: w.text } }; });
    if (wishes.length) api.log(`wish cup: ${wishes.map((w, j) => `race ${WISH_SLOTS[j] + 1} = ${w.by}'s wish (${TRACKS[w.index].name?.en})`).join(", ")}`);
  }
  const karts = {}, waiting = {}, picks = {};   // picks: player id → driver index chosen in the lobby
  const race = { state: "lobby", t: 0, number: 0, cutoff: null, results: null, standings: null, rematch: new Set(), llc: 0, noItems: false };
  const items = createItems(api);
  items.bindList(() => list());
  const bots = createBots(api);
  const ctrl = {}, env = { frozen: false, event: (e) => api.event(e) }, holds = new Map();
  let joinSeq = 0, finishedCount = 0, lastOrder = null, finalLapRanks = null;
  api.setState("lobby");

  const list = () => Object.values(karts);
  const passedCount = (k) => (k.cp === 0 ? (k.lap >= 1 ? N : 0) : k.cp);
  const newStats = () => ({ drifts: 0, purples: 0, hits: 0, items: 0, stun: 0, tricks: 0 });

  // ---- karts ----
  function makeKart(p) {
    const k = {
      id: p.id, name: p.name, pname: p.name, isBot: p.isBot, joinSeq: joinSeq++, slot: 0, drv: 0, personality: "steady",
      x: 0, y: 0, z: 0, yaw: 0, speed: 0, vx: 0, vz: 0, vy: 0, air: false, airT: 0, trick: false, steer: 0, slip: 0, drift: 0, driftT: 0, dtier: 0, driftHeld: false, driftLock: false,
      boostT: 0, boostMul: 1, padT: 0, bumpT: 0, ctrlT: 0, resetT: 0, spinT: 0, slipT: 0, rushT: 0, shieldT: 0, hitGrace: 0, stunTotal: 0, draftT: 0, draftCd: 0, drafting: false,
      item: null, rollT: 0, rollItem: null, usePrev: false, throttleAt: null, surf: 0, onShortcut: false, credit: true, prevAlong: Infinity,
      s: 0, sPrev: 0, lat: 0, w: 14, cur: {}, points: 0, racePts: 0, speedMul: 1, rubber: 1, ai: null, stats: newStats(), away: false,
      card: !p.isBot && p.meta?.kart && typeof p.meta.kart.kid === "string" ? p.meta.kart : null,   // Wish Cup garage card
    };
    resetLap(k);
    return k;
  }
  function resetLap(k) { k.lap = 0; k.cp = 0; k.lapStart = 0; k.lastLap = null; k.bestLap = null; k.finished = false; k.finishTime = null; k.rank = 0; k.prog = 0; k.stunTotal = 0; k.stats = newStats(); }
  function placeOnGrid(k, slot) {
    const g = TRACK.grid[slot % MAX_KARTS];
    Object.assign(k, { x: g.x, y: g.y, z: g.z, yaw: g.yaw, speed: 0, vx: 0, vz: 0, vy: 0, air: false, airT: 0, trick: false, rail: null, fly: null, flyCd: 0, ringCd: 0, wet: false, megaT: 0, inkT: 0, ghostT: 0, zapT: 0, steer: 0, slip: 0, drift: 0, driftT: 0, dtier: 0, boostT: 0, boostMul: 1, resetT: 0, spinT: 0, slipT: 0, rushT: 0, ctrlT: 0, shieldT: 0, hitGrace: 0, item: null, rollT: 0, rollItem: null, throttleAt: null, thrPrev: false, draftT: 0, draftCd: 0 });
    locate(k.x, k.z, k.cur); k.s = k.sPrev = k.cur.s; k.lat = k.cur.lateral; k.w = k.cur.w; k.prevAlong = rampAlong(k.s);
    k.px = null; k.offTravel = 0;
    k.ai = null;
  }
  /** Drivers: humans keep their lobby pick when it is free, otherwise the first free driver of HUMAN_PREF; bots take the
   *  free drivers in BOT_PREF order. 8 drivers, never twice (GDD §8). */
  function assignDrivers() {
    const ks = list().sort((a, b) => a.joinSeq - b.joinSeq), taken = new Set();
    for (const k of ks) if (!k.isBot && picks[k.id] != null && !taken.has(picks[k.id]) && DRIVERS[picks[k.id]]) { k.drv = picks[k.id]; taken.add(k.drv); k.picked = true; } else k.picked = false;
    for (const k of ks) if (!k.isBot && !k.picked) { const d = HUMAN_PREF.find((i) => !taken.has(i)) ?? 0; k.drv = d; taken.add(d); }
    for (const k of ks) if (k.isBot) { const d = BOT_PREF.find((i) => !taken.has(i)) ?? (k.joinSeq % DRIVERS.length); k.drv = d; taken.add(d); }
    for (const k of ks) { const D = DRIVERS[k.drv] || DRIVERS[0]; k.personality = D.personality; k.name = k.isBot ? D.name : k.pname; k.cls = withParts(KART_CLASSES[k.card?.class] || KART_CLASSES[ROSTER[D.kart]?.class] || KART_CLASSES.medium, k.card?.parts); }
  }

  // ---- race flow ----
  function startSeries() {
    for (const id in waiting) { karts[id] = makeKart(waiting[id]); delete waiting[id]; }
    collectWishes();
    bots.setDifficulty(api.room().difficulty);
    race.number = 0; race.standings = null; race.rematch.clear(); lastOrder = null;
    for (const k of list()) k.points = 0;
    startRace();
  }
  function startRace() {
    for (const id in waiting) { karts[id] = makeKart(waiting[id]); delete waiting[id]; }
    assignDrivers();
    race.number++; race.state = "countdown"; race.t = RACE.countdown; race.cutoff = null; race.results = null; race.llc = 0; finishedCount = 0; finalLapRanks = null;
    loadTrack(race.number);
    items.state.newbie = race.number <= BOTS.newbieRaces;   // newcomer protection (tuning BOTS.newbieRaces)
    // grid: race 1 by join order; then the reverse of the previous results (the winner starts last) — GDD §9
    let ks = list().sort((a, b) => a.joinSeq - b.joinSeq);
    if (lastOrder) ks = ks.sort((a, b) => (lastOrder.indexOf(b.id) + 1 || 99) - (lastOrder.indexOf(a.id) + 1 || 99));
    ks.forEach((k, i) => { k.slot = i; resetLap(k); placeOnGrid(k, i); k.racePts = 0; });
    api.setState("playing");
    api.event({ t: "race", state: "countdown", number: race.number, total: SERIES_RACES, trk: cup.track, mir: cup.mirror ? 1 : 0, tod: cup.time, ...(cup.wish ? { wish: cup.wish } : {}) });
    api.event({ t: "countdown", n: RACE.countdown });
  }
  function toLobby() {
    for (const id in waiting) { karts[id] = makeKart(waiting[id]); delete waiting[id]; }
    assignDrivers();
    race.state = "lobby"; race.t = 0; race.number = 0; race.cutoff = null; race.results = null; race.standings = null; race.rematch.clear(); finishedCount = 0; lastOrder = null;
    plan = null;
    items.reset();
    list().sort((a, b) => a.joinSeq - b.joinSeq).forEach((k, i) => { k.slot = i; resetLap(k); placeOnGrid(k, i); k.points = 0; });
    api.setState("lobby");
  }
  function finishKart(k) {
    k.finished = true; k.finishTime = race.t; k.rank = ++finishedCount;
    if (race.cutoff == null) race.cutoff = RACE.cutoff;
    api.event({ t: "finish", id: k.id, name: k.name, rank: k.rank, time: +race.t.toFixed(2) });
  }
  function standings() {
    return list().map((k) => ({ id: k.id, name: k.name, isBot: k.isBot, drv: k.drv, points: k.points }))
      .sort((a, b) => b.points - a.points).map((r, i) => ({ ...r, rank: i + 1 }));
  }
  function endRace() {
    if (race.state !== "racing" && race.state !== "countdown") return;
    computeRanks();
    const ks = list().sort((a, b) => a.rank - b.rank);
    for (const k of ks) { k.racePts = RACE.points[Math.min(k.rank, RACE.points.length) - 1] ?? 0; k.points += k.racePts; }
    if (finalLapRanks) race.llc = ks.filter((k) => finalLapRanks[k.id] != null && finalLapRanks[k.id] !== k.rank).length;
    lastOrder = ks.map((k) => k.id);
    race.results = ks.map((k) => ({ id: k.id, name: k.name, isBot: k.isBot, drv: k.drv, rank: k.rank, finished: k.finished, time: k.finished ? +k.finishTime.toFixed(2) : null, bestLap: k.bestLap == null ? null : +k.bestLap.toFixed(2), pts: k.racePts, points: k.points, st: k.stats }));
    race.standings = standings();
    race.cutoff = null;
    if (race.number < SERIES_RACES) {
      race.state = "between"; race.t = RACE.between;
      api.event({ t: "race", state: "between", number: race.number, winner: ks[0]?.name ?? null, llc: race.llc });
    } else finalize();
  }
  function finalize() {
    if (race.state === "final") return;
    if (!race.standings) race.standings = standings();
    race.state = "final"; race.t = 0; race.rematch.clear();
    const top = race.standings[0];
    api.event({ t: "race", state: "final", number: race.number, winner: top?.name ?? null, llc: race.llc });
    api.end({ winner: top ? { id: top.id, name: top.name } : null, standings: race.standings });
  }
  function computeRanks() {
    const ranked = list();
    for (const k of ranked) {
      const lastCpS = ((((k.cp - 1) % N) + N) % N) / N;
      const d = Math.min((k.s - lastCpS + 1) % 1, 2 / N);
      k.prog = (k.lap - 1) * L + passedCount(k) * (L / N) + d * L;
    }
    ranked.sort((a, b) => (a.finished !== b.finished ? (a.finished ? -1 : 1) : a.finished ? a.finishTime - b.finishTime : b.prog - a.prog));
    ranked.forEach((k, i) => { if (!k.finished) k.rank = i + 1; });
  }
  // Checkpoints count from the last spot the kart was credited on the course. A kart that leaves it (spun into the
  // grass, cut wide, reset with R) gets the checkpoints it passed meanwhile once it is back, as long as it really drove
  // that far (no credit for cutting across the infield). Before, a checkpoint crossed off the course was simply lost
  // and the lap only counted one full lap later — humans fell a lap behind the bots, who never leave the road.
  function advanceProgress(k) {
    const step = k.px == null ? 0 : Math.hypot(k.x - k.px, k.z - k.pz); k.px = k.x; k.pz = k.z;
    if (!k.credit) { k.offTravel = (k.offTravel || 0) + Math.min(step, 5); return; }
    const d = progressDelta(k.sPrev, k.s), from = k.sPrev, off = k.offTravel || 0;
    k.sPrev = k.s; k.offTravel = 0;
    const limit = off > 0 ? Math.min(0.25, (off * 1.3 + 25) / L) : 0.05;
    if (d <= 0 || d > limit) return;
    for (let pass = 0; pass < 3; pass++) {
    const next = k.cp % N, target = next / N;
    if ((target - from + 1) % 1 > d) return;
    if (next === 0) {
      if (k.lap >= 1) {
        const lapTime = race.t - k.lapStart;
        k.lastLap = lapTime; if (k.bestLap == null || lapTime < k.bestLap) k.bestLap = lapTime;
        api.event({ t: "lap", id: k.id, name: k.name, lap: k.lap, time: +lapTime.toFixed(2), best: +k.bestLap.toFixed(2) });
        if (!k.isBot && lapTime > 5) api.record?.({ kind: "lap", name: k.pname || k.name, time: +lapTime.toFixed(2), track: (TRACKS[cup.track]?.name?.zh || TRACKS[cup.track]?.name?.en || "T" + cup.track) + (cup.mirror ? " (镜像)" : ""), trk: cup.track, mirror: !!cup.mirror, noItems: !!race.noItems, cls: k.card?.class || ROSTER[(DRIVERS[k.drv] || DRIVERS[0]).kart]?.class || null, kid: k.card?.kid || null, kart: k.card ? (k.card.name?.zh || k.card.name?.en || null) : (DRIVERS[k.drv] || DRIVERS[0]).name || null });
      }
      k.lap++; k.lapStart = race.t;
      if (k.lap === RACE.laps && !finalLapRanks) { finalLapRanks = {}; for (const o of list()) finalLapRanks[o.id] = o.rank; } // leader starts the final lap
      if (k.lap > RACE.laps && !k.finished) finishKart(k);
    }
    k.cp = (next + 1) % N;
    }
  }

  // ---- one tick of driving ----
  function drive(dt, frozen) {
    const players = api.players(), sub = dt / PHYS_SUBSTEPS;
    env.frozen = frozen;
    const ctx = { race, list: list(), boxes: items.boxes, traps: items.traps, shots: items.shots };
    for (const p of players) {
      const k = karts[p.id]; if (!k) continue;
      k.away = !p.isBot && !!(p.away || p.disconnected);           // seat kept by the platform after a disconnect (PRD 5.4)
      const src = k.away ? bots.input(k, dt, ctx) : p.input;        // … and an AI drives meanwhile
      const c = readControls(src, ctrl[p.id] || (ctrl[p.id] = {}));
      // 11/12 d / e: past the line on the last lap EVERY kart (bots too) lets go — the AI only keeps the kart on the road, no throttle,
      // no items / drift / reset; the speed bleeds off below (the client swings a circling camera round it meanwhile)
      if (k.finished) { const ai = readControls(bots.input(k, dt, ctx), {}); c.steer = ai.steer * 0.7; c.throttle = 0; c.brake = 0; c.drift = false; c.use = false; c.reset = false; }
      if (race.state === "countdown") { // rocket start: a TAP of the throttle counts (the last press decides; no need to hold to GO)
        if (c.throttle && !k.thrPrev) k.throttleAt = race.t;
        k.thrPrev = !!c.throttle;
      }
      if (c.use && !k.usePrev && race.state === "racing" && !k.finished) items.use(k, env);
      k.usePrev = c.use;
      if (p.input && Array.isArray(p.input.pressed)) p.input.pressed.length = 0;
    }
    env.ht = (env.ht || 0) + dt;   // R5 hazard clock (clients read race.ht)
    for (let i = 0; i < PHYS_SUBSTEPS; i++) {
      for (const p of players) { const k = karts[p.id]; if (k) { k._px = k.x; k._pz = k.z; if (k.finished && !frozen) { k.speed *= Math.exp(-sub * 0.4); k.boostT = 0; } stepKart(k, ctrl[p.id] || {}, sub, env); } if (ctrl[p.id]) ctrl[p.id].reset = false; }
      if (!frozen) collideAll(list(), env);
    }
    if (!frozen && race.state === "racing") slipstream(list(), dt, env);
  }

  // ---- snapshot (compact: ~1.5 KB with 8 karts) ----
  const q2 = (v) => Math.round(v * 100) / 100, q1 = (v) => Math.round(v * 10) / 10;
  function entity(k) {
    let f = 0;
    if (k.drift > 0) f |= F.driftL; if (k.drift < 0) f |= F.driftR; if (k.boostT > 0) f |= F.boost; if (k.air) f |= F.air; if (k.finished) f |= F.fin;
    if (k.rollT > 0) f |= F.roll; if (k.shieldT > 0) f |= F.shield; if (k.spinT > 0) f |= F.spin; if (k.onShortcut) f |= F.sc; if (k.rushT > 0) f |= F.rush;
    if (k.trick) f |= F.trick; if (k.slipT > 0) f |= F.slip; if (k.drafting) f |= F.draft; if (k.away) f |= F.away; if (k.rail) f |= F.rail; if (k.wet) f |= F.wet; if (k.megaT > 0) f |= F.mega; if (k.inkT > 0) f |= F.ink; if (k.ghostT > 0) f |= F.ghost; if (k.zapT > 0) f |= F.small;
    const e = { n: k.name, d: k.drv, x: q2(k.x), y: q2(k.y), z: q2(k.z), yaw: q2(k.yaw), vx: q1(k.vx), vz: q1(k.vz), sp: q1(k.speed), st: q2(k.steer), f, rk: k.rank, lap: k.lap, cp: k.cp };
    if (k.isBot) e.isBot = 1;
    if (k.card) e.ck = k.card.kid;
    if (k.dtier) e.dt = k.dtier;
    if (k.drift) e.dc = q1(Math.min(1, k.driftT / (PHYS.driftTiers[2] + PHYS.autoRelease)));   // drift charge 0..1 for the charge bar
    if (k.surf) e.sf = k.surf;
    if (k.item) e.it = ITEM_CODE[k.item];
    if (k.draftT > 0) e.dr = q1(k.draftT / PHYS.draftCharge);
    e.ls = q1(k.lapStart); if (k.lastLap != null) e.ll = q2(k.lastLap); if (k.bestLap != null) e.bl = q2(k.bestLap); if (k.points) e.pt = k.points;
    return e;
  }

  return {
    onJoin(p) {
      if (!p.isBot) for (const [k, v] of Object.entries(tuneOverrides())) api.event({ t: "tune", key: k, value: v });   // late joiners mirror the live tune
      if (p.spectator || race.state === "racing" || race.state === "countdown" || race.state === "between" || race.state === "final") waiting[p.id] = p;
      else { karts[p.id] = makeKart(p); assignDrivers(); placeOnGrid(karts[p.id], list().length - 1); }
      api.event({ t: "join", id: p.id, name: p.name });
    },
    onLeave(p) { delete karts[p.id]; delete waiting[p.id]; delete ctrl[p.id]; delete picks[p.id]; race.rematch.delete(p.id); if (race.state === "lobby") assignDrivers(); api.event({ t: "leave", id: p.id, name: p.name }); },
    onMatchStart() { startSeries(); },
    onMatchEnd() { if (race.state === "racing" || race.state === "countdown") endRace(); if (race.state !== "final") finalize(); },
    onLobby() { toLobby(); },
    onInput() {},
    onCommand(p, cmd) {
      // 11/12 beta survey after race 1: hold / release the next race (see the tick)
      if (cmd?.t === "hold") { if (cmd.on && race.state === "between") holds.set(p.id, Date.now()); else if (!cmd.on && holds.delete(p.id) && race.state === "between" && !holds.size) race.t = Math.min(race.t, 1.5); return; }
      // feel tuner (client/tune.js, Shift+T): the room host retunes the physics for everyone, live
      if (cmd?.t === "tune" && p.id === api.host?.() && setTune(cmd.key, cmd.value)) { api.event({ t: "tune", key: cmd.key, value: getTune(cmd.key) }); api.log(`tune ${cmd.key} = ${getTune(cmd.key)} by ${p.name}`); return; }
      // save the current tune as this game's default (platform writes data/games/<id>/tune.json + a history line)
      if (cmd?.t === "tune_save" && p.id === api.host?.()) { const values = tuneOverrides(); api.record?.({ kind: "tune", by: p.name, values, note: typeof cmd.note === "string" ? cmd.note.slice(0, 120) : "" }); api.event({ t: "tune_saved", n: Object.keys(values).length, by: p.name }); return; }
      // back to shared/tuning.js (the room only; the saved file stays until the next save)
      if (cmd?.t === "tune_reset" && p.id === api.host?.()) { for (const [k, v] of Object.entries(TUNE_DEFAULTS)) if (setTune(k, v)) api.event({ t: "tune", key: k, value: getTune(k) }); api.event({ t: "tune_reset" }); return; }
      // race mode (GDD time trial): the host switches item boxes off between series — pure driving, laps go to the board
      if (cmd?.t === "mode" && p.id === api.host?.() && (race.state === "lobby" || race.state === "final")) { race.noItems = !!cmd.noItems; api.event({ t: "mode", noItems: race.noItems }); return; }
      if (cmd?.t === "chat" && typeof cmd.text === "string") api.event({ t: "chat", id: p.id, name: p.name, text: cmd.text.slice(0, 80) });
      // lobby driver pick (GDD §8): free drivers only; bots give way
      else if (cmd?.t === "pick" && Number.isInteger(cmd.drv) && DRIVERS[cmd.drv] && (race.state === "lobby" || race.state === "final")) {
        const owner = list().find((k) => k.drv === cmd.drv && k.id !== p.id && !k.isBot);
        if (!owner) { picks[p.id] = cmd.drv; assignDrivers(); api.event({ t: "pick", id: p.id, drv: cmd.drv }); }
      } else if (cmd?.t === "rematch" && race.state === "final" && !p.isBot) {
        race.rematch.add(p.id); api.event({ t: "rematch", id: p.id, n: race.rematch.size });
        // P8: the host's vote or every connected human's vote starts a new series right away
        const humans = api.humans().filter((h) => !h.away && !h.disconnected);
        const go = race.rematch.has(api.host?.()) || (humans.length > 0 && humans.every((h) => race.rematch.has(h.id)));
        if (go && typeof api.playAgain === "function") { api.event({ t: "rematch_go" }); api.playAgain(); }
      }
    },
    botInput(bot, dt) {
      const k = karts[bot.id];
      if (!k) return null;
      return bots.input(k, dt, { race, list: list(), boxes: items.boxes, traps: items.traps, shots: items.shots });
    },
    update(dt) {
      if (api.phase() === "lobby" && race.state !== "lobby") toLobby();
      if (race.state === "lobby") return;
      if (race.state === "countdown") {
        const before = Math.ceil(race.t);
        race.t -= dt;
        const after = Math.ceil(race.t);
        if (after < before && after > 0) api.event({ t: "countdown", n: after });
        drive(dt, true);
        if (race.t <= 0) {
          race.state = "racing"; race.t = 0;
          for (const k of list()) {
            if (k.throttleAt == null) continue;
            if (k.throttleAt <= PHYS.rocketPerfect) { giveBoost(k, PHYS.rocketBoost, "rocket", env); k.speed = Math.max(k.speed, 16); }        // perfect: the last 0.4 s
            else if (k.throttleAt <= PHYS.rocketWindow) { giveBoost(k, PHYS.rocketBoostGood, "rocket2", env); k.speed = Math.max(k.speed, 12); }   // good: during the "1"
            else { k.slipT = PHYS.rocketSlip; api.event({ t: "slip", id: k.id }); }   // pressed on 3 or 2: wheels spin
          }
          api.event({ t: "go" }); api.event({ t: "race", state: "racing", number: race.number });
        }
        computeRanks();
        return;
      }
      if (race.state === "racing") race.t += dt; else race.t = Math.max(0, race.t - dt);
      drive(dt, false);
      items.update(dt, list(), race.state === "racing" && !race.noItems);
      if (race.state === "racing") {
        for (const k of list()) advanceProgress(k);
        computeRanks();
        bots.rubberBand(list(), dt, race.number);
        if (race.cutoff != null) race.cutoff -= dt;
        const ks = list();
        if ((ks.length > 0 && ks.every((k) => k.finished)) || (race.cutoff != null && race.cutoff <= 0) || race.t >= RACE.maxRaceTime) endRace();
      } else if (race.state === "between") {
        // 11/12: a player filling the beta survey holds the next race (at most 120 s); the last one done starts it
        holds.forEach((t0, id) => { if (!api.players?.().some?.((p) => p.id === id) && !list().some((k) => k.id === id)) holds.delete(id); });
        if (holds.size) { race.holdT = (race.holdT || 0) + dt; if (race.holdT > 120) holds.clear(); race.t = Math.max(race.t, 0.5); }
        else if (race.t <= 0) { race.holdT = 0; startRace(); }
      }
    },
    snapshot() {
      const ents = {};
      for (const k of list()) ents[k.id] = entity(k);
      const r = { state: race.state, t: q1(race.t), number: race.number, total: SERIES_RACES, laps: RACE.laps, trk: cup.track, mir: cup.mirror ? 1 : 0, tod: cup.time, ht: q2(env.ht || 0) };
      if (race.noItems) r.ni = 1;
      // Wish Cup: card ids of the wish tracks (registered at TRACK_COUNT + j) — the series' ones, or a lobby preview
      const wk = plan ? wishes.map((w) => w.kid) : race.state === "lobby" ? wishKarts().map((k) => k.card.kid) : [];
      if (wk.length) { r.wk = wk; r.wb = TRACK_COUNT; }
      if (race.cutoff != null) r.cutoff = q1(race.cutoff);
      if (race.state === "between" || race.state === "final") {
        // results / standings (~2 KB) ride on the first snapshots of the screen and then every 10th: keeps the downlink
        // under 60 KB/s (GDD §16); clients keep the last copy
        if (resultsSent < 3 || ++resultsTick % 10 === 0) { r.results = race.results; r.standings = race.standings; resultsSent++; }
        r.rv = race.rematch.size; r.llc = race.llc;
      } else { resultsSent = 0; resultsTick = 0; }
      return { race: r, entities: ents, items: items.snapshot() };
    },
  };
}
