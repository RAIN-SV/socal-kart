# Engine contract (read this first)

A game is two JavaScript ES-module programs that share `shared/`:

* **`server/game.js`** — the authoritative simulation. Runs in a sandboxed Node process (one per room) driven by
  `engine/server/runner.js`. No DOM, no network, no filesystem writes. Imports allowed: `./*`, `../shared/*`, `../engine/server/*`.
* **`client/*.js`** — three.js rendering + input, loaded by `client/index.html` in Chrome. Imports allowed:
  `three`, `three/addons/...` (importmap), `../engine/client/*`, `../shared/*`, `./*`. Assets are fetched relative to the page
  (`../assets/hero/hero.glb`).

Everything is plain JS (no TypeScript, no bundler, no npm). Check files with `node --check <file>`.

## Server: `server/game.js`

```js
export const config = {
  tickRate: 20, minPlayers: 2, maxPlayers: 8, botFill: true, teams: 0,
  match: { teams: 0, minPlayers: 2, joinInProgress: "nextRound", autoStart: false },   // see "Match flow" below
  // match.gameUi: { lobby: true, results: true } when the game draws its own lobby (e.g. character select) or results
  // screen — the webapp then shows its room panel / match-over card compact so the game stays visible
};

export function createGame(api) {
  // api.players() -> [{ id, name, isBot, team, ready, spectator, input, score }]   (live objects; you may add fields)
  // api.humans(), api.bots(), api.room() -> { maxPlayers, bots, difficulty }, api.tick()
  // api.phase()              platform match phase: "lobby" | "playing" | "ended"  (see "Match flow")
  // api.teamOf(player)       0..teams-1, or null in free-for-all;  api.host() -> host player id;  api.match() -> config.match normalised
  // api.event(ev)            one-shot event delivered to every client with the next snapshot (explosions, hits, sounds)
  // api.send(playerId, msg)  private message to one client (msg.t is yours)
  // api.end(results)         YOUR match is over: the room goes to "ended" (results stay on screen until the host plays again)
  // api.playAgain()          after "ended": back to the lobby and straight into a new match (call it when your own
  //                           rematch vote passes, e.g. every human asked); returns false if the room cannot start
  // api.setState("lobby"|"playing"|"ended")   legacy room-list state (harmless; the platform phase is runner-owned)
  // api.log(msg), api.rng()  seeded random in [0,1)
  return {
    onJoin(player) {},                 // called for humans and bots; players can join/leave at ANY time (player.team / .spectator are set;
                                       // player.meta = platform data for this player or null, e.g. { kart } — the Wish Cup garage card)
    onLeave(player) {},
    onMatchStart({ players, teams, number }) {},  // the host pressed Start (or Start after "play again"): FULL reset, then countdown/round
    onMatchEnd({ results, by }) {},    // the match is over (you called api.end(), or the host ended it): freeze, show results
    onLobby() {},                      // (optional) the host pressed "play again": back to a quiet lobby world
    onTeamChange(player) {},           // (optional, team games) a player moved to player.team in the lobby
    onInput(player, input) {},         // latest input from a client (see Input below); also set on player.input
    onCommand(player, cmd) {},         // {t:"..."} commands you define (chat, emotes...) — NOT lobby/team/ready: the platform owns those
    botInput(bot, dt, tick) {},        // return an Input for a bot each tick (same shape humans send)
    update(dt, tick) {},               // advance the simulation; dt in seconds (1/tickRate) — ticks in every phase
    snapshot() { return state; },      // JSON-serialisable world state sent to every client every tick (< 60 KB!)
  };
}
```

Rules of thumb: keep positions in world units (1 unit = 1 m), yaw in radians (0 = +Z, counter-clockwise), use
`player.id` as the entity id. Keep all per-player data inside your own state keyed by id, and remove it in `onLeave`.
Rounds start in `onMatchStart` (never by themselves), end with `api.end(results)`, and the room waits for the host.
`api.room().difficulty` is "easy" | "normal" | "hard" — scale bot reaction time / accuracy with it (re-read it in
`onMatchStart`: the host can change it in the lobby).

## Match flow (platform-owned — games only DECLARE their structure)

Only the gameplay is templated. The match flow is the same for every game and belongs to the platform: the **webapp
renders the lobby UI** (roster, teams, ready, bots, difficulty, Start / End / Play again buttons) and talks to the room
runner; **games never build lobby UI**, never start rounds on their own and never handle "ready" / team switching.
Individual and team games differ only by their declaration.

