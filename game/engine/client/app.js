// Renderer/scene/camera/loop boilerplate + the status object the validator reads.
import * as THREE from "three";
import { applyStylePreset } from "./style.js";

export function getStatus() {
  if (!window.__PG_STATUS) window.__PG_STATUS = { connected: false, snapshots: 0, frames: 0, ready: false, error: null };
  return window.__PG_STATUS;
}
getStatus();
window.addEventListener("error", (e) => { getStatus().error = String(e.message || e.error || "error"); });
window.addEventListener("unhandledrejection", (e) => { getStatus().error = String(e.reason?.message || e.reason || "rejection"); });

/** Query-string parameters the lobby passes to the client page. */
export function pageParams() {
  const q = new URLSearchParams(location.search);
  return {
    wsUrl: q.get("ws") || `ws://${location.host}/ws/rooms/${q.get("room") || ""}?token=${q.get("token") || ""}`,
    name: (q.get("name") || "player").slice(0, 24),
    smoke: q.get("smoke") === "1",
    lang: q.get("lang") || "en",
  };
}

/**
 * createApp({ style, container, shadows, pixelRatioCap, fov, near, far })
 * -> { renderer, scene, camera, preset, onFrame(fn), setRender(fn), start(), stop(), setReady(), size }
 */
export function createApp(opts = {}) {
  const container = opts.container || document.body;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.pixelRatioCap ?? 1.5));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.domElement.style.display = "block";
  renderer.domElement.tabIndex = 0;
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(opts.fov ?? 60, 1, opts.near ?? 0.1, opts.far ?? 400);
  const preset = applyStylePreset(renderer, scene, opts.style || "lowpoly", { shadows: opts.shadows !== false });
  const size = { width: 1, height: 1 };
  const resize = () => {
    size.width = container.clientWidth || window.innerWidth;
    size.height = container.clientHeight || window.innerHeight;
    renderer.setSize(size.width, size.height);
    camera.aspect = size.width / size.height;
    camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", resize);
  resize();
  const frameFns = [];
  let renderFn = null;   // setRender(fn): a game's own frame render (post-processing); default renderer.render(scene, camera)
  const timer = new THREE.Timer();
  let raf = 0;
  let running = false;
  const status = getStatus();
  // ---- black-screen guard (opt-in: createApp({ blackGuard: true })) ----
  // Reads 9 pixels of the frame just drawn (same task, so no preserveDrawingBuffer needed) every 20 frames. A frame
  // that stays black for 0.8 s escalates one level and calls the game's handlers:
  //   1 = camera to a safe spot (the game's job) · 2 = post-processing off (plain render) · 3 = lowest quality (the
  //   game's job) · 4 = an HTML stand-in over the canvas + one automatic reload. The page itself is never black:
  //   the canvas sits on a sky gradient and the clear color is sky blue until the game sets its own background.
  const guard = { on: !!opts.blackGuard, level: 0, blackT: 0, okT: 0, n: 0, handlers: [] };
  const _px = new Uint8Array(4);
  if (guard.on) { renderer.setClearColor(0x8fd3f4, 1); container.style.background = "var(--pg-recovery-bg, linear-gradient(#5fb8ee,#bfe6fb 60%,#f3e3b8))"; }
  // R5n: sample what is actually SHOWN — the canvas drawn into a tiny 2D canvas in the same task (the drawing buffer is
  // still valid here). gl.readPixels read whatever framebuffer was bound last (a post-processing target, often a dark
  // bloom / depth buffer) and reported "black" on healthy frames — the false alarms then froze the camera on the safe
  // spot and switched post-processing off (the "full-screen block at the start").
  const _probe = document.createElement("canvas"); _probe.width = _probe.height = 6;
  const _pctx = _probe.getContext("2d", { willReadFrequently: true });
  function frameIsBlack() {
    _pctx.clearRect(0, 0, 6, 6); _pctx.drawImage(renderer.domElement, 0, 0, 6, 6);
    const d = _pctx.getImageData(0, 0, 6, 6).data; let max = 0, alpha = 0;
    for (let i = 0; i < d.length; i += 4) { max = Math.max(max, d[i] + d[i + 1] + d[i + 2]); alpha = Math.max(alpha, d[i + 3]); }
    if (alpha === 0) return false;   // nothing readable (a transparent / not yet presented canvas) — not proof of black
    status.probe = max;
    if (max >= 24) return false;   // every probe near black — a night scene or a dark tunnel still has lit pixels somewhere
    // R5x second opinion: an opaque (alpha:false) canvas whose drawing buffer was already presented reads back as BLACK
    // through drawImage — the false alarm that veiled the canvas for ~3 s at GO / diving (play-test: "sky colour for
    // 3 s"). Read the default framebuffer itself; any lit pixel = not black.
    try {
      const gl = renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.7], [0.75, 0.3], [0.5, 0.2], [0.5, 0.85]]) {
        gl.readPixels(Math.floor(W * fx), Math.floor(H * fy), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, _px);
        if (_px[0] + _px[1] + _px[2] >= 24) return false;
      }
    } catch { return false; }
    return true;
  }
  function checkBlack(dt) {
    guard.n++; const step = dt * 10;
    if (guard.n % 10) return;
    let black = false; try { black = frameIsBlack(); } catch { /* lost context etc. */ }
    if (!black) { if (guard.veil) { guard.veil = false; renderer.domElement.style.opacity = ""; } guard.blackT = 0; guard.okT += step; status.black = false; if (guard.level && guard.level < 4 && guard.okT > 6) { guard.level--; guard.okT = 0; status.guardLevel = guard.level; for (const fn of guard.handlers) { try { fn(-guard.level - 1); } catch { /* ignore */ } } } return; }
    guard.okT = 0; guard.blackT += step; status.black = true;
    // R5n: the very first black sample hides the canvas (the sky gradient behind it shows; HUD stays) until a lit frame
    // comes back — the player never looks at a black screen while the levels below try to repair it
    if (!guard.veil && guard.blackT >= 0.6) { guard.veil = true; status.veils = (status.veils || 0) + 1; console.warn("[app] black sample — canvas veiled", status.probe); renderer.domElement.style.transition = "opacity .15s"; renderer.domElement.style.opacity = "0"; }
    if (guard.blackT < 0.8) return;
    guard.blackT = 0; guard.level = Math.min(4, guard.level + 1); status.guardLevel = guard.level;
    console.warn(`[app] black frame for 0.8 s — fallback level ${guard.level}`);
    for (const fn of guard.handlers) { try { fn(guard.level); } catch (e) { reportOnce("guard", e); } }
    if (guard.level >= 4) standIn();
  }
  function standIn() {
    if (document.getElementById("pg-standin")) return;
    const d = document.createElement("div"); d.id = "pg-standin";
    d.style.cssText = "position:fixed;inset:0;z-index:50;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:var(--pg-recovery-bg, linear-gradient(#5fb8ee,#bfe6fb 60%,#f3e3b8));font:600 18px system-ui,sans-serif;color:#18324a;text-align:center;padding:24px";
    const zh = /^zh/.test(navigator.language || "");
    d.innerHTML = `<div style="font-size:42px">🏁</div><div>${zh ? "画面出了点问题，正在自动恢复…" : "The picture got stuck — recovering…"}</div><div style="font-weight:400;font-size:14px;opacity:.75">${zh ? "比赛在服务器上照常进行" : "The race goes on on the server"}</div>`;
    const b = document.createElement("button"); b.textContent = zh ? "立即重新加载" : "Reload now"; b.style.cssText = "font:600 16px system-ui;padding:10px 22px;border:0;border-radius:999px;background:#ffd740;color:#18324a;cursor:pointer";
    b.onclick = () => location.reload(); d.appendChild(b); document.body.appendChild(d);
    let tries = 0; try { tries = +sessionStorage.getItem("pg-standin-reloads") || 0; } catch { /* private mode */ }
    if (tries < 1) { try { sessionStorage.setItem("pg-standin-reloads", String(tries + 1)); } catch { /* ignore */ } setTimeout(() => location.reload(), 2500); }
  }
  const seenErr = new Set();
  const reportOnce = (where, e) => { const k = where + ":" + (e?.message || e); if (seenErr.has(k)) return; seenErr.add(k); console.error(`[app] ${where} error (kept running)`, e); status.errors = (status.errors || 0) + 1; };
  // a lost WebGL context (GPU reset, too many contexts, sleep) is otherwise a permanent black canvas: three.js restores it
  // when the browser allows; if it does not come back in 4 s, reload (the room is rejoined from the URL)
  let lostT = 0;
  renderer.domElement.addEventListener("webglcontextlost", (ev) => { ev.preventDefault(); console.warn("[app] WebGL context lost"); container.style.background = "var(--pg-recovery-bg, linear-gradient(#5fb8ee,#bfe6fb 60%,#f3e3b8))"; renderer.domElement.style.opacity = "0"; clearTimeout(lostT); lostT = setTimeout(() => location.reload(), 4000); });
  renderer.domElement.addEventListener("webglcontextrestored", () => { console.warn("[app] WebGL context restored"); clearTimeout(lostT); renderer.domElement.style.opacity = ""; });
  const loop = () => {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.1);
    const t = timer.getElapsed();
    // one failing frame function must not freeze or black out the whole game: report it (once per message) and go on
    for (const fn of frameFns) { try { fn(dt, t); } catch (e) { reportOnce("frame", e); } }
    try { if (renderFn && guard.level < 2) renderFn(dt); else renderer.render(scene, camera); }
    catch (e) { reportOnce("render", e); try { renderer.setRenderTarget(null); renderer.render(scene, camera); } catch (e2) { reportOnce("render-fallback", e2); } }
    if (guard.on && status.frames > 10) checkBlack(dt);   // also before the first snapshot (lobby, ended room, no connection)
    status.frames++;
    if (!status.ready && status.frames > 10 && status.snapshots > 0) status.ready = true;
  };
  return {
    renderer, scene, camera, preset, size, timer,
    onFrame(fn) { frameFns.push(fn); return () => frameFns.splice(frameFns.indexOf(fn), 1); },
    setRender(fn) { renderFn = typeof fn === "function" ? fn : null; },
    start() { if (running) return; running = true; timer.reset(); loop(); },
    stop() { running = false; cancelAnimationFrame(raf); },
    setReady() { status.ready = true; },
    /** Black-screen guard: fn(level) is called when the frame stayed black (1 camera, 2 post off, 3 low quality, 4 stand-in). */
    onBlack(fn) { guard.handlers.push(fn); },
    guardLevel() { return guard.level; },
  };
}
