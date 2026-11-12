// ============================================================================================================
// THEME — the file you edit (with client/world.js). Gameplay, physics, items, bots and race flow are finished;
// everything that makes this game *this* game comes from the data below. Keep the shapes, change the values.
// Positions on a track are written as [controlPointIndex, metresAfterIt] so they survive edits of the points.
// Run server_sim / validate_game after every change: shared/check.js explains anything that breaks the rules
// (it checks EVERY track in TRACKS).
// ============================================================================================================

import { buildTrack } from "./build.js";

/** 11/10 exaggerated scale (视觉冲击): the karts stay toy-sized, the world is blown up (client/world.js draws with it,
 *  shared/track.js sizes the solid colliders with it, so what you see is what you hit). */
export const BIG = { hero: 2.6, group: 1.8, road: 1.5, land: 2.2, far: 3, terrain: 2.3 };

export const THEME = {
  name: { en: "SoCal Kart", zh: "南加州卡丁车" },
  pitch: {
    en: "The SoCal Cup: Pacific Coast Highway, a dive past the kelp reef and a power-line rail ride over the canyon — drift, hop wires, grab item boxes.",
    zh: "南加州杯：太平洋海岸公路、潜入海草礁、骑上电线横越峡谷——漂移、跳电线、抢道具箱！",
  },
};

/** The tracks of the cup (GDD v1.2 §7): 3 layouts. TRACKS[0] is the player's track — design it from their wishes.
 *  TRACKS[1] and [2] are ready, rule-checked layouts: rename them, set `time`, reshape only if the theme needs it.
 *  Per track:
 *   name {en, zh} · time "day" | "sunset" | "night" (lighting) · pitch {en, zh} (one line, shown before the race)
 *   points: centerline [x, z, width, height] — closed loop in driving order (metres). Rules (Mario Kart 8 pace, TRACK_RULES in tuning.js):
 *     lap 35-40 s (about 0.8-0.9 km; check.js estimates it) × 3 laps, 6-9 corners incl. ≥ 1 hairpin and ≥ 1 long
 *     sweeper; corners judged by the drift they allow: ≥ 1 long enough for the 3rd drift tier (3.7 s), ≥ 2 for the 2nd
 *     (2.2 s) — check.js prints each corner's window; a ≥ 120 m straight,
 *     width 12-16 m, gentle height changes (≤ 12 % slope), never cross or touch itself.
 *   start: index of the start/finish control point
 *   offroad: { kind: "grass" | "sand" | "dirt", zones: [{ from, to, side: "left" | "right" | "both", kind }] }
 *   shortcut (exactly 1): leaves at `from`, rejoins at `to` through `points`; `kind` sand/dirt so it only pays off
 *     with a boost. It must stay clear of the main road except at its two ends.
 *   jump (1): a full-width ramp; keep ≥ 85 m of straight after the lip. Put something under/after it in world.js.
 *   pads: 4-6 boost pads [position, lateral m (+ = left)] on straights · itemRows: 3-4 rows of 4 boxes spread
 *   over the lap (about every quarter lap, ≥ 15 % of a lap apart), not in corners */
