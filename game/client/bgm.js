// 11/10 SoCal Kart soundtrack from files (游戏音效素材库/13_卡丁车竞速, CC0): surf ukulele in the lobby, MintoDog's
// "Sky Blue Street" in the race and its faster climax version on the final lap, a start-grid jingle on the countdown,
// a finish jingle + loop by result (best / good / bad). Same interface as music.js (set / enabled / volume / duck / stop).
const FILES = {   // 11/10 b: the Q-style pack (14_卡丁车_Q版风格补充, CC0) — beach funk in the race, bright pop on the final lap
  calm: { loop: "lobby2.mp3", vol: 0.5 },
  intro: { jingle: "j_level_start.ogg", vol: 0.8 },
  race: { loop: "race2.mp3", vol: 0.55 },
  final: { jingle: "j_time_running_out.ogg", loop: "race_final2.mp3", vol: 0.58 },
  // 11/10 h: results music from FreePD (CC0, assets/audio/bgm_v4/LICENSE.md): "Celebration" for the winner,
  // "Funshine" for a top-3, "Happy Whistling Ukulele" after a bad race (light, not mocking)
  best: { jingle: "j_victory.ogg", loop: "../bgm_v4/res_celebration.mp3", vol: 0.5 },
  good: { jingle: "j_happy_ending.ogg", loop: "../bgm_v4/res_funshine.mp3", vol: 0.5 },
  bad: { jingle: "j_failure.ogg", loop: "../bgm_v4/res_happy_whistling_ukulele.mp3", vol: 0.48 },
};
export function createBgm(ctx, base = "../assets/audio/bgm") {
  if (!ctx) return null;
  const out = ctx.createGain(); out.gain.value = 0; out.connect(ctx.destination);
  const els = new Map();
  const el = (file, loop) => {
    let a = els.get(file);
    if (!a) {
      a = new Audio(`${base}/${file}`); a.loop = loop; a.preload = "auto"; a.crossOrigin = "anonymous";
      const g = ctx.createGain(); g.gain.value = 0; try { ctx.createMediaElementSource(a).connect(g).connect(out); } catch { /* already wired */ }
      a._g = g; els.set(file, a);
    }
    return a;
  };
  let mode = "off", enabled = true, volume = 0.16, duckUntil = 0, cur = null, timer = null;
  const fade = (a, v, t = 0.6) => { if (a) a._g.gain.setTargetAtTime(v, ctx.currentTime, t / 3); };
  const play = (a) => { const p = a.play(); if (p && p.catch) p.catch(() => { a._retry = true; }); };
  function enter(m) {
    for (const a of els.values()) { fade(a, 0); a._stopAt = ctx.currentTime + 0.8; }
    cur = null; const F = FILES[m]; if (!F) return;
    const loop = F.loop ? el(F.loop, true) : null, jingle = F.jingle ? el(F.jingle, false) : null;
    cur = { F, loop, jingle };
    if (jingle) {
      jingle._stopAt = 0; jingle.currentTime = 0; fade(jingle, F.vol, 0.05); play(jingle);
      if (loop) jingle.onended = () => { if (cur && cur.loop === loop) { loop._stopAt = 0; loop.currentTime = 0; fade(loop, F.vol, 0.3); play(loop); } };
    } else if (loop) { loop._stopAt = 0; if (loop.paused) loop.currentTime = 0; fade(loop, F.vol, 0.6); play(loop); }
  }
  function tick() {
    for (const a of els.values()) {
      if (a._stopAt && ctx.currentTime > a._stopAt && !a.paused) { a.pause(); a._stopAt = 0; }
      if (a._retry && ctx.state === "running" && cur && (a === cur.loop || a === cur.jingle)) { a._retry = false; play(a); }
    }
    const target = !enabled || mode === "off" ? 0 : volume * 4 * (ctx.currentTime < duckUntil ? 0.35 : 1);
    out.gain.setTargetAtTime(target, ctx.currentTime, 0.25);
  }
  timer = setInterval(tick, 100);
  return {
    /** mode: "off" | "calm" | "intro" | "race" | "final" | "best" | "good" | "bad" (key / night kept for music.js compatibility). */
    set({ mode: m } = {}) { if (m && m !== mode) { mode = m; enter(m); } },
    set enabled(v) { enabled = !!v; }, get enabled() { return enabled; },
    set volume(v) { volume = Math.max(0, Math.min(0.5, v)); },
    duck(ms = 1200) { duckUntil = ctx.currentTime + ms / 1000; },
    get debug() { return { mode, ctx: ctx.state, out: +out.gain.value.toFixed(2), els: [...els.entries()].map(([f, a]) => [f, a.paused, +a.currentTime.toFixed(1), +a._g.gain.value.toFixed(2)]) }; },
    stop() { clearInterval(timer); timer = null; out.gain.value = 0; for (const a of els.values()) a.pause(); },
  };
}
