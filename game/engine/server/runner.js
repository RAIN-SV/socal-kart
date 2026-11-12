// Room runtime. Runs as a child process of playground-server (one per room, or in "sim" mode for
// validation). Loads the game's `server/game.js`, owns players/bots/teams/tick loop and the platform
// match flow (lobby -> playing -> ended -> lobby), and talks to the parent over process IPC.
// Game code never touches sockets and never builds lobby UI: it DECLARES `config.match` and reacts to
// `onMatchStart` / `onMatchEnd` (see ENGINE.md "Match flow").
//
// Parent -> child: init, join, leave, input, command, room (host/lobby commands), host, sim-step, stop
// Child -> parent: ready, room (roster/phase), state (legacy), snapshot, to, end, kick, log, error, sim-done
import path from "node:path";
import { pathToFileURL } from "node:url";

const send = (m) => { if (process.send) process.send(m); };
const log = (level, msg) => send({ t: "log", level, msg: String(msg).slice(0, 2000) });

process.on("uncaughtException", (e) => { send({ t: "error", message: `uncaughtException: ${e?.stack ?? e}` }); process.exit(2); });
process.on("unhandledRejection", (e) => { send({ t: "error", message: `unhandledRejection: ${e?.stack ?? e}` }); process.exit(2); });

let game = null;
let config = null;
let match = null;        // normalised config.match (always set after init; `legacy` for games without one)
let room = null;
let tick = 0;
let timer = null;
let lastTime = 0;
const players = new Map(); // id -> { id, name, isBot, team, ready, spectator, input, lastInput, joinedAt }
let pendingEvents = [];
let ended = false;        // legacy api.end() guard
let simMode = false;
let phase = "lobby";      // "lobby" | "playing" | "ended"
let hostId = null;        // first human (or the player the parent designates)
let pendingHostId = null; // parent designated a host that has not joined yet
let autoStart = false;    // legacy games, sim mode and platform test rooms: no host, the runner starts matches itself
let endedAtTick = 0;      // autoStart: restart a few seconds after the game ends
let matchNumber = 0;

const api = {
  log: (msg) => log("info", msg),
  warn: (msg) => log("warn", msg),
  players: () => [...players.values()],
  humans: () => [...players.values()].filter((p) => !p.isBot),
  bots: () => [...players.values()].filter((p) => p.isBot),
  room: () => room,
  tick: () => tick,
  /** Platform match phase: "lobby" | "playing" | "ended". Games only run rounds/scoring while "playing". */
  phase: () => phase,
  /** Declared match structure (config.match, normalised). */
  match: () => match,
  /** Team index (0..teams-1) of a player, null in free-for-all. */
  teamOf: (player) => { const p = typeof player === "string" ? players.get(player) : player; return p && p.team != null ? p.team : null; },
  /** Id of the host player (null while no human is in the room). */
  host: () => hostId,
  /** One-shot event for all clients this tick (explosions, sounds, kills...). */
  event: (ev) => { pendingEvents.push(ev); },
  /** Private message to one client. */
  send: (playerId, msg) => send({ t: "to", playerId, msg }),
  /** Legacy: publish lobby/playing/ended for the room list (the platform phase is runner-owned now). */
  setState: (state) => send({ t: "state", state }),
  /** The game's match is over: the room goes to "ended" (results stay on screen until the host plays again). */
  end: (results) => {
    if (match.legacy) { if (ended) return; ended = true; send({ t: "end", results: results ?? null }); return; }
    if (phase !== "playing") return;
    endMatch(results ?? null, "game");
  },
  /** Play again (P8): only after the match ended — back to the lobby and straight into a new match when the room
   *  allows it (start rules). Games call it when their own vote passes (e.g. all humans asked for a rematch). */
  playAgain: () => {
    if (match.legacy || phase !== "ended") return false;
    backToLobby();
    if (startBlocker()) return false;
    startMatch();
    return true;
  },
  /** Persistent record for the platform (e.g. a lap time for the game's leaderboard). Humans only; ignored for bots. */
  record: (rec) => { if (rec && typeof rec === "object") send({ t: "record", rec }); },
  rng: mulberry32(Date.now() & 0xffffffff),
};

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** config.match -> a complete structure; games without one are "legacy" (autoStart, no hooks). */
function normaliseMatch(cfg, mod) {
  const m = mod.config?.match;
  if (!m || typeof m !== "object") return { teams: 0, teamSize: [1, 1], minPlayers: 1, allowTeamSwitch: false, joinInProgress: "spawn", autoStart: true, legacy: true };
  const teams = Math.max(0, Math.min(8, m.teams | 0));
  let teamSize = Array.isArray(m.teamSize) && m.teamSize.length === 2 ? [Math.max(0, m.teamSize[0] | 0), Math.max(1, m.teamSize[1] | 0)] : [1, 4];
  if (teamSize[0] > teamSize[1]) teamSize = [teamSize[1], teamSize[1]];
  return {
    teams, teamSize,
    minPlayers: Math.max(1, (m.minPlayers ?? cfg.minPlayers ?? 1) | 0),
    allowTeamSwitch: m.allowTeamSwitch !== false,
    joinInProgress: ["spawn", "spectate", "nextRound"].includes(m.joinInProgress) ? m.joinInProgress : "spawn",
    autoStart: m.autoStart === true,
    // the game draws its own lobby (e.g. driver select) / results screen: the webapp keeps its panels compact
    gameUi: { lobby: !!(m.gameUi && m.gameUi.lobby), results: !!(m.gameUi && m.gameUi.results) },
    legacy: false,
  };
}