// TRACKS[0] — Pacific Coast Dive & Wire (R4): one lap = three routes in a row — the coast highway, a dive under
// the sea past the kelp reef, and a power-line rail ride over a canyon. Bigger height changes than any R3 track.
const T0 = buildTrack({ width: 14, label: "TRACKS[0]", segments: [
  // 11/10 cinematic fusion (sketch ①–⑩): start on the cliff-top PCH, S-bends down the cliff, hairpin to the beach,
  // pier → whale dive → kelp S → shipwreck → geyser, climb the canyon, power-line rail, lighthouse sweeper, drop jump
  ["straight", 118.8],                       // 0 ① cliff-top PCH start straight, start line 60 m in
  ["turn", 43, 50, { rise: -3 }],       // 1 ② cliff S-bend: left …
  ["turn", -36, 50, { rise: -3 }],      // 2 … and right, dropping down the cliff face
  ["straight", 40, { rise: -5, flex: true }], // 3 cliff road down to the beach
  ["turn", -151.5, 25],                   // 4 ③ Taco-stand hairpin onto the beach
  ["straight", 90, { flex: true }],       // 5 ④ pier straight
  ["straight", 72.5, { rise: -9 }],       // 6 ⑤ DIVE: the road ramps down into the sea (whale)
  ["turn", -22, 35],                      // 7 onto the seabed
  ["straight", 65],                       // 8 reef run (item row)
  ["turn", 73, 47.5],                       // 9 ⑥ kelp S-bend: left …
  ["straight", 57.5],                       // 10 ⑦ geyser
  ["turn", -97, 35],                      // 11 … long right round the shipwreck
  ["straight", 72.5, { rise: 9.9 }],          // 12 ⑧ climb out of the sea (boost pad)
  ["turn", -81, 45, { rise: 6.6 }],         // 13 canyon sweeper, still climbing
  ["straight", 45, { rise: 6.4 }],        // 14 up the bluff to the first power pole
  ["straight", 51.2],                       // 15 ⑨ RAIL: onto the wires above the inlet
  ["turn", -24.5, 48.8],                    // 16 RAIL: wire bend
  ["straight", 58.8],                       // 17 RAIL: the long span
  ["turn", -64, 67.5],                      // 18 ⑩ lighthouse sweeper on the cliff top
  ["straight", 63.8, { rise: -3 }],       // 19 the drop jump back onto the start straight
] });
// TRACKS[1] — Harbor Sunset (R5f: themed + exaggerated): boardwalk amusement pier → up through the city streets to an
// overpass → dock CANNON glide over the harbour → down to the quay → pier hairpin → the jump
const T1 = buildTrack({ width: 14, label: "TRACKS[1]", segments: [
  ["straight", 141, { flex: true }],      // 0 boardwalk start straight (pier: roller coaster, prize booths) — start line 60 m in
  ["turn", 104.5, 47],                    // 1 ferris-wheel sweeper — sandy short cut across its inside
  ["straight", 30],                       // 2
  ["turn", 83.1, 18],                     // 3 into downtown: first block corner
  ["straight", 70, { rise: 11 }],         // 4 Main Street climb (16 %) up to the overpass
  ["turn", -79.8, 23],                    // 5 overpass corner, high above the docks
  ["straight", 51],                       // 6 overpass top: the dock cannon fires you over the harbour
  ["turn", 84.3, 23],                     // 7 (flown over)
  ["straight", 70, { rise: -6 }],         // 8 downtown descent (rolling barrels from lap 2)
  ["turn", 63.5, 32],                     // 9
  ["straight", 60, { rise: -5 }],         // 10 down to the quay
  ["turn", -55.6, 32],                    // 11 harbour kink
  ["straight", 33],                       // 12
  ["turn", 160, 20, { width: 13 }],       // 13 pier hairpin
  ["straight", 117, { flex: true }],      // 14 the jump
] });
// TRACKS[2] — Cliff Top Twists (R5f: themed + exaggerated): cliff-top raceway → hairpin → a plunging jump into the
// green hills → headland sweeper → Route 66 TELEGRAPH-WIRE rail ride through the desert → canyon climb → cannon glide home
const T2 = buildTrack({ width: 14, label: "TRACKS[2]", segments: [
  ["straight", 154, { flex: true }],      // 0 raceway start straight (grandstand, pit garage) — start line 60 m in
  ["turn", 170, 20, { width: 13 }],       // 1 cliff-top hairpin
  ["straight", 120, { rise: -12 }],       // 2 the plunge: jump off the cliff edge, 12 m down
  ["turn", -111.5, 27],                   // 3 into the green hills
  ["straight", 60, { rise: 8 }],          // 4 hill climb (rolling boulders from lap 2)
  ["turn", 170, 41],                      // 5 headland sweeper — dirt short cut across its inside
  ["straight", 62],                       // 6 ROUTE 66: ride the telegraph wires over the dry wash
  ["turn", 54, 27],                       // 7 RAIL: wire bend
  ["straight", 50, { rise: 8 }],          // 8 canyon climb (16 %)
  ["turn", -47.1, 24],                    // 9
  ["straight", 30, { flex: true }],       // 10 mesa top: the oil-derrick cannon
  ["turn", 124.6, 25],                    // 11 (flown over)
  ["straight", 50, { rise: -4 }],         // 12 back down to the raceway
] });

