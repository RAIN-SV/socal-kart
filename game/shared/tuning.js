// Item Kart — every gameplay number in one place (GDD v1.1 §16 "Tunables"). Shared by server and client.
// The kit is balanced around these values: change them only on purpose, and never per theme.

export const TICK_RATE = 30;          // GDD §13: 30 Hz snapshots; physics runs PHYS_SUBSTEPS per tick
export const PHYS_SUBSTEPS = 2;
export const MAX_KARTS = 8;

/** Track rules from Mario Kart 8 Deluxe (R3-C2), checked for every track by shared/check.js.
 *  MK8DX 150cc 3-lap world records are mostly 1:35-2:00 (Baby Park 1:01, Toad Harbor 2:01) → 32-40 s a lap; we aim
 *  for 35-40 s (estimated for a good driver). Corners are judged by the DRIFT they allow: a corner's window = the time
 *  to drive it at corner speed + driftLead before turn-in and after the exit; ≥ driftTiers[2] (3.67 s) gives the
 *  purple / third mini-turbo, ≥ driftTiers[1] (2.2 s) the orange one — MK8 tracks always have both kinds. */
export const TRACK_RULES = {
  lap: [35, 40],          // s, warning outside
  lapHard: [28, 50],      // s, error outside
  corners: [6, 9],        // turns ≥ 30° (closer than 12 m count as one)
  purpleCorners: 1,       // corners long enough for the third tier
  orangeCorners: 2,       // corners long enough for the second tier (purple ones count)
  driftLead: 0.4,         // s of drift a player adds before turn-in and after the exit (each)
  straight: 120,          // m, the longest straight (overtaking, slipstream, items)
  itemRows: [3, 4],       // MK8: an item set every ~quarter lap
  itemGap: 0.15,          // item rows at least this share of a lap apart
};

export const RACE = {
  laps: 3,              // MK8DX: 3 laps of 35-40 s (R3-C2) ≈ 2 min a race, 3 races ≈ 6 min of racing; was 2 laps of 45-50 s
  countdown: 3,          // seconds (3-2-1-GO)
  cutoff: 45,            // seconds the others get once the first kart has finished
  maxRaceTime: 360,      // hard cap per race
  between: 8,            // seconds of results between two races of a series
  seriesRaces: 3,        // GDD v1.3: a cup of 3 races (the first 3 CUP entries); was 4
  points: [10, 8, 6, 5, 4, 3, 2, 1],
  checkpoints: 12,
};