async function init(msg) {
  room = { ...msg.room };
  simMode = !!msg.sim;
  const gameDir = msg.gameDir;
  const modUrl = pathToFileURL(path.join(gameDir, "server", "game.js")).href;
  const mod = await import(modUrl);
  config = Object.assign(
    { tickRate: 20, minPlayers: 1, maxPlayers: room.maxPlayers ?? 8, botFill: true, teams: 0 },
    mod.config ?? {},
  );
  room.maxPlayers = Math.min(room.maxPlayers ?? config.maxPlayers, config.maxPlayers);
  match = normaliseMatch(config, mod);
  // Team games need room for every team's minimum.
  if (match.teams > 0) room.maxPlayers = Math.max(room.maxPlayers, match.teams * match.teamSize[0]);
  // sim mode (validation / playtest) and platform test rooms have no host: the runner starts the match itself.
  autoStart = match.autoStart || simMode || !!room.autoStart;
  if (typeof mod.createGame !== "function") throw new Error("server/game.js must export createGame(api)");
  game = await mod.createGame(api);
  for (const h of ["update", "snapshot"]) if (typeof game[h] !== "function") throw new Error(`game must implement ${h}()`);
  send({ t: "ready", config: { tickRate: config.tickRate, minPlayers: config.minPlayers, maxPlayers: room.maxPlayers, teams: match.teams || config.teams, match: publicStructure() } });
  if (match.legacy) phase = "playing"; // legacy games run their own rounds from the first tick
  if (autoStart) fillBots();           // today's behaviour: a bot-filled room from the start
  emitRoom();
  if (!simMode) startLoop();
}

