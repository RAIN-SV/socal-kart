// Item Kart — the tunable feel parameters (client/tune.js panel, server/game.js `tune` command). DO NOT EDIT for theming.
import { PHYS } from "./tuning.js";

/** Chase camera (client only, but tuned by the host for the whole room like the physics). Distances in metres,
 *  follow = how fast the camera catches up (1/s), fov in degrees. */
export const CAM = {
  back: 4.3, backSpeed: 0.06, backBoost: 1.1, up: 1.65, upSpeed: 0.012, lookAhead: 4.5, driftSide: 0.9,
  follow: 9, yawFollow: 6, fov: 64, fovSpeed: 8, fovBoost: 12,
};

/** Look (client only, tuned by the host for the whole room like the camera): multipliers on the time-of-day look in
 *  client/polish.js + the fog distances in client/game.js; lift raises the darkest tones (0 = off). R3 "画面" group. */
// defaults = "马8海滨画面": tuned in the game until the frame matched the MK8 reference numbers (docs/look/mk8-reference.md)
export const LOOK_T = { exposure: 1.12, env: 1, bloom: 1, sat: 1.15, contrast: 1.08, lift: 0, vignette: 0.5, ao: 1, fogNear: 0.75, fogFar: 1.1 };   // R5 art guide: no white halos, not over-saturated, AO only as contact help

/** key → [min, max, step]; "driftTiers.0" addresses an array entry, "cam.back" the camera, "look.sat" the look. */
export const TUNE_KEYS = {
  maxSpeed: [18, 32, 0.5], accel: [5, 16, 0.5], steerRate: [1.5, 4, 0.05], steerHighSpeed: [0.3, 1, 0.05],
  "driftTiers.0": [0.3, 1.5, 0.05], "driftTiers.1": [0.8, 2.5, 0.05], "driftTiers.2": [1.2, 3.5, 0.05],
  "driftBoost.0": [0.2, 1.5, 0.05], "driftBoost.1": [0.5, 2.5, 0.05], "driftBoost.2": [0.8, 3.5, 0.05],
  driftChargeOff: [0, 1, 0.05], driftSlip: [0.1, 0.8, 0.02], driftSpeedMul: [0.8, 1, 0.01], boostMul: [1.1, 1.6, 0.01],
  spurtWindow: [0.2, 1, 0.05], spurtBoost: [0.1, 1, 0.05], spurtPerfectBoost: [0.2, 1.2, 0.05], spurt2Boost: [0.2, 1.2, 0.05],
  landPerfectDeg: [2, 20, 1], landPerfectBoost: [0.3, 1.5, 0.05],
  driftMinSpeed: [4, 18, 0.25], driftBoostMul: [1, 1.5, 0.01], jumpBoostMul: [1, 1.6, 0.01], landBoost: [0.2, 1, 0.02],
  "cam.back": [2.5, 8, 0.1], "cam.backSpeed": [0, 0.15, 0.005], "cam.backBoost": [0, 3, 0.1], "cam.up": [0.8, 4, 0.05],
  "cam.upSpeed": [0, 0.04, 0.002], "cam.lookAhead": [0, 10, 0.5], "cam.driftSide": [0, 2.5, 0.1], "cam.follow": [3, 20, 0.5],
  "cam.yawFollow": [2, 15, 0.5], "cam.fov": [50, 85, 1], "cam.fovSpeed": [0, 20, 1], "cam.fovBoost": [0, 25, 1],
  "look.exposure": [0.5, 1.8, 0.02], "look.env": [0, 2.5, 0.05], "look.bloom": [0, 4, 0.05], "look.sat": [0.5, 1.6, 0.01], "look.contrast": [0.6, 1.4, 0.01],
  "look.lift": [0, 0.25, 0.005], "look.vignette": [0, 2, 0.05], "look.ao": [0, 2, 0.05], "look.fogNear": [0.2, 3, 0.05], "look.fogFar": [0.3, 3, 0.05],
};
const slot = (key) => { const [a, i] = key.split("."); return a === "cam" ? [CAM, i] : a === "look" ? [LOOK_T, i] : i == null ? [PHYS, a] : [PHYS[a], +i]; };
export const getTune = (key) => { const [o, k] = slot(key); return o[k]; };
export function setTune(key, value) {
  const r = TUNE_KEYS[key]; if (!r || typeof value !== "number" || !isFinite(value)) return false;
  const [o, k] = slot(key); o[k] = Math.max(r[0], Math.min(r[1], value));
  return true;
}
/** The values as shipped (shared/tuning.js + CAM above, before any live tuning): what "reset" goes back to. */
export const TUNE_DEFAULTS = Object.fromEntries(Object.keys(TUNE_KEYS).map((k) => [k, getTune(k)]));
/** Only the keys that differ from the defaults (what a saved tune file holds). */
export const tuneOverrides = () => Object.fromEntries(Object.keys(TUNE_KEYS).map((k) => [k, getTune(k)]).filter(([k, v]) => Math.abs(v - TUNE_DEFAULTS[k]) > 1e-9));
/** One-click presets for the tuner (feel keys only; the camera stays as it is).
 *  mk8: Mario Kart 8 Deluxe default-stat values (Super Mario Wiki, datamined "in-game statistics" + "Mini-Turbo"):
 *       MT thresholds 250 / 660 / 1100 units charged at 5/frame toward the turn and 2/frame away (→ 0.83 / 2.2 / 3.67 s,
 *       off-charge 0.4), MT lengths 30 / 90 / 150 frames (0.5 / 1.5 / 2.5 s) at 1.1× speed, jump boost 25 frames at
 *       1.35×, drifting from 55 % of top speed. Our ~1 km tracks have shorter corners than MK8's, so orange is rare.
 *  mk8short: the same with the charge times scaled ×0.72 to our corner lengths (orange reachable in a normal corner).
 *  v13: the hand-tuned values before the MK8 import (GDD v1.3).
 *  mk8ours (default since R3-C3): MK8 timings with our 1.32 boost multiplier, so a drift boost feels like a pad. */