```js
export const config = {
  tickRate, minPlayers, maxPlayers, botFill,
  match: {
    teams: 0,                 // 0 = free-for-all, N = number of teams (players get player.team = 0..N-1)
    teamSize: [1, 4],         // min / max players per team (teams > 0)
    minPlayers: 2,            // players (bots count) needed before the host may press Start
    allowTeamSwitch: true,    // players may pick their team in the lobby (the host always can)
    joinInProgress: "spawn",  // a human joining while playing: "spawn" | "spectate" | "nextRound"
    autoStart: false,         // true = no host: the runner starts as soon as anyone is in (legacy games behave like this)
  },
};
```

Phases (`api.phase()`, `net.phase` on the client, `phase` in every snapshot, `{ t: "room", state }` on every change):

* **`lobby`** — the room is open, people join, pick teams, the host adds bots. `update()` still ticks so the world
  renders: show a quiet world with players standing at their spawns (walking around is fine, nothing counts),
  `api.setState("lobby")`, and the HUD text *"Waiting for the host to start"* (bilingual, through `t()`). Do not run
  rounds, timers or scoring.
* **`playing`** — the host pressed Start: the runner fills bots (`botFill` + room setting `bots`), clears every
  `player.spectator`, then calls **`onMatchStart({ players, teams, number })`** (`teams` = `[{ id, players }]`, empty in
  FFA; `players[i].team` is set). **Fully reset** your state (world, scores, inventories, pickups) and start the countdown /
  round with exactly this roster. Run the game as usual; `onJoin` / `onLeave` still happen at any time.
* **`ended`** — you called **`api.end(results)`** (your round/race/match concluded) or the host pressed End (then the
  runner calls **`onMatchEnd({ results, by })`** — also after your own `api.end`, so make it idempotent). Keep the
  results on screen (`round.state === "ended"` in your snapshot is enough); do NOT restart by yourself.
* **Play again** — the host pressed "Play again": the room is `lobby` again with the current roster (`onLobby()` if you
  implement it; otherwise check `api.phase() === "lobby"` in `update()` and reset to your lobby state). The next Start
  calls `onMatchStart` again (match `number` increments).

Rules enforced by the runner (not by you): Start needs `players.length >= match.minPlayers` and every team within
`teamSize`; teams are assigned on join (smallest team first) and changed only in the lobby (`set_team`); bots are added /
removed by the host (`add_bot` / `remove_bot`, `botFill` tops the room up on Start); host = first human (transfers when
the host leaves). The webapp sends these as room commands — your `onCommand` never sees them.

**Late joiners (`joinInProgress`)**: `"spawn"` — a human joining mid-match is a normal `onJoin` (spawn them in).
`"spectate"` / `"nextRound"` — the runner sets `player.spectator = true` on join: give them no active entity (or a dead /
parked one), let the client show *"Spectating — you join the next round"*; the flag is cleared by the runner at the
next `onMatchStart`. With `"nextRound"` you may also clear `player.spectator` yourself at your next internal round
(e.g. the next race) and spawn them then — document it in your README. Expose it in the snapshot (`entities[id].spectator`)
so the client can tell.

**Validation / playtest rooms** (`server_sim`, `validate_game`, `playtest_*`) have no host: the runner auto-starts the
match as soon as the fake human has joined (sim) or ~2 s after boot (live test rooms) and restarts it 5 s after
`api.end()`, so "the game plays with bots" keeps meaning exactly that. Legacy games (no `config.match`, no hooks) keep
working unchanged: the runner treats them as `autoStart: true`, calls no hook, and reports phase `playing` from the first tick.

Client side: `net.phase`, `net.room` (`{ phase, hostPlayerId, structure, settings, players: [{ id, name, isBot, team, ready, spectator }] }`),
`net.on("room", state)` and `net.isHost()` are available for hints ("waiting for the host", "spectating"); the lobby
UI itself (buttons, team picker) lives in the webapp around the game page, never in `client/*.js`.

### Input (what clients send: immediately on change, else ~tickRate times per second)

```js
{ seq, keys: { forward, back, left, right, jump, sprint, action1, action2, use, slot }, // booleans, slot: 1..6|null
  axes: { x: -1..1, y: -1..1 },   // from WASD/arrows (x: right, y: forward)
  look: { yaw, pitch },           // radians, from mouse look (pointer lock) — use for FPS/third-person aiming
  pressed: ["KeyR", "Mouse0", ...] } // key codes pressed since the last sample (edge-triggered); the runner accumulates them until your next update() so none are lost
```
`action1` = left mouse / primary (also sent when Space is held in grid games if you map it). Treat inputs as
unreliable: they may arrive at any rate; always use the latest `player.input`.

## Physics (Rapier) — `../engine/server/physics.js`