// ---------------------------------------------------------------- roster
let botSeq = 0;
function teamCounts() {
  const n = new Array(match.teams).fill(0);
  for (const p of players.values()) if (p.team != null && p.team < match.teams) n[p.team]++;
  return n;
}
/** Smallest team that still has room (teamSize max), or -1. */
function smallestOpenTeam() {
  if (match.teams === 0) return null;
  const n = teamCounts();
  let best = -1;
  for (let i = 0; i < n.length; i++) if (n[i] < match.teamSize[1] && (best < 0 || n[i] < n[best])) best = i;
  return best;
}
function addPlayer(id, name, isBot, opts = {}) {
  const p = { id, name, isBot, team: null, ready: false, spectator: false, input: null, lastInput: 0, joinedAt: Date.now(), score: 0, meta: opts.meta ?? null };
  if (match.teams > 0) p.team = opts.team ?? Math.max(0, smallestOpenTeam());
  if (!isBot && phase !== "lobby" && match.joinInProgress !== "spawn") p.spectator = true;
  players.set(id, p);
  if (!isBot && (hostId == null || pendingHostId === id)) { hostId = id; pendingHostId = null; }
  try { game.onJoin?.(p); } catch (e) { log("error", `onJoin: ${e.stack ?? e}`); }
  return p;
}
function removePlayer(id) {
  const p = players.get(id);
  if (!p) return;
  players.delete(id);
  try { game.onLeave?.(p); } catch (e) { log("error", `onLeave: ${e.stack ?? e}`); }
  if (hostId === id) {
    const next = [...players.values()].filter((q) => !q.isBot).sort((a, b) => a.joinedAt - b.joinedAt)[0];
    hostId = next ? next.id : null;
  }
}
function addBot(team) {
  botSeq++;
  return addPlayer(`bot_${botSeq}`, botName(botSeq), true, { team });
}
/** Fills the room with bots up to maxPlayers (balancing teams) when the room setting `bots` is on. */
function fillBots() {
  if (!room.bots || !config.botFill) return;
  while (players.size < room.maxPlayers) {
    if (match.teams > 0) { const t = smallestOpenTeam(); if (t < 0) break; addBot(t); }
    else addBot();
  }
}
function botName(i) {
  const names = ["Rex", "Nova", "Pixel", "Bolt", "Juno", "Zed", "Mimi", "Kato", "Ivy", "Dash"];
  return names[(i - 1) % names.length] + (i > names.length ? i : "");
}
/** A bot to evict when a human needs the slot: from the fullest team in team games. */
function evictableBot() {
  const bots = [...players.values()].filter((p) => p.isBot);
  if (!bots.length) return null;
  if (match.teams === 0) return bots[bots.length - 1];
  const n = teamCounts();
  bots.sort((a, b) => n[b.team] - n[a.team]);
  return bots[0];
}

// ---------------------------------------------------------------- room state
function publicStructure() {
  const { teams, teamSize, minPlayers, allowTeamSwitch, joinInProgress, gameUi } = match;
  return match.legacy
    ? { teams: 0, minPlayers: 1, autoStart: true }
    : { teams, teamSize, minPlayers, allowTeamSwitch, joinInProgress, autoStart, gameUi };
}
function roomState() {
  return {
    phase,
    hostPlayerId: hostId,
    structure: publicStructure(),
    settings: { bots: !!room.bots, difficulty: room.difficulty ?? "normal", maxPlayers: room.maxPlayers },
    players: [...players.values()].sort((a, b) => a.joinedAt - b.joinedAt).map((p) => ({ id: p.id, name: p.name, isBot: p.isBot, team: p.team, ready: !!p.ready, spectator: !!p.spectator })),
    matchNumber,
    legacy: match.legacy,
  };
}
function emitRoom(extra) { send({ t: "room", state: roomState(), ...(extra || {}) }); }

// ---------------------------------------------------------------- match flow
/** Why the match cannot start now, or null. */
function startBlocker() {
  const willFill = room.bots && config.botFill;
  const total = willFill ? Math.max(players.size, room.maxPlayers) : players.size;
  if (total < match.minPlayers) return `need at least ${match.minPlayers} players (${players.size} in the room)`;
  if (match.teams > 0) {
    const n = teamCounts();
    for (let i = 0; i < n.length; i++) {
      const after = willFill ? Math.max(n[i], match.teamSize[0]) : n[i];
      if (after < match.teamSize[0]) return `team ${i + 1} needs at least ${match.teamSize[0]} player(s)`;
      if (n[i] > match.teamSize[1]) return `team ${i + 1} has more than ${match.teamSize[1]} players`;
    }
  }
  return null;
}
function startMatch() {
  if (match.legacy) { phase = "playing"; return; }
  fillBots();
  phase = "playing";
  matchNumber++;
  ended = false;
  for (const p of players.values()) p.spectator = false;
  const roster = [...players.values()];
  const teams = [];
  for (let i = 0; i < match.teams; i++) teams.push({ id: i, players: roster.filter((p) => p.team === i) });
  try { game.onMatchStart?.({ players: roster, teams, number: matchNumber }); } catch (e) { log("error", `onMatchStart: ${e.stack ?? e}`); send({ t: "error", message: `onMatchStart: ${e.stack ?? e}` }); }
  pendingEvents.push({ t: "match_phase", phase: "playing", number: matchNumber });
  emitRoom();
}
function endMatch(results, by) {
  if (phase !== "playing") return;
  phase = "ended";
  endedAtTick = tick;
  send({ t: "end", results: results ?? null, by });
  try { game.onMatchEnd?.({ results: results ?? null, by }); } catch (e) { log("error", `onMatchEnd: ${e.stack ?? e}`); }
  pendingEvents.push({ t: "match_phase", phase: "ended", by });
  emitRoom();
}
function backToLobby() {
  if (phase === "lobby") return;
  phase = "lobby";
  for (const p of players.values()) { p.ready = false; p.spectator = false; }
  try { game.onLobby?.(); } catch (e) { log("error", `onLobby: ${e.stack ?? e}`); }
  pendingEvents.push({ t: "match_phase", phase: "lobby" });
  emitRoom();
}
/** autoStart rooms (sim / platform tests / legacy-like games): start as soon as there is anyone to play. */
function tryAutoStart() {
  if (!autoStart || match.legacy || phase !== "lobby") return;
  if (players.size === 0) return;
  startMatch();
}