export const PRESETS = {
  mk8ours: { label: "马8时长·本作倍率（默认）", values: { "driftTiers.0": 0.83, "driftTiers.1": 2.2, "driftTiers.2": 3.67, "driftBoost.0": 0.5, "driftBoost.1": 1.5, "driftBoost.2": 2.5, driftChargeOff: 0.4, driftBoostMul: 1.32, jumpBoostMul: 1.35, landBoost: 0.42, driftMinSpeed: 13.75 } },
  mk8: { label: "马8原值", values: { "driftTiers.0": 0.83, "driftTiers.1": 2.2, "driftTiers.2": 3.67, "driftBoost.0": 0.5, "driftBoost.1": 1.5, "driftBoost.2": 2.5, driftChargeOff: 0.4, driftBoostMul: 1.1, jumpBoostMul: 1.35, landBoost: 0.42, driftMinSpeed: 13.75 } },
  mk8short: { label: "马8·短弯适配", values: { "driftTiers.0": 0.6, "driftTiers.1": 1.58, "driftTiers.2": 2.64, "driftBoost.0": 0.5, "driftBoost.1": 1.5, "driftBoost.2": 2.5, driftChargeOff: 0.4, driftBoostMul: 1.1, jumpBoostMul: 1.35, landBoost: 0.42, driftMinSpeed: 13.75 } },
  // look presets (R3): matched to the brightness / saturation statistics of Nintendo's official Mario Kart 8 Deluxe
  // course screenshots of the beach-type courses (Toad Harbor, Dolphin Shoals, Sunshine Airport, Water Park) — see
  // docs/look/mk8-reference.md; the panel's "测画面" button compares the current frame with those numbers
  mk8look: { label: "马8海滨画面（默认）", values: { "look.exposure": 1.16, "look.env": 1, "look.bloom": 1.3, "look.sat": 1.25, "look.contrast": 1.1, "look.lift": 0, "look.vignette": 0.6, "look.ao": 1.3, "look.fogNear": 0.75, "look.fogFar": 1.1 } },
  lookbase: { label: "原画面（R3 之前）", values: { "look.exposure": 1, "look.env": 1, "look.bloom": 1, "look.sat": 1, "look.contrast": 1, "look.lift": 0, "look.vignette": 1, "look.ao": 1, "look.fogNear": 1, "look.fogFar": 1 } },
  v13: { label: "原调校 v1.3", values: { "driftTiers.0": 0.8, "driftTiers.1": 1.6, "driftTiers.2": 2.4, "driftBoost.0": 0.65, "driftBoost.1": 1.4, "driftBoost.2": 2.2, driftChargeOff: 0.4, driftBoostMul: 1.32, jumpBoostMul: 1.32, landBoost: 0.5, driftMinSpeed: 8 } },
};
/** Applies a saved set ({key: value}); unknown keys / out-of-range values are dropped or clamped. Returns the keys applied. */
export function applyTune(values) { const done = []; for (const [k, v] of Object.entries(values || {})) if (setTune(k, Number(v))) done.push(k); return done; }