Real 3D collision for free-form levels: Rapier (WASM, vendored) behind a small API. Units are metres / seconds /
radians, +y up; body and collider positions are CENTRES, character positions are FEET. `createGame(api)` may be
`async` — build the world there, once.

```js
import { createPhysics } from "../engine/server/physics.js";
const physics = await createPhysics({ gravity: -20 });                       // number = y, or { x, y, z }; fixedDt 1/60 inside
// static level: create once, keep forever (user data comes back on hits as hit.user)
physics.addStaticBox({ x, y, z, sx, sy, sz, yaw, pitch, roll }, { kind: "wall" });  // centre + full size; rotated boxes = ramps, tilted slabs
physics.addStaticMesh(positions, indices, { position: { x, y, z }, yaw, scale }, { kind: "rock" }); // trimesh (Float32Array xyz, Uint32Array)
physics.addHeightfield(rows, cols, (lx, lz) => h, { x: 60, y: 1, z: 60 }, { x: 0, y: 0, z: 0 }, { kind: "hill" }); // fn | Float32Array | number[][]
physics.addStaticCylinder({ x, y, z, radius, height }); physics.addStaticBall({ x, y, z, radius });
// characters (players, bots): kinematic capsule driven by Rapier's character controller
const ctrl = physics.characterController({ radius: 0.4, height: 1.8, stepHeight: 0.6, slopeLimit: 50, jumpSpeed: 7.2, position: { x, y, z } }, entity);
const r = ctrl.walk({ vx, vz, jump: keys.jump }, dt);   // gravity + jump inside; slides along walls, climbs slopes/steps, snaps down stairs
entity.x = ctrl.position.x; entity.y = ctrl.position.y; entity.z = ctrl.position.z; entity.grounded = r.grounded; // r.blocked = pushed into a wall
ctrl.setPosition(spawn);                                 // teleport (respawn); ctrl.move(disp) for raw displacement; ctrl.remove() on leave
// dynamic props / projectiles
const crate = physics.addDynamicBox({ x, y, z, sx, sy, sz, density: 1, friction: 0.8 }, { kind: "crate" });   // crate.position(), .rotation(), .applyImpulse(v)
const ball = physics.addDynamicBall({ x, y, z, radius: 0.2, velocity: { x, y, z }, ccd: true, events: true }, { kind: "grenade" });
physics.onCollision((a, b, started) => { /* user data of both colliders */ });
physics.removeBody(ball);
const lift = physics.addKinematicBox({ x, y, z, sx, sy, sz }); lift.setTarget({ x, y: y + t, z });   // moving platforms / doors
// queries
const hit = physics.raycast(origin, dir, 60, { exclude: ctrl, predicate: (collider, user) => !(user && !user.alive) });
// -> { point, normal, distance, collider, body, user } | null (the object is reused: copy what you keep)
physics.groundHeight(x, z) / physics.overlapSphere(center, r) / physics.sphereCast(origin, dir, r, maxDist)
// per tick, in this order:
for (const e of entities) e.ctrl.walk(...);   // 1. move characters
physics.step(dt);                             // 2. advance (fixed sub-steps, max 4) — raycasts now see the new capsule positions
fireHitscans(); updatePickups();              // 3. queries against the up-to-date world
```

Rules: scene queries see the world as of the last `physics.step()` (Rapier refits its collision tree during the step; new
colliders are synced lazily, moved characters are not), hence move → step → query. Characters pass through each other
by default (`collideWithCharacters: true` to block) and push dynamic bodies. Build colliders once at start-up and reuse them
(a 500-box level + 8 characters + ~60 raycasts costs ≈ 0.3 ms per tick); never re-create the level per tick, never allocate
per ray. `physics.stats` has collider/body counts and the last step time. `physics.staticTriangles()` returns the whole
static level as one triangle soup (boxes/cylinders/balls tessellated with outward normals) — that is what the navmesh eats.
The module is isomorphic: the client may import it too (`heightfieldTriangles`, `boxTriangles`, `quatFromEuler` are pure
helpers; the WASM only loads on `createPhysics`) given the importmap entry `"@dimforge/rapier3d-compat"` in index.html.

## Navigation mesh — `../engine/server/navmesh.js`

Recast/Detour (WASM, vendored) for bots on any geometry: slopes, ramps, stairs, heightfield hills, generated meshes.

