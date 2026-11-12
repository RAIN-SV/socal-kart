// Style-aware sound effects on top of WebAudio. Sounds come from the shared library (../audio/library.json),
// keyed by semantic event name ("explosion", "pickup", "win", ...). Resolution order: the current style, then
// "lowpoly", then any style that has the event. Nothing plays before the first user gesture (browser policy).
//
//   const audio = await createAudio({ style, camera });   // camera optional: enables distance/pan for positional sounds
//   audio.play("explosion", { pos: [x, y, z], volume: 0.8, rate: 0.9 + Math.random() * 0.2 });
//   const engine = audio.loop("engine_loop", { volume: 0.3 }); engine.setRate(1.4); engine.stop();
//   audio.muted = true;  // M key toggles by default; persisted in localStorage
// Game feel helpers (see ENGINE.md "Game feel"):
//   audio.play("hit", { vary: 0.1 })            // random pitch ±10 % (every one-shot gets ±6 % unless vary: 0)
//   audio.layer(["explosion", "break_stone"], { pos, offsetMs: 40 })   // stacked sounds = thicker impact
//   audio.duck(900, 0.3)                        // dip the master to 30 % for a big moment, then back
//   audio.playOnce("alarm", "lowhp", 3000)      // at most once per key per ms
import * as THREE from "three";