export const TRACKS = [
  {
    name: { en: "Pacific Coast Dive & Wire", zh: "太平洋海岸·潜水与电线" }, time: "day",
    pitch: { en: "Coast highway, a dive past the kelp reef, then ride the power lines over the canyon — hop wires for boosts!", zh: "海岸公路→潜入海底珊瑚礁→骑上电线横越峡谷，在电线间跳跃加速！" },
    colors: { grass: 0xa9c97a, grass2: 0x9fc070, sand: 0xeedcb4,   /* 11/05: calmer verge — the lime strip glowed against the sand */ road: 0x4f5361, road2: 0x565a69, kerbA: 0xff6b4a, kerbB: 0xfff4e0, seabed: 0xd6c08f, seabed2: 0xc8b07e, sea: 0x2c9cc6, railGlow: 0x7af0ff },
    points: T0.points,
    start: T0.start,
    waterY: 8.6,
    underwater: [{ from: T0.at(6, 0), to: T0.at(13, 0) }],
    rail: { from: T0.at(15, 0), to: T0.at(19, 0), lanes: [-4.5, 0, 4.5], ground: -1, poleEvery: 23 },
    offroad: { kind: "sand", zones: [{ from: T0.at(0, 0), to: T0.at(2, 0), side: "left", kind: "sand" }] },
    jump: { at: T0.at(19, 35), length: 10, height: 1.6 },
    pads: [[T0.at(0, 85), 0], [T0.at(8, 20), 1.5], [T0.at(12, 30), 0], [T0.at(3, 10), -1.5]],
    itemRows: [T0.at(8, 25), T0.at(17, 40), T0.at(3, 38)],
    // R5 set pieces: a geyser on the reef shoots you out of the sea into a long glide (3 boost rings on the arc);
    // boost rings beside the outer wires (hop lanes to grab them); beach balls rolling across the road from lap 2
    cannons: [{ at: T0.at(10, 8), length: 140, height: 16, kind: "geyser", rings: [0.3, 0.5, 0.7], ringR: 3.2 }],
    // the artist's whale in three separate pieces over the dive: the head swallows you at the top of the ramp, the back
    // humps out of the sea halfway down, the tail fin stands above the water over the seabed
    arches: [{ from: T0.at(6, 0), to: T0.at(8, 22), parts: [{ name: "whale_head", height: 19.3, len: 21, flip: true }, { name: "whale_body", height: 16, len: 30.4, dy: -4 }, { name: "whale_tail", height: 20.5, len: 21.7, dy: -3 }] }],   // dy: sunk so the back and the tail break the surface as separate humps
    gates: [],   // 11/05: the two surfboard arches came right before / after the START gantry and the whale (4 gates in 150 m) — removed
    // 11/05 themed groups along the Pacific Coast: start-straight drinks stand, beach party, surf shop, lifeguard post;
    // on the seabed a coral garden and the shipwreck; a gas stop in the canyon; a lookout by the lighthouse
    groups: [
      { at: T0.at(0, 35), side: 1, off: 6, items: [["coconut_drink_stand", 0, 0, 3.8], ["beach_cooler_box", 3.2, -1.2, 1.2], ["beach_umbrella_striped", -3.4, 0.5, 3.6], ["boardwalk_bench", 1, 3, 1.3]] },
      { at: T0.at(0, 100), side: -1, off: 7, items: [["volleyball_net", 0, 2, 2.4], ["beach_ball_giant", 4, -1, 2.4], ["boombox_speaker", -4, -1, 1.4], ["lounge_chair", -2, 4.5, 1.4], ["lounge_chair", 2.5, 4.5, 1.4]] },
      { at: T0.at(4, 40), side: 1, off: 6, items: [["lifeguard_buoy_post", 0, 0, 2.6], ["kayak_stack", 3.5, 1.5, 2.2], ["shower_post", -3, 0.5, 2.4], ["beach_towel_rack", -1, 3.5, 1.4]] },
      { at: T0.at(19, 60), side: 1, off: 7, items: [["surf_shop_sign", 0, 0, 3], ["rental_bike_rack", 3.5, 0.5, 1.8], ["kayak_stack", -3.5, 1, 2.2], ["flip_flops_giant", 0.5, 3.5, 1.6]] },
      { at: T0.at(8, 15), side: -1, off: 5, items: [["coral_brain", 0, 0, 3], ["coral_branch_pink", 3, 1.5, 3.6], ["sea_anemone", -3, 1, 2], ["giant_clam", 1, 4, 2], ["seahorse_statue", -2, 4.5, 3.5]] },
      { at: T0.at(11, 20), side: 1, off: 8, items: [["shipwreck_piece", 0, 3, 8], ["treasure_chest", -4, -1.5, 1.6], ["sunken_anchor", 4, -1, 3], ["diver_helmet", -1, -2.5, 1.4]] },
      { at: T0.at(13, 10), side: -1, off: 7, items: [["gas_station_pump", 0, 0, 3], ["gas_can_stack", 2.5, -0.5, 1.3], ["rusty_pickup_truck", -4.5, 1.5, 2.6], ["cow_skull_sign", 3.5, 2.5, 2.2]] },
      { at: T0.at(18, 5), side: -1, off: 6, items: [["pier_lamp_post", 0, 0, 4], ["seagull_statue", 2.5, 1, 1.8], ["boardwalk_bench", -2.5, 0.5, 1.3], ["pier_rope_posts", 0.5, -1.5, 1.2]] },
    ],
    themes: ["beach", "pier", "track", "nature"],
    zones: [{ at: T0.at(4, 0), theme: "beach" }, { at: T0.at(0, 25), theme: "track" }, { at: T0.at(0, 95), theme: "beach" }, { at: T0.at(12, 20), theme: "desert" }, { at: T0.at(15, 0), theme: "nature" }, { at: T0.at(19, 40), theme: "beach" }],
    heroes: [{ name: "tiki_hut_bar", at: T0.at(4, 15), side: -1, off: 9, h: 7 }, { name: "grandstand_small", at: T0.at(0, 55), side: -1, off: 8, h: 8 },
      { name: "old_water_tower", at: T0.at(13, 25), side: 1, off: 12, h: 16 }, { name: "windmill_lighthouse", at: T0.at(18, 15), side: -1, off: 16, h: 17 },
      // 11/10 the artist's mid / large set pieces (中大型布景模型)
      { name: "pirate_ship_swing", at: T0.at(19, 40), side: 1, off: 12, h: 6 }, { name: "pineapple_kiosk", at: T0.at(0, 68), side: 1, off: 9, h: 7 },
      { name: "octopus_carousel", at: T0.at(2, 50), side: -1, off: 12, h: 6 }, { name: "straw_hat_house", at: T0.at(5, 12), side: -1, off: 12, h: 7 }, { name: "ice_cream_kiosk", at: T0.at(2, 30), side: 1, off: 9, h: 6 }],
    rings: [],   // 11/10 e: the geyser rings sit on its flight arc (cannons[0].rings)   // 11/10 c: the boost rings beside the wires removed (user)
    hazards: [{ at: T0.at(3, 15), period: 4.6, fromLap: 2, r: 1.7 }, { at: T0.at(0, 92), period: 5.4, phase: 1.3, fromLap: 2, r: 1.7 }],
  },
  {
    name: { en: "Harbor Sunset", zh: "落日港湾" }, time: "sunset",
    pitch: { en: "Boardwalk rides, a climb through downtown, then the dock cannon fires you over the harbour!", zh: "码头游乐园→爬坡穿城→码头大炮把你射过整个港湾！" },
    colors: { grass: 0xd9c27a, grass2: 0xcdb46c, road: 0x5c5468, road2: 0x655c72 },
    points: T1.points,
    start: T1.start,
    offroad: { kind: "grass", zones: [{ from: T1.at(1, 0), to: T1.at(2, 0), side: "both", kind: "sand" }] },
    shortcut: { ...T1.shortcut(1, 15, 1, 66, { bulge: 0 }), kind: "sand" },
    jump: { at: T1.at(14, 12), length: 10, height: 1.6 },
    themes: ["pier", "city", "track", "beach"],
    // R5f: scenery by section (client/world.js) — each zone runs to the next one; heroes = landmarks at chosen spots
    zones: [{ at: T1.at(0, 25), theme: "track" }, { at: T1.at(0, 95), theme: "pier" }, { at: T1.at(3, 0), theme: "city" }, { at: T1.at(10, 30), theme: "beach" }, { at: T1.at(12, 0), theme: "pier" }],
    heroes: [{ name: "ferris_wheel_small", at: T1.at(1, 45), side: 1, off: 22, h: 26 }, { name: "roller_coaster_segment", at: T1.at(0, 120), side: -1, off: 14, h: 14 },
      { name: "diner_building", at: T1.at(5, 15), side: -1, off: 10, h: 9 }, { name: "pirate_ship_ride", at: T1.at(13, 25), side: 1, off: 14, h: 13 },
      { name: "carousel", at: T1.at(12, 20), side: -1, off: 10, h: 9 }, { name: "grandstand_small", at: T1.at(0, 55), side: 1, off: 8, h: 8 }],
    cannons: [{ at: T1.at(6, 5), length: 125, height: 15, kind: "cannon" }],
    rings: [{ at: T1.at(6, 36), h: 11, r: 3 }, { at: T1.at(7, 15), h: 15, r: 3 }, { at: T1.at(8, 13), h: 11.5, r: 3 }],
    hazards: [{ at: T1.at(8, 45), period: 4.4, fromLap: 2, r: 1.7 }, { at: T1.at(0, 125), period: 5.2, phase: 1.1, fromLap: 2, r: 1.7 }],
    pads: [[T1.at(0, 100), 0], [T1.at(4, 20), 0], [T1.at(8, 30), 1.5], [T1.at(12, 20), -1.5], [T1.at(14, 90), 1.5]],
    itemRows: [T1.at(0, 135), T1.at(4, 40), T1.at(10, 30), T1.at(14, 65)],
  },
  {
    name: { en: "Cliff Top Twists", zh: "海崖回旋" }, time: "day",
    pitch: { en: "Plunge off the cliff, ride Route 66's telegraph wires, then an oil-derrick cannon flings you home!", zh: "冲下悬崖→骑上66号公路电报线→油井大炮把你弹回终点！" },
    colors: { grass: 0x5fd068, grass2: 0x52c45c, sand: 0xe8b878 },
    points: T2.points,
    start: T2.start,
    offroad: { kind: "grass", zones: [{ from: T2.at(5, 0), to: T2.at(6, 0), side: "both", kind: "dirt" }, { from: T2.at(8, 0), to: T2.at(10, 30), side: "both", kind: "sand" }] },
    shortcut: { ...T2.shortcut(5, 12, 5, 122, { bulge: 17 }), kind: "dirt" },
    jump: { at: T2.at(2, 12), length: 10, height: 2.2 },
    rail: { from: T2.at(6, 10), to: T2.at(8, 0), lanes: [-4.5, 0, 4.5], ground: -14, poleEvery: 22 },
    themes: ["nature", "desert", "track"],
    zones: [{ at: T2.at(12, 20), theme: "track" }, { at: T2.at(2, 40), theme: "nature" }, { at: T2.at(6, 0), theme: "desert" }],
    heroes: [{ name: "grandstand_small", at: T2.at(0, 55), side: 1, off: 8, h: 8 }, { name: "pit_garage", at: T2.at(0, 100), side: -1, off: 8, h: 7 },
      { name: "old_water_tower", at: T2.at(9, 10), side: -1, off: 12, h: 16 }, { name: "adobe_hut", at: T2.at(8, 25), side: 1, off: 10, h: 7 },
      { name: "windmill_farm", at: T2.at(6, 40), side: 1, off: 18, h: 14 }, { name: "oil_pump_jack", at: T2.at(10, 10), side: -1, off: 9, h: 7 },
      { name: "lighthouse_small", at: T2.at(1, 25), side: 1, off: 14, h: 18 }],
    cannons: [{ at: T2.at(10, 5), length: 110, height: 13, kind: "cannon" }],
    rings: [{ at: T2.at(11, 2), h: 9.8, r: 3 }, { at: T2.at(11, 30), h: 13, r: 3 }, { at: T2.at(12, 3), h: 9.8, r: 3 },
      { at: T2.at(6, 22), lat: 4.5, h: 1.0, r: 2.2 }, { at: T2.at(6, 48), lat: -4.5, h: 1.0, r: 2.2 }],
    hazards: [{ at: T2.at(4, 30), period: 4.8, fromLap: 2, r: 1.8 }, { at: T2.at(12, 30), period: 5.0, phase: 0.8, fromLap: 2, r: 1.8 }],
    pads: [[T2.at(0, 90), 0], [T2.at(2, 70), 1.5], [T2.at(4, 20), -1.5], [T2.at(8, 20), 0], [T2.at(12, 45), 1.5]],
    itemRows: [T2.at(0, 105), T2.at(2, 100), T2.at(6, 40), T2.at(12, 25)],
  }
];

