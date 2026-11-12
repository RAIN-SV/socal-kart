// WebSocket client for playground rooms. Protocol:
//   client -> server: {t:"input", input}, {t:"cmd", cmd}, {t:"ping"}
//   server -> client: {t:"welcome", playerId, phase, config, room, state}, {t:"snap", tick, time, state, events, phase},
//                     {t:"room", state} (roster/phase changed; see ENGINE.md "Match flow"), {t:"end", results},
//                     {t:"error", message}, {t:"reject", reason}, {t:"pong"}
import { getStatus } from "./app.js";

export function connect({ wsUrl, name }) {
  const handlers = {};
  const on = (ev, fn) => { (handlers[ev] ||= []).push(fn); return net; };
  const emit = (ev, ...args) => { for (const fn of handlers[ev] || []) { try { fn(...args); } catch (e) { console.error(`net handler ${ev}:`, e); } } };
  const status = getStatus();
  const net = {
    on, playerId: null, config: null, connected: false, latencyMs: 0, serverTimeOffset: 0, lastSnapshot: null, inputSeq: 0,
    /** Platform match phase ("lobby" | "playing" | "ended") and the latest room roster (`{ phase, hostPlayerId, structure, settings, players }`). */
    phase: "lobby", room: null,
    /** True when this client is the room host (may start / end the match from the webapp lobby). */
    isHost() { return !!net.room && net.room.hostPlayerId === net.playerId; },
    sendInput(input) { if (ws.readyState === 1) { net.inputSeq++; ws.send(JSON.stringify({ t: "input", input: { ...input, seq: net.inputSeq } })); } },
    sendCommand(cmd) { if (ws.readyState === 1) ws.send(JSON.stringify({ t: "cmd", cmd })); },
    /**
     * Input loop: samples at 60 Hz and sends IMMEDIATELY when the input changed (or has one-shot `pressed` keys),
     * otherwise re-sends at `hz` (default: the server tick rate) as a keep-alive. Cuts the input-to-server delay from
     * ~half a tick to a few ms; the server always keeps the latest input and accumulates `pressed`.
     */
    startInputLoop(sampleFn, hz) {
      const rate = hz || net.config?.tickRate || 20;
      const keepAliveMs = 1000 / rate;
      let lastKey = "", lastSent = 0;
      const timer = setInterval(() => {
        if (!net.connected) return;
        const input = sampleFn();
        if (!input) return;
        const { seq: _seq, pressed, ...rest } = input;
        const key = JSON.stringify(rest);
        const now = performance.now();
        if ((pressed && pressed.length) || key !== lastKey || now - lastSent >= keepAliveMs) { net.sendInput(input); lastKey = key; lastSent = now; }
      }, 1000 / 60);
      return () => clearInterval(timer);
    },
    close() { ws.close(); },
  };
  globalThis.__PG_NET = net; // the SnapshotBuffer reads playerId from here for local-player extrapolation
  const url = new URL(wsUrl, location.href);
  url.searchParams.set("name", name);
  const ws = new WebSocket(url.toString());
  let pingTimer = 0, pingSent = 0;
  ws.onopen = () => {
    net.connected = true; status.connected = true;
    pingTimer = setInterval(() => { pingSent = performance.now(); ws.send(JSON.stringify({ t: "ping" })); }, 2000);
    emit("open");
  };
  ws.onmessage = (m) => {
    let msg; try { msg = JSON.parse(m.data); } catch { return; }
    switch (msg.t) {
      case "welcome": net.playerId = msg.playerId; net.config = msg.config; if (msg.phase) net.phase = msg.phase; if (msg.room) net.room = msg.room; emit("welcome", msg); break;
      case "room": net.room = msg.state; if (msg.state && msg.state.phase) net.phase = msg.state.phase; emit("room", msg.state); break;
      case "snap": {
        status.snapshots++;
        if (msg.phase) net.phase = msg.phase;
        // Server clock offset estimate (smoothed towards the smallest observed offset).
        const off = msg.time - Date.now();
        net.serverTimeOffset = net.lastSnapshot ? net.serverTimeOffset * 0.9 + off * 0.1 : off;
        net.lastSnapshot = msg;
        emit("snapshot", msg);
        if (Array.isArray(msg.events)) for (const ev of msg.events) emit("event", ev, msg);
        break;
      }
      case "pong": net.latencyMs = Math.round(performance.now() - pingSent); break;
      case "end": emit("end", msg.results); break;
      case "reject": status.error = `rejected: ${msg.reason}`; emit("error", msg.reason); break;
      case "error": status.error = msg.message; emit("error", msg.message); break;
      default: emit("message", msg);
    }
  };
  ws.onclose = (e) => { net.connected = false; status.connected = false; clearInterval(pingTimer); emit("close", e); };
  ws.onerror = () => { status.error = "websocket error"; emit("error", "websocket error"); };
  return net;
}
