// 11/10 d: starting points for the render panel (client/renderpanel.js) — "style files". These are MY estimates of
// each game's look translated into our parameters (the real engines' numbers are not public): read them as
// directions, then tune by eye. Keys = the panel's keys; mat.<group> = { rough, metal, env, bright, sat, emit }.
// 11/10 e: the game's DEFAULT look per time of day (the artist's render-style.json, 11/10) — the render panel starts from
// these; whatever someone moves in the panel is layered on top (per browser). Night / sunset have no defaults: their
// own lighting (client/game.js TOD) is the look.
export const STYLE_DEFAULT = {
  day: {
    mat: { kart: { rough: 0.9 }, water: { rough: 0.61, sat: 0.76, bright: 1.11, env: 1, metal: 0 }, landmark: { rough: 0.6, emit: 0 } },
    shadowMap: "1024", shadowR: 0.6, fogFar: 1.5, fogColor: "#cee9ed", bloom: 0.5, threshold: 2, sunColor: "#ffebd1", sunMul: 1.36, sunElev: 29,
    hemiGround: "#ffffff", hemiSky: "#fff4e5", exposure: 1.12, tone: "Neutral", lift: 0, warm: 0, hemiMul: 0.86, shadowI: 1, env: 0.55,
  },
};
export const RENDER_PRESETS = {
  mk8: { label: "马车8 参考", values: {
    sunMul: 1.1, sunColor: "#fff3df", sunElev: 55, hemiMul: 1, exposure: 1.05, tone: "ACES", sat: 1.15, contrast: 1.08, lift: 0, warm: 0.03,
    shadowOn: true, shadowI: 0.75, shadowR: 2, bloom: 1.2, threshold: 0.95, vignette: 0.4, ao: 0.8, env: 1.1,
    mat: { kart: { rough: 0.25, metal: 0.1, env: 1.4 }, driver: { rough: 0.55, env: 0.7 }, plastic: { rough: 0.35, env: 1 }, soft: { rough: 0.85, env: 0.4 }, metal: { rough: 0.25, metal: 0.8, env: 1.3 },
      road: { rough: 0.9, env: 0.3 }, ground: { rough: 0.95, env: 0.3 }, water: { rough: 0.1, sat: 1.15 }, landmark: { rough: 0.45, env: 0.8 } } } },
  splatoon: { label: "喷射战士 参考", values: {
    sunMul: 1.15, sunColor: "#ffffff", sunElev: 60, hemiMul: 0.9, exposure: 1, tone: "Neutral", sat: 1.3, contrast: 1.15, lift: 0.02, warm: -0.02,
    shadowOn: true, shadowI: 0.85, shadowR: 0.5, bloom: 0.6, threshold: 1.1, vignette: 0.2, ao: 1, env: 1.2,
    mat: { kart: { rough: 0.3, env: 1.2 }, driver: { rough: 0.5, env: 0.8 }, plastic: { rough: 0.4, env: 1 }, soft: { rough: 0.85, env: 0.4 }, metal: { rough: 0.2, metal: 0.9, env: 1.3 },
      road: { rough: 0.8, env: 0.4 }, ground: { rough: 0.9, env: 0.35 }, water: { rough: 0.05, sat: 1.3 }, landmark: { rough: 0.5, env: 0.8 } } } },
  fallguys: { label: "糖豆人 参考", values: {
    sunMul: 0.9, sunColor: "#fff8ee", sunElev: 50, hemiMul: 1.3, exposure: 1.1, tone: "Neutral", sat: 1.05, contrast: 0.95, lift: 0.06, warm: 0.02,
    shadowOn: true, shadowI: 0.5, shadowR: 6, bloom: 0.8, threshold: 1, vignette: 0.15, ao: 0.6, env: 0.9,
    mat: { kart: { rough: 0.45, env: 0.8 }, driver: { rough: 0.6, env: 0.6 }, plastic: { rough: 0.5, env: 0.7 }, soft: { rough: 0.8, env: 0.45 }, metal: { rough: 0.35, metal: 0.5, env: 0.9 },
      road: { rough: 0.9, env: 0.3 }, ground: { rough: 0.95, env: 0.3, bright: 1.05 }, water: { rough: 0.2 }, landmark: { rough: 0.55, env: 0.7 } } } },
};