/** The cup = one platform match: the races in order. `mirror: true` flips the layout (every corner turns the other
 *  way) and `time` overrides the lighting — the 4th race is a night race on the mirrored first track. */
// 分支1 11/05: tracks 1 and 2 are FROZEN (not raced) while the Pacific Coast is polished — the cup runs track 0 only
export const CUP = [
  { track: 0 },
  { track: 0, mirror: true, time: "night" },   // 11/10 e: the mirrored race is a night drive with headlights
];

/** Roster (GDD §8): 4 karts × 2 drivers = 8 drivers with unique names. ROSTER[0] is the hero kart (assets/hero,
 *  generated from the user's prompt). ROSTER[1..3] are the rival karts: generate them as props named exactly like
 *  `prop` (rival_1..rival_3, polycount 3000) and set `prop` only once asset_status says they are ready.
 *  class (GDD v1.3 archetypes, use at least three): "sport" (reference) | "truck" (slow start, top speed, rams lighter karts) |
 *  "bike" (quick, nimble, wheelie boost on straights) | "offroad" (grass / sand / dirt barely slow it); light / medium / heavy still work.
 *  Per driver: name ≤ 12 chars (unique), slogan ≤ 30 chars (en + zh), personality: aggressive | steady | defensive |
 *  opportunist, color: the kart's paint for this driver. `yaw`: rotate a prop that faces −z (Math.PI).
 *  Players pick a driver in the lobby (A / D, arrows or tap); bots take the free ones. */