export async function createAudio({ style = "lowpoly", camera = null, base = "../audio", masterVolume = 0.8, muteKey = "KeyM" } = {}) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createGain(); master.connect(ctx.destination);
  let library = { styles: {} };
  try { library = await (await fetch(`${base}/library.json`, { cache: "force-cache" })).json(); } catch (e) { console.warn("audio library missing", e); }
  const styleTable = library.styles[style] || {};
  const fallback = library.styles.lowpoly || {};
  const resolve = (event) => styleTable[event] || fallback[event] || Object.values(library.styles).map((s) => s[event]).find(Boolean) || null;
  const buffers = new Map(); // file -> AudioBuffer | Promise
  const load = (file) => {
    if (buffers.has(file)) return buffers.get(file);
    const p = fetch(`${base}/${file}`).then((r) => r.arrayBuffer()).then((ab) => ctx.decodeAudioData(ab)).then((buf) => { buffers.set(file, buf); return buf; }).catch(() => null);
    buffers.set(file, p);
    return p;
  };
  // Preload everything for this style in the background (a few MB).
  for (const files of Object.values(styleTable)) for (const f of files) load(f);

  let muted = false;
  try { muted = localStorage.getItem("pg.mute") === "1"; } catch { /* storage may be unavailable */ }
  const applyVolume = () => { master.gain.value = muted ? 0 : masterVolume; };
  applyVolume();
  const unlock = () => { if (ctx.state !== "running") ctx.resume(); };
  for (const ev of ["pointerdown", "keydown", "touchstart"]) window.addEventListener(ev, unlock, { passive: true });
  window.addEventListener("keydown", (e) => { if (e.code === muteKey && !/INPUT|TEXTAREA/.test(e.target?.tagName || "")) api.muted = !api.muted; });

  const lastPlayed = new Map(); // event -> time, to throttle spam
  const tmp = new THREE.Vector3(), camPos = new THREE.Vector3(), camDir = new THREE.Vector3(), camRight = new THREE.Vector3();
  function spatial(pos, maxDist) {
    if (!pos || !camera) return { gain: 1, pan: 0 };
    camera.getWorldPosition(camPos); camera.getWorldDirection(camDir);
    tmp.set(pos[0] ?? pos.x ?? 0, pos[1] ?? pos.y ?? 0, pos[2] ?? pos.z ?? 0).sub(camPos);
    const d = tmp.length();
    const gain = Math.max(0, 1 - d / maxDist) ** 1.5;
    camRight.crossVectors(camDir, camera.up).normalize();
    const pan = d > 0.001 ? Math.max(-1, Math.min(1, tmp.dot(camRight) / d)) * Math.min(1, d / 4) : 0;
    return { gain, pan };
  }
  function start(event, { volume = 1, rate = 1, pos = null, maxDist = 40, loop = false, throttleMs = 0, vary, delayMs = 0 } = {}) {
    const files = resolve(event);
    if (!files) return null;
    const now = performance.now();
    if (throttleMs && now - (lastPlayed.get(event) || 0) < throttleMs) return null;
    lastPlayed.set(event, now);
    let { gain, pan } = spatial(pos, maxDist);
    if (gain <= 0.01 && !loop) return null;
    let vol = volume;
    const v = vary ?? (loop ? 0 : 0.06);
    if (v > 0) rate *= 1 + (Math.random() * 2 - 1) * v;
    const file = files[Math.floor(Math.random() * files.length)];
    const src = ctx.createBufferSource();
    const g = ctx.createGain(); g.gain.value = vol * gain;
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) { panner.pan.value = pan; src.connect(g).connect(panner).connect(master); } else src.connect(g).connect(master);
    src.playbackRate.value = rate; src.loop = loop;
    const handle = {
      stop() { try { src.stop(); } catch { /* already stopped */ } },
      setVolume(v) { vol = v; g.gain.value = vol * gain; }, setRate(r) { src.playbackRate.value = r; },
      setPosition(p) { const s = spatial(p, maxDist); gain = s.gain; g.gain.value = vol * gain; if (panner) panner.pan.value = s.pan; },
      ended: false,
    };
    src.onended = () => { handle.ended = true; };
    const buf = buffers.get(file);
    const go = (b) => { if (!b || handle.ended) return; src.buffer = b; try { src.start(delayMs > 0 ? ctx.currentTime + delayMs / 1000 : 0); } catch { /* ignore */ } };
    if (buf instanceof AudioBuffer) go(buf); else if (buf) buf.then(go);
    return handle;
  }
  // ---- game-feel helpers
  /** Several events at once with a small offset between them ("impact + debris"). Entries: "name" | { event, volume, rate, delayMs }. */
  function layer(events, { offsetMs = 40, ...opts } = {}) {
    const handles = [];
    (events || []).forEach((ev, i) => {
      const e = typeof ev === "string" ? { event: ev } : ev;
      const h = start(e.event, { ...opts, ...e, delayMs: (opts.delayMs || 0) + (e.delayMs ?? i * offsetMs) });
      if (h) handles.push(h);
    });
    return { handles, stop() { for (const h of handles) h.stop(); } };
  }
  let duckTimer = 0;
  /** Dips the master volume to `to` (fraction) for `ms`, then ramps back — makes a banner / win sting stand out. */
  function duck(ms = 800, to = 0.3) {
    if (muted) return;
    const g = master.gain, t0 = ctx.currentTime, full = masterVolume;
    g.cancelScheduledValues(t0); g.setValueAtTime(g.value, t0);
    g.linearRampToValueAtTime(full * to, t0 + 0.06);
    g.setValueAtTime(full * to, t0 + ms / 1000);
    g.linearRampToValueAtTime(full, t0 + ms / 1000 + 0.35);
    clearTimeout(duckTimer);
    duckTimer = setTimeout(() => { if (!muted) { g.cancelScheduledValues(ctx.currentTime); g.value = full; } }, ms + 400);
  }
  const onceAt = new Map(); // key -> time
  /** play() at most once per `key` every `ms` (e.g. one "alarm" per low-health episode, one hit sound per victim per 100 ms). */
  function playOnce(event, key, ms = 500, opts) {
    const now = performance.now();
    if (now - (onceAt.get(key) || 0) < ms) return null;
    onceAt.set(key, now);
    return start(event, opts);
  }
  const api = {
    ctx, library, style,
    /** One-shot sound. Returns a handle or null (unknown event / inaudible / throttled). */
    play: (event, opts) => start(event, opts),
    /** Looping sound (engine, fuse). Always stop() it. */
    loop: (event, opts) => start(event, { ...opts, loop: true }),
    has: (event) => !!resolve(event),
    events: () => Object.keys(styleTable),
    layer, duck, playOnce,
    get muted() { return muted; },
    set muted(v) { muted = !!v; try { master.gain.cancelScheduledValues(ctx.currentTime); } catch { /* ignore */ } applyVolume(); try { localStorage.setItem("pg.mute", muted ? "1" : "0"); } catch { /* ignore */ } },
  };
  return api;
}