/** Arcade kart physics (server). m/s, m/s², rad. GDD §5.2. */
export const PHYS = {
  maxSpeed: 29,        // ~90 km/h → 35-40 s laps on a ~0.8-0.9 km track (TRACK_RULES)
  accel: 10,
  brake: 21,
  reverseMax: 7,
  reverseAccel: 6,
  coast: 3.2,
  overspeedDrag: 9,
  steerRate: 2.6,
  steerHighSpeed: 0.55,       // tight corners need a brake tap or a drift at full speed
  steerSmooth: 9,
  driftMinSpeed: 13.75,               // MK8DX: a drift starts above 55 % of top speed (25 m/s); was 8
  driftSlip: 0.42,
  driftSpeedMul: 0.95,
  driftTiers: [0.6, 1.3, 2.1],        // 11/11 playtest: orange / purple were out of reach on our short corners (MK8 timings fit its long bends) — now ≈ 0.6 / 1.3 / 2.1 s;      // s of drift for blue / orange / purple — MK8DX default MT thresholds 250 / 660 / 1100 at 5 units/frame (60 fps); was 0.8 / 1.6 / 2.4
  driftBoost: [0.5, 1.2, 1.9],        // 11/11: a bit shorter, the tiers come far more often (sim: finish time kept);        // boost s per tier — MK8DX default MT lengths 30 / 90 / 150 frames; was 0.65 / 1.4 / 2.2
  driftBoostMul: 1.32,                // mini-turbo top-speed multiplier: same as pads / items (R3-C3, plan B — MK8 timings, our multiplier; MK8DX itself uses 1.1)
  jumpBoostMul: 1.35,                 // landing / trick boost multiplier — MK8DX jump boost 1.35
  driftChargeOff: 0.55,               // 11/11: 0.4 → 0.55, a loose line still charges;                // charge rate while NOT steering into the turn (1 = steering in; MK8 2 vs 5 units)
  spurtWindow: 0.5,                   // corner-exit spurt: tap drift within 0.5 s after a drift boost (KartRider Drift ~0.5 s)
  spurtPerfect: [0.1, 0.3],           // … tapped in this part of the window = perfect
  spurtBoost: 0.35, spurtPerfectBoost: 0.55, spurt2Boost: 0.6,   // seconds (at the boost pad's +25 %)
  autoRelease: 1.0,                   // purple tier held this long → released automatically
  hopTime: 0.15,                      // the little hop when a drift starts (client animation)
  boostMul: 1.32,                     // max-speed multiplier of drift / item / landing boosts
  padMul: 1.25,                       // boost pads: +25 %
  draftMul: 1.25,                     // slipstream
  boostKick: 3,                       // instant m/s added when a boost starts
  padBoost: 1.0,                      // seconds per boost pad
  rocketWindow: 1.0,                  // rocket start: tap the throttle on the "1" of the countdown (the last second) …
  rocketPerfect: 0.4,                 // … pressed in the last 0.4 s = perfect start (longer boost)
  rocketBoost: 1.6, rocketBoostGood: 1.0,
  rocketSlip: 0.5,                    // pressed before the "1" (on 3 or 2): wheels spin for 0.5 s at GO
  surface: { road: 1, grass: 0.6, sand: 0.75, dirt: 0.8 },   // GDD: grass −40 %, sand −25 %, dirt −20 %
  offroadDrag: 1.2,
  surfaceGrip: { road: 1, dirt: 0.9, grass: 0.82, sand: 0.76 },   // 11/10 c: steering grip per surface
  slopeG: 6, slopeSpeed: 0.9,   // 11/10 c: grade feel — m/s² per unit grade, top-speed change per unit grade
  verge: 9,   // 11/10 c: m of drivable verge beyond the road edge (then a soft wall)
  kerbWidth: 0.9,
  offTrackMargin: 0.3,
  gravity: 20,
  jumpMinSpeed: 7,
  jumpVy: [7, 11],                    // launch vy range → airtime ≈ 0.8-1.2 s at normal speeds
  airSteer: 0.35,
  landMinAir: 0.4,                    // airtime needed for a landing boost
  landBoost: 0.42,                    // landing boost (s) — MK8DX jump boost 25 frames; was 0.5
  landPerfectBoost: 0.8, landPerfectDeg: 8,   // perfect landing: heading within 8° of the travel direction → longer boost
  trickBoost: 1.0,                    // landing boost after an air trick (s)
  trickWindow: 0.5,                   // tap drift within the first 0.5 s of airtime to trick
  draftDist: 8, draftCos: 0.966, draftCharge: 1.2, draftBoost: 1.0, draftCooldown: 1.5,   // slipstream (±15°)
  bumpStun: 0.3,                      // GDD: hard collisions = 0.3 s without control
  bumpMin: 5,                         // closing speed (m/s) that counts as a hard collision
  resetPenalty: 1.0,
};
export const KART = { radius: 0.85, length: 1.9, width: 1.2, height: 1.0 };