/** Folder of the hero kart under assets/ (the library keeps every hero; this picks one). */
/** 11/05 start straight dressing from the library: the START gantry over the line (stretched across the road), and
 *  chequered flag poles instead of the program flags. Remove either line to get the program version back. */
export const START_GANTRY = { name: "start_gate_v3", h: 12, sx: 2.0, yaw: 0, sink: 0, lamps: false, label: { y: 8.55, w: 9.4, h: 2.3, z: 1.62 } };   // 11/10 c: Meshy START arch (pastel pillars, mint beam, blank sign) — the START word is painted on its sign   // 11/10 c: the old gantry removed; a new START arch built in code (client/game.js buildStartArch)   // lamps: false — no 3D countdown discs (11/10); swap name to "start_gate_v2" once scripts/gen-prop.mjs made it   // sink: its own road plinth goes under the asphalt (it stood on the road as a kerb)   // yaw: the START sign faces the karts coming up to the line
export const FLAG_PROP = "race_flag_pole";
export const HERO_DIR = "hero_stereo";

export const ROSTER = [   // 分支1 11/05: the artist's newest 8 karts (Meshy, 4 Nov) — all noses −X; hero = Stereo Kart (assets/hero_stereo)
  { prop: null, yaw: 0, class: "sport", label: { en: "Stereo", zh: "音响车" }, drivers: [   // hero: Stereo Kart (assets/<HERO_DIR>, manifest.yaw)
    { name: "Bass", slogan: { en: "Feel the drop!", zh: "感受低音炮！" }, personality: "opportunist", color: 0x35d0e0 },
    { name: "Remix", slogan: { en: "One more lap, one more beat.", zh: "再来一圈，再来一拍。" }, personality: "steady", color: 0xb04cf0 },
  ] },
  { prop: "k_triple_decker_bus", yaw: Math.PI / 2, class: "truck", seatAdj: { dy: 0.6 },   /* the driver rides the open top deck (the cockpit search found the enclosed lower deck) */ label: { en: "Double-decker", zh: "双层巴士" }, drivers: [
    { name: "Doubledeck", slogan: { en: "Next stop: first place.", zh: "下一站：第一名。" }, personality: "aggressive", color: 0xe9473f },
    { name: "Fare", slogan: { en: "Please mind the gap.", zh: "请注意车距。" }, personality: "defensive", color: 0x2ec4b6 },
  ] },
  { prop: "k_rhino", yaw: Math.PI / 2, class: "heavy", seatAdj: { dy: 0.2 }, label: { en: "Rhino", zh: "犀牛" }, drivers: [
    { name: "Tank", slogan: { en: "Lane? I AM the lane.", zh: "车道？我就是车道。" }, personality: "aggressive", color: 0x9aa3ad },
    { name: "Rocco", slogan: { en: "Horn first, ask later.", zh: "先顶再说。" }, personality: "defensive", color: 0x6c757d },
  ] },
  { prop: "k_mushroom", yaw: Math.PI / 2, class: "offroad", label: { en: "Mushroom", zh: "蘑菇车" }, drivers: [
    { name: "Shroomy", slogan: { en: "Sand, kelp, dirt: all road.", zh: "沙子海草泥巴，统统是路。" }, personality: "steady", color: 0xff5d5d },
    { name: "Morel", slogan: { en: "Slow cook, fast finish.", zh: "慢炖快冲。" }, personality: "opportunist", color: 0xf4d35e },
  ] },
  { prop: "k_cauldron", yaw: Math.PI / 2, class: "medium", label: { en: "Cauldron", zh: "魔药锅" }, drivers: [
    { name: "Brewster", slogan: { en: "Something's cooking...", zh: "锅里有好东西……" }, personality: "opportunist", color: 0x7b3fa0 },
    { name: "Hex", slogan: { en: "Bubble, bubble: trouble!", zh: "咕嘟咕嘟，你要倒霉。" }, personality: "aggressive", color: 0x3ad6b0 },
  ] },
  { prop: "k_magic", yaw: Math.PI / 2, class: "light", label: { en: "Magic Carpet", zh: "飞毯" }, drivers: [
    { name: "Aladdin", slogan: { en: "Whole new lap!", zh: "全新的一圈！" }, personality: "opportunist", color: 0x2b3fb0 },
    { name: "Zephyr", slogan: { en: "Catch me on the wires!", zh: "电线上来抓我呀！" }, personality: "steady", color: 0xf2b134 },
  ] },
  { prop: "k_submarine", yaw: Math.PI / 2, class: "bike", label: { en: "Submarine", zh: "小潜艇" }, drivers: [
    { name: "Nemo", slogan: { en: "Dive in, zoom out.", zh: "潜下去，冲出来。" }, personality: "steady", color: 0xffd23f },
    { name: "Bubbles", slogan: { en: "Periscope up, rivals down.", zh: "潜望镜升起，对手沉底。" }, personality: "aggressive", color: 0x29b6c9 },
  ] },
  { prop: "k_train", yaw: Math.PI / 2, class: "loco", seatAdj: { lift: 0.22, back: -0.05, wheel: { y: 0.6, z: 0.12, r: 0.09 } },   /* the loco's navy wheel stands at the front of the cab */ label: { en: "Loco", zh: "火车头" }, drivers: [
    { name: "Chuggs", slogan: { en: "All aboard the podium!", zh: "全员登上领奖台！" }, personality: "defensive", color: 0xd8342b },
    { name: "Piston", slogan: { en: "Choo-choo, coming through.", zh: "呜呜，让一让。" }, personality: "opportunist", color: 0x1f3c88 },
  ] },
];

