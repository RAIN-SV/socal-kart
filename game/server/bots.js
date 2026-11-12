// Item Kart — bot drivers (GDD v1.1 §8 personalities, §10 difficulty). DO NOT EDIT: tune shared/tuning.js (BOTS,
// PERSONALITIES); each driver in shared/theme.js picks a personality.
import { clamp, wrapAngle } from "../engine/server/util.js";
import { PHYS, BOTS, PERSONALITIES, RACE } from "../shared/tuning.js";
import { TRACK, trackPoint, maxCurvatureAhead, curvatureAt, nearestShortcut, shortcutPoint } from "../shared/track.js";


export function createBots(api) {
  let LV = BOTS[api.room().difficulty] || BOTS.normal;
  const P = {}, S = {}, Q = {};

  function setDifficulty(d) { LV = BOTS[d] || BOTS.normal; }

  function newAi(k) {
    return { lane: ((k.slot * 37) % 7 / 6 - 0.5) * 0.3, drift: false, stuck: 0, hold: 0, sc: false, scDecided: false, scWant: false,
      rocketAt: api.rng() < LV.rocket ? 0.12 + api.rng() * 0.2 : api.rng() < 0.5 ? 0.5 + api.rng() * 0.45 : 1.2 + api.rng() * 0.7,   // perfect · good · too early trickWant: false, trickDone: false, wasAir: false, rev: 0, revs: 0,
      inp: { keys: { forward: false, back: false, left: false, right: false, jump: false, use: false }, axes: { x: 0, y: 0 }, pressed: null } };
  }

  /** Input for one kart driven by the AI (bots, and humans whose connection dropped). ctx = { race, list, boxes, traps, shots } */
  function input(k, dt, ctx) {
    const ai = k.ai || (k.ai = newAi(k));
    const inp = ai.inp, keys = inp.keys;
    inp.pressed = null; keys.use = false;
    const pers = PERSONALITIES[k.personality] || PERSONALITIES.steady;
    const race = ctx.race;
    if (race.state === "countdown") { // rocket start: some bots hit the window, the others press too early (and slip)
      const press = race.t <= ai.rocketAt;
      keys.forward = press; keys.back = keys.left = keys.right = keys.jump = false; inp.axes.x = 0; inp.axes.y = press ? 1 : 0;
      return inp;
    }
    if (race.state !== "racing" && race.state !== "between" && race.state !== "final") { keys.forward = false; keys.jump = false; inp.axes.y = 0; return inp; }
    const spd = k.speed;
    const ahead = clamp(spd * LV.lookT, 6, 26);
    let aimX, aimZ;

    // ---- shortcut decision (opportunists and boost holders love it) ----
    const sc = TRACK.shortcut;
    if (sc) {
      const dEntry = ((sc.sA - k.s + 1) % 1) * TRACK.L;
      if (!ai.sc && !ai.scDecided && dEntry < 45 && dEntry > 4) {
        ai.scDecided = true;
        const boosted = k.item === "boost" || k.boostT > 0 || k.rushT > 0;
        // the sand costs more than it saves without a boost: bots rarely take it empty-handed, the bias only counts with one
        const p = boosted ? LV.shortcut + 0.5 + Math.max(0, pers.shortcutBias) : LV.shortcut * 0.25 + Math.min(0, pers.shortcutBias);
        ai.scWant = api.rng() < clamp(p, 0, 1);
      }
      if (!ai.sc && ai.scWant && dEntry <= 4) ai.sc = true;
      if (!ai.sc && dEntry > 60 && dEntry < TRACK.L - 20) { ai.scDecided = false; ai.scWant = false; }
      if (ai.sc) {
        nearestShortcut(k.x, k.z, S);
        if (S.f > 0.985 || S.dist > S.w + 8) { ai.sc = false; ai.scWant = false; }
        else { shortcutPoint(S.f + ahead / sc.length, Q); aimX = Q.x; aimZ = Q.z; }
      }
    }
    if (aimX === undefined) {
      trackPoint(k.s + ahead / TRACK.L, P);
      const kSigned = curvatureAt(k.s + (ahead + 8) / TRACK.L);
      const cut = clamp(kSigned * LV.cutGain * pers.line, -1, 1) * P.w * 0.28;
      let lat = clamp(cut + ai.lane * P.w, -P.w * 0.4, P.w * 0.4);
      if (!k.item && k.rollT <= 0) for (const b of ctx.boxes) { // no item: steer through a box of the next row
        if (!b.active) continue;
        const d = ((b.s - k.s + 1) % 1) * TRACK.L;
        if (d > 8 && d < 38) { const bl = (b.x - P.x) * P.tz - (b.z - P.z) * P.tx; if (Math.abs(bl - lat) < P.w * 0.2) { lat = bl; break; } }
      }
      for (const o of ctx.list) { // avoid karts right ahead
        if (o === k) continue;
        const dx = o.x - k.x, dz = o.z - k.z, fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
        const along = dx * fx + dz * fz, side = dx * fz - dz * fx;
        if (along > 0 && along < 12 && Math.abs(side) < 2.4) lat += side > 0 ? -2.5 : 2.5;
      }
      for (const tr of ctx.traps) { // and traps on the road
        const dx = tr.x - k.x, dz = tr.z - k.z, fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
        const along = dx * fx + dz * fz, side = dx * fz - dz * fx;
        if (along > 0 && along < 18 && Math.abs(side) < 2.2) lat += side > 0 ? -2.8 : 2.8;
      }
      aimX = P.x + P.tz * lat; aimZ = P.z - P.tx * lat;
    }
    const err = wrapAngle(Math.atan2(aimX - k.x, aimZ - k.z) - k.yaw);
    const steer = clamp(err * LV.steerGain, -1, 1);
    const brakeDist = (spd * spd) / (2 * PHYS.brake * 0.8) + 8;
    const c = ai.sc ? { k: 0.01, at: 30 } : maxCurvatureAhead(k.s, 2, brakeDist + 10);
    const vCorner = c.k > 1e-4 ? Math.sqrt(LV.aLat / c.k) : 1e9;
    const vAllowed = Math.sqrt(vCorner * vCorner + 2 * PHYS.brake * 0.7 * Math.max(0, c.at - 4));
    let throttle = spd < vAllowed - 0.5;
    let brake = spd > vAllowed + 2.5 && !k.air;
    if (k.finished) throttle = spd < 12;
    // drift: the tier this bot aims for depends on difficulty and personality; easy bots never drift
    const kNow = Math.abs(curvatureAt(k.s + 4 / TRACK.L));
    const wantTier = LV.driftTier === 0 ? 0 : clamp(LV.driftTier + pers.driftBias, 1, 3);
    if (wantTier > 0) {
      if (!ai.drift && spd > 13 && kNow > 0.04 && Math.abs(steer) > 0.3 && k.surf === 0 && !ai.sc) ai.drift = true;
      if (ai.drift && ((kNow < 0.012 && k.dtier >= 1) || (k.dtier >= wantTier && kNow < 0.03) || spd < 8 || k.surf !== 0 || k.spinT > 0)) ai.drift = false;
    } else ai.drift = false;
    // air trick: decided at take-off with the difficulty's chance, tapped once early in the flight
    if (k.air && !ai.wasAir) { ai.trickWant = api.rng() < LV.trick; ai.trickDone = false; }
    ai.wasAir = k.air;
    let jump = ai.drift && !k.air;
    if (k.air && ai.trickWant && !ai.trickDone && (k.airT || 0) > 0.1) { jump = true; ai.trickDone = true; }
    // stuck against something: back off with the wheel turned the other way; still stuck → reset
    let steerOut = steer;
    if (ai.rev > 0) { ai.rev -= dt; throttle = false; brake = true; steerOut = -Math.sign(steer || 1); jump = false; }
    else if (race.state === "racing" && !k.finished && spd < 1 && throttle && k.resetT <= 0 && k.spinT <= 0 && k.slipT <= 0) ai.stuck += dt; else ai.stuck = Math.max(0, ai.stuck - dt * 0.5);
    if (ai.stuck > 0.7 && !(ai.rev > 0)) { ai.rev = 0.9; ai.revs++; ai.stuck = 0; }
    if (ai.revs >= 3) { inp.pressed = ["KeyR"]; ai.revs = 0; ai.rev = 0; }
    if (spd > 8) ai.revs = 0;
    if (Math.abs(err) > 2.4 && spd > 4) { brake = true; throttle = false; }
    // items: by personality, with the difficulty's reaction time
    if (k.item && k.rollT <= 0 && race.state === "racing" && k.rushT <= 0) {
      ai.hold += dt;
      if (ai.hold > LV.react && decideUse(k, pers, ctx, ai)) { keys.use = true; ai.hold = 0; ai.spare = null; }
    } else ai.hold = 0;
    keys.forward = throttle; keys.back = brake; keys.left = steerOut > 0.15; keys.right = steerOut < -0.15; keys.jump = jump;
    inp.axes.x = -steerOut; inp.axes.y = throttle ? 1 : brake ? -1 : 0;
    return inp;
  }

  function decideUse(k, pers, ctx, ai) {
    if (k.item === "rush") return true;
    if (LV.items === "boostOnly") return k.item === "boost" ? true : ai.hold > 3 && api.rng() < 0.02;
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
    let aheadD = Infinity, aheadLat = Infinity, behindD = Infinity, aheadK = null, behindK = null;
    for (const o of ctx.list) {
      if (o === k) continue;
      const dx = o.x - k.x, dz = o.z - k.z, d = Math.hypot(dx, dz);
      const along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
      if (along > 0 && side < 2.2 && d < aheadD) { aheadD = d; aheadLat = side; aheadK = o; }
      else if (along < -d * 0.5 && d < behindD) { behindD = d; behindK = o; }
    }
    const finalLap = k.lap >= RACE.laps;
    // opportunists save a boost for the shortcut when it is coming up (≤ 350 m), and other items for the final lap
    const scAhead = TRACK.shortcut ? ((TRACK.shortcut.sA - k.s + 1) % 1) * TRACK.L : Infinity;
    const hoarding = pers.hoard && !finalLap && (k.item !== "boost" || scAhead < 350);
    // newcomer protection: early in the cup a bot mostly spares a human victim (decided once per item, not per tick)
    if ((ctx.race?.number ?? 99) <= BOTS.newbieRaces && (k.item === "shot" || k.item === "trap")) {
      const victim = k.item === "shot" ? aheadK : behindK;
      if (victim && !victim.isBot) { if (ai.spare == null) ai.spare = api.rng() < BOTS.newbieSpare; if (ai.spare && ai.hold < 30) return false; }
      else ai.spare = null;
    }
    switch (k.item) {
      case "tri": case "duo": return ai.hold > 1.2;
      case "homing": return aheadD < 60 || ai.hold > 6;
      case "bomb": return (aheadD < 22 && aheadD > 8) || ai.hold > 10;
      case "mega": case "zap": case "ink": return ai.hold > 1;
      case "ghost": return ai.hold > 2;
      case "boost":
        if (ai.sc || k.surf !== 0) return true;
        if (hoarding) return ai.hold > 20;
        if (!pers.boostOnStraight) return true;
        return maxCurvatureAhead(k.s, 0, 45).k < 0.02 || ai.hold > 8;
      case "shot": if (hoarding && ai.hold < 8) return false; return (aheadD < pers.shotRange && aheadLat < 2.2) || ai.hold > 14;
      case "trap": if (hoarding && behindD > 6) return false; return !pers.trapBehind || behindD < pers.trapBehind || ai.hold > 25;
      case "shield": {
        if (!pers.shieldBehind) return true;
        for (const s of ctx.shots) if (s.owner !== k.id && (s.x - k.x) ** 2 + (s.z - k.z) ** 2 < 25 * 25) return true;
        return behindD < pers.shieldBehind || ai.hold > 20;
      }
    }
    return false;
  }

  /** Catch-up (behind the best human, capped by difficulty) and a ≤ 5 % slowdown for a bot far in front. */
  function rubberBand(list, dt, raceNumber = 2) {
    let best = -Infinity, humans = 0, lead = -Infinity;
    for (const k of list) { if (k.prog > lead) lead = k.prog; if (!k.isBot) { humans++; if (k.prog > best) best = k.prog; } }
    for (const k of list) {
      if (!k.isBot) {   // newcomer help: far behind and in the bottom half → a little more top speed
        const gap = lead - k.prog, bottom = k.rank > list.length / 2;
        const target = bottom && gap > BOTS.humanAssistFrom ? 1 + Math.min(1, (gap - BOTS.humanAssistFrom) / 80) * BOTS.humanAssist : 1;
        k.speedMul = 1; k.rubber += (target - k.rubber) * Math.min(1, dt * 0.5); continue;
      }
      let target = 1;
      if (humans) {
        const gap = best - k.prog;
        if (gap > LV.catchFrom) target = 1 + Math.min(1, (gap - LV.catchFrom) / 150) * LV.catchUp;
        else if (-gap > BOTS.leaderGap) target = 1 - Math.min(1, (-gap - BOTS.leaderGap) / 120) * BOTS.leaderSlow;
      }
      k.rubber += (target - k.rubber) * Math.min(1, dt);
      k.speedMul = LV.speedMul * (humans && raceNumber === 1 ? 1 - BOTS.firstRaceEase : 1);
    }
  }
  return { input, rubberBand, setDifficulty, newAi };
}