/** Items (GDD §6). All effects are resolved on the server. */
export const ITEMS = {
  // R5: 12 items (MK8-style variety). tri → duo → boost = three boosts; homing = a shot that steers at the kart ahead;
  // bomb = thrown ahead, blows up after a fuse (radius); mega = giant + faster + immune, flattens karts; ink = blots the
  // screens of everyone ahead; ghost = invisible + immune, steals the item of the kart ahead; zap = spins and shrinks
  // everyone ahead (comeback). "duo" is only the second use of tri (never drawn).
  kinds: ["boost", "shot", "trap", "shield", "rush", "tri", "duo", "homing", "bomb", "mega", "ink", "ghost", "zap"],
  homingTurn: 3.2, homingRange: 70,
  bombThrow: 16, bombFuse: 1.3, bombRadius: 8, bombSpin: 1.5,   // 11/10 f: the big area hit
  megaTime: 7, megaMul: 1.15, megaSize: 3,   // 11/10 e: the swim ring makes kart + driver ×3 (look AND collision): it fills the lane, karts behind have to go round
  inkTime: 5,   // vision only — no spin
  ghostTime: 3,
  zapSpin: 0.5, zapSlowTime: 4, zapSlow: 0.8,   // short spin, long shrink: the comeback slows the field
  boostTime: 1.5,
  shotSpin: 1.3, homingSpin: 0.8, shotSpeed: 40,   // taco: hard to aim, hurts; gull: sure to hit, hurts less shotLife: 3.0, shotRadius: 1.4, shotFollow: 1.8,   // straight, follows the road's bend, never locks on
  trapSpin: 0.8, trapRadius: 1.3, trapLife: 45, trapMax: 12, trapArm: 0.35,
  shieldTime: 6,
  // 11/10 f: spin time by race progress (lap 1 × stunEarly → last lap × stunLate), last two × stunBackMul, leader × stunLeadMul;
  // the leader gets a free bubble (leaderShieldTime s) with leaderShieldChance of its item boxes
  stunEarly: 0.7, stunLate: 1.2, stunBackMul: 0.75, stunLeadMul: 1.1, leaderShieldChance: 0.3, leaderShieldTime: 3,
  rushTime: 3, rushMul: 1.35, rushEndBoost: 0.5,          // comeback item: auto-drive along the track, immune, pushes karts aside
  stunMax: 1.5,          // one stun never lasts longer
  stunRaceCap: 5,        // hard cap of spin-out time per kart per race …
  stunRaceCapHuman: 3, stunNewbieCapHuman: 2,   // humans in the first BOTS.newbieRaces races: ≤ 2 s of spin per race   // … 3 s for humans (GDD v1.3: getting hit must never take over the race)
  capSlow: 0.7,          // … after it, a hit only slows the kart to 70 % speed
  stunGrace: 0.5,        // no second spin within 0.5 s of the last one
  roulette: 1.5,
  boxRespawn: 3,
  boxesPerRow: 4,
  boxRadius: 1.6,
  // distance to the leader (m) → weights [boost, shot, trap, shield, rush]  (GDD §6.3)
  odds: [
    //        boost shot trap shield rush tri duo homing bomb mega ink ghost zap
    { upTo: 30, w: [8, 16, 26, 32, 0, 0, 0, 4, 8, 0, 4, 6, 0] },   // 11/10 f: more shields at the front
    { upTo: 120, w: [18, 25, 14, 14, 0, 8, 0, 10, 8, 4, 6, 6, 0] },
    { upTo: Infinity, w: [22, 22, 4, 6, 0, 16, 0, 12, 4, 8, 6, 6, 4] },
  ],
  lastTwoFar: [16, 16, 2, 4, 12, 16, 0, 10, 2, 10, 4, 4, 4],   // > 120 m behind AND one of the last two
  firstRowLap1: ["boost", "shot"],   // lap 1, first row: only boost or shot
};

// 11/12 playtest (5 colleagues, 16 races): humans finished 8th in 10 races, best 5th → bots ease off harder: a bot far
// ahead of every human slows up to 10 % from 30 m, a human in the bottom half gets up to +9 % from 30 m, race 1 is 6 %
// easier, normal bots drive at 90 %, and bots spare human targets with shots more often. Target: a newcomer finishes top 4.
/** Bots (GDD §10). speedMul = share of max speed; catchUp = max speed bonus when behind the best human. */
export const BOTS = {
  easy:   { speedMul: 0.84, aLat: 15, lookT: 0.75, steerGain: 1.9, driftTier: 0, cutGain: 30, catchUp: 0.06, catchFrom: 30,  react: 1.0, rocket: 0.0, shortcut: 0.15, trick: 0,   items: "boostOnly" },
  normal: { speedMul: 0.90, aLat: 20, lookT: 0.62, steerGain: 2.2, driftTier: 2, cutGain: 50, catchUp: 0.08, catchFrom: 40,  react: 0.5, rocket: 0.35, shortcut: 0.45, trick: 0.5, items: "personality" },
  hard:   { speedMul: 1.00, aLat: 25, lookT: 0.55, steerGain: 2.5, driftTier: 3, cutGain: 60, catchUp: 0.05, catchFrom: 120, react: 0.2, rocket: 0.7, shortcut: 0.8,  trick: 1,   items: "personality" },
  leaderSlow: 0.10,      // a bot far ahead of every human slows down by at most 5 %
  leaderGap: 30,         // … once it leads the best human by this many metres
  humanAssist: 0.09,     // newcomer help: a human far behind the leader gets up to +5 % top speed …
  humanAssistFrom: 30,   // … from this gap (m), full at +150 m; never while in the top half
  newbieRaces: 2,        // newcomer protection (optimization plan A): in the first N races of a cup the bots …
  newbieSpare: 0.75,     // … pass on a shot / trap whose victim would be a human this often (they still race hard)
  firstRaceEase: 0.06,   // race 1 of a cup: bots drive 3 % slower when humans are in the room (first impression)
};