/** Item looks: names in both languages + main color. Mechanics are fixed: boost 1.5 s, shot (flies straight along the
 *  road, spins the target 1.2 s), trap (dropped behind, spins 1 s; a held trap blocks a hit from behind), shield (5 s,
 *  blocks 1 hit), rush (comeback item for the last two: 3 s auto-drive, immune, pushes karts aside). */
export const ITEM_SKINS = {
  boost:  { en: "Agua Fresca", zh: "鲜果冰饮", color: 0x37d6ff, icon: "hud/boost.webp", model: "items/drink_cup.glb" },
  shot:   { en: "Taco Toss", zh: "飞饼塔可", color: 0xff8c2a, icon: "hud/shot.webp", model: "items/taco.glb" },
  trap:   { en: "Jelly Jelly", zh: "果冻水母", color: 0xff8ad8, icon: "hud/trap.webp", model: "items/jellyfish.glb" },
  shield: { en: "Bubble", zh: "泡泡盾", color: 0x9bf6ff, icon: "hud/shield.webp" },
  rush:   { en: "Santa Ana Wind", zh: "圣安娜焚风", color: 0xff7b39, icon: "hud/rush.webp" },
  // R5 items
  tri:    { en: "Triple Soda", zh: "三连冰饮", color: 0x37d6ff, icon: "hud/tri.webp", model: "items/soda_triple.glb" },
  duo:    { en: "Double Soda", zh: "双连冰饮", color: 0x37d6ff, icon: "hud/duo.webp", model: "items/soda_double.glb" },
  homing: { en: "Homing Gull", zh: "追踪海鸥", color: 0xff5a7a, icon: "hud/homing.webp", model: "items/seagull.glb" },
  bomb:   { en: "Beach Bomb", zh: "沙滩炸弹", color: 0x2b2b3a, icon: "hud/bomb.webp", model: "items/beachbomb.glb" },
  mega:   { en: "Mega Float", zh: "巨型泳圈", color: 0xff9f1c, icon: "hud/mega.webp", model: "items/mega_float.glb" },
  ink:    { en: "Squid Ink", zh: "乌贼墨汁", color: 0x3a2a5a, icon: "hud/ink.webp", model: "items/squid.glb" },
  ghost:  { en: "Fog Ghost", zh: "海雾幽灵", color: 0xc9b6ff, icon: "hud/ghost.webp" },
  zap:    { en: "Thunderwave", zh: "雷暴浪", color: 0xffe14d, icon: "hud/zap.webp", model: "items/thunder_wave.glb" },
};

