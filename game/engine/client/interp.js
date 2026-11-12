// Snapshot interpolation: render the world ~2 ticks in the past so movement is smooth.
export const lerp = (a, b, t) => a + (b - a) * t;
export function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
}
/**
 * Other players are rendered `delayTicks` behind the newest snapshot (smooth, no guessing). The LOCAL player is
 * different: waiting 2 ticks for your own movement feels laggy, so `sample()` swaps your entity in `a` and `b` for a
 * copy of the NEWEST one, extrapolated by its last velocity up to 1 tick ahead and eased towards the server's
 * correction (errors decay over ~80 ms, teleports snap). Games keep calling `interpolateEntities(a.entities,
 * b.entities, t)` and get the fresh local entity for free. Needs `state.entities[playerId]` with numeric x/y/z
 * (the engine convention); anything else is left untouched. Disable with `{ self: false }`.
 */
export class SnapshotBuffer {
  constructor({ tickRate = 20, delayTicks = 2, maxBuffer = 40, self = true, selfId = null } = {}) {
    this.tickRate = tickRate; this.delayMs = (delayTicks * 1000) / tickRate; this.buf = []; this.maxBuffer = maxBuffer; this.offset = 0; this.latest = null;
    this.self = self; this.selfId = selfId; this.prev = null; this._selfPos = null; this._selfNow = 0;
  }
  push(snap) {
    if (this.latest && snap.tick <= this.latest.tick) return;
    this.buf.push(snap);
    this.prev = this.latest;
    this.latest = snap;
    const off = snap.time - Date.now();
    this.offset = this.buf.length === 1 ? off : this.offset * 0.9 + off * 0.1;
    if (this.buf.length > this.maxBuffer) this.buf.splice(0, this.buf.length - this.maxBuffer);
  }
  /** Returns { a, b, t } with a.time <= renderTime <= b.time (t in [0,1]); b===a at the ends. */
  sample(now = Date.now()) {
    const s = this._sampleRaw(now);
    return s && this.self ? this._withSelf(s, now) : s;
  }
  _sampleRaw(now) {
    if (this.buf.length === 0) return null;
    const renderTime = now + this.offset - this.delayMs;
    const buf = this.buf;
    if (renderTime <= buf[0].time) return { a: buf[0], b: buf[0], t: 0 };
    for (let i = buf.length - 1; i >= 0; i--) {
      if (buf[i].time <= renderTime) {
        const a = buf[i], b = buf[i + 1] || a;
        const span = b.time - a.time;
        const t = span > 0 ? Math.min(1, (renderTime - a.time) / span) : 0;
        // Drop snapshots older than `a` (keep a for the next sample).
        if (i > 1) buf.splice(0, i - 1);
        return { a, b, t };
      }
    }
    return { a: buf[0], b: buf[0], t: 0 };
  }
  /** The local player's entity as it should be drawn now: newest snapshot + capped extrapolation + eased correction. */
  selfEntity(now = Date.now()) {
    const id = this.selfId ?? globalThis.__PG_NET?.playerId;
    const L = this.latest, cur = id && L?.state?.entities?.[id];
    if (!cur || typeof cur.x !== "number" || typeof cur.z !== "number") return null;
    const P = this.prev?.state?.entities?.[id];
    const tickMs = 1000 / this.tickRate;
    let x = cur.x, y = cur.y, z = cur.z;
    if (P && typeof P.x === "number" && this.latest.time > this.prev.time) {
      const dtMs = this.latest.time - this.prev.time;
      const ahead = Math.max(0, Math.min(1.0 * tickMs, now + this.offset - L.time)) / dtMs;
      const dx = cur.x - P.x, dz = cur.z - P.z, dy = typeof cur.y === "number" && typeof P.y === "number" ? cur.y - P.y : 0;
      if (dx * dx + dz * dz + dy * dy < 9) { x += dx * ahead; z += dz * ahead; if (typeof y === "number") y += dy * ahead; } // not after a teleport/respawn
    }
    const r = this._selfPos;
    if (r && this._selfNow) {
      const ex = r.x - x, ez = r.z - z, ey = (typeof y === "number" ? r.y - y : 0);
      if (ex * ex + ez * ez + ey * ey < 9) { // ease out the visible correction; snap on big jumps
        const k = Math.exp(-(now - this._selfNow) / 80);
        x += ex * k; z += ez * k; if (typeof y === "number") y += ey * k;
      }
    }
    this._selfPos = { x, y, z }; this._selfNow = now;
    return typeof y === "number" ? { ...cur, x, y, z } : { ...cur, x, z };
  }
  _withSelf(s, now) {
    const me = this.selfEntity(now);
    if (!me) return s;
    const patch = (snap) => (snap?.state?.entities ? { ...snap, state: { ...snap.state, entities: { ...snap.state.entities, [me.id ?? this.selfId ?? globalThis.__PG_NET?.playerId]: me } } } : snap);
    const a = patch(s.a), b = s.b === s.a ? a : patch(s.b);
    return { a, b, t: s.t };
  }
}
/**
 * Interpolates entity maps `{ [id]: { x, y, z, yaw, ... } }` from two snapshots.
 * Numeric fields in `fields` are lerped, `angleFields` lerped on the circle, everything else copied from b.
 */
export function interpolateEntities(ea, eb, t, fields = ["x", "y", "z"], angleFields = ["yaw"]) {
  const out = {};
  if (!eb) return out;
  for (const id in eb) {
    const b = eb[id], a = ea?.[id];
    if (!a) { out[id] = b; continue; }
    const e = { ...b };
    for (const f of fields) if (typeof a[f] === "number" && typeof b[f] === "number") e[f] = lerp(a[f], b[f], t);
    for (const f of angleFields) if (typeof a[f] === "number" && typeof b[f] === "number") e[f] = lerpAngle(a[f], b[f], t);
    out[id] = e;
  }
  return out;
}
