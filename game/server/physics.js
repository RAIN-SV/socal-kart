// Item Kart — arcade kart physics (server). DO NOT EDIT unless you change the feel on purpose; tune shared/tuning.js.
// GDD v1.1 §5.2: 3-tier drift with manual / automatic release, rocket start, surfaces, jumps with landing boost and air
// tricks, slipstream (computed in game.js), comeback rush (auto-drive), 0.3 s loss of control on hard hits.
import { clamp, wrapAngle } from "../engine/server/util.js";
import { PHYS, KART, ITEMS, KART_CLASSES, ARCHETYPE } from "../shared/tuning.js";
const MED = KART_CLASSES.medium;
import { sweepKart, solidsReady } from "./solids.js";
import { TRACK, locate, rampAlong, trackPoint, forEachColliderNear, railAt, underwaterAt, hazardPos, inArch } from "../shared/track.js";

const SURF_CODE = { road: 0, grass: 1, sand: 2, dirt: 3 };
const P = {};

/** Engine input → kart commands (the same commands come from the keyboard and from the touch controls).
 *  Humans: W/S or ↑/↓, A/D or ←/→ (or analog axes.x from the touch stick), Space = drift / air trick,
 *  E / F / Shift = item, R = reset. */
export function readControls(inp, out) {
  const keys = (inp && inp.keys) || {}, axes = inp && inp.axes, pressed = (inp && inp.pressed) || null;
  out.throttle = keys.forward || (axes && axes.y > 0.5) ? 1 : 0;
  out.brake = keys.back || (axes && axes.y < -0.5) ? 1 : 0;
  const st = axes && typeof axes.x === "number" && axes.x !== 0 ? -axes.x : (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
  out.steer = clamp(st, -1, 1);
  out.drift = !!keys.jump;
  out.use = !!(keys.use || keys.sprint) || (Array.isArray(pressed) && (pressed.includes("KeyE") || pressed.includes("KeyF")));
  out.reset = Array.isArray(pressed) && pressed.includes("KeyR");
  return out;
}

/** Starts (or extends) a boost. `mul` = max-speed multiplier while it lasts (drift / items 1.32, pads 1.25 …). */
export function giveBoost(k, seconds, kind, env, mul = PHYS.boostMul) {
  k.boostMul = k.boostT > 0 ? Math.max(k.boostMul, mul) : mul;
  k.boostT = Math.max(k.boostT, seconds * (k.cls?.boostTime ?? 1));   // garage wing parts stretch boosts
  k.speed = Math.min(Math.max(k.speed, 0) + PHYS.boostKick, PHYS.maxSpeed * k.boostMul);
  env.event({ t: "boost", id: k.id, kind, x: +k.x.toFixed(1), z: +k.z.toFixed(1) });
}

export function resetKart(k, env, auto = false) {
  const ox = k.x, oz = k.z;
  // 11/10 c: far from the road / in the air / under the wrong level (rail over the seabed): back to the centre line at
  // the kart's own lap progress, never to whatever road happens to be nearest in 2D
  if (k.s != null) { locate(k.x, k.z, k.cur); const far = Math.abs(k.cur.lateral) > k.cur.w / 2 + 3 || Math.abs((k.y ?? 0) - k.cur.y) > 3 || k.air || k.fly || k.rail;
    if (far) { trackPoint(k.s, P); k.x = P.x; k.z = P.z; } }
  locate(k.x, k.z, k.cur);
  const back = k.cur.onRoad || k.cur.onShortcut ? 0 : 1;
  k.x -= k.cur.tz * k.cur.lateral * back; k.z += k.cur.tx * k.cur.lateral * back;
  if (!k.cur.onShortcut) { const c = locate(k.x, k.z, k.cur); k.x -= c.tz * c.lateral; k.z += c.tx * c.lateral; }
  locate(k.x, k.z, k.cur);
  k.yaw = Math.atan2(k.cur.tx, k.cur.tz); k.y = k.cur.y; k.vy = 0; k.air = false;
  k.rail = null; k.fly = null; k.speed = 0; k.vx = 0; k.vz = 0; k.drift = 0; k.driftT = 0; k.dtier = 0; k.slip = 0; k.boostT = 0; k.resetT = PHYS.resetPenalty; k.spinT = 0; k.rushT = 0;
  k.s = k.cur.s; k.lat = 0; k.prevAlong = rampAlong(k.s);   // sPrev stays: game.js credits the checkpoints passed before the reset
  env.event({ t: "reset", id: k.id, ox: +ox.toFixed(1), oz: +oz.toFixed(1), ...(auto ? { auto: 1 } : {}) });   // 11/12: auto = the stuck guard, not the R key
}

/** Ends a drift; gives the boost of the reached tier unless it was cancelled. */
function releaseDrift(k, env, give) {
  if (give && k.dtier > 0) {
    giveBoost(k, PHYS.driftBoost[k.dtier - 1] * ((k.cls || MED).driftBoostMul ?? 1) * ((k.cls || MED).driftLen ?? 1), "drift" + k.dtier, env, PHYS.driftBoostMul ?? PHYS.boostMul);   // mini-turbo speed (MK8DX 1.1×)
    if (k.stats) { k.stats.drifts++; if (k.dtier === 3) k.stats.purples++; }
    k.spurtT = PHYS.spurtWindow; k.spurtN = 0;   // corner-exit spurt window opens (tap drift again)
  }
  k.drift = 0; k.driftT = 0; k.dtier = 0;
}

/** One physics step for one kart. env = { frozen, event(ev) } */
export function stepKart(k, c, dt, env) {
  let throttle = c.throttle, brake = c.brake, steerIn = c.steer, wantDrift = c.drift;
  const driftPress = wantDrift && !k.driftHeld;            // edge: used for air tricks
  if (!wantDrift) k.driftLock = false;                     // after an auto-release the key must be let go first
  k.driftHeld = wantDrift;
  if (k.driftLock) wantDrift = false;
  if (c.reset && !env.frozen && k.resetT <= 0) resetKart(k, env);   // 11/10 c: R works anywhere — in the air, spinning, off the map
  if (env.frozen || k.resetT > 0) { throttle = 0; brake = 0; wantDrift = false; if (k.resetT > 0) k.resetT -= dt; if (env.frozen) { k.speed = 0; steerIn = 0; } }
  const stunned = k.spinT > 0;
  if (stunned) { throttle = 0; brake = 0; wantDrift = false; steerIn = 0; k.spinT -= dt; }
  if (k.slipT > 0) { throttle = 0; wantDrift = false; k.slipT -= dt; }   // rocket start pressed too early: wheels spin
  if (k.ctrlT > 0) { steerIn = 0; wantDrift = false; k.ctrlT -= dt; }

  const cur = locate(k.x, k.z, k.cur);
  k.s = cur.s; k.lat = cur.lateral; k.w = cur.w; k.onShortcut = cur.onShortcut; k.credit = cur.credit;
  k.surf = SURF_CODE[cur.surface] ?? 1;

  // comeback rush: auto-drive along the road at 1.35 × max speed, immune, nothing to steer
  if (k.rushT > 0) {
    k.rushT -= dt;
    trackPoint(cur.s + 16 / TRACK.L, P);
    const lat = clamp(cur.lateral, -cur.w * 0.25, cur.w * 0.25) * 0.6;
    const err = wrapAngle(Math.atan2(P.x + P.tz * lat - k.x, P.z - P.tx * lat - k.z) - k.yaw);
    steerIn = clamp(err * 2.5, -1, 1); throttle = 1; brake = 0; wantDrift = false;
    if (k.drift) releaseDrift(k, env, false);
    if (k.rushT <= 0) { k.rushT = 0; giveBoost(k, ITEMS.rushEndBoost, "rush_end", env); }
  }
  k.steer += (steerIn - k.steer) * Math.min(1, PHYS.steerSmooth * dt);

  // R4 power-line rail ride: on the rail section the kart grinds one of the wires (lanes); hop to the next wire with
  // drift + steer (or by holding a hard steer); leaving the wires = a short flight and a landing boost
  // R5 cannon / geyser: drive over the pad → a long gliding flight along the road (steer sideways, trick for a boost)
  if (k.flyCd > 0) k.flyCd -= dt;
  if (!k.fly && k.flyCd <= 0 && cur.onRoad && !cur.onShortcut && !env.frozen) for (const c of TRACK.cannons) {
    const d = ((((cur.s - c.s) % 1) + 1) % 1) * TRACK.L;
    if (d < 4 && Math.abs(cur.lateral) < c.w / 2) {
      k.fly = { s0: c.s, len: c.len, h: c.h, d: 0, lat: cur.lateral, w: c.w, y0: k.y }; k.air = true; k.airT = 0; k.trick = false;
      if (k.drift) releaseDrift(k, env, false);
      env.event({ t: "cannon", id: k.id, kind: c.kind, x: +k.x.toFixed(1), z: +k.z.toFixed(1) });
      break;
    }
  }
  if (k.fly) { stepFly(k, k.fly, steerIn, driftPress, dt, env); setPieces(k, dt, env); return; }
  const R = cur.onShortcut ? null : railAt(cur.s);
  if (R) { stepRail(k, R, cur, throttle, brake, steerIn, driftPress, stunned, dt, env); return; }
  if (k.rail) {
    k.rail = null; k.air = true; k.airT = 0; k.trick = false; k.vy = PHYS.railExitVy ?? 4.5;
    env.event({ t: "rail_off", id: k.id, x: +k.x.toFixed(1), z: +k.z.toFixed(1) });
  }
  // R4 underwater stretch: a bit slower, softer acceleration, floaty jumps (the client adds fog + bubbles)
  k.wet = TRACK.underwater.length > 0 && underwaterAt(cur.s) && (TRACK.waterY == null || k.y < TRACK.waterY);
  const diver = (k.cls || MED).diver, wetV = k.wet && !diver ? PHYS.waterSpeedMul ?? 0.95 : k.wet && diver ? 1.04 : 1, wetA = k.wet && !diver ? PHYS.waterAccel ?? 0.85 : 1;

  const C = k.cls || MED;   // kart class (light / medium / heavy)
  const surfRaw = PHYS.surface[cur.surface] ?? 0.6, surfMul = surfRaw < 1 ? Math.min(1, surfRaw * C.offroad) : surfRaw;
  // 11/10 c: road feel — the grade under the kart (along its heading) pulls it back uphill and lets it run downhill;
  // each surface has its own grip (grass / sand slide, dirt in between) — after SuperTuxKart's per-material friction
  let grade = 0;
  if (!k.air) { const d = 3 / TRACK.L; trackPoint(cur.s + d, P); const y2 = P.y; trackPoint(cur.s - d, P); const tdx = Math.sin(k.yaw), tdz = Math.cos(k.yaw); grade = ((y2 - P.y) / 6) * Math.sign(tdx * cur.tx + tdz * cur.tz || 1); }
  const grip = (PHYS.surfaceGrip || {})[cur.surface] ?? 1;
  const base = PHYS.maxSpeed * k.speedMul * k.rubber * C.maxSpeed * (k.megaT > 0 ? ITEMS.megaMul : 1) * (k.zapT > 0 ? ITEMS.zapSlow : 1);   // R5 mega / zap
  let vmax = k.rushT > 0 ? PHYS.maxSpeed * ITEMS.rushMul : k.boostT > 0 ? base * k.boostMul : k.air ? Math.max(base, Math.abs(k.speed)) : base * surfMul; // a boost beats the off-road
  if (k.drift) vmax *= PHYS.driftSpeedMul;
  if (C.steam) { const straight = !k.air && !k.drift && Math.abs(k.steer) < 0.15 && throttle && !stunned; k.steam = clamp((k.steam || 0) + (straight ? dt / 3 : -dt * 1.5), 0, 1); vmax *= 1 + C.steam * k.steam; }   // 火车头: steam builds over 3 s of straight
  vmax *= wetV * clamp(1 - grade * (PHYS.slopeSpeed ?? 0.9), 0.8, 1.12);

  // corner-exit spurt (QQ Speed / KartRider style, no new button): tap drift within the window after a drift boost
  // → small boost; a well-timed tap = perfect; a second tap in the renewed window = double spurt
  if (k.spurtT > 0) {
    if (driftPress && !k.air && !stunned && !env.frozen && !k.drift) {
      wantDrift = false;   // this tap is the spurt, not a new drift
      const age = PHYS.spurtWindow - k.spurtT, perfect = age >= PHYS.spurtPerfect[0] && age <= PHYS.spurtPerfect[1];
      if (!k.spurtN) { giveBoost(k, perfect ? PHYS.spurtPerfectBoost : PHYS.spurtBoost, perfect ? "spurt_p" : "spurt", env, PHYS.padMul); k.spurtN = 1; k.spurtT = PHYS.spurtWindow; }
      else { giveBoost(k, PHYS.spurt2Boost, "spurt2", env, PHYS.padMul); k.spurtN = 2; k.spurtT = 0; }
      if (k.stats) k.stats.spurts = (k.stats.spurts || 0) + 1;
    } else k.spurtT -= dt;
  }
  // drift: hold Space while steering; 3 tiers; release = boost of the reached tier; purple held 1 s = auto-release
  if (wantDrift && !k.drift && !k.air && k.speed > PHYS.driftMinSpeed && Math.abs(k.steer) > 0.25) { k.drift = k.steer > 0 ? 1 : -1; k.driftT = 0; k.dtier = 0; }
  // 11/10 h: chain drifts (连续漂移) — while a drift is held, steering hard the OTHER way for a moment flips it: the
  // current drift pays out its tier (a snake exit) and a new drift starts at once in the new direction, no re-press
  if (k.drift && wantDrift && !k.air && !stunned && !env.frozen) {
    // 11/11 playtest: counter-steering to hold a line (−0.55) flipped the drift and threw the sparks away — only a FULL
    // opposite lock held 0.22 s flips now
    if (k.steer * k.drift < -0.9) k.flipT = (k.flipT || 0) + dt; else k.flipT = 0;
    if (k.flipT >= 0.22 && k.speed > PHYS.driftMinSpeed) { const dir = -k.drift; releaseDrift(k, env, true); k.drift = dir; k.driftT = 0; k.dtier = 0; k.flipT = 0; k.spurtT = 0; env.event({ t: "drift_flip", id: k.id, dir }); }
  } else k.flipT = 0;
  if (k.drift) {
    // charge faster while steering into the turn (MK8: 5 vs 2 units a frame) — the skill in a drift
    // 11/11: × the class's spark charge (MK8DX MT stat); in the air the sparks keep charging at the slow rate (MK8: hold drift over a bump)
    k.driftT += dt * (k.air ? PHYS.driftChargeOff : PHYS.driftChargeOff + (1 - PHYS.driftChargeOff) * clamp((k.steer * k.drift) / 0.5, 0, 1)) * ((k.cls || MED).driftCharge ?? 1);
    const T = PHYS.driftTiers;
    k.dtier = k.driftT >= T[2] ? 3 : k.driftT >= T[1] ? 2 : k.driftT >= T[0] ? 1 : 0;
    if (k.dtier === 3 && k.driftT >= T[2] + PHYS.autoRelease) { releaseDrift(k, env, true); k.driftLock = true; }
    else if (!wantDrift || k.speed < PHYS.driftMinSpeed * 0.6 || stunned || env.frozen) releaseDrift(k, env, !stunned && !env.frozen);
  }

  // longitudinal
  if (!k.air) {
    if (throttle && !brake) { if (k.speed < vmax) k.speed = Math.min(vmax, k.speed + PHYS.accel * C.accel * wetA * dt * (k.speed < 0 ? 2 : 1)); }
    else if (brake) { if (k.speed > 0.3) k.speed = Math.max(0, k.speed - PHYS.brake * dt); else k.speed = Math.max(-PHYS.reverseMax, k.speed - PHYS.reverseAccel * dt); }
    else { const cst = PHYS.coast * dt; if (k.speed > cst) k.speed -= cst; else if (k.speed < -cst) k.speed += cst; else k.speed = 0; }
    if (k.speed > vmax) k.speed = Math.max(vmax, k.speed - PHYS.overspeedDrag * dt);
    if (surfMul < 1 && k.boostT <= 0 && k.rushT <= 0) k.speed -= k.speed * PHYS.offroadDrag * (1 - surfMul) * dt;
    k.speed -= (PHYS.slopeG ?? 6) * grade * dt;   // gravity along the grade
    if (stunned) k.speed -= k.speed * 2.2 * dt;
    // bike: hold a straight line at speed → wheelie boost (no button)
    if (C.wheelie) {
      if (throttle && !k.drift && Math.abs(k.steer) < 0.12 && k.speed > PHYS.maxSpeed * 0.8 && k.boostT <= 0 && !stunned) k.wheelieT = (k.wheelieT || 0) + dt; else k.wheelieT = 0;
      if (k.wheelieT >= ARCHETYPE.wheelieAfter) { k.wheelieT = 0; giveBoost(k, ARCHETYPE.wheelieBoost, "wheelie", env, PHYS.padMul); }
    }
  }
  if (k.boostT > 0) k.boostT -= dt;

  // turning (speed dependent); drifting turns harder in the drift direction; little control in the air
  const spd = Math.abs(k.speed);
  const sf = clamp(spd / 6, 0, 1) * (1 - PHYS.steerHighSpeed * clamp(spd / PHYS.maxSpeed, 0, 1));
  let turn = k.steer * PHYS.steerRate * sf * C.steer;
  if (k.drift) turn = k.drift * PHYS.steerRate * sf * C.steer * (0.75 + 0.8 * clamp(k.steer * k.drift, -0.6, 1));
  if (k.rushT > 0) turn = k.steer * PHYS.steerRate * 1.2;
  if (k.air) turn *= PHYS.airSteer; else turn *= grip;
  if (k.speed < 0) turn = -turn;
  k.yaw = wrapAngle(k.yaw + turn * dt);
  const slipTarget = (k.drift ? k.drift * PHYS.driftSlip : 0) + (k.air ? 0 : k.steer * (1 - grip) * 0.35 * clamp(spd / PHYS.maxSpeed, 0, 1));   // low grip: the rear steps out
  k.slip += (slipTarget - k.slip) * Math.min(1, 6 * dt);
  const moveYaw = k.yaw - k.slip;
  k.vx = Math.sin(moveYaw) * k.speed; k.vz = Math.cos(moveYaw) * k.speed;
  k.x += k.vx * dt; k.z += k.vz * dt;

  // vertical: follow the ground, fly off the jump lip, trick in the air, landing boost
  const along = cur.onRoad && !cur.onShortcut ? rampAlong(cur.s) : Infinity;
  if (k.air) {
    k.airT += dt;
    if (driftPress && !k.trick && k.airT <= PHYS.trickWindow && k.rushT <= 0) { k.trick = true; env.event({ t: "trick", id: k.id }); }
    k.vy -= PHYS.gravity * (k.wet ? PHYS.waterGravity ?? 0.45 : 1) * ((k.cls || MED).glide && k.vy < 0 ? 0.6 : 1) * dt; k.y += k.vy * dt;   // 飞毯 floats down
    if (k.y <= cur.y && k.vy <= 0) {
      const v = -k.vy; k.y = cur.y; k.vy = 0; k.air = false;
      env.event({ t: "land", id: k.id, v: +v.toFixed(1), x: +k.x.toFixed(1), z: +k.z.toFixed(1) });
      if (k.airT >= PHYS.landMinAir && k.spinT <= 0) {
        // perfect landing (optimization plan B): wheels touch down pointing where the kart travels (≤ PHYS.landPerfectDeg)
        const sp = Math.hypot(k.vx, k.vz), off = sp > 3 ? Math.abs(Math.atan2(Math.sin(k.yaw) * k.vz - Math.cos(k.yaw) * k.vx, Math.sin(k.yaw) * k.vx + Math.cos(k.yaw) * k.vz)) : Math.PI;
        const perfect = !k.trick && off <= (PHYS.landPerfectDeg ?? 8) * Math.PI / 180;
        giveBoost(k, (k.trick ? PHYS.trickBoost : perfect ? PHYS.landPerfectBoost ?? PHYS.landBoost : PHYS.landBoost) * ((k.cls || MED).glide ? 1.5 : 1), k.trick ? "trick" : perfect ? "land_p" : "land", env, PHYS.jumpBoostMul ?? PHYS.boostMul);   // jump boost (MK8DX 1.35×)
        if (k.trick && k.stats) k.stats.tricks++;
      }
      k.trick = false;
    }
  } else {
    const J = TRACK.jump;
    if (J && k.prevAlong < J.length && along >= J.length && along < J.length + 10 && k.speed > PHYS.jumpMinSpeed) {
      k.air = true; k.airT = 0; k.trick = false; k.vy = clamp(k.speed * 0.46, PHYS.jumpVy[0], PHYS.jumpVy[1]);
      env.event({ t: "jump", id: k.id, x: +k.x.toFixed(1), z: +k.z.toFixed(1) });
    } else k.y = cur.y;
  }
  k.prevAlong = along;
  if (Math.abs(k.x) > 800 || Math.abs(k.z) > 800 || k.y < -30) resetKart(k, env);
  // stuck guard (from the 11/04 line): a bot crawling (< 4 m/s) for 3 s, or anyone 8 m+ off the road for 6 s (bots 3 s),
  // is put back on the road — no kart may fail to finish because it got wedged somewhere
  if (!env.frozen && k.resetT <= 0 && !k.fly && !k.rail && !k.finished) {
    const off = !k.cur.onRoad && !k.cur.onShortcut && Math.abs(k.cur.lateral) > k.cur.w / 2 + 8;
    k.stuckT = (k.isBot && Math.abs(k.speed) < 4 && k.spinT <= 0 && k.boostT <= 0) || off ? (k.stuckT || 0) + dt : 0;
    if (k.stuckT > (off && !k.isBot ? 6 : 3)) { k.stuckT = 0; resetKart(k, env, true); }
  }

  setPieces(k, dt, env);
  // boost pads (+25 %)
  if (!env.frozen && !k.air) for (const pad of TRACK.pads) {
    const dx = k.x - pad.x, dz = k.z - pad.z, tx = Math.sin(pad.yaw), tz = Math.cos(pad.yaw);
    const a = dx * tx + dz * tz, sd = dx * tz - dz * tx;
    if (Math.abs(a) < 2.5 && Math.abs(sd) < 1.9 && k.padT <= 0) { giveBoost(k, PHYS.padBoost, "pad", env, PHYS.padMul); k.padT = 1.0; }
  }
  if (k.padT > 0) k.padT -= dt;
  if (k.bumpT > 0) k.bumpT -= dt;
}

/** R5 gliding flight after a cannon / geyser: follows the road, an arc of f.h metres, steer within the road width. */
function stepFly(k, f, steerIn, driftPress, dt, env) {
  k.speed = Math.max(k.speed, PHYS.maxSpeed * 1.08);
  if (k.boostT > 0) k.boostT -= dt;
  f.d += k.speed * dt;
  const u = Math.min(1, f.d / f.len);
  f.lat = clamp(f.lat + steerIn * 7 * dt, -f.w * 0.4, f.w * 0.4);
  trackPoint(f.s0 + f.d / TRACK.L, P);
  k.x = P.x + P.tz * f.lat; k.z = P.z - P.tx * f.lat;
  k.y = P.y + (f.y0 - P.y) * (1 - u) * (1 - u) + f.h * 4 * u * (1 - u);
  k.yaw = Math.atan2(P.tx, P.tz) + steerIn * 0.15; k.slip = 0; k.drift = 0;
  k.vx = P.tx * k.speed; k.vz = P.tz * k.speed; k.air = true; k.airT += dt;
  if (driftPress && !k.trick && k.rushT <= 0) { k.trick = true; env.event({ t: "trick", id: k.id }); }
  if (u >= 1) {
    k.fly = null; k.air = false; k.y = P.y; k.vy = 0; k.flyCd = 1.5;
    env.event({ t: "land", id: k.id, v: 6, x: +k.x.toFixed(1), z: +k.z.toFixed(1) });
    giveBoost(k, k.trick ? PHYS.trickBoost : PHYS.landPerfectBoost ?? PHYS.landBoost, k.trick ? "trick" : "land_p", env, PHYS.jumpBoostMul ?? PHYS.boostMul);
    if (k.trick && k.stats) k.stats.tricks++;
    k.trick = false;
  }
  k.prevAlong = rampAlong(f.s0 + f.d / TRACK.L);
  if (k.padT > 0) k.padT -= dt;
  if (k.bumpT > 0) k.bumpT -= dt;
}
/** R5 boost rings (fly / jump through) and rolling hazards (spin you out unless shielded). */
const _H = {};
function setPieces(k, dt, env) {
  if (k.ringCd > 0) k.ringCd -= dt;
  if (!env.frozen && k.ringCd <= 0) for (const r of TRACK.rings) {
    const dx = k.x - r.x, dy = k.y + 0.6 - r.y, dz = k.z - r.z;
    if (dx * dx + dy * dy + dz * dz < r.r * r.r) { k.ringCd = 0.6; giveBoost(k, PHYS.padBoost, "ring", env, PHYS.padMul); break; }
  }
  if (env.frozen || k.air || k.spinT > 0 || k.rushT > 0 || !TRACK.hazards.length) return;
  const kr = KART.radius * ((k.cls || MED).size ?? 1);
  for (const h of TRACK.hazards) {
    if ((k.lap || 1) < h.fromLap) continue;   // k.lap = the lap being driven (1-based)
    hazardPos(h, env.ht || 0, _H);
    const dx = k.x - _H.x, dz = k.z - _H.z, m = h.r + kr;
    if (dx * dx + dz * dz < m * m) {
      if (k.shieldT > 0) { k.shieldT = 0; env.event({ t: "shieldpop", id: k.id }); }
      else { k.spinT = 0.9; k.speed *= 0.5; if (k.drift) releaseDrift(k, env, false); }
      const d = Math.hypot(dx, dz) || 1; k.x = _H.x + (dx / d) * m; k.z = _H.z + (dz / d) * m;
      env.event({ t: "hazard", id: k.id, kind: h.kind, x: +k.x.toFixed(1), z: +k.z.toFixed(1) });
      return;
    }
  }
}
/** One step on the power-line rail (R4). Lanes are lateral offsets (+ = left, like steer). */
function stepRail(k, R, cur, throttle, brake, steerIn, driftPress, stunned, dt, env) {
  const lanes = R.lanes;
  if (!k.rail) {   // mount: snap to the nearest wire
    let best = 0; for (let i = 1; i < lanes.length; i++) if (Math.abs(lanes[i] - cur.lateral) < Math.abs(lanes[best] - cur.lateral)) best = i;
    k.rail = { lane: best, lat: clamp(cur.lateral, lanes[0], lanes[lanes.length - 1]), hop: 0, hold: 0 };
    if (k.drift) releaseDrift(k, env, false);
    k.air = false; k.vy = 0; k.trick = false; k.wet = false;
    env.event({ t: "rail_on", id: k.id, x: +k.x.toFixed(1), z: +k.z.toFixed(1) });
  }
  const r = k.rail;
  // lane switch: drift tap + steer, or a hard steer held for a moment (bots steer toward boxes and switch the same way)
  let dir = 0;
  if (driftPress && Math.abs(steerIn) > 0.3) dir = Math.sign(steerIn);
  r.hold = Math.abs(steerIn) > 0.75 ? r.hold + dt : 0;
  if (!dir && r.hold > (PHYS.railHoldSwitch ?? 0.28)) dir = Math.sign(steerIn);
  if (dir && r.hop <= 0 && !stunned) {
    const nl = r.lane + dir;
    if (nl >= 0 && nl < lanes.length) {
      r.lane = nl; r.hop = 1; r.hold = -0.2;
      giveBoost(k, PHYS.railHopBoost ?? 0.45, "rail_hop", env, PHYS.padMul);   // MK World: hopping between rails pays
    }
  }
  // speed: grinding is fast (no off-road, no drift); a boost or the rush still stack
  const C = k.cls || MED, base = PHYS.maxSpeed * k.speedMul * k.rubber * C.maxSpeed * (PHYS.railSpeedMul ?? 1.1);
  const vmax = k.rushT > 0 ? PHYS.maxSpeed * ITEMS.rushMul : k.boostT > 0 ? base * k.boostMul : base;
  if (k.rushT > 0) throttle = 1;
  if (throttle && !brake) k.speed = Math.min(vmax, k.speed + PHYS.accel * C.accel * dt);
  else if (brake) k.speed = Math.max(0, k.speed - PHYS.brake * dt);
  else k.speed = Math.max(0, k.speed - PHYS.coast * 0.5 * dt);
  if (k.speed > vmax) k.speed = Math.max(vmax, k.speed - PHYS.overspeedDrag * dt);
  if (stunned) k.speed -= k.speed * 2.2 * dt;
  k.speed = Math.max(0, k.speed);
  if (k.boostT > 0) k.boostT -= dt;
  // move along the wire
  const sw = PHYS.railSwitchSpeed ?? 16, want = lanes[r.lane];
  r.lat += clamp(want - r.lat, -sw * dt, sw * dt);
  trackPoint(cur.s + (k.speed * dt) / TRACK.L, P);
  k.x = P.x + P.tz * r.lat; k.z = P.z - P.tx * r.lat;
  k.yaw = Math.atan2(P.tx, P.tz); k.slip = 0; k.drift = 0; k.driftT = 0; k.dtier = 0;
  k.vx = P.tx * k.speed; k.vz = P.tz * k.speed;
  r.hop = Math.max(0, r.hop - dt / (PHYS.railHopTime ?? 0.32));
  k.y = P.y + (r.hop > 0 ? Math.sin(Math.PI * (1 - r.hop)) * 1.3 : 0);
  k.vy = 0; k.prevAlong = rampAlong(cur.s);
  if (k.padT > 0) k.padT -= dt;
  if (k.bumpT > 0) k.bumpT -= dt;
}

/** Slipstream: 8 m behind another kart, within ±15° of its heading, for 1.2 s in total → 1 s boost. */
export function slipstream(list, dt, env) {
  for (const k of list) {
    if (k.draftCd > 0) { k.draftCd -= dt; continue; }
    if (k.air || k.speed < 12 || k.rushT > 0 || k.spinT > 0) { k.draftT = Math.max(0, k.draftT - dt); continue; }
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
    let behind = false;
    for (const o of list) {
      if (o === k || o.air) continue;
      const dx = o.x - k.x, dz = o.z - k.z, d = Math.hypot(dx, dz);
      if (d < 1.5 || d > PHYS.draftDist) continue;
      if ((dx * fx + dz * fz) / d >= PHYS.draftCos) { behind = true; break; }
    }
    k.drafting = behind;
    k.draftT = behind ? k.draftT + dt : Math.max(0, k.draftT - dt * 0.5);
    if (k.draftT >= PHYS.draftCharge) { k.draftT = 0; k.draftCd = PHYS.draftCooldown; giveBoost(k, PHYS.draftBoost, "draft", env, PHYS.draftMul); }
  }
}

/** Props (trees, tire stacks, landmarks) and kart-vs-kart soft collisions. A rushing kart shoves others aside. */
export function collideAll(list, env) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    // 11/10 c: the drivable area = the road + 9 m of verge on each side; beyond it a soft invisible wall (karts can't
    // wander onto the islands, into the open sea or under the cliffs). Shortcuts, rails, flights and jumps are exempt.
    { const c = a.cur; if (c && !a.rail && !a.fly && !a.air && !c.onShortcut && c.w) { const lim = c.w / 2 + (PHYS.verge ?? 9);
        if (Math.abs(c.lateral) > lim) { const ex = c.lateral - Math.sign(c.lateral) * lim; a.x -= c.tz * ex; a.z += c.tx * ex; c.lateral -= ex; a.speed *= 0.97; } } }
    // 11/10 h: inside an arch tunnel (the whale) the walls are the road edges — no driving through its sides or out of it
    { const c = a.cur; if (c && c.w && !a.rail && !a.fly && inArch(c.s)) { const r = KART.radius * ((a.cls || MED).size ?? 1) * (a.megaT > 0 ? Math.min(ITEMS.megaSize ?? 1, 1.6) : 1), lim = Math.max(1, c.w / 2 - r);
        if (Math.abs(c.lateral) > lim) { const sg = Math.sign(c.lateral), ex = c.lateral - sg * lim; a.x -= c.tz * ex; a.z += c.tx * ex; c.lateral -= ex;
          const nx = c.tz * sg, nz = -c.tx * sg, vn = (a.vx || 0) * nx + (a.vz || 0) * nz; if (vn > 0) { a.vx -= nx * vn; a.vz -= nz * vn; } a.speed *= 0.985; } } }   // slide along the wall (outward velocity removed)
    if (a.rushT <= 0 && !a.rail && (!a.air || a.y - a.cur.y < 1.5)) { if (solidsReady()) sweepKart(a, a._px, a._pz, env); else forEachColliderNear(a.x, a.z, (c) => hitCollider(a, c, env)); }   // 11/10 b: Rapier swept collision against the baked solid props
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (a.finished || b.finished) continue;   // 11/12 e: a finished kart coasting to a stop is a ghost to the karts still racing
      const sa = ((a.cls || MED).size ?? 1) * (a.megaT > 0 ? ITEMS.megaSize ?? 1 : 1), sb = ((b.cls || MED).size ?? 1) * (b.megaT > 0 ? ITEMS.megaSize ?? 1 : 1);   // 11/10 e: a mega kart is a wall
      if (Math.abs(a.y - b.y) > 1.2 * Math.max(sa, sb)) continue;
      const dx = b.x - a.x, dz = b.z - a.z, min = 1.4 * (KART.radius * sa + KART.radius * sb), d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1e-3, nx = dx / d, nz = dz / d, push = (min - d) / 2;
      if (a.rushT > 0 || b.rushT > 0 || a.megaT > 0 || b.megaT > 0) { // the rusher (or a mega kart) keeps its line, the other is pushed sideways and slowed
        const [r, o, sg] = a.rushT > 0 || a.megaT > 0 ? [a, b, 1] : [b, a, -1];
        o.x += nx * sg * (min - d) * 1.2; o.z += nz * sg * (min - d) * 1.2; o.speed *= r.megaT > 0 ? 0.6 : 0.8;   // bouncing off a giant costs more
        if (o.bumpT <= 0) { o.bumpT = 0.3; env.event({ t: "bump", a: r.id, b: o.id, x: +o.x.toFixed(1), z: +o.z.toFixed(1), v: 6 }); }
        continue;
      }
      // heavier karts move less and push more (kart classes)
      const wa = (a.cls || MED).weight, wb = (b.cls || MED).weight, fa = (2 * wb) / (wa + wb), fb = (2 * wa) / (wa + wb);
      a.x -= nx * push * fa; a.z -= nz * push * fa; b.x += nx * push * fb; b.z += nz * push * fb;
      const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; // > 0: a drives into b
      const [hitter, victim, v] = closing > 0 ? [a, b, closing] : [b, a, -closing];
      if (v <= 0) continue;
      const wr = (hitter.cls || MED).weight / (victim.cls || MED).weight;   // > 1: a heavy kart hits a light one
      hitter.speed *= Math.min(0.96, 0.88 * Math.sqrt(wr)); victim.speed = Math.min(PHYS.maxSpeed, victim.speed + v * 0.15 * wr);
      if (v > 3 && a.bumpT <= 0) {
        a.bumpT = b.bumpT = 0.3;
        if (v * Math.sqrt(wr) > PHYS.bumpMin && victim.shieldT <= 0 && victim.spinT <= 0) { victim.ctrlT = PHYS.bumpStun; if (victim.drift) releaseDrift(victim, env, false); }
        // truck: rams a clearly lighter kart aside (pushed off its line, loses control briefly, no spin)
        if ((hitter.cls || MED).knock && wr >= ARCHETYPE.knockRatio && v > 2 && victim.shieldT <= 0 && victim.rushT <= 0) {
          const sx = victim === b ? nx : -nx, sz = victim === b ? nz : -nz;
          victim.x += sx * ARCHETYPE.knockPush; victim.z += sz * ARCHETYPE.knockPush; if (!(victim.cls || MED).armor) { victim.ctrlT = Math.max(victim.ctrlT || 0, ARCHETYPE.knockCtrl); victim.speed *= 0.7; }
          if (victim.drift) releaseDrift(victim, env, false);
          env.event({ t: "ram", a: hitter.id, b: victim.id, x: +victim.x.toFixed(1), z: +victim.z.toFixed(1) });
        }
        env.event({ t: "bump", a: hitter.id, b: victim.id, x: +((a.x + b.x) / 2).toFixed(1), z: +((a.z + b.z) / 2).toFixed(1), v: +v.toFixed(1) });
      }
    }
  }
}
function hitCollider(k, c, env) {
  const dx = k.x - c.x, dz = k.z - c.z, min = c.r + KART.radius * ((k.cls || MED).size ?? 1), d2 = dx * dx + dz * dz;
  if (d2 >= min * min || d2 < 1e-6) return;
  const d = Math.sqrt(d2), nx = dx / d, nz = dz / d;
  k.x = c.x + nx * min; k.z = c.z + nz * min;
  const into = -(k.vx * nx + k.vz * nz);
  if (into > 0) {
    k.speed *= 0.45;
    if (into > 3 && k.bumpT <= 0) {
      k.bumpT = 0.3;
      if (into > PHYS.bumpMin) { k.ctrlT = PHYS.bumpStun; if (k.drift) releaseDrift(k, env, false); }
      env.event({ t: "bump", a: k.id, b: null, x: +k.x.toFixed(1), z: +k.z.toFixed(1), v: +into.toFixed(1) });
    }
  }
}
