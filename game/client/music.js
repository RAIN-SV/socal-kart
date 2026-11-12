// Item Kart — procedural race music (GDD v1.2 §12). No audio files: drums, bass and an arpeggio are synthesised with
// WebAudio and scheduled a little ahead. Calm in the lobby / results, full band while racing, faster on the final
// lap, a minor key at night; each track of the cup gets its own key. DO NOT EDIT for theming.
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
const MAJOR = [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]];     // I  V  vi IV
const MINOR = [[9, 12, 16], [5, 9, 12], [0, 4, 7], [7, 11, 14]];     // vi IV I  V  (relative minor feel)

export function createMusic(ctx) {
  if (!ctx) return null;
  const out = ctx.createGain(); out.gain.value = 0; out.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; comp.connect(out);
  const noiseBuf = (() => { const b = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();
  let mode = "off", bpm = 128, root = 48, minor = false, enabled = true, volume = 0.16, duckUntil = 0;
  let step = 0, nextT = 0, timer = null;

  function env(g, t, a, peak, d) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function kick(t) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = "sine";
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    env(g, t, 0.003, 0.9, 0.22); o.connect(g).connect(comp); o.start(t); o.stop(t + 0.3);
  }
  function noise(t, f, q, peak, dur, type = "bandpass") {
    const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf;
    fl.type = type; fl.frequency.value = f; fl.Q.value = q; env(g, t, 0.002, peak, dur);
    s.connect(fl).connect(g).connect(comp); s.start(t); s.stop(t + dur + 0.05);
  }
  function tone(t, freq, type, peak, dur, cutoff) {
    const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter(); o.type = type; o.frequency.value = freq;
    fl.type = "lowpass"; fl.frequency.value = cutoff; fl.Q.value = 4; env(g, t, 0.006, peak, dur);
    o.connect(fl).connect(g).connect(comp); o.start(t); o.stop(t + dur + 0.05);
  }
  /** One 16th step: drums + bass + arp by mode. */
  function play(t, i) {
    const s = i % 16, bar = Math.floor(i / 16) % 4, chord = (minor ? MINOR : MAJOR)[bar], dur16 = 60 / bpm / 4;
    const full = mode === "race" || mode === "final";
    if (full) {
      if (s % 4 === 0) kick(t);
      if (s === 4 || s === 12) noise(t, 1800, 0.8, 0.45, 0.14);
      if (s % 2 === 0) noise(t, 9000, 1.2, s % 4 === 2 ? 0.16 : 0.08, 0.035, "highpass");
      if (mode === "final" && s % 2 === 1) noise(t, 9000, 1.2, 0.06, 0.03, "highpass");
      if (s % 2 === 0) tone(t, NOTE(root + chord[0] - 12 + (s % 8 === 6 ? 12 : 0)), "sawtooth", 0.22, dur16 * 1.6, 600);
    } else if (s % 8 === 0) tone(t, NOTE(root + chord[0] - 12), "triangle", 0.2, dur16 * 7, 900);
    // arpeggio: chord tones going up, a little melody on the last bar
    const arpOn = full ? true : s % 2 === 0;
    if (arpOn) {
      const seq = [0, 1, 2, 1, 0, 2, 1, 2], n = chord[seq[s % 8]] + (bar === 3 && s >= 12 ? 12 : 0) + (s >= 8 && full ? 12 : 0);
      tone(t, NOTE(root + 12 + n), full ? "square" : "triangle", full ? 0.07 : 0.06, dur16 * (full ? 0.9 : 1.8), full ? 2400 : 1600);
    }
    if (mode === "final" && s % 4 === 0) tone(t, NOTE(root + 24 + chord[(s / 4) % 3]), "sawtooth", 0.05, dur16 * 3, 3000);
  }
  function tick() {
    const ahead = ctx.currentTime + 0.12;
    while (nextT < ahead) { if (mode !== "off") play(nextT, step); step++; nextT += 60 / bpm / 4; }
    const target = !enabled || mode === "off" ? 0 : (mode === "calm" ? volume * 0.6 : volume) * (ctx.currentTime < duckUntil ? 0.35 : 1);
    out.gain.setTargetAtTime(target, ctx.currentTime, 0.25);
  }
  function start() { if (timer) return; nextT = ctx.currentTime + 0.05; timer = setInterval(tick, 30); }
  start();
  return {
    /** mode: "off" | "calm" (lobby, results) | "race" | "final" (last lap); key: track index; night: minor key. */
    set({ mode: m, key = 0, night = false } = {}) {
      if (m && m !== mode) { if (mode === "off" || m === "race") step = 0; mode = m; }
      bpm = mode === "final" ? 142 : mode === "calm" ? 104 : 128;
      root = 48 + [0, 2, -3, 5][key % 4]; minor = !!night;
    },
    set enabled(v) { enabled = !!v; }, get enabled() { return enabled; },
    set volume(v) { volume = Math.max(0, Math.min(0.5, v)); },
    duck(ms = 1200) { duckUntil = ctx.currentTime + ms / 1000; },
    stop() { clearInterval(timer); timer = null; out.gain.value = 0; },
  };
}
