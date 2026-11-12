// Entry: wires engine pieces together and hands the world state to game.js every frame.
import { createApp, pageParams } from "../engine/client/app.js";
import { connect } from "../engine/client/net.js";
import { createInput } from "../engine/client/input.js";
import { SnapshotBuffer } from "../engine/client/interp.js";
import { createHud } from "../engine/client/hud.js";
import { createAudio } from "../engine/client/audio.js";
import { createFx } from "../engine/client/fx.js";
import { createUi } from "../engine/client/ui.js";
import { createGameView, t } from "./game.js";
import { TICK_RATE } from "../shared/tuning.js";
import { isTouchDevice, loadSettings, track } from "./telemetry.js";
import { systemUi } from "./artui.js";
import * as THREE from "three";
import { createTouch } from "./touch.js";

export const STYLE = "lowpoly"; // the server rewrites this line to the chosen style
const params = pageParams();
let app;
try { app = createApp({ style: STYLE, container: document.getElementById("app"), far: 800, blackGuard: true }); }
catch (e) {   // no WebGL at all: say so instead of a black page
  const zh = /^zh/.test(navigator.language || "");
  document.body.innerHTML = `<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;background:linear-gradient(#5fb8ee,#bfe6fb);font:600 18px system-ui;color:#18324a">${zh ? "这台设备的浏览器没能开启 3D 画面（WebGL）。<br>请换 Chrome / Edge / Safari 最新版，或在浏览器设置里打开「硬件加速」。" : "This browser could not start 3D (WebGL).<br>Try the latest Chrome / Edge / Safari, or turn on hardware acceleration."}</div>`;
  throw e;
}
const hud = createHud();
const input = createInput({ mouseLook: false });
const buffer = new SnapshotBuffer({ tickRate: TICK_RATE, delayTicks: 2 });
const net = connect({ wsUrl: params.wsUrl, name: params.name });
const fx = createFx({ scene: app.scene, camera: app.camera, style: STYLE, particles: "soft" });   // 11/05: round soft particles — the lowpoly cubes read as grey / purple squares (splash, smoke, sparks)
const ui = createUi({ style: STYLE, net });
// Phones / tablets: on-screen controls that produce the same input commands as the keyboard (client/touch.js).
const settings = loadSettings();
const touch = isTouchDevice() && !params.smoke ? createTouch({ t, settings, track }) : null;
const view = createGameView({ app, hud, net, style: STYLE, input, params, fx, ui, settings, touch });
// Sound is optional: rendering never waits for it, and a failed createAudio() just leaves the game silent.
createAudio({ style: STYLE, camera: app.camera, base: "../assets/audio/v3" }).then((audio) => view.setAudio(audio)).catch((e) => console.warn("audio unavailable", e));

