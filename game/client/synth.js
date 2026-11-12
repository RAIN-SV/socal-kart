// Item Kart — tiny procedural sound layer (optimization plan B, "ZzFX-style": every play is a slightly different
// variant, no files). Layered on top of the sample sounds for the moments that should feel rewarding.
// DO NOT EDIT for theming.
export function createSynth(audio) {
  const ctx = audio?.ctx; if (!ctx) return null;
  const out = ctx.createGain(); out.gain.value = 0.32; out.connect(ctx.destination);
  const vary = (v, p = 0.06) => v * (1 + (Math.random() * 2 - 1) * p);
  const live = () => ctx.state === "running" && !audio.muted;
  let noiseBuf = null;
  const noise = () => { if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const s = ctx.createBufferSource(); s.buffer = noiseBuf; return s; };
  /** One enveloped oscillator note: freq → freq2 over len seconds. */
  function tone(type, f1, f2, len, vol, at = 0) {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.02);
  }
  return {
    /** "PERFECT": a rising three-note sparkle, higher with the combo. */
    zing(combo = 1) { if (!live()) return; const b = vary(660) * Math.pow(1.06, Math.min(8, combo - 1)); [1, 1.26, 1.5].forEach((m, i) => tone("triangle", b * m, b * m * 1.02, vary(0.12, 0.1), 0.5, i * 0.055)); },
    /** Drift tier-up: a short square blip, pitched by tier (1 blue … 3 purple). */
    shift(tierN = 1) { if (!live()) return; const f = vary(320 * Math.pow(1.335, tierN - 1), 0.03); tone("square", f, f * 1.5, vary(0.09), 0.28); },
    /** Boost start: a filtered noise sweep (whoosh). */
    whoosh(strength = 1) {
      if (!live()) return;
      const t = ctx.currentTime, s = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain(), len = vary(0.45, 0.12) * (0.8 + 0.4 * strength);
      f.type = "bandpass"; f.Q.value = 1.2; f.frequency.setValueAtTime(vary(400), t); f.frequency.exponentialRampToValueAtTime(vary(2600), t + len);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.55 * strength, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + len + 0.05);
    },
    /** Getting hit: a low drop + a crunch. */
    thump() { if (!live()) return; tone("sine", vary(140), 45, vary(0.28), 0.7); const t = ctx.currentTime, s = noise(), g = ctx.createGain(); g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12); s.connect(g); g.connect(out); s.start(t); s.stop(t + 0.14); },
  };
}