/** Lobby / host commands. Returns { ok } or { ok, reason }. */
function roomCommand(cmd, by) {
  if (!cmd || typeof cmd !== "object") return { ok: false, reason: "bad command" };
  const actor = players.get(by);
  const isHost = by != null && by === hostId;
  const hostOnly = (fn) => (isHost ? fn() : { ok: false, reason: "only the host can do that" });
  const teamOk = (t) => Number.isInteger(t) && t >= 0 && t < match.teams;
  if (match.legacy && !["kick"].includes(cmd.type)) return { ok: false, reason: "this game has no platform match flow (legacy game: it starts by itself)" };
  switch (cmd.type) {
    case "start": return hostOnly(() => {
      if (phase === "playing") return { ok: false, reason: "match already running" };
      if (phase === "ended") backToLobby();
      const why = startBlocker();
      if (why) return { ok: false, reason: why };
      startMatch();
      return { ok: true };
    });
    case "end": return hostOnly(() => {
      if (phase !== "playing") return { ok: false, reason: "no match running" };
      endMatch(null, "host");
      return { ok: true };
    });
    case "play_again": return hostOnly(() => {
      if (phase === "playing") return { ok: false, reason: "match still running (end it first)" };
      backToLobby();
      return { ok: true };
    });
    case "add_bot": return hostOnly(() => {
      if (players.size >= room.maxPlayers) return { ok: false, reason: "room is full" };
      let team = null;
      if (match.teams > 0) {
        team = teamOk(cmd.team) ? cmd.team : smallestOpenTeam();
        if (team < 0) return { ok: false, reason: "all teams are full" };
        if (teamCounts()[team] >= match.teamSize[1]) return { ok: false, reason: `team ${team + 1} is full` };
      }
      addBot(team);
      return { ok: true };
    });
    case "remove_bot": return hostOnly(() => {
      const bot = cmd.botId ? players.get(cmd.botId) : [...players.values()].filter((p) => p.isBot).pop();
      if (!bot || !bot.isBot) return { ok: false, reason: "no such bot" };
      removePlayer(bot.id);
      return { ok: true };
    });
    case "kick": return hostOnly(() => {
      const p = cmd.playerId ? players.get(cmd.playerId) : null;
      if (!p) return { ok: false, reason: "no such player" };
      if (p.id === by) return { ok: false, reason: "cannot kick yourself" };
      if (!p.isBot) { send({ t: "to", playerId: p.id, msg: { t: "reject", reason: "kicked by the host" } }); send({ t: "kick", playerId: p.id }); }
      removePlayer(p.id);
      return { ok: true };
    });
    case "set_difficulty": return hostOnly(() => {
      if (!["easy", "normal", "hard"].includes(cmd.difficulty)) return { ok: false, reason: "difficulty must be easy | normal | hard" };
      if (phase === "playing") return { ok: false, reason: "cannot change difficulty during a match" };
      room.difficulty = cmd.difficulty;
      try { game.onSettings?.({ difficulty: room.difficulty }); } catch (e) { log("error", `onSettings: ${e.stack ?? e}`); }
      return { ok: true };
    });
    case "set_ready": {
      const target = cmd.playerId && cmd.playerId !== by ? (isHost ? players.get(cmd.playerId) : null) : actor;
      if (!target) return { ok: false, reason: cmd.playerId && cmd.playerId !== by ? "only the host can ready other players" : "you are not in the room" };
      target.ready = cmd.ready !== false;
      return { ok: true };
    }
    case "set_team": {
      if (match.teams === 0) return { ok: false, reason: "this game has no teams" };
      const target = cmd.playerId && cmd.playerId !== by ? (isHost ? players.get(cmd.playerId) : null) : actor;
      if (!target) return { ok: false, reason: cmd.playerId && cmd.playerId !== by ? "only the host can move other players" : "you are not in the room" };
      if (!match.allowTeamSwitch && !isHost) return { ok: false, reason: "team switching is disabled" };
      if (phase === "playing") return { ok: false, reason: "cannot switch teams during a match" };
      if (!teamOk(cmd.team)) return { ok: false, reason: `team must be 0..${match.teams - 1}` };
      if (target.team === cmd.team) return { ok: true };
      if (teamCounts()[cmd.team] >= match.teamSize[1]) return { ok: false, reason: `team ${cmd.team + 1} is full` };
      target.team = cmd.team;
      try { game.onTeamChange?.(target); } catch (e) { log("error", `onTeamChange: ${e.stack ?? e}`); }
      return { ok: true };
    }
    default: return { ok: false, reason: `unknown command ${String(cmd.type)}` };
  }
}