/** Personalities (GDD §8): how a roster driver races and uses items. driftBias shifts the drift tier it aims for. */
/** Kart classes (GDD v1.2 §8): small trade-offs (top speed within ±0.5 % so long straights do not decide it), ±8 % at most, balanced with bot simulations of any roster mix (the kit's
 *  and one with two heavy karts and a heavy defensive driver: ≤ 10 points between classes). accel/maxSpeed/steer are
 *  multipliers; weight decides who gets pushed in kart-vs-kart bumps (heavier pushes lighter) and how much a hit slows. */
/** R5: `size` = how big the kart looks AND its collision radius (exaggerated on purpose: bike 0.75 … truck 1.6). */
export const KART_CLASSES = {
  // 11/10 f: every kart has ONE signature you can see and play (shown in the kart picker), and the stats are 10-15 %
  // apart so the classes feel different. sig = the signature key read by server/physics.js + server/items.js.
  light:   { accel: 1.12, maxSpeed: 0.97, steer: 1.10, weight: 0.80, offroad: 1.05, size: 0.8, glide: true, driftCharge: 1.15, driftLen: 1.1 },            // 飞毯: long floaty jumps, +50 % landing boost
  medium:  { accel: 1.00, maxSpeed: 1.00, steer: 1.00, weight: 1.00, offroad: 1.00, size: 1.0, potion: 0.35, driftCharge: 1.0, driftLen: 1.0 },          // 魔药锅: 35 % — an item comes back once after use
  heavy:   { accel: 0.92, maxSpeed: 1.02, steer: 0.93, weight: 1.40, offroad: 0.97, size: 1.3, armor: true, driftCharge: 0.9, driftLen: 0.92 },            // 犀牛: hits on props / karts barely slow it, no stun
  loco:    { accel: 0.88, maxSpeed: 1.00, steer: 0.90, weight: 1.30, offroad: 0.95, size: 1.3, steam: 0.1, driftCharge: 0.9, driftLen: 0.95 },            // 火车头: builds steam on straights → up to +10 % top speed
  sport:   { accel: 1.05, maxSpeed: 1.00, steer: 1.05, weight: 1.00, offroad: 1.00, size: 1.0, driftBoostMul: 1.3, driftCharge: 1.05, driftLen: 1.0 },    // 音响车: drift boosts last 30 % longer
  truck:   { accel: 0.82, maxSpeed: 1.04, steer: 0.84, weight: 2.00, offroad: 0.97, knock: true, size: 1.6, driftCharge: 0.85, driftLen: 0.9 },            // 巴士: rams lighter karts aside
  bike:    { accel: 1.25, maxSpeed: 0.97, steer: 1.20, weight: 0.60, offroad: 0.95, wheelie: true, diver: true, size: 0.75, driftCharge: 1.15, driftLen: 1.05 },   // 小潜艇: wheelie on straights, full speed under water
  offroad: { accel: 0.97, maxSpeed: 0.99, steer: 0.97, weight: 1.30, offroad: 1.70, size: 1.2, driftCharge: 0.97, driftLen: 1.0 },                         // 蘑菇车: grass / sand / dirt barely slow it
};
// 11/11 drift by class (Mario Kart 8 Deluxe's hidden Mini-Turbo stat: light karts charge sparks faster and keep the
// boost longer, heavy ones are slower — MK8DX Baby Peach MT 10 … Bowser MT 0): driftCharge = spark charge rate,
// driftLen = mini-turbo length (× PHYS.driftBoost). Sport keeps its own signature (driftBoostMul 1.3).
/** Archetype tuning: truck ram, bike wheelie. */
export const ARCHETYPE = { knockRatio: 1.3, knockPush: 2.4, knockCtrl: 0.6, wheelieAfter: 1.6, wheelieBoost: 0.6 };

export const PERSONALITIES = {
  aggressive:  { line: 1.05, shotRange: 30, trapBehind: 0,  shieldBehind: 10, boostOnStraight: false, shortcutBias: 0.1,  driftBias: 0,  hoard: false },
  steady:      { line: 1.0, shotRange: 24, trapBehind: 9,  shieldBehind: 18, boostOnStraight: true,  shortcutBias: 0,    driftBias: 0,  hoard: false },
  defensive:   { line: 0.9, shotRange: 16, trapBehind: 12, shieldBehind: 20, boostOnStraight: true,  shortcutBias: -0.2, driftBias: 0,  hoard: false },
  opportunist: { line: 1.1, shotRange: 20, trapBehind: 8,  shieldBehind: 12, boostOnStraight: false, shortcutBias: 0.25, driftBias: 0,  hoard: true },
};
