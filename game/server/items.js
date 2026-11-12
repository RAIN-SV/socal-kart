// Item Kart — item boxes, roulette, the five items and the stun rules (GDD v1.1 §6). DO NOT EDIT: names/colors of the
// items are skins in shared/theme.js (ITEM_SKINS), numbers are in shared/tuning.js (ITEMS).
import { wrapAngle } from "../engine/server/util.js";
import { RACE, ITEMS } from "../shared/tuning.js";
import { TRACK, locate, forEachColliderNear } from "../shared/track.js";
import { giveBoost } from "./physics.js";

export function createItems(api) {
  const state = { newbie: false };   // set per race by game.js: the first BOTS.newbieRaces races protect humans
  const boxes = TRACK.boxes.map((b, i) => ({ ...b, i, active: true, t: 0 }));
  const shots = [], traps = [];
  let nextId = 1;
  const P = {};
  let listFn = () => [];   // R5: game.js binds its kart list (homing / ghost / ink / zap look at the others)

  /** New race (maybe on another track): boxes from the current TRACK, no shots/traps. Same array (callers keep it). */
  function reset() { boxes.length = 0; TRACK.boxes.forEach((b, i) => boxes.push({ ...b, i, active: true, t: 0 })); shots.length = 0; traps.length = 0; }

  /** Weighted draw by distance to the leader (GDD §6.3); rush only for the last two when far behind;
   *  lap 1 / first row: only boost or shot. */
  function draw(k, leaderProg, row, count) {
    const gap = Math.max(0, leaderProg - k.prog);
    const band = ITEMS.odds.find((o) => gap <= o.upTo) || ITEMS.odds[ITEMS.odds.length - 1];
    let kinds = ITEMS.kinds, w = band.w;
    if (gap > 120 && count >= 3 && k.rank >= count - 1) w = ITEMS.lastTwoFar;
    if (row === 0 && k.lap <= 1) { kinds = ITEMS.firstRowLap1; w = kinds.map((kind) => band.w[ITEMS.kinds.indexOf(kind)]); }
    const total = w.reduce((a, b) => a + b, 0);
    let r = api.rng() * total;
    for (let i = 0; i < kinds.length; i++) { r -= w[i]; if (r <= 0 && w[i] > 0) return kinds[i]; }
    return kinds[0];
  }

  /** A hit: spin-out with the stun rules (one ≤ 1.5 s, 0.5 s grace, 5 s per race hard cap → only a slowdown). */
  function hit(k, dur, kind, by) {
    if (k.finished) return false;   // 11/12 e: past the line nothing hits you any more
    if (k.rushT > 0 || k.megaT > 0 || k.ghostT > 0) return false;   // R5: mega / ghost are immune
    if (k.hitGrace > 0) return false;
    if (k.shieldT > 0) { k.shieldT = 0; k.hitGrace = ITEMS.stunGrace; api.event({ t: "shieldpop", id: k.id, x: +k.x.toFixed(1), z: +k.z.toFixed(1) }); return false; }
    const left = (k.isBot ? ITEMS.stunRaceCap : state.newbie ? ITEMS.stunNewbieCapHuman ?? ITEMS.stunRaceCapHuman : ITEMS.stunRaceCapHuman) - k.stunTotal;   // humans: 3 s per race (10-minute feel goal)
    if (left <= 0.05) { // cap reached: no more spinning this race
      k.speed *= ITEMS.capSlow; k.hitGrace = ITEMS.stunGrace;
      api.event({ t: "hit", id: k.id, by: by ?? null, kind, x: +k.x.toFixed(1), z: +k.z.toFixed(1), dur: 0 });
      return true;
    }
    // 11/10 f: spin time follows the race — short on lap 1 (nobody's race is over in the first corner), longer on the
    // last lap (hits decide the podium); the last two places spin less, the leader a little more
    { const laps = RACE.laps || 3, p = Math.min(1, Math.max(0, ((k.lap || 1) - 1 + (k.lapFrac || 0)) / laps)), n = listFn().length || 8;
      dur *= (ITEMS.stunEarly ?? 0.7) + ((ITEMS.stunLate ?? 1.2) - (ITEMS.stunEarly ?? 0.7)) * p;
      if (k.rank >= n - 1) dur *= ITEMS.stunBackMul ?? 0.75; else if (k.rank === 1) dur *= ITEMS.stunLeadMul ?? 1.1; }
    dur = Math.min(dur, ITEMS.stunMax, left);
    k.spinT = Math.max(k.spinT, dur); k.drift = 0; k.driftT = 0; k.dtier = 0; k.boostT = 0; k.speed *= 0.35;
    k.hitGrace = ITEMS.stunGrace + dur;
    k.stunTotal += dur;
    if (k.stats) k.stats.stun += dur;
    api.event({ t: "hit", id: k.id, by: by ?? null, kind, x: +k.x.toFixed(1), z: +k.z.toFixed(1), dur: +dur.toFixed(2) });
    return true;
  }

  /** Uses the held item (press of E / F / Shift or the touch item button, or a bot). */
  function use(k, env) {
    if (!k.item || k.rollT > 0 || k.spinT > 0 || k.rushT > 0) return false;
    const kind = k.item; k.item = null;
    if ((k.cls?.potion || 0) > 0 && !k.potionUsed && !['tri', 'duo', 'mega', 'rush'].includes(kind) && Math.random() < k.cls.potion) { k.potionUsed = true; k.potionNext = kind; }   // 魔药锅: this item comes back once
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
    if (kind === "boost" || kind === "tri" || kind === "duo") { giveBoost(k, ITEMS.boostTime, "item", env); if (kind !== "boost") k.item = kind === "tri" ? "duo" : "boost"; }
    else if (kind === "homing") {   // R5: steers at the next kart ahead (by race position)
      let target = null; for (const o of listFn()) if (o !== k && o.rank === k.rank - 1) target = o;
      shots.push({ id: nextId++, owner: k.id, x: k.x + fx * 1.8, z: k.z + fz * 1.8, y: k.y + 0.6, yaw: k.yaw, age: 0, lat: k.lat, homing: target?.id ?? null });
    }
    else if (kind === "bomb") { const bx = k.x + fx * ITEMS.bombThrow, bz = k.z + fz * ITEMS.bombThrow; traps.push({ id: nextId++, owner: k.id, x: bx, z: bz, y: locate(bx, bz, P).y, age: 0, bomb: true, fuse: ITEMS.bombFuse }); }
    else if (kind === "mega") { k.megaT = ITEMS.megaTime; }
    else if (kind === "ghost") {
      k.ghostT = ITEMS.ghostTime;
      let best = null; for (const o of listFn()) if (o !== k && o.item && o.rollT <= 0 && o.rank < k.rank && (!best || o.rank > best.rank)) best = o;
      if (best) { k.item = best.item; best.item = null; api.event({ t: "steal", id: k.id, from: best.id, kind: k.item }); }
    }
    else if (kind === "ink") { for (const o of listFn()) if (o !== k && o.rank < k.rank) o.inkT = ITEMS.inkTime; }
    else if (kind === "zap") { for (const o of listFn()) if (o !== k && o.rank < k.rank && !o.finished) { hit(o, ITEMS.zapSpin, "zap", k.id); o.zapT = ITEMS.zapSlowTime; } }
    else if (kind === "shot") shots.push({ id: nextId++, owner: k.id, x: k.x + fx * 1.8, z: k.z + fz * 1.8, y: k.y + 0.6, yaw: k.yaw, age: 0, lat: k.lat });
    else if (kind === "trap") {
      traps.push({ id: nextId++, owner: k.id, x: k.x - fx * 2.4, z: k.z - fz * 2.4, y: locate(k.x - fx * 2.4, k.z - fz * 2.4, P).y, age: 0 });
      while (traps.length > ITEMS.trapMax) { const o = traps.shift(); api.event({ t: "pop", x: +o.x.toFixed(1), z: +o.z.toFixed(1), kind: "trap" }); }
    } else if (kind === "shield") k.shieldT = ITEMS.shieldTime;
    else if (kind === "rush") { k.rushT = ITEMS.rushTime; k.spinT = 0; k.drift = 0; k.driftT = 0; k.dtier = 0; }
    if (k.stats) k.stats.items++;
    api.event({ t: "use", id: k.id, kind, x: +k.x.toFixed(1), z: +k.z.toFixed(1) });
    return true;
  }

  function update(dt, list, racing) {
    for (const b of boxes) if (!b.active && (b.t -= dt) <= 0) b.active = true;
    let leaderProg = -Infinity, racers = 0;
    for (const k of list) { if (!k.finished && k.prog > leaderProg) leaderProg = k.prog; racers++; }
    for (const k of list) {
      if (k.shieldT > 0) k.shieldT -= dt;
      if (k.megaT > 0) k.megaT -= dt; if (k.inkT > 0) k.inkT -= dt; if (k.ghostT > 0) k.ghostT -= dt; if (k.zapT > 0) k.zapT -= dt;
      if (k.hitGrace > 0) k.hitGrace -= dt;
      if (k.potionNext && !k.item && !(k.rollT > 0)) { k.item = k.potionNext; k.potionNext = null; api.event({ t: "item", id: k.id, kind: k.item, potion: true }); }   // 魔药锅 refill
      if (k.rollT > 0 && k.rollT - dt <= 0 && k.rank === 1 && Math.random() < (ITEMS.leaderShieldChance ?? 0.3) && !(k.shieldT > 0)) { k.shieldT = ITEMS.leaderShieldTime ?? 3; api.event({ t: "use", id: k.id, kind: "shield" }); }   // 11/10 f: the leader often gets a free bubble with the box
      if (k.rollT > 0 && (k.rollT -= dt) <= 0) { k.rollT = 0; k.item = k.rollItem; k.rollItem = null; api.event({ t: "item", id: k.id, kind: k.item }); }
      if (!racing || k.finished) continue;
      for (const b of boxes) {
        if (!b.active) continue;
        const dx = k.x - b.x, dz = k.z - b.z;
        if (dx * dx + dz * dz > ITEMS.boxRadius * ITEMS.boxRadius || Math.abs(k.y + 0.5 - b.y) > 1.8) continue;
        b.active = false; b.t = ITEMS.boxRespawn;
        const gets = !k.item && k.rollT <= 0;
        if (gets) { k.rollT = ITEMS.roulette; k.potionUsed = false; k.rollItem = draw(k, leaderProg, b.row, racers); }
        api.event({ t: "box", id: k.id, i: b.i, gets });
      }
    }
    // shots: straight ahead; the heading only bends with the road (keeps its lateral line), never towards a kart
    for (let i = shots.length - 1; i >= 0; i--) {
      const sh = shots[i];
      sh.age += dt;
      const loc = locate(sh.x, sh.z, P);
      let desired = Math.atan2(loc.tx, loc.tz);
      const keep = Math.max(-loc.w / 2 + 1, Math.min(loc.w / 2 - 1, sh.lat));
      desired += Math.max(-0.4, Math.min(0.4, (keep - loc.lateral) * 0.15)) * (loc.onRoad || loc.onShortcut ? 1 : 2);
      const tgt = sh.homing != null ? list.find((q) => q.id === sh.homing) : null;
      if (tgt && (tgt.x - sh.x) ** 2 + (tgt.z - sh.z) ** 2 < ITEMS.homingRange ** 2) desired = Math.atan2(tgt.x - sh.x, tgt.z - sh.z);
      const diff = wrapAngle(desired - sh.yaw), maxTurn = (tgt ? ITEMS.homingTurn : ITEMS.shotFollow) * dt;
      sh.yaw = wrapAngle(sh.yaw + Math.max(-maxTurn, Math.min(maxTurn, diff)));
      sh.x += Math.sin(sh.yaw) * ITEMS.shotSpeed * dt; sh.z += Math.cos(sh.yaw) * ITEMS.shotSpeed * dt;
      sh.y += (loc.y + 0.6 - sh.y) * Math.min(1, 10 * dt);
      let gone = sh.age > ITEMS.shotLife;
      if (!gone) for (const k of list) {
        if (k.id === sh.owner && sh.age < 0.8) continue;
        const dx = k.x - sh.x, dz = k.z - sh.z;
        if (dx * dx + dz * dz > ITEMS.shotRadius * ITEMS.shotRadius || Math.abs(k.y + 0.6 - sh.y) > 1.6) continue;
        const kf = Math.sin(k.yaw) * Math.sin(sh.yaw) + Math.cos(k.yaw) * Math.cos(sh.yaw);
        if (kf > 0.3 && k.item === "trap" && k.rollT <= 0) { k.item = null; api.event({ t: "block", id: k.id, x: +sh.x.toFixed(1), z: +sh.z.toFixed(1) }); }
        else if (hit(k, sh.homing != null ? ITEMS.homingSpin ?? ITEMS.shotSpin : ITEMS.shotSpin, sh.homing != null ? "homing" : "shot", sh.owner)) { const o = list.find((q) => q.id === sh.owner); if (o && o.stats && o !== k) o.stats.hits++; }
        gone = true; break;
      }
      if (!gone) for (let j = traps.length - 1; j >= 0; j--) {
        const tr = traps[j];
        if ((tr.x - sh.x) ** 2 + (tr.z - sh.z) ** 2 < 1.6) { traps.splice(j, 1); api.event({ t: "pop", x: +tr.x.toFixed(1), z: +tr.z.toFixed(1), kind: "trap" }); gone = true; break; }
      }
      if (!gone) forEachColliderNear(sh.x, sh.z, (c) => { if (!gone && (c.x - sh.x) ** 2 + (c.z - sh.z) ** 2 < (c.r + 0.3) ** 2) gone = true; });
      if (gone) { shots.splice(i, 1); api.event({ t: "pop", x: +sh.x.toFixed(1), z: +sh.z.toFixed(1), kind: "shot" }); }
    }
    // traps: armed after a moment; the owner is safe for 1 s; jumping over them is safe
    for (let i = traps.length - 1; i >= 0; i--) {
      const tr = traps[i];
      tr.age += dt;
      if (tr.age > ITEMS.trapLife) { traps.splice(i, 1); api.event({ t: "pop", x: +tr.x.toFixed(1), z: +tr.z.toFixed(1), kind: "trap" }); continue; }
      if (tr.bomb && (tr.fuse -= dt) <= 0) {   // R5 bomb: blows up — everyone close spins
        traps.splice(i, 1);
        for (const k of list) { const dx = k.x - tr.x, dz = k.z - tr.z; if (dx * dx + dz * dz < ITEMS.bombRadius ** 2 && !(k.air && k.y - tr.y > 3)) { if (hit(k, ITEMS.bombSpin, "bomb", tr.owner)) { const o = list.find((q) => q.id === tr.owner); if (o && o.stats && o !== k) o.stats.hits++; } } }
        api.event({ t: "boom", x: +tr.x.toFixed(1), z: +tr.z.toFixed(1), y: +tr.y.toFixed(1) });
        continue;
      }
      if (tr.age < ITEMS.trapArm) continue;
      for (const k of list) {
        if (k.id === tr.owner && tr.age < 1) continue;
        if (k.air && k.y - tr.y > 0.8) continue;
        const dx = k.x - tr.x, dz = k.z - tr.z;
        if (dx * dx + dz * dz > ITEMS.trapRadius * ITEMS.trapRadius) continue;
        traps.splice(i, 1);
        if (hit(k, ITEMS.trapSpin, "trap", tr.owner)) { const o = list.find((q) => q.id === tr.owner); if (o && o.stats && o !== k) o.stats.hits++; }
        api.event({ t: "pop", x: +tr.x.toFixed(1), z: +tr.z.toFixed(1), kind: "trap" });
        break;
      }
    }
  }

  function snapshot() {
    let mask = 0;
    for (const b of boxes) if (b.active) mask |= 1 << b.i;
    return {
      b: mask,
      // [id, x, y, z, owner] — the owner lets clients draw a garage kart's invented item with its own model
      s: shots.map((s) => [s.id, +s.x.toFixed(1), +s.y.toFixed(1), +s.z.toFixed(1), s.owner, s.homing != null ? 1 : 0]),   // [5] 1 = homing (R5 look)
      t: traps.map((t) => [t.id, +t.x.toFixed(1), +t.y.toFixed(1), +t.z.toFixed(1), t.owner, t.bomb ? 1 : 0]),
    };
  }
  return { reset, use, hit, update, snapshot, shots, traps, boxes, state, bindList: (f) => { listFn = f; } };
}