```js
import { navMeshFromPhysics, buildNavMesh, followPath } from "../engine/server/navmesh.js";
const nav = await navMeshFromPhysics(physics, { agentRadius: 0.4, agentHeight: 1.8, agentClimb: 0.6, agentSlope: 45 }); // once, after the level
const path = nav.findPath(bot, target);          // [{x,y,z}, ...] corners | null — ~50 µs; re-plan a few times per second, not per tick
const st = followPath(bot, path, 6, dt);         // { vx, vz, done } toward the next corner (bot.pathI advances; set it to 0 with a new path)
bot.ctrl.walk({ vx: st.vx, vz: st.vz }, dt);
nav.randomPoint() / nav.randomPoint(near, 30)    // reachable wander targets
nav.nearestPoint(p) / nav.isOnMesh(p) / nav.raycast(a, b) (walkable line of sight) / nav.heightAt(x, y, z)
nav.debugTriangles()                              // { positions, indices } for an overlay; nav.stats = { polys, triangles, buildMs }
```

Winding rule: Recast walks only on triangles wound counter-clockwise seen from above (normal +y). Everything the physics
module tessellates is already correct; for your own trimeshes keep outward normals (`upFacingRatio()` > 0, or
`fixWinding: true` for OPEN terrain sheets only). A wrong winding gives "no up-facing triangle" / "Failed to create Detour
navmesh data". Agent sizes are in metres (converted to voxels; `cellSize` 0.3 / `cellHeight` 0.15 by default): corridors
narrower than 2 × radius, ceilings lower than the height and ledges above `agentClimb` are not walkable (crates need a jump).
Build cost ≈ 0.1–0.2 s for 50k triangles on a 100 m map: build once per level, never per tick (`nav.serialize()` /
`buildNavMesh({ data })` if you must rebuild quickly). A level made of arbitrary geometry becomes collidable + navigable in five lines:

```js
const physics = await createPhysics({ gravity: -20 });
for (const b of BOXES) physics.addStaticBox(b, b);
for (const m of MESHES) physics.addStaticMesh(m.positions, m.indices, undefined, m);
for (const h of HEIGHTFIELDS) physics.addHeightfield(h.rows, h.cols, h.heights, { x: h.sx, y: 1, z: h.sz }, h, h);
const nav = await navMeshFromPhysics(physics, { agentRadius: 0.4, agentHeight: 1.8, agentClimb: 0.6 });
```
Then snap spawns/pickups: `y = physics.groundHeight(x, z)`, `nav.nearestPoint(p)` (warn when far: bots cannot reach it).
The **physics-world** and **bot-navigation** skills (`skill` tool) have the full recipes (projectiles, moving platforms,
patrol/chase patterns, stuck handling, verifying with `server_sim`).

## Client

```js
import { createApp, pageParams } from "../engine/client/app.js";
import { connect } from "../engine/client/net.js";
import { createInput } from "../engine/client/input.js";
import { SnapshotBuffer, interpolateEntities, lerp, lerpAngle } from "../engine/client/interp.js";
import { loadHero, instantiate, tintMaterials, makeNameTag, makePlaceholderHero, playerColor, loadGLB, fetchJsonIfExists } from "../engine/client/assets.js";
import { styleObject, solidMaterial, palette, makeOutlineInstanced, STYLE_INFO } from "../engine/client/style.js";
import { createHud } from "../engine/client/hud.js";
import { createFx } from "../engine/client/fx.js";     // game feel: particles, hit flash, camera shake, popups (see "Game feel")
import { createUi } from "../engine/client/ui.js";     // game feel: toasts, banners, countdown, kill feed, scoreboard, results podium
```

* `createApp({ style })` → `{ renderer, scene, camera, preset, onFrame(fn(dt,t)), setRender(fn), start(), size }` (`setRender` replaces the default `renderer.render(scene, camera)` each frame — e.g. an EffectComposer). Lighting, sky, fog, tone
  mapping and shadow setup for the style are already applied; `preset.sun` is the shadow-casting directional light
  (move `preset.sun.target` / frustum to cover your map).
* `connect({ wsUrl, name })` → `net`. `net.on("welcome", msg)` (msg.playerId, msg.phase, msg.room, msg.config.tickRate, msg.state),
  `net.on("snapshot", snap)` (snap.tick, snap.time, snap.state, snap.events, snap.phase), `net.on("event", ev)`,
  `net.on("room", state)` (roster / phase changed), `net.on("end", results)`, `net.phase`, `net.room`, `net.isHost()`,
  `net.startInputLoop(() => input.sample())`, `net.sendCommand({...})`, `net.latencyMs`.