/** Colors of the system-drawn track (road, kerbs, off-road, pads, boxes, barriers). Scenery lives in client/world.js.
 *  A track may override any of them with its own `colors: { ... }`. */
export const COLORS = {
  grass: 0x7ed957, grass2: 0x6fcf4b, sand: 0xffe08a, dirt: 0xb08355,
  road: 0x5a5e70, road2: 0x60647a, kerbA: 0xff4d4d, kerbB: 0xffffff, dash: 0xffffff,
  pad: 0x4de3ff, box: 0xffc93c, ramp: 0xff9f1c, gate: 0xffffff, barrier: 0xffffff, barrier2: 0x2ec4b6,
};

// LEVEL DESIGN FLAG. Validation refuses the game while this is false: design the tracks, roster and looks for THIS
// game from the player's wishes (the kit's tracks are only examples), then set it to true.
export const MAP_DESIGNED = true;

/** R5h artist FX textures (assets/fx): drift-charge sparks per tier — `core` = the bright core in the image (uv, y up,
 *  the spark's pivot at the wheel), `reach` = core → farthest spark (share of the image), `dir` = spray angle in the
 *  image (rad) — and the boost-pad face. */
export const FX = {
  drift: [
    { file: "fx/drift1.webp", core: [0.347, 0.404], reach: 0.77, dir: 0.243 },
    { file: "fx/drift2.webp", core: [0.242, 0.222], reach: 0.95, dir: 0.679 },
    { file: "fx/drift3.webp", core: [0.349, 0.385], reach: 0.814, dir: 0.549 },
  ],
  pad: "fx/pad.webp",
};

/** R5h audio switches: engine false = no constant engine hum (drift, boost, item sounds stay). */
export const AUDIO = { engine: false };