// In the headless smoke test nobody presses keys: keep the throttle down so the kart drives.
const sample = () => {
  const s = input.sample();
  if (params.smoke) { s.keys.forward = true; s.axes.y = 1; s.axes.x = view.autoSteer(); return s; }
  if (touch) touch.apply(s, view.assist(touch.steerRaw), view.countdown);
  else { const a = view.assist(s.axes.x); if (a) s.axes.x = Math.max(-1, Math.min(1, s.axes.x + a)); }
  return view.extraInput(s);
};
net.on("welcome", (msg) => { view.onWelcome(msg); net.startInputLoop(sample, msg.config?.tickRate || TICK_RATE); });
net.on("snapshot", (snap) => buffer.push(snap));
net.on("event", (ev) => view.onEvent(ev));
net.on("error", (m) => hud.set("center", `<div style="color:#f66">${m}</div>`));
// connection guard: never a silent black page — say what is going on and rejoin by reloading (the room keeps the seat
// for a while); at most 3 automatic tries per tab, then a button
const RKEY = "pg-reconnects:" + (new URLSearchParams(location.search).get("ws") || "").replace(/token=[^&]*/, "");   // per room: a dead room in this tab must not count against the next one
const sys = systemUi(/^zh/.test(navigator.language || "") ? "zh" : "en");   // batch-5 connection states (artist panel + icons)
// loading: the real asset queue (three.js DefaultLoadingManager: every GLB / texture), never a made-up percentage;
// hidden once the queue first drains after joining (or after 20 s at most — props keep streaming in behind it)
let loadOn = !params.smoke, welcomed = false;
const LM = THREE.DefaultLoadingManager, endLoad = (force) => { if (!loadOn) return; if (!force && !globalThis.__kartWarm && (endLoad.n = (endLoad.n || 0) + 1) < 120) { setTimeout(() => endLoad(), 100); return; } loadOn = false; sys.hide(); };   // 11/12 b: also wait (≤ 12 s) for the karts to be built + compiled (game.js prewarmKarts)
if (loadOn) { sys.loading(null); setTimeout(() => endLoad(true), 20000); }
LM.onProgress = (_u, done, total) => { if (loadOn) sys.loading(total > 0 ? done / total : null); };
LM.onLoad = () => { if (welcomed) endLoad(); };
const reconnect = (why) => { loadOn = false;
  let n = 0; try { n = +sessionStorage.getItem(RKEY) || 0; } catch { /* private mode */ }
  if (n < 3) { sys.reconnecting(`${t("disconnected")} · ${why}`); try { sessionStorage.setItem(RKEY, String(n + 1)); } catch { /* ignore */ } setTimeout(() => location.reload(), 2000 + n * 1500); }
  else sys.failed(() => { try { sessionStorage.removeItem(RKEY); } catch { /* ignore */ } location.reload(); });
};
net.on("close", () => { view.dispose?.(); reconnect("close"); });
setTimeout(() => { if (!net.connected && !net.playerId) reconnect("timeout"); }, 9000);
net.on("welcome", () => { welcomed = true; setTimeout(() => { if (!LM.itemsLoaded || LM.itemsLoaded >= LM.itemsTotal) endLoad(); }, 600); let was = 0; try { was = +sessionStorage.getItem(RKEY) || 0; } catch { /* ignore */ } if (was) { loadOn = false; sys.restored(); } try { sessionStorage.removeItem(RKEY); sessionStorage.removeItem("pg-standin-reloads"); } catch { /* ignore */ } });
app.onFrame((dt, now) => {
  buffer.self = !view.slowMo;   // finish slow motion: the own kart is slowed too (no newest-snapshot swap)
  const s = buffer.sample(view.renderTime(Date.now()));
  if (s) view.update(dt, now, s);
  fx.update(dt);
});
// R5t dev perf probe (art hand-off: frame time median / P95, draw calls, triangles at a fixed camera):
// window.__kartPerf(seconds) → numbers of the frames rendered meanwhile (all passes: shadow, scene, post)
{
  const R = app.renderer, ft = []; let last = performance.now(), calls = [], tris = [];
  R.info.autoReset = false;
  app.onFrame(() => { const t = performance.now(); ft.push(t - last); last = t; calls.push(R.info.render.calls); tris.push(R.info.render.triangles); R.info.reset(); if (ft.length > 1200) { ft.shift(); calls.shift(); tris.shift(); } });
  window.__kartPerf = (sec = 5) => new Promise((res) => { const n0 = ft.length; ft.length = 0; calls.length = 0; tris.length = 0; setTimeout(() => {
    const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b.length ? +b[Math.min(b.length - 1, Math.floor(p * b.length))].toFixed(2) : null; };
    res({ frames: ft.length, medianMs: q(ft, 0.5), p95Ms: q(ft, 0.95), drawCalls: q(calls, 0.5), triangles: q(tris, 0.5), canvas: [R.domElement.width, R.domElement.height], dpr: R.getPixelRatio() });
  }, sec * 1000); });
}
app.start();
app.renderer.domElement.focus();