* `createInput({ mouseLook })` → `input.sample()`; `input.requestPointerLock(canvas)` for mouse look; `input.onKey("KeyR", fn)`.
* `SnapshotBuffer` — push every snapshot, then each frame `const s = buf.sample(); if (s) { const ents = interpolateEntities(s.a.state.entities, s.b.state.entities, s.t, ["x","y","z"], ["yaw"]); ... }`.
  Convention: put moving things in `state.entities = { [id]: { x, y, z, yaw, ... } }` so the helper works; other state fields are free-form.
  **Latency model:** other players are drawn `delayTicks` (2) behind the newest snapshot — smooth, never guessed. The
  LOCAL player is special-cased by the buffer: `sample()` swaps your own entity (by `net.playerId`) for the newest one,
  extrapolated along its last velocity by up to 1.5 ticks and eased towards server corrections (~80 ms), so your own
  movement answers input with ~1 tick of lag instead of 3. You get this for free through `interpolateEntities`; keep
  the local player's camera/aim driven by local input (yaw/pitch from `input`, not from the snapshot) and never add
  your own extra smoothing on top of your own entity. `new SnapshotBuffer({ self: false })` opts out.
  `net.startInputLoop(sample)` samples at 60 Hz and sends immediately when the input changes (one-shot `pressed` keys
  always go out at once), otherwise once per tick as keep-alive — do not add your own input timer.
* `loadHero("../assets/hero/hero.glb", { targetHeight, style, manifestUrl: "../assets/hero/manifest.json" })` →
  `{ root, parts: { part_00: Object3D, ... }, manifest, size }`. `root` stands on y=0, centered, scaled to `targetHeight`.
  Use `instantiate(hero)` for each player (shared geometry, own materials), `tintMaterials(inst.root, color)` for team colors.
  **Draw calls:** every part is its own mesh (up to ~16 per hero, ×2 with toon outlines). Decide which parts you animate
  (legs, arms, head, wheels… typically 4-8) and merge the rest: `mergeParts(inst, { keep: ["part_03", "part_05"] })` right
  after `instantiate` — one static mesh + your animated parts.
  Animate parts procedurally (rotate wheels, swing arm parts, bob the body). `manifest.parts[i].hints` tells you roughly where
  each part sits; `mcp__pg__render_preview` shows them labelled.
* `styleObject(obj, style)` converts any loaded/procedural object's materials to the style (toon gradient + outline hulls,
  flat shading, nearest filtering) and enables shadows. `solidMaterial(style, color)` for procedural meshes,
  `palette(style)` for a matching color set, `makeOutlineInstanced(instMesh)` for outlines on InstancedMesh (toon only).
* `createHud()` → `hud.set("tl", html)`, `hud.set("top", html)`, `hud.overlay(html, { button, onClose })`, `hud.toast(text)`, `hud.bar(frac, color)`.
* `createFx({ scene, camera, style })` / `createUi({ style, net })` → the game-feel layer (bursts, rings, flashes, shake, popups;
  banners, countdown, kill feed, scoreboard, results podium). Required for every noticeable event — see **Game feel** below.
* `pageParams()` → `{ wsUrl, name, smoke }`. The page MUST connect using `wsUrl` and `name` exactly as given.

The validator reads `window.__PG_STATUS` (`connected`, `snapshots`, `frames`, `ready`, `error`) — created by `app.js`;
you never need to touch it.

## Game feel (`../engine/client/fx.js`, `ui.js`) — required

A game that only moves state looks unfinished. Every event the server emits (`api.event`) must get a visible AND an
audible reaction on the client, and every state change the player cares about (round start/end, countdown, pickup,
damage, win) must be announced. The engine makes each of these a one-line call; the kits use them everywhere.

```js
const fx = createFx({ scene: app.scene, camera: app.camera, style: STYLE });   // after createApp, before the view
const ui = createUi({ style: STYLE, net });                                    // net: results auto-hide when the room leaves "ended"
app.onFrame((dt, t) => { view.update(dt, t, buffer.sample()); fx.update(dt); }); // fx.update AFTER the game placed the camera
```

**fx** (2 draw calls for all particles: one instanced mesh for particles, one for rings; pooled DOM for text; no per-frame allocations):
* `fx.burst(pos, { count, color, size, speed, spread, gravity, life, shape: "sphere"|"cone"|"ring"|"up", dir, curve: "shrink"|"grow"|"pop", drag, spin, stretch, alpha, preset })`
  and the presets `fx.sparks / smoke / debris / confetti / explosion / puff / sparkle(pos, overrides)`. `pos` = `[x,y,z]` | `{x,y,z}` | Vector3.
  Look follows the style: lowpoly/voxel = tumbling flat cubes, toon = outlined flat discs, pbr = soft sprites. 2000 particles max, oldest recycled first.
