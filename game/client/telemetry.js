// Item Kart — game-side telemetry (GDD v1.1 §19 / PRD §8). Events are batched to the playground server
// (POST /api/telemetry, relative to this page so it also works through the webapp proxy), which stores them with the
// unified fields (account, device, version, session, room, time). window.pgTrack(name, props) is called too when the
// platform provides it, and the embedding page gets a postMessage. Every event is kept in window.__pgEvents for tests.
// Payloads hold gameplay data only (no tokens, no chat).
const ctx = (() => {
  const c = { device: null, lang: null };
  try {
    const q = new URLSearchParams(location.search);
    c.game = (/\/games\/(g_[a-z0-9]+)\//.exec(location.pathname) || [])[1];
    c.room = (/(r_[a-z0-9]+)/.exec(q.get("ws") || "") || [])[1];
    c.account = (q.get("name") || "").slice(0, 24) || undefined;
    c.version = q.get("v") || c.game;
    c.lang = q.get("lang") || undefined;
  } catch { /* ignore */ }
  return c;
})();
/** 11/10 beta: an anonymous id per browser (random, localStorage) — counts players and return visits; no personal data. */
let _cid = null;
export function clientId() {
  if (_cid) return _cid;
  try { _cid = localStorage.getItem("pg.client"); if (!_cid) { _cid = "c_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); localStorage.setItem("pg.client", _cid); } } catch { _cid = "c_anon"; }
  return _cid;
}
try { ctx.client = clientId(); } catch { /* ignore */ }
const queue = [];
let flushTimer = null;
const endpoint = () => new URL("../../../api/telemetry", location.href).href;   // /games/<id>/client/ → /api/telemetry
function flush() {
  flushTimer = null;
  if (!queue.length) return;
  const body = JSON.stringify({ ctx: { ...ctx, session: ctx.room && ctx.player ? `${ctx.room}:${ctx.player}` : undefined }, events: queue.splice(0, 100) });
  try {
    const blob = new Blob([body], { type: "text/plain" });
    if (!(navigator.sendBeacon && navigator.sendBeacon(endpoint(), blob))) fetch(endpoint(), { method: "POST", body, keepalive: true, headers: { "content-type": "text/plain" } }).catch(() => {});
  } catch { /* ignore */ }
  if (queue.length) flushTimer = setTimeout(flush, 1000);
}
try { addEventListener("pagehide", flush); document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); }); } catch { /* ignore */ }
/** Context the game learns later (player id, device). */
export function setTrackContext(c) { Object.assign(ctx, c); }
export function track(name, props = {}) {
  const ev = { name, at: Date.now(), ...props };
  try { (window.__pgEvents || (window.__pgEvents = [])).push(ev); if (window.__pgEvents.length > 500) window.__pgEvents.shift(); } catch { /* ignore */ }
  try { if (!new URLSearchParams(location.search).get("smoke")) { queue.push({ name, at: ev.at, props }); if (!flushTimer) flushTimer = setTimeout(flush, 4000); } } catch { /* ignore */ }
  try { if (typeof window.pgTrack === "function") window.pgTrack(name, props); } catch { /* ignore */ }
  try { if (window.parent && window.parent !== window) window.parent.postMessage({ source: "pg-game", type: "track", name, props }, "*"); } catch { /* ignore */ }
}
export const isTouchDevice = () => {
  try { if (new URLSearchParams(location.search).get("touch") === "1") return true; } catch { /* ignore */ }
  return (navigator.maxTouchPoints > 0 || "ontouchstart" in window) && window.matchMedia?.("(pointer: coarse)").matches;
};
export const deviceType = () => (isTouchDevice() ? "mobile" : "pc");
/** Per-viewer settings (quality, assist, steering mode); browser storage may be unavailable — defaults then. */
const KEY = "pg.kart.settings";
export function loadSettings() {
  const d = { quality: "auto", assist: isTouchDevice(), steer: "auto" };
  try { return { ...d, ...JSON.parse(localStorage.getItem(KEY) || "{}"), quality: "auto" }; } catch { return d; }   // 11/10 e: every game starts on 画质 自动 (a manual pick lasts for that game only)
}
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } }
