#!/usr/bin/env node
// SoCal Kart — standalone LAN server (no playground platform needed).
//   npm install && npm start            → http://<this-machine>:8080   (PORT=xxxx to change)
// Serves the game (./game), runs one game process per room (./game/engine/server/runner.js, the same runner the
// playground uses) and relays the room websockets. Lobby: create a room, share the link, the first player is the host.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { WebSocketServer, WebSocket } from "ws";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const GAME = path.join(ROOT, "game");
const PORT = +(process.env.PORT || 8080);
const GAME_ID = "socal";
const MAX_PLAYERS = 8, SEAT_HOLD_MS = 60_000, EMPTY_CLOSE_MS = 60_000;
let TUNE; try { TUNE = JSON.parse(fs.readFileSync(path.join(GAME, "tune.json"), "utf8")).values; } catch { /* none */ }

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json", ".css": "text/css", ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".hdr": "application/octet-stream", ".ktx2": "image/ktx2", ".wasm": "application/wasm", ".bin": "application/octet-stream", ".md": "text/plain; charset=utf-8" };
const id = (p) => p + crypto.randomBytes(5).toString("hex").slice(0, 8);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---------------------------------------------------------------- rooms
/** @type {Map<string, any>} */
const rooms = new Map();
const tokens = new Map();   // token → { room, playerId, name, host }

function createRoom(name) {
  const r = { id: id("r_"), name: (name || "Room").slice(0, 40), players: new Map(), child: null, ready: false, state: null, pending: new Map(), emptyT: null, phase: "lobby" };
  rooms.set(r.id, r);
  const child = fork(path.join(GAME, "engine", "server", "runner.js"), [], { cwd: GAME, stdio: ["ignore", "inherit", "inherit", "ipc"], serialization: "json" });
  r.child = child;
  child.on("message", (m) => onChild(r, m));
  child.on("error", (e) => log(`[${r.id}] runner error`, e.message));
  child.on("exit", (code) => { log(`[${r.id}] runner exited (${code})`); r.child = null; if (rooms.has(r.id)) { for (const p of r.players.values()) send(p.ws, { t: "error", message: "game server stopped" }); setTimeout(() => closeRoom(r), 3000); } });
  child.send({ t: "init", gameDir: GAME, room: { id: r.id, maxPlayers: MAX_PLAYERS, bots: true, difficulty: "normal", tune: TUNE } });
  log(`room ${r.id} "${r.name}" created`);
  return r;
}
function closeRoom(r) {
  if (!rooms.has(r.id)) return;
  rooms.delete(r.id);
  try { r.child?.send({ t: "stop" }); } catch { /* gone */ }
  const c = r.child; setTimeout(() => { try { c?.kill("SIGKILL"); } catch { /* gone */ } }, 1500);
  for (const p of r.players.values()) try { p.ws?.close(); } catch { /* gone */ }
  for (const [t, g] of tokens) if (g.room === r.id) tokens.delete(t);
  log(`room ${r.id} closed`);
}
function touch(r) {
  clearTimeout(r.emptyT);
  if ([...r.players.values()].some((p) => p.ws)) return;
  r.emptyT = setTimeout(() => closeRoom(r), EMPTY_CLOSE_MS);
}
const send = (ws, msg) => { if (ws && ws.readyState === WebSocket.OPEN) ws.send(typeof msg === "string" ? msg : JSON.stringify(msg)); };
const roomState = (r) => ({ id: r.id, gameId: GAME_ID, name: r.name, ...(r.state || {}) });
function onChild(r, m) {
  switch (m.t) {
    case "ready": r.ready = true; for (const p of r.players.values()) r.child.send({ t: "join", playerId: p.id, name: p.name, host: p.host }); break;
    case "room": {
      r.state = m.state; r.phase = m.state?.phase || r.phase;
      if (m.reqId) { r.pending.get(m.reqId)?.({ ok: m.ok !== false, reason: m.reason }); r.pending.delete(m.reqId); }
      const s = JSON.stringify({ t: "room", state: roomState(r) }); for (const p of r.players.values()) send(p.ws, s);
      break;
    }
    case "snapshot": { const payload = typeof m.payload === "string" ? m.payload : JSON.stringify({ t: "snap", tick: m.tick, time: m.time, state: m.state, events: m.events, phase: m.phase }); for (const p of r.players.values()) if (p.ws && p.ws.bufferedAmount < 256 * 1024) send(p.ws, payload); break; }
    case "to": send(r.players.get(m.playerId)?.ws, m.msg); break;
    case "kick": r.players.get(m.playerId)?.ws?.close(4001, "kicked"); break;
    case "end": for (const p of r.players.values()) send(p.ws, { t: "end", results: m.results, by: m.by }); break;
    case "log": log(`[${r.id}] ${m.msg}`); break;
    case "error": log(`[${r.id}] ERROR ${m.message}`); for (const p of r.players.values()) send(p.ws, { t: "error", message: String(m.message).slice(0, 500) }); break;
  }
}
function roomCmd(r, by, cmd) {
  return new Promise((resolve) => {
    if (!r.child || !r.ready) return resolve({ ok: false, reason: "room not ready" });
    const reqId = id("q_"); const t = setTimeout(() => { r.pending.delete(reqId); resolve({ ok: false, reason: "timeout" }); }, 5000);
    r.pending.set(reqId, (res) => { clearTimeout(t); resolve(res); });
    r.child.send({ t: "room", cmd, by, reqId });
  });
}
/** A seat in a room: returns the token the game's websocket URL carries. */
function seat(r, name) {
  const host = ![...tokens.values()].some((g) => g.room === r.id && g.host);
  const g = { room: r.id, playerId: id("p_"), name: (name || "Player").slice(0, 16), host };
  const tk = crypto.randomBytes(16).toString("base64url"); tokens.set(tk, g);
  return tk;
}
function playUrl(req, r, tk, name, lang) {
  const host = req.headers.host || `localhost:${PORT}`;
  const ws = `ws://${host}/ws/rooms/${r.id}?token=${tk}`;
  return `/games/${GAME_ID}/client/index.html?ws=${encodeURIComponent(ws)}&name=${encodeURIComponent(name)}&lang=${lang === "en" ? "en" : "zh"}`;
}

// ---------------------------------------------------------------- http
const body = (req) => new Promise((res) => { let b = ""; req.on("data", (d) => { b += d; if (b.length > 2e6) req.destroy(); }); req.on("end", () => res(b)); });
const json = (res, code, o) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
function lobbyPage() {
  const list = [...rooms.values()].map((r) => `<li><b>${esc(r.name)}</b> · ${[...r.players.values()].length} 人 · ${esc(r.phase)} <a href="#" data-room="${r.id}">加入</a></li>`).join("") || "<li>还没有房间</li>";
  return `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SoCal Kart</title>
<style>body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#0f1724;color:#eef;display:flex;justify-content:center}main{width:min(92vw,520px);padding:32px 0}h1{margin:0 0 4px}p{opacity:.75;margin:0 0 20px}
input,button{font:inherit;padding:10px 12px;border-radius:10px;border:0}input{width:100%;box-sizing:border-box;margin:6px 0 12px;background:#1d2738;color:#fff}button{background:#ffd23f;color:#111;font-weight:700;cursor:pointer;width:100%}
ul{padding-left:18px}a{color:#7af0ff}</style></head><body><main><h1>SoCal Kart 南加州卡丁车</h1><p>局域网联机：建一个房间，把地址发给同一网络里的朋友，他们点「加入」。第一个进房间的人是房主，在选车界面点「开始」。</p>
<label>昵称<input id="nm" maxlength="16" placeholder="Player"></label><button id="mk">创建房间</button><h3>房间</h3><ul id="ls">${list}</ul></main>
<script>const nm=document.getElementById('nm');try{nm.value=localStorage.getItem('socal.name')||''}catch{}
const go=async(u,b)=>{const name=nm.value.trim()||'Player';try{localStorage.setItem('socal.name',name)}catch{};const r=await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,lang:navigator.language.startsWith('zh')?'zh':'en',...b})});const j=await r.json();if(j.url)location.href=j.url;else alert(j.error||'failed')};
document.getElementById('mk').onclick=()=>go('/api/rooms',{});document.querySelectorAll('[data-room]').forEach(a=>a.onclick=(e)=>{e.preventDefault();go('/api/rooms/'+a.dataset.room+'/join',{})});
setTimeout(()=>location.reload(),8000);</script></body></html>`;
}
function serveStatic(req, res, rel) {
  const file = path.normalize(path.join(GAME, rel));
  if (!file.startsWith(GAME + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream", "content-length": st.size, "cache-control": /\.(glb|png|webp|ogg|mp3|wav|hdr|ktx2|jpg)$/i.test(file) ? "public, max-age=3600" : "no-cache" });
    fs.createReadStream(file).pipe(res);
  });
}
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x"), p = decodeURIComponent(u.pathname);
  try {
    if (p === "/" && req.method === "GET") { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end(lobbyPage()); }
    if (p === "/api/rooms" && req.method === "POST") { const b = JSON.parse((await body(req)) || "{}"); const name = String(b.name || "Player"); const r = createRoom(`${name}的房间`); const tk = seat(r, name); return json(res, 200, { room: r.id, url: playUrl(req, r, tk, name, b.lang) }); }
    let m = /^\/api\/rooms\/([a-z0-9_]+)\/join$/.exec(p);
    if (m && req.method === "POST") { const r = rooms.get(m[1]); if (!r) return json(res, 404, { error: "房间不存在" }); const b = JSON.parse((await body(req)) || "{}"); const name = String(b.name || "Player"); return json(res, 200, { room: r.id, url: playUrl(req, r, seat(r, name), name, b.lang) }); }
    m = /^\/api\/rooms\/([a-z0-9_]+)\/cmd$/.exec(p);
    if (m && req.method === "POST") {   // the game's own "start" button (the host, from the kart picker)
      const r = rooms.get(m[1]), g = tokens.get(String(req.headers["x-player-token"] || ""));
      if (!r || !g || g.room !== r.id) return json(res, 403, { ok: false, reason: "not in this room" });
      const b = JSON.parse((await body(req)) || "{}");
      return json(res, 200, await roomCmd(r, g.playerId, b.cmd));
    }
    if ((p === "/api/telemetry" || p === "/api/survey") && req.method === "POST") { req.resume(); res.writeHead(204); return res.end(); }   // the game's play-test reports: not collected here
    if (p.startsWith(`/games/${GAME_ID}/`) && req.method === "GET") return serveStatic(req, res, p.slice(`/games/${GAME_ID}/`.length));
    res.writeHead(404); res.end("not found");
  } catch (e) { log("http error", e.message); if (!res.headersSent) json(res, 500, { error: e.message }); }
});

// ---------------------------------------------------------------- websockets
const wss = new WebSocketServer({ noServer: true });
server.on("upgrade", (req, socket, head) => {
  const u = new URL(req.url, "http://x"), m = /^\/ws\/rooms\/([a-z0-9_]+)$/.exec(u.pathname);
  const r = m && rooms.get(m[1]), g = tokens.get(u.searchParams.get("token") || "");
  if (!r || !g || g.room !== r.id) { socket.write("HTTP/1.1 403 Forbidden\r\n\r\n"); return socket.destroy(); }
  wss.handleUpgrade(req, socket, head, (ws) => {
    let p = r.players.get(g.playerId);
    if (p) {   // the same seat again (a reload / a dropped connection): swap the socket
      clearTimeout(p.held); p.held = null; try { p.ws?.close(); } catch { /* gone */ } p.ws = ws;
      r.child?.send({ t: "away", playerId: p.id, away: false }); r.child?.send({ t: "rejoin", playerId: p.id });
    } else {
      p = { id: g.playerId, name: g.name, host: g.host, ws, held: null };
      r.players.set(p.id, p);
      if (r.ready) r.child.send({ t: "join", playerId: p.id, name: p.name, host: p.host });
      if (p.host) r.child?.send({ t: "host", playerId: p.id });
      log(`room ${r.id}: ${p.name} joined${p.host ? " (host)" : ""}`);
    }
    touch(r);
    ws.on("message", (data) => {
      let msg; try { msg = JSON.parse(String(data)); } catch { return; }
      if (msg.t === "ping") return send(ws, { t: "pong", time: Date.now() });
      if (!r.child || !r.ready) return;
      if (msg.t === "input") r.child.send({ t: "input", playerId: p.id, input: msg.input });
      else if (msg.t === "cmd") r.child.send({ t: "command", playerId: p.id, cmd: msg.cmd });
    });
    ws.on("close", () => {
      if (p.ws !== ws) return;
      p.ws = null;
      if (r.phase === "playing") {   // mid-race: keep the seat for a minute (an AI drives meanwhile)
        r.child?.send({ t: "away", playerId: p.id, away: true });
        p.held = setTimeout(() => { if (p.ws) return; r.players.delete(p.id); r.child?.send({ t: "leave", playerId: p.id }); touch(r); }, SEAT_HOLD_MS);
      } else { r.players.delete(p.id); r.child?.send({ t: "leave", playerId: p.id }); }
      touch(r);
    });
  });
});

server.listen(PORT, "0.0.0.0", () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => i.address);
  console.log(`\nSoCal Kart is running:\n  this machine: http://localhost:${PORT}\n${ips.map((ip) => `  LAN:          http://${ip}:${PORT}`).join("\n")}\n`);
});