* `fx.ring(pos, { radius, color, ms, billboard })` — expanding shockwave on the ground (or facing the camera).
* `fx.trail(() => obj.position, { every: 0.03, preset: "smoke", ...overrides })` → `handle.stop()` (exhaust, drift smoke, boost sparks).
* `fx.flash(object3d, { color, ms })` — emissive/colour flash of a hero/prop (traverses once, caches materials, restores after `ms`).
  Materials shared by several objects (InstancedMesh) flash all instances — flash the per-player root, not the world.
* `fx.shake(amount)` — trauma model: amounts add up (0..1), a full shake fades in ~0.5 s, shake = trauma². The offset is added to
  `camera.position` right before the render and removed right after (`scene.onBeforeRender/onAfterRender`), so games that
  set the camera every frame — or never — keep working. `fx.shakeCfg.max` (metres, default 0.3; use ~0.08 in first person).
* Screen: `fx.screenFlash(color, ms, opacity)`, `fx.vignette(strength, { color, decay })` (damage; decays by itself),
  `fx.hitDirection(worldPos | angle)` (arc at the screen edge towards the attacker), `fx.hitMarker({ big })` (X at the crosshair),
  `fx.popup(pos3d | null, text, { color, size, ms, up, dx, dy })` — floating text that follows a world point (damage numbers,
  "+5", "OUT!"); `null` = screen centre (+dx/dy).
* `fx.update(dt)` once per frame; `fx.dispose()`.

**ui** (DOM with CSS transitions; takes translated strings — never hard-code text):
`ui.toast(text, { ms, kind: "good"|"bad"|"warn" })` (queued, max 3), `ui.banner(text, { sub, ms, kind: "good"|"bad"|"warn"|"gold" })`
(big centre pop-in/out), `ui.countdownTick(3)` / `ui.countdownTick(t("go"), { go: true })` (one pop per server countdown step)
or `ui.countdown(3, onTick, { go })` (client-timed), `ui.killFeed.push(html)` (`ui.killFeed.el.style` to move it),
`ui.scoreboard({ title, columns, rows: [{ id, color, cells, dim }], highlightId })` / `ui.scoreboard(null)` (live table, Tab),
`ui.results({ title, subtitle, rows: [{ id, name, color, value, sub }], podium: true, note, highlightId, youLabel })` (animated
result screen: 1-2-3 podium with a glowing winner, rows slide in; stays until the room leaves the platform phase `ended`,
`ui.results(null)` hides), `ui.panel(id, html, { pos: "top"|"bottom"|"center"|"tl"|"tr"|"bl"|"br" })` / `ui.panel(id, null)`,
`ui.progress(id, 0..1 | null, { label, color, pos })`, `ui.hideAll()`. Toon = bold outlined text and borders, pbr = subtle.
The hud corners stay yours; ui draws between the hud (z 10) and the help overlay.

**audio** additions: every one-shot gets ±6 % pitch variation (`vary: 0.1` for more, `vary: 0` for none);
`audio.layer(["explosion", "break_stone"], { pos })` stacks sounds with a 40 ms offset (thicker impacts);
`audio.duck(ms, 0.3)` dips the master for big moments (round end, bed destroyed); `audio.playOnce(event, key, ms)` throttles per key.

| event | what to do (visible + audible) |
| --- | --- |
| hit / damage | `fx.flash(victimRoot)` + `fx.popup(pos, "-dmg")` + `fx.hitMarker()` for the attacker; victim: `fx.vignette`, `fx.hitDirection(attacker)`, small `fx.shake(0.2)`; `audio.layer(["hit", ...])` |
| kill / eliminate / death | `fx.debris` + `fx.ring` at the body, `fx.popup(pos, t("out"))`, `ui.killFeed.push(...)`; victim: `fx.vignette(1)`, `fx.shake(0.5)`, `fx.screenFlash`, `audio.duck`; killer: `ui.toast(kind: "good")` + `kill_confirm` |
| explosion / impact / block break | `fx.explosion` + `fx.sparks` + `fx.ring` + `fx.shake(0.3..0.5)`; `fx.debris` in the block colour; `explosion`/`break_*` layered |
| pickup / purchase / score | `fx.sparkle` + `fx.popup(pos, "+1 ...")` + `ui.toast(kind: "good")` + `pickup`/`coin`/`purchase` |
| place / build / jump | `fx.puff` + `place_block` / `jump` |
| round / match start | `ui.banner(t("round_n"), { sub })` + `ui.countdownTick(n)` per step + `countdown_tick`, then `ui.countdownTick(t("go"), { go: true })` + `countdown_go` |
| lap / checkpoint / objective | `ui.banner` (lap) or short `ui.toast` (checkpoint) + `fx.sparkle` + `lap`/`checkpoint` |
| big announcement (bed destroyed, sudden death, team out) | `ui.banner(kind: "bad"|"warn"|"gold")` + `fx.shake` + `audio.duck` + `alarm`/`bed_break` |
| win / round or match end | `fx.confetti` + `fx.ring` on the winner, `ui.results({ podium: true })`, `audio.duck` + `win`/`lose`/`draw` |