// ---------------------------------------------------------------- loop
function startLoop() {
  const dtMs = 1000 / config.tickRate;
  lastTime = performance.now();
  timer = setInterval(() => {
    const now = performance.now();
    const dt = Math.min((now - lastTime) / 1000, 0.25);
    lastTime = now;
    step(dt);
  }, dtMs);
}

/** One simulation tick. `emit=false` (sim sampling) skips the snapshot message but keeps accumulating events. */
function step(dt, emit = true) {
  tick++;
  if (autoStart && !match.legacy) {
    // no host: start once someone is in (live rooms wait ~2 s for the first human), restart 5 s after the game ends
    if (phase === "lobby" && (simMode || api.humans().length > 0 || tick > config.tickRate * 2)) tryAutoStart();
    else if (phase === "ended" && tick - endedAtTick > config.tickRate * (simMode ? 5 : 15)) { backToLobby(); tryAutoStart(); }   // live: 15 s of podium first
  }
  for (const p of players.values()) {
    if (p.isBot && typeof game.botInput === "function") {
      try {
        const inp = game.botInput(p, dt, tick);
        if (inp) { p.input = inp; game.onInput?.(p, inp); }
      } catch (e) { log("error", `botInput: ${e.stack ?? e}`); }
    }
  }
  const t0 = performance.now();
  try { game.update(dt, tick); } catch (e) { log("error", `update: ${e.stack ?? e}`); send({ t: "error", message: `update: ${e.stack ?? e}` }); }
  let state = null;
  try { state = game.snapshot(); } catch (e) { log("error", `snapshot: ${e.stack ?? e}`); }
  const ms = performance.now() - t0;
  for (const p of players.values()) { p.pendingPressed = []; if (p.input && !p.isBot) p.input.pressed = p.pendingPressed; }
  if (!emit) return;
  const events = pendingEvents; pendingEvents = [];
  const time = Date.now();
  // Live rooms get the websocket payload pre-serialised here (the parent only relays the string, no parse/stringify
  // per room per tick); the sim consumers (validate / playtest) still want the object.
  if (simMode) send({ t: "snapshot", tick, time, state, events, ms, phase });
  else send({ t: "snapshot", tick, time, ms, phase, payload: JSON.stringify({ t: "snap", tick, time, state, events, phase }) });
}

