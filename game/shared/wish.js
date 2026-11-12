// Item Kart — wish tracks (心愿赛道, GDD v1.3 "Wish Cup"). DO NOT EDIT.
// A player writes one sentence in the garage ("drift on the moon past a giant cheese"); the playground-server turns it
// into a track SPEC (LLM → shared/wishplan.js, which normalises the sections and rule-checks them like check.js does).
// This file turns a spec into a TRACKS entry — the same way on the server and on every client — so a wish track needs
// no generated code: it travels as data (the garage card, games/<id>/garage/<kid>/card.json).
//
// spec = { v: 1, kid, by, text,                      // garage card id, author nickname, the wish as written
//          name {en, zh}, pitch {en, zh}, time "day"|"sunset"|"night", weather (WEATHERS), base 0..2 (whose scenery
//          client/world.js dresses it with), colors { grass, grass2, sand, dirt, road, road2, kerbA, kerbB } (numbers),
//          offroad "grass"|"sand"|"dirt", width 12-16, scenery "base"|"own", sky (number), props [{ name, where, size, file }],
//          segments: buildTrack segments (shared/build.js) — opts.name {en, zh} names a signature section,
//          features: { jump: [seg, m], pads: [[seg, m, lateral]], rows: [[seg, m]], shortcut: [seg1, m1, seg2, m2, bulge],
//                      kind: "sand"|"dirt" } }
import { buildTrack } from "./build.js";

export const WEATHERS = ["clear", "rain", "snow", "fog", "petals", "fireflies", "leaves"];
export const WISH_TIMES = ["day", "sunset", "night"];

/** spec → TRACKS entry (+ `wish` for attribution and weather, `sections` for the HUD callouts, `errors`). */
export function wishDef(spec) {
  const T = buildTrack({ width: spec.width || 14, segments: spec.segments || [], label: `wish ${spec.kid || ""}`, quiet: true });
  const f = spec.features || {};
  const at = (p) => T.at(p[0] | 0, +p[1] || 0);
  const def = {
    name: spec.name || { en: "Wish Track", zh: "心愿赛道" },
    pitch: spec.pitch || spec.name || { en: "", zh: "" },
    time: WISH_TIMES.includes(spec.time) ? spec.time : "day",
    base: Math.max(0, Math.min(2, spec.base | 0)),
    points: T.points,
    start: T.start,
    offroad: { kind: ["grass", "sand", "dirt"].includes(spec.offroad) ? spec.offroad : "grass", zones: [] },
    pads: (f.pads || []).map((p) => [at(p), +p[2] || 0]),
    itemRows: (f.rows || []).map(at),
    // scenery "own": dressed only with the wish's own props (garage card track.spec.props, Meshy) — "base": client/world.js
    // dresses it like TRACKS[base]; sky: daytime sky tint
    wish: { kid: spec.kid || null, by: spec.by || "", text: spec.text || "", weather: WEATHERS.includes(spec.weather) ? spec.weather : "clear", scenery: spec.scenery === "own" ? "own" : "base", sky: typeof spec.sky === "number" ? spec.sky : null },
    sections: (spec.segments || []).map((s, i) => {
      const o = (s && typeof s[s.length - 1] === "object" && s[s.length - 1]) || {};
      return o.name ? { at: T.at(i, 0), name: o.name } : null;
    }).filter(Boolean),
    length: T.length,
    lengths: T.lengths,
    errors: T.errors,
  };
  if (spec.colors && typeof spec.colors === "object") def.colors = spec.colors;
  if (f.jump) def.jump = { at: at(f.jump), length: 10, height: 1.6 };
  if (f.shortcut) {
    const [s1, m1, s2, m2, bulge] = f.shortcut;
    def.shortcut = { ...T.shortcut(s1 | 0, +m1 || 0, s2 | 0, +m2 || 0, { bulge: +bulge || 0 }), kind: f.kind === "dirt" ? "dirt" : "sand" };
  }
  return def;
}