Done means: play the game and name every event you saw happen without a visible reaction — there must be none. The
**game-feel** skill (`skill` tool) has the per-event recipes, how to check them in `playtest_record` GIFs, and the pitfalls
(per-frame allocations, effects hiding the HUD, overdoing shake).

## Performance budget (60 fps in Chrome on a laptop)

≤ 300k triangles and ≤ 150 draw calls on screen, textures ≤ 1K, `InstancedMesh` for repeated tiles/blocks/props, one 2048
shadow map, `renderer.setPixelRatio` capped at 1.5 (done), no per-frame allocations (reuse Vector3/Matrix4), no post-processing
passes, snapshots < 60 KB and only what clients need (round positions to 2-3 decimals).

**Tick rate:** 60 Hz for twitch gameplay (shooters, racing — the fps/racing kits ship at 60), 20–30 Hz for everything
else. Server CPU and LAN bandwidth have 10× headroom at 8 players, so pick by feel, not cost: at 60 Hz input and
snapshot quantisation drop to 8 ms. Everything in `update(dt)` must scale with `dt`, never count ticks as time.

## Assets

* `assets/hero/hero.glb` + `manifest.json` (+ `reference.png`, `thumbnail.png`): the player model, pre-split into `part_NN` nodes.
* `assets/props/<name>/<name>.glb`: extra props you requested with `mcp__pg__generate_asset`.
* `assets/images/<name>.png`: images you requested with `mcp__pg__generate_image`.
Never hand-edit generated files; load them as they are and adapt scale/orientation in code (models face +Z or -Z — check with render_preview and rotate if needed).

## Sound (required) — `../engine/client/audio.js`

```js
import { createAudio } from "../engine/client/audio.js";
const audio = await createAudio({ style: STYLE, camera: app.camera });  // after createApp
audio.play("explosion", { pos: [x, y, z] });          // positional: distance falloff + stereo pan relative to the camera
audio.play("pickup", { volume: 0.7, rate: 1.1 });     // non-positional
const engine = audio.loop("engine_loop", { volume: 0.3 }); engine.setRate(0.8 + speed / maxSpeed); // later engine.stop()
```
The shared library (`../audio/library.json`, CC0 Kenney packs) is keyed by semantic event and already picks files that fit the
current style (lowpoly / toon / pbr / voxel). Available events: `ui_click ui_confirm ui_back ui_error ui_toggle countdown_tick
countdown_go round_start win lose draw timer_warning explosion explosion_big hit hit_player death respawn shoot shoot_heavy reload
pickup powerup heal shield coin purchase alarm footstep jump land bump kill_confirm place_block break_block break_stone bomb_place
kick fuse engine_loop drift boost lap checkpoint finish bed_break`. Every gameplay event a player can notice must have a sound
(shots, hits, pickups, explosions, placing/breaking, round start/end, countdown, UI). Use `throttleMs` for spammy events, `rate`
jitter (0.9–1.1) for variety, keep loops at low volume and always stop them. `M` mutes (handled by the engine).

## Language (required) — `../engine/client/i18n.js`

Players choose English or 简体中文 in the lobby; the page passes `?lang=`. Every user-facing string (HUD, overlays, toasts,
results, names of power-ups/items/modes) goes through `t()` with BOTH languages in the dictionary:
```js
import { createI18n } from "../engine/client/i18n.js";
const { t, lang } = createI18n({ en: { help_title: "3D Bomberman" }, zh: { help_title: "3D 炸弹人" } });
```
Player names and numbers are not translated. Keep the dictionary in one object near the top of `client/game.js`.

## Smoke mode & the lobby cover

The platform validates with a headless client (`pageParams().smoke === true`) and takes the lobby cover screenshot ~10 s
after it joins. Close help overlays automatically within ~3 s in smoke mode (and after ~8 s otherwise) so the cover shows
the arena, not the overlay. `hud.overlay()` returns a `close()` function for that. Use `setTimeout` (wall clock), not summed
frame dt — the headless validator renders at a few fps.

## Playtesting (judge the game, not just "it runs")

`validate_game` only proves the game boots. Before you finish, play it with the playtest tools and fix what you see:

* **`mcp__pg__playtest_script`** — scripted scenario in the server simulation (no browser, 180 s of game time in a few
  seconds). Give it a roster (`players: [{ name, role: "human"|"bot", script? }]`); scripted humans send inputs at the right
  ticks (`script: [{ t, keys: ["KeyW"], hold: 2 }, { t: 3, keys: ["Space"], hold: 0.2 }, { t: 4, look: { yaw: 1.57 } }]`,
  keys = engine names or DOM codes), bots use your `botInput()`. The report has per-entity distance / idle % / dead time /
  bbox / final fields, event counts + the first 50 events with times, every change of `round`/`match`/`race`/`state` seen in
  snapshots, snapshot size, runtime errors, a few compact sampled snapshots and notes. Use it for: "does a round start and end
  with bots only?", "do bots actually fight / score / finish laps?", "can a human holding forward from spawn reach X?",
  "does a respawn happen after death?". Run it with bots only AND with a scripted human.
* **`mcp__pg__playtest_timeline`** — the same report from a real bot room over the websocket (wall clock, no rendering).
  Cheap sanity check that the live server behaves like the simulation (timers, tick rate, nothing stalls).
* **`mcp__pg__playtest_record`** — headless Chrome joins a bot room, optionally holds keys (`script: [{ t, keys, hold }]`),
  and returns an animated GIF of what the player sees (plus console errors, snapshot count, approximate fps). GIFs are the only
  way to judge animation, camera follow, hero scale, HUD readability and game feel — look at them critically (does the hero
  animate when moving? does the camera jitter? are bombs/shots/laps visible? is the HUD readable?). Software GL renders at a
  few fps, so judge motion over the whole clip, not smoothness. Both `playtest_record` and `screenshot_game` take
  `start_at` (seconds to let the bot room run first): use it to look at a later round, level or phase — a party's
  round 3, the second lap, the late game of a bed-wars match — instead of always the first seconds.

Typical loop: `playtest_script` (bots only, 120 s) → fix round/bot logic → `playtest_script` with a scripted human → `playtest_record`
with a short key script → fix feel → `validate_game`.

## Realistic surfaces — `../engine/client/textures.js` (required in the PBR style, optional elsewhere)

```js
import { createTextureLibrary } from "../engine/client/textures.js";
const lib = createTextureLibrary({ style: STYLE });
ground.material = lib.material("grass", { repeat: [40, 40] });      // tileable CC0 PBR set: color + normal + roughness + ao
road.material = lib.material("asphalt", { repeat: [1, 60] });
await lib.sky(scene, app.renderer, "sunset", { preset });             // CC0 HDRI (day | sunset | dusk | night): env + background, dims hemi, tints fog
```
Materials: asphalt concrete grass dirt bricks wood metal_plate rock sand tiles roof_tiles rusty_metal paving marble fabric leather
lava snow ice. Geometry needs UVs (BoxGeometry/PlaneGeometry have them; set `repeat` so one tile ≈ 1–2 m). In the PBR style every
large surface (ground, road, walls, floors, roofs) must use these instead of flat colors, and the sky must be an HDRI.

## World-building rules per style (the agent must follow these)

- **lowpoly:** flat-shaded, faceted geometry; 6–10 colors from `palette(style)`; chunky silhouettes; no textures (except an
  optional subtle ground); soft gradient sky; props = simple primitives or generated low-poly assets.
- **toon:** bold flat colors with the toon gradient + dark outlines on every mesh (`styleObject` / `makeOutlineInstanced`);
  exaggerated proportions; clean shapes; flat sky with a few big stylised clouds; no realistic textures.
- **pbr (realistic):** real materials from the texture library on every large surface, HDRI sky, physically sized objects,
  weathering (rust/dirt/moss materials), proper roughness/metalness; crowds, trees and vehicles must be generated props or
  detailed geometry — never capsules or flat-colored boxes; shadows on; ACES tone mapping (preset).
- **voxel:** everything is unit cubes (InstancedMesh), nearest-neighbour textures (the texture library works: `lib.material("grass")`
  on cubes gives Minecraft-like blocks), blocky props, bright palette, flat sky.

## Humanoid heroes with fused limbs — `../engine/client/autorig.js`

If `assets/hero/manifest.json` shows no separate leg/arm parts (typical for clothed humans: torso+arms = one part,
both legs = one part), rig the mesh instead of rotating parts: `const rig = autoRigHumanoid(instantiate(hero))`, then
`rig.update(dt, { moving, speed, airborne, aiming, pitch, hit, dead })` every frame. Procedural walk/run/jump/aim/hit/death
are built in; attach weapons to `rig.bones.handR`. The **humanoid-autorig** skill (load it with the `skill` tool) has the
full recipe and the decision rule; `mcp__pg__render_preview` with `rig: true` shows the poses.