process.on("message", async (m) => {
  try {
    switch (m.t) {
      case "init": await init(m); break;
      case "join": {
        if (players.has(m.playerId)) break;
        if (m.host) pendingHostId = m.playerId;
        // A human replaces a bot when the room is full of bots.
        if (players.size >= room.maxPlayers) {
          const bot = evictableBot();
          if (bot) removePlayer(bot.id);
        }
        if (players.size >= room.maxPlayers) { send({ t: "to", playerId: m.playerId, msg: { t: "reject", reason: "room full" } }); break; }
        if (match.teams > 0 && smallestOpenTeam() < 0) {
          const bot = evictableBot();
          if (bot) removePlayer(bot.id);
          if (smallestOpenTeam() < 0) { send({ t: "to", playerId: m.playerId, msg: { t: "reject", reason: "all teams are full" } }); break; }
        }
        addPlayer(m.playerId, m.name, false, { meta: m.meta && typeof m.meta === "object" ? m.meta : null });
        send({ t: "to", playerId: m.playerId, msg: { t: "welcome", playerId: m.playerId, tick, phase, config: { tickRate: config.tickRate, maxPlayers: room.maxPlayers, teams: match.teams || config.teams, match: publicStructure() }, room: roomState(), state: safeSnapshot() } });
        emitRoom();
        if (autoStart && !simMode) tryAutoStart();
        break;
      }
      case "away": { // platform: a human's socket dropped mid-match — the seat is kept (games may let an AI drive)
        const p = players.get(m.playerId);
        if (p && !p.isBot) { p.disconnected = !!m.away; p.input = null; emitRoom(); }
        break;
      }
      case "rejoin": { // the same player came back within the grace period: a fresh welcome on their new socket
        const p = players.get(m.playerId);
        if (!p) break;
        p.disconnected = false;
        send({ t: "to", playerId: m.playerId, msg: { t: "welcome", playerId: m.playerId, tick, phase, config: { tickRate: config.tickRate, maxPlayers: room.maxPlayers, teams: match.teams || config.teams, match: publicStructure() }, room: roomState(), state: safeSnapshot() } });
        emitRoom();
        break;
      }
      case "leave": {
        if (!players.has(m.playerId)) break;
        removePlayer(m.playerId);
        if (autoStart) fillBots();
        emitRoom();
        break;
      }
      case "host": { // parent designates the host (room creator proving host-ness)
        if (players.has(m.playerId) && !players.get(m.playerId).isBot) { hostId = m.playerId; pendingHostId = null; emitRoom(); }
        else pendingHostId = m.playerId;
        break;
      }
      case "room": { // lobby / host command, answered with a room message carrying the request id
        const r = roomCommand(m.cmd, m.by);
        emitRoom({ reqId: m.reqId, ok: r.ok, reason: r.ok ? undefined : r.reason, cmd: m.cmd?.type, by: m.by });
        break;
      }
      case "input": {
        const p = players.get(m.playerId);
        if (!p) break;
        // Edge-triggered `pressed` codes accumulate until the next tick consumes them, so a press that
        // arrives between two inputs within one tick is never lost.
        const pending = p.pendingPressed || (p.pendingPressed = []);
        if (Array.isArray(m.input?.pressed)) pending.push(...m.input.pressed);
        p.input = { ...m.input, pressed: pending }; p.lastInput = Date.now();
        try { game.onInput?.(p, m.input); } catch (e) { log("error", `onInput: ${e.stack ?? e}`); }
        break;
      }
      case "command": {
        const p = players.get(m.playerId);
        if (!p) break;
        try { game.onCommand?.(p, m.cmd); } catch (e) { log("error", `onCommand: ${e.stack ?? e}`); }
        break;
      }
      case "sim-step": { // validation/playtest: advance N ticks synchronously
        // Optional: dt override (seconds per tick) and `every` = send only every n-th snapshot (events are kept).
        const n = m.ticks ?? 1, dt = m.dt > 0 ? m.dt : 1 / config.tickRate, every = Math.max(1, m.every | 0);
        tryAutoStart(); // sim mode has no host: the match starts with whoever has joined so far
        for (let i = 0; i < n; i++) step(dt, every === 1 || (i + 1) % every === 0 || i === n - 1);
        send({ t: "sim-done", tick });
        break;
      }
      case "stop": clearInterval(timer); process.exit(0); break;
    }
  } catch (e) {
    send({ t: "error", message: `${m.t}: ${e.stack ?? e}` });
    if (m.t === "init") process.exit(3);
  }
});
function safeSnapshot() { try { return game.snapshot(); } catch { return null; } }
